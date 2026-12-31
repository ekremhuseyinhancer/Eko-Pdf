// Copying a region of a PDF page: the area is rendered again at high resolution and
// becomes a PNG that can be pasted as an image layer (here or on another page).
import type * as pdfjs from 'pdfjs-dist'

/** A box on the page, as fractions of the page width and height (top-left origin). */
export type Area = { x: number; y: number; width: number; height: number }

/** PNG of `area` on `pageNumber`, rendered at `scale` (3 = 216 dpi, sharp when printed). */
export async function captureArea(pdf: pdfjs.PDFDocumentProxy, pageNumber: number, area: Area, scale = 3): Promise<Uint8Array> {
  const page = await pdf.getPage(pageNumber)
  const viewport = page.getViewport({ scale })
  const left = Math.floor(area.x * viewport.width), top = Math.floor(area.y * viewport.height)
  const width = Math.max(1, Math.ceil(area.width * viewport.width)), height = Math.max(1, Math.ceil(area.height * viewport.height))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  // Only the area is drawn: the page is shifted so the area's corner is at the canvas origin.
  await page.render({ canvasContext: context, viewport, transform: [1, 0, 0, 1, -left, -top] }).promise
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Seçilen alan kopyalanamadı.')
  return new Uint8Array(await blob.arrayBuffer())
}

/** Also puts the image on the system clipboard, so it can be pasted into other apps. Best effort. */
export async function copyImageToSystem(png: Uint8Array) {
  try {
    const ClipboardItemType = (window as unknown as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem
    if (!ClipboardItemType || !navigator.clipboard?.write) return false
    await navigator.clipboard.write([new ClipboardItemType({ 'image/png': new Blob([png.slice()], { type: 'image/png' }) })])
    return true
  } catch { return false }
}

/** Normalized box between two points given as page fractions. */
export function areaBetween(a: { x: number; y: number }, b: { x: number; y: number }): Area {
  const clamp = (value: number) => Math.max(0, Math.min(1, value))
  const x1 = clamp(Math.min(a.x, b.x)), x2 = clamp(Math.max(a.x, b.x))
  const y1 = clamp(Math.min(a.y, b.y)), y2 = clamp(Math.max(a.y, b.y))
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
}
