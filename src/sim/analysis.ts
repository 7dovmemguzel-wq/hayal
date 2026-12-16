/**
 * Maç sonu açıklaması: "Ne oldu, hangi gözlemler bunu destekliyor?"
 * Yalnızca motorun ürettiği istatistik ve olaylardan çıkarım yapar. Kesin nedensellik iddia etmez:
 * her gözlem kanıtını (sayılar) yanında taşır ve güven düzeyi belirtir.
 */
import { LINE, MENTALITY, PASSING, PRESSING, WIDTH } from './tactics';
import type { MatchResult, Side, TacticPreset } from './types';

export interface Observation {
  title: string;
  evidence: string;
  /** 'güçlü' yalnızca fark büyük ve birden fazla gösterge aynı yöndeyse */
  confidence: 'zayıf' | 'orta' | 'güçlü';
  tone: 'good' | 'bad' | 'neutral';
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

export function explainMatch(r: MatchResult, side: Side, startTactic: TacticPreset): Observation[] {
  const me = r.stats[side], op = r.stats[side === 0 ? 1 : 0];
  const obs: Observation[] = [];
  const gf = r.score[side], ga = r.score[side === 0 ? 1 : 0];

  // 1) Sonuç ile fırsat kalitesi
  const xgDiff = me.xg - op.xg;
  const resDiff = gf - ga;
  if (Math.abs(xgDiff) < 0.4) {
    obs.push({ title: 'Fırsat kalitesi dengeliydi', evidence: `Gol beklentisi ${me.xg.toFixed(2)} – ${op.xg.toFixed(2)}. Skoru belirleyen büyük ölçüde bitiricilik ve kaleci performansı oldu.`, confidence: 'orta', tone: 'neutral' });
  } else if (xgDiff > 0 && resDiff <= 0) {
    obs.push({ title: 'Daha iyi pozisyonlara girdiniz ama skora yansımadı', evidence: `xG ${me.xg.toFixed(2)} – ${op.xg.toFixed(2)}, skor ${gf}-${ga}. Bu farkın büyük kısmı şans payı olabilir; aynı oyunla tekrar oynanırsa sonuç sıklıkla lehinize döner.`, confidence: 'orta', tone: 'neutral' });
  } else if (xgDiff < 0 && resDiff >= 0) {
    obs.push({ title: 'Sonuç, üretilen fırsatlardan daha iyi', evidence: `xG ${me.xg.toFixed(2)} – ${op.xg.toFixed(2)}, skor ${gf}-${ga}. Rakip daha net pozisyon buldu; bu taktik tekrarlandığında aynı sonucu beklemek iyimser olur.`, confidence: 'orta', tone: 'bad' });
  } else {
    obs.push({ title: xgDiff > 0 ? 'Fırsat üstünlüğü sonuca yansıdı' : 'Rakip daha kaliteli fırsatlar yarattı', evidence: `xG ${me.xg.toFixed(2)} – ${op.xg.toFixed(2)}; şut ${me.shots}-${op.shots}, ceza sahası içi şut ${me.shotsByZone.box}-${op.shotsByZone.box}.`, confidence: Math.abs(xgDiff) > 1 ? 'güçlü' : 'orta', tone: xgDiff > 0 ? 'good' : 'bad' });
  }

  // 2) Şut seçimi
  if (me.shots >= 6) {
    const outside = pct(me.shotsByZone.outside, me.shots);
    if (outside >= 50) obs.push({ title: 'Şutların çoğu ceza sahası dışından', evidence: `${me.shots} şutun %${outside}'ı ceza sahası dışından; şut başına xG ${(me.xg / me.shots).toFixed(2)}. Rakip bloğu kapalıydı ya da oyuncular erken şut seçti.`, confidence: 'orta', tone: 'bad' });
  }

  // 3) Pres
  const press = startTactic.pressing;
  const regainDiff = me.regainsOppHalf - op.regainsOppHalf;
  const fitDiff = me.endFitness - op.endFitness;
  if (press === 'high') {
    obs.push({ title: `Yüksek pres: ${regainDiff >= 0 ? 'top kazandırdı' : 'beklenen kazanımı getirmedi'}`, evidence: `Rakip yarıda top kazanımı ${me.regainsOppHalf} (rakip ${op.regainsOppHalf}). Bedeli: maç sonu ortalama kondisyon %${Math.round(me.endFitness * 100)} (rakip %${Math.round(op.endFitness * 100)}). ${PRESSING.high.desc}`, confidence: Math.abs(regainDiff) > 8 ? 'orta' : 'zayıf', tone: regainDiff >= 0 ? 'good' : 'bad' });
  } else if (press === 'low' && op.possessionTicks > me.possessionTicks * 1.3) {
    obs.push({ title: 'Düşük pres rakibe topu bıraktı', evidence: `Topa sahip olma %${pct(me.possessionTicks, me.possessionTicks + op.possessionTicks)}. Rakip ${op.passes} pas denedi (%${pct(op.passesCompleted, op.passes)} isabet).`, confidence: 'orta', tone: 'neutral' });
  }
  if (fitDiff < -0.07) {
    obs.push({ title: 'Takım maçın sonunda belirgin şekilde yoruldu', evidence: `Sahadaki oyuncuların maç sonu ortalama kondisyonu %${Math.round(me.endFitness * 100)} (rakip %${Math.round(op.endFitness * 100)}). Yorgunluk hız ve ikili mücadeleleri, daha az ölçüde karar kalitesini düşürür.`, confidence: 'orta', tone: 'bad' });
  }

  // 4) Savunma hattı
  if (startTactic.line === 'high') {
    obs.push({ title: 'Yüksek savunma hattı', evidence: `Rakip ${op.offsides} kez ofsayta düştü. Rakibin net fırsatları (xG ≥ 0.3): ${op.bigChances}. ${LINE.high.desc}`, confidence: 'zayıf', tone: op.bigChances >= 2 ? 'bad' : 'good' });
  } else if (startTactic.line === 'deep' && op.shotsByZone.outside > op.shotsByZone.box) {
    obs.push({ title: 'Derin blok rakibi uzaktan şuta zorladı', evidence: `Rakibin ${op.shots} şutundan ${op.shotsByZone.outside}'i ceza sahası dışından.`, confidence: 'orta', tone: 'good' });
  }

  // 5) Pas stili
  const comp = pct(me.passesCompleted, me.passes);
  obs.push({ title: `Pas oyunu (${PASSING[startTactic.passing].label})`, evidence: `${me.passes} pas, %${comp} isabet, ${me.progressivePasses} ileri taşıyan pas. Kendi yarınızda ${op.regainsOppHalf} top kaybı.`, confidence: 'zayıf', tone: comp >= 80 ? 'good' : comp < 70 ? 'bad' : 'neutral' });

  // 6) Disiplin
  if (me.red > 0) obs.push({ title: 'Kırmızı kart dengeyi değiştirdi', evidence: `${me.red} oyuncu atıldı; eksik oynanan sürede rakip daha çok alan buldu.`, confidence: 'orta', tone: 'bad' });
  if (op.red > 0) obs.push({ title: 'Rakip eksik kaldı', evidence: `Rakipten ${op.red} kırmızı kart.`, confidence: 'orta', tone: 'good' });

  // 7) Rakip menajerin kararları
  const oppDecisions = r.decisions.filter((d) => d.side !== side);
  if (oppDecisions.length) obs.push({ title: 'Rakip teknik direktör müdahale etti', evidence: oppDecisions.map((d) => d.text).join(' '), confidence: 'güçlü', tone: 'neutral' });

  return obs;
}

export const CAVEAT = 'Tek bir maç kesin kanıt değildir. Bu gözlemler bu maçta olanları özetler; bir taktiğin gerçekten işe yarayıp yaramadığını görmek için "Taktik laboratuvarı" ile aynı koşullarda çok sayıda maç karşılaştırın.';

export function tacticLabel(t: TacticPreset): string[] {
  return [t.formation, MENTALITY[t.mentality].label, `Pres: ${PRESSING[t.pressing].label}`, `Hat: ${LINE[t.line].label}`, `Pas: ${PASSING[t.passing].label}`, `Genişlik: ${WIDTH[t.width].label}`];
}
