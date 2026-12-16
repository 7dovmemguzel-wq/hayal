# Hayal — Teknik Direktör Defteri

Özgün, çevrimdışı çalışan bir futbol menajerlik oyunu. Bütün kulüpler, oyuncular ve görseller kurgusaldır.
Şu anki sürüm: **dikey dilim 0.1** — iki kulüp arasında kadro → taktik → 2D maç → sonuç döngüsü.

## Kurulum (Mac)
Gerekli: Node.js 20+ (`node -v`). Homebrew ile: `brew install node`.
```bash
git clone https://github.com/7dovmemguzel-wq/hayal.git
cd hayal
npm install
npm run dev
```
Tarayıcıda **http://localhost:5173** adresini aç.

## Nasıl oynanır
1. **Kulüp:** önce kendi kulübüne, sonra rakibe tıkla. "Ev sahibi biziz" kutusunu seç/kaldır. *Hazırlığa geç.*
2. **Hazırlık:**
   - *Diziliş* sahasında bir mevkiye tıkla, sonra soldaki listeden oyuncu seç (parantezdeki yüzde = o mevkideki verimi).
     "Yardımcı antrenör önersin" en iyi 11'i kurar.
   - *Taktik:* diziliş + 5 talimat. Her seçeneğin altında motorun ne yaptığı yazar; gizli etki yoktur.
   - *Rakip raporu:* rakibin beklenen planı ve gerekçeleri; oyuncu güçleri gözlemci **aralığı** olarak.
   - *Yetki devri:* değişiklikleri ve/veya maç içi taktik ayarlarını yardımcı antrenöre bırakabilirsin.
3. **Maç:** 2D saha motorun gerçek konum kayıtlarını oynatır. Hız 4×–120×, "Sadece önemli anlar", "Taktik / değişiklik"
   (her an duraklatıp müdahale), "Sona atla". Devre arasında otomatik durur.
4. **Sonuç:** istatistikler, oyuncu puanları, **"Ne oldu?"** (kanıtlı gözlemler + güven düzeyi) ve **Taktik laboratuvarı**:
   aynı iki kadroyu 30 farklı seed'le başlangıç taktiğinle ve bir alternatifle oynatıp karşılaştırır.

## Doğrulama
```bash
npm test            # Vitest: 19 test (determinizm, skor/olay tutarlılığı, devre arası komutları, kadro, YZ, taktik etkisi)
npm run typecheck   # TypeScript
npm run batch -- 112   # toplu simülasyon dağılımları
npm run match -- club_kuzey club_liman myseed   # terminalde tek maç
npm run e2e         # (önce npm run dev) tarayıcıda uçtan uca duman testi; Chrome gerekir
npm run gen:world   # src/data/world.json'u deterministik olarak yeniden üretir
```

## Belgeler
`PRODUCT.md` · `RESEARCH.md` · `DESIGN.md` · `ARCHITECTURE.md` · `ROADMAP.md` · `TASKS.md` · `HANDOFF.md`
