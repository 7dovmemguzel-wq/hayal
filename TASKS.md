# TASKS — Sıradaki sınırlı görevler

Kural: aynı dosyada iki hesap aynı anda çalışmaz. Her görev kendi branch'inde. Entegrasyon sorumlusu: **ana hesap (Opus 5.5)**.

| ID | Görev | Sahip | Branch | Dosya sınırı | Durum |
|---|---|---|---|---|---|
| R1 | Bağımsız kod incelemesi (kod değiştirmeden) | Fable 5.2 | `review/r1-engine` | yalnızca yeni `docs/reviews/R1-engine.md` | Hazır |
| F1 | Toplu simülasyon raporu aracı (JSON + markdown çıktı, eşleştirilmiş taktik matrisi) | Fable | `feat/f1-batch-report` | `scripts/report.ts`, `tests/report.test.ts` (yeni); `src/sim/batch.ts` **okunur, değiştirilmez** | Hazır |
| F2 | Dünya verisi doğrulayıcı + modlama şeması | Fable | `feat/f2-world-schema` | `src/data/schema.ts`, `scripts/validateWorld.ts`, `tests/world.test.ts` (yeni) | Hazır |
| F3 | Maç ekranı erişilebilirlik/kısayollar (Boşluk=duraklat, 1–4 hız) ve olay akışı filtreleri | Fable | `feat/f3-match-ui` | yalnızca `src/ui/match*.ts` (yeni) — `main.ts`'ye tek satırlık bağlama entegrasyon sırasında ana hesap ekler | Hazır |
| F4 | i18n altyapısı: arayüz metinlerini `src/ui/i18n/tr.ts`, `en.ts` sözlüğüne taşıma planı + ilk 30 anahtar | Fable | `feat/f4-i18n` | `src/ui/i18n/*` (yeni) | Hazır |
| M1 | Motor kalibrasyonu + pres ödülü | Opus | `feat/m1-calibration` | `src/sim/engine.ts`, `src/sim/tactics.ts` | Sırada |
| M2 | Gün ilerletme + kayıt/yükleme | Opus | `feat/m2-loop` | `src/sim/save.ts`, `src/sim/calendar.ts` (yeni) | Sırada |
