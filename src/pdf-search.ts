import * as pdfjs from 'pdfjs-dist'

/** A box on a page, as fractions of the page width and height (top-left origin). */
export type SearchRect = { x: number; y: number; width: number; height: number }
export type SearchResult = { page: number; rects: SearchRect[]; before: string; match: string; after: string }

type Piece = { start: number; end: number; rect: SearchRect; text: string; family: string }
type PageIndex = { page: number; text: string; folded: string; pieces: Piece[] }

const indexes = new WeakMap<pdfjs.PDFDocumentProxy, Promise<PageIndex[]>>()

/**
 * Folds text for matching: case-insensitive (Turkish rules) and accent-insensitive, so
 * "siparis" finds "Sipariş" and "SİPARİŞ". Keeps one character per input character.
 */
export function foldText(text: string): string {
  return text.split('').map(char => {
    const lower = char.toLocaleLowerCase('tr')
    const base = lower.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const single = base === 'ı' ? 'i' : base
    return single.length === 1 ? single : lower.length === 1 ? lower : char
  }).join('')
}

async function pageIndex(pdf: pdfjs.PDFDocumentProxy, number: number): Promise<PageIndex> {
  const page = await pdf.getPage(number)
  const viewport = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  let text = ''
  const pieces: Piece[] = []
  let lastBottom: number | null = null
  for (const item of content.items) {
    if (!('str' in item) || !item.str) {
      if ('hasEOL' in item && item.hasEOL && text && !text.endsWith('\n')) text += '\n'
      continue
    }
    const transform = pdfjs.Util.transform(viewport.transform, item.transform)
    const size = Math.hypot(transform[2], transform[3]) || item.height || 10
    const style = content.styles[item.fontName]
    const ascent = style?.ascent ?? 0.85
    const descent = style?.descent ?? -0.2
    const top = transform[5] - size * ascent
    const bottom = transform[5] - size * descent
    const rect = { x: transform[4] / viewport.width, y: top / viewport.height,
      width: Math.max(item.width, size * 0.3) / viewport.width, height: (bottom - top) / viewport.height }
    // Keep words of neighbouring runs apart so a match never glues two lines together.
    if (text && !/\s$/.test(text)) text += lastBottom !== null && Math.abs(bottom - lastBottom) > size * 0.5 ? '\n' : ' '
    pieces.push({ start: text.length, end: text.length + item.str.length, rect, text: item.str, family: style?.fontFamily || 'sans-serif' })
    text += item.str
    lastBottom = bottom
    if (item.hasEOL) text += '\n'
  }
  return { page: number, text, folded: foldText(text), pieces }
}

function documentIndex(pdf: pdfjs.PDFDocumentProxy): Promise<PageIndex[]> {
  if (!indexes.has(pdf)) indexes.set(pdf, Promise.all(
    Array.from({ length: pdf.numPages }, (_, i) => pageIndex(pdf, i + 1))))
  return indexes.get(pdf)!
}

let measurer: CanvasRenderingContext2D | null | undefined
/** Share of the run's width taken by its first `count` characters (proportional fonts). */
function share(piece: Piece, count: number): number {
  if (count <= 0) return 0
  if (count >= piece.text.length) return 1
  if (measurer === undefined) measurer = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (!measurer) return count / piece.text.length
  measurer.font = `100px ${piece.family}`
  const total = measurer.measureText(piece.text).width
  return total > 0 ? measurer.measureText(piece.text.slice(0, count)).width / total : count / piece.text.length
}

function rectsFor(index: PageIndex, start: number, end: number): SearchRect[] {
  const rects: SearchRect[] = []
  for (const piece of index.pieces) {
    if (piece.end <= start || piece.start >= end) continue
    const from = share(piece, Math.max(start, piece.start) - piece.start)
    const to = share(piece, Math.min(end, piece.end) - piece.start)
    rects.push({ x: piece.rect.x + piece.rect.width * from, y: piece.rect.y,
      width: Math.max(piece.rect.width * (to - from), 0.002), height: piece.rect.height })
  }
  return rects
}

/**
 * Text the editor has added or changed but not saved yet. `rect` is where the new text is;
 * `hides` is the box of PDF text it replaces, which search then skips.
 */
export type SearchLayer = { page: number; text: string; rect: SearchRect; hides?: SearchRect }

const inside = (rect: SearchRect, box: SearchRect) => {
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height
}

/** Finds every match of `query` in the document as it is being edited, in page order. */
export async function searchDocument(pdf: pdfjs.PDFDocumentProxy, query: string, pages?: number[],
  layers: SearchLayer[] = []): Promise<SearchResult[]> {
  const needle = foldText(query.trim().replace(/\s+/g, ' '))
  if (!needle) return []
  const results: SearchResult[] = []
  for (const index of await documentIndex(pdf)) {
    if (pages && !pages.includes(index.page)) continue
    // Any run of whitespace in the page matches one space in the query.
    const haystack = index.folded.replace(/\s/g, ' ')
    let from = 0
    while (from <= haystack.length) {
      const at = haystack.indexOf(needle, from)
      if (at < 0) break
      const end = at + needle.length
      const rects = rectsFor(index, at, end)
      from = end
      // Old text that an edit replaces is deleted on save, so it is not a match any more.
      const hidden = layers.filter(layer => layer.page === index.page && layer.hides).map(layer => layer.hides!)
      if (rects.length && rects.every(rect => hidden.some(box => inside(rect, box)))) continue
      results.push({ page: index.page, rects,
        before: index.text.slice(Math.max(0, at - 30), at).replace(/\s+/g, ' ').trimStart(),
        match: index.text.slice(at, end).replace(/\s+/g, ' '),
        after: index.text.slice(end, end + 40).replace(/\s+/g, ' ').trimEnd() })
    }
    for (const layer of layers) {
      if (layer.page !== index.page) continue
      const folded = foldText(layer.text).replace(/\s/g, ' ')
      for (let at = folded.indexOf(needle); at >= 0; at = folded.indexOf(needle, at + needle.length)) {
        const end = at + needle.length
        results.push({ page: index.page, rects: [layer.rect],
          before: layer.text.slice(Math.max(0, at - 30), at).replace(/\s+/g, ' ').trimStart(),
          match: layer.text.slice(at, end).replace(/\s+/g, ' '),
          after: layer.text.slice(end, end + 40).replace(/\s+/g, ' ').trimEnd() })
      }
    }
  }
  return results
}
