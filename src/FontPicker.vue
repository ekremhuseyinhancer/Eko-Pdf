<script setup lang="ts">
// Font menu for new text: standard fonts, the fonts of this PDF, installed fonts and added font files.
import { computed, ref } from 'vue'
import { STANDARD_FONTS, fontLabel, type FontLibrary, type FontSelection } from './text-fonts'

const props = defineProps<{
  library: FontLibrary
  /** Font names this PDF uses (BaseFont, may carry a subset prefix). */
  pdfFonts: string[]
  /** The open PDF, to take a font out of it when it is not installed. */
  source: Uint8Array | null
  fontKey?: string
  fontFamily?: string
  /** For edited PDF text: its own font, offered as the first choice ("Orijinal"). */
  original?: string
}>()
const emit = defineEmits<{ change: [value: FontSelection] }>()
const fileInput = ref<HTMLInputElement | null>(null)
const status = ref('')
const loading = ref(false)

const standardValue = computed(() => {
  const family = (props.fontFamily || '').toLowerCase()
  return family.includes('times') || (family.includes('serif') && !family.includes('sans')) ? 'std:Times New Roman'
    : family.includes('courier') || family.includes('mono') ? 'std:Courier New' : 'std:Arial'
})
const value = computed(() => props.fontKey || (props.original !== undefined ? '' : standardValue.value))
const pdfChoices = computed(() => [...new Set(props.pdfFonts)].map(name => ({ key: `pdf:${name}`, label: fontLabel(name) }))
  .sort((a, b) => a.label.localeCompare(b.label)))
const uploads = computed(() => props.library.loaded.value.filter(choice => choice.group === 'upload'))
const systemChoices = computed(() => props.library.systemNames.value.map(name => ({ key: `system:${name}`, label: name })))
const currentLabel = computed(() => props.fontKey ? props.library.label(props.fontKey) || fontLabel(props.fontKey.replace(/^\w+:/, ''))
  : props.original !== undefined ? fontLabel(props.original) : value.value.slice(4))

async function choose(event: Event) {
  const select = event.target as HTMLSelectElement
  const key = select.value
  if (key === '__file') { select.value = value.value; fileInput.value?.click(); return }
  if (key === '__system') { select.value = value.value; await props.library.loadSystemNames(); status.value = props.library.systemNames.value.length ? 'Bilgisayardaki fontlar listeye eklendi.' : 'Bilgisayardaki fontlar okunamadı.'; return }
  status.value = ''
  if (key === '') { emit('change', { fontKey: undefined, label: 'Orijinal font', exact: true }); return }
  if (key.startsWith('std:')) { emit('change', { fontKey: undefined, fontFamily: key.slice(4), label: key.slice(4), exact: true }); return }
  loading.value = true
  if (key.startsWith('pdf:')) {
    const selection = await props.library.pdfFont(key.slice(4), props.source)
    loading.value = false
    if (!selection.exact) status.value = `${fontLabel(key.slice(4))} bu PDF'te eksik gömülü ve bilgisayarda bulunamadı; en yakını kullanıldı: ${selection.label}. Aynısı için font dosyasını “Font dosyası ekle” ile ekleyebilirsin.`
    emit('change', selection)
    return
  }
  const ok = await props.library.ensure(key, props.source)
  loading.value = false
  if (!ok) { select.value = value.value; status.value = 'Bu font yüklenemedi. Font dosyasını “Font dosyası ekle” ile ekleyebilirsin.'; return }
  emit('change', { fontKey: key, label: props.library.label(key) || key, exact: true })
}
async function addFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  loading.value = true
  const key = await props.library.addFile(file)
  loading.value = false
  if (!key) { status.value = 'Bu dosya font olarak okunamadı. TTF veya OTF dosyası seç (en fazla 30 MB).'; return }
  status.value = ''
  emit('change', { fontKey: key, label: props.library.label(key) || file.name, exact: true })
}
</script>

<template>
  <div class="eko-font-picker">
    <span class="eko-font-title">Yazı tipi</span>
    <select :value="value" :disabled="loading" :title="currentLabel" @change="choose">
      <option v-if="original !== undefined" value="">Orijinal: {{ fontLabel(original) || 'bilinmiyor' }}</option>
      <optgroup label="Standart">
        <option v-for="font in STANDARD_FONTS" :key="font.family" :value="`std:${font.family}`">{{ font.label }}</option>
      </optgroup>
      <optgroup v-if="pdfChoices.length" label="Bu PDF'teki fontlar">
        <option v-for="font in pdfChoices" :key="font.key" :value="font.key">{{ font.label }}</option>
      </optgroup>
      <optgroup v-if="uploads.length" label="Eklenen fontlar">
        <option v-for="font in uploads" :key="font.key" :value="font.key">{{ font.label }}</option>
      </optgroup>
      <optgroup v-if="systemChoices.length" label="Bilgisayardaki fontlar">
        <option v-for="font in systemChoices" :key="font.key" :value="font.key">{{ font.label }}</option>
      </optgroup>
      <option v-if="fontKey && !fontKey.startsWith('std:') && !pdfChoices.some(font => font.key === fontKey) && !uploads.some(font => font.key === fontKey) && !systemChoices.some(font => font.key === fontKey)" :value="fontKey">{{ currentLabel }}</option>
      <optgroup label="Diğer">
        <option v-if="library.hasSystemFonts && !systemChoices.length" value="__system">Bilgisayardaki fontları göster…</option>
        <option value="__file">Font dosyası ekle (TTF, OTF)…</option>
      </optgroup>
    </select>
    <input ref="fileInput" class="eko-font-file" type="file" accept=".ttf,.otf,font/ttf,font/otf" @change="addFile">
    <p v-if="loading" class="eko-font-note">Font yükleniyor…</p>
    <p v-else-if="status" class="eko-font-note">{{ status }}</p>
  </div>
</template>

<style scoped>
.eko-font-picker{display:block;font-size:12px;color:#64748b}
.eko-font-title{display:block}
.eko-font-picker select{display:block;width:100%;margin-top:6px;border:1px solid #dce2ea;border-radius:8px;padding:8px;background:#fff;color:#23334a;font-size:13px}
.eko-font-file{display:none}
.eko-font-note{margin-top:6px;font-size:11px;line-height:1.45;color:#8a5a00}
</style>
