import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { simulateMatch } from '../src/sim/engine';
import { loadWorld, makeTeamSetup } from '../src/sim/setup';
import { FORMATION_IDS } from '../src/sim/tactics';
import { Rng } from '../src/sim/rng';
import type { TacticPreset } from '../src/sim/types';

// Özellik tabanlı testler (fast-check, MIT, yalnızca geliştirme bağımlılığı).
// Rastgele seed, kulüp eşleşmesi ve taktiklerle motorun DEĞİŞMEZLERİNİ dener.

const world = loadWorld();
const tacticArb: fc.Arbitrary<TacticPreset> = fc.record({
  formation: fc.constantFrom(...FORMATION_IDS),
  mentality: fc.constantFrom('defensive', 'balanced', 'attacking'),
  pressing: fc.constantFrom('low', 'mid', 'high'),
  line: fc.constantFrom('deep', 'normal', 'high'),
  passing: fc.constantFrom('short', 'mixed', 'direct'),
  width: fc.constantFrom('narrow', 'normal', 'wide'),
}) as fc.Arbitrary<TacticPreset>;

describe('Özellik tabanlı (fast-check)', () => {
  it('RNG: her seed için [0,1) ve fork belirlenimci', () => {
    fc.assert(fc.property(fc.string(), fc.string(), (seed, label) => {
      const a = new Rng(seed).fork(label), b = new Rng(seed).fork(label);
      for (let i = 0; i < 20; i++) { const v = a.next(); if (v !== b.next() || v < 0 || v >= 1) return false; }
      return true;
    }), { numRuns: 300 });
  });

  it('maç: herhangi bir seed/kulüp/taktik için skor, olaylar ve kayıtlar tutarlı', () => {
    fc.assert(fc.property(
      fc.string({ minLength: 1, maxLength: 12 }), fc.integer({ min: 0, max: 7 }), fc.integer({ min: 1, max: 7 }), tacticArb, tacticArb,
      (seed, hi, off, th, ta) => {
        const h = world.clubs[hi], a = world.clubs[(hi + off) % 8];
        const r = simulateMatch({ matchId: 'prop', seed, home: makeTeamSetup(world, h.id, th), away: makeTeamSetup(world, a.id, ta), commands: [] });
        const goals = [0, 1].map((s) => r.events.filter((e) => e.type === 'goal' && e.side === s).length);
        expect(goals).toEqual(r.score);
        expect(r.finished).toBe(true);
        for (const s of r.stats) {
          expect(s.shots).toBeGreaterThanOrEqual(s.onTarget);
          expect(s.onTarget).toBeGreaterThanOrEqual(s.goals);
          expect(s.passes).toBeGreaterThanOrEqual(s.passesCompleted);
          expect(Number.isFinite(s.xg)).toBe(true);
        }
        for (let i = 1; i < r.events.length; i++) expect(r.events[i].tick).toBeGreaterThanOrEqual(r.events[i - 1].tick);
        for (const v of r.frames.data) expect(Number.isFinite(v)).toBe(true);
        for (const p of r.players) { expect(p.rating).toBeGreaterThanOrEqual(3); expect(p.rating).toBeLessThanOrEqual(10); }
      }), { numRuns: 25 });
  }, 120_000);
});
