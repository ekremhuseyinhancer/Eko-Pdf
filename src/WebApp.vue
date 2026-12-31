<script setup lang="ts">
import { computed, markRaw, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import logo from './assets/eko-pdf-logo.png'
import { exportPdf, replacementChanged, type Annotation } from './web-pdf'
import SearchPanel from './SearchPanel.vue'
import FontPicker from './FontPicker.vue'
import { areaBetween, captureArea, copyImageToSystem, type Area } from './area-copy'
import { chosenFamily, createFontLibrary, fontLabel, type FontSelection } from './text-fonts'
import type { SearchLayer, SearchResult } from './pdf-search'
import { boldFontName, clearFontCache, createFontCache, drawReplacementPreview, fallbackFontFamily, italicFontName,
  previewFont as cachedPreviewFont, previewText as cachedPreviewText, readTextHits, replacementFor, sampleBackground, sampleTextColor,
  type SourceTextHit } from './pdf-text'
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Pipette, FilePlus2, FolderOpen, ImagePlus, Layers, MousePointer2, Redo2, Search, Trash2, Type, Undo2, ZoomIn, ZoomOut, Copy, Bold, Italic, Underline, Crop, ClipboardPaste, Eye, EyeOff, ArrowUp, ArrowDown } from 'lucide-vue-next'
import { dropSide, moveLayer, stepLayer } from './layer-order'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
type TextHit = SourceTextHit
const fileInput = ref<HTMLInputElement | null>(null)
const imageInput = ref<HTMLInputElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const document = shallowRef<pdfjs.PDFDocumentProxy | null>(null)
const original = shallowRef<Uint8Array | null>(null)
const name = ref('')
const page = ref(1)
const zoom = ref(1)
const annotations = ref<Annotation[]>([])
const removed = ref<number[]>([])
const selected = ref<number | null>(null)
const tool = ref<'select' | 'text' | 'cover' | 'image' | 'area'>('select')
const pendingImage = shallowRef<Uint8Array | null>(null)
const textHits = ref<TextHit[]>([])
const busy = ref(false)
const error = ref('')
const message = ref('PDF dosyan yalnızca bu tarayıcıda işlenir.')
const compact = ref(false)
const pickingColor = ref(false)
const history = ref<{ annotations: Annotation[]; removed: number[] }[]>([])
const future = ref<{ annotations: Annotation[]; removed: number[] }[]>([])
const visiblePages = computed(() => Array.from({ length: document.value?.numPages || 0 }, (_, i) => i + 1).filter(n => !removed.value.includes(n)))
const active = computed(() => annotations.value.find(a => a.id === selected.value))
const annotationsOnPage = computed(() => annotations.value.filter(a => a.page === page.value))
let nextId = 1
let renderJob: pdfjs.RenderTask | null = null
let drag: { id: number; x: number; y: number; width: number; height: number; size: number; startX: number; startY: number; resize: boolean } | null = null
const fonts = createFontCache()
// Installed fonts: only browsers with the Local Font Access API (Chrome, Edge) can list and read them.
type LocalFont = { fullName: string; postscriptName: string; blob(): Promise<Blob> }
const localFontApi = (window as unknown as { queryLocalFonts?: () => Promise<LocalFont[]> }).queryLocalFonts
let localFonts: LocalFont[] | null = null
async function queryLocalFonts() { if (!localFonts && localFontApi) localFonts = await localFontApi.call(window); return localFonts || [] }
const fontLibrary = createFontLibrary(localFontApi ? {
  systemFontNames: async () => [...new Set((await queryLocalFonts()).map(font => font.fullName))].sort((a, b) => a.localeCompare(b)),
  systemFont: async name => {
    const wanted = name.replace(/^[A-Z]{6}\+/, '').replace(/[^a-z0-9]/gi, '').toLowerCase()
    const font = (await queryLocalFonts()).find(item => [item.fullName, item.postscriptName].some(value => value.replace(/[^a-z0-9]/gi, '').toLowerCase() === wanted))
    return font ? new Uint8Array(await (await font.blob()).arrayBuffer()) : null
  },
} : {})
const pdfFontNames = computed(() => [...new Set(textHits.value.map(hit => hit.originalFontName).filter((value): value is string => !!value))])
function newTextFamily(item: Annotation) {
  const standard = (item.fontFamily || '').toLowerCase()
  // Saved with installed-metric Liberation fonts, which match Arial / Times New Roman / Courier New.
  return chosenFamily(fontLibrary, item.fontKey) || chosenFamily(fontLibrary,
    standard.includes('times') ? 'std:Times New Roman' : standard.includes('courier') ? 'std:Courier New' : 'std:Arial')!
}
function applyFont(item: Annotation, value: FontSelection) {
  item.fontKey = value.fontKey
  if (value.fontFamily) item.fontFamily = value.fontFamily
  if (value.bold !== undefined || value.italic !== undefined)
    item.style = { ...(item.style || {}), ...(value.bold !== undefined ? { bold: value.bold } : {}), ...(value.italic !== undefined ? { italic: value.italic } : {}) }
}
function changeFont(item: Annotation, value: FontSelection) {
  remember()
  if (item.originalText !== undefined) {
    item.fontKey = value.fontKey ?? (value.fontFamily && value.label !== 'Orijinal font' ? `std:${value.fontFamily}` : undefined)
    if (value.exact) message.value = `Yazı tipi: ${value.label}`
    return
  }
  applyFont(item, value)
  if (value.exact) message.value = `Yazı tipi: ${value.label}`
}
/** Gives a new text layer the PDF's own font, or the closest one when the PDF only has part of it. */
async function applyPdfFont(id: number, name: string, copied = false) {
  const selection = await fontLibrary.pdfFont(name, original.value)
  const item = annotations.value.find(entry => entry.id === id)
  if (!item) return
  applyFont(item, selection)
  message.value = selection.exact ? `${copied ? 'Aynı font' : 'Yakındaki yazının fontu'} (${selection.label}) uygulandı.`
    : `${fontLabel(name)} bu PDF'te eksik gömülü; en yakın font kullanıldı: ${selection.label}.`
}
function toggleStyle(item: Annotation, key: 'bold' | 'italic' | 'underline') {
  remember()
  item.style = { ...(item.style || {}), [key]: !item.style?.[key] }
}
const clipboard = shallowRef<Annotation | null>(null)
/** A copy of the layer, a little lower right. An edited PDF text becomes a new text layer in its font. */
function copyOf(item: Annotation, target: number, offset: number): Annotation {
  const id = nextId++
  const x = Math.min(1 - item.width, item.x + offset), y = Math.min(1 - item.height, item.y + offset)
  if (item.originalText !== undefined) return { id, page: target, type: 'text', x, y, width: Math.max(item.width, .1), height: Math.max(item.height, .02),
    text: item.text, size: item.size, color: item.color, style: {} }
  return { ...item, id, page: target, x, y, style: item.style ? { ...item.style } : undefined, data: item.data ? markRaw(item.data.slice()) : undefined }
}
function addCopy(copy: Annotation) {
  remember()
  annotations.value.push(copy)
  selected.value = copy.id
}
function duplicate(item: Annotation) {
  const copy = copyOf(item, item.page, .02)
  addCopy(copy)
  message.value = 'Katman kopyalandı.'
  if (item.originalText !== undefined && item.originalFontName) applyPdfFont(copy.id, item.originalFontName, true)
}
function paste() {
  const source = clipboard.value
  if (!source) return
  const copy = copyOf(source, page.value, source.page === page.value ? .02 : 0)
  addCopy(copy)
  message.value = 'Katman yapıştırıldı.'
  if (source.originalText !== undefined && source.originalFontName) applyPdfFont(copy.id, source.originalFontName, true)
  clipboard.value = copy
}

function remember() {
  history.value.push({ annotations: copyAnnotations(), removed: [...removed.value] })
  if (history.value.length > 40) history.value.shift()
  future.value = []
}
function copyAnnotations(): Annotation[] { return annotations.value.map(a => ({ ...a, data: a.data ? markRaw(a.data.slice()) : undefined })) }
function restore(stack: typeof history, other: typeof future) {
  const state = stack.value.pop()
  if (!state) return
  other.value.push({ annotations: copyAnnotations(), removed: [...removed.value] })
  annotations.value = state.annotations
  removed.value = state.removed
  selected.value = null
  if (!visiblePages.value.includes(page.value)) page.value = visiblePages.value[0] || 1
}
function undo() { restore(history, future) }
function redo() { restore(future, history) }
function imageUrl(data: Uint8Array) {
  let binary = ''
  for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192))
  return `data:${data[0] === 0x89 ? 'image/png' : 'image/jpeg'};base64,${btoa(binary)}`
}
function filePicker() { fileInput.value?.click() }
async function readFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    if (!/\.pdf$/i.test(file.name) || file.size > 75 * 1024 * 1024) throw new Error('75 MB altındaki bir PDF seç.')
    busy.value = true; error.value = ''
    const bytes = markRaw(new Uint8Array(await file.arrayBuffer()))
    const pdf = await pdfjs.getDocument({ data: bytes.slice(), fontExtraProperties: true }).promise
    await document.value?.destroy()
    document.value = pdf; original.value = bytes; name.value = file.name
    page.value = 1; annotations.value = []; removed.value = []; history.value = []; future.value = []
    selected.value = null; nextId = 1; clearFontCache(fonts); fontLibrary.resetPdf(); pickingColor.value = false
    message.value = `${file.name} açıldı. Düzenlemek için aracı seçip sayfaya tıkla.`
    await nextTick(); await render()
  } catch (e) { error.value = `PDF açılamadı: ${String(e)}` }
  finally { busy.value = false; (event.target as HTMLInputElement).value = '' }
}
// Renders run one at a time on the same canvas: a newer request cancels the running one and waits for it.
let renderQueue: Promise<void> = Promise.resolve()
let renderSequence = 0
function render() {
  const sequence = ++renderSequence
  renderJob?.cancel()
  renderQueue = renderQueue.then(() => sequence === renderSequence ? renderNow(sequence) : undefined)
  return renderQueue
}
async function renderNow(sequence: number) {
  if (!document.value || !canvas.value) return
  try {
    const pdfPage = await document.value.getPage(page.value)
    if (sequence !== renderSequence) return
    const viewport = pdfPage.getViewport({ scale: zoom.value })
    const ratio = window.devicePixelRatio || 1
    const target = canvas.value
    target.width = Math.ceil(viewport.width * ratio); target.height = Math.ceil(viewport.height * ratio)
    target.style.width = `${viewport.width}px`; target.style.height = `${viewport.height}px`
    renderJob = pdfPage.render({ canvasContext: target.getContext('2d')!, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] })
    try { await renderJob.promise } finally { renderJob = null }
    if (sequence !== renderSequence) return
    textHits.value = await readTextHits(pdfPage, viewport, zoom.value, page.value, fonts)
    await nextTick(); drawReplacementPreviews()
  } catch (e) { if (!(e instanceof Error && e.name === 'RenderingCancelledException')) error.value = String(e) }
}
watch([page, zoom], () => { nextTick(render) })
watch(annotations, () => { nextTick(drawReplacementPreviews) }, { deep: true, flush: 'post' })
function selectExisting(hit: TextHit, event: MouseEvent) {
  if (tool.value !== 'select') return
  event.stopPropagation()
  const existing = annotations.value.find(item => item.page === page.value && item.type === 'text'
    && item.originalText === hit.text && Math.abs((item.sourceX ?? item.x) - hit.x) < .0001
    && Math.abs((item.sourceY ?? item.y) - hit.y) < .0001)
  if (existing) { selected.value = existing.id; return }
  if (!hit.originalFontName || !original.value) { error.value = 'Bu metnin orijinal fontu belirlenemedi; fontunu değiştirmeden düzenlenemiyor.'; return }
  const color = hit.color || (canvas.value ? sampleTextColor(canvas.value, hit) : undefined) || '#000000'
  error.value = ''
  remember()
  const id = nextId++
  annotations.value.push({ ...replacementFor(hit, textHits.value, id, page.value, fonts, canvas.value?.clientWidth || 595),
    color, sourceColor: color, background: canvas.value ? sampleBackground(canvas.value, hit) : undefined })
  selected.value = id
  message.value = 'Metni sağdan düzenle. Eski yazı kaydederken PDF’ten silinir.'
}
function originalFontFamily(item: Annotation) {
  const chosen = chosenFamily(fontLibrary, item.fontKey)
  if (chosen) return chosen
  const embedded = previewFont(item)
  return embedded ? `"${embedded}"` : fallbackFontFamily(item)
}
function previewFont(item: Annotation) { return cachedPreviewFont(item, fonts) }
function previewText(item: Annotation) { return cachedPreviewText(item, fonts) }
function drawReplacementPreviews() {
  const pageCanvas = canvas.value
  if (!pageCanvas) return
  for (const item of annotationsOnPage.value) {
    const target = pageCanvas.parentElement?.querySelector<HTMLCanvasElement>(`canvas.web-replacement-canvas[data-id="${item.id}"]`)
    if (target) drawReplacementPreview(target, pageCanvas, item, zoom.value, fonts, drawReplacementPreviews)
  }
}
function maskStyle(item: Annotation) {
  const top = Math.min(item.sourceY ?? item.y, item.maskTop ?? item.y)
  const bottom = Math.max((item.sourceY ?? item.y) + (item.sourceHeight ?? item.height), item.maskBottom ?? 0)
  return { left: `${(item.sourceX ?? item.x) * 100}%`, top: `${top * 100}%`,
    width: `${(item.sourceWidth ?? item.width) * 100}%`, height: `${(bottom - top) * 100}%`, backgroundColor: item.background || '#ffffff' }
}
function originalFontWeight(item: Annotation) {
  return (item.fontKey || !previewFont(item)) && boldFontName(item.originalFontName) ? 'bold' : 'normal'
}
function replacementSize(item: Annotation) {
  return (item.size || 16) * zoom.value
}
function changeSize(item: Annotation, event: Event) {
  const size = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(size) || size < 1) return
  const previous = item.size || size
  item.size = size
  if (item.originalText !== undefined) item.height = Math.min(1 - item.y, Math.max(.003, item.height * size / previous))
}
function startColorPick(item: Annotation) {
  selected.value = item.id
  tool.value = 'select'
  pickingColor.value = true
  message.value = 'Damlalık açık: PDF sayfasında istediğin renge tıkla. İptal için Esc.'
}
function pickColor(event: MouseEvent) {
  if (!pickingColor.value || !active.value || !canvas.value) return
  event.preventDefault(); event.stopPropagation()
  const target = canvas.value
  const bounds = target.getBoundingClientRect()
  const x = Math.max(0, Math.min(target.width - 1, Math.floor((event.clientX - bounds.left) * target.width / bounds.width)))
  const y = Math.max(0, Math.min(target.height - 1, Math.floor((event.clientY - bounds.top) * target.height / bounds.height)))
  const pixels = target.getContext('2d')?.getImageData(x, y, 1, 1).data
  if (!pixels) return
  remember()
  active.value.color = `#${Array.from(pixels.slice(0, 3)).map(value => value.toString(16).padStart(2, '0')).join('')}`
  pickingColor.value = false
  message.value = `${active.value.color.toUpperCase()} rengi seçili katmana uygulandı.`
}
// Area copy: drag a box on the page; it is rendered at high resolution and copied as an image.
const areaStart = ref<{ x: number; y: number } | null>(null)
const areaBox = ref<Area | null>(null)
function paperPoint(event: PointerEvent) {
  const bounds = canvas.value!.getBoundingClientRect()
  return { x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height }
}
function startArea(event: PointerEvent) {
  if (tool.value !== 'area' || !canvas.value) return
  event.preventDefault()
  areaStart.value = paperPoint(event)
  areaBox.value = { ...areaStart.value, width: 0, height: 0 }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function moveArea(event: PointerEvent) { if (areaStart.value) areaBox.value = areaBetween(areaStart.value, paperPoint(event)) }
async function endArea() {
  const box = areaBox.value
  areaStart.value = null
  const bounds = canvas.value?.getBoundingClientRect()
  if (!box || !document.value || !bounds || box.width * bounds.width < 4 || box.height * bounds.height < 4) { areaBox.value = null; return }
  try {
    const png = markRaw(await captureArea(document.value, page.value, box))
    clipboard.value = { id: 0, page: page.value, type: 'image', ...box, data: png }
    const system = await copyImageToSystem(png)
    tool.value = 'select'
    message.value = `Alan kopyalandı. Ctrl/Cmd+V ya da “Yapıştır” ile görsel olarak ekle; başka sayfaya da yapıştırabilirsin.${system ? ' Başka uygulamalara da yapıştırılabilir.' : ''}`
  } catch (e) { error.value = String(e) } finally { areaBox.value = null }
}
function onPaste(event: ClipboardEvent) {
  if (!document.value || (event.target as HTMLElement | null)?.closest?.('input, textarea')) return
  const file = Array.from(event.clipboardData?.files || []).find(item => /^image\/(png|jpeg)$/.test(item.type))
  if (!file) return
  event.preventDefault()
  file.arrayBuffer().then(buffer => {
    const image = new Image()
    const url = URL.createObjectURL(file)
    image.onload = () => {
      URL.revokeObjectURL(url)
      const bounds = canvas.value?.getBoundingClientRect()
      const width = Math.min(.6, Math.max(.1, image.naturalWidth * .375 * zoom.value / (bounds?.width || 595)))
      const height = width * (bounds ? bounds.width / bounds.height : .707) * image.naturalHeight / image.naturalWidth
      remember()
      const id = nextId++
      annotations.value.push({ id, page: page.value, type: 'image', x: (1 - width) / 2, y: Math.max(0, (1 - height) / 2), width, height, data: markRaw(new Uint8Array(buffer)) })
      selected.value = id
      message.value = 'Panodaki görsel eklendi.'
    }
    image.src = url
  })
}
window.addEventListener('paste', onPaste)
function place(event: MouseEvent) {
  if (tool.value === 'select' || tool.value === 'area') { if (tool.value === 'select') selected.value = null; return }
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const x = Math.max(0, Math.min(.92, (event.clientX - bounds.left) / bounds.width))
  const y = Math.max(0, Math.min(.92, (event.clientY - bounds.top) / bounds.height))
  remember()
  const id = nextId++
  const data: Annotation = tool.value === 'image' && pendingImage.value
    ? { id, page: page.value, type: 'image', x, y, width: .24, height: .17, data: markRaw(pendingImage.value) }
    : tool.value === 'cover' ? { id, page: page.value, type: 'cover', x, y, width: .24, height: .06, color: '#ffffff' }
    : newText(id, x, y)
  annotations.value.push(data)
  if (data.type === 'text' && data.fontKey?.startsWith('pdf:')) {
    const name = data.fontKey.slice(4)
    data.fontKey = undefined
    applyPdfFont(id, name)
  }
  selected.value = id; tool.value = 'select'; pendingImage.value = null
}
/** New text takes the size and font of the nearest text on the page. */
function newText(id: number, x: number, y: number): Annotation {
  const bounds = canvas.value?.getBoundingClientRect()
  const nearest = textHits.value.map(hit => {
    const dx = (x - Math.max(hit.x, Math.min(x, hit.x + hit.width))) * (bounds?.width || 595)
    const dy = (y - Math.max(hit.y, Math.min(y, hit.y + hit.height))) * (bounds?.height || 842)
    return { hit, distance: Math.hypot(dx, dy) }
  }).sort((a, b) => a.distance - b.distance)[0]
  const reference = nearest && nearest.distance < 110 ? nearest.hit : undefined
  return { id, page: page.value, type: 'text', x, y, width: .3, height: .055, text: 'Yeni metin', size: reference ? Math.round(reference.size * 10) / 10 : 16,
    color: '#18243a', style: {}, fontKey: reference?.originalFontName ? `pdf:${reference.originalFontName}` : undefined }
}
async function readImage(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 15 * 1024 * 1024) { error.value = '15 MB altındaki PNG veya JPEG seç.'; return }
  pendingImage.value = markRaw(new Uint8Array(await file.arrayBuffer())); tool.value = 'image'
  message.value = 'Görseli yerleştirmek için sayfaya tıkla.'
  ;(event.target as HTMLInputElement).value = ''
}
function beginDrag(event: PointerEvent, annotation: Annotation, resize = false) {
  if (pickingColor.value || tool.value === 'area') return
  event.preventDefault(); event.stopPropagation(); selected.value = annotation.id; remember()
  drag = { id: annotation.id, x: annotation.x, y: annotation.y, width: annotation.width, height: annotation.height,
    size: annotation.size || 16, startX: event.clientX, startY: event.clientY, resize }
  const element = (event.currentTarget as HTMLElement).closest<HTMLElement>('.web-annotation')
  element?.setPointerCapture(event.pointerId)
}
function moveDrag(event: PointerEvent) {
  if (!drag || !canvas.value) return
  const annotation = annotations.value.find(a => a.id === drag!.id)
  if (!annotation) return
  const bounds = canvas.value.getBoundingClientRect()
  const dx = (event.clientX - drag.startX) / bounds.width
  const dy = (event.clientY - drag.startY) / bounds.height
  if (drag.resize) {
    annotation.width = Math.max(.01, Math.min(1 - annotation.x, drag.width + dx))
    annotation.height = Math.max(.01, Math.min(1 - annotation.y, drag.height + dy))
    if (annotation.type === 'text') annotation.size = Math.max(1, drag.size * annotation.height / drag.height)
  } else {
    annotation.x = Math.max(0, Math.min(1 - annotation.width, drag.x + dx))
    annotation.y = Math.max(0, Math.min(1 - annotation.height, drag.y + dy))
  }
}
function endDrag() { drag = null }
// Layer list as in Eko Studio: drag a row, or step the selected layer up and down.
const layerDrag = ref<number | null>(null)
const layerDrop = ref<{ id: number; where: 'above' | 'below' } | null>(null)
function layerDragStart(item: Annotation, event: DragEvent) {
  layerDrag.value = item.id
  event.dataTransfer?.setData('text/plain', String(item.id))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}
function layerDragOver(item: Annotation, event: DragEvent) {
  if (layerDrag.value === null || layerDrag.value === item.id) return
  event.preventDefault()
  layerDrop.value = { id: item.id, where: dropSide(event) }
}
function layerDropOn(item: Annotation) {
  const id = layerDrag.value, hint = layerDrop.value
  layerDrag.value = null; layerDrop.value = null
  if (id === null || !hint || hint.id !== item.id) return
  const next = moveLayer(annotations.value, id, item.id, hint.where)
  if (next === annotations.value) return
  remember(); annotations.value = next; selected.value = id
}
function stepSelected(up: boolean) {
  if (selected.value === null) return
  const next = stepLayer(annotations.value, selected.value, up)
  if (next) { remember(); annotations.value = next }
}
function canStep(up: boolean) { return selected.value !== null && !!stepLayer(annotations.value, selected.value, up) }
function toggleHidden(item: Annotation) { remember(); item.hidden = !item.hidden }
function deleteSelected() { if (selected.value === null) return; remember(); annotations.value = annotations.value.filter(a => a.id !== selected.value); selected.value = null }
function deletePage() {
  if (visiblePages.value.length < 2) return
  remember(); removed.value.push(page.value); page.value = visiblePages.value[0] || 1; selected.value = null
}
async function save() {
  if (!original.value) return
  try {
    busy.value = true; error.value = ''; message.value = 'PDF hazırlanıyor…'
    const output = await exportPdf(original.value, annotations.value, removed.value, compact.value, { fontBytes: fontLibrary.fontBytes })
    const filename = `${name.value.replace(/\.pdf$/i, '')}-duzenlenmis.pdf`
    const blob = new Blob([new Uint8Array(output)], { type: 'application/pdf' })
    const url = URL.createObjectURL(blob)
    const anchor = window.document.createElement('a'); anchor.href = url; anchor.download = filename
    window.document.body.append(anchor); anchor.click(); anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    message.value = `${filename} indirildi (${(output.length / 1024 / 1024).toFixed(2)} MB).`
  } catch (e) { error.value = `Kaydedilemedi: ${String(e)}` }
  finally { busy.value = false }
}
// Search sees the document as edited: new text is found, replaced old text is not.
const searchLayers = computed<SearchLayer[]>(() => annotations.value.flatMap(e => {
  if (e.hidden || !('text' in e) || typeof e.text !== 'string') return []
  const rect = { x: e.x, y: e.y, width: e.width, height: e.height }
  if (e.originalText !== undefined) return replacementChanged(e as Annotation) ? [{ page: e.page, text: e.text, rect,
    hides: { x: (e as Annotation).sourceX ?? e.x, y: (e as Annotation).sourceY ?? e.y, width: (e as Annotation).sourceWidth ?? e.width, height: (e as Annotation).sourceHeight ?? e.height } }] : []
  return [{ page: e.page, text: e.text, rect }]
}))
const searchOpen = ref(false)
const searchPanel = ref<InstanceType<typeof SearchPanel>>()
const searchResults = ref<SearchResult[]>([])
const activeResult = ref<SearchResult | null>(null)
const pageSearchResults = computed(() => searchResults.value.filter(result => result.page === page.value))
function openSearch() { if (!document.value) return; searchOpen.value = true; nextTick(() => searchPanel.value?.focus()) }
function closeSearch() { searchOpen.value = false; searchResults.value = []; activeResult.value = null }
function showResult(result: SearchResult | null, jump = true) {
  activeResult.value = result
  if (!result || !jump) return
  page.value = result.page
  nextTick(() => window.document.querySelector('.web-search-hit.current')?.scrollIntoView({ block: 'center', inline: 'nearest' }))
}
function onKeys(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') { event.preventDefault(); openSearch(); return }
  if (event.key === 'Escape' && pickingColor.value) { pickingColor.value = false; message.value = 'Damlalık kapatıldı.'; return }
  if ((event.target as HTMLElement).closest('input, textarea')) return
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo() }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd' && active.value) { event.preventDefault(); duplicate(active.value) }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c' && active.value) { event.preventDefault(); clipboard.value = { ...active.value }; message.value = 'Katman kopyalandı. Yapıştırmak için Ctrl/Cmd+V.' }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'v' && clipboard.value) { event.preventDefault(); paste() }
  if ((event.key === 'Backspace' || event.key === 'Delete') && selected.value) { event.preventDefault(); deleteSelected() }
}
window.addEventListener('keydown', onKeys)
onBeforeUnmount(() => { window.removeEventListener('keydown', onKeys); window.removeEventListener('paste', onPaste); document.value?.destroy() })
</script>

<template>
  <div class="web-editor">
    <input ref="fileInput" class="hidden" type="file" accept="application/pdf,.pdf" @change="readFile">
    <input ref="imageInput" class="hidden" type="file" accept="image/png,image/jpeg" @change="readImage">
    <header class="web-header"><a href="../" class="web-back"><ArrowLeft :size="17" /> Siteye dön</a><div class="web-brand"><img :src="logo" alt=""><strong>EKO <span>PDF</span></strong><small>Tarayıcı editörü</small></div><div class="web-head-actions"><button class="web-light" :disabled="busy" @click="filePicker"><FolderOpen :size="17" /> PDF aç</button><button class="web-primary" :disabled="!document || busy" @click="save"><Download :size="17" /> PDF indir</button></div></header>
    <div class="web-toolbar"><div class="web-tool-group"><button :class="{ current: tool === 'select' }" @click="tool = 'select'"><MousePointer2 :size="17" /> Seç</button><button :disabled="!document" :class="{ current: tool === 'text' }" @click="tool = 'text'"><Type :size="17" /> Metin</button><button :disabled="!document" @click="imageInput?.click()"><ImagePlus :size="17" /> Görsel</button><button :disabled="!document" :class="{ current: tool === 'cover' }" @click="tool = 'cover'"><FilePlus2 :size="17" /> Arka plan</button><button :disabled="!document" :class="{ current: tool === 'area' }" title="Sayfada bir alan seçip kopyala, sonra Ctrl/Cmd+V ile yapıştır" @click="tool = 'area'; message = 'Kopyalamak istediğin alanı fareyle çerçevele.'"><Crop :size="17" /> Alan kopyala</button><button v-if="clipboard" :disabled="!document" title="Kopyalananı bu sayfaya yapıştır (Ctrl/Cmd+V)" @click="paste"><ClipboardPaste :size="17" /> Yapıştır</button><button :disabled="!document" :class="{ current: searchOpen }" title="Belgede ara (Ctrl/Cmd+F)" @click="searchOpen ? closeSearch() : openSearch()"><Search :size="17" /> Ara</button></div><div class="web-tool-group"><button title="Geri al" :disabled="!history.length" @click="undo"><Undo2 :size="17" /></button><button title="İleri al" :disabled="!future.length" @click="redo"><Redo2 :size="17" /></button><span class="web-divider"></span><button :disabled="!document" @click="zoom = Math.max(.5, zoom - .1)"><ZoomOut :size="17" /></button><span class="web-zoom">{{ Math.round(zoom * 100) }}%</span><button :disabled="!document" @click="zoom = Math.min(2, zoom + .1)"><ZoomIn :size="17" /></button></div></div>
    <div class="web-status" :class="{ issue: error }">{{ error || message }}</div>
    <div class="web-layout"><aside class="web-pages"><div class="web-panel-heading">SAYFALAR <span>{{ visiblePages.length }}</span></div><template v-if="document"><button v-for="n in visiblePages" :key="n" class="web-page-thumb" :class="{ current: page === n }" @click="page = n"><span class="web-mini-page"><i></i><i></i><i></i></span>Sayfa {{ n }}</button><button class="web-delete-page" :disabled="visiblePages.length < 2" @click="deletePage"><Trash2 :size="15" /> Sayfayı sil</button></template></aside>
      <main class="web-stage"><SearchPanel v-if="document && searchOpen" ref="searchPanel" :pdf="document" :pages="visiblePages" :layers="searchLayers" @results="searchResults = $event" @active="(result, jump) => showResult(result, jump)" @close="closeSearch" /><div v-if="!document" class="web-empty"><div class="web-empty-icon"><img :src="logo" alt=""></div><span>HER ŞEY TARAYICINDA KALIR</span><h1>PDF’ni aç.<br>İstediğin gibi düzenle.</h1><p>Dosyan sunucuya gönderilmez. Düzenlemeyi bitirdiğinde yeni PDF’yi bilgisayarına indir.</p><button class="web-primary" @click="filePicker"><FolderOpen :size="18" /> Bilgisayarımdan PDF seç</button><small>PDF dosyaları · en fazla 75 MB</small></div>
        <template v-else><div class="web-page-navigation"><button :disabled="visiblePages.indexOf(page) <= 0" @click="page = visiblePages[visiblePages.indexOf(page) - 1]"><ChevronLeft :size="19" /></button><span>{{ visiblePages.indexOf(page) + 1 }} / {{ visiblePages.length }}</span><button :disabled="visiblePages.indexOf(page) >= visiblePages.length - 1" @click="page = visiblePages[visiblePages.indexOf(page) + 1]"><ChevronRight :size="19" /></button><strong>{{ name }}</strong></div><div class="web-scroll"><div class="web-paper" :class="{ placing: tool !== 'select' || pickingColor }" @click.capture="pickColor" @click="place" @pointerdown="startArea" @pointermove="moveArea" @pointerup="endArea"><div v-if="areaBox" class="web-area" :style="{ left: `${areaBox.x * 100}%`, top: `${areaBox.y * 100}%`, width: `${areaBox.width * 100}%`, height: `${areaBox.height * 100}%` }"></div><canvas ref="canvas"></canvas><div class="web-overlay"><template v-for="(result, index) in pageSearchResults" :key="`search-${index}`"><span v-for="(rect, part) in result.rects" :key="part" class="web-search-hit" :class="{ current: result === activeResult }" :style="{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%` }"></span></template><span v-for="item in annotationsOnPage.filter(item => !item.hidden && replacementChanged(item))" :key="`mask-${item.id}`" class="web-source-mask" :style="maskStyle(item)"></span><button v-for="(hit, index) in textHits" :key="index" class="web-text-hit" :style="{ left: `${hit.x * 100}%`, top: `${hit.y * 100}%`, width: `${hit.width * 100}%`, height: `${hit.height * 100}%` }" :title="`Metni düzenle: ${hit.text}`" @click="selectExisting(hit, $event)"></button><div v-for="item in annotationsOnPage" v-show="!item.hidden" :key="item.id" class="web-annotation" :class="[item.type, { selected: selected === item.id, replacement: item.originalText !== undefined, unchanged: item.originalText !== undefined && !replacementChanged(item) }]" :style="{ left: `${item.x * 100}%`, top: `${item.y * 100}%`, width: `${item.width * 100}%`, height: `${item.height * 100}%`, backgroundColor: item.type === 'cover' ? item.color || '#ffffff' : undefined, color: item.type === 'text' ? item.color : undefined, fontSize: item.type === 'text' && item.originalText === undefined ? `${replacementSize(item)}px` : undefined }" @click.stop="selected = item.id" @pointerdown="beginDrag($event, item)" @pointermove="moveDrag" @pointerup="endDrag" @pointercancel="endDrag"><template v-if="item.type === 'text' && item.originalText !== undefined"><template v-if="replacementChanged(item)"><canvas v-if="!item.fontKey && previewFont(item)" class="web-replacement-canvas" :data-id="item.id"></canvas><span v-else class="web-replacement-text" :style="{ fontSize: `${replacementSize(item)}px`, color: item.color, fontFamily: originalFontFamily(item), fontWeight: originalFontWeight(item), fontStyle: previewFont(item) && !item.fontKey ? 'normal' : italicFontName(item.originalFontName) || Math.abs(item.skew || 0) > .05 ? 'italic' : 'normal' }">{{ item.fontKey ? item.text : previewText(item) }}</span></template></template><span v-else-if="item.type === 'text'" class="web-new-text" :style="{ fontFamily: newTextFamily(item), fontWeight: item.style?.bold ? 'bold' : 'normal', fontStyle: item.style?.italic ? 'italic' : 'normal', textDecoration: item.style?.underline ? 'underline' : 'none' }">{{ item.text }}</span><img v-else-if="item.type === 'image' && item.data" :src="imageUrl(item.data)" alt="Eklenen görsel" draggable="false" @dragstart.prevent><span v-else></span><span v-if="selected === item.id" class="web-resize-handle" title="Boyutlandır" @pointerdown.stop="beginDrag($event, item, true)" @click.stop="selected = item.id"></span></div></div></div></div></template></main>
      <aside class="web-properties"><div class="web-panel-heading"><Layers :size="15" /> KATMANLAR</div><template v-if="document"><div v-for="item in annotationsOnPage.slice().reverse()" :key="item.id" class="web-layer" :class="{ current: selected === item.id, off: item.hidden, 'drop-above': layerDrop?.id === item.id && layerDrop.where === 'above', 'drop-below': layerDrop?.id === item.id && layerDrop.where === 'below' }" draggable="true" title="Sürükleyerek sırasını değiştir" @dragstart="layerDragStart(item, $event)" @dragover="layerDragOver(item, $event)" @dragleave="layerDrop = null" @drop.prevent="layerDropOn(item)" @dragend="layerDrag = null; layerDrop = null" @click="selected = item.id"><button type="button" class="web-layer-eye" :title="item.hidden ? 'Göster' : 'Gizle (kaydedilmez)'" @click.stop="toggleHidden(item)"><EyeOff v-if="item.hidden" :size="14" /><Eye v-else :size="14" /></button>{{ item.type === 'text' ? 'T' : item.type === 'image' ? '▧' : '□' }} <span>{{ item.type === 'text' ? item.text || 'Metin' : item.type === 'image' ? 'Görsel' : 'Arka plan' }}</span></div><div class="web-layer muted">▤ <span>PDF sayfası</span></div><div v-if="annotationsOnPage.length > 1" class="web-layer-steps"><button type="button" title="Bir üste taşı" :disabled="!canStep(true)" @click="stepSelected(true)"><ArrowUp :size="14" /> Yukarı</button><button type="button" title="Bir alta taşı" :disabled="!canStep(false)" @click="stepSelected(false)"><ArrowDown :size="14" /> Aşağı</button></div><div class="web-properties-title">ÖZELLİKLER</div><template v-if="active"><div v-if="active.type === 'text' && active.originalText === undefined" class="web-format"><button type="button" :class="{ current: active.style?.bold }" title="Kalın" @click="toggleStyle(active, 'bold')"><Bold :size="16" /></button><button type="button" :class="{ current: active.style?.italic }" title="İtalik" @click="toggleStyle(active, 'italic')"><Italic :size="16" /></button><button type="button" :class="{ current: active.style?.underline }" title="Altı çizili" @click="toggleStyle(active, 'underline')"><Underline :size="16" /></button></div><FontPicker v-if="active.type === 'text' && active.originalText === undefined" class="web-font" :library="fontLibrary" :pdf-fonts="pdfFontNames" :source="original" :font-key="active.fontKey" :font-family="active.fontFamily" @change="changeFont(active, $event)" /><FontPicker v-if="active.type === 'text' && active.originalText !== undefined" class="web-font" :library="fontLibrary" :pdf-fonts="pdfFontNames" :source="original" :font-key="active.fontKey" :original="active.originalFontName || ''" @change="changeFont(active, $event)" /><label v-if="active.type === 'text'">Metin<textarea v-model="active.text" rows="4" @focus="remember"></textarea></label><label v-if="active.type === 'text'">Boyut (pt)<input :value="active.size" type="number" min="1" max="200" step=".5" @focus="remember" @input="changeSize(active, $event)"></label><label v-if="active.type === 'text' || active.type === 'cover'">Renk<div class="web-color-control"><input v-model="active.color" type="color" @focus="remember"><button type="button" :class="{ current: pickingColor }" title="PDF üzerinden renk seç" @click="startColorPick(active)"><Pipette :size="17" /> Damlalık</button></div></label><label>Genişlik (%)<input v-model.number="active.width" type="number" min=".02" max="1" step=".01" @focus="remember"></label><label>Yükseklik (%)<input v-model.number="active.height" type="number" min=".02" max="1" step=".01" @focus="remember"></label><button class="web-copy" title="Ctrl/Cmd+D" @click="duplicate(active)"><Copy :size="16" /> {{ active.originalText !== undefined ? 'Bu fontla yeni metin ekle' : 'Katmanı kopyala' }}</button><button class="web-remove" @click="deleteSelected"><Trash2 :size="16" /> Katmanı sil</button></template><p v-else class="web-hint">Bir katman seç veya PDF üzerindeki metne tıkla.</p><div class="web-properties-title">KAYDETME</div><label class="web-checkbox"><input v-model="compact" type="checkbox"> Küçük dosyayı tercih et</label><p class="web-hint">Küçültme her PDF’de dosya boyutunu azaltmayabilir. Gizli bilgileri kaldırmak için arka plan katmanını kullanma.</p></template></aside></div>
  </div>
</template>

<style scoped>
@font-face{font-family:"Eko PDF Noto Latin";src:url("@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff") format("woff");font-weight:400;font-display:swap}
@font-face{font-family:"Eko PDF Noto Ext";src:url("@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff") format("woff");font-weight:400;font-display:swap}
@font-face{font-family:"Eko PDF DejaVu";src:url("./assets/fonts/DejaVuSans.ttf") format("truetype");font-weight:400;font-display:swap}
@font-face{font-family:"Eko PDF DejaVu";src:url("./assets/fonts/DejaVuSans-Bold.ttf") format("truetype");font-weight:700;font-display:swap}
.web-editor{height:100dvh;min-height:620px;display:flex;flex-direction:column;color:#1a283e;background:#f2f4f7;font-family:Inter,system-ui,-apple-system,sans-serif}.hidden{display:none}.web-header{height:70px;background:#fff;border-bottom:1px solid #e1e5eb;display:flex;align-items:center;justify-content:space-between;padding:0 28px;gap:20px}.web-back{display:flex;align-items:center;gap:8px;color:#68778b;text-decoration:none;font-size:13px}.web-brand{display:flex;align-items:center;gap:9px}.web-brand img{width:35px;height:35px;object-fit:contain}.web-brand strong{font-size:17px;letter-spacing:-.05em}.web-brand strong span{color:#d86b62}.web-brand small{color:#94a0ad;font-size:11px;border-left:1px solid #d9dfe6;padding-left:12px;margin-left:5px}.web-head-actions,.web-tool-group{display:flex;align-items:center;gap:8px}.web-header button,.web-toolbar button,.web-empty button{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:9px;padding:10px 15px;font-weight:650;font-size:13px}.web-primary{background:#d9675c;color:#fff;box-shadow:0 5px 16px #d9675c22}.web-primary:hover{background:#c6554a}.web-light{color:#27374e;background:#f3f5f8}.web-toolbar{height:54px;background:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 20px;border-bottom:1px solid #e1e5eb}.web-toolbar button{background:transparent;color:#5e6d80;padding:8px 11px}.web-toolbar button.current{background:#fff0ed;color:#b64e46}.web-toolbar button:hover{background:#f1f3f7}.web-divider{height:22px;border-left:1px solid #e2e6eb;margin:0 5px}.web-zoom{min-width:42px;text-align:center;color:#657488;font-size:12px}.web-status{height:34px;padding:8px 25px;background:#e9f0f8;color:#455e7d;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.web-status.issue{background:#fff0eb;color:#b64636}.web-layout{display:grid;grid-template-columns:174px minmax(0,1fr) 250px;min-height:0;flex:1}.web-pages,.web-properties{background:#fff;overflow:auto;padding:20px 16px}.web-pages{border-right:1px solid #e1e5eb}.web-properties{border-left:1px solid #e1e5eb}.web-panel-heading{font-size:11px;font-weight:800;letter-spacing:.13em;color:#8b98a8;display:flex;align-items:center;gap:8px;margin-bottom:20px}.web-panel-heading span{margin-left:auto}.web-page-thumb{display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;padding:10px;border:1px solid transparent;background:transparent;color:#53647a;border-radius:10px;font-size:12px;margin-bottom:8px}.web-page-thumb.current{border-color:#d76f65;background:#fff6f4;color:#26374c}.web-mini-page{width:70px;height:92px;background:#fff;box-shadow:0 2px 10px #17243a18;border:1px solid #e5e8ec;padding:18px 11px;display:flex;flex-direction:column;gap:7px}.web-mini-page i{display:block;height:3px;background:#d5dce5}.web-mini-page i:nth-child(2){width:75%}.web-mini-page i:nth-child(3){width:90%}.web-delete-page,.web-remove{display:flex;align-items:center;gap:7px;border:0;background:transparent;color:#a85149;font-size:12px;margin:18px auto}.web-stage{min-width:0;display:flex;flex-direction:column;background:#edf0f5;overflow:hidden}.web-empty{margin:auto;max-width:460px;padding:35px;text-align:center}.web-empty-icon{width:90px;height:90px;margin:0 auto 30px;border-radius:24px;background:#fff;display:grid;place-items:center;box-shadow:0 15px 35px #16263d15}.web-empty-icon img{width:63px}.web-empty>span{font-size:11px;letter-spacing:.16em;color:#c55f57;font-weight:800}.web-empty h1{font-size:clamp(30px,4vw,48px);line-height:1.13;letter-spacing:-.06em;margin:15px 0}.web-empty p{color:#68788a;line-height:1.7;margin-bottom:25px}.web-empty small{display:block;color:#9ba7b5;margin-top:17px}.web-page-navigation{height:47px;display:flex;align-items:center;justify-content:center;gap:7px;background:#fff;border-bottom:1px solid #e1e5eb;position:relative;font-size:12px}.web-page-navigation button{border:0;background:transparent;color:#6b7a8e}.web-page-navigation strong{position:absolute;right:20px;max-width:30%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#7b8998;font-weight:500}.web-scroll{overflow:auto;flex:1;padding:30px 40px}.web-paper{position:relative;width:fit-content;margin:0 auto;background:#fff;box-shadow:0 8px 35px #293a551c}.web-paper.placing{cursor:crosshair}.web-paper canvas{display:block}.web-overlay{position:absolute;inset:0}.web-text-hit{position:absolute;background:transparent;border:0;padding:0;cursor:text}.web-text-hit:hover{outline:1px solid #6d9ed4;background:#80b4ef20}.web-annotation{position:absolute;cursor:move;border:1px dashed transparent;white-space:pre-wrap;overflow:hidden;font-size:16px;line-height:1.2;touch-action:none}.web-annotation.text{padding:1px;color:#18243a}.web-annotation.cover{background:#fff}.web-annotation.image img{width:100%;height:100%;object-fit:fill}.web-annotation.selected{border:1px solid #3978cf;outline:3px solid #3978cf20}.web-annotation.selected:after{content:'';position:absolute;right:0;bottom:0;width:7px;height:7px;background:#3978cf}.web-layer{width:100%;text-align:left;display:flex;gap:10px;align-items:center;padding:10px 9px;border:0;border-radius:8px;background:#fff;color:#627389;font-size:12px}.web-layer span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.web-layer.current{background:#eff4ff;color:#315da7}.web-layer.muted{opacity:.6}.web-layer{cursor:grab}.web-layer.off>span{opacity:.45}.web-layer.drop-above{box-shadow:inset 0 2px 0 #3978cf}.web-layer.drop-below{box-shadow:inset 0 -2px 0 #3978cf}.web-layer-eye{display:flex;border:0;background:transparent;color:#8090a4;padding:0;cursor:pointer}.web-layer-steps{display:flex;gap:6px;margin-top:8px}.web-layer-steps button{flex:1;display:flex;align-items:center;justify-content:center;gap:4px;border:1px solid #dce2ea;border-radius:7px;background:#fff;color:#4f6075;font-size:12px;padding:6px}.web-layer-steps button:disabled{opacity:.4}.web-properties-title{border-top:1px solid #e7eaf0;padding-top:19px;margin:22px 0 14px;color:#8995a6;font-size:11px;font-weight:800;letter-spacing:.12em}.web-properties label{display:block;color:#637287;font-size:12px;margin:12px 0}.web-properties textarea,.web-properties input[type=number]{display:block;width:100%;border:1px solid #dce2ea;border-radius:7px;padding:8px;margin-top:6px;color:#23334a;background:#fff}.web-properties input[type=color]{display:block;margin-top:6px;width:44px;height:30px;border:0}.web-hint{font-size:12px;line-height:1.6;color:#8996a5}.web-checkbox{display:flex!important;gap:8px;align-items:center}.web-checkbox input{accent-color:#d9675c}@media(max-width:850px){.web-layout{grid-template-columns:minmax(0,1fr) 210px}.web-pages{display:none}.web-brand small,.web-back{display:none}.web-toolbar{overflow-x:auto;gap:15px}.web-toolbar button{white-space:nowrap}.web-scroll{padding:15px}.web-header{padding:0 12px}}@media(max-width:580px){.web-layout{grid-template-columns:1fr}.web-properties{display:none}.web-brand strong{font-size:14px}.web-header button{padding:8px!important;font-size:11px}.web-toolbar{height:50px}.web-toolbar button{font-size:11px;padding:6px}.web-zoom{display:none}}
.web-annotation.replacement{padding:0;white-space:nowrap;overflow:visible;line-height:1;cursor:text}.web-annotation.replacement.unchanged{background:transparent}.web-replacement-text{display:block;position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;white-space:nowrap;background:transparent;color:#18243a;font-family:"Eko PDF Noto Latin","Eko PDF Noto Ext",sans-serif;line-height:1.1}.web-search-hit{position:absolute;z-index:3;pointer-events:none;border-radius:2px;background:rgba(253,224,71,.45)}.web-search-hit.current{background:rgba(251,146,60,.45);box-shadow:0 0 0 2px #f97316}.web-source-mask{position:absolute;background:#fff;pointer-events:none}.web-resize-handle{position:absolute;z-index:2;right:-5px;bottom:-5px;width:12px;height:12px;background:#3978cf;border:1px solid #fff;border-radius:2px;cursor:nwse-resize;touch-action:none}.web-annotation.selected{overflow:visible}.web-annotation.selected:after{display:none}
.web-annotation{box-sizing:border-box;border:0;padding:0}
.web-annotation.text{padding:0}
.web-annotation.text:not(.replacement){font-family:"Eko PDF Noto Latin","Eko PDF Noto Ext",sans-serif;line-height:1.25}
.web-new-text{display:block;white-space:pre}
.web-area{position:absolute;z-index:6;pointer-events:none;border:2px dashed #3978cf;background:rgba(57,120,207,.1)}
.web-format{display:flex;gap:4px;border:1px solid #dce2ea;border-radius:8px;padding:3px;margin:12px 0}
.web-format button{flex:1;display:flex;justify-content:center;border:0;border-radius:6px;background:transparent;color:#52647b;padding:6px;cursor:pointer}
.web-format button.current{background:#edf4ff;color:#245aa9}
.web-font{margin:12px 0}
.web-font-name{font-size:12px;color:#637287;margin:12px 0;word-break:break-all}
.web-copy{display:flex;align-items:center;gap:7px;width:100%;justify-content:center;border:1px solid #cfe0f5;border-radius:8px;background:#fff;color:#245aa9;font-size:12px;font-weight:600;padding:8px;margin-top:14px;cursor:pointer}
.web-annotation.selected{border:0;outline:2px solid #3978cf;outline-offset:0}
.web-annotation.image img{pointer-events:none;user-select:none;-webkit-user-drag:none}
.web-replacement-canvas{display:block;position:absolute;left:0;top:0;pointer-events:none}
.web-color-control{display:flex;align-items:center;gap:10px;margin-top:6px}
.web-color-control input[type=color]{margin:0}
.web-color-control button{display:inline-flex;align-items:center;gap:6px;border:1px solid #dce2ea;border-radius:7px;background:#fff;color:#52647b;padding:6px 9px;cursor:pointer;font-size:12px}
.web-color-control button.current{border-color:#3978cf;background:#edf4ff;color:#245aa9}
</style>
