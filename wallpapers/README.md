# Ekşi Universe duvar kağıtları ve ekran koruyucular

2002 bkz evreninin ekşi, 2002 ve matrix görünümlerinden üretilmiş animasyonlu duvar kağıtları ve ekran koruyucular.

**İndir:** [en son sürüm](https://github.com/sonergonul/eksi-universe/releases/latest). Duvar kağıtları işletim sistemine göre, ekran koruyucular ayrı zip'lerde.

![Bütün cihazlarda genel bakış](onizleme/genel-bakis.jpg)

Hepsini kendi cihazının çerçevesinde görmek için `onizleme/index.html` dosyasını tarayıcıda aç. Repoyu yeni klonladıysan önce [yeniden üretmelisin](#yeniden-üretmek), videolar ve galeri görüntüleri git'te tutulmuyor.

## Hangisini almalıyım?

Klasörler `işletim sistemi --> cihaz türü --> ekran` sırasıyla dizilidir. Her ekran klasöründe dört görünümün üçer dosyası var:

| Dosya                  | Ne zaman                                                         |
| ---------------------- | ---------------------------------------------------------------- |
| `<görünüm>-60fps`      | akıcı; prize takılı bilgisayar ve yüksek yenileme hızlı ekranlar |
| `<görünüm>-30fps`      | pil tasarrufu; yarısı kadar kare, daha düşük veri hızı           |
| `<görünüm>-hareketsiz` | hareket istemeyenler, "hareketi azalt" kullananlar               |

| Görünüm       | Zemin                                                                             |
| ------------- | --------------------------------------------------------------------------------- |
| `eksi-gece`   | koyu; gece kullanımı için                                                         |
| `eksi-gunduz` | açık ama tam beyaz değil; yalnızca gündüz için                                    |
| `2002`        | tam siyah, orijinal çizimin yeşili ve sarısı; OLED ekranda siyah pikseller kapalı |
| `matrix`      | tam siyah, 2002 başlıklarından kod yağmuru                                        |

```text
wallpapers/
├── windows/    masaustu/  hd · full-hd · 4k-uhd · 8k-uhd · ultrawide (21:9) · dikey (9:16)     dizustu/
├── macos/      masaustu/  Studio Display 5K                    dizustu/  MacBook Pro 14"
├── linux/      masaustu/  windows ile aynı ölçüler, WebM       dizustu/
├── chromeos/   dizustu/   Googlebook, Chromebook Plus
├── ios/        akilli-telefon/  iPhone 18 Pro Max              katlanabilir/  iPhone Duo iç ve dış ekran
├── ipados/     tablet/    iPad Pro 13"
├── watchos/    akilli-saat/     Apple Watch Series 12
├── android/    akilli-telefon/  Galaxy S26 Ultra               katlanabilir/  Z Fold8 · Z Fold8 Ultra · Z Flip8
│               tablet/    Galaxy Tab S12 Ultra                 akilli-saat/   Galaxy Watch9
├── vektorel/   her görünümün yatay ve dikey SVG'si; çözünürlükten bağımsız, hareketi CSS ile
├── ekran-koruyucu/  windows/ (.scr) · macos/ (.saver) · linux/
├── onizleme/   cihaz çerçeveli galeri
├── uretim/     çizim çekirdeği, üretim ve denetim betikleri
└── katalog.json     bütün ekranların ölçüleri; yeni cihaz eklemek için tek satır yeter
```

Ekranın listede yoksa en-boy oranı aynı olan bir üst çözünürlüğü seç. Harici ekrana bağlı Mac'te `windows/masaustu` içindeki MP4'ler de çalışır.

## Kurulum

### Windows

- **Ekran koruyucu:** `ekran-koruyucu/windows/eksi-universe.scr` dosyasını kalıcı bir klasöre koy, sağ tıkla → **Yükle** (Windows 11'de önce **Diğer seçenekleri göster**). Görünüm ve kare hızı **Ayarlar** düğmesinden seçilir. Dosya imzalı olmadığı için SmartScreen ilk seferde uyarır: **Ek bilgi → Yine de çalıştır**.
- **Video duvar kağıdı:** Windows bu özelliği henüz herkese açmamış olabilir. Ücretsiz ve açık kaynak [Lively Wallpaper](https://github.com/rocksdanister/lively) ile MP4'ü ekle; ayarlarından pildeyken durmasını seçebilirsin.
- 8K dosyası AV1'dir; donanımla çözmek için son yılların ekran kartlarından biri gerekir.

### macOS

- **Ekran koruyucu:** [Releases](https://github.com/sonergonul/eksi-universe/releases/latest) sayfasından `ekran-koruyucu-macos.zip` dosyasını indirip aç, `eksi-universe.saver` dosyasına çift tıkla. macOS açmazsa Terminal'de: `xattr -dr com.apple.quarantine ~/Downloads/eksi-universe.saver`. Kendin derlemek istersen Mac'te `sh ekran-koruyucu/macos/derle.sh`.
- **Duvar kağıdı:** PNG'yi Sistem Ayarları → Duvar Kağıdı'ndan seç. Video için üçüncü parti bir uygulama gerekir.

### Linux

- **KDE Plasma 6:** [Smart Video Wallpaper Reborn](https://store.kde.org/p/2139746) eklentisini kur, WebM'i seç. Kilit ekranında da çalıştığı için ekran koruyucu yerine de geçer.
- **GNOME:** [Hanabi](https://github.com/jeffshee/gnome-ext-hanabi) eklentisi.
- **Ekran koruyucu:** `sh ekran-koruyucu/linux/kur.sh`. xscreensaver'a eklenir ya da menüden kendi başına açılır.

### iPhone ve iPad

PNG'yi Fotoğraflar'a kaydedip duvar kağıdı yap. iOS video kabul etmez, kilit ekranında yalnızca canlı fotoğraf (live photo) oynatır. MP4'ü intoLive gibi bir uygulamayla canlı fotoğraf'a çevir; süre sınırı yaklaşık 3 saniye olduğu için döngünün bir bölümü oynar.

### Samsung telefon ve tabletler

MP4'ü Galeri'de aç → **⋮ → Duvar kağıdı olarak ayarla**. Sınır 15 saniye ve 100 MB; dosyalar 12 saniye ve bunun çok altında.

### Saatler

Apple Watch'ta Fotoğraflar kadranı, Galaxy Watch'ta fotoğraf kadranı için PNG'yi kullan. Haritanın ortası, saat okunsun diye kısıldı.

### ChromeOS ve Googlebook

PNG'yi Duvar Kağıdı ve stil bölümünden seç. Sistem video kabul etmez; WebM için eklenti gerekir.

## Göz ve hareket

- Kamera hiç hareket etmez: harita kaymaz, dönmez, yakınlaşmaz. Hareket eden yalnızca küçük ışıklar, çizilen bkz'ler ve yerinde sönüp yanan harflerdir.
- Renk körlüğü: anlam yalnızca renge bağlı değildir. Yazı, çizgi ve ışıklar parlaklıkça da ayrılır; protanopi, döteranopi, tritanopi ve tam renk körlüğü benzetiminde kontrast oranları ölçülür.
- Ekran koruyucular ve SVG'ler sistemdeki "hareketi azalt" tercihine kendiliğinden uyar. Video dosyaları bunu bilemez; onların yerine `-hareketsiz.png` dosyasını kullan.
- Kilit ekranında saatin, saatlerde kadranın geldiği yer kısıldı.
- Argo, cinsel ya da hakaret içeren başlıkların adı yazılmadı; düğümleri ve bkz'leri yerinde.

Ölçümlerin tamamı: [denetim-raporu.md](denetim-raporu.md)

## Yeniden üretmek

```bash
python wallpapers/uretim/veri_uret.py       # haritayı ve yazı tiplerini C başlığına gömer
python wallpapers/uretim/uret.py            # bütün videolar ve görseller (saatler sürebilir)
python wallpapers/uretim/uret.py --yalniz ios --gorunum matrix
python wallpapers/uretim/svg_uret.py        # vektörel sürümler
python wallpapers/uretim/denetle.py         # her dosyayı ölçer
python wallpapers/uretim/onizleme_uret.py   # galeri
```

Gerekenler: gcc, ffmpeg (libx264, libx265, libsvtav1) ve `pip install pillow numpy fonttools brotli`. Videolar toplam yaklaşık 2 GB olduğu için git'te değil, [Releases](https://github.com/sonergonul/eksi-universe/releases/latest) sayfasında.

## Lisans

Duvar kağıtları ve ekran koruyucular **kişisel kullanım** içindir: [LISANS.md](LISANS.md)
