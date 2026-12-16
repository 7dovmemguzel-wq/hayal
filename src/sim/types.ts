/**
 * Simülasyon çekirdeği veri modelleri. Arayüzden bağımsızdır; DOM'a dokunmaz.
 * Tüm varlıklar sabit kimlik (id) taşır: oyuncu, kulüp, maç, taktik.
 */

export type Role = 'GK' | 'CB' | 'FB' | 'DM' | 'CM' | 'AM' | 'W' | 'ST';
export const ROLES: Role[] = ['GK', 'CB', 'FB', 'DM', 'CM', 'AM', 'W', 'ST'];

/** 1–100 ölçeğinde nitelikler. */
export interface Attributes {
  pace: number;
  stamina: number;
  passing: number;
  vision: number;
  dribbling: number;
  finishing: number;
  tackling: number;
  positioning: number;
  heading: number;
  composure: number;
  workRate: number;
  aggression: number;
  goalkeeping: number;
}
export type AttrKey = keyof Attributes;

/** Sonraki sürümlerdeki ilişki/söz sistemleri için sabit kişilik. */
export interface Personality {
  ambition: number;       // 1–20
  temperament: number;    // 1–20 (yüksek = sakin)
  professionalism: number;// 1–20
  loyalty: number;        // 1–20
}

export interface Player {
  id: string;
  name: string;
  age: number;
  nationality: string;
  role: Role;              // doğal rol
  altRoles: Role[];        // oynayabildiği diğer roller
  foot: 'L' | 'R' | 'B';
  attrs: Attributes;
  personality: Personality;
  /** Maç öncesi durum (0–1). */
  fitness: number;
  morale: number;          // 0–1
  shirt: number;
}

export interface Club {
  id: string;
  name: string;
  short: string;           // 3 harf
  city: string;
  colors: { primary: string; secondary: string; text: string };
  reputation: number;      // 1–100
  /** Kulübün tercih ettiği oyun kimliği (yapay zekâ menajerin başlangıç eğilimi). */
  identity: TacticPreset;
  playerIds: string[];
}

export interface World {
  version: number;
  clubs: Club[];
  players: Record<string, Player>;
}

// ---------------- Taktik ----------------

export type FormationId = '4-4-2' | '4-3-3' | '4-2-3-1' | '3-5-2' | '5-3-2';

export type Mentality = 'defensive' | 'balanced' | 'attacking';
export type Pressing = 'low' | 'mid' | 'high';
export type LineHeight = 'deep' | 'normal' | 'high';
export type PassStyle = 'short' | 'mixed' | 'direct';
export type Width = 'narrow' | 'normal' | 'wide';

export interface TacticPreset {
  formation: FormationId;
  mentality: Mentality;
  pressing: Pressing;
  line: LineHeight;
  passing: PassStyle;
  width: Width;
}

/** Kadro: formasyon slotlarına yerleştirilmiş 11 oyuncu + yedekler. */
export interface Lineup {
  /** slots[i] = formasyonun i. slotundaki oyuncu id'si. Uzunluk 11. */
  slots: string[];
  bench: string[];
}

export interface TeamSetup {
  club: Club;
  players: Player[];   // kulübün bütün oyuncuları (yedekler dahil)
  lineup: Lineup;
  tactic: TacticPreset;
  /** true ise oyuncu değişikliklerine yardımcı antrenör karar verir. */
  autoSubs: boolean;
  /** true ise maç içi taktik ayarlarına yapay zekâ teknik direktör karar verir. */
  aiManager: boolean;
}

export type Side = 0 | 1; // 0 = ev sahibi, 1 = deplasman

export type MatchCommand =
  | { tick: number; side: Side; type: 'tactic'; tactic: TacticPreset }
  | { tick: number; side: Side; type: 'sub'; outId: string; inId: string };

export interface MatchInput {
  matchId: string;
  seed: string;
  home: TeamSetup;
  away: TeamSetup;
  commands: MatchCommand[];
  /** 'halftime' ise ilk yarı bitince durur (devre arası kararları için). Varsayılan: maç sonu. */
  stopAt?: 'halftime' | 'end';
}

export type MatchEventType =
  | 'kickoff' | 'goal' | 'shot' | 'save' | 'miss' | 'block' | 'woodwork'
  | 'foul' | 'yellow' | 'red' | 'corner' | 'offside' | 'penalty'
  | 'sub' | 'tactic' | 'halftime' | 'fulltime' | 'injury' | 'chance';

export interface MatchEvent {
  tick: number;          // simülasyon saniyesi (uzatmalar dahil, sürekli artar)
  half: 1 | 2;
  minute: number;        // saat dakikası (ilk yarıda 45'i geçebilir = uzatma)
  type: MatchEventType;
  side: Side;
  playerId?: string;
  otherId?: string;
  xg?: number;
  x?: number; y?: number;
  text: string;          // Türkçe kısa açıklama (sunum katmanı yine de yeniden üretebilir)
}

export interface TeamStats {
  goals: number;
  shots: number;
  onTarget: number;
  xg: number;
  possessionTicks: number;
  /** top sahipliği başlangıç sayısı (rakipten alınan her top = yeni sahiplik) */
  possessions: number;
  passes: number;
  passesCompleted: number;
  progressivePasses: number;
  tackles: number;
  regainsOppHalf: number;
  turnoversOwnHalf: number;
  fouls: number;
  yellow: number;
  red: number;
  corners: number;
  offsides: number;
  bigChances: number;
  /** metre */
  distance: number;
  /** maç sonu ortalama kondisyon (0–1), sahadaki oyuncular */
  endFitness: number;
  /** dakika aralığına göre koşu: [0-30, 30-60, 60-90] */
  distanceByThird: [number, number, number];
  shotsByZone: { box: number; outside: number };
  /** Topa sahip olunan dakikaların dağılımı için saha üçte birlerinde top süresi */
  territory: [number, number, number];
}

export interface PlayerMatchStats {
  playerId: string;
  side: Side;
  minutes: number;
  passes: number;
  passesCompleted: number;
  keyPasses: number;
  shots: number;
  goals: number;
  assists: number;
  tackles: number;
  interceptions: number;
  fouls: number;
  saves: number;
  xg: number;
  distance: number;
  endFitness: number;
  rating: number;
  yellow: number;
  red: boolean;
}

/** 2D gösterim için kare kaydı: her saniye 22 oyuncu + top konumu. */
export interface Frames {
  ticks: number;
  /** Her kare için: [topX, topY, sahip(0/1/-1), 22 oyuncu × (x,y), 22 oyuncu × kondisyon(0–1)]. Sahadan çıkan oyuncu: x=y=-1 */
  stride: number;
  data: Float32Array;
  /** Her karedeki oyuncu sırası: slot düzeni değişebileceği için kimlik listesi */
  playerOrder: string[][]; // [side0Ids(11), side1Ids(11)] ilk kare için; değişiklikler `rosterChanges`
  rosterChanges: { tick: number; side: Side; slot: number; playerId: string | null }[];
}

export interface MatchResult {
  matchId: string;
  seed: string;
  engineVersion: string;
  score: [number, number];
  events: MatchEvent[];
  stats: [TeamStats, TeamStats];
  players: PlayerMatchStats[];
  frames: Frames;
  finished: boolean;
  lastTick: number;
  /** ilk yarının bittiği simülasyon saniyesi (uzatma dahil) */
  halftimeTick: number | null;
  /** maç sırasında uygulanan son taktikler */
  finalTactics: [TacticPreset, TacticPreset];
  /** yapay zekâ menajerlerinin kararları ve gerekçeleri */
  decisions: { tick: number; side: Side; text: string }[];
}
