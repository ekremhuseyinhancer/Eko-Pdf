// Removes the glyphs of an edited text run from a page's content stream, so the old text is
// really gone from the saved PDF (not only covered by a white box).
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream,
  type PDFDocument, type PDFPage } from 'pdf-lib'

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
