/**
 * Hayal maç motoru v0.1 — saniye adımlı, konum tabanlı, olay üreten basit motor.
 *
 * NE YAPAR:
 *  - Her saniye 22 oyuncunun hedef konumunu formasyon + taktik + top konumundan hesaplar ve hıza göre hareket ettirir.
 *  - Top sahibi her karar anında seçenekleri (kısa/uzun pas, ara pası, top sürme, orta, şut) somut
 *    konumlardan puanlar: pas mesafesi, pas hattına yakın rakipler, alıcı üzerindeki baskı, şut açısı ve mesafesi.
 *  - Sonuçlar (pas başarısı, ikili mücadele, faul, şut, kurtarış) nitelik + durum + RNG ile çözülür.
 *  - 2D gösterim, motorun kaydettiği gerçek konumlardan (her saniye) beslenir; skor sonradan uydurulmaz.
 *
 * BİLİNEN SINIRLAR (bilerek basit):
 *  - Taç atışları/aut dışarı çıkan paslar dışında modellenmez; sakatlık yok; devre arasında taraf değiştirme yok.
 *  - Oyuncu zekâsı tek adımlı (bir sonraki pası düşünür, kombinasyon planlamaz).
 *  - Hava topları yalnızca orta ve kornerde soyut bir düello olarak çözülür.
 *  - Ofsayt yalnızca ara paslarında ve basitleştirilmiş zamanlama hatası olarak uygulanır.
 */
import { Rng } from './rng';
import { FORMATIONS, LINE, MENTALITY, PASSING, PRESSING, WIDTH, roleFit } from './tactics';
import type {
  Frames, MatchCommand, MatchEvent, MatchEventType, MatchInput, MatchResult, Player, PlayerMatchStats,
  Side, TacticPreset, TeamSetup, TeamStats,
} from './types';

export const ENGINE_VERSION = 'hayal-me-0.1';
/** Kare düzeni: [topX, topY, sahip, 22×(x,y), 22×kondisyon] */
export const FRAME_STRIDE = 3 + 44 + 22;
export const PITCH_L = 105;
export const PITCH_W = 68;
const HALF = 2700;
const GOAL_HALF_W = 3.66;
const BOX_X = 16.5;
const BOX_Y0 = 13.85, BOX_Y1 = 54.15;

interface OnPitch {
  p: Player;
  slot: number;
  x: number; y: number;
  fitness: number;
  fit: number;          // rol uyumu
  yellow: number;
  sentOff: boolean;
  st: PlayerMatchStats;
  enteredTick: number;
}

interface TeamState {
  side: Side;
  setup: TeamSetup;
  tactic: TacticPreset;
  slots: (OnPitch | null)[];   // 11
  bench: Player[];
  subsUsed: number;
  stats: TeamStats;
  all: OnPitch[];              // maçta yer almış herkes
}

type Restart = 'kickoff' | 'goalkick' | 'throwin' | 'freekick' | 'corner' | 'penalty';

interface Transit {
  fromX: number; fromY: number; toX: number; toY: number;
  start: number; end: number;
  side: Side;            // pası atan taraf
  passer: OnPitch;
  outcome: 'complete' | 'intercept' | 'out' | 'offside';
  receiver: OnPitch | null; // complete → alıcı, intercept → rakip
  kind: 'pass' | 'through' | 'cross' | 'clear';
  progressive: boolean;
  key: boolean;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

function emptyStats(): TeamStats {
  return {
    goals: 0, shots: 0, onTarget: 0, xg: 0, possessionTicks: 0, possessions: 0, passes: 0, passesCompleted: 0, progressivePasses: 0,
    tackles: 0, regainsOppHalf: 0, turnoversOwnHalf: 0, fouls: 0, yellow: 0, red: 0, corners: 0, offsides: 0,
    bigChances: 0, distance: 0, endFitness: 0, distanceByThird: [0, 0, 0], shotsByZone: { box: 0, outside: 0 }, territory: [0, 0, 0],
  };
}

function newPlayerStats(id: string, side: Side): PlayerMatchStats {
  return {
    playerId: id, side, minutes: 0, passes: 0, passesCompleted: 0, keyPasses: 0, shots: 0, goals: 0, assists: 0,
    tackles: 0, interceptions: 0, fouls: 0, saves: 0, xg: 0, distance: 0, endFitness: 1, rating: 6, yellow: 0, red: false,
  };
}

/** Takım açısından ilerleme: 0 = kendi kale çizgisi, 1 = rakip kale çizgisi. */
export const progOf = (side: Side, x: number) => (side === 0 ? x / PITCH_L : (PITCH_L - x) / PITCH_L);
const toWorld = (side: Side, depth: number, lat: number): [number, number] =>
  side === 0 ? [depth * PITCH_L, lat * PITCH_W] : [(1 - depth) * PITCH_L, (1 - lat) * PITCH_W];
const goalX = (attacking: Side) => (attacking === 0 ? PITCH_L : 0);
const other = (s: Side): Side => (s === 0 ? 1 : 0);

export class MatchSim {
  readonly input: MatchInput;
  private rngDecide: Rng; private rngDuel: Rng; private rngShot: Rng; private rngSet: Rng; private rngMisc: Rng;
  teams: [TeamState, TeamState];
  tick = 0;
  half: 1 | 2 = 1;
  h1End = HALF + 120;      // ilk yarı bitişi (uzatma olaylara göre güncellenir)
  h2End = 0;
  private stoppageEvents = 0;
  ballX = PITCH_L / 2; ballY = PITCH_W / 2;
  owner: OnPitch | null = null;
  ownerSide: Side = 0;
  lastTouchSide: Side = 0;
  transit: Transit | null = null;
  restart: { type: Restart; side: Side; at: number; x: number; y: number } | null = null;
  cooldown = 0;
  /** top alındıktan sonra kısa süre ikili mücadele başlatılmaz (ilk kontrol) */
  protect = 0;
  lastPasser: OnPitch | null = null;
  events: MatchEvent[] = [];
  decisions: { tick: number; side: Side; text: string }[] = [];
  private commands: MatchCommand[];
  private frameBuf: number[] = [];
  private rosterChanges: Frames['rosterChanges'] = [];
  private initialOrder: string[][] = [];
  finished = false;
  halftimeTick: number | null = null;
  justHalftime = false;
  private aiFlags = new Set<string>();

  constructor(input: MatchInput) {
    this.input = input;
    const root = new Rng(`${input.seed}|${input.matchId}`);
    this.rngDecide = root.fork('decide');
    this.rngDuel = root.fork('duel');
    this.rngShot = root.fork('shot');
    this.rngSet = root.fork('set');
    this.rngMisc = root.fork('misc');
    this.teams = [this.makeTeam(0, input.home), this.makeTeam(1, input.away)];
    this.commands = [...input.commands].sort((a, b) => a.tick - b.tick);
    this.initialOrder = this.teams.map((t) => t.slots.map((s) => s!.p.id));
    // İlk yarı uzatması önceden belirlenmez; olay sayısına göre yarı sonunda hesaplanır.
    this.kickoffReset(0);
    this.event('kickoff', 0, undefined, 'Maç başladı.');
  }

  private makeTeam(side: Side, setup: TeamSetup): TeamState {
    const byId = new Map(setup.players.map((p) => [p.id, p]));
    const formation = FORMATIONS[setup.tactic.formation];
    const t: TeamState = {
      side, setup, tactic: { ...setup.tactic }, slots: [], bench: setup.lineup.bench.map((id) => byId.get(id)!).filter(Boolean),
      subsUsed: 0, stats: emptyStats(), all: [],
    };
    setup.lineup.slots.forEach((id, i) => {
      const p = byId.get(id);
      if (!p) throw new Error(`Kadroda olmayan oyuncu: ${id}`);
      const slot = formation[i];
      const [x, y] = toWorld(side, slot.depth, slot.lat);
      const op: OnPitch = { p, slot: i, x, y, fitness: p.fitness, fit: roleFit(p.role, p.altRoles, slot.role), yellow: 0, sentOff: false, st: newPlayerStats(p.id, side), enteredTick: 0 };
      t.slots.push(op); t.all.push(op);
    });
    return t;
  }

  // ------------------------------------------------------------------ yardımcılar

  private onPitch(side: Side): OnPitch[] {
    const r: OnPitch[] = [];
    for (const s of this.teams[side].slots) if (s && !s.sentOff) r.push(s);
    return r;
  }

  clockSeconds(tick = this.tick): number { return tick < this.h1End || this.half === 1 ? tick : HALF + (tick - this.h1End); }
  minute(tick = this.tick): number { return Math.floor(this.clockSeconds(tick) / 60) + 1; }

  private event(type: MatchEventType, side: Side, pl: OnPitch | undefined, text: string, extra: Partial<MatchEvent> = {}) {
    this.events.push({ tick: this.tick, half: this.half, minute: this.minute(), type, side, playerId: pl?.p.id, text, ...extra });
  }

  private attr(o: OnPitch, k: keyof Player['attrs']): number {
    // Etkin nitelik: rol uyumu ve yorgunluk etkisi (zihinsel nitelikler yorgunluktan daha az etkilenir)
    const base = o.p.attrs[k];
    const physical = k === 'pace' || k === 'stamina' || k === 'tackling' || k === 'dribbling';
    const fatigueF = physical ? 0.65 + 0.35 * o.fitness : 0.85 + 0.15 * o.fitness;
    const fitF = k === 'goalkeeping' ? 1 : 0.75 + 0.25 * o.fit;
    const moraleF = 0.95 + 0.1 * o.p.morale;
    return base * fatigueF * fitF * moraleF;
  }

  private homeBoost(side: Side): number { return side === 0 ? 1.03 : 1; }

  /** Rakip takımın ofsayt çizgisi (saldıran takımın ilerleme ölçeğinde). */
  private offsideLineProg(attacking: Side): number {
    const def = this.onPitch(other(attacking)).map((o) => progOf(other(attacking), o.x)).sort((a, b) => a - b);
    const second = def.length > 1 ? def[1] : def[0] ?? 0;
    return 1 - second;
  }

  private pressureOn(side: Side, x: number, y: number): number {
    let pr = 0;
    for (const o of this.onPitch(other(side))) {
      const d = dist(o.x, o.y, x, y);
      if (d < 6) pr += ((6 - d) / 6) * (0.6 + 0.4 * this.attr(o, 'tackling') / 100);
    }
    return Math.min(1.5, pr);
  }

  /** Bir konumun hücum tehdidi değeri (0–~0.35). Basit, açıklanabilir yüzey. */
  private threat(side: Side, x: number, y: number): number {
    const gx = goalX(side);
    const d = dist(x, y, gx, PITCH_W / 2);
    const central = 1 - Math.min(1, Math.abs(y - PITCH_W / 2) / 34) * 0.5;
    return 0.33 * Math.exp(-d / 14) * central + 0.004 * progOf(side, x);
  }

  /** Şut gol beklentisi: mesafe, açı, baskı ve şutçu niteliği. */
  shotXg(shooter: OnPitch, side: Side): { xg: number; d: number; inBox: boolean } {
    const gx = goalX(side);
    const d = dist(shooter.x, shooter.y, gx, PITCH_W / 2);
    const a1 = Math.atan2(PITCH_W / 2 - GOAL_HALF_W - shooter.y, Math.abs(gx - shooter.x) + 1e-6);
    const a2 = Math.atan2(PITCH_W / 2 + GOAL_HALF_W - shooter.y, Math.abs(gx - shooter.x) + 1e-6);
    const angle = Math.abs(a2 - a1);
    const angleF = Math.pow(Math.min(1, angle / 0.6), 0.85);
    const pressure = this.pressureOn(side, shooter.x, shooter.y);
    const cone = this.coneBlockers(side, shooter.x, shooter.y);
    const skill = (0.7 + 0.6 * this.attr(shooter, 'finishing') / 100) * (0.9 + 0.2 * this.attr(shooter, 'composure') / 100);
    const xg = clamp(0.48 * Math.exp(-0.13 * d) * angleF * (1 - 0.35 * Math.min(1, pressure)) * Math.pow(0.72, cone) * skill, 0.005, 0.85);
    const inBox = progOf(side, shooter.x) * PITCH_L > PITCH_L - BOX_X && shooter.y > BOX_Y0 && shooter.y < BOX_Y1;
    return { xg, d, inBox };
  }

  /** Şutçu ile kale direkleri arasındaki üçgende bulunan (kaleci hariç) savunmacı sayısı. */
  coneBlockers(side: Side, x: number, y: number): number {
    const gx = goalX(side); let n = 0;
    const dt = this.teams[other(side)];
    for (const d of this.onPitch(other(side))) {
      if (FORMATIONS[dt.tactic.formation][d.slot].role === 'GK') continue;
      if (pointInTri(d.x, d.y, x, y, gx, PITCH_W / 2 - GOAL_HALF_W - 1, gx, PITCH_W / 2 + GOAL_HALF_W + 1)) n++;
    }
    return n;
  }

  // ------------------------------------------------------------------ konumlanma

  private targetFor(t: TeamState, o: OnPitch, inPossession: boolean, ballProg: number, ballLat: number): [number, number] {
    const slot = FORMATIONS[t.tactic.formation][o.slot];
    const m = MENTALITY[t.tactic.mentality];
    let depth: number, lat: number;
    if (slot.role === 'GK') {
      const ownGx = goalX(other(t.side));
      const bd = dist(this.ballX, this.ballY, ownGx, PITCH_W / 2);
      if (!inPossession && bd < 26) {
        // açıyı daraltmak için kale ile top arasındaki hatta çık
        const k = Math.min(6.5, bd * 0.32) / Math.max(1, bd);
        return [ownGx + (this.ballX - ownGx) * k, PITCH_W / 2 + (this.ballY - PITCH_W / 2) * k];
      }
      depth = inPossession ? 0.05 : 0.03 + Math.max(0, 0.5 - ballProg) * 0.06;
      lat = 0.5 + (ballLat - 0.5) * 0.15;
      return toWorld(t.side, depth, lat);
    }
    if (inPossession) {
      const shift = clamp(ballProg - 0.3, -0.1, 0.55) * 0.7 + m.push;
      const fbBonus = slot.role === 'FB' && t.tactic.mentality !== 'defensive' ? 0.06 : 0;
      depth = slot.depth * 0.95 + shift + fbBonus;
      lat = 0.5 + (slot.lat - 0.5) * WIDTH[t.tactic.width].scale * 1.05;
      // forvetler ofsayt çizgisini aşmaz
      if (slot.role === 'ST' || slot.role === 'W' || slot.role === 'AM') {
        const line = this.offsideLineProg(t.side);
        depth = Math.min(depth, Math.max(line, ballProg) - 0.01);
      }
    } else {
      const L = LINE[t.tactic.line].depth + m.push * 0.5;
      const blockShift = clamp(ballProg - 0.5, -0.25, 0.3) * 0.35;
      // pres seviyesi bloğun yüksekliğini de belirler: düşük pres = geride kompakt blok, yüksek pres = önde blok
      const pressShift = { low: -0.07, mid: 0, high: 0.06 }[t.tactic.pressing];
      depth = L + (slot.depth - 0.2) * 0.85 + blockShift + (slot.role === 'CB' || slot.role === 'FB' ? pressShift * 0.4 : pressShift);
      lat = 0.5 + (slot.lat - 0.5) * 0.72 + (ballLat - 0.5) * 0.3;
    }
    return toWorld(t.side, clamp(depth, 0.03, 0.96), clamp(lat, 0.03, 0.97));
  }

  private moveTeams(): void {
    const moves: { t: TeamState; o: OnPitch; tx: number; ty: number; sprint: boolean; pressing: boolean }[] = [];
    const possSide: Side | null = this.restart ? null : this.transit ? this.transit.side : this.owner ? this.ownerSide : null;
    for (const t of this.teams) {
      const inPoss = possSide === t.side;
      const ballProg = progOf(t.side, this.ballX);
      const ballLat = t.side === 0 ? this.ballY / PITCH_W : 1 - this.ballY / PITCH_W;
      const players = this.onPitch(t.side);
      // baskı yapanlar
      const pressers = new Set<OnPitch>();
      if (!inPoss && !this.restart) {
        const pr = PRESSING[t.tactic.pressing];
        const oppProg = 1 - ballProg; // topun rakip açısından ilerlemesi
        const trigger = oppProg >= 1 - pr.triggerDepth - 1e-9 || ballProg < pr.triggerDepth;
        const sorted = players.filter((o) => FORMATIONS[t.tactic.formation][o.slot].role !== 'GK')
          .map((o) => ({ o, d: dist(o.x, o.y, this.ballX, this.ballY) })).sort((a, b) => a.d - b.d);
        const n = trigger ? pr.pressers : 1;
        for (let i = 0; i < Math.min(n, sorted.length); i++) {
          if (i === 0 || sorted[i].d < pr.radius) pressers.add(sorted[i].o);
        }
      }
      // İlk baskıcı topa gider; diğerleri top sahibinin en yakın pas seçeneklerinin hattını kapatır (gölge baskı).
      const coverTargets = new Map<OnPitch, [number, number]>();
      if (pressers.size > 1 && this.owner && this.ownerSide !== t.side) {
        const carrier = this.owner;
        const options = this.onPitch(this.ownerSide).filter((m) => m !== carrier)
          .sort((a, b) => dist(a.x, a.y, carrier.x, carrier.y) - dist(b.x, b.y, carrier.x, carrier.y));
        const list = [...pressers].sort((a, b) => dist(a.x, a.y, this.ballX, this.ballY) - dist(b.x, b.y, this.ballX, this.ballY));
        for (let i = 1; i < list.length && i - 1 < options.length; i++) {
          const m = options[i - 1];
          coverTargets.set(list[i], [carrier.x + (m.x - carrier.x) * 0.55, carrier.y + (m.y - carrier.y) * 0.55]);
        }
      }
      // Bölgesel + adam adama karma savunma: kendi yarı alanındaki rakip hücumcuları kale tarafından karşıla.
      const marks = new Map<OnPitch, [number, number]>();
      if (!inPoss && !this.restart) {
        const zonal = new Map<OnPitch, [number, number]>();
        for (const o of players) zonal.set(o, this.targetFor(t, o, false, ballProg, ballLat));
        const attSide = other(t.side);
        const threats = this.onPitch(attSide).filter((a) => a !== this.owner && progOf(attSide, a.x) > 0.55)
          .sort((a, b) => this.threat(attSide, b.x, b.y) - this.threat(attSide, a.x, a.y));
        const free = new Set(players.filter((o) => FORMATIONS[t.tactic.formation][o.slot].role !== 'GK' && !pressers.has(o)));
        const gx = goalX(attSide);
        for (const a of threats) {
          let best: OnPitch | null = null; let bd = 16;
          for (const o of free) { const z = zonal.get(o)!; const d = dist(z[0], z[1], a.x, a.y); if (d < bd) { bd = d; best = o; } }
          if (!best) continue;
          free.delete(best);
          const vx = gx - a.x, vy = PITCH_W / 2 - a.y; const vl = Math.hypot(vx, vy) || 1;
          const tight = 1.2 + (1 - this.attr(best, 'positioning') / 100) * 2;
          marks.set(best, [a.x + (vx / vl) * tight, a.y + (vy / vl) * tight]);
        }
      }
      for (const o of players) {
        if (this.owner === o) continue; // top sahibi ayrı hareket eder
        let [tx, ty] = this.restart ? this.restartTarget(t, o) : marks.get(o) ?? this.targetFor(t, o, inPoss, ballProg, ballLat);
        let sprint = marks.has(o) && dist(o.x, o.y, tx, ty) > 3;
        if (pressers.has(o)) {
          const cover = coverTargets.get(o);
          if (cover) { tx = cover[0]; ty = cover[1]; } else { tx = this.ballX + (t.side === 0 ? -1 : 1); ty = this.ballY; }
          sprint = true;
        }
        if (this.transit && this.transit.receiver === o) { tx = this.transit.toX; ty = this.transit.toY; sprint = true; }
        moves.push({ t, o, tx, ty, sprint, pressing: pressers.has(o) });
      }
    }
    // İki takımın hedefleri aynı anlık konumlardan hesaplandıktan sonra birlikte uygulanır (sıra avantajı yok).
    for (const m of moves) this.stepToward(m.t, m.o, m.tx, m.ty, m.sprint, m.pressing);
  }

  private restartTarget(t: TeamState, o: OnPitch): [number, number] {
    const slot = FORMATIONS[t.tactic.formation][o.slot];
    if (this.restart!.type === 'kickoff') {
      const d = Math.min(0.47, slot.depth * 0.8);
      return toWorld(t.side, d, slot.lat);
    }
    const ballProg = progOf(t.side, this.restart!.x);
    const ballLat = t.side === 0 ? this.restart!.y / PITCH_W : 1 - this.restart!.y / PITCH_W;
    return this.targetFor(t, o, this.restart!.side === t.side, ballProg, ballLat);
  }

  private stepToward(t: TeamState, o: OnPitch, tx: number, ty: number, sprint: boolean, pressing = false): void {
    const d = dist(o.x, o.y, tx, ty);
    if (d < 0.05) { this.drain(t, o, 0, false, pressing); return; }
    const top = 4.2 + 3.6 * this.attr(o, 'pace') / 100; // m/s
    const speed = sprint || d > 12 ? top : Math.min(top * 0.5, Math.max(0.8, d * 0.4));
    const step = Math.min(d, speed);
    o.x = clamp(o.x + ((tx - o.x) / d) * step, 0, PITCH_L);
    o.y = clamp(o.y + ((ty - o.y) / d) * step, 0, PITCH_W);
    this.drain(t, o, step, sprint, pressing);
  }

  private drain(t: TeamState, o: OnPitch, moved: number, sprint: boolean, pressing = false): void {
    o.st.distance += moved;
    t.stats.distance += moved;
    const third = Math.min(2, Math.floor(this.clockSeconds() / 1800));
    t.stats.distanceByThird[third] += moved;
    const staminaF = 1.35 - 0.7 * o.p.attrs.stamina / 100;
    // pres yapan oyuncu yalnızca koşmaz, sürekli yön değiştirir: ek yük
    const press = pressing ? PRESSING[t.tactic.pressing].fatigue * 1.6 : 1;
    const isGK = FORMATIONS[t.tactic.formation][o.slot].role === 'GK';
    const d = (0.00003 + 0.000022 * moved * (sprint ? 1.6 : 1) * press) * staminaF * (isGK ? 0.3 : 1);
    o.fitness = Math.max(0.2, o.fitness - d);
  }

  // ------------------------------------------------------------------ top sahibi kararları

  private giveBall(o: OnPitch, side: Side, how: 'receive' | 'regain' | 'restart'): void {
    const prevSide = this.lastTouchSide;
    if (prevSide !== side || how === 'restart' && this.tick < 2) this.teams[side].stats.possessions++;
    this.owner = o; this.ownerSide = side; this.lastTouchSide = side;
    this.ballX = o.x; this.ballY = o.y;
    this.cooldown = 1;
    this.protect = FORMATIONS[this.teams[side].tactic.formation][o.slot].role === 'GK' ? 5 : 1;
    if (how === 'regain' && prevSide !== side) {
      if (progOf(side, o.x) > 0.5) this.teams[side].stats.regainsOppHalf++;
      if (progOf(other(side), o.x) < 0.5) this.teams[other(side)].stats.turnoversOwnHalf++;
    }
  }

  private carrierAct(): void {
    const o = this.owner!; const side = this.ownerSide; const t = this.teams[side];
    const prog = progOf(side, o.x);
    const pressure = this.pressureOn(side, o.x, o.y);
    // Baskı altındaki top sahibine meydan okuma
    const nearestOpp = this.nearest(other(side), o.x, o.y);
    const intensity = PRESSING[this.teams[other(side)].tactic.pressing].intensity;
    if (nearestOpp && nearestOpp.d < 2.2 && this.protect <= 0 && this.rngDuel.chance(0.08 * intensity)) {
      if (this.duel(o, nearestOpp.o, side)) return;
    }
    if (this.protect > 0) this.protect--;
    // yoğun baskı altında beklemeden karar ver
    if (pressure > 0.5 && this.cooldown > 0) this.cooldown = 0;
    if (this.cooldown > 0) {
      this.cooldown--;
      // top sürme: boşluk varsa kaleye doğru ilerle
      if (pressure < 0.4) this.carry(o, side, 2.5 + 2 * this.attr(o, 'pace') / 100, false);
      return;
    }
    const m = MENTALITY[t.tactic.mentality];
    const ps = PASSING[t.tactic.passing];
    const T = 0.012 * (1.45 - 0.8 * this.attr(o, 'vision') / 100) * (1.25 - 0.25 * o.fitness);
    type Opt = { u: number; run: () => void };
    const opts: Opt[] = [];
    const here = this.threat(side, o.x, o.y);

    // 1) Şut
    const gd = dist(o.x, o.y, goalX(side), PITCH_W / 2);
    const range = m.shootRange + (o.p.attrs.finishing > 75 ? 3 : 0);
    if (gd < range) {
      const { xg } = this.shotXg(o, side);
      opts.push({ u: xg * 0.9 - 0.018 + (t.tactic.mentality === 'attacking' ? 0.006 : 0), run: () => this.shoot(o, side) });
    }
    // 2) Paslar
    for (const r of this.onPitch(side)) {
      if (r === o) continue;
      const len = dist(o.x, o.y, r.x, r.y);
      if (len < 4 || len > 55) continue;
      const pass = this.evalPass(o, r, side, r.x, r.y, len, pressure);
      const gain = this.threat(side, r.x, r.y) - here;
      const styleFit = -Math.abs(len - ps.prefLen) * 0.0007;
      const riskPenalty = (1 - pass.p) * (0.16 + this.threat(other(side), r.x, r.y) * 1.2) * (1 - m.risk * 0.6);
      const u = pass.p * (this.threat(side, r.x, r.y) + 0.03) - riskPenalty + Math.max(0, gain) * Math.max(0, m.risk) * 0.5 + styleFit;
      opts.push({ u, run: () => this.pass(o, r, side, r.x, r.y, 'pass', pass) });
    }
    // 3) Ara pası (arkaya koşu)
    const line = this.offsideLineProg(side);
    for (const r of this.onPitch(side)) {
      const role = FORMATIONS[t.tactic.formation][r.slot].role;
      if (r === o || !(role === 'ST' || role === 'W' || role === 'AM')) continue;
      const rProg = progOf(side, r.x);
      if (rProg < line - 0.06 || rProg < 0.55 || line > 0.8) continue; // savunma derinse arkada alan yok
      const ahead = 7 + 5 * this.attr(r, 'pace') / 100;
      const tProg = Math.min(progOf(side, r.x) + ahead / PITCH_L, 0.87);
      const tx = side === 0 ? tProg * PITCH_L : PITCH_L - tProg * PITCH_L;
      if (Math.abs(tx - r.x) < 4) continue;
      const ty = clamp(r.y + (PITCH_W / 2 - r.y) * 0.25, 3, PITCH_W - 3);
      const len = dist(o.x, o.y, tx, ty);
      if (len > 50) continue;
      const pass = this.evalPass(o, r, side, tx, ty, len, pressure, true);
      const u = pass.p * (this.threat(side, tx, ty) + 0.03) - (1 - pass.p) * (0.16 + this.threat(other(side), o.x, o.y)) * (1 - m.risk * 0.6);
      opts.push({ u, run: () => this.pass(o, r, side, tx, ty, 'through', pass) });
    }
    // 4) Orta
    const lat = o.y / PITCH_W;
    if (prog > 0.74 && (lat < 0.22 || lat > 0.78)) {
      const crossW = WIDTH[t.tactic.width].cross;
      opts.push({ u: (0.045 + this.attr(o, 'passing') / 100 * 0.03) * crossW - 0.01, run: () => this.cross(o, side) });
    }
    // 5) Top sürme
    const carryLen = 5 + 3 * this.attr(o, 'dribbling') / 100;
    {
      const nx = side === 0 ? Math.min(o.x + carryLen, PITCH_L * 0.93) : Math.max(o.x - carryLen, PITCH_L * 0.07);
      const pDribble = nearestOpp && nearestOpp.d < 5 ? 0.45 + this.attr(o, 'dribbling') / 250 : 0.92;
      const u = pDribble * (this.threat(side, nx, o.y) + 0.03) - (1 - pDribble) * (0.16 + this.threat(other(side), o.x, o.y)) - (pressure > 0.8 ? 0.02 : 0);
      opts.push({ u, run: () => this.carry(o, side, carryLen, true) });
    }
    // 6) Uzaklaştırma (kendi ceza sahası çevresinde yoğun baskı)
    if (prog < 0.25) {
      // uzun top: kendi üçte birde risk almak yerine topu ileri göndermek (beklenen değer sabit + baskı)
      const u = 0.0 + Math.min(1, pressure) * 0.035 + (t.tactic.mentality === 'defensive' ? 0.015 : 0) + (t.tactic.passing === 'direct' ? 0.015 : 0) - (t.tactic.passing === 'short' ? 0.01 : 0);
      opts.push({ u, run: () => this.clear(o, side) });
    }
    const maxU = Math.max(...opts.map((x) => x.u));
    const w = opts.map((x) => Math.exp((x.u - maxU) / T));
    const i = this.rngDecide.weighted(w);
    opts[i].run();
    this.cooldown = ps.cooldown + (pressure > 0.5 ? 1 : 2);
  }

  private nearest(side: Side, x: number, y: number): { o: OnPitch; d: number } | null {
    let best: { o: OnPitch; d: number } | null = null;
    for (const o of this.onPitch(side)) {
      const d = dist(o.x, o.y, x, y);
      if (!best || d < best.d) best = { o, d };
    }
    return best;
  }

  private evalPass(o: OnPitch, r: OnPitch, side: Side, tx: number, ty: number, len: number, pressure: number, through = false) {
    const t = this.teams[side];
    const skill = (this.attr(o, 'passing') * 0.7 + this.attr(o, 'vision') * 0.3) / 100;
    const lenPen = Math.max(0, len - 14) * 0.007 * (1.25 - skill);
    let lane = 0; let interceptor: OnPitch | null = null; let best = Infinity;
    let interceptorOverride: OnPitch | null = null;
    const opp = this.teams[other(side)];
    const pressMul = PRESSING[opp.tactic.pressing].intensity;
    for (const d of this.onPitch(other(side))) {
      const ds = segDist(d.x, d.y, o.x, o.y, tx, ty);
      if (ds < 3.2) {
        const along = projT(d.x, d.y, o.x, o.y, tx, ty);
        if (along > 0.08) lane += ((3.2 - ds) / 3.2) * 0.18 * (0.55 + this.attr(d, 'positioning') / 200) * (progOf(side, d.x) < 0.5 ? pressMul : 1);
      }
      if (ds < best) { best = ds; interceptor = d; }
    }
    const rec = this.nearest(other(side), tx, ty);
    const recPress = rec && rec.d < 5 ? ((5 - rec.d) / 5) * 0.3 * (0.8 + 0.2 * pressMul) * (0.6 + 0.4 * this.attr(rec.o, 'positioning') / 100) : 0;
    const underPress = pressure * 0.12 * (1.3 - 0.6 * this.attr(o, 'composure') / 100);
    // savunma bloğu: alıcının kale tarafında, 12 m içinde kaç savunmacı var (son üçte birde)
    let cover = 0;
    if (progOf(side, tx) > 0.62) {
      for (const d of this.onPitch(other(side))) {
        if (progOf(side, d.x) > progOf(side, tx) - 0.02 && dist(d.x, d.y, tx, ty) < 12) cover++;
      }
    }
    const blockPen = Math.min(0.18, cover * 0.035);
    let p = 0.985 - lenPen - Math.min(0.55, lane) - recPress - underPress - blockPen + (skill - 0.6) * 0.12;
    if (through) {
      // koşucu ile savunmacı arasındaki yarış + kalecinin çıkışı
      const runner = this.attr(r, 'pace');
      const chaser = rec ? this.attr(rec.o, 'pace') : 50;
      p -= 0.18 + (chaser - runner) / 300 + (rec && rec.d < 6 ? 0.12 : 0);
      // yüksek savunma hattının arkasında koşu alanı geniş, derin hattın arkasında dar
      p += { high: 0.05, normal: 0, deep: -0.06 }[opp.tactic.line];
      const gk = this.onPitch(other(side)).find((d) => FORMATIONS[opp.tactic.formation][d.slot].role === 'GK');
      if (gk) {
        const tg = dist(gk.x, gk.y, tx, ty) / 6.5, tr = dist(r.x, r.y, tx, ty) / (4.2 + 3.6 * runner / 100);
        if (tg < tr + 0.5) { p -= 0.3; interceptorOverride = gk; }
      }
    }
    p *= this.homeBoost(side) * (0.97 + 0.03 * o.fit);
    if (interceptorOverride) return { p: clamp(p, 0.04, 0.985), interceptor: interceptorOverride, laneMin: 0 };
    return { p: clamp(p, 0.04, 0.985), interceptor: best < 6 ? interceptor : rec?.o ?? null, laneMin: best };
  }

  private pass(o: OnPitch, r: OnPitch, side: Side, tx: number, ty: number, kind: Transit['kind'], ev: { p: number; interceptor: OnPitch | null; laneMin: number }) {
    const t = this.teams[side];
    const len = dist(o.x, o.y, tx, ty);
    const speed = kind === 'cross' || len > 30 ? 22 : 16;
    const dur = Math.max(1, Math.ceil(len / speed));
    t.stats.passes++; o.st.passes++;
    const progressive = progOf(side, tx) - progOf(side, o.x) > 0.1;
    let outcome: Transit['outcome'] = 'complete';
    let receiver: OnPitch | null = r;
    if (kind === 'through') {
      const trap = LINE[this.teams[other(side)].tactic.line].offsideTrap;
      if (this.rngDuel.chance(trap * 0.4)) outcome = 'offside';
    }
    if (outcome === 'complete' && !this.rngDuel.chance(ev.p)) {
      if (ev.interceptor && ev.laneMin < 6) { outcome = 'intercept'; receiver = ev.interceptor; }
      else if (len > 25 && this.rngDuel.chance(0.5)) { outcome = 'out'; receiver = null; }
      else { outcome = 'intercept'; receiver = this.nearest(other(side), tx, ty)!.o; }
    }
    // bitiş noktası: araya girmede rakibin konumu
    let ex = tx, ey = ty;
    if (outcome === 'intercept' && receiver) {
      const tt = clamp(projT(receiver.x, receiver.y, o.x, o.y, tx, ty), 0.2, 1);
      ex = o.x + (tx - o.x) * tt; ey = o.y + (ty - o.y) * tt;
    }
    this.transit = {
      fromX: o.x, fromY: o.y, toX: ex, toY: ey, start: this.tick, end: this.tick + dur, side, passer: o, outcome, receiver, kind,
      progressive, key: false,
    };
    this.owner = null;
    this.lastPasser = o;
  }

  private resolveTransit(): void {
    const tr = this.transit!; this.transit = null;
    const side = tr.side; const t = this.teams[side];
    this.ballX = tr.toX; this.ballY = tr.toY;
    if (tr.outcome === 'complete' && tr.receiver && !tr.receiver.sentOff) {
      t.stats.passesCompleted++; tr.passer.st.passesCompleted++;
      if (tr.progressive) t.stats.progressivePasses++;
      tr.receiver.x = tr.toX; tr.receiver.y = tr.toY;
      this.giveBall(tr.receiver, side, 'receive');
      if (tr.kind === 'through') {
        // ara pası sonrası hemen bitiriş fırsatı
        this.cooldown = 0;
      }
      return;
    }
    if (tr.outcome === 'offside') {
      t.stats.offsides++;
      this.event('offside', side, tr.receiver ?? undefined, `${tr.receiver?.p.name ?? 'Oyuncu'} ofsayta yakalandı.`);
      this.setRestart('freekick', other(side), tr.toX, tr.toY);
      return;
    }
    if (tr.outcome === 'out') {
      const xo = clamp(tr.toX, 0, PITCH_L);
      const over = side === 0 ? xo > PITCH_L - 3 : xo < 3;
      this.setRestart(over ? 'goalkick' : 'throwin', other(side), over ? goalX(side) : xo, over ? PITCH_W / 2 : tr.toY < PITCH_W / 2 ? 0 : PITCH_W);
      return;
    }
    // araya girme
    const d = tr.receiver!;
    d.st.interceptions++;
    d.x = tr.toX; d.y = tr.toY;
    this.giveBall(d, other(side), 'regain');
  }

  private carry(o: OnPitch, side: Side, len: number, decisive: boolean): void {
    // kaleye doğru, hafifçe merkeze yönelerek
    const maxX = side === 0 ? PITCH_L * 0.93 : PITCH_L * 0.07;
    const dx = side === 0 ? Math.max(0, Math.min(len, maxX - o.x)) : -Math.max(0, Math.min(len, o.x - maxX));
    const toCenter = (PITCH_W / 2 - o.y) * (progOf(side, o.x) > 0.7 ? 0.25 : 0.04);
    const nx = clamp(o.x + dx, 1, PITCH_L - 1), ny = clamp(o.y + toCenter, 1, PITCH_W - 1);
    const t = this.teams[side];
    this.drain(t, o, len, true);
    // yol üzerindeki rakip: ilk karşılaşan savunmacı ile ikili mücadele zorunlu
    let blocker: OnPitch | null = null; let bt = 2;
    for (const d of this.onPitch(other(side))) {
      if (segDist(d.x, d.y, o.x, o.y, nx, ny) < 2.6) { const tt = projT(d.x, d.y, o.x, o.y, nx, ny); if (tt < bt) { bt = tt; blocker = d; } }
    }
    if (blocker) {
      const sx = o.x + (nx - o.x) * Math.max(0, bt - 0.1), sy = o.y + (ny - o.y) * Math.max(0, bt - 0.1);
      o.x = sx; o.y = sy; this.ballX = sx; this.ballY = sy;
      if (this.duel(o, blocker, side)) return;
      // geçti: kalan mesafeyi tamamla
    }
    o.x = nx; o.y = ny; this.ballX = nx; this.ballY = ny;
    if (decisive && !blocker) {
      const n = this.nearest(other(side), nx, ny);
      if (n && n.d < 2.5 && this.rngDuel.chance(0.5)) this.duel(o, n.o, side);
    }
  }

  /** İkili mücadele. true dönerse top el değiştirdi ya da oyun durdu. */
  private duel(att: OnPitch, def: OnPitch, side: Side): boolean {
    const dt = this.teams[other(side)];
    const intensity = PRESSING[dt.tactic.pressing].intensity;
    const attack = this.attr(att, 'dribbling') * 0.6 + this.attr(att, 'pace') * 0.2 + this.attr(att, 'composure') * 0.2;
    const defend = this.attr(def, 'tackling') * 0.7 + this.attr(def, 'positioning') * 0.3;
    const pWin = clamp(0.26 + (defend - attack) / 160 + (intensity - 1) * 0.06, 0.08, 0.7) * (side === 1 ? 1.03 : 1);
    const attProg = progOf(side, att.x);
    const inBox = attProg * PITCH_L > PITCH_L - BOX_X && att.y > BOX_Y0 && att.y < BOX_Y1;
    const pFoul = clamp(0.09 * (0.5 + def.p.attrs.aggression / 100) * intensity * (inBox ? 0.05 : 1), 0.003, 0.2);
    const r = this.rngDuel.next();
    if (r < pFoul) { this.foul(def, att, side); return true; }
    if (r < pFoul + pWin) {
      def.st.tackles++; dt.stats.tackles++;
      this.giveBall(def, other(side), 'regain');
      return true;
    }
    return false;
  }

  private foul(def: OnPitch, att: OnPitch, attSide: Side): void {
    const ds = other(attSide); const dt = this.teams[ds];
    dt.stats.fouls++; def.st.fouls++;
    this.stoppageEvents++;
    this.event('foul', ds, def, `${def.p.name}, ${att.p.name}'e faul yaptı.`, { otherId: att.p.id, x: att.x, y: att.y });
    const isGK = FORMATIONS[dt.tactic.formation][def.slot].role === 'GK';
    const pYellow = isGK ? 0.05 : 0.13 * (0.6 + def.p.attrs.aggression / 100) * (1.3 - def.p.personality.temperament / 40);
    if (!isGK && this.rngDuel.chance(0.0025)) this.sendOff(def, 'Doğrudan kırmızı kart');
    else if (this.rngDuel.chance(pYellow)) {
      def.yellow++; def.st.yellow++; dt.stats.yellow++;
      if (def.yellow >= 2) this.sendOff(def, 'İkinci sarıdan kırmızı kart');
      else this.event('yellow', ds, def, `${def.p.name} sarı kart gördü.`);
    }
    const prog = progOf(attSide, att.x);
    const inBox = prog * PITCH_L > PITCH_L - BOX_X && att.y > BOX_Y0 && att.y < BOX_Y1;
    if (inBox) this.setRestart('penalty', attSide, att.x, att.y, att);
    else this.setRestart('freekick', attSide, att.x, att.y, att);
  }

  private sendOff(o: OnPitch, why: string): void {
    const side = o.st.side; const t = this.teams[side];
    o.sentOff = true; o.st.red = true; t.stats.red++;
    this.event('red', side, o, `${o.p.name} oyundan atıldı (${why}).`);
    this.rosterChanges.push({ tick: this.tick, side, slot: o.slot, playerId: null });
    if (this.owner === o) this.owner = null;
  }

  private cross(o: OnPitch, side: Side): void {
    const t = this.teams[side];
    t.stats.passes++; o.st.passes++;
    const attackers = this.onPitch(side).filter((a) => a !== o && progOf(side, a.x) > 0.72 && FORMATIONS[t.tactic.formation][a.slot].role !== 'GK');
    const defenders = this.onPitch(other(side)).filter((d) => progOf(other(side), d.x) < 0.25);
    const quality = this.attr(o, 'passing') / 100;
    const target = attackers.sort((a, b) => b.p.attrs.heading - a.p.attrs.heading)[0];
    const gx = goalX(side);
    const tx = gx === PITCH_L ? PITCH_L - 9 : 9, ty = PITCH_W / 2 + this.rngSet.range(-6, 6);
    this.ballX = tx; this.ballY = ty;
    this.lastPasser = o;
    if (!target) { this.setRestart('goalkick', other(side), gx, PITCH_W / 2); return; }
    const defBest = defenders.reduce((m, d) => Math.max(m, this.attr(d, 'heading') + this.attr(d, 'positioning') * 0.5), 0) / 1.5;
    const pWin = clamp(0.32 + quality * 0.25 + (this.attr(target, 'heading') - defBest) / 220 - defenders.length * 0.015, 0.08, 0.6);
    if (this.rngSet.chance(pWin)) {
      t.stats.passesCompleted++; o.st.passesCompleted++;
      target.x = tx; target.y = ty;
      this.header(target, side, o);
    } else if (this.rngSet.chance(0.2)) {
      t.stats.corners++;
      this.event('corner', side, o, `Orta savunmadan döndü, korner.`);
      this.setRestart('corner', side, gx, ty < PITCH_W / 2 ? 0 : PITCH_W);
    } else {
      const d = this.nearest(other(side), tx, ty)!.o;
      d.x = tx; d.y = ty;
      this.giveBall(d, other(side), 'regain');
    }
  }

  private header(target: OnPitch, side: Side, assister: OnPitch | null): void {
    const xg = clamp(0.06 + this.attr(target, 'heading') / 100 * 0.1 - this.pressureOn(side, target.x, target.y) * 0.03, 0.02, 0.2);
    this.resolveShot(target, side, xg, true, assister);
  }

  private shoot(o: OnPitch, side: Side): void {
    const { xg } = this.shotXg(o, side);
    this.resolveShot(o, side, xg * this.homeBoost(side), false, this.lastPasser && this.lastPasser.st.side === side && this.lastPasser !== o ? this.lastPasser : null);
  }

  private resolveShot(o: OnPitch, side: Side, xg: number, isHeader: boolean, assister: OnPitch | null, penalty = false): void {
    const t = this.teams[side]; const dt = this.teams[other(side)];
    const gk = this.onPitch(other(side)).find((d) => FORMATIONS[dt.tactic.formation][d.slot].role === 'GK');
    const gkQ = gk ? this.attr(gk, 'goalkeeping') / 100 : 0.2;
    const pGoal = clamp(xg * (1.3 - gkQ * 0.6), 0.003, 0.95);
    t.stats.shots++; o.st.shots++; t.stats.xg += xg; o.st.xg += xg;
    const inBox = progOf(side, o.x) * PITCH_L > PITCH_L - BOX_X && o.y > BOX_Y0 && o.y < BOX_Y1;
    if (inBox || isHeader || penalty) t.stats.shotsByZone.box++; else t.stats.shotsByZone.outside++;
    if (xg >= 0.3) t.stats.bigChances++;
    if (assister) assister.st.keyPasses++;
    const gx = goalX(side);
    this.ballX = gx; this.ballY = PITCH_W / 2 + this.rngShot.range(-3, 3);
    const how = penalty ? ' penaltıdan' : isHeader ? ' kafayla' : '';
    const r = this.rngShot.next();
    this.owner = null;
    if (r < pGoal) {
      t.stats.goals++; t.stats.onTarget++; o.st.goals++;
      if (assister && !penalty) assister.st.assists++;
      this.stoppageEvents++;
      this.event('goal', side, o, `GOL! ${o.p.name}${how} attı${assister && !penalty ? ` (asist: ${assister.p.name})` : ''}.`, { xg, x: o.x, y: o.y, otherId: assister && !penalty ? assister.p.id : undefined });
      this.setRestart('kickoff', other(side), PITCH_L / 2, PITCH_W / 2);
      return;
    }
    const pressure = this.pressureOn(side, o.x, o.y);
    const rest = this.rngShot.next();
    const pBlock = penalty || isHeader ? 0.05 : clamp(0.1 + 0.2 * pressure + 0.08 * this.coneBlockers(side, o.x, o.y), 0.08, 0.5);
    const pSave = penalty ? 0.7 : 0.45;
    if (rest < pBlock) {
      this.event('block', side, o, `${o.p.name}'in şutu engellendi.`, { xg, x: o.x, y: o.y });
      if (this.rngShot.chance(0.25)) { t.stats.corners++; this.setRestart('corner', side, gx, this.ballY < PITCH_W / 2 ? 0 : PITCH_W); }
      else { const d = this.nearest(other(side), o.x, o.y)!.o; this.giveBall(d, other(side), 'regain'); }
    } else if (rest < pBlock + (1 - pBlock) * pSave) {
      t.stats.onTarget++;
      if (gk) gk.st.saves++;
      this.event('save', side, o, `${o.p.name}${how} vurdu, ${gk?.p.name ?? 'kaleci'} kurtardı.`, { xg, x: o.x, y: o.y, otherId: gk?.p.id });
      if (this.rngShot.chance(0.2)) { t.stats.corners++; this.setRestart('corner', side, gx, this.ballY < PITCH_W / 2 ? 0 : PITCH_W); }
      else if (gk) { gk.x = gx === PITCH_L ? PITCH_L - 3 : 3; gk.y = PITCH_W / 2; this.giveBall(gk, other(side), 'regain'); this.cooldown = 3; }
    } else {
      const wood = this.rngShot.chance(0.05);
      this.event(wood ? 'woodwork' : 'miss', side, o, wood ? `${o.p.name} direğe nişanladı!` : `${o.p.name}${how} vurdu, top dışarıda.`, { xg, x: o.x, y: o.y });
      this.setRestart('goalkick', other(side), gx, PITCH_W / 2);
    }
  }

  /** Uzun top / uzaklaştırma: pas hattı değil, düşme bölgesindeki hava/ikinci top mücadelesi belirler. */
  private clear(o: OnPitch, side: Side): void {
    const t = this.teams[side];
    const fwds = this.onPitch(side).filter((a) => ['ST', 'W', 'AM'].includes(FORMATIONS[t.tactic.formation][a.slot].role));
    const target = fwds.length ? fwds[this.rngDecide.int(0, fwds.length - 1)] : this.onPitch(side)[0];
    const len = this.rngDecide.range(32, 48);
    const tProg = clamp(progOf(side, o.x) + len / PITCH_L, 0.35, 0.8);
    const tx = side === 0 ? tProg * PITCH_L : PITCH_L - tProg * PITCH_L;
    const ty = clamp(target.y + this.rngDecide.range(-8, 8), 4, PITCH_W - 4);
    const att = this.nearest(side, tx, ty)!; const def = this.nearest(other(side), tx, ty)!;
    const aScore = -att.d + this.attr(att.o, 'heading') / 12 + this.attr(o, 'passing') / 25;
    const dScore = -def.d + this.attr(def.o, 'heading') / 12 + 1.5;
    const pWin = clamp(0.5 + (aScore - dScore) * 0.06, 0.15, 0.75);
    const win = this.rngDuel.chance(pWin);
    t.stats.passes++; o.st.passes++;
    const dur = Math.max(2, Math.ceil(dist(o.x, o.y, tx, ty) / 22));
    this.transit = {
      fromX: o.x, fromY: o.y, toX: tx, toY: ty, start: this.tick, end: this.tick + dur, side, passer: o,
      outcome: win ? 'complete' : 'intercept', receiver: win ? att.o : def.o, kind: 'clear', progressive: true, key: false,
    };
    this.owner = null; this.lastPasser = o;
  }

  // ------------------------------------------------------------------ duran toplar

  private setRestart(type: Restart, side: Side, x: number, y: number, fouled?: OnPitch): void {
    const pause = { kickoff: 50, goalkick: 22, throwin: 12, freekick: 24, corner: 30, penalty: 45 }[type];
    this.owner = null; this.transit = null;
    this.ballX = clamp(x, 0, PITCH_L); this.ballY = clamp(y, 0, PITCH_W);
    this.restart = { type, side, at: this.tick + pause, x: this.ballX, y: this.ballY };
    this.lastPasser = type === 'freekick' || type === 'penalty' ? fouled ?? null : null;
    if (type === 'kickoff') this.kickoffReset(side);
  }

  private kickoffReset(side: Side): void {
    this.restart = { type: 'kickoff', side, at: this.tick + (this.tick === 0 ? 1 : 40), x: PITCH_L / 2, y: PITCH_W / 2 };
    this.ballX = PITCH_L / 2; this.ballY = PITCH_W / 2;
  }

  private takeRestart(): void {
    const r = this.restart!; this.restart = null;
    const t = this.teams[r.side];
    const players = this.onPitch(r.side);
    const form = FORMATIONS[t.tactic.formation];
    let taker: OnPitch;
    if (r.type === 'goalkick') taker = players.find((o) => form[o.slot].role === 'GK') ?? players[0];
    else if (r.type === 'penalty') taker = players.slice().sort((a, b) => (b.p.attrs.finishing + b.p.attrs.composure) - (a.p.attrs.finishing + a.p.attrs.composure))[0];
    else if (r.type === 'kickoff') taker = players.filter((o) => form[o.slot].role !== 'GK').sort((a, b) => dist(a.x, a.y, r.x, r.y) - dist(b.x, b.y, r.x, r.y))[0];
    else if (r.type === 'corner') taker = players.filter((o) => form[o.slot].role !== 'GK').sort((a, b) => b.p.attrs.passing - a.p.attrs.passing)[0];
    else taker = players.filter((o) => form[o.slot].role !== 'GK').sort((a, b) => dist(a.x, a.y, r.x, r.y) - dist(b.x, b.y, r.x, r.y))[0] ?? players[0];
    taker.x = r.x; taker.y = r.y;
    this.giveBall(taker, r.side, 'restart');
    if (r.type === 'penalty') {
      this.event('penalty', r.side, taker, `Penaltı! ${taker.p.name} topun başında.`);
      taker.x = r.side === 0 ? PITCH_L - 11 : 11; taker.y = PITCH_W / 2;
      const xg = 0.76 * (0.85 + 0.3 * this.attr(taker, 'composure') / 100);
      this.resolveShot(taker, r.side, clamp(xg, 0.6, 0.85), false, null, true);
      return;
    }
    if (r.type === 'corner') { this.corner(taker, r.side); return; }
    if (r.type === 'freekick') {
      const d = dist(r.x, r.y, goalX(r.side), PITCH_W / 2);
      if (d < 28 && Math.abs(r.y - PITCH_W / 2) < 18) {
        const best = players.slice().sort((a, b) => (b.p.attrs.finishing + b.p.attrs.passing) - (a.p.attrs.finishing + a.p.attrs.passing))[0];
        best.x = r.x; best.y = r.y; this.giveBall(best, r.side, 'restart');
        const xg = clamp(0.09 - (d - 18) * 0.004, 0.03, 0.1) * (0.8 + 0.4 * best.p.attrs.finishing / 100);
        this.resolveShot(best, r.side, xg, false, null);
        return;
      }
    }
    this.cooldown = 0;
  }

  private corner(taker: OnPitch, side: Side): void {
    this.stoppageEvents += 0.2;
    const t = this.teams[side];
    const attackers = this.onPitch(side).filter((a) => a !== taker && FORMATIONS[t.tactic.formation][a.slot].role !== 'GK');
    const target = attackers.sort((a, b) => b.p.attrs.heading - a.p.attrs.heading)[this.rngSet.int(0, 2)] ?? attackers[0];
    const gx = goalX(side);
    const tx = gx === PITCH_L ? PITCH_L - 8 : 8, ty = PITCH_W / 2 + this.rngSet.range(-5, 5);
    const defs = this.onPitch(other(side));
    const defBest = defs.reduce((m, d) => Math.max(m, this.attr(d, 'heading')), 0);
    const pWin = clamp(0.2 + (this.attr(target, 'heading') - defBest) / 200 + this.attr(taker, 'passing') / 1000, 0.1, 0.38);
    this.ballX = tx; this.ballY = ty;
    if (this.rngSet.chance(pWin)) { target.x = tx; target.y = ty; this.header(target, side, taker); }
    else {
      const d = this.nearest(other(side), tx, ty)!.o;
      this.giveBall(d, other(side), 'regain');
    }
  }

  // ------------------------------------------------------------------ komutlar, YZ menajer, değişiklikler

  private applyCommands(): void {
    while (this.commands.length && this.commands[0].tick <= this.tick) {
      const c = this.commands.shift()!;
      const t = this.teams[c.side];
      if (c.type === 'tactic') this.setTactic(t, c.tactic, 'Teknik direktör taktiği değiştirdi');
      else this.substitute(t, c.outId, c.inId);
    }
  }

  private setTactic(t: TeamState, tac: TacticPreset, why: string): void {
    const formationChanged = tac.formation !== t.tactic.formation;
    t.tactic = { ...tac };
    if (formationChanged) {
      for (const o of t.slots) if (o) o.fit = roleFit(o.p.role, o.p.altRoles, FORMATIONS[tac.formation][o.slot].role);
    }
    this.event('tactic', t.side, undefined, `${t.setup.club.short}: ${why}.`);
  }

  substitute(t: TeamState, outId: string, inId: string): boolean {
    if (t.subsUsed >= 5) return false;
    const idx = t.slots.findIndex((s) => s && s.p.id === outId && !s.sentOff);
    const bi = t.bench.findIndex((p) => p.id === inId);
    if (idx < 0 || bi < 0) return false;
    const out = t.slots[idx]!; const inP = t.bench.splice(bi, 1)[0];
    const role = FORMATIONS[t.tactic.formation][idx].role;
    const op: OnPitch = { p: inP, slot: idx, x: out.x, y: out.y, fitness: inP.fitness, fit: roleFit(inP.role, inP.altRoles, role), yellow: 0, sentOff: false, st: newPlayerStats(inP.id, t.side), enteredTick: this.tick };
    out.st.minutes = Math.round((this.clockSeconds() - this.clockSeconds(out.enteredTick)) / 60);
    out.st.endFitness = out.fitness;
    (out as OnPitch & { subbedOff?: boolean }).subbedOff = true;
    t.slots[idx] = op; t.all.push(op); t.subsUsed++;
    if (this.owner === out) this.owner = op;
    this.stoppageEvents += 0.5;
    this.rosterChanges.push({ tick: this.tick, side: t.side, slot: idx, playerId: inP.id });
    this.event('sub', t.side, op, `Değişiklik: ${inP.name} oyuna girdi, ${out.p.name} çıktı.`, { otherId: out.p.id });
    return true;
  }

  private aiManage(): void {
    const minute = this.clockSeconds() / 60;
    for (const t of this.teams) {
      const s = t.side;
      const diff = t.stats.goals - this.teams[other(s)].stats.goals;
      // Taktik: yapay zekâ menajer
      if (t.setup.aiManager && this.half === 2) {
        if (minute >= 60 && diff < 0 && !this.aiFlags.has(`${s}chase60`) && t.tactic.mentality !== 'attacking') {
          this.aiFlags.add(`${s}chase60`);
          this.setTactic(t, { ...t.tactic, mentality: 'attacking', pressing: t.tactic.pressing === 'low' ? 'mid' : 'high' }, 'Geride olduğu için hücuma döndü');
          this.decisions.push({ tick: this.tick, side: s, text: `${Math.floor(minute)}': ${diff} gol geride → hücumcu anlayış ve daha yüksek pres.` });
        }
        if (minute >= 75 && diff === 1 && !this.aiFlags.has(`${s}hold75`)) {
          this.aiFlags.add(`${s}hold75`);
          this.setTactic(t, { ...t.tactic, mentality: 'defensive', line: 'deep', pressing: 'low' }, 'Skoru korumak için geri çekildi');
          this.decisions.push({ tick: this.tick, side: s, text: `${Math.floor(minute)}': 1 gol önde → temkinli anlayış, derin savunma hattı.` });
        }
      }
      // Değişiklikler: yardımcı antrenör
      if (t.setup.autoSubs && this.half === 2 && t.subsUsed < 5 && (this.tick % 300 === 0) && minute >= 58) {
        const tired = this.onPitch(s).filter((o) => FORMATIONS[t.tactic.formation][o.slot].role !== 'GK')
          .filter((o) => o.fitness < 0.62 || (o.yellow > 0 && minute > 65)).sort((a, b) => a.fitness - b.fitness);
        for (const o of tired.slice(0, 2)) {
          const role = FORMATIONS[t.tactic.formation][o.slot].role;
          const cand = t.bench.filter((p) => p.role !== 'GK').map((p) => ({ p, v: roleFit(p.role, p.altRoles, role) * overall(p) }))
            .sort((a, b) => b.v - a.v)[0];
          if (cand && cand.v > overall(o.p) * 0.82 && this.substitute(t, o.p.id, cand.p.id)) {
            this.decisions.push({ tick: this.tick, side: s, text: `${Math.floor(minute)}': ${o.p.name} yoruldu (kondisyon %${Math.round(o.fitness * 100)}) → ${cand.p.name}.` });
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------ ana döngü

  private recordFrame(): void {
    const own = this.transit ? this.transit.side : this.owner ? this.ownerSide : -1;
    this.frameBuf.push(this.ballX, this.ballY, own);
    for (const t of this.teams) for (let i = 0; i < 11; i++) {
      const o = t.slots[i];
      if (!o || o.sentOff) this.frameBuf.push(-1, -1);
      else this.frameBuf.push(o.x, o.y);
    }
    for (const t of this.teams) for (let i = 0; i < 11; i++) {
      const o = t.slots[i];
      this.frameBuf.push(!o || o.sentOff ? 0 : o.fitness);
    }
  }

  step(): void {
    this.applyCommands();
    this.aiManage();
    // top konumu
    if (this.transit) {
      const tr = this.transit;
      const k = clamp((this.tick - tr.start) / (tr.end - tr.start), 0, 1);
      this.ballX = tr.fromX + (tr.toX - tr.fromX) * k; this.ballY = tr.fromY + (tr.toY - tr.fromY) * k;
      if (this.tick >= tr.end) this.resolveTransit();
    } else if (this.restart) {
      if (this.tick >= this.restart.at) this.takeRestart();
    } else if (this.owner) {
      if (this.owner.sentOff) this.owner = null;
      else this.carrierAct();
    }
    if (!this.owner && !this.transit && !this.restart) {
      // sahipsiz top: en yakın oyuncu alır
      const a = this.nearest(0, this.ballX, this.ballY), b = this.nearest(1, this.ballX, this.ballY);
      const pick = !b || (a && a.d <= b.d) ? a! : b;
      const side: Side = pick === a ? 0 : 1;
      this.giveBall(pick.o, side, 'regain');
    }
    this.moveTeams();
    if (this.owner) { this.ballX = this.owner.x; this.ballY = this.owner.y; }
    // istatistik
    const pSide = this.transit ? this.transit.side : this.owner ? this.ownerSide : null;
    if (pSide !== null) {
      const ts = this.teams[pSide].stats;
      ts.possessionTicks++;
      const pr = progOf(pSide, this.ballX);
      ts.territory[pr < 1 / 3 ? 0 : pr < 2 / 3 ? 1 : 2]++;
    }
    this.recordFrame();
    this.tick++;
    this.justHalftime = this.clockControl();
  }

  /** Yarı/maç sonu kontrolü. İlk yarı bu adımda bittiyse true döner. */
  private clockControl(): boolean {
    if (this.half === 1 && this.tick === HALF) {
      this.h1End = HALF + Math.round(clamp(60 + this.stoppageEvents * 25, 60, 300) / 60) * 60;
    }
    if (this.half === 1 && this.tick >= this.h1End && this.tick > HALF) {
      this.event('halftime', 0, undefined, `İlk yarı sona erdi: ${this.teams[0].stats.goals}-${this.teams[1].stats.goals}.`);
      this.half = 2;
      this.halftimeTick = this.tick;
      this.stoppageEvents = 0;
      this.setRestart('kickoff', 1, PITCH_L / 2, PITCH_W / 2);
      for (const t of this.teams) for (const o of this.onPitch(t.side)) o.fitness = Math.min(1, o.fitness + 0.06); // devre arası toparlanma
      return true;
    }
    if (this.half === 2 && this.h2End === 0 && this.clockSeconds() >= 2 * HALF) {
      const extra = Math.round(clamp(120 + this.stoppageEvents * 25, 120, 420) / 60) * 60;
      this.h2End = this.tick + extra;
    }
    if (this.half === 2 && this.h2End > 0 && this.tick >= this.h2End && !this.finished) {
      this.finished = true;
      this.event('fulltime', 0, undefined, `Maç bitti: ${this.teams[0].stats.goals}-${this.teams[1].stats.goals}.`);
    }
    return false;
  }

  run(stopAt: 'halftime' | 'end' = 'end'): MatchResult {
    while (!this.finished) {
      this.step();
      if (this.justHalftime && stopAt === 'halftime') break;
    }
    return this.result();
  }

  result(): MatchResult {
    const players: PlayerMatchStats[] = [];
    for (const t of this.teams) {
      let fitSum = 0, n = 0;
      for (const o of t.all) {
        const st = o.st;
        const subbed = (o as OnPitch & { subbedOff?: boolean }).subbedOff;
        if (!subbed) {
          st.minutes = Math.round((this.clockSeconds() - this.clockSeconds(o.enteredTick)) / 60);
          st.endFitness = o.fitness;
        }
        if (!subbed && !o.sentOff) { fitSum += o.fitness; n++; }
        st.rating = rate(st, t.stats.goals, this.teams[other(t.side)].stats.goals, FORMATIONS[t.tactic.formation][o.slot]?.role ?? 'CM');
        players.push({ ...st });
      }
      t.stats.endFitness = n ? fitSum / n : 0;
    }
    const totalTicks = this.frameBuf.length / FRAME_STRIDE;
    return {
      matchId: this.input.matchId,
      seed: this.input.seed,
      engineVersion: ENGINE_VERSION,
      score: [this.teams[0].stats.goals, this.teams[1].stats.goals],
      events: this.events.slice(),
      stats: [structuredClone(this.teams[0].stats), structuredClone(this.teams[1].stats)],
      players,
      frames: { ticks: totalTicks, stride: FRAME_STRIDE, data: new Float32Array(this.frameBuf), playerOrder: this.initialOrder, rosterChanges: this.rosterChanges.slice() },
      finished: this.finished,
      lastTick: this.tick,
      halftimeTick: this.halftimeTick,
      finalTactics: [{ ...this.teams[0].tactic }, { ...this.teams[1].tactic }],
      decisions: this.decisions.slice(),
    };
  }
}

export function overall(p: Player): number {
  const a = p.attrs;
  switch (p.role) {
    case 'GK': return a.goalkeeping * 0.7 + a.positioning * 0.15 + a.composure * 0.15;
    case 'CB': return a.tackling * 0.3 + a.positioning * 0.25 + a.heading * 0.2 + a.pace * 0.1 + a.composure * 0.15;
    case 'FB': return a.pace * 0.25 + a.tackling * 0.25 + a.stamina * 0.2 + a.passing * 0.15 + a.positioning * 0.15;
    case 'DM': return a.tackling * 0.3 + a.positioning * 0.25 + a.passing * 0.25 + a.stamina * 0.1 + a.composure * 0.1;
    case 'CM': return a.passing * 0.3 + a.vision * 0.25 + a.stamina * 0.15 + a.tackling * 0.15 + a.composure * 0.15;
    case 'AM': return a.vision * 0.3 + a.passing * 0.25 + a.dribbling * 0.25 + a.finishing * 0.1 + a.composure * 0.1;
    case 'W': return a.pace * 0.3 + a.dribbling * 0.3 + a.passing * 0.2 + a.finishing * 0.1 + a.stamina * 0.1;
    case 'ST': return a.finishing * 0.4 + a.composure * 0.2 + a.pace * 0.15 + a.heading * 0.15 + a.dribbling * 0.1;
  }
}

function rate(st: PlayerMatchStats, gf: number, ga: number, role: string): number {
  if (st.minutes < 1) return 6;
  let r = 6.2 + st.goals * 1.0 + st.assists * 0.6 + st.keyPasses * 0.15 + st.tackles * 0.1 + st.interceptions * 0.08 + st.saves * 0.25 + st.xg * 0.6;
  if (st.passes >= 10) r += (st.passesCompleted / st.passes - 0.8) * 2;
  r -= st.fouls * 0.08 + st.yellow * 0.3 + (st.red ? 1.5 : 0);
  if (role === 'GK' || role === 'CB' || role === 'FB') r -= ga * 0.25 - (ga === 0 ? 0.4 : 0);
  r += gf > ga ? 0.3 : gf < ga ? -0.3 : 0;
  return Math.round(clamp(r, 3, 10) * 10) / 10;
}

function pointInTri(px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  const s1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  const s2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
  const s3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
  return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const t = projT(px, py, ax, ay, bx, by);
  return dist(px, py, ax + (bx - ax) * t, ay + (by - ay) * t);
}
function projT(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay; const l2 = dx * dx + dy * dy;
  if (l2 === 0) return 0;
  return clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
}

/** Saf fonksiyon: aynı girdi → aynı sonuç. */
export function simulateMatch(input: MatchInput): MatchResult {
  return new MatchSim(input).run(input.stopAt ?? 'end');
}
