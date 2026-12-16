# HANDOFF — Hesaplar arası devir

_Son güncelleme: 2026-12-16 · Yazan: ana hesap (Claude Opus 5.5) · Entegrasyon sorumlusu: ana hesap_

## Durum
- **Repo:** https://github.com/7dovmemguzel-wq/hayal (özel)
- **Branch:** `main`
- **Commit:** bu dosyayı içeren commit (`git log -1 --oneline` ile bak). Önceki: `e069919` (simülasyon çekirdeği).
- **Sürüm:** dikey dilim 0.1, motor `hayal-me-0.1`

## Çalışan özellikler (tarayıcıda uçtan uca denendi)
- 8 kurgusal kulüp, 184 oyuncu (`src/data/world.json`, `npm run gen:world` ile deterministik).
- Kulüp ve rakip seçimi, iç saha/deplasman.
- Kadro: mevkiye tıkla → oyuncu seç, rol uyumu yüzdesi, kadro doğrulama, otomatik ilk 11.
- Taktik: 5 diziliş + anlayış/pres/hat/pas/genişlik; her seçenek motorun ne yaptığını açıklar.
- Rakip raporu: YZ menajerin gerekçeli planı + oyuncu güçleri aralık olarak (bilinen ≠ gerçek).
- Yetki devri: yardımcı antrenör değişiklikleri ve maç içi taktik.
- 2D maç: gerçek konum kayıtlarından oynatma, 4–120× hız, sadece önemli anlar, anlık kondisyon, olay akışı.
- Devre arası ve her an müdahale (taktik + en fazla 5 değişiklik) — komut listesi + deterministik yeniden simülasyon.
- Sonuç: istatistik, oyuncu puanı, "Ne oldu?" gözlemleri (kanıt + güven), taktik laboratuvarı (eşleştirilmiş 2×30 maç).

## Çalıştırma
```bash
npm install
npm run dev          # http://localhost:5173
npm test             # 19 test
npm run typecheck
npm run batch -- 112
npm run match -- club_kuzey club_liman demo
npm run e2e          # dev sunucusu açıkken; Chrome gerekir
```

## Testler (2026-12-16, bu konteyner)
- `npm test`: **19/19 geçti** (~38 sn).
- `npm run typecheck`: geçti. `vite build`: geçti.
- `npm run e2e`: geçti, konsol hatası yok (Linux Chrome). **Mac'te çalıştırılmadı.**
- Başarısız test yok. Not: "yüksek pres" testi bilerek yalnızca rakip pas isabeti ve kondisyon bedelini doğruluyor (aşağıya bak).

## Bilinen sorunlar
1. **Kalibrasyon** (112 maç): 3.15 gol/maç, takım başına 16.5 şut, 672 pas, 2.7 korner, 136 km koşu — hedeflerin üstünde/altında. `DESIGN.md` tablosu.
2. **Yüksek pres** rakip yarıda daha fazla top kazanımı üretmiyor (rakip uzun topa yöneliyor). Ödül eksik.
3. **Yüksek savunma hattı** etkisi hâlâ sert (eşleştirilmiş koşuda rakibe belirgin şekilde çok şut).
4. Ev sahibi avantajı örneklemde görünmüyor (%37 ev galibiyeti).
5. Takım kalitesi/taktik farkı bazı eşleşmelerde aşırı skor üretebiliyor (örn. 5–0, 6–1); 112 maçta 8+ gol 2 kez.
6. Maç ekranında devre arası olay dakikası "46'" görünüyor (kozmetik).
7. Taç atışı, sakatlık, taraf değiştirme yok (bilinçli kapsam dışı, `DESIGN.md`).
8. Kayıt/yükleme, gün ilerletme, lig, transfer, oyuncu görüşmesi henüz yok.

## Önemli kararlar
- TypeScript + Vite + Vitest, arayüz framework'ü yok; simülasyon Web Worker'da (ARCHITECTURE.md ADR-1..4).
- Math.random yasak; tüm rastgelelik `src/sim/rng.ts` → `fork()` alt akışları.
- Maç içi müdahale = `MatchCommand` + baştan yeniden simülasyon (prefix değişmez; test var).
- Taktik etkileri tek tabloda (`src/sim/tactics.ts`), arayüz aynı metni gösterir.
- İstatistikleri güzel göstermek için sonradan düzeltme yapılmaz; kalibrasyon yalnızca davranış parametreleriyle.
- Hesap kotaları bu oturumdan görünmüyor; hesap değiştirme otomatik değil, kullanıcı yapar.

## Değiştirilen / eklenen dosyalar (bu oturum)
Hepsi yeni: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/sim/*`, `src/ui/*`, `src/data/world.json`,
`scripts/{genWorld,batch,cliMatch}.ts`, `tests/sim.test.ts`, `tests/e2e/smoke.mjs`, tüm `.md` belgeleri.

## Sıradaki tek somut görev (ana hesap)
**M1 — Motor kalibrasyonu ve pres ödülü** (`src/sim/engine.ts`, `src/sim/tactics.ts`, branch `feat/m1-calibration`).
Kabul: `npm run batch -- 224` ile gol/maç 2.5–3.0, şut 10–15, korner 4–6; eşleştirilmiş koşuda yüksek pres rakip yarıda en az
%15 daha fazla top kazanımı; tüm testler yeşil. R1 inceleme bulguları bu göreve girdi olur.

---

## Fable 5.2 (ikinci hesap) için — görev R1: bağımsız kod incelemesi (KOD DEĞİŞTİRME YOK)

Aşağıdaki promptu ikinci hesaba olduğu gibi kopyala:

```
Rolün: Hayal adlı futbol menajerlik oyununun BAĞIMSIZ kod inceleyicisisin. Bu görevde hiçbir kaynak dosyayı değiştirme.
Tek çıktın yeni bir dosya: docs/reviews/R1-engine.md (ve onu içeren tek bir commit, branch: review/r1-engine).

Repo: https://github.com/7dovmemguzel-wq/hayal (branch main). Önce README.md, DESIGN.md, ARCHITECTURE.md ve HANDOFF.md'yi oku.
Kurulum: npm install; npm test (19 test geçmeli); npm run batch -- 112; npm run match -- club_kuzey club_liman demo.

İncele (öncelik sırasıyla):
1. Maç kuralları: src/sim/engine.ts — foul() (~654), resolveShot() (~720), takeRestart() (~803), corner() (~837),
   clockControl() (~982). Kural ihlali, imkânsız durum (ör. sahada 11'den fazla oyuncu, kaleci olmadan oyun, aynı tick'te çift olay),
   uzatma/devre arası mantığı, kırmızı kart sonrası durum.
2. Seed ile tekrar üretilebilirlik: src/sim/rng.ts ve engine.ts'deki tüm RNG kullanımları. Math.random, Date, iterasyon sırası
   belirsizliği (Map/Set sırası dahil), kayan nokta toplama sırası, komut sıralaması (applyCommands ~857) ve worker/Node farkı.
   Devre arası komut testinin (tests/sim.test.ts) gerçekten neyi garanti ettiğini değerlendir.
3. Taktiklerin simülasyona gerçek etkisi: src/sim/tactics.ts tablosundaki HER parametrenin engine.ts'de nerede kullanıldığını
   eşleştir (kullanılmayan veya arayüz açıklamasıyla çelişen parametreleri listele). Eşleştirilmiş seed'le ölç:
   src/sim/batch.ts pairedTacticRun ile her talimat için en az 30 maç; tabloyu rapora koy.
4. Skor/olay tutarlılığı: MatchResult.score, events, stats ve players toplamları; asist/anahtar pas sayımı; isabetli şut ⊇ gol;
   possessions/regainsOppHalf/turnoversOwnHalf tanımlarının doğruluğu; frames (stride 69) düzeni ve rosterChanges.
5. Simetri: ev/deplasman (side 0/1) arasında, homeBoost (~185) dışında kalan asimetri var mı? Aynı takımı kendisiyle 60+ maç
   oynatıp ölç.

Kurallar:
- Her bulgu: başlık, önem (kritik/yüksek/orta/düşük), dosya:satır referansı, gözlem, neden önemli, önerilen düzeltme (kod yazmadan,
  tarif olarak), ve bulguyu doğrulayacak/çürütecek somut adım (komut veya test taslağı).
- Çalıştırmadığın testi çalıştırdım deme; her ölçümün komutunu ve çıktısını rapora koy.
- FM veya başka oyunların iç algoritmaları hakkında iddiada bulunma.
- Raporun sonunda: "Ana hesap için önerilen ilk 5 düzeltme" sıralı listesi.
- Bitince HANDOFF.md'yi DEĞİŞTİRME; raporun en üstüne commit hash'ini ve çalıştırdığın komutları yaz.
```

## Fable'a devredilebilecek bağımsız uygulama görevleri
Her biri ayrı branch; ana hesap birleştirir. **Yasak dosyalar** (ana hesabın aktif alanı): `src/sim/engine.ts`, `src/sim/tactics.ts`,
`src/ui/main.ts`. Bunlara dokunması gereken her şey öneri olarak raporlanır.

**F1 — Toplu simülasyon raporu** · branch `feat/f1-batch-report`
- Dosyalar: yeni `scripts/report.ts`, `tests/report.test.ts`. `src/sim/batch.ts` yalnızca import edilir.
- Yapılacak: `npm run report -- --n 224 --out reports/` → JSON + Markdown: dağılımlar (gol histogramı, şut, kart, korner, ev avantajı),
  her talimat için eşleştirilmiş seed matrisi (puan/xG farkı ve basit güven aralığı, örn. bootstrap).
- Kabul: aynı argümanlarla iki çalıştırma bayt bayt aynı JSON; test yeşil; çalışma süresi rapora yazılır.

**F2 — Dünya verisi şeması ve doğrulayıcı** · branch `feat/f2-world-schema`
- Dosyalar: yeni `src/data/schema.ts`, `scripts/validateWorld.ts`, `tests/world.test.ts`.
- Yapılacak: World/Club/Player için çalışma zamanı doğrulayıcı (bağımlılık eklemeden), benzersiz id, nitelik aralıkları 1–100,
  her kulüpte ≥2 kaleci ve ≥18 oyuncu, kulüp-oyuncu çapraz referansları. Modcular için hata mesajları Türkçe.
- Kabul: mevcut world.json geçer; bilerek bozulmuş 5 örnek anlamlı hatayla reddedilir.

**F3 — Maç ekranı kısayolları ve olay filtreleri** · branch `feat/f3-match-ui`
- Dosyalar: yeni `src/ui/matchControls.ts` (saf fonksiyonlar + DOM bağlama), `tests/matchControls.test.ts`.
- Yapılacak: Boşluk=duraklat, 1–4 hız, H=önemli anlar, olay akışında "goller/şutlar/kartlar/değişiklikler" filtresi.
- Kabul: `main.ts`'ye eklenmesi gereken tek fonksiyon çağrısı PR açıklamasında yazılı; birim testleri yeşil.

**F4 — i18n altyapısı** · branch `feat/f4-i18n`
- Dosyalar: yeni `src/ui/i18n/{index,tr,en}.ts`, `tests/i18n.test.ts`.
- Yapılacak: anahtar tabanlı sözlük, eksik anahtar testi, `tactics.ts` açıklamalarının nasıl taşınacağına dair öneri (taşıma yapmadan).
- Kabul: tr ve en anahtar kümeleri eşit; test yeşil.

Her görev için Fable'a gönderilecek prompt şablonu:
```
Hayal reposunda (https://github.com/7dovmemguzel-wq/hayal) HANDOFF.md içindeki <GÖREV ID> görevini uygula.
Yalnızca görevde listelenen dosyaları oluştur/değiştir; src/sim/engine.ts, src/sim/tactics.ts, src/ui/main.ts'ye dokunma.
Branch: <branch>. Bitince: npm test ve npm run typecheck çıktısını PR açıklamasına koy, kabul ölçütlerini tek tek işaretle,
main'e birleştirme yapma (entegrasyonu ana hesap yapar).
```
