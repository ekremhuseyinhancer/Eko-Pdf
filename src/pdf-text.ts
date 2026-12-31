import * as pdfjs from 'pdfjs-dist'
import type { Annotation } from './web-pdf'

// Shared text-reading helpers: they find each text run's real PDF font, color,
// baseline and character codes so an edited run can be previewed and saved
// with the original look instead of a generic substitute.

export type SourceTextHit = {
  text: string; x: number; y: number; width: number; height: number; size: number
  fontFamily?: string; originalFontName?: string; previewFontId?: string; baseline: number; color?: string
  occurrence: number
  /** Top of the glyph area including accents above capitals (Ö, İ, Ş). */
  inkTop: number
  /** Bottom of the glyph area including descenders (g, y, ş). */
  inkBottom: number
  /** Right edge of the glyphs; slanted text leans past its advance width. */
  inkRight: number
  /** Horizontal shear of the text matrix (synthetic italic), as tan(angle). */
  skew: number
}

export type FontCache = {
  previewFonts: Map<string, string>
  previewGlyphs: Map<string, Map<string, string>>
  originalCodes: Map<string, Record<string, number>>
  /** Installed copies of PDF fonts (original font name -> CSS family), used when the subset lacks glyphs. */
  systemFonts: Map<string, string>
}

export function createFontCache(): FontCache {
  return { previewFonts: new Map(), previewGlyphs: new Map(), originalCodes: new Map(), systemFonts: new Map() }
}

export function clearFontCache(cache: FontCache) {
  cache.previewFonts.clear(); cache.previewGlyphs.clear(); cache.originalCodes.clear(); cache.systemFonts.clear()
}

type OperatorList = Awaited<ReturnType<pdfjs.PDFPageProxy['getOperatorList']>>

function operatorTextColors(ops: OperatorList): Map<string, string[]> {
  const colors = new Map<string, string[]>()
  const stack: string[] = []
  let fill = '#000000'
  const hex = (channels: number[]) => `#${channels.map(v => Math.max(0, Math.min(255, Math.round(v)))
    .toString(16).padStart(2, '0')).join('')}`
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i]
    const args = ops.argsArray[i]
    if (fn === pdfjs.OPS.save) stack.push(fill)
    else if (fn === pdfjs.OPS.restore) fill = stack.pop() || '#000000'
    else if (fn === pdfjs.OPS.setFillRGBColor) fill = hex(Array.from(args as ArrayLike<number>))
    else if (fn === pdfjs.OPS.setFillGray) {
      const v = Number(args[0]) * 255; fill = hex([v, v, v])
    } else if (fn === pdfjs.OPS.setFillCMYKColor) {
      const [c, m, y, k] = args as number[]
      fill = hex([c, m, y].map(v => 255 * (1 - v) * (1 - k)))
    } else if (fn === pdfjs.OPS.showText || fn === pdfjs.OPS.showSpacedText || fn === pdfjs.OPS.nextLineShowText) {
      const glyphs = args[0] as Array<{ unicode?: string } | number>
      const value = glyphs.map(g => typeof g === 'number' ? '' : g.unicode || '').join('').trim()
      if (value) colors.set(value, [...(colors.get(value) || []), fill])
    }
  }
  return colors
}

function takeColor(colors: Map<string, string[]>, text: string): string | undefined {
  const exact = colors.get(text)
  if (exact?.length) return exact.shift()
  // PDF.js may join or split show-text operations differently from its text items.
  for (const [value, list] of colors) {
    if (list.length && value.length > 1 && (text.startsWith(value) || value.startsWith(text))) return list[0]
  }
  return undefined
}

/** Approximates a text color from the rendered page: the pixel farthest from the paper color. */
export function sampleTextColor(canvas: HTMLCanvasElement, hit: Pick<SourceTextHit, 'x' | 'y' | 'width' | 'height'>): string | undefined {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return undefined
  const left = Math.floor(hit.x * canvas.width), top = Math.floor(hit.y * canvas.height)
  const width = Math.max(1, Math.min(canvas.width - left, Math.ceil(hit.width * canvas.width)))
  const height = Math.max(1, Math.min(canvas.height - top, Math.ceil(hit.height * canvas.height)))
  if (left < 0 || top < 0 || left >= canvas.width || top >= canvas.height) return undefined
  const data = context.getImageData(left, top, width, height).data
  const paper = [data[0], data[1], data[2]]
  let best = -1, color: number[] | undefined
  for (let i = 0; i < data.length; i += 4) {
    const distance = Math.abs(data[i] - paper[0]) + Math.abs(data[i + 1] - paper[1]) + Math.abs(data[i + 2] - paper[2])
    if (distance > best) { best = distance; color = [data[i], data[i + 1], data[i + 2]] }
  }
  if (!color || best < 30) return undefined
  return `#${color.map(v => v.toString(16).padStart(2, '0')).join('')}`
}

/** The paper color around a text run (most common pixel on the edges just outside it). */
export function sampleBackground(canvas: HTMLCanvasElement, hit: Pick<SourceTextHit, 'x' | 'y' | 'width' | 'height'>): string | undefined {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return undefined
  const left = Math.max(0, Math.floor(hit.x * canvas.width) - 3), top = Math.max(0, Math.floor(hit.y * canvas.height) - 3)
  const right = Math.min(canvas.width - 1, Math.ceil((hit.x + hit.width) * canvas.width) + 3)
  const bottom = Math.min(canvas.height - 1, Math.ceil((hit.y + hit.height) * canvas.height) + 3)
  if (right <= left || bottom <= top) return undefined
  const counts = new Map<string, number>()
  const add = (data: Uint8ClampedArray) => {
    for (let i = 0; i < data.length; i += 4) {
      const key = `#${[data[i], data[i + 1], data[i + 2]].map(v => v.toString(16).padStart(2, '0')).join('')}`
      counts.set(key, (counts.get(key) || 0) + 1)
    }
  }
  add(context.getImageData(left, top, right - left, 1).data)
  add(context.getImageData(left, bottom, right - left, 1).data)
  add(context.getImageData(left, top, 1, bottom - top).data)
  let best: string | undefined, most = 0
  for (const [color, count] of counts) if (count > most) { most = count; best = color }
  return best
}

/** Reads the text runs of a rendered page. Call after `page.render()` finished so fonts are loaded. */
export async function readTextHits(pdfPage: pdfjs.PDFPageProxy, viewport: pdfjs.PageViewport, zoom: number,
  pageNumber: number, cache: FontCache): Promise<SourceTextHit[]> {
  const content = await pdfPage.getTextContent()
  const ops = await pdfPage.getOperatorList()
  const textColors = operatorTextColors(ops)
  let currentFont = ''
  for (let i = 0; i < ops.fnArray.length; i++) {
    if (ops.fnArray[i] === pdfjs.OPS.setFont) currentFont = String(ops.argsArray[i][0])
    if (ops.fnArray[i] !== pdfjs.OPS.showText || !currentFont) continue
    const key = `${pageNumber}:${currentFont}`
    const mapping = cache.previewGlyphs.get(key) || new Map<string, string>()
    const codes = cache.originalCodes.get(key) || {}
    for (const glyph of ops.argsArray[i][0] as Array<{ unicode?: string; fontChar?: string; originalCharCode?: number } | number>) {
      if (typeof glyph !== 'number' && glyph.unicode && glyph.fontChar) {
        mapping.set(glyph.unicode, glyph.fontChar)
        if (glyph.originalCharCode !== undefined) codes[glyph.unicode] = glyph.originalCharCode
      }
    }
    cache.previewGlyphs.set(key, mapping)
    cache.originalCodes.set(key, codes)
  }
  const fontNames = new Map<string, string>()
  const occurrences = new Map<string, number>()
  const hits = content.items.filter(item => 'str' in item && item.str.trim()).map(item => {
    if (!('str' in item)) throw new Error('Metin okunamadı')
    if (!fontNames.has(item.fontName)) {
      try {
        const font = pdfPage.commonObjs.get(item.fontName)
        fontNames.set(item.fontName, font?.name || '')
        if (font?.loadedName && font?.data) cache.previewFonts.set(`${pageNumber}:${item.fontName}`, font.loadedName)
      } catch { fontNames.set(item.fontName, '') }
    }
    const transform = pdfjs.Util.transform(viewport.transform, item.transform)
    const [a, b, c, d] = item.transform as number[]
    const upright = Math.abs(b) < 1e-6 * Math.max(1, Math.abs(a)) && Math.abs(d) > 1e-6
    const skew = upright ? c / d : 0
    const size = upright ? Math.abs(d) * zoom : Math.hypot(transform[2], transform[3])
    const style = content.styles[item.fontName]
    const top = transform[5] - size * (style?.ascent ?? 0.9)
    const bottom = transform[5] - size * (style?.descent ?? -0.25)
    const height = Math.max(9, bottom - top)
    const inkTop = Math.min(top, transform[5] - size * 1.02)
    const inkBottom = Math.max(bottom, transform[5] + size * .3)
    // Counted per font, matching how the saved PDF looks the run up in the page content.
    const occurrenceKey = `${item.fontName}\u0000${item.str}`
    const occurrence = occurrences.get(occurrenceKey) ?? 0
    occurrences.set(occurrenceKey, occurrence + 1)
    return { text: item.str, x: transform[4] / viewport.width, y: top / viewport.height,
      width: Math.max(12, item.width * zoom) / viewport.width, height: height / viewport.height,
      size: size / zoom, fontFamily: style?.fontFamily, originalFontName: fontNames.get(item.fontName),
      previewFontId: item.fontName, baseline: transform[5] / viewport.height,
      color: takeColor(textColors, item.str.trim()), occurrence, inkTop: inkTop / viewport.height, inkBottom: inkBottom / viewport.height, skew,
      inkRight: (transform[4] + Math.max(12, item.width * zoom) + (Math.abs(skew) * 1.05 + .08) * size) / viewport.width }
  })
  // Some PDFs (Visio) draw the same text several times at the same place, with the box drawn
  // over the earlier copies. Offer one hit: saving deletes every copy by position.
  return hits.filter((hit, index) => !hits.slice(0, index).some(other => other.text === hit.text
    && Math.abs(other.x - hit.x) < .001 && Math.abs(other.baseline - hit.baseline) < .001))
}

/** Builds a replacement annotation that keeps the run's own font, size, color and position. */
export function replacementFor(hit: SourceTextHit, hits: SourceTextHit[], id: number, page: number,
  cache: FontCache, pagePixelWidth: number): Annotation {
  const following = hits.filter(other => other !== hit && other.x > hit.x
    && Math.abs(other.y - hit.y) < hit.height / 2).reduce((nearest, other) => Math.min(nearest, other.x), 1)
  const available = Math.min(1 - hit.x, Math.max(hit.width, .22), following - hit.x - 3 / (pagePixelWidth || 595))
  const above = hits.filter(other => other !== hit && other.y + other.height <= hit.y + hit.height / 2
    && other.x < hit.x + hit.width && other.x + other.width > hit.x)
    .reduce((lowest, other) => Math.max(lowest, other.y + other.height), 0)
  const maskTop = Math.min(hit.y, Math.max(hit.inkTop, above))
  const below = hits.filter(other => other !== hit && other.y >= hit.y + hit.height / 2
    && other.x < hit.x + hit.width && other.x + other.width > hit.x)
    .reduce((highest, other) => Math.min(highest, other.y), 1)
  const maskBottom = Math.max(hit.y + hit.height, Math.min(hit.inkBottom, below))
  return { id, page, type: 'text', x: hit.x, y: hit.y, width: Math.max(hit.width, available), maskTop, maskBottom,
    sourceX: hit.x, sourceY: hit.y, sourceWidth: Math.min(1 - hit.x, Math.max(hit.width, Math.min(hit.inkRight, following) - hit.x)), sourceHeight: hit.height, sourceSize: hit.size,
    sourceColor: hit.color, height: hit.height, text: hit.text, originalText: hit.text, size: hit.size,
    fontFamily: hit.fontFamily, originalFontName: hit.originalFontName, previewFontId: hit.previewFontId,
    baseline: hit.baseline, skew: hit.skew || undefined, occurrence: hit.occurrence, sourceCodes: { ...cache.originalCodes.get(`${page}:${hit.previewFontId || ''}`) },
    color: hit.color }
}

export const boldFontName = (name?: string) => /bold|black|semibold|demi|heavy/i.test(name || '')
export const italicFontName = (name?: string) => /italic|oblique/i.test(name || '')

/** The loaded PDF.js font that can draw every character of the item, if any. */
export function previewFont(item: Annotation, cache: FontCache): string | undefined {
  const key = `${item.page}:${item.previewFontId || ''}`
  const font = cache.previewFonts.get(key)
  const glyphs = cache.previewGlyphs.get(key)
  if (font && glyphs && [...(item.text || '')].every(char => char === '\n' || glyphs.has(char))) return font
  const installed = cache.systemFonts.get(item.originalFontName || '')
  if (installed) return installed
  if (/dejavusans/i.test(item.originalFontName || '')) return 'Eko PDF DejaVu'
  return undefined
}

export function previewText(item: Annotation, cache: FontCache): string {
  const font = previewFont(item, cache)
  if (!font || font === 'Eko PDF DejaVu' || cache.systemFonts.get(item.originalFontName || '') === font) return item.text || ''
  const glyphs = cache.previewGlyphs.get(`${item.page}:${item.previewFontId || ''}`)!
  // Spaces are often positioned rather than drawn, so their glyph may be absent from the subset.
  return [...(item.text || '')].map(char => /\s/.test(char) ? char : glyphs.get(char) || char).join('')
}

/** CSS fallback when the embedded font cannot draw the new characters. */
export function fallbackFontFamily(item: Annotation): string {
  const name = item.originalFontName || ''
  if (/times/i.test(name)) return '"Times New Roman", Times, serif'
  if (/courier/i.test(name)) return '"Courier New", monospace'
  if (/arial|helvetica/i.test(name)) return 'Arial, Helvetica, sans-serif'
  return item.fontFamily || '"Eko PDF Noto Latin", "Eko PDF Noto Ext", sans-serif'
}

/** Draws the replacement text onto its preview canvas with the original font. */
// Embedded subset fonts often have no space glyph (spaces are positioned, not drawn), so the
// canvas would draw spaces with zero width. Such spaces get a quarter-em gap, as on save.
function spaceWidth(context: CanvasRenderingContext2D, size: number) {
  const measured = context.measureText(' ').width
  return measured > size * 0.1 ? measured : size * 0.25
}
function lineWidth(context: CanvasRenderingContext2D, line: string, size: number) {
  return line.split(/( )/).reduce((sum, piece) => sum + (piece === ' ' ? spaceWidth(context, size) : context.measureText(piece).width), 0)
}
function drawLine(context: CanvasRenderingContext2D, line: string, size: number) {
  let x = 0
  for (const piece of line.split(/( )/)) {
    if (piece === ' ') { x += spaceWidth(context, size); continue }
    if (piece) context.fillText(piece, x, 0)
    x += context.measureText(piece).width
  }
}

export function drawReplacementPreview(target: HTMLCanvasElement, pageCanvas: HTMLCanvasElement,
  item: Annotation, zoom: number, cache: FontCache, redraw: () => void) {
  const font = previewFont(item, cache)
  if (!font) return
  const ratio = window.devicePixelRatio || 1
  const size = (item.size || 16) * zoom
  const lines = previewText(item, cache).split('\n')
  const context = target.getContext('2d')
  if (!context) return
  const weight = font === 'Eko PDF DejaVu' && boldFontName(item.originalFontName) ? 'bold ' : ''
  const fontSpec = `${weight}${size}px "${font}"`
  if (font === 'Eko PDF DejaVu' && !window.document.fonts.check(fontSpec)) {
    window.document.fonts.load(fontSpec).then(redraw).catch(() => {})
    return
  }
  context.font = fontSpec
  const scale = (item.size || 16) / (item.sourceSize || item.size || 16)
  const lineHeight = (item.sourceHeight ?? item.height) * pageCanvas.clientHeight * scale
  const baseline = ((item.baseline ?? item.y) - (item.sourceY ?? item.y)) * pageCanvas.clientHeight * scale
  const width = Math.max(item.width * pageCanvas.clientWidth, ...lines.map(line => lineWidth(context, line, size) + 2))
    + Math.abs(item.skew || 0) * size
  const height = Math.max(item.height * pageCanvas.clientHeight, baseline + lines.length * lineHeight)
  target.style.width = `${width}px`; target.style.height = `${height}px`
  target.width = Math.ceil(width * ratio); target.height = Math.ceil(height * ratio)
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.font = fontSpec
  context.textBaseline = 'alphabetic'
  context.fillStyle = item.color || '#000000'
  const skew = item.skew || 0
  lines.forEach((line, index) => {
    context.setTransform(ratio, 0, -skew * ratio, ratio, 0, (baseline + index * lineHeight) * ratio)
    drawLine(context, line, size)
  })
}
