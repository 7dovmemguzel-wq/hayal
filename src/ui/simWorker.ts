/// <reference lib="webworker" />
/**
 * Simülasyon ayrı iş parçacığında koşar; arayüz donmaz.
 * Mesajlar: { id, type: 'sim', input } → MatchResult ; { id, type: 'lab', ... } → LabSummary ×2
 */
import { simulateMatch } from '../sim/engine';
import { tacticLab } from '../sim/batch';
import type { MatchInput, TacticPreset } from '../sim/types';

type Req =
  | { id: number; type: 'sim'; input: MatchInput }
  | { id: number; type: 'lab'; base: Omit<MatchInput, 'seed' | 'matchId' | 'commands' | 'stopAt'>; side: 0 | 1; tactics: TacticPreset[]; n: number; seed: string };

self.onmessage = (ev: MessageEvent<Req>) => {
  const m = ev.data;
  try {
    if (m.type === 'sim') {
      const t0 = performance.now();
      const r = simulateMatch(m.input);
      (self as unknown as Worker).postMessage({ id: m.id, ok: true, result: r, ms: performance.now() - t0 }, [r.frames.data.buffer]);
    } else {
      const out = m.tactics.map((t) => tacticLab(m.base, m.side, t, m.n, m.seed));
      (self as unknown as Worker).postMessage({ id: m.id, ok: true, result: out });
    }
  } catch (e) {
    (self as unknown as Worker).postMessage({ id: m.id, ok: false, error: String(e) });
  }
};
