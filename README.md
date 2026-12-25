# Istaka 3D: Carom3D tarzı bilardo oyunu

![Istaka 3D, snooker masası](gorseller/kapak.jpg)

**Eskiler bilir, bir zamanlar Carom3D vardı.** Ctrl'ye basar, fareyi geri çeker, nefesini tutup ileri iterdin. Üç bandı dönüp ikinci topa yarım milim kala duran topa bakıp "bu da girmez mi" derdin. Sonra 2013'ün sonunda resmi sunucular kapandı, ıstakalar duvara asıldı.

Istaka 3D o hissi özleyenler için sıfırdan yazıldı. Ctrl ile vuruş aynı yerde duruyor, etrafı ise yeni: gerçek ölçülerle hesaplanan top fiziği, karanlık bir bilardo salonu, karambolün yanında havuz ile snooker. Ve eskisi gibi, karşında bir arkadaşın olabiliyor: oda kur, kodu gönder, oyna.

*A free, independent 3D billiards game inspired by Carom3D. Three-cushion, carom, 8-ball, 9-ball and snooker, with the classic Ctrl + mouse stroke. Play a friend online with a room code and in-game chat, or play offline against the computer. Runs on Windows and in the browser. The interface is in Turkish.*

## İndir ve oyna

| | Dosya | Nasıl açılır |
|---|---|---|
| **Windows** | [Istaka3D.exe](https://github.com/sadumqn/istaka3d/raw/main/indir/Istaka3D.exe) (103 MB) | Kurulum yok, çift tıkla. |
| **Tarayıcı** | [Istaka3D.html](https://github.com/sadumqn/istaka3d/blob/main/indir/Istaka3D.html) (1 MB) | Açılan sayfada sağ üstteki indirme simgesine (Download raw file) bas, inen dosyaya çift tıkla. Chrome ya da Edge önerilir. |

İnternet yalnız arkadaşınla online oynarken gerekir. Windows dosyası imzasız olduğu için mavi bir uyarı çıkabilir: "Ek bilgi", sonra "Yine de çalıştır". Oyun yeni çıktı, bir sorun görürsen [buraya yaz](https://github.com/sadumqn/istaka3d/issues).

## Oyun türleri

![Üç bant, Shift ile ince nişan ve sağda kalınlık göstergesi](gorseller/uc-bant.jpg)

| Tür | Masa | Kısaca |
|---|---|---|
| **Üç bant** | 2,84 m karambol | İkinci topa varmadan en az üç bant. |
| **Tek bant** | 2,84 m karambol | İkinci topa varmadan en az bir bant. |
| **Serbest** | 2,84 m karambol | Bant şartı yok, iki topa da değ yeter. |
| **Dört top** | 2,54 m karambol | İki kırmızıya da değ, rakibin topuna dokunma. |
| **8 top** | 9 ft havuz | Grubunu bitir, siyahı söylediğin cebe gönder. |
| **9 top** | 9 ft havuz | Önce en küçük numaraya değ, 9'u düşüren alır. |
| **Snooker** | 12 ft snooker | Bir kırmızı, bir renk. Serbest top dahil. |

Hepsi bilgisayara karşı (Çırak, Usta, Şampiyon), arkadaşınla online, aynı ekranda iki kişi ya da tek başına antrenman olarak oynanır.

| | |
|---|---|
| ![8 top](gorseller/sekiz-top.jpg) | ![Snooker](gorseller/snooker.jpg) |
| ![Üç bant sayısının tepeden izi](gorseller/uc-bant-iz.jpg) | ![Ana menü](gorseller/menu.jpg) |

## Normal ya da gerçekçi, yardımlı ya da yardımsız

![Oda ayarları: ad, oyun şekli ve çizgi boyu](gorseller/oda-ayarlari.jpg)

Her maçın başında adını yazar, nasıl oynayacağını seçersin. Aynı ekranda iki kişi oynarken iki ad da yazılır. Seçimlerin bir dahaki maça hazır gelir.

| Oyun şekli | Ne değişir |
|---|---|
| **Normal** | Yan falso nişanını bozmaz, oyun ıstakayı azıcık çevirip farkı kapatır. |
| **Gerçekçi** | Yan falso topu gerçekteki gibi ıstakanın baktığı yönden saptırır, payını sen verirsin. |

| Nişan yardımı | Ne görünür |
|---|---|
| **Yardımlı, kısa çizgi** | Topunun değeceği yer ve vurduğun topun ilk yönü. |
| **Yardımlı, uzun çizgi** | Vurduğun topun daha uzun yolu ve kendi topunun çarptıktan sonraki yönü. |
| **Yardımlı, tüm yol** | Bütün topların durana kadar gideceği yol. |
| **Yardımsız** | Çizgi ve kalınlık göstergesi yok, göz kararı. |

İkisi ayrı ayrı seçilir. Gerçekçi ve yardımlı oynarsan çizgi, falsonun saptırdığı yolu gösterir.

## Arkadaşınla online

![Online maç, solda sohbet penceresi](gorseller/online.jpg)

Üyelik, lobi, turnuva odası yok. İki kişi, bir kod.

1. Biriniz menüde **Online**'ı ve oyun türünü seçip **Oda kur**'a basar, adını yazıp oyun şeklini ve yardımı seçer. Bu seçimler ikinizde de aynı olur, kimse kendi ayarından fazlasını açamaz. Ekrana 6 karakterlik bir kod çıkar.
2. Kodu arkadaşına gönderir. O da **Online**'ı seçip **Odaya katıl**'a basar, adını ve kodu yazar.
3. İlk vuruş odayı kuranda. Maç bitince ikiniz de **Rövanş**'a basarsanız yeni maçta diğeri başlar.

Arkadaşın nişan alırken ıstakasını, vurduğu noktayı ve elindeki topu canlı görürsün, o sırada masaya istediğin açıdan bakabilirsin. Bağlantı koparsa oyun kendiliğinden yeniden bağlanır ve maç kaldığı yerden sürer. Biri .exe, diğeri tarayıcı sürümünü açabilir, yeter ki sürümler aynı olsun.

**Sohbet** ekranda durmaz. Mesaj gelince sol altta küçük bir bildirim çıkıp kaybolur, okunmamış sayısı sohbet düğmesinde kalır. <kbd>Enter</kbd> ya da düğme sohbeti açar, <kbd>Esc</kbd> kapatır.

Kod, iki bilgisayarın birbirini bulması için [PeerJS](https://peerjs.com)'in ücretsiz eşleştirme sunucusundan geçer. Vuruşlar ve mesajlar ise doğrudan iki bilgisayar arasında, şifreli gider, doğrudan yol bulunamazsa PeerJS'in aktarma sunucusu denenir. Doğrudan bağlantıda karşı taraf teknik olarak IP adresini görebilir, o yüzden kodu tanıdığın kişiye ver. Bazı mobil ve iş yeri ağları buna izin vermez, öyle olursa biriniz başka bir ağ denesin.

## Tuşlar

| Ne | Nasıl |
|---|---|
| **Vuruş** | <kbd>Ctrl</kbd> basılı, fareyi geri çek, ileri it. Sertliği farenin hızı belirler. <kbd>Ctrl</kbd> bırakılırsa iptal. |
| **Nişan** | Basılı tutup sürükle ya da hedefe tıkla |
| **İnce nişan** | <kbd>Shift</kbd> basılı, fareyi oynat. Sağda, hedef topun neresine değeceğin ve kalınlık görünür. |
| **Vuruş noktası (falso)** | <kbd>Ctrl</kbd> ve sol tuş basılı, fareyi oynat. Ya da <kbd>V</kbd> + fare, <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> |
| **Istaka eğimi** | <kbd>Q</kbd> <kbd>E</kbd>, masse ve zıplatma için |
| **Faresiz vuruş** | <kbd>Boşluk</kbd> basılı tut ve bırak. Ya da gücü ayarla, <kbd>Enter</kbd> (online maçta **Vur** düğmesi) |
| **Sohbet** | Online maçta <kbd>Enter</kbd> aç ve gönder, <kbd>Esc</kbd> kapat |
| **Kamera** | <kbd>C</kbd> değiştir, <kbd>T</kbd> tepeden, <kbd>Y</kbd> vurduktan sonra tepeden (aç, kapat), tekerlek yakınlaştır, sağ tuş basılı etrafa bak. Rakip oynarken de çalışır. |
| **Diğer** | <kbd>R</kbd> tekrar izle, <kbd>F</kbd> hızlandır, <kbd>Z</kbd> antrenmanda geri al, <kbd>Esc</kbd> menü |

Vuruş sana sert ya da yumuşak gelirse Ayarlar'da "Ctrl vuruş sertliği" var, her farenin hassasiyeti farklı. Tarayıcıda <kbd>Ctrl</kbd> + <kbd>W</kbd> sekmeyi kapatır, o yüzden Ctrl ile oynayacaksan Windows sürümü daha rahat.

## Neler gerçek

- **Fizik:** Top kayması, yuvarlanması, yan falsonun bantta açı değiştirmesi, çekme, takip, masse ve zıplatma ayrı ayrı hesaplanır. Yan falso topu ıstakanın yönünden saptırır. Oyun bunu ıstakayı azıcık çevirerek karşılar, istersen Gerçekçi oynayıp düzeltmeyi kendin yaparsın.
- **Rakip:** Hazır vuruş listesi kullanmaz. Aynı fizik motorunda vuruş deneyip seçer, sonra seviyesi kadar hata yapar.
- **Ses:** Kayıt dosyası yok. Topun boyuna, ağırlığına ve çarpma hızına göre o anda üretilir, tınısı gerçek kayıtların ölçümüyle ayarlandı.
- **Görüntü:** Toplarda ışın izlemeli yansıma, lambalardan yumuşak gölge, masa çevresinde bir salon. Yukarıdaki bütün kareler oyunun içinden.
- **Mekan:** Duvarda ince belli çayı ve üç bant toplarıyla Buluş Kıraathanesi levhası asılı. Oyunu açınca seni o karşılar, maçta sağ tuşla etrafa bakarken de görürsün.

![Salonun duvarında Buluş Kıraathanesi levhası](gorseller/levha.jpg)

## Carom3D ile ilgisi

Bu, Carom3D'nin devamı ya da resmi bir sürümü değil. Neoact ile bir bağı yok, onun kodu, görseli veya sesi kullanılmadı. Ortak olan bilardo sevgisi ve <kbd>Ctrl</kbd> tuşu.

Carom3D, Koreli bir öğrencinin okul projesi olarak başladı, 1999'da Neoact tarafından yayımlandı, 2007, 2009 ve 2010'da World Cyber Games'e girdi, resmi sunucuları 2013 sonunda kapandı ([Wikipedia](https://en.wikipedia.org/wiki/Carom3D)).

## Geliştirenler için

```
npm install
npm run dev      # http://localhost:5199
npm run build    # dist/index.html, tek dosya
npm run exe      # release/Istaka3D.exe, kurulumsuz tek dosya
```

TypeScript, Three.js (WebGL2), PeerJS (WebRTC), Vite ve Electron. Birimler SI.

- `src/physics`: masa ölçüleri, top hareketi, çarpışma, bant, cep ve ıstaka vuruşu. Masa hızı, bant canlılığı ve sürtünme `table.ts` içinde.
- `src/rules`: oyun kuralları ve puanlama.
- `src/ai`: bilgisayar rakip. Seviyeler `ai.ts` içindeki `LEVELS`.
- `src/render`: ışık, gölge, yansıma, masa, salon ve son işlemler. Grafik seviyeleri `gfx.ts` içindeki `Q`. Duvardaki levha `levha.ts` içinde, yazısı `SATIR` listesinde.
- `src/synth.ts`, `src/audio.ts`: vuruş seslerinin sentezi ve çalınması.
- `src/game.ts`, `src/main.ts`, `src/camera.ts`: maç akışı, arayüz, kamera.
- `src/net.ts`, `src/lobby.ts`: iki oyuncu arasında doğrudan bağlantı, oda, rövanş ve sohbet. Kendi PeerServer'ını kullanmak için tarayıcı konsolunda `localStorage['ist.peer'] = '{"host":"...","port":443,"path":"/","secure":true}'`.
- `electron/main.cjs`: Windows penceresi.

Kullanılan kütüphane ve yazı tiplerinin lisansları: [UCUNCU-TARAF.txt](UCUNCU-TARAF.txt).

Denemeler: `npx tsx tests/physics.ts` (sapma, çekme, masse, zıplatma), `tests/corner5.ts` (elmas sistemi), `tests/pockets.ts`, `tests/brk.ts`. Geliştirme sunucusu açıkken `node tests/match.cjs snooker cikti.png` bir maçı baştan sona oynatır, `node tests/ctrl.cjs cikti.png` fareyle vuruşu, `node tests/giris.cjs klasor` maça giriş ekranını, `node tests/bakis.cjs klasor` bakışı, vuruş noktasını, kalınlık göstergesini ve falso düzeltmesini dener. Online maç için önce `npx -p peer peerjs --port 9100 --host 127.0.0.1`, sonra `node tests/online.cjs klasor mac` (ya da `kopma`, `sohbet`, `hata`, `havuz`, `yardim`). `npx tsx tests/nisan.ts` falsonun nişanı ne kadar kaydırdığını ölçer. `npx tsx tests/sound.ts klasor` sesleri WAV olarak yazar.
