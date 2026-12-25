# Istaka 3D

Üç boyutlu bilardo oyunu: üç bant, tek bant, serbest, dört top, 8 top, 9 top ve snooker. Tarayıcıda ve Windows'ta aynı kod çalışır, internet gerekmez.

## İndir

- Windows: [Istaka3D.exe](https://github.com/sadumqn/istaka3d/releases/latest/download/Istaka3D.exe) (kurulumsuz tek dosya, 103 MB). Dosya imzasız olduğu için Windows uyarırsa "Ek bilgi", sonra "Yine de çalıştır".
- Tarayıcı: [Istaka3D.html](https://github.com/sadumqn/istaka3d/releases/latest/download/Istaka3D.html) (1 MB, indirip çift tıkla)

## Kaynaktan çalıştırma

```
npm install
npm run dev      # http://localhost:5199
npm run build    # dist/index.html, tek dosya, çift tıklayınca tarayıcıda açılır
npm run exe      # release/Istaka3D.exe, kurulumsuz tek dosya
```

## Vuruş

Ctrl basılıyken fareyi geri çekip ileri itmek vurur, sertliği farenin hızı belirler. Shift ince nişan, V falso. Diğer tuşlar oyundaki yardım ekranında.

## Kod düzeni

- `src/physics`: masa ölçüleri, top hareketi, çarpışma, bant, cep ve ıstaka vuruşu. Birimler SI.
- `src/rules`: oyun kuralları ve puanlama.
- `src/ai`: bilgisayar rakip. Vuruşları aynı fizik motorunda deneyip seçer, sonra seviyesine göre insan hatası ekler.
- `src/render`: ışık, gölge, yansıma, masa, salon ve son işlemler.
- `src/game.ts`, `src/main.ts`, `src/camera.ts`, `src/audio.ts`: maç akışı, arayüz, kamera, ses.
- `src/synth.ts`: vuruş seslerinin sentezi. Tınılar gerçek kayıtların ölçümlerine göre ayarlandı, kayıt dosyası kullanılmaz.
- `electron/main.cjs`: Windows penceresi.

## Ayar yapılacak yerler

- Masa hızı, bant canlılığı, sürtünme: `src/physics/table.ts`
- Rakip seviyeleri: `src/ai/ai.ts` içindeki `LEVELS`
- Grafik seviyeleri: `src/render/gfx.ts` içindeki `Q`

## Denemeler

`npx tsx tests/physics.ts` (sapma, çekme, masse, zıplatma), `tests/corner5.ts` (elmas sistemi), `tests/pockets.ts`, `tests/brk.ts`. `node tests/match.cjs snooker cikti.png` geliştirme sunucusu açıkken bir maçı baştan sona oynatır, `node tests/ctrl.cjs cikti.png` fareyle vuruşu dener. `npx tsx tests/sound.ts klasor` sesleri WAV olarak yazar.
