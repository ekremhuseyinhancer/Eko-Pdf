import { PDFDocument, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import notoUrl from '@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff?url'

export type Annotation = {
  id: number; page: number; type: 'text' | 'image' | 'cover'; x: number; y: number;
  width: number; height: number; text?: string; size?: number; color?: string; data?: Uint8Array;
}

export async function exportPdf(source: Uint8Array, annotations: Annotation[], removed: number[], compact: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.load(source.slice(), { updateMetadata: false })
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(await fetch(notoUrl).then(r => { if (!r.ok) throw new Error('Yazı tipi indirilemedi.'); return r.arrayBuffer() }), { subset: true })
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
      const color = annotation.color || '#18243a'
      const [red, green, blue] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
      const size = annotation.size || 16
      const lines = (annotation.text || '').split('\n')
      lines.forEach((line, index) => page.drawText(line, {
        x, y: y + boxHeight - size * (index + 1.05), size, font,
        color: rgb(red, green, blue), maxWidth: boxWidth,
      }))
    }
  }
  for (const number of [...removed].sort((a, b) => b - a)) doc.removePage(number - 1)
  const normal = await doc.save({ useObjectStreams: true })
  if (!compact) return normal
  // Re-serialize with a different stream layout; keep the smaller valid PDF.
  const alternate = await doc.save({ useObjectStreams: false })
  return alternate.length < normal.length ? alternate : normal
}
