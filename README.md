# EKO PDF

Tauri v2, Rust, Vue 3 ve PDF.js ile yerel PDF düzenleyici. Docker içinde gerçek Linux masaüstü uygulaması Xvfb ve noVNC üzerinden görüntülenir. Ayrıca GitHub Pages üzerinde yalnızca tarayıcıda çalışan bir web editörü vardır; belge veritabanı veya PDF yükleme API'si yoktur.

Kullanıcılar [web editörünü](https://ekremhuseyinhancer.github.io/Eko-Pdf/editor/) kurulum yapmadan açabilir. [Ana sayfa](https://ekremhuseyinhancer.github.io/Eko-Pdf/) masaüstü indirmelerine de yönlendirir. PDF dosyaları tarayıcıda işlenir, sunucuya gönderilmez.

Web editörü PDF.js ile görüntüler, pdf-lib ile yeni PDF indirir: yazı ve PNG/JPEG ekleme, beyaz alan, mevcut yazıya görsel kaplama, katman taşıma, sayfa silme ve geri alma. Tarayıcı indirme klasörünü yönetir; kaydetme farklı adla yeni dosya indirir. PDF akışlarını yeniden paketleme seçeneği dosya boyutunu her zaman azaltmaz ve görselleri yeniden kodlamaz. Mevcut yazının üzerine yapılan kaplama güvenli redaksiyon değildir, eski metin PDF içinde kalır. Düzenlenen katmanlar PDF'ye gömülür, sonradan ayrı katman olarak açılmaz. Masaüstü uygulamanın Rust motoru daha kapsamlı özellikler içerir.

Web sürümünü üretmek için `npm install && npm run build:web` çalıştırın. Statik çıktı `docs/editor/` dizinine yazılır; GitHub Pages `docs/` kökünden yayımlanır.

Adım adım [Türkçe kullanım kılavuzu](https://ekremhuseyinhancer.github.io/Eko-Pdf/kullanim.html) PDF açma, metin/görsel düzenleme, isteğe bağlı küçültme, kayıt klasörü, Docker dosya yolları ve kısayolları anlatır. [English](https://ekremhuseyinhancer.github.io/Eko-Pdf/guide.html) ve [Español](https://ekremhuseyinhancer.github.io/Eko-Pdf/guia.html) sürümleri de vardır. Site sayfalarını `python3 scripts/build-site.py` ve `python3 scripts/build-guide.py` ile yeniden üretin.

## Çalıştırma

Docker daemon çalışırken proje dizininde:

```bash
docker compose up -d --build
docker compose logs -f eko-pdf
```

Arayüz: http://localhost:6080/vnc.html (veya http://localhost:6080). İlk Rust derlemesi ve bağımlılıkların indirilmesi zaman alır. Uygulama açılana kadar logları izleyin. VNC yalnızca `127.0.0.1` adresine yayınlanır ve şifresizdir; uzak ağa açmayın.

**PDF dosyası seç** ile dosya açın. Docker dosya seçicisindeki `/host-desktop`, `/host-documents`, `/host-downloads` Mac'teki Masaüstü, Belgeler ve İndirilenler klasörleridir; `/app` proje dizinidir. **Klasör seç** ile kayıt yerini değiştirebilirsiniz. Seçmezseniz dosya Mac Masaüstü'ne kaydedilir. Yeni PDF için `-duzenlenmis`, küçültülmüş PDF için `-kucultulmus` eki kullanılır; mevcut dosyaların üzerine yazılmaz.

**Kaydet ve Görüntüle** önce dosya adı ile hedef klasörü gösterir. Aynı isimde dosya varsa uyarır ve kullanılmayan bir ad önerir; mevcut PDF'nin üzerine yazmaz. Kaydedilen yeni PDF aynı pencerede açılır. Üstteki **Kaydedilen PDF'yi aç** düğmesi son dosyayı yeniden yükler. Sayfa okları hem üst çubukta hem sayfanın üzerinde bulunur; `PageUp`/`PageDown` ile de gezilebilir. `Ctrl/Cmd+Z` geri alır, `Ctrl/Cmd+Shift+Z` ileri alır.

## Şu anki kapsam

- PDF.js ile sayfa görüntüleme, yakınlaştırma ve mevcut yazıyı tıklayarak seçme
- Basit, tek parça ASCII metinleri PDF içerik akışında değiştirme; örnek `EKO PDF Test` yazısı düzenlenebilir
- Metin, PNG/JPEG/WebP görseli, görsel imza ve kaşe ekleme; taşıma ve görsel/alan boyutlandırma
- Yeni metin eklerken yakındaki mevcut yazının punto boyutunu ve mümkün olduğunda PDF içindeki basit yazı tipi kaynağını kullanma; mevcut metin doğrudan değiştirildiğinde PDF'deki orijinal yazı tipi ve boyut korunur
- Yeni metin katmanı için kalın, italik, altı çizili, renk, boyut ve tıklanabilir HTTP(S) bağlantısı; biçim bütün metin katmanına uygulanır
- Metin ve katman kenarlarına hizalama çizgileri, katman listesi, sağ tıkla katman silme ve geri/ileri alma
- Beyaz kaplama alanı, sayfa silme, yeni PDF olarak kaydetme
- İsteğe bağlı PDF küçültme: normal **Kaydet ve Görüntüle** sıkıştırma yapmaz; **PDF Küçült ve Kaydet** kullanılmayan nesneleri temizler, akışları sıkıştırır, uygun RGB JPEG görselleri yeniden kodlar ve büyük görselleri 1600 piksele indirir
- Kaynak dosyayı bellekte tutan Rust/Lopdf düzenleme ve geçici dosya üzerinden kaydetme

**Sınırlar:** Mevcut yazıyı değiştirme şu anda PDF içerik akışındaki tek parça ASCII yazı işlemlerini destekler. Parçalara bölünmüş, özel kodlanmış veya Unicode gömülü fontlu metinler için kayıt açık hata verir. Yeni metnin otomatik yazı tipi eşleştirmesi basit tek baytlık fontlarda çalışır; gömülü alt kümeli ve özel kodlamalı fontlarda benzer standart fonta düşer. Yeni metnin biçimi bütün katmana uygulanır; kaydedilen katmanlar PDF içerik akışına işlenir ve uygulamada yeniden açıldığında ayrı düzenlenebilir katman olarak saklanmaz. Uzun yazı yakındaki içeriğe taşabilir. Beyaz kaplama orijinal içerikleri PDF'den silmez; gizli bilgi çıkarmak için kullanmayın. Sayfa sıralama/ekleme, güvenli redaksiyon, PDF imza sertifikası ve PDFium entegrasyonu henüz uygulanmadı. İmza ve kaşe bu sürümde görsel katmandır. Döndürülmüş sayfalarda anotasyon koordinatları farklılaşabilir.

## Windows ve macOS kurulum paketleri

`.github/workflows/build-desktop.yml` Windows x64 için NSIS `-setup.exe` ve `.msi`; macOS Apple Silicon ile Intel için ayrı `.app` ve `.dmg`; Linux x64 için `.deb` ve `.AppImage` üretir. Docker içindeki Linux geliştirme derlemesi diğer işletim sistemlerinin kurulum paketlerini üretmez. DMG penceresinde uygulama simgesini Applications klasörüne sürükleyerek kurulur.

1. Projeyi bir GitHub deposuna yükleyin (bu klasörde henüz Git deposu yok).
2. Depoda **Actions → Desktop packages → Run workflow** seçin. `v0.1.0` gibi bir sürüm etiketi göndermek de aynı iş akışını başlatır.
3. İşlem tamamlanınca ilgili çalışma sayfasının **Artifacts** bölümündeki paketi indirin. Windows'ta `-setup.exe` veya `.msi`, Mac'te bilgisayarın işlemcisine uygun `.dmg` dosyasını kurun.

İş akışı paketleri şimdilik imzasız (macOS'ta geçici ad hoc imzalı) test sürümleridir. Windows Smart App Control imzasız EXE/MSI'yi engelleyebilir; kullanıcı güvenlik korumasını kapatmamalıdır. Sertifika olmadan Windows engelini uygulama kodundan kaldırmak mümkün değildir. İş akışı, elinizde güvenilir ve dışa aktarılabilir bir PFX varsa Base64 içeriğini `WINDOWS_CERTIFICATE`, parolasını `WINDOWS_CERTIFICATE_PASSWORD` GitHub Actions Secrets olarak alıp imzalama yapacak şekilde hazırlanmıştır. Güncel OV sertifikaları çoğunlukla USB token veya HSM'de tutulur ve PFX olarak dışa aktarılamaz; bu durumda sağlayıcının bulut imzalama aracı veya token'a erişebilen Windows imzalama ortamı ayrıca bağlanmalıdır. Özel anahtarı depoya eklemeyin. Sürüm numarasını yayımlamadan önce `package.json`, `src-tauri/Cargo.toml` ve `src-tauri/tauri.conf.json` içinde birlikte güncelleyin.

### macOS doğrulama ve kurulum

DMG'nin Finder penceresi kurulum görseli ve sürükleme oku içerir; `EKO PDF.app` ile `/Applications` kısayolunu gösterir. Arka plan dosyası Finder'ın ilk görünümünün dışında ve gizlidir; özel disk simgesi eklenmez. Bu düzen `dmgbuild` ile oluşturulur. DMG'nin düzgün görünmesi, uygulamanın Apple tarafından doğrulandığı anlamına gelmez: mevcut ad hoc imzalı önizlemeler macOS tarafından “Çöp Sepeti'ne Taşı” uyarısıyla engellenebilir. Dağıtım için Apple Developer Program üyeliğiyle **Developer ID Application** sertifikası ve noter onayı gerekir; kullanıcıdan güvenlik korumasını kapatmasını istemeyin.

Apple hesabı hazır olduğunda sertifikayı özel anahtarıyla `.p12` olarak dışa aktarın, Base64 içeriğini GitHub Actions `APPLE_CERTIFICATE`, dışa aktarma parolasını `APPLE_CERTIFICATE_PASSWORD` sırrına ekleyin. Noter onayı için ayrıca `APPLE_ID` (hesap e-postası), `APPLE_APP_SPECIFIC_PASSWORD` (uygulamaya özel parola) ve `APPLE_TEAM_ID` sırlarını ekleyin. Bunları repoya kaydetmeyin. `Desktop packages` iş akışı sertifika olduğunda uygulamayı Developer ID ile imzalar, DMG'yi Apple'a gönderip noter biletini ekler; eksik noter bilgisiyle imzalı paket yayımlamaz. Yeni doğrulanmış DMG'yi sürüm dosyalarına yüklemeden önce `codesign`, `notarytool` ve `stapler` adımlarının başarılı olduğunu kontrol edin.

Yerel olarak paket almak isteyenler ilgili işletim sisteminde Node.js, Rust ve Tauri sistem bağımlılıklarını kurup `npm install --no-package-lock --include=optional` ve `npm run tauri build -- --bundles nsis,msi` (Windows), `npm run tauri build -- --bundles app,dmg` (Mac) veya `npm run tauri build -- --bundles deb,appimage` (Linux) komutlarını kullanabilir. Çıktılar `src-tauri/target/release/bundle/` altındadır.

## Microsoft Store

Store ürün kimliği `NekoSoftware.EKOPDF` ve yayıncı `CN=3AAAACFE-A903-4EBD-8D77-EF0811CAA548` ile `packaging/msix/AppxManifest.xml` içinde eşleştirildi. `Microsoft Store MSIX` GitHub Actions iş akışı Windows x64 çalıştırılabilir dosyasını derler ve Store için MSIX paketi üretir. Store, onaylanan MSIX paketini kendi sertifikasıyla yeniden imzalar; bu işlem GitHub’daki ayrı EXE/MSI kurucularına imza kazandırmaz. Bunlar için güvenilir kod imzalama sertifikası gerekir.

Linux DEB paketi Ubuntu 22.04 üzerinde derlenir; eski sistem tabanı kullanmak yeni dağıtımlara taşınabilirliği artırır. Aralık 2026 itibarıyla Ubuntu 24.04/26.04/26.10, Debian 12/13, Linux Mint 22.3 ve Pop!_OS 26.04 uyum hedefidir. Fedora 45, Arch Linux, Manjaro ve openSUSE Tumbleweed için AppImage denenebilir. `.github/workflows/test-linux-compat.yml` yayımlanmış DEB paketinin Ubuntu 26.04 ve Debian 13 üzerinde bağımlılıklarıyla kurulmasını doğruladı ([çalışma](https://github.com/ekremhuseyinhancer/Eko-Pdf/actions/runs/48550033286)); uygulamanın grafik arayüzünü çalıştırma testi değildir. Diğer dağıtımlar henüz doğrulanmadı. WebKitGTK sistem bağımlılıkları ve glibc sürümü dağıtıma göre değişir. ARM64 ve musl/Alpine paketi üretilmez.
