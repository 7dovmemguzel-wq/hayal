# DESIGN — Mekanikler ve kararlar

## Maç motoru v0.1 (`src/sim/engine.ts`) — dürüst tanım
**Basit, saniye adımlı, konum tabanlı bir motordur.** Gelişmiş bir fizik/animasyon motoru değildir.
- Her simülasyon saniyesinde 22 oyuncunun hedef konumu formasyon + taktik + top konumundan hesaplanır, iki takım aynı anlık
  konumlardan hesaplanıp birlikte hareket ettirilir (sıra avantajı yok).
- Savunma: bölgesel yerleşim + kendi yarı alandaki tehlikeli rakibi kale tarafından karşılama + 1–3 baskıcı (ilk baskıcı topa,
  diğerleri en yakın pas seçeneklerinin hattına).
- Top sahibi kararları (kısa/uzun pas, ara pası, top sürme, orta, şut, uzun top) somut konumlardan puanlanır: pas mesafesi, pas
  hattına yakın rakipler, alıcının üzerindeki baskı, son üçte birdeki savunma kalabalığı, şut açısı/mesafesi/baskı/önündeki savunmacı.
  Seçim softmax ile; görüş ve yorgunluk karar keskinliğini etkiler.
- Sonuçlar nitelik + durum + seed'li RNG ile çözülür. Skor hiçbir zaman sonradan ayarlanmaz.
- Duran toplar (`takeRestart`, `corner`): penaltı, korner, doğrudan serbest vuruş — genişletilebilir tek giriş noktası.
- 2D gösterim, motorun her saniye kaydettiği karelerden (top, 22 oyuncu konumu, kondisyon) enterpolasyonla çizilir.

### Bilinen sınırlar
- Taç atışları yalnızca dışarı giden paslarda; sakatlık yok; devre arasında taraf değiştirme yok.
- Oyuncu zekâsı tek adımlı (kombinasyon planlamaz). Hava topu yalnızca orta/kornerde soyut düello.
- Ofsayt yalnızca ara paslarında, olasılıksal "zamanlama hatası" olarak.
- **Yüksek pres rakip yarıda daha fazla top kazanımı üretmiyor** (rakip uzun topa yöneliyor). Rakibin pas isabetini düşürüyor ve
  yoruyor, ama asıl ödülü eksik. Kalibrasyon görevi.

### Toplu simülasyon (112 maç, yapay zekâ taktikleri, `npm run batch -- 112`)
| Ölçüm | v0.1 | Geçici tasarım hedefi* |
|---|---|---|
| Gol/maç | 3.15 | 2.5–3.0 |
| Takım başına şut | 16.5 | 10–15 |
| İsabetli şut | 6.4 | 4–5 |
| Pas / isabet | 672 / %80 | 400–550 / %78–85 |
| Ev / beraberlik / deplasman | %37 / %29 / %34 | ~%45 / %25 / %30 |
| Korner | 2.7 | ~5 |
| Penaltı/maç | 0.46 | ~0.3 |
| Kırmızı/maç | 0.28 | ~0.1–0.2 |
| Koşu (takım, km) | 136.6 | ~105–115 |
*Hedefler bu turda kaynaklandırılmadı; büyük Avrupa liglerinin yaygın bilinen ortalamalarına yakın **geçici** değerlerdir. Kalibrasyon
sırasında kaynakla doğrulanmalı. Ev sahibi avantajı küçük bir çarpanla (%3) modellenir; örneklemde henüz belirgin değil.

### Taktik etkisi (eşleştirilmiş seed, 30 maç, Liman vs Liman)
Ölçüm betiği HANDOFF'ta. Gözlenen yönler: yüksek hat → daha çok ofsayt ama rakibe daha çok net fırsat; düşük pres → rakibe daha çok şut;
kısa pas → daha yüksek isabet; yüksek pres → rakip pas isabeti düşer + kondisyon bedeli. Bazı etkiler hâlâ fazla güçlü (yüksek hat).

## Taktik talimatları (`src/sim/tactics.ts`)
Az ama etkili: diziliş (5), anlayış, pres, savunma hattı, pas, genişlik (her biri 3 seviye). Her talimatın motor parametreleri ve
oyuncuya gösterilen açıklaması **aynı tabloda**. Kural: arayüzde yazmayan gizli etki yoktur.

## Bilinen ≠ gerçek
Rakip oyuncuları %55 bilgi düzeyinde **aralık** olarak gösterilir (`knowledge.ts`); aralık gerçek değeri içerir ama merkezi değildir.

## Yapay zekâ teknik direktör (`src/sim/ai.ts`)
Kulüp kimliğinden başlar; güç farkı, rakip forvet hızı ve rakip orta saha pas kalitesine göre gerekçeli uyarlama yapar.
Maç içinde: 60'+ geride → hücum + pres; 75'+ 1 önde → temkin + derin hat. Yardımcı antrenör değişiklikleri: kondisyon < %62 veya kartlı.

## Maç sonu açıklaması (`src/sim/analysis.ts`)
Gözlem = başlık + sayısal kanıt + güven (zayıf/orta/güçlü). Tek maçtan kesin hüküm vermez; laboratuvara yönlendirir.

## Sonraki mekanikler (tasarım notu, uygulanmadı)
- **Söz nesnesi:** `{id, playerId, kind: 'playingTime'|'signing'|..., metric, target, deadline, progress, state}`; yalnızca açık onayla.
- **Konuşma:** bağlam (son 5 maç dakikası, form, söz durumu, kişilik) → seçenekler; her seçeneğin olası etkisi kişiliğe göre aralık olarak.
- **Transfer:** bugünkü değer hesabı; ihtiyaç tablosu; menajer-kulüp-oyuncu üç taraflı çıkar.
