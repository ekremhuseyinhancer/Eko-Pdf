<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import { getVersion } from '@tauri-apps/api/app'
import type { Update } from '@tauri-apps/plugin-updater'
import { fetchReleaseNotes, findUpdate, installUpdate, notesBetween, RELEASE_NOTES_PAGE, type ReleaseNote } from './updates'
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import ekoLogo from './assets/eko-pdf-logo.png'
import { exportPdf, replacementChanged, standardFontName, type Annotation } from './web-pdf'
import SearchPanel from './SearchPanel.vue'
import FontPicker from './FontPicker.vue'
import { areaBetween, captureArea, copyImageToSystem, type Area } from './area-copy'
import { chosenFamily, createFontLibrary, type FontSelection } from './text-fonts'
import type { SearchLayer, SearchResult } from './pdf-search'
import { boldFontName, clearFontCache, createFontCache, drawReplacementPreview, fallbackFontFamily, italicFontName,
  previewFont, previewText, readTextHits, replacementFor, sampleBackground, sampleTextColor, type SourceTextHit } from './pdf-text'
import { FilePlus2, FolderOpen, Save, Type, Image as ImageIcon, PenLine, Stamp, MousePointer2, Trash2, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, FileText, Plus, X, RotateCcw, Minimize2, Bold, Italic, Underline, Link2, Layers, Undo2, Redo2, Eye, Pipette, Download, Search, Copy, Crop, ClipboardPaste, EyeOff, ArrowUp, ArrowDown } from 'lucide-vue-next'
import { dropSide, moveLayer, stepLayer } from './layer-order'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
type Tool = 'select' | 'editText' | 'text' | 'image' | 'signature' | 'stamp' | 'cover' | 'area'
// An edit of text that already exists in the PDF. It carries the run's own font,
// character codes, color and baseline so saving keeps the original look.
type ReplaceEdit = Annotation & { kind: 'replaceText'; original: string; occurrence: number; text: string; size: number; color: string }
type Edit =
  | { kind: 'text'; page: number; x: number; y: number; text: string; size: number; color: string; bold: boolean; italic: boolean; underline: boolean; link: string; width: number; height: number; id: number; fontFamily?: string; fontKey?: string; sourceText?: string; sourceOccurrence?: number; hidden?: boolean }
  | ReplaceEdit
  | { kind: 'image'; page: number; x: number; y: number; width: number; height: number; data: string; id: number; hidden?: boolean }
  | { kind: 'cover'; page: number; x: number; y: number; width: number; height: number; id: number; hidden?: boolean }

const source = ref('')
const path = ref('')
const pdf = shallowRef<pdfjs.PDFDocumentProxy | null>(null)
const page = ref(1)
const zoom = ref(1)
const canvas = ref<HTMLCanvasElement | null>(null)
const pageHost = ref<HTMLDivElement | null>(null)
const scrollHost = ref<HTMLDivElement | null>(null)
const textInput = ref<HTMLTextAreaElement | null>(null)
const edits = ref<Edit[]>([])
const deleted = ref<number[]>([])
const selected = ref<number | null>(null)
const tool = ref<Tool>('select')
const busy = ref(false)
const error = ref('')
const note = ref('')
const imageData = ref('')
const imageInput = ref<HTMLInputElement | null>(null)
type TextHit = SourceTextHit & { page: number }
const fonts = createFontCache()
const fontLibrary = createFontLibrary({ systemFont: name => installedFont(name), systemFontNames: () => invoke<string[]>('system_fonts') })
const sourceBytes = computed(() => source.value ? toBytes(source.value) : null)
const pdfFontNames = computed(() => [...new Set(textHits.value.map(hit => hit.originalFontName).filter((name): name is string => !!name))])
const pickingColor = ref(false)
const textHits = ref<TextHit[]>([])
const saveDirectory = ref('')
const lastSaved = ref('')
const showLayers = ref(true)
const contextMenu = ref<{ x: number; y: number; id: number } | null>(null)
const guides = ref<{ x?: number; y?: number }>({})
type HistoryState = { edits: Edit[]; deleted: number[] }
const undoStack = ref<HistoryState[]>([])
const redoStack = ref<HistoryState[]>([])
let editBefore: HistoryState | null = null
type SaveResult = { path: string; before_bytes: number; after_bytes: number }
type SaveTarget = { path: string; exists: boolean; suggested_filename: string }
type SaveDraft = { compress: boolean; filename: string; path: string; exists: boolean; suggestion: string; checking: boolean; message: string }
const saveDraft = ref<SaveDraft | null>(null)
let saveCheck = 0
let saveCheckTimer: ReturnType<typeof setTimeout> | undefined
onMounted(async () => {
  try { saveDirectory.value = await invoke<string>('default_save_directory') }
  catch (e) { error.value = String(e) }
})
// Updates: the app only looks for a new version. Nothing is downloaded until the user presses Güncelle.
const update = shallowRef<Update | null>(null)
const appVersion = ref('')
const updateNotes = ref<ReleaseNote[]>([])
const updateDialog = ref(false)
const updateState = ref<{ installing: boolean; progress: number | null; error: string }>({ installing: false, progress: null, error: '' })
onMounted(async () => {
  appVersion.value = await getVersion().catch(() => '')
  const found = await findUpdate()
  if (!found) return
  update.value = found
  const notes = await fetchReleaseNotes()
  updateNotes.value = notesBetween(notes, found.currentVersion, found.version)
})
function openUpdateDialog() { updateState.value = { installing: false, progress: null, error: '' }; updateDialog.value = true }
async function startUpdate() {
  if (!update.value || updateState.value.installing) return
  updateState.value = { installing: true, progress: null, error: '' }
  try { await installUpdate(update.value, fraction => { updateState.value.progress = fraction }) }
  catch (e) { updateState.value = { installing: false, progress: null, error: String(e) } }
}
const nextId = ref(1)
const pageWidth = ref(595)
const pageHeight = ref(842)
const drag = ref<{ id: number; startX: number; startY: number; x: number; y: number; width: number; height: number; size: number; resize: boolean } | null>(null)
const visiblePages = computed(() => Array.from({ length: pdf.value?.numPages ?? 0 }, (_, i) => i + 1).filter(n => !deleted.value.includes(n)))
const currentEdits = computed(() => edits.value.filter(e => e.page === page.value))
const current = computed(() => edits.value.find(e => e.id === selected.value))
const friendlyDirectory = computed(() => saveDirectory.value === '/host-desktop' ? 'Mac Masaüstü' : saveDirectory.value.startsWith('/app') ? 'Mac’teki Eko PDF proje klasörü' : saveDirectory.value.startsWith('/host-documents') ? 'Mac Belgeler' : saveDirectory.value.startsWith('/host-downloads') ? 'Mac İndirilenler' : 'Seçilen klasör')
function snapshot(): HistoryState { return { edits: JSON.parse(JSON.stringify(edits.value)) as Edit[], deleted: [...deleted.value] } }
function checkpoint(before: HistoryState = snapshot()) { undoStack.value.push(before); redoStack.value = [] }
function restore(state: HistoryState) { edits.value = state.edits; deleted.value = state.deleted; selected.value = null; contextMenu.value = null; if (!visiblePages.value.includes(page.value)) page.value = visiblePages.value[0] ?? 1 }
function undo() { const previous = undoStack.value.pop(); if (!previous) return; redoStack.value.push(snapshot()); restore(previous) }
function redo() { const next = redoStack.value.pop(); if (!next) return; undoStack.value.push(snapshot()); restore(next) }
function beginEdit() { editBefore = snapshot() }
function finishEdit() { if (editBefore && JSON.stringify(editBefore) !== JSON.stringify(edits.value)) checkpoint(editBefore); editBefore = null }
function changeTextStyle(key: 'bold' | 'italic' | 'underline') {
  const edit = current.value
  if (!edit || edit.kind !== 'text') return
  checkpoint()
  edit[key] = !edit[key]
}
/** Uses the PDF's own font for a new text layer when it can be loaded (installed copy or embedded font). */
async function applyPdfFont(id: number, name: string, copied = false) {
  const selection = await fontLibrary.pdfFont(name, sourceBytes.value)
  const edit = edits.value.find(item => item.id === id)
  if (edit?.kind !== 'text') return
  applyFont(edit, selection)
  note.value = selection.exact ? `${copied ? 'Aynı font' : 'Yakındaki yazının fontu'} (${selection.label}) uygulandı.`
    : `${name.replace(/^[A-Z]{6}\+/, '')} bu PDF'te eksik gömülü ve bilgisayarda yok; en yakın font kullanıldı: ${selection.label}.`
}
function applyFont(edit: Extract<Edit, { kind: 'text' }>, value: FontSelection) {
  edit.fontKey = value.fontKey
  if (value.fontFamily) edit.fontFamily = value.fontFamily
  if (value.bold !== undefined) edit.bold = value.bold
  if (value.italic !== undefined) edit.italic = value.italic
}
function changeFont(edit: Edit | undefined, value: FontSelection) {
  if (edit?.kind === 'replaceText') {
    checkpoint()
    // Edited PDF text keeps its weight; a standard font is stored as std:Family.
    edit.fontKey = value.fontKey ?? (value.fontFamily && value.label !== 'Orijinal font' ? `std:${value.fontFamily}` : undefined)
    note.value = value.exact ? `Yazı tipi: ${value.label}` : note.value
    return
  }
  if (!edit || edit.kind !== 'text') return
  checkpoint()
  applyFont(edit, value)
  if (value.exact) note.value = `Yazı tipi: ${value.label}`
}
const clipboard = shallowRef<Edit | null>(null)
/** A copy of the layer, a little lower right. An edited PDF text becomes a new text layer in its font. */
function copyOf(edit: Edit, page: number, offset: number): Edit | null {
  const id = nextId.value++
  const x = Math.min(1 - edit.width, edit.x + offset), y = Math.min(1 - edit.height, edit.y + offset)
  if (edit.kind === 'replaceText') {
    return { kind: 'text', page, x, y, text: edit.text, size: edit.size, color: edit.color, bold: false, italic: false, underline: false, link: '',
      width: Math.max(edit.width, .1), height: Math.max(edit.height, .02), id, fontFamily: edit.fontFamily }
  }
  return { ...JSON.parse(JSON.stringify(edit)) as Edit, id, page, x, y }
}
function duplicateEdit(id: number) {
  const edit = edits.value.find(item => item.id === id)
  if (!edit) return
  const copy = copyOf(edit, edit.page, .02)
  if (!copy) return
  checkpoint()
  edits.value.push(copy)
  selected.value = copy.id
  contextMenu.value = null
  note.value = 'Katman kopyalandı.'
  if (edit.kind === 'replaceText' && edit.originalFontName) applyPdfFont(copy.id, edit.originalFontName, true)
}
function pasteEdit() {
  const source = clipboard.value
  if (!source) return
  const copy = copyOf(source, page.value, source.page === page.value ? .02 : 0)
  if (!copy) return
  checkpoint()
  edits.value.push(copy)
  selected.value = copy.id
  note.value = 'Katman yapıştırıldı.'
  if (source.kind === 'replaceText' && source.originalFontName) applyPdfFont(copy.id, source.originalFontName, true)
  clipboard.value = JSON.parse(JSON.stringify(copy)) as Edit
}
// Layer list as in Eko Studio: drag a row, or step the selected layer up and down.
const layerDrag = ref<number | null>(null)
const layerDrop = ref<{ id: number; where: 'above' | 'below' } | null>(null)
function layerDragStart(layer: Edit, event: DragEvent) {
  layerDrag.value = layer.id
  event.dataTransfer?.setData('text/plain', String(layer.id))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}
function layerDragOver(layer: Edit, event: DragEvent) {
  if (layerDrag.value === null || layerDrag.value === layer.id) return
  event.preventDefault()
  layerDrop.value = { id: layer.id, where: dropSide(event) }
}
function layerDropOn(layer: Edit) {
  const id = layerDrag.value, hint = layerDrop.value
  layerDrag.value = null; layerDrop.value = null
  if (id === null || !hint || hint.id !== layer.id) return
  const next = moveLayer(edits.value, id, layer.id, hint.where)
  if (next === edits.value) return
  checkpoint(); edits.value = next; selected.value = id
}
function stepSelected(up: boolean) {
  if (selected.value === null) return
  const next = stepLayer(edits.value, selected.value, up)
  if (next) { checkpoint(); edits.value = next }
}
function canStep(up: boolean) { return selected.value !== null && !!stepLayer(edits.value, selected.value, up) }
function toggleHidden(layer: Edit) { checkpoint(); layer.hidden = !layer.hidden }
function removeEdit(id: number) { checkpoint(); edits.value = edits.value.filter(e => e.id !== id); selected.value = null; contextMenu.value = null }
// Search sees the document as edited: new text is found, replaced old text is not.
const searchLayers = computed<SearchLayer[]>(() => edits.value.flatMap(e => {
  if (e.hidden || !('text' in e) || typeof e.text !== 'string') return []
  const rect = { x: e.x, y: e.y, width: e.width, height: e.height }
  if (isReplacement(e)) return replacementChanged(e as Annotation) ? [{ page: e.page, text: e.text, rect,
    hides: { x: (e as Annotation).sourceX ?? e.x, y: (e as Annotation).sourceY ?? e.y, width: (e as Annotation).sourceWidth ?? e.width, height: (e as Annotation).sourceHeight ?? e.height } }] : []
  return [{ page: e.page, text: e.text, rect }]
}))
const searchOpen = ref(false)
const searchPanel = ref<InstanceType<typeof SearchPanel>>()
const searchResults = ref<SearchResult[]>([])
const activeResult = ref<SearchResult | null>(null)
const pageSearchResults = computed(() => searchResults.value.filter(result => result.page === page.value))
function openSearch() { if (!pdf.value) return; searchOpen.value = true; nextTick(() => searchPanel.value?.focus()) }
function closeSearch() { searchOpen.value = false; searchResults.value = []; activeResult.value = null }
function showResult(result: SearchResult | null, jump = true) {
  activeResult.value = result
  if (!result || !jump) return
  setPage(result.page)
  nextTick(() => pageHost.value?.querySelector('.search-hit.current')?.scrollIntoView({ block: 'center', inline: 'nearest' }))
}
// Ctrl/Cmd+F works wherever the focus is.
window.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'f') { event.preventDefault(); openSearch() }
})
window.addEventListener('keydown', event => onKeydown(event))
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && pickingColor.value) { pickingColor.value = false; note.value = 'Damlalık kapatıldı.'; return }
  const target = event.target as HTMLElement
  if (target.matches('input, textarea, [contenteditable]')) return
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo() }
  else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo() }
  else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd' && selected.value !== null) { event.preventDefault(); duplicateEdit(selected.value) }
  else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c' && current.value) { event.preventDefault(); clipboard.value = JSON.parse(JSON.stringify(current.value)) as Edit; note.value = 'Katman kopyalandı. Yapıştırmak için Ctrl/Cmd+V.' }
  else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'v' && clipboard.value) { event.preventDefault(); pasteEdit() }
  else if ((event.key === 'Delete' || event.key === 'Backspace') && selected.value !== null) { event.preventDefault(); removeEdit(selected.value) }
  else if (event.key === 'PageDown' || (event.altKey && event.key === 'ArrowRight')) { event.preventDefault(); step(1) }
  else if (event.key === 'PageUp' || (event.altKey && event.key === 'ArrowLeft')) { event.preventDefault(); step(-1) }
}

function toBytes(base64: string) {
  const bin = atob(base64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}
/** Shows new text in the font it is saved with (the chosen font, else installed Arial / Times New Roman / Courier New). */
function newTextFamily(family?: string, key?: string) {
  const chosen = fontLibrary.family(key)
  if (chosen) return `"${chosen}", "Eko PDF Noto Latin", "Eko PDF Noto Ext", sans-serif`
  const standard = standardFontName(family, false, false)
  const stack = standard.startsWith('Times') ? 'Times New Roman", "Liberation Serif", "Times", serif'
    : standard.startsWith('Courier') ? 'Courier New", "Liberation Mono", "Courier", monospace'
    : 'Arial", "Liberation Sans", "Helvetica", sans-serif'
  return `"${stack.replace(/, (serif|sans-serif|monospace)$/, ', "Eko PDF Noto Latin", "Eko PDF Noto Ext", $1')}`
}
/** PNG and JPEG embed as they are; other formats (WebP, GIF…) are converted to PNG first. */
async function embeddableImage(base64: string): Promise<Uint8Array> {
  const bytes = toBytes(base64)
  if ((bytes[0] === 0x89 && bytes[1] === 0x50) || (bytes[0] === 0xff && bytes[1] === 0xd8)) return bytes
  const bitmap = await createImageBitmap(new Blob([bytes]))
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width; canvas.height = bitmap.height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Görsel PDF\'ye eklenemedi.')
  return new Uint8Array(await blob.arrayBuffer())
}
function toBase64(bytes: Uint8Array) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}
async function load(base64: string, filename: string) {
  note.value = 'PDF görüntüleme hazırlanıyor…'
  const document = await pdfjs.getDocument({ data: toBytes(base64), fontExtraProperties: true }).promise
  pdf.value?.destroy()
  pdf.value = document
  source.value = base64
  path.value = filename
  edits.value = []
  deleted.value = []
  page.value = 1
  selected.value = null
  textHits.value = []
  clearFontCache(fonts)
  fontLibrary.resetPdf()
  pickingColor.value = false
  undoStack.value = []
  redoStack.value = []
  contextMenu.value = null
  await render()
  if (scrollHost.value) scrollHost.value.scrollTop = 0
}
async function openPdf() {
  try {
    error.value = ''
    const file = await open({ multiple: false, defaultPath: saveDirectory.value || undefined, filters: [{ name: 'PDF', extensions: ['pdf'] }] })
    if (!file || typeof file !== 'string') return
    busy.value = true
    await load(await invoke<string>('read_pdf', { path: file }), file)
    lastSaved.value = ''
    note.value = 'PDF açıldı.'
  } catch (e) { error.value = String(e) } finally { busy.value = false }
}
async function viewSaved() {
  if (!lastSaved.value) return
  try {
    error.value = ''; busy.value = true
    await load(await invoke<string>('read_pdf', { path: lastSaved.value }), lastSaved.value)
    note.value = `Kaydedilen PDF görüntüleniyor: ${lastSaved.value}`
  } catch (e) { error.value = String(e) } finally { busy.value = false }
}
async function chooseDirectory() {
  try {
    error.value = ''
    const selected = await open({ directory: true, multiple: false, defaultPath: saveDirectory.value || undefined })
    if (typeof selected === 'string') { saveDirectory.value = selected; if (saveDraft.value) await inspectSaveTarget() }
  } catch (e) { error.value = String(e) }
}
let renderTask: pdfjs.RenderTask | null = null
// Renders run one at a time on the same canvas: a newer request cancels the running one and waits for it.
let renderQueue: Promise<void> = Promise.resolve()
let renderSequence = 0
function render() {
  const sequence = ++renderSequence
  renderTask?.cancel()
  renderQueue = renderQueue.then(() => sequence === renderSequence ? renderNow(sequence) : undefined)
  return renderQueue
}
async function renderNow(sequence: number) {
  await nextTick()
  if (!pdf.value || !canvas.value) return
  try {
    const p = await pdf.value.getPage(page.value)
    if (sequence !== renderSequence) return
    const viewport = p.getViewport({ scale: zoom.value })
    pageWidth.value = viewport.width
    pageHeight.value = viewport.height
    const c = canvas.value
    const scale = window.devicePixelRatio || 1
    c.width = Math.floor(viewport.width * scale)
    c.height = Math.floor(viewport.height * scale)
    c.style.width = `${viewport.width}px`
    c.style.height = `${viewport.height}px`
    const ctx = c.getContext('2d')!
    renderTask = p.render({ canvasContext: ctx, viewport, transform: scale === 1 ? undefined : [scale, 0, 0, scale, 0, 0] })
    try { await renderTask.promise } finally { renderTask = null }
    if (sequence !== renderSequence) return
    const pageNumber = page.value
    const hits = await readTextHits(p, viewport, zoom.value, pageNumber, fonts)
    textHits.value = hits.map(hit => ({ ...hit, page: pageNumber }))
    await nextTick(); drawPreviews()
  } catch (e) { if (!(e instanceof Error && e.name === 'RenderingCancelledException')) error.value = String(e) }
}
watch([page, zoom], render)
watch(edits, () => { nextTick(drawPreviews) }, { deep: true, flush: 'post' })
// Installed copies of the PDF's fonts let new letters (missing from an embedded subset)
// appear and save in the same typeface instead of a substitute.
const installedFontBytes = new Map<string, Promise<Uint8Array | null>>()
function installedFont(name: string): Promise<Uint8Array | null> {
  if (!installedFontBytes.has(name)) installedFontBytes.set(name, invoke<string | null>('system_font', { name })
    .then(data => data ? toBytes(data) : null).catch(() => null))
  return installedFontBytes.get(name)!
}
async function loadInstalledFont(name?: string) {
  if (!name || fonts.systemFonts.has(name)) return
  const bytes = await installedFont(name)
  if (!bytes || fonts.systemFonts.has(name)) return
  try {
    const family = `Eko Installed ${fonts.systemFonts.size + 1}`
    const face = new FontFace(family, bytes.slice().buffer)
    ;(window.document.fonts as FontFaceSet & { add(font: FontFace): void }).add(await face.load())
    fonts.systemFonts.set(name, family)
    drawPreviews()
  } catch { /* preview keeps the fallback font */ }
}
function isReplacement(edit: Edit | undefined): edit is ReplaceEdit { return edit?.kind === 'replaceText' }
function drawPreviews() {
  const pageCanvas = canvas.value
  if (!pageCanvas) return
  for (const edit of currentEdits.value) {
    if (!isReplacement(edit) || !replacementChanged(edit)) continue
    const target = pageHost.value?.querySelector<HTMLCanvasElement>(`canvas.replacement-canvas[data-id="${edit.id}"]`)
    if (target) drawReplacementPreview(target, pageCanvas, edit, zoom.value, fonts, drawPreviews)
  }
}
function maskStyle(edit: ReplaceEdit) {
  const top = Math.min(edit.sourceY ?? edit.y, edit.maskTop ?? edit.y)
  const bottom = Math.max((edit.sourceY ?? edit.y) + (edit.sourceHeight ?? edit.height), edit.maskBottom ?? 0)
  return { left: (edit.sourceX ?? edit.x) * 100 + '%', top: top * 100 + '%', width: (edit.sourceWidth ?? edit.width) * 100 + '%', height: (bottom - top) * 100 + '%', backgroundColor: edit.background || '#ffffff' }
}
function replacementStyle(edit: ReplaceEdit) {
  return { fontSize: `${edit.size * zoom.value}px`, color: edit.color, fontFamily: chosenFamily(fontLibrary, edit.fontKey) || fallbackFontFamily(edit),
    fontWeight: boldFontName(edit.originalFontName) ? 'bold' : 'normal',
    fontStyle: italicFontName(edit.originalFontName) || Math.abs(edit.skew || 0) > .05 ? 'italic' : 'normal' }
}
function changeReplacementSize(edit: ReplaceEdit, event: Event) {
  const size = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(size) || size < 1) return
  const previous = edit.size || size
  edit.size = size
  edit.height = Math.min(1 - edit.y, Math.max(.003, edit.height * size / previous))
}
function startColorPick() {
  if (!current.value || (current.value.kind !== 'replaceText' && current.value.kind !== 'text')) return
  tool.value = 'select'
  pickingColor.value = true
  note.value = 'Damlalık açık: PDF sayfasında istediğiniz renge tıklayın. İptal için Esc.'
}
function pickColor(event: MouseEvent) {
  const edit = current.value
  if (!pickingColor.value || !canvas.value || !edit || (edit.kind !== 'replaceText' && edit.kind !== 'text')) return
  event.preventDefault(); event.stopPropagation()
  const target = canvas.value
  const bounds = target.getBoundingClientRect()
  const x = Math.max(0, Math.min(target.width - 1, Math.floor((event.clientX - bounds.left) * target.width / bounds.width)))
  const y = Math.max(0, Math.min(target.height - 1, Math.floor((event.clientY - bounds.top) * target.height / bounds.height)))
  const pixels = target.getContext('2d')?.getImageData(x, y, 1, 1).data
  if (!pixels) return
  checkpoint()
  edit.color = `#${Array.from(pixels.slice(0, 3)).map(value => value.toString(16).padStart(2, '0')).join('')}`
  pickingColor.value = false
  note.value = `${edit.color.toUpperCase()} rengi seçili metne uygulandı.`
}
function selectExisting(hit: TextHit, event: MouseEvent) {
  if (pickingColor.value) return
  event.stopPropagation()
  const existing = edits.value.find(e => e.kind === 'replaceText' && e.page === hit.page && e.original === hit.text && e.occurrence === hit.occurrence)
  if (existing) { selected.value = existing.id; tool.value = 'select'; return }
  const color = hit.color || (canvas.value ? sampleTextColor(canvas.value, hit) : undefined) || '#000000'
  if (!hit.originalFontName) { error.value = 'Bu metnin orijinal fontu belirlenemedi; görünümü bozmadan düzenlenemiyor.'; return }
  error.value = ''
  checkpoint()
  const id = nextId.value++
  const item = replacementFor(hit, textHits.value.filter(other => other.page === hit.page), id, hit.page, fonts, pageWidth.value)
  const edit: ReplaceEdit = { ...item, kind: 'replaceText', original: hit.text, occurrence: hit.occurrence,
    text: hit.text, size: hit.size, color, sourceColor: color, background: canvas.value ? sampleBackground(canvas.value, hit) : undefined }
  edits.value.push(edit)
  loadInstalledFont(edit.originalFontName)
  selected.value = id
  tool.value = 'select'
  note.value = 'Sağ panelden metni, boyutu ve rengi değiştirin. Orijinal font, kalınlık ve renk korunur.'
}
function setPage(n: number) { if (visiblePages.value.includes(n)) { page.value = n; selected.value = null } }
function step(delta: number) { const i = visiblePages.value.indexOf(page.value); setPage(visiblePages.value[i + delta] ?? page.value) }
function onPageClick(event: MouseEvent) {
  contextMenu.value = null
  if (pickingColor.value) return
  if (!pdf.value || tool.value === 'select' || tool.value === 'editText' || tool.value === 'area') { selected.value = null; return }
  const rect = pageHost.value!.getBoundingClientRect()
  const x = Math.max(0, Math.min(.98, (event.clientX - rect.left) / rect.width))
  const y = Math.max(0, Math.min(.98, (event.clientY - rect.top) / rect.height))
  const id = nextId.value++
  if (tool.value === 'text') {
    const nearest = textHits.value.filter(hit => hit.page === page.value).map(hit => {
      const dx = (x - Math.max(hit.x, Math.min(x, hit.x + hit.width))) * rect.width
      const dy = (y - Math.max(hit.y, Math.min(y, hit.y + hit.height))) * rect.height
      return { hit, distance: Math.hypot(dx, dy) }
    }).sort((a, b) => a.distance - b.distance)[0]
    const reference = nearest && nearest.distance < 110 ? nearest.hit : undefined
    checkpoint()
    edits.value.push({ kind: 'text', page: page.value, x, y, text: 'Yeni metin', size: reference?.size ?? 16, color: '#142236', bold: false, italic: false, underline: false, link: '', width: .28, height: .04, id, fontFamily: reference?.fontFamily, sourceText: reference?.text, sourceOccurrence: reference?.occurrence })
    if (reference) note.value = `Yakındaki yazının boyutu (${Math.round(reference.size)} pt) uygulandı.`
    if (reference?.originalFontName) applyPdfFont(id, reference.originalFontName)
    nextTick(() => { textInput.value?.focus(); textInput.value?.select() })
  } else if (tool.value === 'cover') {
    checkpoint()
    edits.value.push({ kind: 'cover', page: page.value, x, y, width: .22, height: .05, id })
  } else if (imageData.value) {
    checkpoint()
    edits.value.push({ kind: 'image', page: page.value, x, y, width: .22, height: .14, data: imageData.value, id })
  } else { imageInput.value?.click(); return }
  selected.value = id
  tool.value = 'select'
}
function chooseImage(kind: Tool) { tool.value = kind; imageData.value = ''; imageInput.value?.click() }
async function onImage(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (file.size > 20 * 1024 * 1024) { error.value = 'Görsel 20 MB sınırını aşıyor.'; return }
  imageData.value = (await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(file)
  }))
  note.value = 'Görseli yerleştirmek için PDF sayfasına tıklayın.'
  ;(event.target as HTMLInputElement).value = ''
}
// Area copy: drag a box on the page; the box is rendered at high resolution and copied as an image.
const areaStart = ref<{ x: number; y: number } | null>(null)
const areaBox = ref<Area | null>(null)
function pagePoint(event: PointerEvent) {
  const rect = pageHost.value!.getBoundingClientRect()
  return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height }
}
function startArea(event: PointerEvent) {
  if (tool.value !== 'area' || !pageHost.value) return
  event.preventDefault()
  areaStart.value = pagePoint(event)
  areaBox.value = { ...areaStart.value, width: 0, height: 0 }
  pageHost.value.setPointerCapture(event.pointerId)
}
function moveArea(event: PointerEvent) { if (areaStart.value) areaBox.value = areaBetween(areaStart.value, pagePoint(event)) }
async function endArea() {
  const box = areaBox.value
  areaStart.value = null
  if (!box || !pdf.value) { areaBox.value = null; return }
  if (box.width * pageWidth.value < 4 || box.height * pageHeight.value < 4) { areaBox.value = null; return }
  try {
    const png = await captureArea(pdf.value, page.value, box)
    clipboard.value = { kind: 'image', page: page.value, ...box, data: toBase64(png), id: 0 }
    const system = await copyImageToSystem(png)
    tool.value = 'select'
    note.value = `Alan kopyalandı. Ctrl/Cmd+V ya da “Yapıştır” ile görsel olarak ekle; başka sayfaya da yapıştırabilirsin.${system ? ' Başka uygulamalara da yapıştırılabilir.' : ''}`
  } catch (e) { error.value = String(e) } finally { areaBox.value = null }
}
// An image copied in another app (screenshot, browser…) is pasted as an image layer.
window.addEventListener('paste', async event => {
  if (!pdf.value || (event.target as HTMLElement | null)?.closest?.('input, textarea')) return
  const file = Array.from(event.clipboardData?.files || []).find(item => /^image\/(png|jpeg)$/.test(item.type))
  if (!file) return
  event.preventDefault()
  const data = toBase64(new Uint8Array(await file.arrayBuffer()))
  const size = await new Promise<{ width: number; height: number }>(resolve => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
    image.onerror = () => resolve({ width: 400, height: 300 })
    image.src = `data:${file.type};base64,${data}`
  })
  // Screen pixels (often retina, 2x) to page size, at most 60% of the page width.
  const width = Math.min(.6, Math.max(.1, size.width * .375 * zoom.value / pageWidth.value))
  const height = width * pageWidth.value / pageHeight.value * size.height / size.width
  checkpoint()
  const id = nextId.value++
  edits.value.push({ kind: 'image', page: page.value, x: (1 - width) / 2, y: Math.max(0, (1 - height) / 2), width, height, data, id })
  selected.value = id
  note.value = 'Panodaki görsel eklendi.'
})
function startDrag(event: PointerEvent, edit: Edit, resize = false) {
  if (pickingColor.value || tool.value === 'area') return
  event.stopPropagation()
  beginEdit()
  selected.value = edit.id
  drag.value = { id: edit.id, startX: event.clientX, startY: event.clientY, x: edit.x, y: edit.y, width: edit.width, height: edit.height, size: 'size' in edit ? edit.size : 0, resize }
  const element = (event.currentTarget as HTMLElement).closest<HTMLElement>('.pdf-edit')
  element?.setPointerCapture(event.pointerId)
}
function moveDrag(event: PointerEvent) {
  if (!drag.value) return
  const e = edits.value.find(item => item.id === drag.value!.id)
  if (!e) return
  const dx = (event.clientX - drag.value.startX) / pageWidth.value
  const dy = (event.clientY - drag.value.startY) / pageHeight.value
  if (drag.value.resize && e.kind === 'replaceText') {
    e.width = Math.max(.01, Math.min(1 - e.x, drag.value.width + dx)); e.height = Math.max(.005, Math.min(1 - e.y, drag.value.height + dy))
    e.size = Math.max(1, drag.value.size * e.height / drag.value.height); guides.value = {}
  } else if (drag.value.resize) { e.width = Math.max(.025, Math.min(1 - e.x, drag.value.width + dx)); e.height = Math.max(.018, Math.min(1 - e.y, drag.value.height + dy)); guides.value = {} }
  else {
    e.x = Math.max(0, Math.min(1 - e.width, drag.value.x + dx)); e.y = Math.max(0, Math.min(1 - e.height, drag.value.y + dy))
    const toleranceX = 6 / pageWidth.value, toleranceY = 6 / pageHeight.value
    const xTargets = [.5, ...textHits.value.filter(item => item.page === page.value).flatMap(item => [item.x, item.x + item.width / 2, item.x + item.width]), ...currentEdits.value.filter(item => item.id !== e.id).flatMap(item => [item.x, item.x + item.width / 2, item.x + item.width])]
    const yTargets = [.5, ...textHits.value.filter(item => item.page === page.value).flatMap(item => [item.y, item.y + item.height / 2, item.y + item.height]), ...currentEdits.value.filter(item => item.id !== e.id).flatMap(item => [item.y, item.y + item.height / 2, item.y + item.height])]
    guides.value = {}
    for (const point of xTargets) {
      if (Math.abs(e.x + e.width / 2 - point) < toleranceX) { e.x = point - e.width / 2; guides.value.x = point; break }
      if (Math.abs(e.x - point) < toleranceX) { e.x = point; guides.value.x = point; break }
    }
    for (const point of yTargets) {
      if (Math.abs(e.y + e.height / 2 - point) < toleranceY) { e.y = point - e.height / 2; guides.value.y = point; break }
      if (Math.abs(e.y - point) < toleranceY) { e.y = point; guides.value.y = point; break }
    }
  }
}
function endDrag() { if (drag.value) finishEdit(); drag.value = null; guides.value = {} }
function deletePage() {
  if (visiblePages.value.length <= 1) return
  checkpoint()
  const next = visiblePages.value.find(n => n > page.value) ?? visiblePages.value.find(n => n < page.value)!
  deleted.value.push(page.value)
  page.value = next
}
function filenameFor(compress: boolean) {
  const original = path.value.split(/[\\/]/).pop()?.replace(/\.pdf$/i, '').replace(/-(duzenlenmis|kucultulmus)(-\d+)?$/i, '') || 'belge'
  return `${original}-${compress ? 'kucultulmus' : 'duzenlenmis'}.pdf`
}
function formatBytes(bytes: number) { return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : `${(bytes / 1024).toFixed(1)} KB` }
async function savePdf(compress = false) {
  if (!source.value) return
  try {
    error.value = ''
    const directory = saveDirectory.value || await invoke<string>('default_save_directory')
    saveDirectory.value = directory
    saveDraft.value = { compress, filename: filenameFor(compress), path: '', exists: false, suggestion: '', checking: true, message: '' }
    await inspectSaveTarget()
  } catch (e) { error.value = String(e) }
}
async function inspectSaveTarget() {
  const draft = saveDraft.value
  if (!draft) return
  const sequence = ++saveCheck
  draft.checking = true
  draft.message = ''
  try {
    const result = await invoke<SaveTarget>('check_save_target', { directory: saveDirectory.value, filename: draft.filename.trim() })
    if (sequence !== saveCheck || saveDraft.value !== draft) return
    draft.path = result.path
    draft.exists = result.exists
    draft.suggestion = result.suggested_filename
  } catch (e) {
    if (sequence !== saveCheck || saveDraft.value !== draft) return
    draft.path = ''
    draft.exists = false
    draft.message = String(e)
  } finally { if (sequence === saveCheck && saveDraft.value === draft) draft.checking = false }
}
function scheduleSaveCheck() {
  if (saveCheckTimer) clearTimeout(saveCheckTimer)
  ++saveCheck
  if (saveDraft.value) saveDraft.value.checking = true
  saveCheckTimer = setTimeout(inspectSaveTarget, 180)
}
function useSuggestedName() {
  if (!saveDraft.value) return
  saveDraft.value.filename = saveDraft.value.suggestion
  inspectSaveTarget()
}
async function confirmSave() {
  const draft = saveDraft.value
  if (!draft || draft.checking || draft.exists || draft.message || !draft.path || busy.value) return
  try {
    error.value = ''; busy.value = true
    // Every edit is drawn by the same engine as the web editor, in layer order, with Unicode fonts;
    // the desktop backend then writes the file, deletes pages and compresses.
    const layers: Annotation[] = []
    for (const e of edits.value) {
      if (e.hidden) continue
      if (isReplacement(e)) { if (replacementChanged(e)) layers.push(e); continue }
      const box = { id: e.id, page: e.page, x: e.x, y: e.y, width: e.width, height: e.height }
      if (e.kind === 'text') layers.push({ ...box, type: 'text', text: e.text, size: e.size, color: e.color, fontFamily: e.fontFamily, fontKey: e.fontKey,
        style: { bold: e.bold, italic: e.italic, underline: e.underline, link: e.link } })
      else if (e.kind === 'cover') layers.push({ ...box, type: 'cover', color: '#ffffff' })
      else layers.push({ ...box, type: 'image', data: await embeddableImage(e.data) })
    }
    const pdfSource = layers.length
      ? toBase64(await exportPdf(toBytes(source.value), layers, [], false, { resolveFont: installedFont, fontBytes: fontLibrary.fontBytes }))
      : source.value
    const result = await invoke<SaveResult>('save_pdf', { source: pdfSource, directory: saveDirectory.value, filename: draft.filename.trim(), edits: [], deletedPages: deleted.value, compress: draft.compress })
    const sizes = draft.compress ? ` (${formatBytes(result.before_bytes)} → ${formatBytes(result.after_bytes)})` : ''
    lastSaved.value = result.path
    await load(await invoke<string>('read_pdf', { path: result.path }), result.path)
    note.value = `Kaydedildi ve açıldı: ${result.path}${sizes}`
    saveDraft.value = null
  } catch (e) { draft.message = String(e); await inspectSaveTarget(); draft.message = String(e) } finally { busy.value = false }
}
function toolButton(kind: Tool) { tool.value = kind; note.value = kind === 'area' ? 'Kopyalamak istediğin alanı fareyle çerçevele.' : kind === 'editText' ? 'Değiştirmek istediğiniz mevcut yazıya tıklayın.' : kind === 'select' ? 'Mevcut yazıya tıklayarak düzenleyebilirsiniz.' : 'Yerleştirmek için PDF sayfasına tıklayın.' }
</script>

<template>
  <div class="flex h-screen min-h-[680px] flex-col bg-[#f6f8fb]" tabindex="-1" @click="contextMenu = null">
    <div v-if="saveDraft" class="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4" @click.self="saveDraft = null" @keydown.esc.stop="saveDraft = null">
      <form class="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl" @submit.prevent="confirmSave">
        <div class="mb-1 flex items-center gap-2 text-lg font-bold text-slate-900"><Save :size="20" class="text-blue-600" /> PDF'yi kaydet</div>
        <p class="mb-5 text-sm text-slate-500">{{ saveDraft.compress ? 'PDF küçültülerek kaydedilecek.' : 'PDF küçültülmeden kaydedilecek.' }} Kayıttan sonra dosya burada açılacak.</p>
        <label class="block text-sm font-semibold text-slate-700">Dosya adı<input v-model="saveDraft.filename" autofocus type="text" spellcheck="false" class="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal outline-none focus:border-blue-500" @input="scheduleSaveCheck" /></label>
        <div class="mt-4 rounded-lg bg-slate-50 p-3 text-sm"><div class="flex items-center justify-between gap-3"><div><strong>{{ friendlyDirectory }}</strong><p class="mt-0.5 break-all text-xs text-slate-500">{{ saveDirectory }}</p></div><button type="button" class="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold" @click="chooseDirectory">Klasör değiştir</button></div></div>
        <div v-if="saveDraft.checking" class="mt-4 text-sm text-slate-500">Dosya adı kontrol ediliyor…</div>
        <div v-else-if="saveDraft.exists" class="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><strong>Bu isimde bir PDF zaten var.</strong><p class="mt-1">Mevcut dosyayı korumak için adını değiştirmeni öneririm.</p><button type="button" class="mt-2 rounded-md bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white" @click="useSuggestedName">Önerilen adı kullan: {{ saveDraft.suggestion }}</button></div>
        <div v-else-if="saveDraft.message" class="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{{ saveDraft.message }}</div>
        <div v-else class="mt-4 break-all rounded-lg bg-green-50 p-3 text-xs text-green-800">Kaydedilecek: {{ saveDraft.path }}</div>
        <div class="mt-6 flex justify-end gap-2"><button type="button" class="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100" @click="saveDraft = null">Vazgeç</button><button type="submit" class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40" :disabled="busy || saveDraft.checking || saveDraft.exists || !!saveDraft.message || !saveDraft.path">{{ busy ? 'Kaydediliyor…' : 'Bu isimle kaydet' }}</button></div>
      </form>
    </div>
    <div v-if="updateDialog && update" class="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4" @click.self="!updateState.installing && (updateDialog = false)">
      <div class="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white p-6 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="update-title">
        <div id="update-title" class="mb-1 flex items-center gap-2 text-lg font-bold text-slate-900"><Download :size="20" class="text-emerald-600" /> EKO PDF {{ update.version }} hazır</div>
        <p class="mb-4 text-sm text-slate-500">Şu an {{ appVersion || update.currentVersion }} sürümünü kullanıyorsun. Güncelle'ye basınca yeni sürüm indirilip kurulur ve uygulama yeniden açılır.</p>
        <div class="min-h-0 flex-1 overflow-y-auto rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
          <template v-if="updateNotes.length">
            <section v-for="note in updateNotes" :key="note.version" class="mb-4 last:mb-0">
              <h3 class="font-bold text-slate-900">{{ note.version }} · {{ note.title }}</h3>
              <div v-for="part in note.sections" :key="part.title" class="mt-2"><div class="text-xs font-semibold uppercase tracking-wide text-slate-400">{{ part.title }}</div><ul class="mt-1 list-disc space-y-1 pl-5"><li v-for="item in part.items" :key="item">{{ item }}</li></ul></div>
            </section>
          </template>
          <p v-else-if="update.body" class="whitespace-pre-line">{{ update.body }}</p>
          <p v-else>Yama notları şu an yüklenemedi. Ayrıntılar: {{ RELEASE_NOTES_PAGE }}</p>
        </div>
        <p v-if="edits.length && !updateState.installing" class="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Kaydedilmemiş değişikliklerin var. Güncellemeden önce PDF'yi kaydet; uygulama yeniden açılınca değişiklikler kaybolur.</p>
        <div v-if="updateState.installing" class="mt-4"><div class="mb-1 text-sm text-slate-600">{{ updateState.progress === 1 ? 'Kuruluyor…' : 'İndiriliyor…' }}</div><div class="h-2 overflow-hidden rounded-full bg-slate-100"><div class="h-full rounded-full bg-emerald-500 transition-all" :class="{ 'animate-pulse': updateState.progress === null }" :style="{ width: `${Math.round((updateState.progress ?? 1) * 100)}%` }" /></div></div>
        <div v-if="updateState.error" class="mt-4 break-words rounded-lg bg-red-50 p-3 text-sm text-red-700">Güncelleme kurulamadı: {{ updateState.error }}<br />Yeni sürümü siteden indirip kurabilirsin: ekremhuseyinhancer.github.io/Eko-Pdf</div>
        <div class="mt-6 flex justify-end gap-2"><button type="button" class="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40" :disabled="updateState.installing" @click="updateDialog = false">Sonra</button><button type="button" class="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40" :disabled="updateState.installing" @click="startUpdate">{{ updateState.installing ? 'Güncelleniyor…' : 'Güncelle' }}</button></div>
      </div>
    </div>
    <header class="flex h-[72px] shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6">
      <div class="flex items-center gap-3"><img :src="ekoLogo" alt="EKO PDF kedi logosu" class="h-10 w-10 rounded-xl" /><div><div class="text-lg font-bold leading-5 tracking-tight">EKO <span class="text-rose-500">PDF</span></div><div class="text-[11px] text-slate-400">Masaüstü PDF editörü</div></div></div>
      <div class="flex min-w-0 items-center gap-2"><span class="max-w-44 truncate text-sm text-slate-500">{{ path ? path.split('/').pop() : 'Belge açılmadı' }}</span><div v-if="pdf" class="flex items-center rounded-lg border border-slate-200"><button class="p-1.5 disabled:opacity-30" aria-label="Önceki sayfa" :disabled="page === visiblePages[0]" @click="step(-1)"><ChevronLeft :size="17" /></button><span class="px-1 text-xs tabular-nums">{{ visiblePages.indexOf(page) + 1 }} / {{ visiblePages.length }}</span><button class="p-1.5 disabled:opacity-30" aria-label="Sonraki sayfa" :disabled="page === visiblePages[visiblePages.length - 1]" @click="step(1)"><ChevronRight :size="17" /></button></div></div>
      <div class="flex items-center gap-2"><button v-if="update" class="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100" :title="`EKO PDF ${update.version} yüklenmeye hazır`" @click="openUpdateDialog"><Download :size="17" /> Güncelleme var</button><button class="toolbar-button" :disabled="busy" @click="openPdf"><FolderOpen :size="17" /> Aç</button><button class="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50" :disabled="!pdf || busy" title="Yeni PDF oluşturur, küçültme yapmaz ve sonucu gösterir" @click="savePdf(false)"><Save :size="17" /> Kaydet ve Görüntüle</button></div>
    </header>
    <div class="flex h-[62px] shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-5">
      <button class="toolbar-button" :class="{active: tool === 'select'}" @click="toolButton('select')"><MousePointer2 :size="17" /> Seç</button><div class="mx-2 h-7 w-px bg-slate-200" />
      <button class="toolbar-button" :class="{active: tool === 'editText'}" :disabled="!pdf" @click="toolButton('editText')"><Type :size="17" /> Metni düzenle</button>
      <button class="toolbar-button" :class="{active: tool === 'text'}" :disabled="!pdf" @click="toolButton('text')"><Type :size="18" /> Metin</button>
      <button class="toolbar-button" :class="{active: tool === 'image'}" :disabled="!pdf" @click="chooseImage('image')"><ImageIcon :size="17" /> Görsel</button>
      <button class="toolbar-button" :class="{active: tool === 'signature'}" :disabled="!pdf" @click="chooseImage('signature')"><PenLine :size="17" /> İmza</button>
      <button class="toolbar-button" :class="{active: tool === 'stamp'}" :disabled="!pdf" @click="chooseImage('stamp')"><Stamp :size="17" /> Kaşe</button>
      <button class="toolbar-button" :class="{active: tool === 'cover'}" :disabled="!pdf" title="Üzerini beyaz alanla kapatır; güvenli karartma değildir" @click="toolButton('cover')"><Plus :size="17" /> Beyaz alan</button>
      <button class="toolbar-button" :class="{active: tool === 'area'}" :disabled="!pdf" title="Sayfada bir alan seçip kopyala, sonra Ctrl/Cmd+V ile yapıştır" @click="toolButton('area')"><Crop :size="17" /> Alan kopyala</button>
      <button v-if="clipboard" class="toolbar-button" :disabled="!pdf" title="Kopyalananı bu sayfaya yapıştır (Ctrl/Cmd+V)" @click="pasteEdit"><ClipboardPaste :size="17" /> Yapıştır</button>
      <button class="toolbar-button" :class="{active: showLayers}" :disabled="!pdf" @click="showLayers = !showLayers"><Layers :size="17" /> Katmanlar</button>
      <button class="toolbar-button" :class="{active: searchOpen}" :disabled="!pdf" title="Belgede ara (Ctrl/Cmd+F)" @click="searchOpen ? closeSearch() : openSearch()"><Search :size="17" /> Ara</button>
      <div class="mx-1 h-7 w-px bg-slate-200" /><button class="toolbar-button !px-2" title="Geri al (Ctrl/Cmd+Z)" :disabled="!undoStack.length" @click="undo"><Undo2 :size="17" /></button><button class="toolbar-button !px-2" title="İleri al (Ctrl/Cmd+Shift+Z)" :disabled="!redoStack.length" @click="redo"><Redo2 :size="17" /></button>
      <input ref="imageInput" class="hidden" type="file" accept="image/png,image/jpeg,image/webp" @change="onImage" />
      <div class="ml-auto flex items-center gap-1 rounded-lg bg-slate-100 p-1"><button class="toolbar-button !p-1.5" :disabled="!pdf" @click="zoom = Math.max(.5, zoom - .1)"><ZoomOut :size="17" /></button><span class="w-12 text-center text-xs font-semibold text-slate-600">{{ Math.round(zoom * 100) }}%</span><button class="toolbar-button !p-1.5" :disabled="!pdf" @click="zoom = Math.min(2, zoom + .1)"><ZoomIn :size="17" /></button></div>
    </div>
    <div v-if="error || note" class="flex items-center justify-between gap-3 px-5 py-2 text-xs" :class="error ? 'bg-red-50 text-red-700' : 'bg-blue-50 text-blue-700'"><span class="truncate">{{ error || note }}</span><div class="flex shrink-0 items-center gap-2"><button v-if="lastSaved" class="rounded border border-blue-300 px-2 py-1 font-semibold" @click="viewSaved"><Eye :size="13" class="inline" /> Kaydedilen PDF'yi aç</button><button @click="error = ''; note = ''"><X :size="15" /></button></div></div>
    <div class="flex min-h-0 flex-1">
      <aside class="w-[190px] shrink-0 overflow-y-auto border-r border-slate-200 bg-white p-4"><div class="mb-4 text-xs font-bold uppercase tracking-widest text-slate-400">Sayfalar <span v-if="pdf">({{ visiblePages.length }})</span></div>
        <button v-for="n in visiblePages" :key="n" class="mb-3 flex w-full flex-col items-center rounded-xl border p-3 transition" :class="page === n ? 'border-blue-500 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'" @click="setPage(n)"><div class="mb-2 flex h-24 w-[74px] items-center justify-center rounded border border-slate-200 bg-white shadow-sm"><FileText class="text-slate-300" :size="30" /></div><span class="text-xs font-semibold">Sayfa {{ n }}</span></button>
        <div v-if="pdf" class="mt-4 border-t pt-3"><button class="toolbar-button text-red-600" :disabled="visiblePages.length <= 1" @click="deletePage"><Trash2 :size="16" /> Sayfayı sil</button></div>
      </aside>
      <main class="relative flex min-w-0 flex-1 flex-col"><SearchPanel v-if="pdf && searchOpen" ref="searchPanel" :pdf="pdf" :pages="visiblePages" :layers="searchLayers" @results="searchResults = $event" @active="(result, jump) => showResult(result, jump)" @close="closeSearch" /><div v-if="pdf" class="flex h-11 items-center justify-center gap-3 border-b border-slate-200 bg-white text-sm"><button :disabled="page === visiblePages[0]" @click="step(-1)"><ChevronLeft :size="18" /></button><span class="text-slate-600">{{ visiblePages.indexOf(page) + 1 }} / {{ visiblePages.length }}</span><button :disabled="page === visiblePages[visiblePages.length - 1]" @click="step(1)"><ChevronRight :size="18" /></button></div>
        <div ref="scrollHost" class="min-h-0 flex-1 overflow-auto p-8"><div v-if="pdf" ref="pageHost" class="relative mx-auto bg-white shadow-[0_12px_50px_rgba(19,39,72,.16)]" :class="{ 'cursor-crosshair': pickingColor || tool === 'area' }" :style="{ width: pageWidth + 'px', height: pageHeight + 'px' }" @click.capture="pickColor" @click="onPageClick" @pointerdown="startArea" @pointermove="moveArea" @pointerup="endArea"><canvas ref="canvas" class="block" />
          <div v-if="areaBox" class="pointer-events-none absolute z-40 border-2 border-dashed border-blue-600 bg-blue-500/10" :style="{ left: areaBox.x * 100 + '%', top: areaBox.y * 100 + '%', width: areaBox.width * 100 + '%', height: areaBox.height * 100 + '%' }" />
          <template v-for="(result, index) in pageSearchResults" :key="`search-${index}`"><span v-for="(rect, part) in result.rects" :key="part" class="search-hit pointer-events-none absolute z-20 rounded-sm" :class="result === activeResult ? 'current bg-orange-400/45 ring-2 ring-orange-500' : 'bg-yellow-300/45'" :style="{ left: rect.x * 100 + '%', top: rect.y * 100 + '%', width: rect.width * 100 + '%', height: rect.height * 100 + '%' }" /></template>
          <span v-for="e in currentEdits.filter(item => !item.hidden && isReplacement(item) && replacementChanged(item))" :key="`mask-${e.id}`" class="pointer-events-none absolute bg-white" :style="maskStyle(e as ReplaceEdit)" />
          <div v-if="guides.x !== undefined" class="pointer-events-none absolute bottom-0 top-0 z-30 w-px bg-fuchsia-500" :style="{ left: guides.x * 100 + '%' }" /><div v-if="guides.y !== undefined" class="pointer-events-none absolute left-0 right-0 z-30 h-px bg-fuchsia-500" :style="{ top: guides.y * 100 + '%' }" />
          <button v-for="hit in textHits.filter(h => h.page === page)" :key="`${hit.page}-${hit.occurrence}-${hit.text}`" class="absolute border border-transparent p-0 text-left hover:rounded hover:border-blue-500 hover:bg-blue-100/20" :class="tool === 'select' || tool === 'editText' ? 'cursor-text' : 'pointer-events-none'" :style="{ left: hit.x * 100 + '%', top: hit.y * 100 + '%', width: hit.width * 100 + '%', height: hit.height * 100 + '%' }" :title="`Düzenle: ${hit.text}`" @click="selectExisting(hit, $event)" />
          <div v-for="e in currentEdits" v-show="!e.hidden" :key="e.id" class="pdf-edit absolute touch-none select-none overflow-visible" :class="e.kind === 'replaceText' ? (selected === e.id ? 'outline outline-2 outline-blue-500' : 'hover:outline hover:outline-1 hover:outline-blue-300') : ['border', selected === e.id ? 'border-blue-500' : 'border-transparent hover:border-blue-300']" :style="{ left: e.x * 100 + '%', top: e.y * 100 + '%', width: e.width * 100 + '%', height: e.height * 100 + '%', cursor: pickingColor ? 'crosshair' : 'move' }" @pointerdown="startDrag($event, e)" @pointermove="moveDrag" @pointerup="endDrag" @click.stop="selected = e.id" @contextmenu.prevent.stop="selected = e.id; contextMenu = { x: $event.clientX, y: $event.clientY, id: e.id }">
            <template v-if="e.kind === 'replaceText'"><template v-if="replacementChanged(e)"><canvas v-if="!e.fontKey && previewFont(e, fonts)" class="replacement-canvas pointer-events-none absolute left-0 top-0 block" :data-id="e.id" /><span v-else class="pointer-events-none absolute left-0 top-0 block h-full w-full overflow-visible whitespace-pre leading-[1.1]" :style="replacementStyle(e)">{{ e.fontKey ? e.text : previewText(e, fonts) }}</span></template></template>
            <span v-else-if="e.kind === 'text'" class="block whitespace-pre" :style="{ fontSize: e.size * zoom + 'px', fontFamily: newTextFamily(e.fontFamily, e.fontKey), color: e.color, lineHeight: 1.25, fontWeight: e.bold ? 'bold' : 'normal', fontStyle: e.italic ? 'italic' : 'normal', textDecoration: e.underline ? 'underline' : 'none' }">{{ e.text }}</span>
            <img v-else-if="e.kind === 'image'" :src="'data:image/png;base64,' + e.data" class="h-full w-full object-fill" draggable="false" />
            <div v-else class="h-full w-full bg-white" />
            <div v-if="selected === e.id" class="absolute -bottom-1.5 -right-1.5 z-10 h-3 w-3 cursor-nwse-resize rounded-sm border border-white bg-blue-600" @pointerdown.stop="startDrag($event, e, true)" @click.stop="selected = e.id" />
          </div>
        </div><div v-else class="mx-auto mt-[12vh] max-w-md rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm"><div class="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600"><FilePlus2 :size="32" /></div><h2 class="text-xl font-bold">PDF dosyanızı açın</h2><p class="mt-2 text-sm leading-6 text-slate-500">Metin, görsel, imza ve kaşe ekleyin. Düzenlediğiniz belgeyi yeni bir PDF olarak kaydedin.</p><button class="mt-6 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white" @click="openPdf">PDF Aç</button></div></div>
      </main>
      <div v-if="contextMenu" class="fixed z-50 rounded-lg border border-slate-200 bg-white p-1 shadow-xl" :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }" @click.stop><button class="flex w-full items-center gap-2 rounded px-3 py-2 text-sm text-slate-700 hover:bg-slate-50" @click="duplicateEdit(contextMenu.id)"><Copy :size="15" /> {{ current?.kind === 'replaceText' ? 'Yeni metin olarak kopyala' : 'Kopyala' }} <span class="ml-auto pl-4 text-xs text-slate-400">⌘D</span></button><button class="flex w-full items-center gap-2 rounded px-3 py-2 text-sm text-red-600 hover:bg-red-50" @click="removeEdit(contextMenu.id)"><Trash2 :size="15" /> {{ current?.kind === 'replaceText' ? 'Değişikliği geri al' : 'Katmanı sil' }}</button></div>
      <aside class="w-[260px] shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-5">
        <div class="mb-5 text-xs font-bold uppercase tracking-widest text-slate-400">Özellikler</div>
        <section v-if="pdf && showLayers" class="mb-5 border-b border-slate-200 pb-5"><h3 class="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-400"><Layers :size="16" /> Katmanlar · Sayfa {{ page }}</h3><p v-if="!currentEdits.length" class="text-xs leading-5 text-slate-400">Bu oturumda düzenlenebilir katman yok. Kaydedilen öğeler PDF'ye işlendi.</p><div v-for="(layer, index) in [...currentEdits].reverse()" :key="layer.id" class="mb-1 flex cursor-grab items-center gap-1 rounded-lg border px-2 py-1.5 text-xs" :class="[selected === layer.id ? 'border-blue-400 bg-blue-50' : 'border-slate-200', layerDrop?.id === layer.id ? (layerDrop.where === 'above' ? 'shadow-[inset_0_2px_0_#3b82f6]' : 'shadow-[inset_0_-2px_0_#3b82f6]') : '']" draggable="true" title="Sürükleyerek sırasını değiştir" @dragstart="layerDragStart(layer, $event)" @dragover="layerDragOver(layer, $event)" @dragleave="layerDrop = null" @drop.prevent="layerDropOn(layer)" @dragend="layerDrag = null; layerDrop = null"><button class="text-slate-400 hover:text-blue-600" :title="layer.hidden ? 'Göster' : 'Gizle (kaydedilmez)'" @click="toggleHidden(layer)"><EyeOff v-if="layer.hidden" :size="14" /><Eye v-else :size="14" /></button><button class="min-w-0 flex-1 truncate text-left" :class="{ 'opacity-40': layer.hidden }" @click="selected = layer.id">{{ layer.kind === 'replaceText' ? 'Düzenlenen yazı' : layer.kind === 'text' ? 'Metin' : layer.kind === 'image' ? 'Görsel / imza' : 'Beyaz alan' }} {{ currentEdits.length - index }}<span v-if="'text' in layer" class="block truncate font-normal text-slate-500">{{ layer.text }}</span></button><button class="text-slate-500 hover:text-blue-600" title="Kopyala (Ctrl/Cmd+D)" @click="duplicateEdit(layer.id)"><Copy :size="14" /></button><button class="text-red-500" title="Katmanı sil" @click="removeEdit(layer.id)"><Trash2 :size="14" /></button></div><div v-if="currentEdits.length" class="mb-1 rounded-lg border border-dashed border-slate-200 px-2 py-1.5 text-xs text-slate-400">PDF sayfası</div><div v-if="currentEdits.length > 1" class="mt-2 flex gap-2"><button class="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 py-1.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40" title="Bir üste taşı" :disabled="!canStep(true)" @click="stepSelected(true)"><ArrowUp :size="14" /> Yukarı</button><button class="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 py-1.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40" title="Bir alta taşı" :disabled="!canStep(false)" @click="stepSelected(false)"><ArrowDown :size="14" /> Aşağı</button></div></section>
        <template v-if="current">
          <div class="space-y-4 text-sm">
            <p class="font-semibold">{{ current.kind === 'replaceText' ? 'Mevcut metni düzenle' : current.kind === 'text' ? 'Yeni metin' : current.kind === 'image' ? 'Görsel' : 'Beyaz alan' }}</p>
            <p v-if="current.kind === 'replaceText'" class="break-words rounded-lg bg-slate-50 p-2 text-xs text-slate-500">Orijinal: {{ current.original }}</p>
            <div v-if="current.kind === 'text'" class="flex gap-1 rounded-lg border border-slate-200 p-1"><button class="format-button" :class="{ 'bg-blue-100 text-blue-700': current.bold }" title="Kalın" @click="changeTextStyle('bold')"><Bold :size="17" /></button><button class="format-button" :class="{ 'bg-blue-100 text-blue-700': current.italic }" title="İtalik" @click="changeTextStyle('italic')"><Italic :size="17" /></button><button class="format-button" :class="{ 'bg-blue-100 text-blue-700': current.underline }" title="Altı çizili" @click="changeTextStyle('underline')"><Underline :size="17" /></button></div>
            <FontPicker v-if="current.kind === 'replaceText'" :library="fontLibrary" :pdf-fonts="pdfFontNames" :source="sourceBytes" :font-key="current.fontKey" :original="current.originalFontName || ''" @change="changeFont(current, $event)" />
            <FontPicker v-if="current.kind === 'text'" :library="fontLibrary" :pdf-fonts="pdfFontNames" :source="sourceBytes" :font-key="current.fontKey" :font-family="current.fontFamily" @change="changeFont(current, $event)" />
            <label v-if="current.kind === 'text' || current.kind === 'replaceText'" class="block text-xs text-slate-500">Yeni metin<textarea ref="textInput" v-model="current.text" rows="3" class="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" @focus="beginEdit" @blur="finishEdit" /></label>
            <label v-if="current.kind === 'text'" class="block text-xs text-slate-500">Yazı boyutu<input v-model.number="current.size" type="number" min="6" max="96" class="mt-1 w-full rounded-lg border border-slate-200 p-2" @focus="beginEdit" @blur="finishEdit" /></label>
            <label v-if="current.kind === 'replaceText'" class="block text-xs text-slate-500">Yazı boyutu (pt)<input :value="Math.round(current.size * 10) / 10" type="number" min="1" max="200" step=".5" class="mt-1 w-full rounded-lg border border-slate-200 p-2" @focus="beginEdit" @blur="finishEdit" @input="changeReplacementSize(current, $event)" /></label>
            <div v-if="current.kind === 'text' || current.kind === 'replaceText'" class="block text-xs text-slate-500">Renk<div class="mt-1 flex items-center gap-2"><input v-model="current.color" type="color" class="block h-9 w-14" @focus="beginEdit" @blur="finishEdit" /><button type="button" class="flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold" :class="pickingColor ? 'border-blue-400 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600'" title="PDF üzerinden renk seç" @click="startColorPick"><Pipette :size="15" /> Damlalık</button></div></div>
            <p v-if="current.kind === 'replaceText'" class="rounded-lg bg-slate-50 p-2 text-[11px] leading-4 text-slate-500">Font: <strong class="break-all font-semibold text-slate-700">{{ current.originalFontName?.replace(/^[A-Z]{6}\+/, '') || 'bilinmiyor' }}</strong><br>Orijinal font, kalınlık ve renk korunur. Taşımak için sürükleyin, köşeden boyutlandırın.</p>
            <button v-if="current.kind === 'replaceText'" class="flex w-full items-center justify-center gap-2 rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50" @click="duplicateEdit(current.id)"><Copy :size="15" /> Bu fontla yeni metin ekle</button>
            <label v-if="current.kind === 'text'" class="block text-xs text-slate-500"><span class="flex items-center gap-1"><Link2 :size="14" /> Bağlantı adresi</span><input v-model="current.link" type="url" placeholder="https://..." class="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" @focus="beginEdit" @blur="finishEdit" /></label>
            <p v-if="current.kind === 'text'" class="text-[11px] leading-4 text-slate-400">Biçimlendirme tüm metin katmanına uygulanır. Bağlantı kaydedilen PDF'de tıklanabilir.</p>
            <p v-if="current.kind === 'replaceText'" class="text-xs leading-5 text-slate-400">Eski yazı kaydederken PDF’ten silinir. Bulunamayan nadir durumlarda arka plan rengiyle örtülür.</p>
            <p v-else class="text-xs leading-5 text-slate-400">Taşımak için sürükleyin. Boyutlandırmak için sağ alt köşeyi kullanın.</p>
            <button v-if="current.kind !== 'replaceText'" class="toolbar-button" title="Ctrl/Cmd+D" @click="duplicateEdit(current.id)"><Copy :size="16" /> Kopyala</button>
            <button class="toolbar-button text-red-600" @click="removeEdit(current.id)"><Trash2 :size="16" /> {{ current.kind === 'replaceText' ? 'Değişikliği geri al' : 'Öğeyi sil' }}</button>
          </div>
        </template>
        <div v-else class="text-sm leading-6 text-slate-400">Sayfadaki bir öğeyi seçerek düzenleyin.</div>
        <div class="mt-8 rounded-xl bg-slate-50 p-4 text-xs leading-5 text-slate-500"><RotateCcw :size="17" class="mb-2 text-slate-400" />Kaydet ve Görüntüle yeni PDF dosyası oluşturup açar. Beyaz alan güvenli içerik silme işlemi değildir.</div>

        <div class="mt-6 border-t border-slate-200 pt-5">
          <div class="mb-3 text-xs font-bold uppercase tracking-widest text-slate-400">Dosyalar</div>
          <p class="text-xs text-slate-500">Açılacak PDF</p>
          <button class="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 disabled:opacity-50" :disabled="busy" @click="openPdf"><FolderOpen :size="16" /> PDF dosyası seç</button>
          <p class="mt-4 text-xs text-slate-500">Kaydedilecek klasör</p>
          <button class="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700" @click="chooseDirectory"><FolderOpen :size="16" /> Klasör seç</button>
          <p class="mt-2 break-all text-[11px] leading-4 text-slate-500">{{ saveDirectory || 'Masaüstü' }}</p>
          <p class="mt-1 text-[11px] leading-4 text-slate-400">Klasör seçmezseniz Masaüstü'ne kaydedilir. Kaydet ve Görüntüle küçültme yapmaz. Docker'daki /app klasörü Mac'teki proje klasörüdür.</p>
          <button v-if="lastSaved" class="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700" @click="viewSaved"><Eye :size="16" /> Kaydedilen PDF'yi aç</button>
          <button class="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50" :disabled="!pdf || busy" @click="savePdf(true)"><Minimize2 :size="16" /> PDF Küçült ve Kaydet</button>
          <p class="mt-2 text-[11px] leading-4 text-slate-400">Görselleri optimize eder; bazı PDF'lerde boyut değişmeyebilir.</p>
        </div>
      </aside>
    </div>
  </div>
</template>
