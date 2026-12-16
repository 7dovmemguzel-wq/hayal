/**
 * Rakip teknik direktör: maç öncesi kadro + taktik seçimi.
 * Kulübün oyun kimliğinden başlar, rakibin gücüne ve kadro profiline göre AÇIKLANABİLİR uyarlamalar yapar.
 * Her uyarlama bir gerekçe metni üretir; arayüz bunu "rakip analizi" olarak gösterebilir.
 */
import { autoLineup, teamStrength } from './setup';
import type { Lineup, Player, TacticPreset } from './types';

export interface AiPlan { tactic: TacticPreset; lineup: Lineup; reasons: string[] }

function avg(players: Player[], ids: string[], k: keyof Player['attrs']): number {
  const m = new Map(players.map((p) => [p.id, p]));
  const v = ids.map((id) => m.get(id)?.attrs[k] ?? 50);
  return v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
}

export function planMatch(
  ownPlayers: Player[], identity: TacticPreset,
  oppPlayers: Player[], oppLineup: Lineup | null, oppFormation: TacticPreset['formation'], isHome: boolean,
): AiPlan {
  const tactic: TacticPreset = { ...identity };
  const reasons: string[] = [`Kulübün oyun kimliği: ${identity.formation}.`];
  const lineup = autoLineup(ownPlayers, tactic.formation);
  const own = teamStrength(ownPlayers, lineup, tactic.formation);
  const oLineup = oppLineup ?? autoLineup(oppPlayers, oppFormation);
  const opp = teamStrength(oppPlayers, oLineup, oppFormation);
  const gap = own - opp + (isHome ? 1.5 : -1.5);

  if (gap < -4) {
    if (tactic.mentality !== 'defensive') { tactic.mentality = tactic.mentality === 'attacking' ? 'balanced' : 'defensive'; }
    if (tactic.line === 'high') tactic.line = 'normal';
    reasons.push(`Rakip belirgin şekilde güçlü (fark ${gap.toFixed(1)}) → daha temkinli yaklaşım.`);
  } else if (gap > 4) {
    if (tactic.mentality === 'defensive') tactic.mentality = 'balanced';
    else tactic.mentality = 'attacking';
    reasons.push(`Kağıt üstünde üstünüz (fark +${gap.toFixed(1)}) → oyunu rakip yarıda oynamaya çalış.`);
  }

  // Rakip forvetler hızlıysa yüksek hat riskli
  const fwdIds = oLineup.slots.slice(-3);
  const oppPace = avg(oppPlayers, fwdIds, 'pace');
  const ownDefIds = lineup.slots.slice(1, 5);
  const ownDefPace = avg(ownPlayers, ownDefIds, 'pace');
  if (tactic.line === 'high' && oppPace - ownDefPace > 6) {
    tactic.line = 'normal';
    reasons.push(`Rakip hücum hattı savunmamızdan hızlı (${oppPace.toFixed(0)} / ${ownDefPace.toFixed(0)}) → savunma hattı geri çekildi.`);
  }
  // Rakip orta saha pasçıysa pres
  const oppMidPass = avg(oppPlayers, oLineup.slots.slice(5, 8), 'passing');
  if (oppMidPass < 52 && tactic.pressing !== 'high' && gap > -4) {
    tactic.pressing = 'high';
    reasons.push(`Rakip orta sahanın pas kalitesi düşük (${oppMidPass.toFixed(0)}) → yüksek pres.`);
  }
  const finalLineup = autoLineup(ownPlayers, tactic.formation);
  return { tactic, lineup: finalLineup, reasons };
}
