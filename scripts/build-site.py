#!/usr/bin/env python3
"""Generate the three static GitHub Pages download pages from shared copy."""
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
RELEASE = "https://github.com/ekremhuseyinhancer/Eko-Pdf/releases/download/v0.1.2/"
RELEASE_PAGE = "https://github.com/ekremhuseyinhancer/Eko-Pdf/releases/tag/v0.1.2"

COPY = {
    "tr": {
        "file": "index.html", "title": "EKO PDF — Masaüstü PDF düzenleyici", "meta": "Mac, Windows ve Linux için EKO PDF masaüstü PDF düzenleyicisini indirin.",
        "download": "İndir", "install": "Kurulum", "guide": "Kullanım kılavuzu", "guide_file": "kullanim.html", "eyebrow": "Masaüstü PDF düzenleyici", "headline": "PDF’ni aç.", "headline2": "Düzenle. Kaydet.",
        "intro": "Metni düzenle, görsel ve imza ekle, sayfaları yönet. Dosyanı doğrudan bilgisayarına PDF olarak kaydet.", "cta": "Cihazına uygun sürümü indir", "version": "Ücretsiz · v0.1.2 önizleme · Mac, Windows ve Linux",
        "mock_file": "ornek-belge.pdf", "mock_open": "Aç", "mock_save": "Kaydet", "mock_select": "Seç", "mock_text": "Metin", "mock_image": "Görsel", "mock_sign": "İmza", "mock_pages": "SAYFALAR", "mock_page": "Sayfa 1", "mock_layers": "KATMANLAR", "mock_heading": "Proje özeti", "mock_sub": "Hazırlanma tarihi · 10 Aralık 2026", "mock_selected": "Düzenlenebilir metin alanı", "mock_layer_text": "Metin alanı", "mock_layer_page": "PDF sayfası", "mock_properties": "ÖZELLİKLER", "mock_font": "Yazı tipi", "mock_size": "Boyut", "mock_caption": "EKO PDF arayüzünü temsil eden çizim",
        "downloads_heading": "İndir ve kullanmaya başla.", "downloads_sub": "İşlemcine uygun paketi seç. Dosyalar EKO PDF’nin GitHub sürümünden indirilir.", "apple_silicon": "Mac · Apple Silicon", "apple_sub": "M1, M2, M3, M4 ve yeni modeller", "windows_sub": "Windows 10 ve 11 · 64 bit", "intel": "Mac · Intel", "intel_sub": "Intel işlemcili Mac modelleri", "linux": "Linux · x64", "linux_sub": "Ubuntu, Debian ve diğer dağıtımlar", "msi": "MSI dosyası", "appimage": "AppImage dosyası", "mac_help": "Hangi Mac sürümünü indireceğini bilmiyor musun? Apple menüsü → Bu Mac Hakkında bölümünde “Çip” varsa Apple Silicon, “İşlemci” varsa Intel sürümünü seç.", "all_files": "Tüm dosyalar ve sürüm notları ↗",
        "mac_install": "Mac’te kurulum", "mac_install_copy": "DMG dosyasını açıp EKO PDF simgesini Applications klasörüne sürükle. Bu önizleme sürümü Apple tarafından noterlenmiş değil; ilk açılışta macOS’te izin vermen gerekebilir.",
        "windows_install": "Windows kurulumu", "windows_install_copy": "EXE kurulumunu çalıştır; kurumsal dağıtım için MSI dosyasını kullanabilirsin. GitHub’daki EXE ve MSI henüz imzasız; Smart App Control engelleyebilir. Microsoft Store paketi sertifikasyonda.",
        "linux_install": "Linux uyumluluğu", "linux_install_copy": "DEB hedefleri: Ubuntu 22.04 ve 24.04, Debian 12 ve 13, Linux Mint 21 ve 22, Pop!_OS 22.04. AppImage, WebKitGTK bağımlılıkları olan Fedora, Arch Linux, Manjaro ve openSUSE Tumbleweed gibi glibc tabanlı dağıtımlarda denenebilir. Derleme Ubuntu 22.04 üzerinde doğrulandı; diğerleri henüz test edilmedi. ARM64 ve Alpine paketi yok.",
        "guide_heading": "Kurulum, birkaç adımda.", "guide_sub": "İndirdiğin dosyayı aç ve işletim sistemine uygun adımları izle.", "mac_step1": "DMG dosyasını aç", "mac_step2": "EKO PDF’yi Applications klasörüne sürükle", "mac_note": "Bu önizleme sürümü Apple tarafından noterlenmedi; macOS ilk açılışta izin isteyebilir.",
        "mac_button": "Mac sürümünü seç", "mac_status": "Apple Silicon ve Intel için DMG", "win_step1": "EXE dosyasını çalıştır", "win_step2": "Kurumsal dağıtım için MSI dosyasını kullan", "win_note": "GitHub paketleri imzasızdır; Smart App Control engelleyebilir.", "store_button": "Microsoft Store’da görüntüle", "store_status": "Sertifikasyonda · indirme onaydan sonra açılır", "linux_deb": "DEB paketi", "linux_appimage": "AppImage paketi", "linux_test": "Ubuntu 22.04 üzerinde derleme doğrulandı. Diğer dağıtımlar henüz test edilmedi; WebKitGTK gerekebilir. ARM64 ve Alpine paketi yok.",
        "footer": "Masaüstü PDF düzenleyici", "source": "Kaynak kod", "releases": "Sürüm dosyaları", "privacy": "Gizlilik",
    },
    "en": {
        "file": "en.html", "title": "EKO PDF — Desktop PDF editor", "meta": "Download EKO PDF for Mac, Windows and Linux. Edit PDF files on your desktop.",
        "download": "Download", "install": "Installation", "guide": "User guide", "guide_file": "guide.html", "eyebrow": "Desktop PDF editor", "headline": "Open your PDF.", "headline2": "Edit. Save.",
        "intro": "Edit text, add images and signatures, and manage pages. Save the result as a PDF directly on your computer.", "cta": "Download for your device", "version": "Free · v0.1.2 preview · Mac, Windows and Linux",
        "mock_file": "sample-document.pdf", "mock_open": "Open", "mock_save": "Save", "mock_select": "Select", "mock_text": "Text", "mock_image": "Image", "mock_sign": "Sign", "mock_pages": "PAGES", "mock_page": "Page 1", "mock_layers": "LAYERS", "mock_heading": "Project overview", "mock_sub": "Prepared · December 10, 2026", "mock_selected": "Editable text element", "mock_layer_text": "Text element", "mock_layer_page": "PDF page", "mock_properties": "PROPERTIES", "mock_font": "Typeface", "mock_size": "Size", "mock_caption": "Illustration of the EKO PDF interface",
        "downloads_heading": "Download and get started.", "downloads_sub": "Choose the package for your processor. Downloads come from the EKO PDF GitHub release.", "apple_silicon": "Mac · Apple Silicon", "apple_sub": "M1, M2, M3, M4 and newer models", "windows_sub": "Windows 10 and 11 · 64-bit", "intel": "Mac · Intel", "intel_sub": "Intel-based Mac models", "linux": "Linux · x64", "linux_sub": "Ubuntu, Debian and other distributions", "msi": "MSI installer", "appimage": "AppImage file", "mac_help": "Not sure which Mac version you need? Open Apple menu → About This Mac. Choose Apple Silicon if it lists a Chip, or Intel if it lists a Processor.", "all_files": "All files and release notes ↗",
        "mac_install": "Install on Mac", "mac_install_copy": "Open the DMG and drag EKO PDF into Applications. This preview is not notarized by Apple; macOS may ask you to allow the app on first launch.",
        "windows_install": "Install on Windows", "windows_install_copy": "Run the EXE installer, or use the MSI for managed deployment. The GitHub EXE and MSI are not signed yet and may be blocked by Smart App Control. The Microsoft Store package is in certification.",
        "linux_install": "Linux compatibility", "linux_install_copy": "DEB targets: Ubuntu 22.04 and 24.04, Debian 12 and 13, Linux Mint 21 and 22, and Pop!_OS 22.04. AppImage may work on glibc-based Fedora, Arch Linux, Manjaro, and openSUSE Tumbleweed when WebKitGTK dependencies are installed. The build was verified on Ubuntu 22.04; other systems are not yet tested. No ARM64 or Alpine package.",
        "guide_heading": "Install in a few steps.", "guide_sub": "Open the downloaded file and follow the steps for your system.", "mac_step1": "Open the DMG file", "mac_step2": "Drag EKO PDF into Applications", "mac_note": "This preview is not notarized by Apple; macOS may ask for permission on first launch.",
        "mac_button": "Choose a Mac version", "mac_status": "DMGs for Apple Silicon and Intel", "win_step1": "Run the EXE installer", "win_step2": "Use the MSI for managed deployment", "win_note": "GitHub packages are unsigned and Smart App Control may block them.", "store_button": "View on Microsoft Store", "store_status": "In certification · download opens after approval", "linux_deb": "DEB package", "linux_appimage": "AppImage package", "linux_test": "Build verified on Ubuntu 22.04. Other distributions have not been tested yet and may need WebKitGTK. No ARM64 or Alpine package.",
        "footer": "Desktop PDF editor", "source": "Source code", "releases": "Release files", "privacy": "Privacy",
    },
    "es": {
        "file": "es.html", "title": "EKO PDF — Editor de PDF de escritorio", "meta": "Descarga EKO PDF para Mac, Windows y Linux. Edita archivos PDF en tu ordenador.",
        "download": "Descargar", "install": "Instalación", "guide": "Guía de uso", "guide_file": "guia.html", "eyebrow": "Editor de PDF de escritorio", "headline": "Abre tu PDF.", "headline2": "Edita. Guarda.",
        "intro": "Edita texto, añade imágenes y firmas, y organiza páginas. Guarda el resultado como PDF directamente en tu ordenador.", "cta": "Descargar para tu equipo", "version": "Gratis · versión preliminar 0.1.2 · Mac, Windows y Linux",
        "mock_file": "documento-ejemplo.pdf", "mock_open": "Abrir", "mock_save": "Guardar", "mock_select": "Seleccionar", "mock_text": "Texto", "mock_image": "Imagen", "mock_sign": "Firma", "mock_pages": "PÁGINAS", "mock_page": "Página 1", "mock_layers": "CAPAS", "mock_heading": "Resumen del proyecto", "mock_sub": "Preparado · 10 de diciembre de 2026", "mock_selected": "Elemento de texto editable", "mock_layer_text": "Elemento de texto", "mock_layer_page": "Página PDF", "mock_properties": "PROPIEDADES", "mock_font": "Tipografía", "mock_size": "Tamaño", "mock_caption": "Ilustración de la interfaz de EKO PDF",
        "downloads_heading": "Descarga y empieza a editar.", "downloads_sub": "Elige el paquete para tu procesador. Los archivos se descargan desde GitHub de EKO PDF.", "apple_silicon": "Mac · Apple Silicon", "apple_sub": "M1, M2, M3, M4 y modelos posteriores", "windows_sub": "Windows 10 y 11 · 64 bits", "intel": "Mac · Intel", "intel_sub": "Modelos Mac con procesador Intel", "linux": "Linux · x64", "linux_sub": "Ubuntu, Debian y otras distribuciones", "msi": "Instalador MSI", "appimage": "Archivo AppImage", "mac_help": "¿No sabes qué versión de Mac necesitas? Ve al menú Apple → Acerca de este Mac. Si muestra Chip, elige Apple Silicon; si muestra Procesador, elige Intel.", "all_files": "Todos los archivos y notas de versión ↗",
        "mac_install": "Instalación en Mac", "mac_install_copy": "Abre el DMG y arrastra EKO PDF a Aplicaciones. Esta versión preliminar no está notarizada por Apple; puede que macOS solicite permiso al abrirla por primera vez.",
        "windows_install": "Instalación en Windows", "windows_install_copy": "Ejecuta el instalador EXE o utiliza el MSI para instalaciones administradas. Los archivos EXE y MSI de GitHub aún no están firmados y Smart App Control puede bloquearlos. El paquete de Microsoft Store está en certificación.",
        "linux_install": "Compatibilidad con Linux", "linux_install_copy": "Paquete DEB previsto para Ubuntu 22.04 y 24.04, Debian 12 y 13, Linux Mint 21 y 22, y Pop!_OS 22.04. AppImage puede funcionar en distribuciones basadas en glibc como Fedora, Arch Linux, Manjaro y openSUSE Tumbleweed si están instaladas las dependencias WebKitGTK. La compilación se verificó en Ubuntu 22.04; los demás sistemas aún no se han probado. No hay paquete ARM64 ni Alpine.",
        "guide_heading": "Instala en pocos pasos.", "guide_sub": "Abre el archivo descargado y sigue los pasos para tu sistema.", "mac_step1": "Abre el archivo DMG", "mac_step2": "Arrastra EKO PDF a Aplicaciones", "mac_note": "Esta versión preliminar no está notarizada por Apple; macOS puede pedir permiso al abrirla.",
        "mac_button": "Elegir versión para Mac", "mac_status": "DMG para Apple Silicon e Intel", "win_step1": "Ejecuta el instalador EXE", "win_step2": "Usa el MSI para instalaciones administradas", "win_note": "Los paquetes de GitHub no están firmados y Smart App Control puede bloquearlos.", "store_button": "Ver en Microsoft Store", "store_status": "En certificación · la descarga se activará tras la aprobación", "linux_deb": "Paquete DEB", "linux_appimage": "Paquete AppImage", "linux_test": "Compilación verificada en Ubuntu 22.04. Las demás distribuciones no se han probado y pueden requerir WebKitGTK. Sin paquete ARM64 ni Alpine.",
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
        (t["apple_silicon"], t["apple_sub"], "EKO.PDF_0.1.2_aarch64.dmg", "DMG", "apple", ""),
        ("Windows", t["windows_sub"], "EKO.PDF_0.1.2_x64-setup.exe", "EXE", "windows", f'<a class="secondary" href="{RELEASE}EKO.PDF_0.1.2_x64_en-US.msi">{e("msi")}</a>'),
        (t["intel"], t["intel_sub"], "EKO.PDF_0.1.2_x64.dmg", "DMG", "apple", ""),
        (t["linux"], t["linux_sub"], "EKO.PDF_0.1.2_amd64.deb", "DEB", "linux", f'<a class="secondary" href="{RELEASE}EKO.PDF_0.1.2_amd64.AppImage">{e("appimage")}</a>'),
    ]
    card_html = "".join(
        f'<article class="download-row"><div class="os-icon {"apple" if icon == "apple" else ""}" aria-hidden="true">'
        + (f'<img src="assets/linux.svg" width="25" height="25" alt="">' if icon == "linux" else ICONS[icon])
        + f'</div><div class="os-copy"><h3>{escape(title)}</h3><p>{escape(sub)}</p>{secondary}</div>'
        + f'<a class="get" href="{RELEASE}{file}" aria-label="{escape(title)} {ext}">{ext} {ICONS["download"]}</a></article>'
        for title, sub, file, ext, icon, secondary in cards
    )
    return f'''<!doctype html>
<html lang="{lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#111d32">
<meta name="description" content="{e('meta')}"><title>{e('title')}</title>
<link rel="icon" href="assets/icon.png" type="image/png"><link rel="stylesheet" href="assets/site.css">
<link rel="canonical" href="https://ekremhuseyinhancer.github.io/Eko-Pdf/{'' if lang == 'tr' else t['file']}">
{''.join(f'<link rel="alternate" hreflang="{code}" href="https://ekremhuseyinhancer.github.io/Eko-Pdf/{"" if code == "tr" else COPY[code]["file"]}">' for code in ('tr', 'en', 'es'))}
</head><body>
<div class="top"><div class="wrap"><header><a class="brand" href="#top"><img src="assets/icon.png" alt="">EKO PDF</a><div class="header-right"><nav aria-label="Navigation"><a href="#downloads">{e('download')}</a><a href="#installation">{e('install')}</a><a href="{e('guide_file')}">{e('guide')}</a><a href="https://github.com/ekremhuseyinhancer/Eko-Pdf">GitHub ↗</a></nav><div class="language" aria-label="Language">{language_links}</div></div></header>
<section class="hero" id="top"><div class="hero-copy"><div class="eyebrow">{e('eyebrow')}</div><h1>{e('headline')}<br><em>{e('headline2')}</em></h1><p class="intro">{e('intro')}</p><a class="primary" href="#downloads">{e('cta')} {ICONS['download']}</a><p class="version">{e('version')}</p></div>
<div class="preview" role="img" aria-label="{e('mock_caption')}"><div class="editor"><div class="editor-top"><div class="dots"><i></i><i></i><i></i></div><img src="assets/icon.png" alt=""><strong>EKO PDF</strong><span class="filename">{e('mock_file')}</span><div class="window-actions"><span>{e('mock_open')}</span><span>{e('mock_save')}</span></div></div>
<div class="editor-toolbar"><span class="active">{ICONS['cursor']}{e('mock_select')}</span><span>{ICONS['text']}{e('mock_text')}</span><span>{ICONS['image']}{e('mock_image')}</span><span class="hide-md">{ICONS['pen']}{e('mock_sign')}</span><span class="spacer"></span><span class="hide-sm">↶</span><span class="hide-sm">↷</span></div>
<div class="editor-body"><div class="thumbnails"><div class="panel-label">{e('mock_pages')}</div><div class="thumb"><div class="thumb-paper"><i></i><i></i><i></i><i></i></div><div class="thumb-num">{e('mock_page')}</div></div></div>
<div class="workspace"><div class="page"><h2>{e('mock_heading')}</h2><div class="subtitle">{e('mock_sub')}</div><div class="rule"></div><div class="line"></div><div class="line mid"></div><div class="line short"></div><div class="selection">{e('mock_selected')}<b></b><b></b></div><div class="line light"></div><div class="line light mid"></div></div><div class="guide"></div></div>
<div class="inspector"><div class="panel-label">{e('mock_layers')}</div><div class="layer selected">{ICONS['text']}{e('mock_layer_text')}</div><div class="layer">{ICONS['layers']}{e('mock_layer_page')}</div><div class="line-break"></div><div class="panel-label">{e('mock_properties')}</div><div class="field-name">{e('mock_font')}</div><div class="field">Inter <em>⌄</em></div><div class="field-name">{e('mock_size')}</div><div class="field">14 pt <em>⌄</em></div></div></div></div><div class="preview-note">{e('mock_caption')}</div></div></section></div></div>
<main class="wrap" id="downloads"><div class="heading"><h2>{e('downloads_heading')}</h2><p>{e('downloads_sub')}</p></div><div class="rows">{card_html}</div><p class="more">{e('mac_help')} <a href="{RELEASE_PAGE}">{e('all_files')}</a></p>
<section class="install-guide" id="installation"><div class="guide-heading"><div><span class="section-kicker">EKO PDF / 02</span><h2>{e('guide_heading')}</h2></div><p>{e('guide_sub')}</p></div>
<div class="guide-grid"><article class="guide-card"><div class="guide-card-head"><div class="guide-icon apple">{ICONS['apple']}</div><div><span class="guide-platform">macOS</span><h3>{e('mac_install')}</h3></div></div><ol class="guide-steps"><li><span>01</span>{e('mac_step1')}</li><li><span>02</span>{e('mac_step2')}</li></ol><p class="guide-note">{e('mac_note')}</p><div class="store-callout"><a class="mac-link" href="#downloads">{ICONS['apple']} {e('mac_button')} <span aria-hidden="true">↗</span></a><small>{e('mac_status')}</small></div></article>
<article class="guide-card"><div class="guide-card-head"><div class="guide-icon windows">{ICONS['windows']}</div><div><span class="guide-platform">WINDOWS 10 / 11</span><h3>{e('windows_install')}</h3></div></div><ol class="guide-steps"><li><span>01</span>{e('win_step1')}</li><li><span>02</span>{e('win_step2')}</li></ol><p class="guide-note">{e('win_note')}</p><div class="store-callout"><a href="https://apps.microsoft.com/detail/9MWDWSTMK5H1" rel="noopener" target="_blank">{ICONS['windows']} {e('store_button')} <span aria-hidden="true">↗</span></a><small>{e('store_status')}</small></div></article>
<article class="guide-card linux-card"><div class="guide-card-head"><div class="guide-icon linux"><img src="assets/linux.svg" width="22" height="22" alt=""></div><div><span class="guide-platform">LINUX / X64</span><h3>{e('linux_install')}</h3></div></div><div class="linux-options"><div><h4>{e('linux_deb')}</h4><p>Ubuntu 22.04 / 24.04 · Debian 12 / 13 · Linux Mint 21 / 22 · Pop!_OS 22.04</p></div><div><h4>{e('linux_appimage')}</h4><p>Fedora · Arch Linux · Manjaro · openSUSE Tumbleweed</p></div></div><p class="guide-note">{e('linux_test')}</p></article></div></section></main>
<footer><div class="wrap footer-line"><span>© EKO PDF · {e('footer')}</span><span><a href="{e('guide_file')}">{e('guide')}</a> · <a href="https://github.com/ekremhuseyinhancer/Eko-Pdf">{e('source')}</a> · <a href="{RELEASE_PAGE}">{e('releases')}</a> · <a href="privacy.html">{e('privacy')}</a></span></div></footer></body></html>
'''


for code, copy in COPY.items():
    (DOCS / copy["file"]).write_text(render(code, copy), encoding="utf-8")
