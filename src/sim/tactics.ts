import type { FormationId, LineHeight, Mentality, PassStyle, Pressing, Role, TacticPreset, Width } from './types';

/**
 * Formasyon slotları. depth: 0 = kendi kale çizgisi, 1 = rakip kale çizgisi (savunma şekli).
 * lat: 0 = takımın solu, 1 = takımın sağı.
 */
export interface Slot { role: Role; depth: number; lat: number; label: string }

export const FORMATIONS: Record<FormationId, Slot[]> = {
  '4-4-2': [
    { role: 'GK', depth: 0.03, lat: 0.5, label: 'KL' },
    { role: 'FB', depth: 0.22, lat: 0.1, label: 'SLB' },
    { role: 'CB', depth: 0.2, lat: 0.37, label: 'STP' },
    { role: 'CB', depth: 0.2, lat: 0.63, label: 'STP' },
    { role: 'FB', depth: 0.22, lat: 0.9, label: 'SĞB' },
    { role: 'W', depth: 0.45, lat: 0.1, label: 'SLK' },
    { role: 'CM', depth: 0.42, lat: 0.38, label: 'MO' },
    { role: 'CM', depth: 0.42, lat: 0.62, label: 'MO' },
    { role: 'W', depth: 0.45, lat: 0.9, label: 'SĞK' },
    { role: 'ST', depth: 0.62, lat: 0.4, label: 'FV' },
    { role: 'ST', depth: 0.62, lat: 0.6, label: 'FV' },
  ],
  '4-3-3': [
    { role: 'GK', depth: 0.03, lat: 0.5, label: 'KL' },
    { role: 'FB', depth: 0.22, lat: 0.1, label: 'SLB' },
    { role: 'CB', depth: 0.2, lat: 0.37, label: 'STP' },
    { role: 'CB', depth: 0.2, lat: 0.63, label: 'STP' },
    { role: 'FB', depth: 0.22, lat: 0.9, label: 'SĞB' },
    { role: 'DM', depth: 0.34, lat: 0.5, label: 'DOS' },
    { role: 'CM', depth: 0.45, lat: 0.32, label: 'MO' },
    { role: 'CM', depth: 0.45, lat: 0.68, label: 'MO' },
    { role: 'W', depth: 0.64, lat: 0.12, label: 'SLA' },
    { role: 'ST', depth: 0.68, lat: 0.5, label: 'FV' },
    { role: 'W', depth: 0.64, lat: 0.88, label: 'SĞA' },
  ],
  '4-2-3-1': [
    { role: 'GK', depth: 0.03, lat: 0.5, label: 'KL' },
    { role: 'FB', depth: 0.22, lat: 0.1, label: 'SLB' },
    { role: 'CB', depth: 0.2, lat: 0.37, label: 'STP' },
    { role: 'CB', depth: 0.2, lat: 0.63, label: 'STP' },
    { role: 'FB', depth: 0.22, lat: 0.9, label: 'SĞB' },
    { role: 'DM', depth: 0.35, lat: 0.4, label: 'DOS' },
    { role: 'DM', depth: 0.35, lat: 0.6, label: 'DOS' },
    { role: 'W', depth: 0.55, lat: 0.13, label: 'SLK' },
    { role: 'AM', depth: 0.55, lat: 0.5, label: 'OOS' },
    { role: 'W', depth: 0.55, lat: 0.87, label: 'SĞK' },
    { role: 'ST', depth: 0.68, lat: 0.5, label: 'FV' },
  ],
  '3-5-2': [
    { role: 'GK', depth: 0.03, lat: 0.5, label: 'KL' },
    { role: 'CB', depth: 0.2, lat: 0.28, label: 'STP' },
    { role: 'CB', depth: 0.18, lat: 0.5, label: 'STP' },
    { role: 'CB', depth: 0.2, lat: 0.72, label: 'STP' },
    { role: 'FB', depth: 0.38, lat: 0.06, label: 'SLKB' },
    { role: 'DM', depth: 0.36, lat: 0.5, label: 'DOS' },
    { role: 'CM', depth: 0.45, lat: 0.32, label: 'MO' },
    { role: 'CM', depth: 0.45, lat: 0.68, label: 'MO' },
    { role: 'FB', depth: 0.38, lat: 0.94, label: 'SĞKB' },
    { role: 'ST', depth: 0.64, lat: 0.4, label: 'FV' },
    { role: 'ST', depth: 0.64, lat: 0.6, label: 'FV' },
  ],
  '5-3-2': [
    { role: 'GK', depth: 0.03, lat: 0.5, label: 'KL' },
    { role: 'FB', depth: 0.24, lat: 0.06, label: 'SLKB' },
    { role: 'CB', depth: 0.19, lat: 0.3, label: 'STP' },
    { role: 'CB', depth: 0.17, lat: 0.5, label: 'STP' },
    { role: 'CB', depth: 0.19, lat: 0.7, label: 'STP' },
    { role: 'FB', depth: 0.24, lat: 0.94, label: 'SĞKB' },
    { role: 'CM', depth: 0.4, lat: 0.3, label: 'MO' },
    { role: 'DM', depth: 0.36, lat: 0.5, label: 'DOS' },
    { role: 'CM', depth: 0.4, lat: 0.7, label: 'MO' },
    { role: 'ST', depth: 0.6, lat: 0.4, label: 'FV' },
    { role: 'ST', depth: 0.6, lat: 0.6, label: 'FV' },
  ],
};

export const FORMATION_IDS = Object.keys(FORMATIONS) as FormationId[];

/**
 * Taktik talimatlarının motor parametrelerine AÇIK eşlemesi.
 * Bu tablo hem motorun kullandığı tek kaynak hem de arayüzün açıklama kaynağıdır.
 * Değerler geçici tasarım ayarlarıdır; toplu simülasyonla kalibre edilir.
 */
export const MENTALITY = {
  defensive: { push: -0.05, risk: -0.15, shootRange: 22, label: 'Temkinli', desc: 'Takım daha geride durur, riskli ileri paslardan kaçınır, uzaktan şut azdır. Kontraya karşı daha güvenli, ama hücumda daha az oyuncu olur.' },
  balanced: { push: 0, risk: 0, shootRange: 25, label: 'Dengeli', desc: 'Varsayılan yerleşim ve risk.' },
  attacking: { push: 0.06, risk: 0.15, shootRange: 28, label: 'Hücumcu', desc: 'Bloklar ileri çıkar, ileri pas ve şut daha sık denenir. Top kayıplarında arkada daha fazla boşluk kalır.' },
} satisfies Record<Mentality, unknown>;

export const PRESSING = {
  low: { triggerDepth: 0.38, radius: 7, pressers: 1, fatigue: 0.85, intensity: 0.8, label: 'Düşük', desc: 'Yalnızca kendi yarı alanında, topa en yakın oyuncu baskı yapar. Yorgunluk az, rakip rahat pas yapar.' },
  mid: { triggerDepth: 0.6, radius: 11, pressers: 2, fatigue: 1.0, intensity: 1.0, label: 'Orta', desc: 'Orta sahadan itibaren iki oyuncu baskı yapar.' },
  high: { triggerDepth: 1.0, radius: 15, pressers: 3, fatigue: 1.28, intensity: 1.25, label: 'Yüksek', desc: 'Sahanın her yerinde üç oyuncu baskıya çıkar. Rakip yarıda top kazanma şansı artar; oyuncular belirgin biçimde daha hızlı yorulur ve faul riski artar.' },
} satisfies Record<Pressing, unknown>;

export const LINE = {
  deep: { depth: 0.13, offsideTrap: 0.0, label: 'Derin', desc: 'Savunma kaleye yakın. Arkaya atılan toplara karşı güvenli, ama rakibe orta sahada alan kalır.' },
  normal: { depth: 0.2, offsideTrap: 0.25, label: 'Normal', desc: 'Varsayılan savunma hattı.' },
  high: { depth: 0.3, offsideTrap: 0.55, label: 'Yüksek', desc: 'Savunma önde, blok kısa. Ofsayt sık yakalanır ama hızlı forvetler arkaya koşarsa büyük fırsat doğar.' },
} satisfies Record<LineHeight, unknown>;

export const PASSING = {
  short: { prefLen: 16, longPenalty: 0.5, cooldown: 2, label: 'Kısa', desc: 'Kısa ve güvenli pas. Topa sahip olma artar, ilerleme yavaşlar.' },
  mixed: { prefLen: 24, longPenalty: 0.25, cooldown: 2, label: 'Karışık', desc: 'Varsayılan pas mesafesi.' },
  direct: { prefLen: 36, longPenalty: 0.0, cooldown: 1, label: 'Direkt', desc: 'Uzun ve hızlı ileri paslar. Ceza sahasına daha çabuk ulaşılır ama top daha sık kaybedilir.' },
} satisfies Record<PassStyle, unknown>;

export const WIDTH = {
  narrow: { scale: 0.72, cross: 0.6, label: 'Dar', desc: 'Oyuncular merkezde toplanır; merkez kalabalık, kanatlar boş kalır, orta az yapılır.' },
  normal: { scale: 0.9, cross: 1.0, label: 'Normal', desc: 'Varsayılan genişlik.' },
  wide: { scale: 1.05, cross: 1.5, label: 'Geniş', desc: 'Kanatlar kullanılır, rakip savunma açılır, orta daha sık yapılır.' },
} satisfies Record<Width, unknown>;

export const DEFAULT_TACTIC: TacticPreset = {
  formation: '4-4-2', mentality: 'balanced', pressing: 'mid', line: 'normal', passing: 'mixed', width: 'normal',
};

/** Rol uygunluğu: oyuncu bu slotta ne kadar verimli (0.6–1). */
const ROLE_NEIGHBOURS: Record<Role, Role[]> = {
  GK: [],
  CB: ['DM', 'FB'],
  FB: ['CB', 'W'],
  DM: ['CM', 'CB'],
  CM: ['DM', 'AM'],
  AM: ['CM', 'W', 'ST'],
  W: ['AM', 'FB', 'ST'],
  ST: ['AM', 'W'],
};

export function roleFit(natural: Role, alt: Role[], slot: Role): number {
  if (natural === slot) return 1;
  if (alt.includes(slot)) return 0.94;
  if (natural === 'GK' || slot === 'GK') return 0.3;
  if (ROLE_NEIGHBOURS[natural].includes(slot)) return 0.85;
  return 0.7;
}

export function describeTactic(t: TacticPreset): string {
  return `${t.formation} · ${MENTALITY[t.mentality].label} · Pres ${PRESSING[t.pressing].label} · Hat ${LINE[t.line].label} · Pas ${PASSING[t.passing].label} · Genişlik ${WIDTH[t.width].label}`;
}
