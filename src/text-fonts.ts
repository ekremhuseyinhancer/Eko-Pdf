// Fonts the user can choose for new text: the three standard ones, the fonts this PDF uses,
// fonts installed on the computer and font files the user adds. Each chosen font is loaded
// into the page (FontFace) for the preview and handed to exportPdf by its key for saving.
import { ref } from 'vue'
import fontkit from '@pdf-lib/fontkit'
import { pdfFontBytes } from './web-pdf'
import dejaVuSansUrl from './assets/fonts/DejaVuSans.ttf?url'
import dejaVuSansBoldUrl from './assets/fonts/DejaVuSans-Bold.ttf?url'

/** What a text layer should use for a font: a loaded font by key, or a standard family. */
export type FontSelection = { fontKey?: string; fontFamily?: string; bold?: boolean; italic?: boolean; label: string; exact: boolean }

/** The standard font that looks most like `name`, with its weight and slant. */
export function similarFont(name: string): FontSelection {
  const clean = fontLabel(name)
  const bold = /bold|black|heavy|semibold|demi/i.test(clean)
  const italic = /italic|oblique/i.test(clean)
  const family = /courier|mono|consol/i.test(clean) ? 'Courier New'
    : /times|roman|serif|georgia|garamond|cambria|book|minion/i.test(clean) && !/sans/i.test(clean) ? 'Times New Roman' : 'Arial'
  return { fontFamily: family, bold, italic, label: `${family}${bold ? ' Kalın' : ''}${italic ? ' İtalik' : ''}`, exact: false }
}
export type FontGroup = 'pdf' | 'system' | 'upload' | 'bundled'
export type FontChoice = { key: string; label: string; group: FontGroup }
export const STANDARD_FONTS = [
  { family: 'Arial', label: 'Arial' },
  { family: 'Times New Roman', label: 'Times New Roman' },
  { family: 'Courier New', label: 'Courier New' },
]

/** "ABCDEF+Arial-BoldMT" -> "Arial-BoldMT" */
export const fontLabel = (name: string) => name.replace(/^[A-Z]{6}\+/, '')

export type FontLibrary = ReturnType<typeof createFontLibrary>

export function createFontLibrary(options: {
  /** Installed copy of a font by name (desktop). */
  systemFont?: (name: string) => Promise<Uint8Array | null>
  /** Names of the installed fonts (desktop). */
  systemFontNames?: () => Promise<string[]>
}) {
  const loaded = ref<FontChoice[]>([])
  const systemNames = ref<string[]>([])
  const families = new Map<string, string>()
  const bytes = new Map<string, Uint8Array>()
  const pending = new Map<string, Promise<boolean>>()
  let counter = 0

  async function register(key: string, label: string, group: FontGroup, data: Uint8Array): Promise<boolean> {
    try {
      // fontkit reads every font pdf-lib can embed; refuse the rest before the user types with it.
      fontkit.create(data as never)
      const family = `Eko Font ${++counter}`
      const face = new FontFace(family, data.slice().buffer)
      ;(window.document.fonts as FontFaceSet & { add(font: FontFace): void }).add(await face.load())
      families.set(key, family)
      bytes.set(key, data)
      if (!loaded.value.some(choice => choice.key === key)) loaded.value = [...loaded.value, { key, label, group }]
      return true
    } catch { return false }
  }

  /** Makes the font behind `key` usable; false when it cannot be loaded. */
  function ensure(key: string, source?: Uint8Array | null): Promise<boolean> {
    if (families.has(key)) return Promise.resolve(true)
    if (!pending.has(key)) pending.set(key, (async () => {
      const [group, ...rest] = key.split(':')
      const name = rest.join(':')
      let data: Uint8Array | null = null
      if (group === 'bundled') data = new Uint8Array(await (await fetch(name.includes('Bold') ? dejaVuSansBoldUrl : dejaVuSansUrl)).arrayBuffer())
      else if (group === 'pdf') {
        data = await options.systemFont?.(name).catch(() => null) ?? null
        if (!data && source) data = await pdfFontBytes(source, name).catch(() => null)
      } else if (group === 'system') data = await options.systemFont?.(name).catch(() => null) ?? null
      const ok = !!data && await register(key, group === 'pdf' ? fontLabel(name) : name, group as FontGroup, data)
      if (!ok) pending.delete(key)
      return ok
    })())
    return pending.get(key)!
  }

  /**
   * The PDF's own font for new text. PDFs usually embed only the letters they use, often without
   * the tables a browser needs, so when neither an installed copy nor the embedded font loads,
   * the closest font is used instead (bundled DejaVu, or Arial / Times / Courier in the same weight).
   */
  async function pdfFont(name: string, source?: Uint8Array | null): Promise<FontSelection> {
    const key = `pdf:${name}`
    if (await ensure(key, source)) return { fontKey: key, label: fontLabel(name), exact: true }
    if (/dejavusans/i.test(name) && !/mono|condensed|serif/i.test(name)) {
      const bundled = `bundled:DejaVu Sans${/bold/i.test(name) ? ' Bold' : ''}`
      if (await ensure(bundled)) return { fontKey: bundled, label: bundled.slice(8), italic: /oblique|italic/i.test(name), exact: true }
    }
    return similarFont(name)
  }

  async function addFile(file: File): Promise<string | null> {
    if (file.size > 30 * 1024 * 1024) return null
    const data = new Uint8Array(await file.arrayBuffer())
    let label = file.name.replace(/\.(ttf|otf)$/i, '')
    try { const font = fontkit.create(data as never) as { fullName?: string }; if (font.fullName) label = font.fullName } catch { return null }
    const key = `upload:${++counter}`
    return await register(key, label, 'upload', data) ? key : null
  }

  async function loadSystemNames() {
    if (systemNames.value.length || !options.systemFontNames) return
    systemNames.value = await options.systemFontNames().catch(() => [])
  }

  /** Forget the fonts of the previous PDF (uploaded and installed ones stay). */
  function resetPdf() {
    loaded.value = loaded.value.filter(choice => choice.group !== 'pdf')
    for (const key of [...families.keys()]) if (key.startsWith('pdf:')) { families.delete(key); bytes.delete(key); pending.delete(key) }
  }

  return {
    loaded, systemNames, ensure, pdfFont, addFile, loadSystemNames, resetPdf,
    hasSystemFonts: !!options.systemFontNames,
    family: (key?: string) => key ? families.get(key) : undefined,
    label: (key?: string) => loaded.value.find(choice => choice.key === key)?.label,
    fontBytes: async (key: string) => bytes.get(key) ?? null,
  }
}

/** CSS font-family for a chosen font key (`std:Family` or a loaded font), or undefined. */
export function chosenFamily(library: FontLibrary, key?: string): string | undefined {
  if (!key) return undefined
  if (key.startsWith('std:')) {
    const family = key.slice(4)
    return family.startsWith('Times') ? '"Times New Roman", "Liberation Serif", Times, serif'
      : family.startsWith('Courier') ? '"Courier New", "Liberation Mono", Courier, monospace'
      : 'Arial, "Liberation Sans", Helvetica, sans-serif'
  }
  const loaded = library.family(key)
  return loaded ? `"${loaded}", "Eko PDF Noto Latin", "Eko PDF Noto Ext", sans-serif` : undefined
}
