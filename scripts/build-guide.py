#!/usr/bin/env python3
"""Build the public EKO PDF user guide in the site's three languages."""

from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs"

GUIDES = {
    "tr": {
        "file": "kullanim.html", "site": "index.html", "nav": "Kullanım kılavuzu", "notes": "Yama notları",
        "eyebrow": "EKO PDF / KULLANIM KILAVUZU", "title": "PDF düzenlemeye başla.",
        "intro": "PDF açmaktan düzenlenmiş dosyayı kaydetmeye kadar bütün temel işlemler. Bu kılavuz v0.1.3 önizleme sürümündeki gerçek arayüzü anlatır.",
        "download": "Uygulamayı indir", "contents": "Bu sayfada", "top": "Başa dön",
        "steps": ["PDF dosyanı aç", "Sayfayı düzenle", "Yeni PDF olarak kaydet"],
        "sections": [
            ("baslangic", "01 / Başlangıç", "PDF açma ve arayüz",
             "<p>Uygulamayı açıp üstteki <b>Aç</b> veya boş ekrandaki <b>PDF Aç</b> düğmesine bas. Dosya seçicisinden bir <code>.pdf</code> seç. Sağ panelin altındaki <b>PDF dosyası seç</b> de aynı işi yapar.</p>"
             "<p>Solda sayfalar, ortada PDF, sağda <b>Özellikler</b>, <b>Katmanlar</b> ve <b>Dosyalar</b> bulunur. Üstteki veya sayfanın üzerindeki oklarla sayfalar arasında geçiş yap. Araç çubuğundaki +/− ile görünümü %50–200 arasında yakınlaştır. Yakınlaştırma kaydedilen sayfanın boyutunu değiştirmez.</p>"),
            ("metin", "02 / Metin", "Mevcut yazıyı değiştir",
             "<ol><li>Üst araç çubuğundan <b>Metni düzenle</b> seç.</li><li>PDF üzerindeki değiştirmek istediğin yazıya tıkla.</li><li>Sağdaki <b>Özellikler → Yeni metin</b> kutusuna yeni yazıyı gir.</li><li>Önizlemeyi kontrol edip <b>Kaydet ve Görüntüle</b> ile yeni PDF oluştur.</li></ol>"
             "<p>Mevcut yazı değiştirilirken orijinal PDF yazı tipi ve boyutu korunmaya çalışılır. Bu sürüm PDF içerik akışında tek parça, basit ASCII metinlerini destekler. Taranmış görüntüdeki yazı veya özel kodlamalı/gömülü fontlu metin değiştirilemeyebilir; kayıt sırasında hata görürsen <b>Metin</b> ile üzerine yeni katman ekleyebilirsin. Yazıya tıklayıp değişiklikten vazgeçersen sağ panelden <b>Değişikliği geri al</b> seç.</p>"),
            ("yeni-metin", "03 / Yeni metin", "Yazı ve bağlantı ekle",
             "<ol><li><b>Metin</b> aracını seç ve sayfada yerleştirmek istediğin noktaya tıkla.</li><li>Sağdaki <b>Yeni metin</b> alanına yazını gir.</li><li>Kalın, italik, altı çizili, punto ve renk seçeneklerini ayarla. İstersen <b>Bağlantı adresi</b> alanına <code>https://</code> ile başlayan bir adres yaz.</li><li>Öğeyi sürükleyerek taşı; sağ alt köşesinden alanını büyüt veya küçült.</li></ol>"
             "<p>Yakındaki PDF yazısının boyutu ve mümkünse yazı tipi otomatik örneklenir. Gerekirse sağ panelden boyutu değiştir. Biçimlendirme seçili sözcüğe değil tüm yeni metin katmanına uygulanır. Bağlantı kaydedilen PDF'de tıklanabilir olur. Ekleme sırasında boş alana tıkla; mevcut yazının tam üzerine tıklarsan metin düzenleme seçilebilir.</p>"),
            ("gorsel", "04 / Görsel", "Görsel, imza ve kaşe",
             "<p>Üstte <b>Görsel</b>, <b>İmza</b> veya <b>Kaşe</b> aracını seç. PNG, JPEG ya da WebP dosyanı seçtikten sonra yerleştirmek için PDF sayfasına tıkla. Öğeyi sürükleyip konumlandır; sağ alt tutamacıyla boyutlandır. Dosya başına görsel sınırı 20 MB'dır.</p>"
             "<p>İmza ve kaşe bu sürümde görsel katmandır; sertifikalı/dijital PDF imzası değildir. Şeffaf arka plan istiyorsan şeffaf PNG veya WebP kullan. Bir öğeyi seçip sağ tıkla ve <b>Katmanı sil</b> ile kaldır.</p>"),
            ("duzenleme", "05 / Yerleşim", "Hizalama, katman ve sayfalar",
             "<p>Yeni bir öğeyi sürüklerken mevcut metnin veya diğer katmanların kenar/orta noktalarına yaklaşınca hizalama çizgileri görünür. Sağdaki <b>Katmanlar</b> alanından bu oturumda eklediğin öğeyi seçebilir ve çöp kutusu simgesiyle silebilirsin. Araç çubuğundaki <b>Katmanlar</b> düğmesi paneli açıp kapatır.</p>"
             "<p><b>Beyaz alan</b> aracıyla sayfaya beyaz kaplama ekleyip taşıyabilir ve boyutlandırabilirsin. Bu bir güvenli karartma değildir: alttaki orijinal içerik PDF'den silinmez. Soldaki sayfa listesinden sayfa seç; <b>Sayfayı sil</b> ile seçili sayfayı çıkar. Son kalan sayfa silinemez. Bu sürüm sayfa ekleme ve yeniden sıralama sunmaz.</p>"
             "<p>Üstteki geri/ileri okları veya klavye kısayollarını kullan. Kaydedip yeniden açtığında eklenmiş öğeler PDF'nin içine işlenir; ayrı düzenlenebilir katmanlar olarak geri gelmez.</p>"),
            ("kaydetme", "06 / Kaydetme", "PDF'yi nereye kaydederim?",
             "<ol><li>Sağdaki <b>Dosyalar → Klasör seç</b> ile hedef klasörü belirle. Seçmezsen varsayılan konuma (Docker'da Mac Masaüstü) kaydedilir.</li><li>Üstteki mavi <b>Kaydet ve Görüntüle</b> düğmesine bas.</li><li>Açılan pencerede dosya adını ve hedef yolu kontrol et. Gerekirse <b>Klasör değiştir</b> kullan.</li><li><b>Bu isimle kaydet</b> düğmesine bas. Yeni PDF kaydedilip uygulamada açılır.</li></ol>"
             "<p>Normal kayıtta önerilen ad <code>belge-duzenlenmis.pdf</code> biçimindedir ve sıkıştırma yapılmaz. Aynı isimde PDF varsa üzerine yazılmaz; uyarıdan <b>Önerilen adı kullan</b> seç veya başka ad gir. Kayıttan sonra üst bildirimde tam yol görünür; <b>Kaydedilen PDF'yi aç</b> son dosyayı yeniden gösterir.</p>"),
            ("kucultme", "07 / PDF küçültme", "İsteğe bağlı sıkıştırma",
             "<ol><li>PDF'yi aç; istersen önce düzenle.</li><li>Sağ panelin en altındaki <b>Dosyalar → PDF Küçült ve Kaydet</b> düğmesine bas. Düğme görünmüyorsa sağ paneli aşağı kaydır.</li><li>Dosya adını ve kayıt klasörünü kontrol et. Önerilen ad <code>belge-kucultulmus.pdf</code> olur.</li><li><b>Bu isimle kaydet</b> düğmesine bas. Uygulama yeni PDF'yi açar ve üstte önceki → sonraki boyutu gösterir.</li></ol>"
             "<p>Küçültme kullanılmayan nesneleri temizleyip uygun akışları/görselleri optimize eder; büyük görselleri yeniden kodlayabilir. Görsel kalitesi değişebilir. Değişiklik yapmadığın bir PDF'de küçültme sonuç vermezse kaynak boyutu korunur; yeni öğeler eklediğinde çıktı daha büyük olabilir. Üstteki boyut karşılaştırmasını kontrol et. Sıkıştırma istemiyorsan yalnızca <b>Kaydet ve Görüntüle</b> kullan. İşlem, kaynak PDF'nin üzerine yazmaz.</p>"),
            ("docker", "08 / Docker", "noVNC'de dosyalar nerede?",
             "<p>Docker geliştirme ortamında <a href=" + '"http://localhost:6080/vnc.html"' + ">localhost:6080/vnc.html</a> Linux masaüstündeki gerçek Tauri uygulamasını gösterir. Dosya seçicisindeki yollar Mac klasörlerine eşlenir:</p>"
             "<div class='path-list'><div><code>/host-desktop</code><span>Mac Masaüstü · varsayılan kayıt yeri</span></div><div><code>/host-documents</code><span>Mac Belgeler</span></div><div><code>/host-downloads</code><span>Mac İndirilenler</span></div><div><code>/app</code><span>Mac'teki EKO PDF proje klasörü</span></div></div>"
             "<p>Dosya seçicisinde sol taraftan <b>Other Locations / Diğer Konumlar</b> veya <b>Computer / Bilgisayar</b> üzerinden <code>/host-desktop</code> yoluna gidebilirsin. Docker kurulumundaki bu yollar, indirilebilir Mac/Windows/Linux sürümlerindeki normal dosya seçicisine uygulanmaz. noVNC bir PDF yükleme sitesi değildir.</p>"),
            ("kisayollar", "09 / Kısayollar", "Hızlı çalışma",
             "<div class='shortcut-list'><div><kbd>Cmd/Ctrl + Z</kbd><span>Geri al</span></div><div><kbd>Cmd/Ctrl + Shift + Z</kbd><span>İleri al</span></div><div><kbd>Cmd/Ctrl + Y</kbd><span>İleri al</span></div><div><kbd>Delete / Backspace</kbd><span>Seçili katmanı sil</span></div><div><kbd>PageUp / PageDown</kbd><span>Önceki / sonraki sayfa</span></div><div><kbd>Alt + ← / →</kbd><span>Önceki / sonraki sayfa</span></div></div>"
             "<p>Metin kutusuna yazarken düzenleyici kendi yazma kısayollarını kullanır. Sayfa geçişi ve katman silme kısayolları için önce metin alanından çık.</p>"),
            ("sorunlar", "10 / Yardım", "Sık karşılaşılan durumlar",
             "<div class='faq'><h3>Kaydettiğim dosyayı bulamıyorum.</h3><p>Üst bildirimdeki tam yola bak. Docker'da <code>/host-desktop</code> Mac Masaüstü'dür; sağdaki <b>Klasör seç</b> ile hedefi değiştirebilirsin. Kaydetme sonrası PDF aynı pencerede açılır.</p>"
             "<h3>Kaydet düğmesi neden pasif?</h3><p>Aynı isimde dosya varsa <b>Önerilen adı kullan</b> seç. Geçersiz ad, bulunmayan/yazılamayan klasör veya süren dosya adı kontrolü de kaydı engeller; penceredeki mesajı incele.</p>"
             "<h3>PDF'deki yazıya tıklayamıyorum.</h3><p>Belge taranmış görüntü olabilir veya yazı PDF içinde özel kodlanmış olabilir. <b>Metni düzenle</b> aracını seçip tekrar dene. Bu sürüm OCR yapmaz; gerekirse yeni metin katmanı ekle.</p>"
             "<h3>Yazıyı gizlemek istiyorum.</h3><p><b>Beyaz alan</b> yalnızca görsel olarak örter. Gizli bilgileri güvenli biçimde temizlemek için kullanma.</p></div>"),
        ],
    },
    "en": {
        "file": "guide.html", "site": "en.html", "nav": "User guide",
        "eyebrow": "EKO PDF / USER GUIDE", "title": "Start editing PDFs.",
        "intro": "From opening a document to saving the finished PDF. This guide describes the actual interface in the v0.1.3 preview.",
        "download": "Download EKO PDF", "contents": "On this page", "top": "Back to top",
        "steps": ["Open a PDF", "Edit the page", "Save a new PDF"],
        "sections": [
            ("start", "01 / Getting started", "Open a PDF and find your way around",
             "<p>Click <b>Aç</b> in the top bar or <b>PDF Aç</b> on the empty screen, then choose a <code>.pdf</code> file. <b>PDF dosyası seç</b> at the bottom of the right panel opens the same file picker. The desktop app currently uses Turkish control labels.</p><p>Pages are on the left, the document is in the middle, and <b>Özellikler</b> (properties), <b>Katmanlar</b> (layers), and <b>Dosyalar</b> (files) are on the right. Use the page arrows above the document or in the top bar. The zoom buttons change the view from 50% to 200%, without changing the saved page size.</p>"),
            ("existing-text", "02 / Existing text", "Replace text already in the PDF",
             "<ol><li>Choose <b>Metni düzenle</b> (edit text) in the toolbar.</li><li>Click the text on the PDF page.</li><li>Enter replacement text in <b>Özellikler → Yeni metin</b> on the right.</li><li>Review the preview and click <b>Kaydet ve Görüntüle</b> to create a new PDF.</li></ol><p>The app tries to preserve the original PDF font and size when replacing existing text. This preview supports simple, single-piece ASCII text in PDF content streams. Scans and custom-encoded or embedded fonts may fail at save time. You can add a new text layer instead. To cancel a selected replacement, click <b>Değişikliği geri al</b> in the properties panel.</p>"),
            ("new-text", "03 / New text", "Add text and links",
             "<ol><li>Choose <b>Metin</b>, then click a blank area on the page.</li><li>Enter text in the right-hand <b>Yeni metin</b> field.</li><li>Adjust bold, italic, underline, point size and color. Optionally enter an <code>https://</code> URL under <b>Bağlantı adresi</b>.</li><li>Drag the item to move it; use its lower-right handle to resize its area.</li></ol><p>Nearby PDF text supplies the initial size and, where possible, font. Formatting applies to the whole new text layer, not individual words. The URL becomes clickable in the saved PDF.</p>"),
            ("images", "04 / Images", "Add an image, signature or stamp",
             "<p>Choose <b>Görsel</b> (image), <b>İmza</b> (signature), or <b>Kaşe</b> (stamp). Pick a PNG, JPEG or WebP file, then click the PDF page to place it. Drag to move and use the lower-right handle to resize. Image files are limited to 20 MB each.</p><p>Signatures and stamps are visual image layers, not cryptographic PDF signatures. Use a transparent PNG or WebP for a transparent background. Right-click a selected item and choose <b>Katmanı sil</b> to remove it.</p>"),
            ("layout", "05 / Layout", "Guides, layers and pages",
             "<p>Alignment guides appear while dragging a new item near text or other layers. Select or delete session edits in the <b>Katmanlar</b> list; the toolbar button toggles the panel.</p><p><b>Beyaz alan</b> adds a movable, resizable white cover. It does not remove underlying content and is unsafe for redaction. Select pages on the left and click <b>Sayfayı sil</b> to remove a page; the last page cannot be removed. Page insertion and reordering are not available yet.</p><p>Use Undo/Redo in the toolbar or the keyboard. Saving embeds new items in the PDF; they do not return as separate editable layers when you reopen it.</p>"),
            ("save", "06 / Save", "Choose where your PDF goes",
             "<ol><li>Choose a destination with <b>Dosyalar → Klasör seç</b> on the right. Without a choice, the default directory is used (the Mac Desktop in Docker).</li><li>Click the blue <b>Kaydet ve Görüntüle</b> button at the top.</li><li>Check the filename and full destination path in the dialog. Use <b>Klasör değiştir</b> if needed.</li><li>Click <b>Bu isimle kaydet</b>. The new PDF opens in the app.</li></ol><p>Normal save proposes <code>document-duzenlenmis.pdf</code> and does not compress. If the name exists, the app will not overwrite it: use <b>Önerilen adı kullan</b> or enter another name. The notification shows the saved path, and <b>Kaydedilen PDF'yi aç</b> reloads the last saved file.</p>"),
            ("compress", "07 / Compression", "Reduce PDF size when you want to",
             "<ol><li>Open a PDF and make any edits.</li><li>Scroll to the bottom of the right-hand <b>Dosyalar</b> panel and click <b>PDF Küçült ve Kaydet</b>.</li><li>Check the destination and suggested <code>document-kucultulmus.pdf</code> name.</li><li>Click <b>Bu isimle kaydet</b>. The new PDF opens and the notification shows before → after size.</li></ol><p>Compression removes unused objects and optimizes eligible streams and images; large images may be recompressed and image quality may change. If no edits were made and optimization cannot reduce size, the original bytes are retained. A PDF with new items may still grow; check the reported sizes. For no compression, use only <b>Kaydet ve Görüntüle</b>. The source PDF is not overwritten.</p>"),
            ("docker", "08 / Docker", "Find your files in noVNC",
             "<p>The Docker development setup displays the actual Tauri desktop app at <a href='http://localhost:6080/vnc.html'>localhost:6080/vnc.html</a>. Its Linux file picker maps to these Mac folders:</p><div class='path-list'><div><code>/host-desktop</code><span>Mac Desktop · default save location</span></div><div><code>/host-documents</code><span>Mac Documents</span></div><div><code>/host-downloads</code><span>Mac Downloads</span></div><div><code>/app</code><span>EKO PDF project directory on the Mac</span></div></div><p>Use Other Locations / Computer in the picker to reach <code>/host-desktop</code>. These paths apply to Docker, not to installed Mac/Windows/Linux packages. noVNC does not upload PDFs to a website.</p>"),
            ("shortcuts", "09 / Shortcuts", "Work faster",
             "<div class='shortcut-list'><div><kbd>Cmd/Ctrl + Z</kbd><span>Undo</span></div><div><kbd>Cmd/Ctrl + Shift + Z</kbd><span>Redo</span></div><div><kbd>Cmd/Ctrl + Y</kbd><span>Redo</span></div><div><kbd>Delete / Backspace</kbd><span>Delete selected layer</span></div><div><kbd>PageUp / PageDown</kbd><span>Previous / next page</span></div><div><kbd>Alt + ← / →</kbd><span>Previous / next page</span></div></div><p>Leave a text field before using page navigation or layer deletion shortcuts.</p>"),
            ("help", "10 / Help", "Common questions",
             "<div class='faq'><h3>Where is my saved file?</h3><p>Check the full path in the notification. In Docker, <code>/host-desktop</code> is the Mac Desktop. The saved PDF opens automatically.</p><h3>Why is Save disabled?</h3><p>If a file already uses that name, choose <b>Önerilen adı kullan</b>. Check the dialog for invalid names, unwritable directories or an unfinished name check.</p><h3>Why can't I click text?</h3><p>Scanned pages are images and some PDFs use custom text encoding. Choose <b>Metni düzenle</b> and try again. This release has no OCR; you can add new text.</p><h3>Can I redact private information?</h3><p>No. <b>Beyaz alan</b> only covers content visually and does not securely remove it.</p></div>"),
        ],
    },
    "es": {
        "file": "guia.html", "site": "es.html", "nav": "Guía de uso",
        "eyebrow": "EKO PDF / GUÍA DE USO", "title": "Empieza a editar PDF.",
        "intro": "Desde abrir un documento hasta guardar el PDF terminado. Esta guía describe la interfaz real de la versión preliminar v0.1.3.",
        "download": "Descargar EKO PDF", "contents": "En esta página", "top": "Volver arriba",
        "steps": ["Abre un PDF", "Edita la página", "Guarda un PDF nuevo"],
        "sections": [
            ("inicio", "01 / Primeros pasos", "Abre un PDF y conoce la interfaz",
             "<p>Pulsa <b>Aç</b> en la barra superior o <b>PDF Aç</b> en la pantalla inicial y elige un archivo <code>.pdf</code>. <b>PDF dosyası seç</b>, al final del panel derecho, abre el mismo selector. Los controles de la aplicación de escritorio están en turco por ahora.</p><p>Las páginas están a la izquierda, el documento en el centro y <b>Özellikler</b> (propiedades), <b>Katmanlar</b> (capas) y <b>Dosyalar</b> (archivos) a la derecha. Usa las flechas de página arriba del documento o en la barra superior. El zoom cambia la vista del 50 % al 200 % sin alterar el tamaño guardado.</p>"),
            ("texto-original", "02 / Texto existente", "Cambia el texto del PDF",
             "<ol><li>Elige <b>Metni düzenle</b> (editar texto) en la barra.</li><li>Haz clic en el texto de la página.</li><li>Escribe el reemplazo en <b>Özellikler → Yeni metin</b>, a la derecha.</li><li>Revisa el resultado y pulsa <b>Kaydet ve Görüntüle</b> para crear un PDF nuevo.</li></ol><p>Se intenta conservar la fuente y el tamaño originales. Esta versión admite texto ASCII sencillo en una sola pieza dentro del PDF. Las páginas escaneadas y las fuentes con codificación especial o incrustadas pueden fallar al guardar. Como alternativa, añade una nueva capa de texto. Para cancelar el cambio seleccionado, pulsa <b>Değişikliği geri al</b>.</p>"),
            ("texto-nuevo", "03 / Texto nuevo", "Añade texto y enlaces",
             "<ol><li>Elige <b>Metin</b> y haz clic en un lugar vacío de la página.</li><li>Escribe en el campo derecho <b>Yeni metin</b>.</li><li>Ajusta negrita, cursiva, subrayado, tamaño y color. Si quieres, añade una URL <code>https://</code> en <b>Bağlantı adresi</b>.</li><li>Arrastra el elemento para moverlo; cambia el tamaño del área desde su esquina inferior derecha.</li></ol><p>Se toma el tamaño y, si es posible, la fuente del texto cercano. El formato afecta a toda la capa, no a palabras individuales. El enlace se puede pulsar en el PDF guardado.</p>"),
            ("imagenes", "04 / Imágenes", "Añade imagen, firma o sello",
             "<p>Elige <b>Görsel</b> (imagen), <b>İmza</b> (firma) o <b>Kaşe</b> (sello). Selecciona un PNG, JPEG o WebP y haz clic en la página para colocarlo. Arrástralo o usa el control inferior derecho para cambiar su tamaño. Límite: 20 MB por imagen.</p><p>Las firmas y sellos son capas visuales, no firmas digitales certificadas. Usa PNG o WebP transparente para conservar la transparencia. Para eliminar un elemento, haz clic derecho y elige <b>Katmanı sil</b>.</p>"),
            ("diseno", "05 / Diseño", "Guías, capas y páginas",
             "<p>Al arrastrar elementos cerca del texto o de otras capas aparecen guías de alineación. Selecciona o elimina los elementos de esta sesión en <b>Katmanlar</b>; el botón superior muestra u oculta el panel.</p><p><b>Beyaz alan</b> añade un rectángulo blanco movible y redimensionable. No elimina el contenido original y no sirve para censura segura. Elige una página a la izquierda y pulsa <b>Sayfayı sil</b> para quitarla; no se puede quitar la última. Aún no se pueden insertar ni reordenar páginas.</p><p>Usa Deshacer/Rehacer o el teclado. Al guardar, los elementos se integran en el PDF y no vuelven como capas editables independientes.</p>"),
            ("guardar", "06 / Guardar", "Elige dónde guardar el PDF",
             "<ol><li>Selecciona la carpeta en <b>Dosyalar → Klasör seç</b>. Sin elegir otra, se usa la predeterminada (Escritorio del Mac en Docker).</li><li>Pulsa <b>Kaydet ve Görüntüle</b> arriba.</li><li>Revisa el nombre y la ruta completa. Usa <b>Klasör değiştir</b> si es necesario.</li><li>Pulsa <b>Bu isimle kaydet</b>. El nuevo PDF se abrirá en la aplicación.</li></ol><p>El guardado normal propone <code>documento-duzenlenmis.pdf</code> y no comprime. Si existe otro archivo con el mismo nombre, no lo sobrescribe: pulsa <b>Önerilen adı kullan</b> o escribe otro. La notificación muestra la ruta y <b>Kaydedilen PDF'yi aç</b> vuelve a abrir el último archivo guardado.</p>"),
            ("comprimir", "07 / Compresión", "Reduce el tamaño cuando quieras",
             "<ol><li>Abre un PDF y realiza los cambios que quieras.</li><li>Baja hasta el final del panel derecho <b>Dosyalar</b> y pulsa <b>PDF Küçült ve Kaydet</b>.</li><li>Comprueba la carpeta y el nombre sugerido <code>documento-kucultulmus.pdf</code>.</li><li>Pulsa <b>Bu isimle kaydet</b>. Se abre el nuevo PDF y aparece el tamaño anterior → posterior.</li></ol><p>La compresión elimina objetos sin uso y optimiza flujos e imágenes compatibles; puede alterar la calidad de imágenes grandes. Si no hay cambios y la optimización no reduce el tamaño, se conservan los bytes originales. Un PDF con elementos nuevos todavía puede crecer: comprueba la comparación. Para guardar sin comprimir, usa <b>Kaydet ve Görüntüle</b>. No se sobrescribe el PDF de origen.</p>"),
            ("docker", "08 / Docker", "Encuentra archivos en noVNC",
             "<p>El entorno de desarrollo Docker muestra la aplicación Tauri real en <a href='http://localhost:6080/vnc.html'>localhost:6080/vnc.html</a>. El selector de Linux corresponde a estas carpetas del Mac:</p><div class='path-list'><div><code>/host-desktop</code><span>Escritorio del Mac · guardado predeterminado</span></div><div><code>/host-documents</code><span>Documentos del Mac</span></div><div><code>/host-downloads</code><span>Descargas del Mac</span></div><div><code>/app</code><span>Carpeta del proyecto EKO PDF en el Mac</span></div></div><p>En el selector, ve a Other Locations / Computer para acceder a <code>/host-desktop</code>. Estas rutas solo corresponden a Docker, no a los instaladores para Mac/Windows/Linux. noVNC no sube archivos PDF a un sitio web.</p>"),
            ("atajos", "09 / Atajos", "Trabaja más rápido",
             "<div class='shortcut-list'><div><kbd>Cmd/Ctrl + Z</kbd><span>Deshacer</span></div><div><kbd>Cmd/Ctrl + Shift + Z</kbd><span>Rehacer</span></div><div><kbd>Cmd/Ctrl + Y</kbd><span>Rehacer</span></div><div><kbd>Delete / Backspace</kbd><span>Eliminar capa seleccionada</span></div><div><kbd>PageUp / PageDown</kbd><span>Página anterior / siguiente</span></div><div><kbd>Alt + ← / →</kbd><span>Página anterior / siguiente</span></div></div><p>Sal del campo de texto antes de usar atajos de páginas o eliminación de capas.</p>"),
            ("ayuda", "10 / Ayuda", "Preguntas frecuentes",
             "<div class='faq'><h3>¿Dónde está el archivo guardado?</h3><p>Consulta la ruta completa de la notificación. En Docker, <code>/host-desktop</code> es el Escritorio del Mac. El PDF guardado se abre automáticamente.</p><h3>¿Por qué está desactivado Guardar?</h3><p>Si ya existe ese nombre, pulsa <b>Önerilen adı kullan</b>. Revisa nombres inválidos, carpetas sin permiso y la comprobación de nombre en el cuadro de diálogo.</p><h3>¿Por qué no puedo seleccionar texto?</h3><p>Un escaneo es una imagen y algunos PDF tienen codificación especial. Selecciona <b>Metni düzenle</b> y prueba de nuevo. No hay OCR en esta versión; puedes añadir texto nuevo.</p><h3>¿Puedo ocultar datos privados?</h3><p>No. <b>Beyaz alan</b> solo tapa visualmente y no elimina la información de forma segura.</p></div>"),
        ],
    },
}


def render(lang: str, data: dict) -> str:
    # The release notes page (yama-notlari.html) is Turkish only.
    notes_nav = f'<a href="yama-notlari.html">{escape(data["notes"])}</a>' if "notes" in data else ""
    languages = "".join(
        f'<a href="{guide["file"]}" hreflang="{code}"' + (' aria-current="page"' if code == lang else "") + f'>{code.upper()}</a>'
        for code, guide in GUIDES.items()
    )
    toc = "".join(f'<a href="#{escape(section_id)}"><span>{index:02}</span>{escape(title)}</a>' for index, (section_id, _, title, _) in enumerate(data["sections"], 1))
    sections = "".join(
        f'<section class="doc-section" id="{escape(section_id)}"><div class="doc-section-label">{escape(label)}</div><h2>{escape(title)}</h2><div class="doc-prose">{body}</div></section>'
        for section_id, label, title, body in data["sections"]
    )
    steps = "".join(f'<span><i>{index:02}</i>{escape(step)}</span>' for index, step in enumerate(data["steps"], 1))
    return f'''<!doctype html>
<html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#f5f2eb"><meta name="description" content="{escape(data['intro'])}"><title>{escape(data['nav'])} · EKO PDF</title><link rel="icon" href="assets/icon.png" type="image/png"><link rel="stylesheet" href="assets/site.css"><link rel="stylesheet" href="assets/guide.css?v=2"><link rel="canonical" href="https://ekremhuseyinhancer.github.io/Eko-Pdf/{escape(data['file'])}">
{''.join(f'<link rel="alternate" hreflang="{code}" href="https://ekremhuseyinhancer.github.io/Eko-Pdf/{guide["file"]}">' for code, guide in GUIDES.items())}</head>
<body id="top"><div class="doc-top"><div class="wrap"><header><a class="brand" href="{escape(data['site'])}"><img src="assets/icon.png" alt="">EKO PDF</a><div class="header-right"><nav aria-label="Navigation"><a href="{escape(data['site'])}">{escape(data['download'])}</a><a href="{escape(data['file'])}" aria-current="page">{escape(data['nav'])}</a>{notes_nav}</nav><div class="language" aria-label="Language">{languages}</div></div></header><div class="doc-hero"><p class="doc-kicker">{escape(data['eyebrow'])}</p><h1>{escape(data['title'])}</h1><p>{escape(data['intro'])}</p><div class="doc-flow">{steps}</div></div></div></div>
<div class="wrap doc-layout"><aside class="doc-sidebar"><div class="doc-sidebar-title">{escape(data['contents'])}</div>{toc}<a class="doc-sidebar-download" href="{escape(data['site'])}#downloads">{escape(data['download'])} ↗</a></aside><main class="doc-content">{sections}<a class="doc-back" href="#top">↑ {escape(data['top'])}</a></main></div>
<footer><div class="wrap footer-line"><span>© EKO PDF</span><span><a href="{escape(data['site'])}">{escape(data['download'])}</a> · <a href="https://github.com/ekremhuseyinhancer/Eko-Pdf">GitHub</a></span></div></footer></body></html>'''


if __name__ == "__main__":
    for code, guide in GUIDES.items():
        (OUT / guide["file"]).write_text(render(code, guide), encoding="utf-8")
