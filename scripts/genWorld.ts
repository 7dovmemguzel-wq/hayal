/**
 * Özgün dünya üreticisi: 8 kurgusal kulüp ve kadroları.
 * Deterministiktir (sabit seed). Çıktı: src/data/world.json — elle düzenlenebilir / modlanabilir.
 * Çalıştır: npm run gen:world
 */
import { writeFileSync } from 'node:fs';
import { Rng } from '../src/sim/rng';
import type { Attributes, Club, Player, Role, TacticPreset, World } from '../src/sim/types';

const SEED = 'hayal-world-v1';
const rng = new Rng(SEED);

const FIRST = ['Arda', 'Berk', 'Cem', 'Deniz', 'Emre', 'Ferit', 'Gökay', 'Hakan', 'İlker', 'Kaan', 'Levent', 'Mert', 'Nazım', 'Oğuz', 'Polat', 'Rüzgar', 'Selim', 'Tolga', 'Umut', 'Volkan', 'Yiğit', 'Zafer', 'Alp', 'Barış', 'Cenk', 'Doruk', 'Erdem', 'Fırat', 'Görkem', 'Harun', 'Ilgaz', 'Kerem', 'Koray', 'Metin', 'Onur', 'Ozan', 'Sarp', 'Taylan', 'Ufuk', 'Yaman', 'Batu', 'Çağan', 'Eren', 'Halil', 'Kutay', 'Serkan', 'Tuna', 'Yusuf'];
const FOREIGN_FIRST = ['Mateo', 'Luca', 'Jonas', 'Nikola', 'Kofi', 'Rafael', 'Tomás', 'Viktor', 'Elias', 'Sami', 'Idrissa', 'Mikael', 'Andrés', 'Bruno', 'Dario', 'Lars'];
const LAST = ['Akdağ', 'Balcı', 'Çakır', 'Demirtaş', 'Erkoç', 'Fidan', 'Gürsoy', 'Hancı', 'Işıklar', 'Kalkan', 'Kılınç', 'Korkmaz', 'Mutlu', 'Nalbant', 'Ocak', 'Örs', 'Pehlivan', 'Sarıkaya', 'Şahinler', 'Tekin', 'Uslu', 'Varol', 'Yalçın', 'Yazgan', 'Zorlu', 'Aksoy', 'Bulut', 'Coşkun', 'Doğan', 'Eraslan', 'Gündüz', 'Kaplan', 'Karaca', 'Oral', 'Sezer', 'Tunç', 'Yörük', 'Ateş', 'Bozkurt', 'Özkan'];
const FOREIGN_LAST = ['Varga', 'Mensah', 'Lindqvist', 'Moreau', 'Petrović', 'Okafor', 'Silva', 'Novak', 'Haugen', 'Costa', 'Diallo', 'Kowalski', 'Ruiz', 'Bianchi'];
const NATIONS = ['Macaristan', 'Gana', 'İsveç', 'Fransa', 'Sırbistan', 'Nijerya', 'Brezilya', 'Çekya', 'Norveç', 'Portekiz', 'Senegal', 'Polonya', 'Uruguay', 'İtalya'];

interface ClubSeed { id: string; name: string; short: string; city: string; colors: Club['colors']; reputation: number; identity: TacticPreset }

const CLUBS: ClubSeed[] = [
  { id: 'club_kuzey', name: 'Kuzeyrüzgâr SK', short: 'KRZ', city: 'Kıyıkent', colors: { primary: '#1f4e9c', secondary: '#ffffff', text: '#ffffff' }, reputation: 78, identity: { formation: '4-3-3', mentality: 'attacking', pressing: 'high', line: 'high', passing: 'short', width: 'wide' } },
  { id: 'club_liman', name: 'Liman Gücü', short: 'LMG', city: 'Eskiliman', colors: { primary: '#c0392b', secondary: '#1b1b1b', text: '#ffffff' }, reputation: 74, identity: { formation: '4-2-3-1', mentality: 'balanced', pressing: 'mid', line: 'normal', passing: 'mixed', width: 'normal' } },
  { id: 'club_bozkir', name: 'Bozkır FK', short: 'BZK', city: 'Ovacık', colors: { primary: '#d4a017', secondary: '#3b2f1e', text: '#1b1b1b' }, reputation: 66, identity: { formation: '4-4-2', mentality: 'balanced', pressing: 'mid', line: 'normal', passing: 'direct', width: 'wide' } },
  { id: 'club_demirkapi', name: 'Demirkapı Spor', short: 'DMK', city: 'Demirkapı', colors: { primary: '#4a4a4a', secondary: '#f39c12', text: '#ffffff' }, reputation: 70, identity: { formation: '5-3-2', mentality: 'defensive', pressing: 'low', line: 'deep', passing: 'direct', width: 'narrow' } },
  { id: 'club_yesilvadi', name: 'Yeşilvadi', short: 'YVD', city: 'Yeşilvadi', colors: { primary: '#1e8449', secondary: '#f4f1de', text: '#ffffff' }, reputation: 63, identity: { formation: '4-3-3', mentality: 'balanced', pressing: 'mid', line: 'normal', passing: 'short', width: 'normal' } },
  { id: 'club_kartal', name: 'Kartaltepe Gençlik', short: 'KTG', city: 'Kartaltepe', colors: { primary: '#6c3483', secondary: '#f7dc6f', text: '#ffffff' }, reputation: 58, identity: { formation: '4-2-3-1', mentality: 'attacking', pressing: 'high', line: 'normal', passing: 'mixed', width: 'wide' } },
  { id: 'club_mavikoy', name: 'Mavikoy Denizspor', short: 'MVK', city: 'Mavikoy', colors: { primary: '#2e86c1', secondary: '#f8f9f9', text: '#ffffff' }, reputation: 61, identity: { formation: '3-5-2', mentality: 'balanced', pressing: 'mid', line: 'high', passing: 'mixed', width: 'wide' } },
  { id: 'club_cinar', name: 'Çınaraltı Belediye', short: 'ÇNR', city: 'Çınaraltı', colors: { primary: '#a04000', secondary: '#fdebd0', text: '#ffffff' }, reputation: 55, identity: { formation: '4-4-2', mentality: 'defensive', pressing: 'low', line: 'deep', passing: 'direct', width: 'normal' } },
];

/** Rol başına nitelik ağırlıkları (ortalama etrafında hangi nitelikler öne çıkar). */
const ROLE_PROFILE: Record<Role, Partial<Record<keyof Attributes, number>>> = {
  GK: { goalkeeping: 18, positioning: 8, composure: 5, passing: -8, finishing: -35, dribbling: -25, pace: -12, heading: -10, tackling: -30 },
  CB: { tackling: 12, positioning: 10, heading: 12, finishing: -22, dribbling: -12, vision: -8, goalkeeping: -45 },
  FB: { pace: 8, stamina: 8, tackling: 5, finishing: -16, heading: -5, goalkeeping: -45 },
  DM: { tackling: 8, positioning: 8, passing: 4, workRate: 6, finishing: -12, goalkeeping: -45 },
  CM: { passing: 8, vision: 6, stamina: 5, workRate: 4, finishing: -6, goalkeeping: -45 },
  AM: { vision: 10, passing: 8, dribbling: 8, tackling: -14, heading: -8, goalkeeping: -45 },
  W: { pace: 12, dribbling: 10, stamina: 2, tackling: -12, heading: -10, goalkeeping: -45 },
  ST: { finishing: 14, composure: 6, heading: 4, pace: 4, tackling: -18, goalkeeping: -45 },
};

const ALT: Record<Role, Role[][]> = {
  GK: [[]], CB: [['DM'], ['FB'], []], FB: [['W'], ['CB'], []], DM: [['CM'], ['CB'], []],
  CM: [['DM'], ['AM'], []], AM: [['CM'], ['W'], ['ST']], W: [['AM'], ['FB'], ['ST']], ST: [['AM'], ['W'], []],
};

const SQUAD_TEMPLATE: Role[] = ['GK', 'GK', 'CB', 'CB', 'CB', 'CB', 'FB', 'FB', 'FB', 'DM', 'DM', 'CM', 'CM', 'CM', 'AM', 'W', 'W', 'W', 'ST', 'ST', 'ST', 'CB', 'CM'];

const clamp = (v: number) => Math.max(15, Math.min(96, Math.round(v)));

function makePlayer(clubIdx: number, idx: number, role: Role, level: number, usedNames: Set<string>): Player {
  const foreign = rng.chance(0.22);
  let name = '';
  for (let tries = 0; tries < 50; tries++) {
    name = foreign ? `${rng.pick(FOREIGN_FIRST)} ${rng.pick(FOREIGN_LAST)}` : `${rng.pick(FIRST)} ${rng.pick(LAST)}`;
    if (!usedNames.has(name)) break;
  }
  usedNames.add(name);
  const age = rng.int(18, 34);
  // Yaşa bağlı form: 26–30 zirve
  const agePeak = age < 22 ? -6 + (age - 18) * 1.2 : age > 30 ? -(age - 30) * 1.5 : 0;
  const quality = level + agePeak + rng.normal(0, 5);
  const prof = ROLE_PROFILE[role];
  const keys: (keyof Attributes)[] = ['pace', 'stamina', 'passing', 'vision', 'dribbling', 'finishing', 'tackling', 'positioning', 'heading', 'composure', 'workRate', 'aggression', 'goalkeeping'];
  const attrs = {} as Attributes;
  for (const k of keys) {
    let base = quality + (prof[k] ?? 0) + rng.normal(0, 7);
    if (k === 'pace' && age > 29) base -= (age - 29) * 1.5;
    if (k === 'aggression') base = 50 + rng.normal(0, 15);
    attrs[k] = clamp(base);
  }
  if (role !== 'GK') attrs.goalkeeping = Math.min(attrs.goalkeeping, 25);
  return {
    id: `p_${String(clubIdx + 1).padStart(2, '0')}_${String(idx + 1).padStart(2, '0')}`,
    name,
    age,
    nationality: foreign ? rng.pick(NATIONS) : 'Türkiye',
    role,
    altRoles: rng.pick(ALT[role]),
    foot: rng.chance(0.25) ? 'L' : rng.chance(0.1) ? 'B' : 'R',
    attrs,
    personality: {
      ambition: rng.int(4, 20), temperament: rng.int(3, 20), professionalism: rng.int(4, 20), loyalty: rng.int(3, 20),
    },
    fitness: 1,
    morale: 0.6 + rng.range(-0.1, 0.15),
    shirt: 0,
  };
}

function build(): World {
  const clubs: Club[] = [];
  const players: Record<string, Player> = {};
  const usedNames = new Set<string>();
  CLUBS.forEach((c, ci) => {
    const level = 54 + (c.reputation - 50) * 0.4; // itibar ↔ ortalama kalite
    const ids: string[] = [];
    let shirt = 1;
    SQUAD_TEMPLATE.forEach((role, i) => {
      const p = makePlayer(ci, i, role, level, usedNames);
      p.shirt = role === 'GK' && shirt > 1 ? 12 + i : shirt++;
      players[p.id] = p;
      ids.push(p.id);
    });
    // forma numaralarını benzersiz ve okunur yap
    const sorted = ids.map((id) => players[id]);
    let n = 1;
    for (const p of sorted) p.shirt = n++;
    clubs.push({ ...c, playerIds: ids });
  });
  return { version: 1, clubs, players };
}

const world = build();
writeFileSync(new URL('../src/data/world.json', import.meta.url), JSON.stringify(world, null, 1));
console.log(`Dünya üretildi: ${world.clubs.length} kulüp, ${Object.keys(world.players).length} oyuncu (seed=${SEED})`);
