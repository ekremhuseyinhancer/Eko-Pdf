import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFStream, decodePDFRawStream, rgb, type PDFFont } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import latinUrl from '@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url'
import latinExtUrl from '@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff?url'
import boldLatinUrl from '@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff?url'
import boldLatinExtUrl from '@fontsource/noto-sans/files/noto-sans-latin-ext-700-normal.woff?url'

export type Annotation = {
  id: number; page: number; type: 'text' | 'image' | 'cover'; x: number; y: number;
  width: number; height: number; text?: string; size?: number; color?: string; data?: Uint8Array;
  originalText?: string; sourceWidth?: number; fontFamily?: string; originalFontName?: string; baseline?: number;
}

type TextRun = { text: string; font: PDFFont }
function textRuns(text: string, latin: PDFFont, extended: PDFFont,
  latinCharacters: Set<number>, extendedCharacters: Set<number>): TextRun[] {
  const runs: TextRun[] = []
  for (const character of text) {
    const point = character.codePointAt(0)!
    const font = latinCharacters.has(point) ? latin : extendedCharacters.has(point) ? extended : null
    if (!font) throw new Error(`Bu karakter kaydedilemiyor: ${character}`)
    const last = runs[runs.length - 1]
    if (last?.font === font) last.text += character
    else runs.push({ text: character, font })
  }
  return runs
}

async function originalFont(doc: PDFDocument, page: ReturnType<PDFDocument['getPage']>, name: string): Promise<PDFFont | null> {
  const resources = page.node.Resources()
  const fonts = resources?.lookupMaybe(PDFName.of('Font'), PDFDict)
  if (!fonts) return null
  for (const [, reference] of fonts.entries()) {
    const font = doc.context.lookup(reference, PDFDict)
    if (font.get(PDFName.of('BaseFont'))?.toString().replace(/^\//, '') !== name) continue
    const descendants = font.lookupMaybe(PDFName.of('DescendantFonts'), PDFArray)
    const descriptor = (descendants?.lookup(0, PDFDict) || font).lookupMaybe(PDFName.of('FontDescriptor'), PDFDict)
    if (!descriptor) return null
    const stream = descriptor.lookupMaybe(PDFName.of('FontFile2'), PDFStream)
      || descriptor.lookupMaybe(PDFName.of('FontFile3'), PDFStream)
      || descriptor.lookupMaybe(PDFName.of('FontFile'), PDFStream)
    if (!(stream instanceof PDFRawStream)) return null
    try { return await doc.embedFont(decodePDFRawStream(stream).decode(), { subset: true }) }
    catch { return null }
  }
  return null
}

export async function exportPdf(source: Uint8Array, annotations: Annotation[], removed: number[], compact: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.load(source.slice(), { updateMetadata: false })
  doc.registerFontkit(fontkit)
  const [latinBytes, extendedBytes] = await Promise.all([latinUrl, latinExtUrl].map(async url => {
    const response = await fetch(url)
    if (!response.ok) throw new Error('Yazı tipi indirilemedi.')
    return response.arrayBuffer()
  }))
  const latin = await doc.embedFont(latinBytes, { subset: true })
  const extended = await doc.embedFont(extendedBytes, { subset: true })
  const latinCharacters = new Set(latin.getCharacterSet())
  const extendedCharacters = new Set(extended.getCharacterSet())
  const originalFonts = new Map<string, PDFFont | null>()
  let boldFallback: Promise<[PDFFont, PDFFont]> | null = null
  async function boldFonts(): Promise<[PDFFont, PDFFont]> {
    if (!boldFallback) boldFallback = Promise.all([boldLatinUrl, boldLatinExtUrl].map(async url => {
      const response = await fetch(url)
      if (!response.ok) throw new Error('Kalın yazı tipi indirilemedi.')
      return doc.embedFont(await response.arrayBuffer(), { subset: true })
    })) as Promise<[PDFFont, PDFFont]>
    return boldFallback
  }
  for (const annotation of annotations) {
    if (removed.includes(annotation.page)) continue
    const page = doc.getPage(annotation.page - 1)
    const { width, height } = page.getSize()
    const x = annotation.x * width
    const y = (1 - annotation.y - annotation.height) * height
    const boxWidth = annotation.width * width
    const boxHeight = annotation.height * height
    if (annotation.type === 'cover') {
      page.drawRectangle({ x, y, width: boxWidth, height: boxHeight, color: rgb(1, 1, 1) })
    } else if (annotation.type === 'image' && annotation.data) {
      const bytes = annotation.data.slice()
      const picture = bytes[0] === 0x89 ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
      page.drawImage(picture, { x, y, width: boxWidth, height: boxHeight })
    } else if (annotation.type === 'text') {
      if (annotation.originalText !== undefined && annotation.text === annotation.originalText) continue
      if (annotation.originalText !== undefined) {
        page.drawRectangle({ x, y, width: (annotation.sourceWidth ?? annotation.width) * width,
          height: boxHeight, color: rgb(1, 1, 1) })
      }
      const color = annotation.color || '#18243a'
      const [red, green, blue] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
      const lines = (annotation.text || '').split('\n')
      let preferred: PDFFont | null = null
      if (annotation.originalFontName) {
        if (!originalFonts.has(annotation.originalFontName)) originalFonts.set(annotation.originalFontName,
          await originalFont(doc, page, annotation.originalFontName))
        preferred = originalFonts.get(annotation.originalFontName) || null
        if (preferred) {
          const characters = new Set(preferred.getCharacterSet())
          if ([...(annotation.text || '')].some(char => !characters.has(char.codePointAt(0)!))) preferred = null
        }
      }
      const [fallbackLatin, fallbackExtended] = !preferred && /bold|black|semibold|demi/i.test(annotation.originalFontName || '')
        ? await boldFonts() : [latin, extended]
      const fallbackLatinCharacters = preferred ? latinCharacters : new Set(fallbackLatin.getCharacterSet())
      const fallbackExtendedCharacters = preferred ? extendedCharacters : new Set(fallbackExtended.getCharacterSet())
      const runs = lines.map(line => preferred ? [{ text: line, font: preferred }]
        : textRuns(line, fallbackLatin, fallbackExtended, fallbackLatinCharacters, fallbackExtendedCharacters))
      const metricsFont = preferred || fallbackLatin
      const fontHeight = metricsFont.heightAtSize(1)
      const fontDescent = fontHeight - metricsFont.heightAtSize(1, { descender: false })
      const size = annotation.originalText !== undefined
        ? Math.min(annotation.size || 16,
          Math.max(1, boxWidth - 2) / Math.max(...runs.map(line => line.reduce((sum, run) => sum + run.font.widthOfTextAtSize(run.text, 1), 0)), .01),
          boxHeight / Math.max(.01, lines.length * fontHeight))
        : annotation.size || 16
      runs.forEach((line, index) => {
        let offset = 0
        for (const run of line) {
          page.drawText(run.text, { x: x + offset, y: (annotation.baseline !== undefined && annotation.originalText !== undefined
            ? (1 - annotation.baseline) * height : y + size * fontDescent)
            + size * (lines.length - index - 1) * fontHeight,
            size, font: run.font, color: rgb(red, green, blue) })
          offset += run.font.widthOfTextAtSize(run.text, size)
        }
      })
    }
  }
  for (const number of [...removed].sort((a, b) => b - a)) doc.removePage(number - 1)
  const normal = await doc.save({ useObjectStreams: true })
  if (!compact) return normal
  // Re-serialize with a different stream layout; keep the smaller valid PDF.
  const alternate = await doc.save({ useObjectStreams: false })
  return alternate.length < normal.length ? alternate : normal
}
