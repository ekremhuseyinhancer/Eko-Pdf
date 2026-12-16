#!/usr/bin/env python3
"""Generate the three static GitHub Pages download pages from shared copy."""
from html import escape
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
# Download links follow the app version; the release is published by the desktop workflow on tag push.
VERSION = json.loads((ROOT / "src-tauri" / "tauri.conf.json").read_text())["version"]
RELEASE = f"https://github.com/ekremhuseyinhancer/Eko-Pdf/releases/download/v{VERSION}/"
RELEASE_PAGE = f"https://github.com/ekremhuseyinhancer/Eko-Pdf/releases/tag/v{VERSION}"

COPY = {
    "tr": {
        "file": "index.html", "title": "EKO PDF — Masaüstü PDF düzenleyici", "meta": "Mac, Windows ve Linux için EKO PDF masaüstü PDF düzenleyicisini indirin.",
        "download": "İndir", "install": "Kurulum", "guide": "Kullanım kılavuzu", "guide_file": "kullanim.html", "eyebrow": "Masaüstü PDF düzenleyici", "headline": "PDF düzenle.", "headline2": "Dosyan sende.",
        "intro": "PDF’ni tarayıcıda aç, metin ve görsel ekle, sonucu bilgisayarına indir. Kurulum gerekmez; dosyan sunucuya yüklenmez.", "cta": "Tarayıcıda düzenle", "web_nav": "Web editör", "desktop_cta": "Masaüstü sürümü", "version": "Ücretsiz web editörü · Mac, Windows ve Linux",
        "hero_fact1": "Dosyalar bilgisayarında", "hero_fact2": "İsteğe bağlı küçültme", "hero_fact3": "Yeni PDF olarak kayıt",
        "mock_file": "ornek-belge.pdf", "mock_open": "Aç", "mock_save": "Kaydet", "mock_select": "Seç", "mock_text": "Metin", "mock_image": "Görsel", "mock_sign": "İmza", "mock_pages": "SAYFALAR", "mock_page": "Sayfa 1", "mock_layers": "KATMANLAR", "mock_heading": "Proje özeti", "mock_sub": "Hazırlanma tarihi · 10 Aralık 2026", "mock_selected": "Düzenlenebilir metin alanı", "mock_layer_text": "Metin alanı", "mock_layer_page": "PDF sayfası", "mock_properties": "ÖZELLİKLER", "mock_font": "Yazı tipi", "mock_size": "Boyut", "mock_caption": "EKO PDF arayüzünü temsil eden çizim",
        "downloads_heading": "Bilgisayarına kur.", "downloads_sub": "İşletim sistemine uygun paketi seç. Dosyalar doğrudan GitHub sürümümüzden indirilir.", "apple_silicon": "Mac · Apple Silicon", "apple_sub": "M1, M2, M3, M4 ve yeni modeller", "windows_sub": "Windows 10 ve 11 · 64 bit", "intel": "Mac · Intel", "intel_sub": "Intel işlemcili Mac modelleri", "linux": "Linux · x64", "linux_sub": "Ubuntu, Debian ve diğer dağıtımlar", "msi": "MSI dosyası", "appimage": "AppImage dosyası", "mac_help": "Mac paketleri henüz Apple tarafından doğrulanmadı; macOS açılmalarını engelleyebilir. Hangi sürümü indireceğini bilmiyorsan Apple menüsü → Bu Mac Hakkında bölümündeki çip veya işlemciyi kontrol et.", "all_files": "Tüm dosyalar ve sürüm notları ↗",
        "mac_install": "Mac’te kurulum", "mac_install_copy": "DMG dosyasını açıp EKO PDF simgesini Applications klasörüne sürükle. Bu önizleme sürümü Apple Developer ID ile imzalanıp noterlenmedi. macOS uygulamayı açmayı engelleyebilir.",
        "windows_install": "Windows kurulumu", "windows_install_copy": "EXE kurulumunu çalıştır; kurumsal dağıtım için MSI dosyasını kullanabilirsin. GitHub’daki EXE ve MSI henüz imzasız; Smart App Control engelleyebilir. Microsoft Store paketi sertifikasyonda.",
        "linux_install": "Linux sürümleri", "linux_install_copy": "DEB: Ubuntu 22.04, 24.04, 26.04, 26.10; Debian 12/13; Linux Mint 22.3; Pop!_OS 26.04. AppImage: Fedora 45, Arch, Manjaro ve openSUSE Tumbleweed üzerinde denenebilir. Yalnızca Ubuntu 22.04 üzerinde derleme doğrulandı.",
        "guide_heading": "Kurulum, birkaç adımda.", "guide_sub": "İndirdiğin dosyayı aç ve işletim sistemine uygun adımları izle.", "mac_step1": "DMG dosyasını aç", "mac_step2": "EKO PDF’yi Applications klasörüne sürükle", "mac_note": "Bu önizleme Apple tarafından doğrulanmadı; macOS uygulamayı açmayı engelleyebilir.",
        "mac_button": "Mac sürümünü seç", "mac_status": "İmzasız önizleme · macOS açılmasını engelleyebilir", "win_step1": "EXE dosyasını çalıştır", "win_step2": "Kurumsal dağıtım için MSI dosyasını kullan", "win_note": "GitHub paketleri imzasızdır; Smart App Control engelleyebilir.", "store_button": "Microsoft Store’da görüntüle", "store_status": "Sertifikasyonda · indirme onaydan sonra açılır", "linux_deb": "DEB · Debian ailesi", "linux_appimage": "AppImage · diğerleri", "linux_deb_versions": "Ubuntu 22.04, 24.04, 26.04 LTS, 26.10 · Debian 12, 13 · Mint 22.3 · Pop!_OS 26.04", "linux_appimage_versions": "Fedora 45 · Arch Linux · Manjaro · openSUSE Tumbleweed", "linux_test": "Ubuntu 22.04 üzerinde derlendi; DEB kurulumu Ubuntu 26.04 ve Debian 13 üzerinde doğrulandı. Grafik arayüz ve listedeki diğer sürümler henüz test edilmedi. AppImage sistem bağımlılıkları isteyebilir. Yalnızca x64; ARM64/Alpine paketi yok.",
        "footer": "Masaüstü PDF düzenleyici", "notes": "Yama notları", "source": "Kaynak kod", "releases": "Sürüm dosyaları", "privacy": "Gizlilik",
    },
    "en": {
        "file": "en.html", "title": "EKO PDF — Desktop PDF editor", "meta": "Download EKO PDF for Mac, Windows and Linux. Edit PDF files on your desktop.",
        "download": "Download", "install": "Installation", "guide": "User guide", "guide_file": "guide.html", "eyebrow": "Edit PDFs on your desktop", "headline": "Edit PDFs.", "headline2": "Files stay yours.",
        "intro": "Open a PDF in your browser, add text and images, and download the result. No installation or upload required.", "cta": "Edit in browser", "web_nav": "Web editor", "desktop_cta": "Desktop downloads", "version": "Free web editor · Mac, Windows and Linux",
        "hero_fact1": "Files stay on your computer", "hero_fact2": "Optional compression", "hero_fact3": "Save as a new PDF",
        "mock_file": "sample-document.pdf", "mock_open": "Open", "mock_save": "Save", "mock_select": "Select", "mock_text": "Text", "mock_image": "Image", "mock_sign": "Sign", "mock_pages": "PAGES", "mock_page": "Page 1", "mock_layers": "LAYERS", "mock_heading": "Project overview", "mock_sub": "Prepared · December 10, 2026", "mock_selected": "Editable text element", "mock_layer_text": "Text element", "mock_layer_page": "PDF page", "mock_properties": "PROPERTIES", "mock_font": "Typeface", "mock_size": "Size", "mock_caption": "Illustration of the EKO PDF interface",
        "downloads_heading": "Install it on your computer.", "downloads_sub": "Choose the package for your operating system. Files download directly from our GitHub release.", "apple_silicon": "Mac · Apple Silicon", "apple_sub": "M1, M2, M3, M4 and newer models", "windows_sub": "Windows 10 and 11 · 64-bit", "intel": "Mac · Intel", "intel_sub": "Intel-based Mac models", "linux": "Linux · x64", "linux_sub": "Ubuntu, Debian and other distributions", "msi": "MSI installer", "appimage": "AppImage file", "mac_help": "Mac packages are not yet verified by Apple; macOS may block them from opening. To choose a version, check the chip or processor under Apple menu → About This Mac.", "all_files": "All files and release notes ↗",
        "mac_install": "Install on Mac", "mac_install_copy": "Open the DMG and drag EKO PDF into Applications. This preview is not signed with an Apple Developer ID or notarized. macOS may block it from opening.",
        "windows_install": "Install on Windows", "windows_install_copy": "Run the EXE installer, or use the MSI for managed deployment. The GitHub EXE and MSI are not signed yet and may be blocked by Smart App Control. The Microsoft Store package is in certification.",
        "linux_install": "Linux versions", "linux_install_copy": "DEB targets include Ubuntu 22.04/24.04/26.04/26.10, Debian 12/13, Mint 22.3 and Pop!_OS 26.04. AppImage may work on Fedora 45, Arch, Manjaro and openSUSE Tumbleweed. Built on Ubuntu 22.04 only; newer systems are not tested yet.",
        "guide_heading": "Install in a few steps.", "guide_sub": "Open the downloaded file and follow the steps for your system.", "mac_step1": "Open the DMG file", "mac_step2": "Drag EKO PDF into Applications", "mac_note": "This preview is not verified by Apple; macOS may block it from opening.",
        "mac_button": "Choose a Mac version", "mac_status": "Unsigned preview · macOS may block launch", "win_step1": "Run the EXE installer", "win_step2": "Use the MSI for managed deployment", "win_note": "GitHub packages are unsigned and Smart App Control may block them.", "store_button": "View on Microsoft Store", "store_status": "In certification · download opens after approval", "linux_deb": "DEB · Debian family", "linux_appimage": "AppImage · others", "linux_deb_versions": "Ubuntu 22.04, 24.04, 26.04 LTS, 26.10 · Debian 12, 13 · Mint 22.3 · Pop!_OS 26.04", "linux_appimage_versions": "Fedora 45 · Arch Linux · Manjaro · openSUSE Tumbleweed", "linux_test": "Built on Ubuntu 22.04; DEB installation verified on Ubuntu 26.04 and Debian 13. The GUI and other listed releases have not been tested. AppImage may need system libraries. x64 only; no ARM64/Alpine package.",
        "footer": "Desktop PDF editor", "source": "Source code", "releases": "Release files", "privacy": "Privacy",
    },
    "es": {
        "file": "es.html", "title": "EKO PDF — Editor de PDF de escritorio", "meta": "Descarga EKO PDF para Mac, Windows y Linux. Edita archivos PDF en tu ordenador.",
        "download": "Descargar", "install": "Instalación", "guide": "Guía de uso", "guide_file": "guia.html", "eyebrow": "Editor de PDF de escritorio", "headline": "Edita PDF.", "headline2": "Tu archivo, contigo.",
        "intro": "Abre un PDF en el navegador, añade texto e imágenes y descarga el resultado. Sin instalar ni subir archivos.", "cta": "Editar en navegador", "web_nav": "Editor web", "desktop_cta": "Descargas de escritorio", "version": "Editor web gratis · Mac, Windows y Linux",
        "hero_fact1": "Archivos en tu equipo", "hero_fact2": "Compresión opcional", "hero_fact3": "Guardar como nuevo PDF",
        "mock_file": "documento-ejemplo.pdf", "mock_open": "Abrir", "mock_save": "Guardar", "mock_select": "Seleccionar", "mock_text": "Texto", "mock_image": "Imagen", "mock_sign": "Firma", "mock_pages": "PÁGINAS", "mock_page": "Página 1", "mock_layers": "CAPAS", "mock_heading": "Resumen del proyecto", "mock_sub": "Preparado · 10 de diciembre de 2026", "mock_selected": "Elemento de texto editable", "mock_layer_text": "Elemento de texto", "mock_layer_page": "Página PDF", "mock_properties": "PROPIEDADES", "mock_font": "Tipografía", "mock_size": "Tamaño", "mock_caption": "Ilustración de la interfaz de EKO PDF",
        "downloads_heading": "Instálalo en tu equipo.", "downloads_sub": "Elige el paquete para tu sistema operativo. Descarga directa desde nuestra versión en GitHub.", "apple_silicon": "Mac · Apple Silicon", "apple_sub": "M1, M2, M3, M4 y modelos posteriores", "windows_sub": "Windows 10 y 11 · 64 bits", "intel": "Mac · Intel", "intel_sub": "Modelos Mac con procesador Intel", "linux": "Linux · x64", "linux_sub": "Ubuntu, Debian y otras distribuciones", "msi": "Instalador MSI", "appimage": "Archivo AppImage", "mac_help": "Los paquetes para Mac aún no están verificados por Apple; macOS puede impedir que se abran. Para elegir una versión, consulta el chip o procesador en el menú Apple → Acerca de este Mac.", "all_files": "Todos los archivos y notas de versión ↗",
        "mac_install": "Instalación en Mac", "mac_install_copy": "Abre el DMG y arrastra EKO PDF a Aplicaciones. Esta versión preliminar no está firmada con Developer ID ni notarizada por Apple. macOS puede impedir que se abra.",
        "windows_install": "Instalación en Windows", "windows_install_copy": "Ejecuta el instalador EXE o utiliza el MSI para instalaciones administradas. Los archivos EXE y MSI de GitHub aún no están firmados y Smart App Control puede bloquearlos. El paquete de Microsoft Store está en certificación.",
        "linux_install": "Versiones de Linux", "linux_install_copy": "Objetivos DEB: Ubuntu 22.04/24.04/26.04/26.10, Debian 12/13, Mint 22.3 y Pop!_OS 26.04. AppImage puede funcionar en Fedora 45, Arch, Manjaro y openSUSE Tumbleweed. Compilado solo en Ubuntu 22.04; las demás versiones no se han probado.",
        "guide_heading": "Instala en pocos pasos.", "guide_sub": "Abre el archivo descargado y sigue los pasos para tu sistema.", "mac_step1": "Abre el archivo DMG", "mac_step2": "Arrastra EKO PDF a Aplicaciones", "mac_note": "Esta versión preliminar no está verificada por Apple; macOS puede impedir que se abra.",
        "mac_button": "Elegir versión para Mac", "mac_status": "Versión sin firma · macOS puede bloquearla", "win_step1": "Ejecuta el instalador EXE", "win_step2": "Usa el MSI para instalaciones administradas", "win_note": "Los paquetes de GitHub no están firmados y Smart App Control puede bloquearlos.", "store_button": "Ver en Microsoft Store", "store_status": "En certificación · la descarga se activará tras la aprobación", "linux_deb": "DEB · familia Debian", "linux_appimage": "AppImage · otros", "linux_deb_versions": "Ubuntu 22.04, 24.04, 26.04 LTS, 26.10 · Debian 12, 13 · Mint 22.3 · Pop!_OS 26.04", "linux_appimage_versions": "Fedora 45 · Arch Linux · Manjaro · openSUSE Tumbleweed", "linux_test": "Compilado en Ubuntu 22.04; instalación DEB verificada en Ubuntu 26.04 y Debian 13. La interfaz gráfica y las demás versiones de la lista no se han probado. AppImage puede requerir bibliotecas del sistema. Solo x64; sin paquete ARM64/Alpine.",
        "footer": "Editor de PDF de escritorio", "source": "Código fuente", "releases": "Archivos de versión", "privacy": "Privacidad",
    },
}

ICONS = {
    "folder": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h6l2 2h10v11H3z"/></svg>',
    "cursor": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 3 13 9-6 1-2 6z"/></svg>',
    "image": '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1"/><path d="m4 18 6-5 4 3 3-5 4 5"/></svg>',
    "pen": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 5-1 11-11-4-4L5 15zM13 7l4 4"/></svg>',
    "text": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M12 6v13m-4 0h8"/></svg>',
    "layers": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5M3 16l9 5 9-5"/></svg>',
    "download": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v13m-5-5 5 5 5-5M4 20h16"/></svg>',
    "apple": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.05 12.54c.02 2.15 1.89 2.87 1.91 2.88-.02.05-.3 1.06-.98 2.1-.58.89-1.18 1.78-2.12 1.8-.93.02-1.23-.55-2.29-.55-1.06 0-1.39.54-2.26.57-.91.03-1.61-.97-2.2-1.85-1.2-1.73-2.12-4.89-.89-7.02a3.4 3.4 0 0 1 2.84-1.73c.89-.02 1.72.6 2.26.6.54 0 1.56-.75 2.63-.64.45.02 1.72.18 2.53 1.37-.07.04-1.51.88-1.49 2.47ZM15.24 7.56c.49-.59.82-1.41.73-2.23-.7.03-1.55.47-2.06 1.06-.45.52-.84 1.35-.74 2.15.79.06 1.59-.4 2.07-.98Z"/></svg>',
    "windows": '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#f25022" d="M1 1h10v10H1z"/><path fill="#7fba00" d="M13 1h10v10H13z"/><path fill="#00a4ef" d="M1 13h10v10H1z"/><path fill="#ffb900" d="M13 13h10v10H13z"/></svg>',
}


def render(lang, t):
    e = lambda key: escape(t[key])
    language_links = "".join(
        f'<a href="{COPY[code]["file"]}" hreflang="{code}"' + (' aria-current="page"' if code == lang else "") + f'>{code.upper()}</a>'
        for code in ("tr", "en", "es")
    )
    cards = [
        (t["apple_silicon"], t["apple_sub"], f"EKO.PDF_{VERSION}_aarch64.dmg", "DMG", "apple", ""),
        ("Windows", t["windows_sub"], f"EKO.PDF_{VERSION}_x64-setup.exe", "EXE", "windows", f'<a class="secondary" href="{RELEASE}EKO.PDF_{VERSION}_x64_en-US.msi">{e("msi")}</a>'),
        (t["intel"], t["intel_sub"], f"EKO.PDF_{VERSION}_x64.dmg", "DMG", "apple", ""),
        (t["linux"], t["linux_sub"], f"EKO.PDF_{VERSION}_amd64.deb", "DEB", "linux", f'<a class="secondary" href="{RELEASE}EKO.PDF_{VERSION}_amd64.AppImage">{e("appimage")}</a>'),
    ]
    card_html = "".join(
        f'<article class="download-row"><div class="os-icon {"apple" if icon == "apple" else ""}" aria-hidden="true">'
        + (f'<img src="assets/linux.svg" width="25" height="25" alt="">' if icon == "linux" else ICONS[icon])
        + f'</div><div class="os-copy"><h3>{escape(title)}</h3><p>{escape(sub)}</p>{secondary}</div>'
        + f'<a class="get" href="{RELEASE}{file}" aria-label="{escape(title)} {ext}">{ext} {ICONS["download"]}</a></article>'
        for title, sub, file, ext, icon, secondary in cards
    )
    # The release notes page (yama-notlari.html) is Turkish only.
    notes_nav = f'<a href="yama-notlari.html">{e("notes")}</a>' if "notes" in t else ""
    notes_footer = f' · <a href="yama-notlari.html">{e("notes")}</a>' if "notes" in t else ""
    return f'''<!doctype html>
<html lang="{lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#111d32">
<meta name="description" content="{e('meta')}"><title>{e('title')}</title>
<link rel="icon" href="assets/icon.png" type="image/png"><link rel="stylesheet" href="assets/site.css">
<link rel="canonical" href="https://ekremhuseyinhancer.github.io/Eko-Pdf/{'' if lang == 'tr' else t['file']}">
{''.join(f'<link rel="alternate" hreflang="{code}" href="https://ekremhuseyinhancer.github.io/Eko-Pdf/{"" if code == "tr" else COPY[code]["file"]}">' for code in ('tr', 'en', 'es'))}
</head><body>
<div class="top"><div class="wrap"><header><a class="brand" href="#top"><img src="assets/icon.png" alt="">EKO PDF</a><div class="header-right"><nav aria-label="Navigation"><a href="editor/">{e('web_nav')}</a><a href="#downloads">{e('download')}</a><a href="#installation">{e('install')}</a><a href="{e('guide_file')}">{e('guide')}</a>{notes_nav}<a href="https://github.com/ekremhuseyinhancer/Eko-Pdf">GitHub ↗</a></nav><div class="language" aria-label="Language">{language_links}</div></div></header>
<section class="hero" id="top"><div class="hero-copy"><div class="eyebrow"><span class="eyebrow-line"></span>{e('eyebrow')}</div><h1>{e('headline')}<br><em>{e('headline2')}</em></h1><p class="intro">{e('intro')}</p><div class="hero-actions"><a class="primary" href="editor/">{e('cta')} ↗</a><a class="text-link" href="#downloads">{e('desktop_cta')} <span aria-hidden="true">↓</span></a></div><p class="version">{e('version')}</p></div>
<div class="preview" role="img" aria-label="{e('mock_caption')}"><div class="editor"><div class="editor-top"><div class="dots"><i></i><i></i><i></i></div><img src="assets/icon.png" alt=""><strong>EKO PDF</strong><span class="filename">{e('mock_file')}</span><div class="window-actions"><span>{e('mock_open')}</span><span>{e('mock_save')}</span></div></div>
<div class="editor-toolbar"><span class="active">{ICONS['cursor']}{e('mock_select')}</span><span>{ICONS['text']}{e('mock_text')}</span><span>{ICONS['image']}{e('mock_image')}</span><span class="hide-md">{ICONS['pen']}{e('mock_sign')}</span><span class="spacer"></span><span class="hide-sm">↶</span><span class="hide-sm">↷</span></div>
<div class="editor-body"><div class="thumbnails"><div class="panel-label">{e('mock_pages')}</div><div class="thumb"><div class="thumb-paper"><i></i><i></i><i></i><i></i></div><div class="thumb-num">{e('mock_page')}</div></div></div>
<div class="workspace"><div class="page"><h2>{e('mock_heading')}</h2><div class="subtitle">{e('mock_sub')}</div><div class="rule"></div><div class="line"></div><div class="line mid"></div><div class="line short"></div><div class="selection">{e('mock_selected')}<b></b><b></b></div><div class="line light"></div><div class="line light mid"></div></div><div class="guide"></div></div>
<div class="inspector"><div class="panel-label">{e('mock_layers')}</div><div class="layer selected">{ICONS['text']}{e('mock_layer_text')}</div><div class="layer">{ICONS['layers']}{e('mock_layer_page')}</div><div class="line-break"></div><div class="panel-label">{e('mock_properties')}</div><div class="field-name">{e('mock_font')}</div><div class="field">Inter <em>⌄</em></div><div class="field-name">{e('mock_size')}</div><div class="field">14 pt <em>⌄</em></div></div></div></div><div class="preview-note">{e('mock_caption')}</div></div></section></div></div>
<div class="fact-bar"><div class="wrap"><span><i>01</i>{e('hero_fact1')}</span><span><i>02</i>{e('hero_fact2')}</span><span><i>03</i>{e('hero_fact3')}</span></div></div>
<main class="wrap" id="downloads"><div class="heading"><div><span class="section-kicker">EKO PDF / 01</span><h2>{e('downloads_heading')}</h2></div><p>{e('downloads_sub')}</p></div><div class="rows">{card_html}</div><p class="more">{e('mac_help')} <a href="{RELEASE_PAGE}">{e('all_files')}</a></p>
<section class="install-guide" id="installation"><div class="guide-heading"><div><span class="section-kicker">EKO PDF / 02</span><h2>{e('guide_heading')}</h2></div><p>{e('guide_sub')}</p></div>
<div class="guide-grid"><article class="guide-card"><div class="guide-card-head"><div class="guide-icon apple">{ICONS['apple']}</div><div><span class="guide-platform">macOS</span><h3>{e('mac_install')}</h3></div></div><ol class="guide-steps"><li><span>01</span>{e('mac_step1')}</li><li><span>02</span>{e('mac_step2')}</li></ol><p class="guide-note">{e('mac_note')}</p><div class="store-callout"><a class="mac-link" href="#downloads">{ICONS['apple']} {e('mac_button')} <span aria-hidden="true">↗</span></a><small>{e('mac_status')}</small></div></article>
<article class="guide-card"><div class="guide-card-head"><div class="guide-icon windows">{ICONS['windows']}</div><div><span class="guide-platform">WINDOWS 10 / 11</span><h3>{e('windows_install')}</h3></div></div><ol class="guide-steps"><li><span>01</span>{e('win_step1')}</li><li><span>02</span>{e('win_step2')}</li></ol><p class="guide-note">{e('win_note')}</p><div class="store-callout"><a href="https://apps.microsoft.com/detail/9MWDWSTMK5H1" rel="noopener" target="_blank">{ICONS['windows']} {e('store_button')} <span aria-hidden="true">↗</span></a><small>{e('store_status')}</small></div></article>
<article class="guide-card linux-card"><div class="guide-card-head"><div class="guide-icon linux"><img src="assets/linux.svg" width="22" height="22" alt=""></div><div><span class="guide-platform">LINUX / X64</span><h3>{e('linux_install')}</h3></div></div><div class="linux-options"><div><h4>{e('linux_deb')}</h4><p>{e('linux_deb_versions')}</p></div><div><h4>{e('linux_appimage')}</h4><p>{e('linux_appimage_versions')}</p></div></div><p class="guide-note">{e('linux_test')} <a href="https://ubuntu.com/download/desktop" rel="noopener" target="_blank">Ubuntu</a> · <a href="https://www.debian.org/releases/" rel="noopener" target="_blank">Debian</a> · <a href="https://www.linuxmint.com/download_all.php" rel="noopener" target="_blank">Mint</a> · <a href="https://system76.com/pop" rel="noopener" target="_blank">Pop!_OS</a></p></article></div></section></main>
<footer><div class="wrap footer-line"><span>© EKO PDF · {e('footer')}</span><span><a href="{e('guide_file')}">{e('guide')}</a>{notes_footer} · <a href="https://github.com/ekremhuseyinhancer/Eko-Pdf">{e('source')}</a> · <a href="{RELEASE_PAGE}">{e('releases')}</a> · <a href="privacy.html">{e('privacy')}</a></span></div></footer></body></html>
'''


for code, copy in COPY.items():
    (DOCS / copy["file"]).write_text(render(code, copy), encoding="utf-8")
