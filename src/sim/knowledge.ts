/**
 * Oyuncunun bildikleri ≠ gerçek durum.
 * Rakip oyuncular için nitelikler kesin değer yerine, bilgi düzeyine göre daralan bir aralık olarak gösterilir.
 * Aralık gerçek değeri her zaman içerir, ama merkezi gerçek değer değildir (seed'li sapma).
 */
import { overall } from './engine';
import { Rng } from './rng';
import type { AttrKey, Player } from './types';

export interface Range { lo: number; hi: number }

/** knowledge: 0 (hiç bilgi yok) – 1 (tam bilgi) */
export function attrRange(p: Player, key: AttrKey, knowledge: number, seed: string): Range {
  const truth = p.attrs[key];
  return rangeAround(truth, knowledge, `${seed}|${p.id}|${key}`);
}

export function overallRange(p: Player, knowledge: number, seed: string): Range {
  return rangeAround(Math.round(overall(p)), knowledge, `${seed}|${p.id}|ovr`);
}

function rangeAround(truth: number, knowledge: number, seed: string): Range {
  const width = Math.round((1 - Math.max(0, Math.min(1, knowledge))) * 24);
  if (width === 0) return { lo: truth, hi: truth };
  const r = new Rng(seed);
  const offset = Math.round(r.range(0, width)); // gerçek değer aralığın neresinde?
  const lo = Math.max(1, truth - offset), hi = Math.min(99, lo + width);
  return { lo, hi: Math.max(hi, truth) };
}
