<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import type * as pdfjs from 'pdfjs-dist'
import { ChevronDown, ChevronUp, Search, X } from 'lucide-vue-next'
import { searchDocument, type SearchLayer, type SearchResult } from './pdf-search'

const props = defineProps<{ pdf: pdfjs.PDFDocumentProxy; pages: number[]; layers?: SearchLayer[] }>()
const emit = defineEmits<{ results: [SearchResult[]]; active: [SearchResult | null, boolean]; close: [] }>()

const input = ref<HTMLInputElement>()
const query = ref('')
const results = ref<SearchResult[]>([])
const active = ref(-1)
const busy = ref(false)
let run = 0

/** Same match after a refresh: same page and the closest position. */
function keep(found: SearchResult[], previous: SearchResult | undefined) {
  if (!previous) return -1
  let best = -1, distance = Infinity
  found.forEach((result, index) => {
    if (result.page !== previous.page) return
    const a = result.rects[0], b = previous.rects[0]
    const d = a && b ? Math.abs(a.x - b.x) + Math.abs(a.y - b.y) : 0
    if (d < distance) { distance = d; best = index }
  })
  return best
}
// A new query jumps to its first match. Edits on the page only refresh the list: the
// view stays where the user is working instead of jumping to another page.
async function search(refresh = false) {
  const ticket = ++run
  if (!query.value.trim()) { results.value = []; active.value = -1; publish(false); return }
  busy.value = true
  try {
    const found = await searchDocument(props.pdf, query.value, props.pages, props.layers)
    if (ticket !== run) return
    const previous = results.value[active.value]
    results.value = found
    active.value = refresh ? keep(found, previous) : found.length ? 0 : -1
    publish(!refresh)
  } finally { if (ticket === run) busy.value = false }
}
function publish(jump = true) {
  emit('results', results.value)
  emit('active', results.value[active.value] ?? null, jump)
}
function move(delta: number) {
  if (!results.value.length) return
  active.value = active.value < 0 ? (delta > 0 ? 0 : results.value.length - 1) : (active.value + delta + results.value.length) % results.value.length
  publish()
  nextTick(() => document.querySelector('.eko-search-result.current')?.scrollIntoView({ block: 'nearest' }))
}
function choose(index: number) { active.value = index; publish() }
function onKey(event: KeyboardEvent) {
  if (event.key === 'Enter') { event.preventDefault(); move(event.shiftKey ? -1 : 1) }
  else if (event.key === 'Escape') { event.preventDefault(); emit('close') }
}
let timer: ReturnType<typeof setTimeout> | undefined
watch(query, () => { clearTimeout(timer); timer = setTimeout(() => search(), 180) })
watch(() => [props.pdf, props.pages.join(','), JSON.stringify(props.layers || [])], () => { clearTimeout(timer); timer = setTimeout(() => search(true), 250) })
onMounted(() => input.value?.focus())
defineExpose({ focus: () => { input.value?.focus(); input.value?.select() } })
</script>

<template>
  <div class="eko-search" role="search">
    <div class="eko-search-bar">
      <Search :size="16" class="eko-search-icon" />
      <input ref="input" v-model="query" type="search" placeholder="Belgede ara…" aria-label="Belgede ara" @keydown="onKey" />
      <span class="eko-search-count">{{ busy ? '…' : query.trim() ? (results.length ? `${active >= 0 ? active + 1 : '–'} / ${results.length}` : '0') : '' }}</span>
      <button type="button" title="Önceki (Shift+Enter)" :disabled="!results.length" @click="move(-1)"><ChevronUp :size="16" /></button>
      <button type="button" title="Sonraki (Enter)" :disabled="!results.length" @click="move(1)"><ChevronDown :size="16" /></button>
      <button type="button" title="Kapat (Esc)" @click="emit('close')"><X :size="16" /></button>
    </div>
    <p v-if="query.trim() && !busy && !results.length" class="eko-search-empty">Bulunamadı. Taranmış (resim) sayfalardaki yazılar aranamaz.</p>
    <ol v-if="results.length" class="eko-search-results">
      <li v-for="(result, index) in results" :key="index">
        <button type="button" class="eko-search-result" :class="{ current: index === active }" @click="choose(index)">
          <span class="eko-search-page">S. {{ pages.indexOf(result.page) + 1 }}</span>
          <span class="eko-search-snippet">{{ result.before }}<mark>{{ result.match }}</mark>{{ result.after }}</span>
        </button>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.eko-search{position:absolute;top:12px;right:16px;z-index:40;width:340px;max-width:calc(100% - 32px);background:#fff;border:1px solid #d8dee8;border-radius:12px;box-shadow:0 12px 32px rgba(19,39,72,.18);font-size:13px;color:#18243a;overflow:hidden}
.eko-search-bar{display:flex;align-items:center;gap:4px;padding:6px 6px 6px 10px}
.eko-search-icon{color:#7a8699;flex:none}
.eko-search-bar input{flex:1;min-width:0;border:0;outline:0;font:inherit;padding:6px 4px;background:transparent}
.eko-search-count{color:#7a8699;font-variant-numeric:tabular-nums;white-space:nowrap;padding:0 4px}
.eko-search-bar button{display:flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:6px;background:transparent;color:#3b4a60;cursor:pointer}
.eko-search-bar button:hover:not(:disabled){background:#eef2f7}
.eko-search-bar button:disabled{opacity:.35;cursor:default}
.eko-search-empty{margin:0;padding:8px 12px 12px;color:#7a8699;font-size:12px;border-top:1px solid #eef1f5}
.eko-search-results{list-style:none;margin:0;padding:4px;max-height:320px;overflow-y:auto;border-top:1px solid #eef1f5}
.eko-search-result{display:flex;gap:8px;width:100%;text-align:left;border:0;background:transparent;border-radius:8px;padding:7px 8px;cursor:pointer;font:inherit;color:inherit}
.eko-search-result:hover{background:#f3f6fa}
.eko-search-result.current{background:#e8f0fe}
.eko-search-page{flex:none;color:#7a8699;font-size:11px;padding-top:1px;min-width:34px}
.eko-search-snippet{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.eko-search-snippet mark{background:#fde68a;color:inherit;border-radius:2px;padding:0 1px}
</style>
