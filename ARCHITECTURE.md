# ARCHITECTURE

## Teknoloji kararı
- **TypeScript + Vite + Vitest**, arayüz için framework yok (vanilla DOM + Canvas 2D).
- Gerekçe: Mac'te Node kurulu (v24), tek komutla çalışır; simülasyon çekirdeği saf TS olduğu için hem tarayıcıda (Web Worker) hem
  Node'da (testler, toplu simülasyon, CLI) aynen çalışır. İleride Tauri veya Electron ile paketlenebilir; bu dilimde gerekmedi.
- React vb. eklenmedi: ekran sayısı az; arayüz büyüdüğünde (lig/transfer ekranları) yeniden değerlendirilecek (ADR-3).

## Katmanlar
```
src/sim/      Simülasyon çekirdeği (DOM yok, Math.random yok)
  rng.ts        Merkezi seed'li RNG (sfc32 + cyrb128), fork() ile bağımsız alt akışlar
  types.ts      Sabit kimlikli modeller: Player, Club, TacticPreset, Lineup, MatchInput, MatchResult, Frames
  tactics.ts    Formasyon slotları + talimat → motor parametresi tablosu (+ oyuncuya gösterilen açıklama)
  engine.ts     MatchSim: saniye adımlı motor; simulateMatch(input) saf fonksiyon
  setup.ts      Dünya yükleme, otomatik ilk 11, kadro doğrulama, takım gücü
  ai.ts         Rakip teknik direktör maç öncesi planı (gerekçeli)
  analysis.ts   Maç sonu gözlemleri
  knowledge.ts  Bilinen değer aralıkları (gerçek ≠ bilinen)
  batch.ts      Toplu simülasyon, eşleştirilmiş taktik koşusu, taktik laboratuvarı
src/data/world.json  8 kurgusal kulüp, 184 oyuncu (scripts/genWorld.ts ile deterministik üretilir; elle modlanabilir)
src/ui/       Sunum katmanı
  main.ts       Ekranlar ve durum
  pitch.ts      Canvas çizimi (yalnızca kayıtlı karelerden)
  simWorker.ts  Simülasyonu ana iş parçacığından ayırır
scripts/      genWorld, batch, cliMatch
tests/        Vitest
```

## Determinizm sözleşmesi
`simulateMatch({matchId, seed, home, away, commands})` aynı motor sürümüyle aynı sonucu üretir. Kullanıcının maç içi kararları
`MatchCommand` (tick, taraf, taktik/değişiklik) olarak kaydedilir; arayüz her müdahalede maçı baştan, komut listesiyle yeniden
simüle eder. Test: komut verilen andan önceki olaylar komutsuz koşuyla birebir aynıdır.

## Gerçek durum / bilinen / sunum ayrımı
- Gerçek: `World`, `MatchSim` iç durumu.
- Bilinen: `knowledge.ts` aralıkları (şimdilik rakip raporu).
- Sunum: `src/ui` — yalnızca `MatchResult` ve `World` okur, sonuç üretmez.

## Performans (ölçülen, bu konteyner: Linux x86_64, az çekirdek)
- Tek maç: ~150–350 ms (Node, `npm run match`); tarayıcı Worker'ında 240–400 ms (Chrome, aynı makine).
- 112 maçlık toplu koşu: ~23 sn. Mac'te ölçülmedi.

## Kayıt formatı (planlı)
Sürüm alanlı JSON, `.tmp`'ye yaz → fsync → yeniden adlandır (atomik), son 3 yedek. Bu dilimde yok.

## ADR özeti
- ADR-1: Saniye adımlı konum tabanlı motor (olay tabanlı "zar" motoru yerine) — taktiklerin konum üzerinden etki etmesi ve 2D
  gösterimin gerçek veriden beslenmesi için.
- ADR-2: Maç içi müdahale = komut listesi + yeniden simülasyon (durum serileştirme yerine) — determinizmi basitçe korur.
- ADR-3: Arayüz framework'ü yok (şimdilik).
- ADR-4: Dünya verisi JSON (modlanabilir); lisanslı veri ileride aynı şemaya adaptörle girer.
