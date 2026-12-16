# PRODUCT — Hayal

**Çalışma adı:** Hayal — Teknik Direktör Defteri
**Tür:** Tek oyunculu, çevrimdışı çalışan futbol menajerlik oyunu (Mac öncelikli masaüstü).

## Hedef oyuncu
- Uzun kariyer oynayan, taktik ve kadro kurmayı seven menajerlik oyuncusu.
- Mevcut serilerde "neden kaybettim, taktiğim işe yaradı mı?" sorusuna cevap bulamayan, gereksiz tıklamadan yorulan oyuncu.

## Temel vaat
> Daha fazla anlamlı futbol kararı, daha az tekrar ve gereksiz tıklama.

## Kimlik: "Teknik Direktör Defteri"
Oyun, bir teknik direktörün çalışma defteri gibi davranır: her karar kayda geçer, her sonucun yanında **kanıtı** vardır,
ve oyuncu bir fikri maçta denemeden önce **laboratuvarda sınayabilir**.

## En önemli üç fark (öneri)
1. **Açıklanabilir taktik + Taktik Laboratuvarı.** Her talimatın motor üzerindeki etkisi tek bir tablodan okunur ve arayüzde
   aynı metinle gösterilir (`src/sim/tactics.ts`). Maç sonrası "Ne oldu?" bölümü yalnızca ölçülen verilerle konuşur ve güven
   düzeyi belirtir. Laboratuvar aynı iki kadroyu eşleştirilmiş seed'lerle iki taktikle oynatır: tek maçtan hüküm çıkarma
   yerine örneklemli karşılaştırma. *(Bu dilimde çalışıyor.)*
2. **Açık sözleşmeli insan ilişkileri.** Sözler kapsam, süre ve başarı koşuluyla kayıtlı nesnelerdir; oyuncunun haberi olmadan
   bağlayıcı söz doğmaz; ilerleme görünür; yeniden müzakere ve onarım yolu vardır. *(Tasarlandı, sonraki kilometre taşı.)*
3. **Gerçek yetki devri + zamana saygı.** Yardımcı antrenöre devredilen işler gerçekten aynı dünya kurallarıyla çalışır;
   oyuncu nerede duracağını seçer; önemsiz haberler özetlenir. *(Bu dilimde: değişiklik ve maç içi taktik devri, "sadece önemli
   anlar" izleme modu.)*

## İlk sürüm kapsamı (dikey dilim)
Bkz. `ROADMAP.md`. Kapsam dışı: fotogerçekçi 3D, tüm dünya ligleri, çok oyunculu ağ kodu, lisanslı gerçek veri, zorunlu bulut AI.

## Başarı ölçütü
Güzel görünen ekran sayısı değil; oyuncunun kararlarının anlamlı ve anlaşılır sonuç üretmesi ve tekrar oynamak istemesi.
