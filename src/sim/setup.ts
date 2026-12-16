/**
 * Kadro ve takım kurulumu yardımcıları: dünya verisinden kulüp/oyuncu okuma,
 * otomatik ilk 11 seçimi (yapay zekâ ve kullanıcıya öneri), kadro doğrulama.
 */
import worldJson from '../data/world.json';
import { overall } from './engine';
import { FORMATIONS, roleFit } from './tactics';
import type { Club, FormationId, Lineup, Player, TacticPreset, TeamSetup, World } from './types';

export function loadWorld(): World {
  // Her çağrıda derin kopya: oyun durumu kaynak veriyi değiştirmez.
  return structuredClone(worldJson as unknown as World);
}

export function clubPlayers(world: World, club: Club): Player[] {
  return club.playerIds.map((id) => world.players[id]);
}

/** Bir oyuncunun belirli slottaki beklenen değeri: genel güç × rol uyumu × kondisyon. */
export function slotValue(p: Player, slotRole: Player['role']): number {
  return overall(p) * roleFit(p.role, p.altRoles, slotRole) * (0.7 + 0.3 * p.fitness);
}

/**
 * Açgözlü ama sıralı en iyi 11: önce en kıt roller (KL, sonra stoper...) doldurulur.
 * Deterministiktir (eşitlikte id sırası).
 */
export function autoLineup(players: Player[], formation: FormationId, benchSize = 9): Lineup {
  const slots = FORMATIONS[formation];
  const order = slots.map((s, i) => i).sort((a, b) => scarcity(slots[a].role) - scarcity(slots[b].role));
  const used = new Set<string>();
  const result: string[] = new Array(11).fill('');
  const sortedPlayers = [...players].sort((a, b) => a.id.localeCompare(b.id));
  for (const i of order) {
    let best: Player | null = null; let bv = -1;
    for (const p of sortedPlayers) {
      if (used.has(p.id)) continue;
      const v = slotValue(p, slots[i].role);
      if (v > bv) { bv = v; best = p; }
    }
    if (best) { used.add(best.id); result[i] = best.id; }
  }
  const bench = sortedPlayers.filter((p) => !used.has(p.id))
    .sort((a, b) => overall(b) - overall(a) || a.id.localeCompare(b.id));
  // yedeklerde bir kaleci bulunsun
  const gk = bench.find((p) => p.role === 'GK');
  const rest = bench.filter((p) => p !== gk);
  const benchIds = [...(gk ? [gk.id] : []), ...rest.map((p) => p.id)].slice(0, benchSize);
  return { slots: result, bench: benchIds };
}

function scarcity(role: Player['role']): number {
  return { GK: 0, ST: 1, CB: 2, FB: 3, DM: 4, W: 5, AM: 6, CM: 7 }[role];
}

export interface LineupIssue { level: 'error' | 'warn'; text: string }

export function validateLineup(players: Player[], lineup: Lineup, formation: FormationId): LineupIssue[] {
  const issues: LineupIssue[] = [];
  const ids = new Set(players.map((p) => p.id));
  const byId = new Map(players.map((p) => [p.id, p]));
  if (lineup.slots.length !== 11 || lineup.slots.some((s) => !s)) issues.push({ level: 'error', text: 'İlk 11 tam değil.' });
  const all = [...lineup.slots, ...lineup.bench].filter(Boolean);
  if (new Set(all).size !== all.length) issues.push({ level: 'error', text: 'Aynı oyuncu birden fazla yerde.' });
  for (const id of all) if (!ids.has(id)) issues.push({ level: 'error', text: `Kulüpte olmayan oyuncu: ${id}` });
  if (lineup.bench.length > 9) issues.push({ level: 'error', text: 'En fazla 9 yedek.' });
  const slots = FORMATIONS[formation];
  lineup.slots.forEach((id, i) => {
    const p = byId.get(id); if (!p) return;
    const f = roleFit(p.role, p.altRoles, slots[i].role);
    if (slots[i].role === 'GK' && p.role !== 'GK') issues.push({ level: 'error', text: `${p.name} kaleci değil.` });
    else if (f < 0.8) issues.push({ level: 'warn', text: `${p.name} ${slots[i].label} rolünde verimsiz (%${Math.round(f * 100)}).` });
    if (p.fitness < 0.7) issues.push({ level: 'warn', text: `${p.name} yorgun (%${Math.round(p.fitness * 100)}).` });
  });
  return issues;
}

export function makeTeamSetup(world: World, clubId: string, tactic: TacticPreset, opts: Partial<Pick<TeamSetup, 'lineup' | 'autoSubs' | 'aiManager'>> = {}): TeamSetup {
  const club = world.clubs.find((c) => c.id === clubId);
  if (!club) throw new Error(`Kulüp yok: ${clubId}`);
  const players = clubPlayers(world, club);
  return {
    club, players, tactic: { ...tactic },
    lineup: opts.lineup ?? autoLineup(players, tactic.formation),
    autoSubs: opts.autoSubs ?? true,
    aiManager: opts.aiManager ?? true,
  };
}

export function teamStrength(players: Player[], lineup: Lineup, formation: FormationId): number {
  const byId = new Map(players.map((p) => [p.id, p]));
  const slots = FORMATIONS[formation];
  let s = 0;
  lineup.slots.forEach((id, i) => { const p = byId.get(id); if (p) s += slotValue(p, slots[i].role); });
  return s / 11;
}
