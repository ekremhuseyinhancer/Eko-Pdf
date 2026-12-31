// Removes the glyphs of an edited text run from a page's content stream, so the old text is
// really gone from the saved PDF (not only covered by a white box).
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream,
  type PDFDocument, type PDFPage } from 'pdf-lib'
import { Encodings, Font as StandardFont } from '@pdf-lib/standard-fonts'

type Token =
  | { kind: 'number'; start: number; end: number; value: number }
  | { kind: 'name'; start: number; end: number; value: string }
  | { kind: 'string'; start: number; end: number; bytes: number[] }
  | { kind: 'open' | 'close' | 'dictOpen' | 'dictClose'; start: number; end: number }
  | { kind: 'operator'; start: number; end: number; value: string }
  | { kind: 'other'; start: number; end: number }

const WHITESPACE = new Set([0, 9, 10, 12, 13, 32])
const DELIMITERS = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37])

function tokenize(data: Uint8Array): Token[] {
  const tokens: Token[] = []
  let i = 0
  const n = data.length
  while (i < n) {
    const c = data[i]
    if (WHITESPACE.has(c)) { i++; continue }
    if (c === 37) { while (i < n && data[i] !== 10 && data[i] !== 13) i++; continue } // comment
    const start = i
    if (c === 40) { // literal string
      const bytes: number[] = []
      let depth = 1
      i++
      while (i < n && depth > 0) {
        const b = data[i]
        if (b === 92) {
          const next = data[i + 1]
          i += 2
          if (next === 110) bytes.push(10)
          else if (next === 114) bytes.push(13)
          else if (next === 116) bytes.push(9)
          else if (next === 98) bytes.push(8)
          else if (next === 102) bytes.push(12)
          else if (next === 13) { if (data[i] === 10) i++ }
          else if (next === 10) { /* line continuation */ }
          else if (next >= 48 && next <= 55) {
            let value = next - 48
            for (let k = 0; k < 2 && data[i] >= 48 && data[i] <= 55; k++) value = value * 8 + data[i++] - 48
            bytes.push(value & 255)
          } else bytes.push(next)
          continue
        }
        if (b === 40) depth++
        if (b === 41 && --depth === 0) { i++; break }
        bytes.push(b)
        i++
      }
      tokens.push({ kind: 'string', start, end: i, bytes })
    } else if (c === 60 && data[i + 1] === 60) { i += 2; tokens.push({ kind: 'dictOpen', start, end: i }) }
    else if (c === 62 && data[i + 1] === 62) { i += 2; tokens.push({ kind: 'dictClose', start, end: i }) }
    else if (c === 60) { // hex string
      i++
      let hex = ''
      while (i < n && data[i] !== 62) { if (!WHITESPACE.has(data[i])) hex += String.fromCharCode(data[i]); i++ }
      i++
      if (hex.length % 2) hex += '0'
      const bytes: number[] = []
      for (let k = 0; k < hex.length; k += 2) bytes.push(parseInt(hex.slice(k, k + 2), 16))
      tokens.push({ kind: 'string', start, end: i, bytes })
    } else if (c === 91) { i++; tokens.push({ kind: 'open', start, end: i }) }
    else if (c === 93) { i++; tokens.push({ kind: 'close', start, end: i }) }
    else if (c === 47) { // name
      i++
      while (i < n && !WHITESPACE.has(data[i]) && !DELIMITERS.has(data[i])) i++
      const raw = String.fromCharCode(...data.subarray(start + 1, i))
      tokens.push({ kind: 'name', start, end: i, value: raw.replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) })
    } else {
      while (i < n && !WHITESPACE.has(data[i]) && !DELIMITERS.has(data[i])) i++
      if (i === start) { i++; tokens.push({ kind: 'other', start, end: i }); continue }
      const word = String.fromCharCode(...data.subarray(start, i))
      if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) tokens.push({ kind: 'number', start, end: i, value: parseFloat(word) })
      else {
        tokens.push({ kind: 'operator', start, end: i, value: word })
        if (word === 'ID') { // inline image data: skip binary up to whitespace EI whitespace
          i++
          while (i < n && !(data[i] === 69 && data[i + 1] === 73 && WHITESPACE.has(data[i - 1])
            && (i + 2 >= n || WHITESPACE.has(data[i + 2])))) i++
          i += 2
          tokens.push({ kind: 'operator', start: i - 2, end: i, value: 'EI' })
        }
      }
    }
  }
  return tokens
}

type Operation = { operator: string; operands: Token[]; start: number; end: number }

function operations(tokens: Token[]): Operation[] {
  const result: Operation[] = []
  let operands: Token[] = []
  for (const token of tokens) {
    if (token.kind === 'operator') {
      result.push({ operator: token.value, operands, start: operands[0]?.start ?? token.start, end: token.end })
      operands = []
    } else operands.push(token)
  }
  return result
}

/** One drawn glyph of a show-text operation. */
type Glyph = { operation: number; code: number }

export type FontInfo = {
  key: string
  bytesPerCode: number
  /** Glyph width in text space units (1/1000 em). */
  width: (code: number) => number
}

/** Every font resource of the page that uses this font (a PDF may name the same font twice). */
export function fontInfos(doc: PDFDocument, page: PDFPage, baseFont: string): FontInfo[] {
  const found: FontInfo[] = []
  const fonts = page.node.Resources()?.lookupMaybe(PDFName.of('Font'), PDFDict)
  for (const [key, reference] of fonts?.entries() || []) {
    const font = doc.context.lookup(reference, PDFDict)
    if (font.get(PDFName.of('BaseFont'))?.toString().replace(/^\//, '') !== baseFont) continue
    const number = (value: unknown) => value instanceof PDFNumber ? value.asNumber() : undefined
    if (font.get(PDFName.of('Subtype'))?.toString() === '/Type0') {
      const descendant = font.lookupMaybe(PDFName.of('DescendantFonts'), PDFArray)?.lookup(0, PDFDict)
      const fallback = number(descendant?.lookup(PDFName.of('DW'))) ?? 1000
      const widths = new Map<number, number>()
      const list = descendant?.lookupMaybe(PDFName.of('W'), PDFArray)
      for (let i = 0; list && i < list.size();) {
        const first = number(list.lookup(i))!
        const next = list.lookup(i + 1)
        if (next instanceof PDFArray) {
          for (let k = 0; k < next.size(); k++) widths.set(first + k, number(next.lookup(k)) ?? fallback)
          i += 2
        } else {
          const last = number(next)!, width = number(list.lookup(i + 2)) ?? fallback
          for (let code = first; code <= last && code - first < 65536; code++) widths.set(code, width)
          i += 3
        }
      }
      found.push({ key: key.decodeText(), bytesPerCode: 2, width: code => widths.get(code) ?? fallback })
      continue
    }
    const first = number(font.lookup(PDFName.of('FirstChar'))) ?? 0
    const widths = font.lookupMaybe(PDFName.of('Widths'), PDFArray)
    const missing = number(font.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict)?.lookup(PDFName.of('MissingWidth'))) ?? 0
    found.push({ key: key.decodeText(), bytesPerCode: 1, width: code => {
      const value = widths && code >= first && code - first < widths.size() ? number(widths.lookup(code - first)) : undefined
      return value ?? missing
    } })
  }
  return found
}

function pageContent(doc: PDFDocument, page: PDFPage): Uint8Array | null {
  const contents = page.node.Contents()
  const streams: PDFStream[] = contents instanceof PDFArray
    ? contents.asArray().map(item => doc.context.lookup(item)).filter((item): item is PDFStream => item instanceof PDFStream)
    : contents instanceof PDFStream ? [contents] : []
  if (!streams.length) return null
  const parts: Uint8Array[] = []
  for (const stream of streams) {
    if (!(stream instanceof PDFRawStream)) return null
    try { parts.push(decodePDFRawStream(stream).decode()) } catch { return null }
  }
  const total = parts.reduce((sum, part) => sum + part.length + 1, 0)
  const joined = new Uint8Array(total)
  let offset = 0
  for (const part of parts) { joined.set(part, offset); offset += part.length; joined[offset++] = 10 }
  return joined
}

const number = (value: number) => {
  const text = (Math.round(value * 1000) / 1000).toString()
  return text === '-0' ? '0' : text
}
const hexString = (codes: number[], bytesPerCode: number) =>
  `<${codes.map(code => code.toString(16).padStart(bytesPerCode * 2, '0')).join('')}>`

/**
 * Deletes the glyphs of `text` (its `occurrence`-th match among runs drawn with this font) from the
 * page content. The space they took is kept, so text after them in the same line does not move.
 * Returns false when the run cannot be found, for example text inside a form XObject.
 */
export function removeTextRun(doc: PDFDocument, page: PDFPage, fonts: FontInfo[], text: string,
  codes: Record<string, number>, occurrence: number): boolean {
  const data = pageContent(doc, page)
  if (!data) return false
  const ops = operations(tokenize(data))
  const target: number[] = []
  for (const char of text) {
    if (/\s/.test(char)) continue
    const code = codes[char]
    if (!Number.isInteger(code)) return false
    target.push(code)
  }
  if (!target.length || !fonts.length) return false
  const bytesPerCode = fonts[0].bytesPerCode
  const spaceCode = Number.isInteger(codes[' ']) ? codes[' '] : bytesPerCode === 1 ? 32 : -1
  const fontOf = new Map<number, FontInfo>()

  // Walk the text objects, collecting glyphs drawn with the font, split into runs at each BT.
  type State = { font: string; size: number; charSpacing: number; wordSpacing: number; scale: number }
  let state: State = { font: '', size: 0, charSpacing: 0, wordSpacing: 0, scale: 1 }
  const saved: State[] = []
  const states = new Map<number, State>()
  const runs: Glyph[][] = [[]]
  ops.forEach((op, index) => {
    const values = op.operands
    const num = (i: number) => { const token = values[i]; return token?.kind === 'number' ? token.value : 0 }
    switch (op.operator) {
      case 'q': saved.push({ ...state }); break
      case 'Q': state = saved.pop() || state; break
      case 'BT': runs.push([]); break
      case 'Tf': state = { ...state, font: values[0]?.kind === 'name' ? values[0].value : '', size: num(1) }; break
      case 'Tc': state = { ...state, charSpacing: num(0) }; break
      case 'Tw': state = { ...state, wordSpacing: num(0) }; break
      case 'Tz': state = { ...state, scale: num(0) / 100 }; break
      case '"': state = { ...state, wordSpacing: num(0), charSpacing: num(1) }; break
    }
    if (!['Tj', 'TJ', "'", '"'].includes(op.operator)) return
    states.set(index, { ...state })
    const font = fonts.find(item => item.key === state.font)
    if (!font) { runs.push([]); return }
    fontOf.set(index, font)
    const run = runs[runs.length - 1]
    for (const token of values) {
      if (token.kind !== 'string') continue
      for (let k = 0; k + font.bytesPerCode <= token.bytes.length; k += font.bytesPerCode) {
        const code = font.bytesPerCode === 2 ? token.bytes[k] * 256 + token.bytes[k + 1] : token.bytes[k]
        run.push({ operation: index, code })
      }
    }
  })

  // Find the occurrence-th place where the run's drawn (non-space) glyphs spell the target.
  let seen = 0
  let match: Glyph[] | null = null
  for (const run of runs) {
    const drawn = run.filter(glyph => glyph.code !== spaceCode)
    for (let i = 0; i + target.length <= drawn.length && !match; i++) {
      if (target.every((code, k) => drawn[i + k].code === code)) {
        if (seen++ === occurrence) {
          const first = run.indexOf(drawn[i]), last = run.indexOf(drawn[i + target.length - 1])
          match = run.slice(first, last + 1)
        }
      }
    }
    if (match) break
  }
  if (!match) return false

  // Rewrite each affected operation as TJ, turning removed glyphs into equal-width gaps.
  const removed = new Set(match)
  const replacements = new Map<number, string>()
  for (const index of new Set(match.map(glyph => glyph.operation))) {
    const op = ops[index]
    const opState = states.get(index)!
    const font = fontOf.get(index)!
    const items: string[] = []
    let pending: number[] = []
    let gap = 0
    const flush = () => {
      if (pending.length) { items.push(hexString(pending, font.bytesPerCode)); pending = [] }
    }
    const all: Array<Glyph | number> = []
    // Recreate the operation's glyph order, keeping its own kerning numbers.
    let cursor = 0
    const runGlyphs = runs.flat().filter(glyph => glyph.operation === index)
    for (const token of op.operands) {
      if (token.kind === 'number' && op.operator === 'TJ') all.push(token.value)
      if (token.kind !== 'string') continue
      const count = Math.floor(token.bytes.length / font.bytesPerCode)
      for (let k = 0; k < count; k++) all.push(runGlyphs[cursor++])
    }
    for (const entry of all) {
      if (typeof entry === 'number') { flush(); gap += entry; continue }
      if (removed.has(entry)) {
        flush()
        // A TJ gap is scaled by the same horizontal scaling (Tz) as the glyph, so Tz cancels out.
        const advance = font.width(entry.code) / 1000 * opState.size + opState.charSpacing
          + (font.bytesPerCode === 1 && entry.code === 32 ? opState.wordSpacing : 0)
        gap -= opState.size ? advance * 1000 / opState.size : font.width(entry.code)
        continue
      }
      if (gap) { items.push(number(gap)); gap = 0 }
      pending.push(entry.code)
    }
    flush()
    if (gap) items.push(number(gap))
    const array = `[${items.join(' ')}] TJ`
    const prefix = op.operator === "'" ? 'T* ' : op.operator === '"'
      ? `${number((op.operands[0] as { value: number }).value)} Tw ${number((op.operands[1] as { value: number }).value)} Tc T* ` : ''
    replacements.set(index, prefix + array)
  }

  const encoder = new TextEncoder()
  const pieces: Uint8Array[] = []
  let position = 0
  for (const [index, replacement] of [...replacements].sort((a, b) => ops[a[0]].start - ops[b[0]].start)) {
    pieces.push(data.subarray(position, ops[index].start), encoder.encode(replacement))
    position = ops[index].end
  }
  pieces.push(data.subarray(position))
  const output = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0))
  let offset = 0
  for (const piece of pieces) { output.set(piece, offset); offset += piece.length }
  const stream = doc.context.flateStream(output)
  page.node.set(PDFName.of('Contents'), doc.context.register(stream) as PDFRef)
  return true
}

// ---------------------------------------------------------------------------------------------
// Position-based removal: the fallback when the run cannot be matched by its character codes,
// for example when the PDF splits a word over several text objects, uses an encoding the editor
// could not map, or draws the text inside a form XObject. Every glyph whose middle sits on the
// edited run's baseline, between its left and right edges, is deleted.

type Matrix = [number, number, number, number, number, number]
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]
/** m1 then m2 (row-vector convention used by PDF). */
const multiply = (m1: Matrix, m2: Matrix): Matrix => [
  m1[0] * m2[0] + m1[1] * m2[2], m1[0] * m2[1] + m1[1] * m2[3],
  m1[2] * m2[0] + m1[3] * m2[2], m1[2] * m2[1] + m1[3] * m2[3],
  m1[4] * m2[0] + m1[5] * m2[2] + m2[4], m1[4] * m2[1] + m1[5] * m2[3] + m2[5]]
const apply = (m: Matrix, x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]

/** The edited run as the editor saw it: fractions of the displayed (cropped, rotated) page. */
export type TextBox = { left: number; right: number; baseline: number }

type View = { toView: (x: number, y: number) => [number, number]; height: number }

function pageView(page: PDFPage): View {
  const box = page.getCropBox()
  const media = page.getMediaBox()
  const x0 = Math.max(box.x, media.x), y0 = Math.max(box.y, media.y)
  const x1 = Math.min(box.x + box.width, media.x + media.width), y1 = Math.min(box.y + box.height, media.y + media.height)
  const w = x1 - x0 || 1, h = y1 - y0 || 1
  const rotation = ((page.getRotation().angle % 360) + 360) % 360
  if (rotation === 90) return { toView: (x, y) => [(y - y0) / h, (x - x0) / w], height: w }
  if (rotation === 180) return { toView: (x, y) => [(x1 - x) / w, (y - y0) / h], height: h }
  if (rotation === 270) return { toView: (x, y) => [(y1 - y) / h, (x1 - x) / w], height: w }
  return { toView: (x, y) => [(x - x0) / w, (y1 - y) / h], height: h }
}

function fontsOf(doc: PDFDocument, resources: PDFDict | undefined): Map<string, FontInfo> {
  const result = new Map<string, FontInfo>()
  const fonts = resources?.lookupMaybe(PDFName.of('Font'), PDFDict)
  for (const [key, reference] of fonts?.entries() || []) {
    const font = doc.context.lookup(reference)
    if (!(font instanceof PDFDict)) continue
    const info = fontInfoFor(font, key.decodeText())
    if (info) result.set(key.decodeText(), info)
  }
  return result
}

function fontInfoFor(font: PDFDict, key: string): FontInfo | null {
  const number = (value: unknown) => value instanceof PDFNumber ? value.asNumber() : undefined
  if (font.get(PDFName.of('Subtype'))?.toString() === '/Type0') {
    const descendant = font.lookupMaybe(PDFName.of('DescendantFonts'), PDFArray)?.lookup(0, PDFDict)
    const fallback = number(descendant?.lookup(PDFName.of('DW'))) ?? 1000
    const widths = new Map<number, number>()
    const list = descendant?.lookupMaybe(PDFName.of('W'), PDFArray)
    for (let i = 0; list && i < list.size();) {
      const first = number(list.lookup(i))
      if (first === undefined) break
      const next = list.lookup(i + 1)
      if (next instanceof PDFArray) {
        for (let k = 0; k < next.size(); k++) widths.set(first + k, number(next.lookup(k)) ?? fallback)
        i += 2
      } else {
        const last = number(next) ?? first, width = number(list.lookup(i + 2)) ?? fallback
        for (let code = first; code <= last && code - first < 65536; code++) widths.set(code, width)
        i += 3
      }
    }
    return { key, bytesPerCode: 2, width: code => widths.get(code) ?? fallback }
  }
  const first = number(font.lookup(PDFName.of('FirstChar'))) ?? 0
  const widths = font.lookupMaybe(PDFName.of('Widths'), PDFArray)
  const missing = number(font.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict)?.lookup(PDFName.of('MissingWidth'))) ?? 0
  const fallback = font.get(PDFName.of('Subtype'))?.toString() === '/Type3' ? 0 : 500
  if (!widths) {
    const standard = standardWidths(font.get(PDFName.of('BaseFont'))?.toString().replace(/^\//, '') || '')
    if (standard) return { key, bytesPerCode: 1, width: code => standard(code) ?? (missing || fallback) }
  }
  return { key, bytesPerCode: 1, width: code => {
    const value = widths && code >= first && code - first < widths.size() ? number(widths.lookup(code - first)) : undefined
    return value ?? (missing || fallback)
  } }
}

const STANDARD = ['Courier', 'Courier-Bold', 'Courier-BoldOblique', 'Courier-Oblique', 'Helvetica', 'Helvetica-Bold',
  'Helvetica-BoldOblique', 'Helvetica-Oblique', 'Times-Roman', 'Times-Bold', 'Times-BoldItalic', 'Times-Italic', 'Symbol', 'ZapfDingbats']
let winAnsiNames: Map<number, string> | undefined

/** Widths of the standard 14 fonts, which PDFs may use without a Widths array (WinAnsi codes). */
function standardWidths(baseFont: string): ((code: number) => number | undefined) | null {
  let name = baseFont.replace(/^[A-Z]{6}\+/, '')
  const style = /bold/i.test(name) ? (/italic|oblique/i.test(name) ? 'BoldItalic' : 'Bold') : /italic|oblique/i.test(name) ? 'Italic' : ''
  if (!STANDARD.includes(name)) {
    if (/^(arial|helvetica)/i.test(name)) name = style ? `Helvetica-${style.replace('Italic', 'Oblique')}` : 'Helvetica'
    else if (/^times/i.test(name)) name = style ? `Times-${style}` : 'Times-Roman'
    else if (/^courier/i.test(name)) name = style ? `Courier-${style.replace('Italic', 'Oblique')}` : 'Courier'
    else return null
  }
  const metrics = StandardFont.load(name as never)
  if (!winAnsiNames) {
    winAnsiNames = new Map()
    for (const point of Encodings.WinAnsi.supportedCodePoints) {
      const { code, name: glyph } = Encodings.WinAnsi.encodeUnicodeCodePoint(point)
      winAnsiNames.set(code, glyph)
    }
  }
  return code => {
    const glyph = winAnsiNames!.get(code)
    return glyph ? metrics.getWidthOfGlyph(glyph) || undefined : undefined
  }
}

function decodeStream(stream: PDFStream): Uint8Array | null {
  if (!(stream instanceof PDFRawStream)) return null
  try { return decodePDFRawStream(stream).decode() } catch { return null }
}

/** Removes glyphs inside `box` from one content stream; returns the new bytes or null if nothing changed. */
function removeInContent(doc: PDFDocument, data: Uint8Array, resources: PDFDict | undefined, start: Matrix,
  view: View, box: TextBox, depth: number, replaceForm: (name: string, form: PDFRawStream) => void): Uint8Array | null {
  const ops = operations(tokenize(data))
  const fonts = fontsOf(doc, resources)
  type Graphics = { ctm: Matrix; font: string; size: number; charSpacing: number; wordSpacing: number; scale: number; leading: number; rise: number }
  let gs: Graphics = { ctm: start, font: '', size: 0, charSpacing: 0, wordSpacing: 0, scale: 1, leading: 0, rise: 0 }
  const stack: Graphics[] = []
  let tm: Matrix = IDENTITY, tlm: Matrix = IDENTITY
  type Hit = { code: number; advance: number; removed: boolean } | number
  const rewrites = new Map<number, { items: Hit[]; font: FontInfo; size: number; scale: number; prefix: string }>()

  const nextLine = (tx: number, ty: number) => { tlm = multiply([1, 0, 0, 1, tx, ty], tlm); tm = tlm }
  const show = (index: number, operands: Token[], prefix: string) => {
    const font = fonts.get(gs.font)
    if (!font) return
    const items: Hit[] = []
    let any = false
    for (const token of operands) {
      if (token.kind === 'number') {
        items.push(token.value)
        tm = multiply([1, 0, 0, 1, -token.value / 1000 * gs.size * gs.scale, 0], tm)
        continue
      }
      if (token.kind !== 'string') continue
      for (let k = 0; k + font.bytesPerCode <= token.bytes.length; k += font.bytesPerCode) {
        const code = font.bytesPerCode === 2 ? token.bytes[k] * 256 + token.bytes[k + 1] : token.bytes[k]
        const glyph = font.width(code) / 1000 * gs.size
        const advance = (glyph + gs.charSpacing + (font.bytesPerCode === 1 && code === 32 ? gs.wordSpacing : 0)) * gs.scale
        const full = multiply(tm, gs.ctm)
        const [mx, my] = apply(full, glyph * gs.scale / 2, gs.rise)
        const [u, v] = view.toView(mx, my)
        const [ox, oy] = apply(full, 0, 0)
        const [tx, ty] = apply(full, 0, gs.size)
        const height = Math.hypot(tx - ox, ty - oy)
        const inside = glyph > 0 && u >= box.left && u <= box.right
          && Math.abs(v - box.baseline) * view.height <= Math.max(1, height * 0.4)
        if (inside) any = true
        items.push({ code, advance, removed: inside })
        tm = multiply([1, 0, 0, 1, advance, 0], tm)
      }
    }
    if (any) rewrites.set(index, { items, font, size: gs.size, scale: gs.scale, prefix })
  }

  const forms = resources?.lookupMaybe(PDFName.of('XObject'), PDFDict)
  ops.forEach((op, index) => {
    const values = op.operands
    const num = (i: number) => { const token = values[i]; return token?.kind === 'number' ? token.value : 0 }
    switch (op.operator) {
      case 'q': stack.push({ ...gs }); break
      case 'Q': gs = stack.pop() || gs; break
      case 'cm': gs = { ...gs, ctm: multiply([num(0), num(1), num(2), num(3), num(4), num(5)], gs.ctm) }; break
      case 'BT': tm = IDENTITY; tlm = IDENTITY; break
      case 'Tf': gs = { ...gs, font: values[0]?.kind === 'name' ? values[0].value : '', size: num(1) }; break
      case 'Tc': gs = { ...gs, charSpacing: num(0) }; break
      case 'Tw': gs = { ...gs, wordSpacing: num(0) }; break
      case 'Tz': gs = { ...gs, scale: num(0) / 100 }; break
      case 'TL': gs = { ...gs, leading: num(0) }; break
      case 'Ts': gs = { ...gs, rise: num(0) }; break
      case 'Td': nextLine(num(0), num(1)); break
      case 'TD': gs = { ...gs, leading: -num(1) }; nextLine(num(0), num(1)); break
      case 'Tm': tm = tlm = [num(0), num(1), num(2), num(3), num(4), num(5)]; break
      case 'T*': nextLine(0, -gs.leading); break
      case 'Tj': case 'TJ': show(index, values, ''); break
      case "'": nextLine(0, -gs.leading); show(index, values, 'T* '); break
      case '"':
        gs = { ...gs, wordSpacing: num(0), charSpacing: num(1) }
        nextLine(0, -gs.leading)
        show(index, values.slice(2), `${number(num(0))} Tw ${number(num(1))} Tc T* `)
        break
      case 'Do': {
        if (depth > 6 || values[0]?.kind !== 'name') break
        const name = values[0].value
        const form = forms?.lookup(PDFName.of(name))
        if (!(form instanceof PDFRawStream) || form.dict.get(PDFName.of('Subtype'))?.toString() !== '/Form') break
        const content = decodeStream(form)
        if (!content) break
        const m = form.dict.lookupMaybe(PDFName.of('Matrix'), PDFArray)
        const matrix = (m && m.size() === 6 ? m.asArray().map(item => item instanceof PDFNumber ? item.asNumber() : 0) : IDENTITY) as Matrix
        const own = form.dict.lookupMaybe(PDFName.of('Resources'), PDFDict) || resources
        const nested = new Map<string, PDFRawStream>()
        const changed = removeInContent(doc, content, own, multiply(matrix, gs.ctm), view, box, depth + 1,
          (inner, copy) => nested.set(inner, copy))
        if (changed || nested.size) {
          const dict = form.dict.clone(doc.context)
          if (nested.size && own) {
            const ownCopy = own.clone(doc.context)
            const xobjects = (own.lookupMaybe(PDFName.of('XObject'), PDFDict) || doc.context.obj({})).clone(doc.context)
            for (const [inner, copy] of nested) xobjects.set(PDFName.of(inner), doc.context.register(copy))
            ownCopy.set(PDFName.of('XObject'), xobjects)
            dict.set(PDFName.of('Resources'), ownCopy)
          }
          dict.delete(PDFName.of('Filter')); dict.delete(PDFName.of('DecodeParms')); dict.delete(PDFName.of('Length'))
          const stream = doc.context.flateStream(changed || content, Object.fromEntries([...dict.entries()].map(([k, v]) => [k.decodeText(), v])))
          replaceForm(name, stream)
        }
        break
      }
    }
  })
  if (!rewrites.size) return null

  const encoder = new TextEncoder()
  const pieces: Uint8Array[] = []
  let position = 0
  for (const [index, { items, font, size, scale, prefix }] of [...rewrites].sort((a, b) => ops[a[0]].start - ops[b[0]].start)) {
    const parts: string[] = []
    let pending: number[] = []
    let gap = 0
    const flush = () => { if (pending.length) { parts.push(hexString(pending, font.bytesPerCode)); pending = [] } }
    for (const item of items) {
      if (typeof item === 'number') { flush(); gap += item; continue }
      if (item.removed) {
        flush()
        // TJ gaps are scaled by Tz like glyphs, so divide the scaled advance back out.
        gap -= size && scale ? item.advance * 1000 / (size * scale) : font.width(item.code)
        continue
      }
      if (gap) { parts.push(number(gap)); gap = 0 }
      pending.push(item.code)
    }
    flush()
    if (gap) parts.push(number(gap))
    pieces.push(data.subarray(position, ops[index].start), encoder.encode(`${prefix}[${parts.join(' ')}] TJ`))
    position = ops[index].end
  }
  pieces.push(data.subarray(position))
  const output = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0))
  let offset = 0
  for (const piece of pieces) { output.set(piece, offset); offset += piece.length }
  return output
}

/**
 * Deletes every glyph drawn inside the edited run's box: on its baseline, between its edges.
 * Text in form XObjects is handled too; a form is copied before it is changed, so other pages
 * that share it keep their text. Returns false when no glyph was found there.
 */
export function removeTextInBox(doc: PDFDocument, page: PDFPage, box: TextBox): boolean {
  const data = pageContent(doc, page)
  if (!data) return false
  const view = pageView(page)
  const resources = page.node.Resources()
  const replacedForms = new Map<string, PDFRawStream>()
  const output = removeInContent(doc, data, resources, IDENTITY, view, box, 0, (name, form) => replacedForms.set(name, form))
  if (!output && !replacedForms.size) return false
  if (replacedForms.size && resources) {
    const ownResources = resources.clone(doc.context)
    const xobjects = (resources.lookupMaybe(PDFName.of('XObject'), PDFDict) || doc.context.obj({})).clone(doc.context)
    for (const [name, form] of replacedForms) xobjects.set(PDFName.of(name), doc.context.register(form))
    ownResources.set(PDFName.of('XObject'), xobjects)
    page.node.set(PDFName.of('Resources'), ownResources)
  }
  if (output) page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(output)) as PDFRef)
  return true
}
