/** Toplu simülasyon ve özet istatistik yardımcıları (testler ve scripts/batch.ts kullanır). */
import { planMatch } from './ai';
import { simulateMatch } from './engine';
import { clubPlayers, loadWorld, makeTeamSetup } from './setup';
import type { MatchInput, MatchResult, TacticPreset } from './types';

export interface BatchRow { home: string; away: string; homeStr: number; awayStr: number; r: MatchResult }

/** Kulüp çiftleri arasında dönerek n maç oynatır (yapay zekâ taktikleri). */
export function runLeagueSample(n: number, seedBase: string): BatchRow[] {
  const world = loadWorld();
  const rows: BatchRow[] = [];
  const clubs = world.clubs;
  let k = 0;
  for (let i = 0; rows.length < n; i++) {
    for (let a = 0; a < clubs.length && rows.length < n; a++) for (let b = 0; b < clubs.length && rows.length < n; b++) {
      if (a === b) continue;
      const hc = clubs[a], ac = clubs[b];
      const hp = planMatch(clubPlayers(world, hc), hc.identity, clubPlayers(world, ac), null, ac.identity.formation, true);
      const ap = planMatch(clubPlayers(world, ac), ac.identity, clubPlayers(world, hc), hp.lineup, hp.tactic.formation, false);
      const r = simulateMatch({
        matchId: `b${k}`, seed: `${seedBase}-${i}-${k++}`,
        home: makeTeamSetup(world, hc.id, hp.tactic, { lineup: hp.lineup }),
        away: makeTeamSetup(world, ac.id, ap.tactic, { lineup: ap.lineup }), commands: [],
      });
      rows.push({ home: hc.id, away: ac.id, homeStr: hc.reputation, awayStr: ac.reputation, r });
    }
  }
  return rows;
}

/** Aynı iki takım, aynı seed listesi; yalnızca bir tarafın taktiği farklı. */
export function pairedTacticRun(homeId: string, awayId: string, tacA: TacticPreset, tacB: TacticPreset, seeds: string[]) {
  const world = loadWorld();
  const ac = world.clubs.find((c) => c.id === awayId)!;
  const run = (tac: TacticPreset) => seeds.map((s, i) => simulateMatch({
    matchId: `p${i}`, seed: s,
    home: makeTeamSetup(world, homeId, tac, { aiManager: false, autoSubs: true }),
    away: makeTeamSetup(world, awayId, ac.identity, { aiManager: false, autoSubs: true }), commands: [],
  }));
  return { a: run(tacA), b: run(tacB) };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

export function summarize(rows: BatchRow[]): string {
  const rs = rows.map((r) => r.r);
  const goals = rs.map((r) => r.score[0] + r.score[1]);
  const hw = rs.filter((r) => r.score[0] > r.score[1]).length, d = rs.filter((r) => r.score[0] === r.score[1]).length;
  const both = (f: (s: MatchResult['stats'][0]) => number) => mean(rs.flatMap((r) => [f(r.stats[0]), f(r.stats[1])]));
  const strongerWins = rows.filter((r) => r.homeStr !== r.awayStr).map((r) => {
    const strongHome = r.homeStr > r.awayStr; const [h, a] = r.r.score;
    return strongHome ? (h > a ? 1 : h === a ? 0.5 : 0) : (a > h ? 1 : a === h ? 0.5 : 0);
  });
  const dist: Record<number, number> = {};
  for (const g of goals) dist[Math.min(g, 8)] = (dist[Math.min(g, 8)] ?? 0) + 1;
  const pens = mean(rs.map((r) => r.events.filter((e) => e.type === 'penalty').length));
  const reds = mean(rs.map((r) => r.events.filter((e) => e.type === 'red').length));
  const lines = [
    `Maç: ${rs.length}`,
    `Gol/maç: ${mean(goals).toFixed(2)}  dağılım: ${JSON.stringify(dist)}`,
    `Ev/beraberlik/deplasman: ${(hw / rs.length * 100).toFixed(0)}% / ${(d / rs.length * 100).toFixed(0)}% / ${((rs.length - hw - d) / rs.length * 100).toFixed(0)}%`,
    `Güçlü takımın puan oranı (G=1, B=0.5): ${(mean(strongerWins) * 100).toFixed(0)}%`,
    `Takım başına şut: ${both((s) => s.shots).toFixed(1)}  isabet: ${both((s) => s.onTarget).toFixed(1)}  xG: ${both((s) => s.xg).toFixed(2)}  gol: ${both((s) => s.goals).toFixed(2)}`,
    `Sahiplik: ${both((s) => s.possessions).toFixed(0)}  şut/sahiplik: ${(both((s) => s.shots / Math.max(1, s.possessions)) * 100).toFixed(1)}%  pas/sahiplik: ${both((s) => s.passes / Math.max(1, s.possessions)).toFixed(1)}`,
    `Pas: ${both((s) => s.passes).toFixed(0)}  isabet %: ${(both((s) => s.passesCompleted / Math.max(1, s.passes)) * 100).toFixed(0)}`,
    `Top kapma: ${both((s) => s.tackles).toFixed(1)}  rakip yarıda kazanım: ${both((s) => s.regainsOppHalf).toFixed(1)}`,
    `Faul: ${both((s) => s.fouls).toFixed(1)}  sarı: ${both((s) => s.yellow).toFixed(2)}  kırmızı/maç: ${reds.toFixed(2)}  penaltı/maç: ${pens.toFixed(2)}`,
    `Korner: ${both((s) => s.corners).toFixed(1)}  ofsayt: ${both((s) => s.offsides).toFixed(1)}  koşu (km): ${(both((s) => s.distance) / 1000).toFixed(1)}  son kondisyon: ${both((s) => s.endFitness).toFixed(2)}`,
  ];
  return lines.join('\n');
}

export interface LabSummary { n: number; points: number; gf: number; ga: number; xgF: number; xgA: number; shotsF: number; shotsA: number; wins: number; draws: number; losses: number }

/**
 * Taktik laboratuvarı: aynı iki kadro, aynı seed listesi; yalnızca `side` tarafın taktiği değişir.
 * Eşleştirilmiş seed'ler sayesinde fark, rastgelelikten çok taktikten kaynaklanır (yine de örneklem sınırlıdır).
 */
export function tacticLab(input: Omit<MatchInput, 'seed' | 'matchId' | 'commands' | 'stopAt'>, side: 0 | 1, tactic: TacticPreset, n: number, seedBase: string): LabSummary {
  const s: LabSummary = { n, points: 0, gf: 0, ga: 0, xgF: 0, xgA: 0, shotsF: 0, shotsA: 0, wins: 0, draws: 0, losses: 0 };
  for (let i = 0; i < n; i++) {
    const home = side === 0 ? { ...input.home, tactic } : input.home;
    const away = side === 1 ? { ...input.away, tactic } : input.away;
    const r = simulateMatch({ matchId: `lab${i}`, seed: `${seedBase}-${i}`, home, away, commands: [] });
    const o = side === 0 ? 1 : 0;
    s.gf += r.score[side]; s.ga += r.score[o]; s.xgF += r.stats[side].xg; s.xgA += r.stats[o].xg;
    s.shotsF += r.stats[side].shots; s.shotsA += r.stats[o].shots;
    if (r.score[side] > r.score[o]) { s.wins++; s.points += 3; } else if (r.score[side] === r.score[o]) { s.draws++; s.points += 1; } else s.losses++;
  }
  return s;
}
