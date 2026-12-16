import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/rng';
import { MatchSim, simulateMatch } from '../src/sim/engine';
import { autoLineup, clubPlayers, loadWorld, makeTeamSetup, validateLineup } from '../src/sim/setup';
import { planMatch } from '../src/sim/ai';
import { pairedTacticRun, runLeagueSample } from '../src/sim/batch';
import { FORMATION_IDS } from '../src/sim/tactics';
import type { MatchInput, MatchResult } from '../src/sim/types';

const world = loadWorld();

function input(seed: string, extra: Partial<MatchInput> = {}): MatchInput {
  const h = world.clubs[0], a = world.clubs[1];
  return {
    matchId: 'm1', seed,
    home: makeTeamSetup(world, h.id, h.identity),
    away: makeTeamSetup(world, a.id, a.identity),
    commands: [], ...extra,
  };
}

function digest(r: MatchResult): string {
  let h = 0;
  for (let i = 0; i < r.frames.data.length; i += 7) h = (h * 31 + Math.round(r.frames.data[i] * 100)) | 0;
  return JSON.stringify({ s: r.score, e: r.events.map((e) => [e.tick, e.type, e.playerId]), st: r.stats, h });
}

describe('RNG', () => {
  it('aynı seed aynı diziyi üretir, fork bağımsızdır', () => {
    const a = new Rng('x'), b = new Rng('x');
    const sa = Array.from({ length: 50 }, () => a.next()), sb = Array.from({ length: 50 }, () => b.next());
    expect(sa).toEqual(sb);
    const f1 = new Rng('x').fork('a'); const f2 = new Rng('x').fork('a');
    expect(f1.next()).toBe(f2.next());
    expect(new Rng('x').fork('a').next()).not.toBe(new Rng('x').fork('b').next());
    for (const v of sa) expect(v >= 0 && v < 1).toBe(true);
  });
});

describe('Kadro', () => {
  it('her kulüp ve formasyon için otomatik ilk 11 geçerli', () => {
    for (const c of world.clubs) for (const f of FORMATION_IDS) {
      const ps = clubPlayers(world, c);
      const lu = autoLineup(ps, f);
      const errs = validateLineup(ps, lu, f).filter((i) => i.level === 'error');
      expect(errs, `${c.id} ${f}`).toEqual([]);
      expect(new Set(lu.slots).size).toBe(11);
    }
  });
  it('geçersiz kadroyu yakalar', () => {
    const ps = clubPlayers(world, world.clubs[0]);
    const lu = autoLineup(ps, '4-4-2');
    const bad = { slots: [lu.slots[1], ...lu.slots.slice(1)], bench: lu.bench };
    expect(validateLineup(ps, bad, '4-4-2').some((i) => i.level === 'error')).toBe(true);
  });
  it('oyuncu kimlikleri benzersiz ve her oyuncu tek kulüpte', () => {
    const seen = new Set<string>();
    for (const c of world.clubs) for (const id of c.playerIds) { expect(seen.has(id)).toBe(false); seen.add(id); }
    expect(seen.size).toBe(Object.keys(world.players).length);
  });
});

describe('Maç motoru', () => {
  const r = simulateMatch(input('seed-1'));

  it('aynı seed + komutlar = birebir aynı maç', () => {
    expect(digest(simulateMatch(input('seed-1')))).toBe(digest(r));
  });
  it('farklı seed farklı maç üretir', () => {
    expect(digest(simulateMatch(input('seed-2')))).not.toBe(digest(r));
  });
  it('skor gol olaylarıyla ve istatistiklerle tutarlı', () => {
    const goals = [0, 1].map((s) => r.events.filter((e) => e.type === 'goal' && e.side === s).length);
    expect(goals).toEqual(r.score);
    expect([r.stats[0].goals, r.stats[1].goals]).toEqual(r.score);
    const scorers = r.players.reduce((a, p) => a + p.goals, 0);
    expect(scorers).toBe(r.score[0] + r.score[1]);
    for (const s of r.stats) {
      expect(s.onTarget).toBeGreaterThanOrEqual(s.goals);
      expect(s.shots).toBeGreaterThanOrEqual(s.onTarget);
      expect(s.passes).toBeGreaterThanOrEqual(s.passesCompleted);
    }
  });
  it('olay zamanları artan sırada, maç bitti, devre arası var', () => {
    for (let i = 1; i < r.events.length; i++) expect(r.events[i].tick).toBeGreaterThanOrEqual(r.events[i - 1].tick);
    expect(r.finished).toBe(true);
    expect(r.events.filter((e) => e.type === 'halftime')).toHaveLength(1);
    expect(r.events.at(-1)!.type).toBe('fulltime');
    expect(r.lastTick).toBeGreaterThan(5400);
    expect(r.lastTick).toBeLessThan(5400 + 900);
  });
  it('konum kayıtlarında NaN yok, saha içinde', () => {
    expect(r.frames.data.length).toBe(r.frames.ticks * r.frames.stride);
    for (let i = 0; i < r.frames.data.length; i++) {
      const v = r.frames.data[i];
      expect(Number.isFinite(v)).toBe(true);
    }
    for (let t = 0; t < r.frames.ticks; t++) {
      const o = t * r.frames.stride;
      expect(r.frames.data[o]).toBeGreaterThanOrEqual(0); expect(r.frames.data[o]).toBeLessThanOrEqual(105);
      expect(r.frames.data[o + 1]).toBeGreaterThanOrEqual(0); expect(r.frames.data[o + 1]).toBeLessThanOrEqual(68);
    }
  });
  it('oyuncu dakikaları ve kondisyon geçerli aralıkta', () => {
    for (const p of r.players) {
      expect(p.minutes).toBeGreaterThanOrEqual(0); expect(p.minutes).toBeLessThanOrEqual(110);
      expect(p.endFitness).toBeGreaterThan(0); expect(p.endFitness).toBeLessThanOrEqual(1);
      expect(p.rating).toBeGreaterThanOrEqual(3); expect(p.rating).toBeLessThanOrEqual(10);
    }
  });
  it('devre arasında durup komutla devam etmek, ilk yarıyı değiştirmez ve tekrar üretilebilir', () => {
    const first = simulateMatch({ ...input('seed-ht'), stopAt: 'halftime' });
    expect(first.finished).toBe(false);
    expect(first.halftimeTick).not.toBeNull();
    const ht = first.halftimeTick!;
    const cmd = { tick: ht, side: 0 as const, type: 'tactic' as const, tactic: { ...world.clubs[0].identity, mentality: 'defensive' as const, pressing: 'low' as const } };
    const full1 = simulateMatch({ ...input('seed-ht'), commands: [cmd] });
    const full2 = simulateMatch({ ...input('seed-ht'), commands: [cmd] });
    const noCmd = simulateMatch(input('seed-ht'));
    expect(digest(full1)).toBe(digest(full2));
    const firstHalf = (x: MatchResult) => JSON.stringify(x.events.filter((e) => e.tick < ht).map((e) => [e.tick, e.type, e.playerId]));
    expect(firstHalf(full1)).toBe(firstHalf(first));
    expect(firstHalf(noCmd)).toBe(firstHalf(first));
    expect(full1.finalTactics[0].pressing).toBe('low');
  });
  it('oyuncu değişikliği: en fazla 5, giren oyuncu yedekten gelir', () => {
    const inp = input('seed-sub');
    const outId = inp.home.lineup.slots[9], inId = inp.home.lineup.bench[3];
    const res = simulateMatch({ ...inp, commands: [{ tick: 3000, side: 0, type: 'sub', outId, inId }] });
    const sub = res.events.find((e) => e.type === 'sub' && e.playerId === inId);
    expect(sub).toBeTruthy();
    for (const s of [0, 1]) expect(res.events.filter((e) => e.type === 'sub' && e.side === s).length).toBeLessThanOrEqual(5);
  });
  it('kırmızı kart gören oyuncu sahadan çıkar (konum -1)', () => {
    // kırmızı kart görülen bir maç bul
    for (let i = 0; i < 40; i++) {
      const sim = new MatchSim(input(`red-${i}`));
      const res = sim.run();
      const red = res.events.find((e) => e.type === 'red');
      if (!red) continue;
      const ch = res.frames.rosterChanges.find((c) => c.playerId === null && c.tick === red.tick)!;
      expect(ch).toBeTruthy();
      const idx = (ch.tick + 2) * res.frames.stride + 3 + (ch.side * 11 + ch.slot) * 2;
      if (ch.tick + 2 < res.frames.ticks) expect(res.frames.data[idx]).toBe(-1);
      return;
    }
  });
});

describe('Yapay zekâ menajer', () => {
  it('maç öncesi plan geçerli kadro ve gerekçe üretir', () => {
    for (const c of world.clubs) {
      const o = world.clubs.find((x) => x.id !== c.id)!;
      const plan = planMatch(clubPlayers(world, c), c.identity, clubPlayers(world, o), null, o.identity.formation, true);
      expect(validateLineup(clubPlayers(world, c), plan.lineup, plan.tactic.formation).filter((i) => i.level === 'error')).toEqual([]);
      expect(plan.reasons.length).toBeGreaterThan(0);
    }
  });
});

describe('Toplu simülasyon (geçici tasarım hedefleri)', () => {
  const rows = runLeagueSample(56, 'test-batch');
  const rs = rows.map((r) => r.r);
  it('bozuk değer yok, ortalamalar geniş güvenli aralıkta', () => {
    const goals = rs.reduce((a, r) => a + r.score[0] + r.score[1], 0) / rs.length;
    expect(goals).toBeGreaterThan(1.5);
    expect(goals).toBeLessThan(6);
    for (const r of rs) for (const s of r.stats) {
      expect(Number.isFinite(s.xg)).toBe(true);
      expect(s.possessionTicks).toBeGreaterThan(0);
    }
  });
  it('güçlü takım her zaman kazanmaz ama daha sık kazanır', () => {
    const decided = rows.filter((r) => r.homeStr !== r.awayStr);
    const strongWin = decided.filter((r) => (r.homeStr > r.awayStr ? r.r.score[0] > r.r.score[1] : r.r.score[1] > r.r.score[0])).length;
    const strongLose = decided.filter((r) => (r.homeStr > r.awayStr ? r.r.score[0] < r.r.score[1] : r.r.score[1] < r.r.score[0])).length;
    expect(strongWin).toBeGreaterThan(strongLose);
    expect(strongLose + decided.filter((r) => r.r.score[0] === r.r.score[1]).length).toBeGreaterThan(0);
  });
});

describe('Taktik etkisi (eşleştirilmiş seed)', () => {
  const seeds = Array.from({ length: 24 }, (_, i) => `pair-${i}`);
  const base = world.clubs[1].identity;
  it('yüksek pres, düşük prese göre rakibin pas isabetini düşürür ve kendi takımını daha çok yorar', () => {
    const { a, b } = pairedTacticRun('club_liman', 'club_bozkir', { ...base, pressing: 'high' }, { ...base, pressing: 'low' }, seeds);
    const oppAcc = (rs: MatchResult[]) => rs.reduce((x, r) => x + r.stats[1].passesCompleted, 0) / rs.reduce((x, r) => x + r.stats[1].passes, 0);
    const fit = (rs: MatchResult[]) => rs.reduce((x, r) => x + r.stats[0].endFitness, 0) / rs.length;
    expect(oppAcc(a)).toBeLessThan(oppAcc(b));
    expect(fit(a)).toBeLessThan(fit(b) - 0.02);
    // BİLİNEN EKSİK: yüksek pres şu an rakip yarıda daha fazla top kazanımı ÜRETMİYOR (rakip uzun topa yöneliyor).
    // Bu test bu davranışı bilerek doğrulamıyor; HANDOFF.md > Bilinen sorunlar.
  });
  it('kısa pas, direkt oyuna göre daha yüksek pas isabeti üretir', () => {
    const { a, b } = pairedTacticRun('club_liman', 'club_bozkir', { ...base, passing: 'short' }, { ...base, passing: 'direct' }, seeds);
    const acc = (rs: MatchResult[]) => rs.reduce((x, r) => x + r.stats[0].passesCompleted, 0) / rs.reduce((x, r) => x + r.stats[0].passes, 0);
    expect(acc(a)).toBeGreaterThan(acc(b));
  });
  it('yüksek savunma hattı rakibe daha çok ofsayt yaptırır', () => {
    const { a, b } = pairedTacticRun('club_liman', 'club_bozkir', { ...base, line: 'high' }, { ...base, line: 'deep' }, seeds);
    const off = (rs: MatchResult[]) => rs.reduce((x, r) => x + r.stats[1].offsides, 0);
    expect(off(a)).toBeGreaterThan(off(b));
  });
});
