import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFOperator, PDFOperatorNames, PDFRawStream, PDFStream, PDFString,
  beginText, decodePDFRawStream, degrees, endText, popGraphicsState, pushGraphicsState, rgb,
  setFillingRgbColor, setFontAndSize, setTextMatrix, showText, type PDFFont } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { fontInfos, removeTextInBox, removeTextRun } from './pdf-content'
import latinUrl from '@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url'
import latinExtUrl from '@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff?url'
import boldLatinUrl from '@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff?url'
import boldLatinExtUrl from '@fontsource/noto-sans/files/noto-sans-latin-ext-700-normal.woff?url'
import dejaVuSansUrl from './assets/fonts/DejaVuSans.ttf?url'
import dejaVuSansBoldUrl from './assets/fonts/DejaVuSans-Bold.ttf?url'
import liberationSansUrl from './assets/fonts/LiberationSans-Regular.ttf?url'
import liberationSansBoldUrl from './assets/fonts/LiberationSans-Bold.ttf?url'
import liberationSerifUrl from './assets/fonts/LiberationSerif-Regular.ttf?url'
import liberationSerifBoldUrl from './assets/fonts/LiberationSerif-Bold.ttf?url'
import liberationMonoUrl from './assets/fonts/LiberationMono-Regular.ttf?url'
import liberationMonoBoldUrl from './assets/fonts/LiberationMono-Bold.ttf?url'

/**
 * Bundled stand-ins for the standard fonts when Arial / Times New Roman / Courier New are not
 * installed (the browser editor): Liberation fonts have the same widths and Turkish letters.
 */
function liberationFor(standard: string): { key: string; url: string } {
  const bold = /Bold/.test(standard)
  if (standard.startsWith('Times')) return bold ? { key: 'liberation-serif-bold', url: liberationSerifBoldUrl } : { key: 'liberation-serif', url: liberationSerifUrl }
  if (standard.startsWith('Courier')) return bold ? { key: 'liberation-mono-bold', url: liberationMonoBoldUrl } : { key: 'liberation-mono', url: liberationMonoUrl }
  return bold ? { key: 'liberation-sans-bold', url: liberationSansBoldUrl } : { key: 'liberation-sans', url: liberationSansUrl }
}

export type Annotation = {
  id: number; page: number; type: 'text' | 'image' | 'cover'; x: number; y: number;
  width: number; height: number; text?: string; size?: number; color?: string; data?: Uint8Array;
  /** Hidden in the layer list: not drawn and not saved. */
  hidden?: boolean
  originalText?: string; sourceX?: number; sourceY?: number; sourceWidth?: number; sourceHeight?: number;
  sourceSize?: number; sourceColor?: string; fontFamily?: string; originalFontName?: string;
  previewFontId?: string; baseline?: number; sourceCodes?: Record<string, number>;
  /** Top of the area that hides the original text; reaches above accents such as Ö and İ. */
  maskTop?: number;
  /** Bottom of the area that hides the original text; reaches below descenders. */
  maskBottom?: number;
  /** Horizontal shear of the original text matrix (synthetic italic), as tan(angle). */
  skew?: number;
  /** Paper color behind the original text, used when the old text has to be covered instead of deleted. */
  background?: string;
  /** Which match of the original text on the page this is (0 = first). */
  occurrence?: number;
  /** Formatting of a newly added text layer. */
  style?: { bold?: boolean; italic?: boolean; underline?: boolean; link?: string };
  /** Font chosen for a new text layer (see text-fonts.ts); overrides fontFamily. */
  fontKey?: string;
}

export type ExportOptions = {
  /** Supplies an installed copy of a font when the PDF only embeds a subset of it. */
  resolveFont?: (name: string) => Promise<ArrayBuffer | Uint8Array | null>
  /** Bytes of a font chosen for new text by its key (uploaded, installed or taken from the PDF). */
  fontBytes?: (key: string) => Promise<Uint8Array | null>
}

/** The font program a PDF embeds for `name` (first page that uses it), or null. */
export async function pdfFontBytes(source: Uint8Array, name: string): Promise<Uint8Array | null> {
  const doc = await PDFDocument.load(source.slice(), { updateMetadata: false })
  for (const page of doc.getPages()) {
    const bytes = embeddedFontBytes(doc, page, name)
    if (bytes) return bytes
  }
  return null
}

export function replacementChanged(item: Annotation): boolean {
  return item.originalText !== undefined && (item.text !== item.originalText
    || !!item.fontKey || item.color !== item.sourceColor || Math.abs((item.size || 0) - (item.sourceSize || 0)) > .001
    || Math.abs(item.x - (item.sourceX ?? item.x)) > .00001
    || Math.abs(item.y - (item.sourceY ?? item.y)) > .00001)
}

/** Width of a space the font cannot draw, in thousandths of an em. */
const SPACE_GAP = 250
type TextRun = { text: string; font: PDFFont }
function colorFromHex(value: string) {
  const color = /^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff'
  const [red, green, blue] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
  return rgb(red, green, blue)
}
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

/** Characters the chosen font has use it; the rest fall back to Noto. */
function customRuns(text: string, custom: { font: PDFFont; characters: Set<number> }, latin: PDFFont, extended: PDFFont,
  latinCharacters: Set<number>, extendedCharacters: Set<number>): TextRun[] {
  const runs: TextRun[] = []
  for (const character of text) {
    const point = character.codePointAt(0)!
    const font = custom.characters.has(point) || character === ' ' ? custom.font
      : latinCharacters.has(point) ? latin : extendedCharacters.has(point) ? extended : null
    if (!font) throw new Error(`Bu karakter kaydedilemiyor: ${character}`)
    const last = runs[runs.length - 1]
    if (last?.font === font) last.text += character
    else runs.push({ text: character, font })
  }
  return runs
}

/** Font dictionaries of a resource dictionary, including those of its form XObjects. */
function* fontDictionaries(doc: PDFDocument, resources: PDFDict | undefined, depth = 0): Generator<PDFDict> {
  if (!resources || depth > 5) return
  const fonts = resources.lookupMaybe(PDFName.of('Font'), PDFDict)
  for (const [, reference] of fonts?.entries() || []) {
    const font = doc.context.lookup(reference)
    if (font instanceof PDFDict) yield font
  }
  const forms = resources.lookupMaybe(PDFName.of('XObject'), PDFDict)
  for (const [, reference] of forms?.entries() || []) {
    const form = doc.context.lookup(reference)
    if (form instanceof PDFStream && form.dict.get(PDFName.of('Subtype'))?.toString() === '/Form')
      yield* fontDictionaries(doc, form.dict.lookupMaybe(PDFName.of('Resources'), PDFDict), depth + 1)
  }
}

function embeddedFontBytes(doc: PDFDocument, page: ReturnType<PDFDocument['getPage']>, name: string): Uint8Array | null {
  for (const font of fontDictionaries(doc, page.node.Resources())) {
    if (font.get(PDFName.of('BaseFont'))?.toString().replace(/^\//, '') !== name) continue
    const descendants = font.lookupMaybe(PDFName.of('DescendantFonts'), PDFArray)
    const descriptor = (descendants?.lookup(0, PDFDict) || font).lookupMaybe(PDFName.of('FontDescriptor'), PDFDict)
    if (!descriptor) continue
    const stream = descriptor.lookupMaybe(PDFName.of('FontFile2'), PDFStream)
      || descriptor.lookupMaybe(PDFName.of('FontFile3'), PDFStream)
      || descriptor.lookupMaybe(PDFName.of('FontFile'), PDFStream)
    if (!(stream instanceof PDFRawStream)) continue
    try { return decodePDFRawStream(stream).decode() }
    catch { continue }
  }
  return null
}

function originalFontResource(doc: PDFDocument, page: ReturnType<PDFDocument['getPage']>, name: string) {
  const fonts = page.node.Resources()?.lookupMaybe(PDFName.of('Font'), PDFDict)
  for (const [key, reference] of fonts?.entries() || []) {
    const font = doc.context.lookup(reference, PDFDict)
    if (font.get(PDFName.of('BaseFont'))?.toString().replace(/^\//, '') !== name) continue
    return { key, bytesPerCode: font.get(PDFName.of('Subtype'))?.toString() === '/Type0' ? 2 : 1 }
  }
  return null
}

/** Standard PDF font name for a CSS family and style; the installed copy is looked up by this name. */
export function standardFontName(family: string | undefined, bold: boolean, italic: boolean): string {
  const name = (family || '').toLowerCase()
  if (name.includes('courier') || name.includes('mono'))
    return bold && italic ? 'Courier-BoldOblique' : bold ? 'Courier-Bold' : italic ? 'Courier-Oblique' : 'Courier'
  if (name.includes('times') || (name.includes('serif') && !name.includes('sans')))
    return bold && italic ? 'Times-BoldItalic' : bold ? 'Times-Bold' : italic ? 'Times-Italic' : 'Times-Roman'
  return bold && italic ? 'Helvetica-BoldOblique' : bold ? 'Helvetica-Bold' : italic ? 'Helvetica-Oblique' : 'Helvetica'
}

export async function exportPdf(source: Uint8Array, annotations: Annotation[], removed: number[], compact: boolean,
  options: ExportOptions = {}): Promise<Uint8Array> {
  annotations = annotations.filter(annotation => !annotation.hidden)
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
  const installedFonts = new Map<string, Promise<PDFFont | null>>()
  function installedFont(name: string): Promise<PDFFont | null> {
    if (!options.resolveFont) return Promise.resolve(null)
    if (!installedFonts.has(name)) installedFonts.set(name, options.resolveFont(name)
      .then(bytes => bytes ? doc.embedFont(bytes, { subset: true }) : null).catch(() => null))
    return installedFonts.get(name)!
  }
  const replacementFonts = new Map<string, Promise<PDFFont>>()
  async function replacementFont(key: string, url: string): Promise<PDFFont> {
    if (!replacementFonts.has(key)) replacementFonts.set(key, (async () => {
      const response = await fetch(url)
      if (!response.ok) throw new Error('Yazı tipi indirilemedi.')
      return doc.embedFont(await response.arrayBuffer(), { subset: true })
    })())
    return replacementFonts.get(key)!
  }
  const chosenFonts = new Map<string, Promise<{ font: PDFFont; characters: Set<number>; name: string } | null>>()
  /** `std:Family` means the installed standard font in the given weight (null in the browser: Noto is used). */
  function chosenFont(key: string, bold = false, italic = false) {
    const cacheKey = key.startsWith('std:') ? `${key}:${bold}:${italic}` : key
    if (!chosenFonts.has(cacheKey)) chosenFonts.set(cacheKey, (async () => {
      let bytes: Uint8Array | ArrayBuffer | null = key.startsWith('std:')
        ? await options.resolveFont?.(standardFontName(key.slice(4), bold, italic)).catch(() => null) ?? null
        : await options.fontBytes?.(key) ?? null
      if (!bytes && key.startsWith('pdf:')) {
        const name = key.slice(4)
        bytes = options.resolveFont ? await options.resolveFont(name).catch(() => null) : null
        if (!bytes) for (const page of doc.getPages()) { bytes = embeddedFontBytes(doc, page, name); if (bytes) break }
      }
      if (!bytes && key.startsWith('std:')) {
        const font = await replacementFont(liberationFor(standardFontName(key.slice(4), bold, italic)).key,
          liberationFor(standardFontName(key.slice(4), bold, italic)).url).catch(() => null)
        return font ? { font, characters: new Set(font.getCharacterSet()), name: font.name } : null
      }
      if (!bytes) return null
      try {
        const font = await doc.embedFont(bytes, { subset: true })
        return { font, characters: new Set(font.getCharacterSet()), name: font.name }
      } catch { return null }
    })())
    return chosenFonts.get(cacheKey)!
  }
  // Delete the old glyphs of edited text from the page content itself, before anything is drawn.
  // First by position (every glyph on the run's baseline between its edges, also inside form
  // XObjects), then by character codes. The box is only a fallback when both fail.
  const removedOriginals = new Set<Annotation>()
  const removedRuns = new Map<string, number[]>()
  for (const annotation of annotations) {
    if (removed.includes(annotation.page) || annotation.type !== 'text' || annotation.originalText === undefined
      || !replacementChanged(annotation)) continue
    const page = doc.getPage(annotation.page - 1)
    const key = `${annotation.page}:${annotation.originalFontName}:${annotation.originalText}`
    const occurrence = annotation.occurrence ?? 0
    const left = annotation.sourceX ?? annotation.x
    // By position first: it also deletes copies of the run drawn at the same place (Visio
    // draws box text several times, hidden under the box), which search would still find.
    const byPosition = removeTextInBox(doc, page, {
      left, right: left + (annotation.sourceWidth ?? annotation.width),
      baseline: annotation.baseline ?? annotation.y + annotation.height * .8,
    })
    const done = byPosition || (!!annotation.originalFontName && !!annotation.sourceCodes && removeTextRun(doc, page,
      fontInfos(doc, page, annotation.originalFontName), annotation.originalText, annotation.sourceCodes,
      occurrence - (removedRuns.get(key) || []).filter(value => value < occurrence).length))
    if (!done) continue
    if (!byPosition) removedRuns.set(key, [...(removedRuns.get(key) || []), occurrence])
    removedOriginals.add(annotation)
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
      page.drawRectangle({ x, y, width: boxWidth, height: boxHeight, color: colorFromHex(annotation.color || '#ffffff') })
    } else if (annotation.type === 'image' && annotation.data) {
      const bytes = annotation.data.slice()
      const picture = bytes[0] === 0x89 ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
      page.drawImage(picture, { x, y, width: boxWidth, height: boxHeight })
    } else if (annotation.type === 'text' && annotation.style && annotation.originalText === undefined) {
      // New text layer: Unicode fonts (installed Arial/Times/Courier, else Noto) so Turkish letters survive.
      const { bold = false, italic = false, underline = false, link = '' } = annotation.style
      const text = annotation.text || ''
      const custom = annotation.fontKey ? await chosenFont(annotation.fontKey) : null
      const standard = standardFontName(annotation.fontFamily, bold, italic)
      let installed = custom ? null : await installedFont(standard)
      if (!custom && !installed) {
        const stand = liberationFor(standard)
        installed = await replacementFont(stand.key, stand.url).catch(() => null)
      }
      if (installed) {
        const characters = new Set(installed.getCharacterSet())
        if ([...text].some(char => char !== '\n' && !characters.has(char.codePointAt(0)!))) installed = null
      }
      const [regular, wide] = bold && !installed
        ? [await replacementFont('noto-bold', boldLatinUrl), await replacementFont('noto-bold-ext', boldLatinExtUrl)]
        : [latin, extended]
      const regularCharacters = regular === latin ? latinCharacters : new Set(regular.getCharacterSet())
      const wideCharacters = wide === extended ? extendedCharacters : new Set(wide.getCharacterSet())
      const size = annotation.size || 16
      const color = colorFromHex(annotation.color || '#142236')
      const skew = italic && !(installed && /italic|oblique/i.test(installed.name)) && !(custom && /italic|oblique/i.test(custom.name)) ? degrees(12) : undefined
      // A chosen font has one weight: bold is drawn twice, a hair apart, unless the font is bold itself.
      const fakeBold = bold && !!custom && !/bold|black|heavy|semibold|demi/i.test(custom.name)
      const top = (1 - annotation.y) * height
      let widest = 0
      const lines = text.split('\n')
      lines.forEach((line, index) => {
        const baseline = top - size - index * size * 1.25
        const runs = installed ? [{ text: line, font: installed }]
          : custom ? customRuns(line, custom, regular, wide, regularCharacters, wideCharacters)
          : textRuns(line, regular, wide, regularCharacters, wideCharacters)
        let offset = 0
        for (const run of runs) {
          if (!run.text) continue
          // A subset font may lack the space glyph: draw word by word with a quarter-em gap.
          const hasSpace = run.font.getCharacterSet().includes(32)
          for (const piece of hasSpace ? [run.text] : run.text.split(/( )/)) {
            if (!piece) continue
            if (!hasSpace && piece === ' ') { offset += size * SPACE_GAP / 1000; continue }
            page.drawText(piece, { x: x + offset, y: baseline, size, font: run.font, color, ...(skew ? { ySkew: skew } : {}) })
            if (fakeBold && custom && run.font === custom.font)
              page.drawText(piece, { x: x + offset + size * .03, y: baseline, size, font: run.font, color, ...(skew ? { ySkew: skew } : {}) })
            offset += run.font.widthOfTextAtSize(piece, size)
          }
        }
        widest = Math.max(widest, offset)
        if (underline && offset > 0) page.drawLine({ start: { x, y: baseline - size * .13 }, end: { x: x + offset, y: baseline - size * .13 },
          thickness: Math.max(.5, size * .06), color })
      })
      const address = link.trim()
      if (address) {
        if (!/^https?:\/\//i.test(address)) throw new Error('Bağlantı http:// veya https:// ile başlamalı')
        const bottom = top - size - (lines.length - 1) * size * 1.25 - size * .3
        const annotationRef = doc.context.register(doc.context.obj({
          Type: 'Annot', Subtype: 'Link', Rect: [x, bottom, x + widest, top], Border: [0, 0, 0],
          A: { S: 'URI', URI: PDFString.of(address) },
        }))
        page.node.addAnnot(annotationRef)
      }
    } else if (annotation.type === 'text') {
      if (annotation.originalText !== undefined && !replacementChanged(annotation)) continue
      const removedOriginal = removedOriginals.has(annotation)
      if (annotation.originalText !== undefined && !removedOriginal) {
        const sourceTop = annotation.sourceY ?? annotation.y
        const sourceBottom = Math.max(sourceTop + (annotation.sourceHeight ?? annotation.height), annotation.maskBottom ?? 0)
        const maskTop = Math.min(sourceTop, annotation.maskTop ?? sourceTop)
        page.drawRectangle({ x: (annotation.sourceX ?? annotation.x) * width,
          y: (1 - sourceBottom) * height,
          width: (annotation.sourceWidth ?? annotation.width) * width,
          height: (sourceBottom - maskTop) * height, color: colorFromHex(annotation.background || '#ffffff') })
      }
      const color = annotation.color || '#18243a'
      const [red, green, blue] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
      const lines = (annotation.text || '').split('\n')
      if (annotation.originalText !== undefined && annotation.originalFontName && annotation.sourceCodes && !annotation.fontKey) {
        const resource = originalFontResource(doc, page, annotation.originalFontName)
        // Spaces are often positioned rather than drawn, so the font may have no code for them.
        const characters = [...(annotation.text || '')].filter(char => char !== '\n' && !(char === ' ' && !Number.isInteger(annotation.sourceCodes![char])))
        if (resource && characters.every(char => Number.isInteger(annotation.sourceCodes![char])
          && annotation.sourceCodes![char] >= 0 && annotation.sourceCodes![char] < 256 ** resource.bytesPerCode)) {
          const size = annotation.size || 16
          const baseline = (1 - annotation.y - ((annotation.baseline ?? annotation.y)
            - (annotation.sourceY ?? annotation.y)) * size / (annotation.sourceSize || size)) * height
          const lineHeight = (annotation.sourceHeight ?? annotation.height) * height
            * size / (annotation.sourceSize || size)
          page.pushOperators(pushGraphicsState(), setFillingRgbColor(red, green, blue))
          lines.forEach((line, index) => {
            // A space without a code becomes a quarter-em gap in a TJ array.
            const parts: Array<PDFHexString | number> = []
            let hex = ''
            for (const char of line) {
              const code = annotation.sourceCodes![char]
              if (Number.isInteger(code)) { hex += code.toString(16).padStart(resource.bytesPerCode * 2, '0'); continue }
              if (hex) { parts.push(PDFHexString.of(hex)); hex = '' }
              parts.push(-SPACE_GAP)
            }
            if (hex) parts.push(PDFHexString.of(hex))
            page.pushOperators(beginText(), setFontAndSize(resource.key, size),
              setTextMatrix(1, 0, annotation.skew || 0, 1, x, baseline - index * lineHeight),
              PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [doc.context.obj(parts)]), endText())
          })
          page.pushOperators(popGraphicsState())
          continue
        }
      }
      let preferred: PDFFont | null = null
      // Edited text with a font the user chose: that font, Noto for the characters it lacks.
      const originalBold = /bold|black|semibold|demi|heavy/i.test(annotation.originalFontName || '')
      const originalItalic = /italic|oblique/i.test(annotation.originalFontName || '')
      const picked = annotation.originalText !== undefined && annotation.fontKey
        ? await chosenFont(annotation.fontKey, originalBold, originalItalic) : null
      if (picked) preferred = picked.font
      else if (annotation.originalText !== undefined && !annotation.fontKey) {
        if (!annotation.originalFontName) throw new Error('Bu metnin orijinal fontu belirlenemedi; görünümü değiştirmeden kaydedilemiyor.')
        const fontKey = `${annotation.page}:${annotation.originalFontName}`
        if (!originalFonts.has(fontKey)) originalFonts.set(fontKey,
          await (async () => {
            const bytes = embeddedFontBytes(doc, page, annotation.originalFontName!)
            // Subset fonts copied out of a PDF may lack tables fontkit needs (such as 'name').
            try { return bytes ? await doc.embedFont(bytes, { subset: true }) : null } catch { return null }
          })())
        preferred = originalFonts.get(fontKey) || null
        const missing = (font: PDFFont | null) => {
          if (!font) return true
          const characters = new Set(font.getCharacterSet())
          return [...(annotation.text || '')].some(char => !/\s/.test(char) && !characters.has(char.codePointAt(0)!))
        }
        if (missing(preferred)) {
          const installed = await installedFont(annotation.originalFontName)
          if (!missing(installed)) preferred = installed
        }
        if (missing(preferred) && /dejavusans/i.test(annotation.originalFontName)) {
          const bold = /bold|black|semibold|demi/i.test(annotation.originalFontName)
          preferred = await replacementFont(bold ? 'dejavu-bold' : 'dejavu', bold ? dejaVuSansBoldUrl : dejaVuSansUrl)
        }
        if (missing(preferred)) preferred = null
      }
      const bold = !preferred && /bold|black|semibold|demi/i.test(annotation.originalFontName || '')
      const [fallbackLatin, fallbackExtended] = bold
        ? [await replacementFont('noto-bold', boldLatinUrl), await replacementFont('noto-bold-ext', boldLatinExtUrl)]
        : [latin, extended]
      const fallbackLatinCharacters = bold ? new Set(fallbackLatin.getCharacterSet()) : latinCharacters
      const fallbackExtendedCharacters = bold ? new Set(fallbackExtended.getCharacterSet()) : extendedCharacters
      const runs = lines.map(line => picked ? customRuns(line, picked, fallbackLatin, fallbackExtended, fallbackLatinCharacters, fallbackExtendedCharacters)
        : preferred ? [{ text: line, font: preferred }]
        : textRuns(line, fallbackLatin, fallbackExtended, fallbackLatinCharacters, fallbackExtendedCharacters))
      const metricsFont = preferred || fallbackLatin
      const fontHeight = metricsFont.heightAtSize(1)
      const fontDescent = fontHeight - metricsFont.heightAtSize(1, { descender: false })
      const size = annotation.size || 16
      const firstBaselineY = annotation.baseline !== undefined && annotation.originalText !== undefined
        ? (1 - annotation.y - (annotation.baseline - (annotation.sourceY ?? annotation.y))
          * size / (annotation.sourceSize || size)) * height
        : (1 - annotation.y) * height - size * (fontHeight - fontDescent)
      runs.forEach((line, index) => {
        let offset = 0
        for (const run of line) {
          // A subset font may lack the space glyph: draw word by word with a quarter-em gap.
          const hasSpace = run.font.getCharacterSet().includes(32)
          for (const piece of hasSpace ? [run.text] : run.text.split(/( )/)) {
            if (!piece) continue
            if (!hasSpace && piece === ' ') { offset += size * SPACE_GAP / 1000; continue }
            page.drawText(piece, { x: x + offset, y: firstBaselineY - size * index * fontHeight,
              size, font: run.font, color: rgb(red, green, blue),
              ...(annotation.skew ? { ySkew: degrees(Math.atan(annotation.skew) * 180 / Math.PI) } : {}) })
            offset += run.font.widthOfTextAtSize(piece, size)
          }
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
