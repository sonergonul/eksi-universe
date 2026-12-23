<p align="center">
  <a href="https://sonergonul.github.io/eksi-universe/"><img src="docs/images/baslik.svg" alt="Ekşi Universe" height="72"></a>
</p>

<p align="center">
  <a href="https://sonergonul.github.io/eksi-universe/"><b>sonergonul.github.io/eksi-universe</b></a>
  <br><br>
  <a href="https://github.com/sonergonul/eksi-universe/actions/workflows/ci.yml"><img src="https://github.com/sonergonul/eksi-universe/actions/workflows/ci.yml/badge.svg" alt="CI/CD"></a>
</p>

<p align="center">
  <img src="docs/images/masaustu-eksi.png" alt="Ekşi teması: 'bu sozlukteki en iyi entryler' başlığının verdiği 67 bkz haritada yeşil oklarla görünüyor" width="100%">
  <br>
  <sub>Ekşi teması: <i>bu sozlukteki en iyi entryler</i> başlığının verdiği 67 bkz</sub>
</p>

<p align="center">
  <img src="docs/images/masaustu-matrix.png" alt="Matrix gözlüğü: quake başlığı seçili, bkz'ler kaynaktan hedefe akan paketler olarak görünüyor, arkada başlık adlarından oluşan kod yağmuru var" width="100%">
  <br>
  <sub>Matrix gözlüğü: <i>quake</i> başlığı, 2002'deki başlık adlarından yağan kod yağmurunun içinde</sub>
</p>

## Ekşi Universe nedir?

2002 yılında Ekşi Sözlük'ün kurucusu [Sedat Kapanoğlu](https://ssg.dev/), sözlükteki başlıkların birbirine verdiği `(bkz: ...)` referanslarını bir haritada çizer. Haritada her daire bir başlık, her yeşil çizgi bir `bkz` ifade ediyordu. Dairenin büyüklüğü o başlığın o güne kadar kaç kez bkz aldığını gösterir. Çizim Delphi ile yazılmış bir [programla](https://gist.github.com/ssg/546597) üretilir ve bir [PostScript dosyası](https://bsky.app/profile/ssg.dev/post/3n3kkbghiik2z) olarak saklanır. O dosyadan da yakın zamanda [8K duvar kağıdı hali](https://bsky.app/profile/ssg.dev/post/3n3ncg5yspc24) oluşturuldu.

Ben de bu evreni [Claude Code](https://claude.com/claude-code) yardımıyla tarayıcıda gezilebilir hale getirdim. PostScript dosyasındaki her daire, yazı ve çizgi tek tek okunup veriye çevrildi. Harita yakınlaştırılıp kaydırılabiliyor ve başlıklar aranabiliyor. Bir başlığa tıklayınca hangi başlıklara bkz verdiği, hangilerinden bkz aldığı görülüyor. Üç görünüm var: bugünkü ekşi sözlük renkleri, 2002 çiziminin orijinal renkleri ve matrix gözlüğü😎

<p align="center">
  <img src="docs/cover.jpg" alt="2002 tarihli orijinal ekşi sözlük bkz haritasından bir kesit: siyah zemin üzerinde yeşil çizgiler ve sarı başlık adları" width="100%">
  <br>
  <sub>2002 çiziminin 8K duvar kağıdından bir kesit</sub>
</p>

### İstatistikler

| Ölçü                                |                                Değer |
| ----------------------------------- | -----------------------------------: |
| Haritadaki başlık (daire)           |                            **9.741** |
| Adı yazılı başlık                   |                              **679** |
| bkz çizgisi                         |                            **1.354** |
| bkz veren başlık                    |                              **449** |
| Birbirine bkz veren başlık çifti    |                               **25** |
| Haritada hiç çizgisi olmayan başlık |                            **8.305** |
| En çok bkz alan başlık              |                  _ingilizce_ (84–85) |
| En çok bkz veren başlık             | _bu sozlukteki en iyi entryler_ (67) |

2002 çizimi her bkz'yi çizmiyordu; yalnızca belli bir büyüklüğün üstündeki başlıklardan çıkan bkz'ler çizgi olarak görünüyor. Bir başlığın 2002'de kaç kez bkz aldığı ise dairenin yarıçapından hesaplanıyor. [Orijinal kodda](https://gist.github.com/ssg/546597) yarıçap `bkz sayısı / 2 + 2` olduğu için sonuç tek bir sayı değil, bu yüzden _84–85_ gibi bir aralık yazdım.

## Klasör yapısı

```text
eksi-universe/
├── .github/
│   ├── workflows/ci.yml          # GitHub Actions: denetle, derle, GitHub Pages'te yayınla
│   └── ISSUE_TEMPLATE/           # görünüm/cihaz sorunu bildirme formu
├── .vscode/                      # önerilen VS Code eklentileri ve görevleri
├── docs/
│   ├── images/                   # README görselleri
│   ├── cover.jpg                 # 2002 çiziminden bir kesit
│   └── eksisozluk-99-wallpaper-8k.png   # 2002 çiziminin 8K duvar kağıdı hali
├── scripts/
│   └── dev.mjs                   # Geliştirme sunucusu (npm run dev)
├── site/                         # yayınlanan statik site; GitHub Pages bu klasörü sunar
│   ├── index.html
│   ├── styles.css                # üç tema ve duyarlı yerleşim
│   ├── data/
│   │   └── universe.json         # 9.741 başlık ve 1.354 bkz; tools/extract.py üretir
│   ├── fonts/                    # Source Sans 3 (alt küme) ve OFL lisansı
│   ├── og.jpg                    # bağlantı paylaşım önizlemesi
│   └── js/                       # derlenmiş TypeScript; repoda yok, npm run build üretir
├── source/
│   └── eksi-universe-2002.ps     # 15 Eylül 2002 tarihli orijinal PostScript dosyası
├── src/                          # TypeScript kaynak kodu
│   ├── main.ts                   # giriş noktası: veriyi yükler, uygulamayı başlatır
│   ├── app.ts                    # parçaları birbirine bağlayan uygulama
│   ├── data/                     # veri modeli (graph.ts) ve Türkçe karakter duyarsız arama
│   ├── view/                     # Canvas çizici, kamera, etiket yerleşimi, temalar
│   ├── matrix/                   # matrix gözlüğü: kod yağmuru, düşen başlık adları, efektler
│   └── ui/                       # panel, arama kutusu, mobil alt panel, kısayollar, adres yönetimi
├── tests/                        # TypeScript birim testleri (node:test)
├── tools/
│   ├── extract.py                # PostScript → universe.json (yalnızca standart kütüphane)
│   ├── verify_8k.py              # çıkarılan veriyi 8K görselle piksel piksel karşılaştırır
│   ├── requirements-dev.txt      # Python geliştirme bağımlılıkları
│   └── tests/                    # extract.py testleri
├── wallpapers/                   # animasyonlu duvar kağıtları ve ekran koruyucular
├── LICENSE                       # MIT (kod için)
├── NOTICE.md                     # veri, görsel, yazı tipi ve marka notları
├── package.json
├── pyproject.toml                # ruff ve mypy ayarları
└── tsconfig.json
```

## Kullanım

### Gezinme ve arama

- Haritayı sürükleyerek gezebilirsin. Fare tekerleğiyle, çift tıklayarak ya da dokunmatik ekranda iki parmakla yakınlaştır.
- Arama Türkçe karakterleri dert etmiyor: 2002 başlıkları [ASCII](https://tr.wikipedia.org/wiki/ASCII) yazıldığı için _iğrenç_ de _igrenc_ de aynı başlığı bulur.

### Başlık sayfası

- Bir başlığa tıklayınca panelde 2002'de kaç kez bkz aldığı (yarıçap üzerinden hesaplanır), bkz verdiği ve bkz aldığı başlıklar listelenir.
- Her başlığın kendi linki var ([`#/b/quake`](https://sonergonul.github.io/eksi-universe/#/b/quake) gibi). **linki kopyala** ile paylaşabilir, **ekşi sözlük'te ara** ile başlığın bugünkü haline bakabilirsin.

### Diğer

- Ana ekranda en çok bkz veren ve alan başlıklar listelenir. **rastgele başlık** düğmesi (<kbd>r</kbd>) seni haritada bir yere ışınlar.
- Üç tema: **ekşi** (bugünkü sitenin renkleri), **2002** (orijinal çizimin siyah zemini, yeşil çizgileri ve sarı yazıları) ve **matrix gözlüğü**.
- **isimsiz yıldızlar** düğmesi, adı yazılı olmayan ve hiç bkz çizgisi olmayan 8.153 küçük noktayı gizleyip gösterir.
- Telefonda harita tam ekran açılır, panel alttan kayar. Paneli herhangi bir yerinden sürükleyerek ya da dokunarak açıp kapatabilirsin.
- Klavye kısayolları:

  | Tuş                         | İş                           |
  | --------------------------- | ---------------------------- |
  | <kbd>/</kbd>                | aramaya git                  |
  | <kbd>r</kbd>                | rastgele başlık              |
  | <kbd>m</kbd>                | matrix gözlüğünü tak / çıkar |
  | <kbd>Esc</kbd>              | evrenin tamamına dön         |
  | <kbd>+</kbd> / <kbd>-</kbd> | yakınlaştır / uzaklaştır     |
  | <kbd>0</kbd>                | tümünü göster                |

### Matrix gözlüğü

- **Yağmur:** Kod yağmuru rastgele harflerden değil, 2002'deki başlık adlarından yağıyor. Ara sıra bir başlığın adı düşüp tam kendi düğümünün üstüne iniyor ve inerken okunur hale geliyor. Düşen bir ada tıklayınca o başlık açılıyor.
- **Seçili başlık:** Bir başlık seçince `bkz` verdiği başlıkların adları yağıp hedeflerine iniyor. Bkz'ler de kaynaktan hedefe akan küçük paketler olarak görünüyor. Böylece bkz'nin yönü ilk kez gözle görülür oluyor.
- **Görünüm:** Düğümler harflere dönüşüyor, panel terminale dönüşüyor, geçişlerde kısa bir parazit efekti var.
- **Sürpriz:** 2002 verisinde gerçekten "matrix" ve "matrix gozlugu" başlıkları var. Bunları ekşi ya da 2002 temasında açınca kırmızı hap / mavi hap seçimi çıkıyor. Aramaya "matrix" yazınca da gözlüğü takma önerisi geliyor.

## Telefon, tablet ve katlanabilir ekranlarda

<table>
  <tr>
    <td align="center" valign="top" width="50%">
      <img src="docs/images/iphone-18-pro.png" alt="iPhone 18 Pro'da ekşi teması: amiga başlığı seçili, panel alttan yarıya kadar açık" width="300"><br>
      <b>iPhone 18 Pro</b> · iOS<br><sub>402 × 874 · ekşi teması, alt panel yarım açık</sub>
    </td>
    <td align="center" valign="top" width="50%">
      <img src="docs/images/pixel-11-pro.png" alt="Pixel 11 Pro'da matrix gözlüğü: quake başlığı seçili, panel terminal görünümünde" width="300"><br>
      <b>Pixel 11 Pro</b> · Android<br><sub>≈ 410 × 914 · matrix gözlüğü</sub>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top">
      <img src="docs/images/ipad-pro-11.png" alt="iPad Pro 11 inç'te 2002 teması: evrenin tamamı ve yan panelde en çok bkz veren başlıklar" width="400"><br>
      <b>iPad Pro 11 inç (M5)</b> · iPadOS<br><sub>834 × 1210 · 2002 teması, evrenin tamamı</sub>
    </td>
    <td align="center" valign="top">
      <img src="docs/images/galaxy-z-fold8.png" alt="Galaxy Z Fold8 iç ekranında ekşi teması: demo efektleri başlığı seçili" width="400"><br>
      <b>Galaxy Z Fold8</b> · Android, iç ekran<br><sub>≈ 1020 × 770 · ekşi teması</sub>
    </td>
  </tr>
</table>

Gerçek cihazda tarayıcı çubukları yüzünden küçük farklar olabilir.

## Duvar kağıtları ve ekran koruyucular

Ekşi, 2002 ve matrix görünümlerinin Windows, macOS, Linux, ChromeOS, iOS, iPadOS, watchOS ve Android için animasyonlu duvar kağıtları ve ekran koruyucuları [wallpapers](wallpapers/README.md) klasöründe. Kişisel kullanım içindir.

**Hazır dosyalar:** [en son sürümü indir](https://github.com/sonergonul/eksi-universe/releases/latest)

## Kurulum

[Node.js](https://nodejs.org/) 22 ya da üstü gerekli:

```bash
git clone https://github.com/sonergonul/eksi-universe.git
cd eksi-universe
npm install
npm run dev
```

Ardından tarayıcıda <http://localhost:5173> adresine git. `npm run dev` TypeScript'i izleme modunda derler ve `site/` klasörünü açar.

## Lisans

- **Kod:** [MIT LICENSE](LICENSE). Kullanabilir, değiştirebilir ve dağıtabilirsin.
- **2002 verisi ve görseller:** PostScript dosyası, 8K duvar kağıdı, ondan türetilen görseller ve `universe.json` Sedat Kapanoğlu'na aittir. Bunlar MIT kapsamında **değildir**. Ayrıntılar [NOTICE.md](NOTICE.md) dosyasında.
- **Yazı tipi:** Source Sans 3, [SIL Open Font License 1.1](site/fonts/OFL.txt).
- "ekşi sözlük" ekşi teknoloji ve bilişim a.ş.'nin tescilli markasıdır. Bu proje resmi bir ekşi sözlük ürünü değildir.

## Katkı ve sorun bildirme

Siteyi bütün telefon, tablet ve katlanabilir cihazlarda deneme imkanım olmadı. Kendi cihazında bir tuhaflık görürsen lütfen [ayrıntılı bir issue aç](https://github.com/sonergonul/eksi-universe/issues/new/choose). Cihaz modeli, işletim sistemi ve tarayıcı sürümü ile bir ekran görüntüsü sorunu bulmamı kolaylaştırır.

Her türlü iyileştirme için pull request'lere açığım.

---
