import { PDFDocument, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import latinUrl from '@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url'
import latinExtUrl from '@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff?url'

export type Annotation = {
  id: number; page: number; type: 'text' | 'image' | 'cover'; x: number; y: number;
  width: number; height: number; text?: string; size?: number; color?: string; data?: Uint8Array;
  originalText?: string; sourceWidth?: number; fontFamily?: string;
}

type TextRun = { text: string; font: import('pdf-lib').PDFFont }
function textRuns(text: string, latin: import('pdf-lib').PDFFont, extended: import('pdf-lib').PDFFont,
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
  const fontHeight = latin.heightAtSize(1)
  const fontDescent = fontHeight - latin.heightAtSize(1, { descender: false })
  const latinCharacters = new Set(latin.getCharacterSet())
  const extendedCharacters = new Set(extended.getCharacterSet())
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
      const runs = lines.map(line => textRuns(line, latin, extended, latinCharacters, extendedCharacters))
      const size = annotation.originalText !== undefined
        ? Math.min(annotation.size || 16,
          Math.max(1, boxWidth - 2) / Math.max(...runs.map(line => line.reduce((sum, run) => sum + run.font.widthOfTextAtSize(run.text, 1), 0)), .01),
          boxHeight / Math.max(.01, lines.length * fontHeight))
        : annotation.size || 16
      runs.forEach((line, index) => {
        let offset = 0
        for (const run of line) {
          page.drawText(run.text, { x: x + offset, y: y + size * fontDescent + size * (lines.length - index - 1) * fontHeight,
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
