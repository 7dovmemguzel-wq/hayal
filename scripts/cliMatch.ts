/** Terminalden tek maç: npm run match -- [evId] [depId] [seed] */
import { simulateMatch } from '../src/sim/engine';
import { loadWorld, makeTeamSetup } from '../src/sim/setup';
import { planMatch } from '../src/sim/ai';
import { clubPlayers } from '../src/sim/setup';

const [homeId = 'club_kuzey', awayId = 'club_liman', seed = 'demo'] = process.argv.slice(2);
const world = loadWorld();
const hc = world.clubs.find((c) => c.id === homeId)!; const ac = world.clubs.find((c) => c.id === awayId)!;
const hp = planMatch(clubPlayers(world, hc), hc.identity, clubPlayers(world, ac), null, ac.identity.formation, true);
const ap = planMatch(clubPlayers(world, ac), ac.identity, clubPlayers(world, hc), hp.lineup, hp.tactic.formation, false);
const t0 = performance.now();
const r = simulateMatch({
  matchId: 'cli', seed,
  home: makeTeamSetup(world, homeId, hp.tactic, { lineup: hp.lineup }),
  away: makeTeamSetup(world, awayId, ap.tactic, { lineup: ap.lineup }),
  commands: [],
});
const ms = performance.now() - t0;
console.log(`${hc.name} ${r.score[0]} - ${r.score[1]} ${ac.name}  (${ms.toFixed(0)} ms, ${r.lastTick} sn)`);
for (const e of r.events.filter((e) => ['goal', 'red', 'yellow', 'penalty', 'sub', 'tactic', 'halftime', 'fulltime'].includes(e.type))) console.log(`${String(e.minute).padStart(3)}' ${e.text}`);
const s = r.stats;
const row = (k: string, a: unknown, b: unknown) => console.log(k.padEnd(18), String(a).padStart(8), String(b).padStart(8));
const tot = s[0].possessionTicks + s[1].possessionTicks;
row('Topa sahip olma', `${Math.round(s[0].possessionTicks / tot * 100)}%`, `${Math.round(s[1].possessionTicks / tot * 100)}%`);
for (const k of ['shots', 'onTarget', 'xg', 'passes', 'passesCompleted', 'tackles', 'regainsOppHalf', 'fouls', 'yellow', 'corners', 'offsides', 'distance', 'endFitness'] as const)
  row(k, typeof s[0][k] === 'number' ? (s[0][k] as number).toFixed(k === 'xg' || k === 'endFitness' ? 2 : 0) : '', (s[1][k] as number).toFixed(k === 'xg' || k === 'endFitness' ? 2 : 0));
console.log('YZ kararları:', r.decisions.map((d) => d.text));
