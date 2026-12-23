# Denetim raporu

`python wallpapers/uretim/denetle.py` çıktısıdır; elle düzenlenmez.

**Sonuç:** hepsi geçti. 248 video (toplam 2 GB) denetlendi; en büyüğü `linux/masaustu/8k-uhd-7680x4320/matrix-60fps.webm`, 45 MB.

Her videoda ölçü, kare hızı, kare sayısı, süre, kodek, renk biçimi, sessizlik ve hızlı başlangıç denetlendi. Ölçümler dosyalar üzerinde yapıldı, gerçek cihazlarda değil.

## Döngü

Son kareden ilk kareye geçerken parlaklığı gözle seçilebilecek kadar (10/255'ten çok) değişen piksellerin payı; yanında, art arda iki sıradan kare arasındaki aynı ölçü. Her satır o görünümdeki bütün dosyaların en kötüsüdür. Sınır %1; sıradan karelerde bundan çok piksel değişiyorsa (saat ekranları) sınır odur.

| Görünüm     | fps | Döngü başı (en kötü) | Sıradan kareler (en çok) |
| ----------- | --- | -------------------- | ------------------------ |
| eksi-gece   | 60  | %0,331               | %0,227                   |
| eksi-gece   | 30  | %0,446               | %0,372                   |
| eksi-gunduz | 60  | %0,216               | %0,121                   |
| eksi-gunduz | 30  | %0,309               | %0,197                   |
| 2002        | 60  | %0,561               | %0,234                   |
| 2002        | 30  | %0,635               | %0,405                   |
| matrix      | 60  | %0,718               | %0,584                   |
| matrix      | 30  | %1,066               | %1,303                   |

## Görüntü

- **Parlama:** bir noktanın saniyede en çok kaç kez yanıp söndüğü ([WCAG](https://www.wcag.com/resource/what-is-wcag/) 2.3.1 sınırı 3); üçü aşan noktalar varsa görüş alanındaki payı %25'in altında olmalı.
- **Kamera:** kareler arasında haritanın kayması, piksel. Olması gereken 0.
- **Parlak alan:** bağıl parlaklığı %85'i aşan yüzey. Koyu görünümlerde sınır %0,5.

| Ölçü ve görünüm       | Parlama | Parlama alanı | Kamera | Ortalama parlaklık | Parlak alan | Durağan yüzey |
| --------------------- | ------- | ------------- | ------ | ------------------ | ----------- | ------------- |
| 416x496 eksi-gece     | 2       | %0            | 0      | %3,44              | %0,037      | %66,5         |
| 416x496 eksi-gunduz   | 3       | %0            | 0      | %64,77             | %0          | %57           |
| 416x496 2002          | 3       | %0            | 0      | %4,9               | %0,041      | %63,9         |
| 416x496 matrix        | 3       | %0            | 0      | %2,83              | %0,063      | %55,4         |
| 480x480 eksi-gece     | 3       | %0            | 0      | %3,67              | %0,061      | %66,3         |
| 480x480 eksi-gunduz   | 3       | %0            | 0      | %64,82             | %0          | %57           |
| 480x480 2002          | 3       | %0            | 0      | %4,81              | %0,044      | %65,7         |
| 480x480 matrix        | 5       | %0,02         | 0      | %3,01              | %0,044      | %57,3         |
| 1280x720 eksi-gece    | 3       | %0            | 0      | %1,05              | %0          | %85,9         |
| 1280x720 eksi-gunduz  | 3       | %0            | 0      | %74,74             | %0          | %81,3         |
| 1280x720 2002         | 3       | %0            | 0      | %1                 | %0          | %85,3         |
| 1280x720 matrix       | 3       | %0            | 0      | %0,53              | %0          | %72,8         |
| 1920x1080 eksi-gece   | 6       | %0,8          | 0      | %0,94              | %0          | %82,1         |
| 1920x1080 eksi-gunduz | 5       | %0,23         | 0      | %75,52             | %0          | %76,4         |
| 1920x1080 2002        | 5       | %0,8          | 0      | %0,83              | %0          | %81,8         |
| 1920x1080 matrix      | 3       | %0            | 0      | %0,42              | %0          | %72,4         |
| 1080x1920 eksi-gece   | 4       | %0,06         | 0      | %0,95              | %0          | %78,7         |
| 1080x1920 eksi-gunduz | 4       | %0,03         | 0      | %75,35             | %0          | %71,8         |
| 1080x1920 2002        | 4       | %0,06         | 0      | %0,84              | %0          | %78,6         |
| 1080x1920 matrix      | 4       | %0,03         | 0      | %0,43              | %0          | %69,6         |
| 1248x1972 eksi-gece   | 5       | %0,22         | 0      | %2,39              | %0,004      | %81,1         |
| 1248x1972 eksi-gunduz | 3       | %0            | 0      | %67,8              | %0          | %77,9         |
| 1248x1972 2002        | 5       | %0,22         | 0      | %3,19              | %0,009      | %80,2         |
| 1248x1972 matrix      | 5       | %0,25         | 0      | %1,58              | %0,005      | %69,6         |
| 1080x2520 eksi-gece   | 4       | %0,07         | 0      | %1,94              | %0          | %83,9         |
| 1080x2520 eksi-gunduz | 3       | %0            | 0      | %69,91             | %0          | %80,3         |
| 1080x2520 2002        | 4       | %0,07         | 0      | %2,45              | %0,003      | %83           |
| 1080x2520 matrix      | 3       | %0            | 0      | %1,18              | %0,001      | %72,4         |
| 1398x2034 eksi-gece   | 5       | %0,23         | 0      | %2,38              | %0,004      | %80,7         |
| 1398x2034 eksi-gunduz | 4       | %0,05         | 0      | %67,85             | %0          | %77,2         |
| 1398x2034 2002        | 5       | %0,23         | 0      | %3,19              | %0,01       | %79,4         |
| 1398x2034 matrix      | 5       | %0,26         | 0      | %1,59              | %0,005      | %69,5         |
| 1320x2868 eksi-gece   | 4       | %0,14         | 0      | %1,9               | %0          | %83,4         |
| 1320x2868 eksi-gunduz | 3       | %0            | 0      | %70,08             | %0          | %79,6         |
| 1320x2868 2002        | 4       | %0,04         | 0      | %2,39              | %0,003      | %81,9         |
| 1320x2868 matrix      | 4       | %0,07         | 0      | %1,16              | %0,001      | %72           |
| 1440x3120 eksi-gece   | 4       | %0,07         | 0      | %1,92              | %0,001      | %83,1         |
| 1440x3120 eksi-gunduz | 3       | %0            | 0      | %69,95             | %0          | %78,9         |
| 1440x3120 2002        | 4       | %0,07         | 0      | %2,43              | %0,003      | %81,7         |
| 1440x3120 matrix      | 3       | %0            | 0      | %1,17              | %0,001      | %72,1         |
| 2448x1848 eksi-gece   | 6       | %3,19         | 0      | %1,53              | %0          | %82,7         |
| 2448x1848 eksi-gunduz | 5       | %0,9          | 0      | %72,05             | %0          | %78,8         |
| 2448x1848 2002        | 7       | %3,96         | 0      | %1,74              | %0,002      | %82,5         |
| 2448x1848 matrix      | 5       | %0,06         | 0      | %0,85              | %0          | %70,1         |
| 3440x1440 eksi-gece   | 3       | %0            | 0      | %0,77              | %0          | %85,5         |
| 3440x1440 eksi-gunduz | 3       | %0            | 0      | %76,6              | %0          | %80,2         |
| 3440x1440 2002        | 2       | %0            | 0      | %0,57              | %0          | %85,5         |
| 3440x1440 matrix      | 2       | %0            | 0      | %0,31              | %0          | %80,9         |
| 2670x1878 eksi-gece   | 6       | %2,63         | 0      | %1,55              | %0          | %80,4         |
| 2670x1878 eksi-gunduz | 5       | %0,49         | 0      | %71,91             | %0          | %75,7         |
| 2670x1878 2002        | 6       | %2,63         | 0      | %1,82              | %0,003      | %79,9         |
| 2670x1878 matrix      | 4       | %0,07         | 0      | %0,88              | %0          | %69           |
| 2880x1800 eksi-gece   | 6       | %1,15         | 0      | %1,09              | %0          | %78,8         |
| 2880x1800 eksi-gunduz | 4       | %0,12         | 0      | %74,55             | %0          | %72,4         |
| 2880x1800 2002        | 6       | %1,25         | 0      | %1,05              | %0,001      | %79           |
| 2880x1800 matrix      | 4       | %0,03         | 0      | %0,54              | %0          | %68,6         |
| 2960x1848 eksi-gece   | 7       | %1,32         | 0      | %1,01              | %0          | %80,7         |
| 2960x1848 eksi-gunduz | 4       | %0,22         | 0      | %75,04             | %0          | %74,4         |
| 2960x1848 2002        | 6       | %1,43         | 0      | %0,93              | %0          | %80,8         |
| 2960x1848 matrix      | 4       | %0,15         | 0      | %0,47              | %0          | %72,7         |
| 2256x2504 eksi-gece   | 6       | %2,33         | 0      | %1,34              | %0          | %82,2         |
| 2256x2504 eksi-gunduz | 5       | %0,85         | 0      | %73,04             | %0          | %77,9         |
| 2256x2504 2002        | 6       | %2,1          | 0      | %1,49              | %0,002      | %80,9         |
| 2256x2504 matrix      | 4       | %0,02         | 0      | %0,7               | %0          | %70,9         |
| 2752x2064 eksi-gece   | 6       | %1,5          | 0      | %1,03              | %0          | %78           |
| 2752x2064 eksi-gunduz | 4       | %0,21         | 0      | %75                | %0          | %70,7         |
| 2752x2064 2002        | 6       | %1,52         | 0      | %0,96              | %0          | %78,3         |
| 2752x2064 matrix      | 5       | %0,06         | 0      | %0,49              | %0          | %71,2         |
| 3024x1986 eksi-gece   | 6       | %0,91         | 0      | %1,01              | %0          | %80,4         |
| 3024x1986 eksi-gunduz | 4       | %0,1          | 0      | %75,01             | %0          | %74,4         |
| 3024x1986 2002        | 6       | %1,11         | 0      | %0,95              | %0          | %80,4         |
| 3024x1986 matrix      | 4       | %0,05         | 0      | %0,48              | %0          | %70,1         |
| 3840x2160 eksi-gece   | 7       | %0,77         | 0      | %0,93              | %0          | %82,2         |
| 3840x2160 eksi-gunduz | 4       | %0,2          | 0      | %75,5              | %0          | %76,5         |
| 3840x2160 2002        | 5       | %0,85         | 0      | %0,82              | %0          | %82           |
| 3840x2160 matrix      | 3       | %0            | 0      | %0,42              | %0          | %72,6         |
| 2160x3840 eksi-gece   | 5       | %0,81         | 0      | %0,97              | %0          | %78,4         |
| 2160x3840 eksi-gunduz | 4       | %0,06         | 0      | %75,29             | %0          | %71,7         |
| 2160x3840 2002        | 5       | %0,89         | 0      | %0,86              | %0          | %78,5         |
| 2160x3840 matrix      | 4       | %0,06         | 0      | %0,43              | %0          | %70           |
| 5120x2880 eksi-gece   | 4       | %0,45         | 0      | %0,81              | %0          | %81,9         |
| 5120x2880 eksi-gunduz | 4       | %0,06         | 0      | %76,39             | %0          | %76,3         |
| 5120x2880 2002        | 5       | %0,4          | 0      | %0,62              | %0          | %82,2         |
| 5120x2880 matrix      | 4       | %0,03         | 0      | %0,35              | %0          | %73           |
| 7680x4320 eksi-gece   | 7       | %0,82         | 0      | %0,93              | %0          | %82,2         |
| 7680x4320 eksi-gunduz | 4       | %0,26         | 0      | %75,49             | %0          | %76,4         |
| 7680x4320 2002        | 5       | %0,82         | 0      | %0,83              | %0          | %81,9         |
| 7680x4320 matrix      | 3       | %0            | 0      | %0,42              | %0          | %72,7         |

## Renk körlüğü

Machado ve ark. (2009) benzetimiyle, tam şiddette kontrast oranları (:1). Haritanın normal bölgesi için; saatin altındaki kısılmış bölgede yazılar bilerek soluk.

| Görünüm     | Renk çifti          | Sınır | normal | protanopi | döteranopi | tritanopi | tam renk körlüğü |
| ----------- | ------------------- | ----- | ------ | --------- | ---------- | --------- | ---------------- |
| eksi-gece   | yazı / zemin        | 4,5   | 7,4    | 7,4       | 7,4        | 7,3       | 7,4              |
| eksi-gece   | yanan yazı / zemin  | 4,5   | 19,1   | 19,1      | 19,2       | 19,1      | 19,1             |
| eksi-gece   | düğüm / zemin       | 3     | 8,8    | 9,1       | 8,6        | 8,7       | 8,8              |
| eksi-gece   | yanan çizgi / zemin | 3     | 7,7    | 7,9       | 7,5        | 7,6       | 7,7              |
| eksi-gece   | yanan çizgi / çizgi | 2     | 5,3    | 5,3       | 5,2        | 5,2       | 5,3              |
| eksi-gece   | ışık / çizgi        | 3     | 12,6   | 12,4      | 12,6       | 12,6      | 12,6             |
| eksi-gunduz | yazı / zemin        | 4,5   | 5,8    | 5,8       | 5,8        | 5,8       | 5,8              |
| eksi-gunduz | yanan yazı / zemin  | 4,5   | 14,8   | 14,7      | 14,8       | 14,8      | 14,8             |
| eksi-gunduz | düğüm / zemin       | 3     | 3,5    | 3,3       | 3,6        | 3,5       | 3,5              |
| eksi-gunduz | yanan çizgi / zemin | 3     | 3,4    | 3,3       | 3,5        | 3,5       | 3,4              |
| eksi-gunduz | yanan çizgi / çizgi | 2     | 2,6    | 2,5       | 2,6        | 2,6       | 2,6              |
| eksi-gunduz | ışık / çizgi        | 3     | 6,2    | 6         | 6,3        | 6,2       | 6,2              |
| 2002        | yazı / zemin        | 4,5   | 7,4    | 7,1       | 7,6        | 7,3       | 7,4              |
| 2002        | yanan yazı / zemin  | 4,5   | 18,5   | 17,4      | 18,3       | 17,5      | 18,5             |
| 2002        | düğüm / zemin       | 3     | 17,1   | 17,1      | 17,1       | 17,1      | 17,1             |
| 2002        | yanan çizgi / zemin | 3     | 13,7   | 14,9      | 12,9       | 13,6      | 13,7             |
| 2002        | yanan çizgi / çizgi | 2     | 5,9    | 6,1       | 5,8        | 5,9       | 5,9              |
| 2002        | ışık / çizgi        | 3     | 9,1    | 8,6       | 9,4        | 9,1       | 9,1              |
| matrix      | yazı / zemin        | 4,5   | 7,6    | 7,9       | 7,3        | 7,5       | 7,6              |
| matrix      | yanan yazı / zemin  | 4,5   | 20,1   | 20,3      | 19,9       | 20        | 20,1             |
| matrix      | düğüm / zemin       | 3     | 11,2   | 12,1      | 10,5       | 11,1      | 11,2             |
| matrix      | yanan çizgi / zemin | 3     | 7,4    | 8         | 7          | 7,4       | 7,4              |
| matrix      | yanan çizgi / çizgi | 2     | 5,7    | 6         | 5,5        | 5,6       | 5,7              |
| matrix      | ışık / çizgi        | 3     | 15,6   | 15,4      | 15,7       | 15,6      | 15,6             |

## Pil: 60 ve 30 fps

Tek işlemci çekirdeğinde, donanım hızlandırma olmadan kare başına çözme süresi. Cihazlar videoyu donanımla çözer; mutlak değerler değil, aradaki oran anlamlıdır.

| Dosya                                                         | 60 fps (ms/kare) | 30 fps (ms/kare) | 30 fps'in saniyelik işi |
| ------------------------------------------------------------- | ---------------- | ---------------- | ----------------------- |
| windows/masaustu/full-hd-1920x1080 eksi-gece                  | 2,78             | 3,92             | %29 daha az             |
| windows/masaustu/full-hd-1920x1080 eksi-gunduz                | 2,83             | 3,19             | %44 daha az             |
| windows/masaustu/full-hd-1920x1080 2002                       | 2,93             | 3,64             | %38 daha az             |
| windows/masaustu/full-hd-1920x1080 matrix                     | 3,83             | 5,11             | %33 daha az             |
| linux/masaustu/full-hd-1920x1080 eksi-gece                    | 2,67             | 2,94             | %45 daha az             |
| linux/masaustu/full-hd-1920x1080 eksi-gunduz                  | 2,47             | 2,94             | %40 daha az             |
| linux/masaustu/full-hd-1920x1080 2002                         | 2,97             | 3,31             | %44 daha az             |
| linux/masaustu/full-hd-1920x1080 matrix                       | 4,62             | 5,19             | %44 daha az             |
| windows/masaustu/4k-uhd-3840x2160 eksi-gece                   | 11,92            | 13,33            | %44 daha az             |
| windows/masaustu/4k-uhd-3840x2160 eksi-gunduz                 | 12,61            | 13,28            | %47 daha az             |
| windows/masaustu/4k-uhd-3840x2160 2002                        | 12,89            | 14,14            | %45 daha az             |
| windows/masaustu/4k-uhd-3840x2160 matrix                      | 12,1             | 14,53            | %40 daha az             |
| linux/masaustu/4k-uhd-3840x2160 eksi-gece                     | 12               | 12,61            | %47 daha az             |
| linux/masaustu/4k-uhd-3840x2160 eksi-gunduz                   | 12,03            | 12,58            | %48 daha az             |
| linux/masaustu/4k-uhd-3840x2160 2002                          | 13,43            | 14,42            | %46 daha az             |
| linux/masaustu/4k-uhd-3840x2160 matrix                        | 16,97            | 19,19            | %43 daha az             |
| android/akilli-telefon/galaxy-s26-ultra-1440x3120 eksi-gece   | 6,24             | 6,81             | %45 daha az             |
| android/akilli-telefon/galaxy-s26-ultra-1440x3120 eksi-gunduz | 5,69             | 7,86             | %31 daha az             |
| android/akilli-telefon/galaxy-s26-ultra-1440x3120 2002        | 6,5              | 8,72             | %33 daha az             |
| android/akilli-telefon/galaxy-s26-ultra-1440x3120 matrix      | 6,69             | 8,11             | %39 daha az             |
