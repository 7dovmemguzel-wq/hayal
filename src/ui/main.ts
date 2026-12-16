/**
 * Hayal arayüzü (ilk dikey dilim): Kulüp seçimi → Hazırlık (kadro + taktik + rakip raporu) → Maç (2D) → Sonuç.
 * Arayüz yalnızca sunum katmanıdır: tüm oyun kararları src/sim içinde, simülasyon Web Worker'da koşar.
 */
import './style.css';
import { planMatch, type AiPlan } from '../sim/ai';
import { explainMatch, CAVEAT } from '../sim/analysis';
import { overall } from '../sim/engine';
import { overallRange, attrRange } from '../sim/knowledge';
import { autoLineup, clubPlayers, loadWorld, teamStrength, validateLineup } from '../sim/setup';
import { FORMATIONS, FORMATION_IDS, LINE, MENTALITY, PASSING, PRESSING, WIDTH, roleFit, describeTactic } from '../sim/tactics';
import type { LabSummary } from '../sim/batch';
import type { Club, Lineup, MatchCommand, MatchInput, MatchResult, Player, Side, TacticPreset, TeamSetup, World } from '../sim/types';
import { drawFormation, drawFrame, rosterAt, type TeamLook } from './pitch';

// ------------------------------------------------------------------ worker köprüsü
const worker = new Worker(new URL('./simWorker.ts', import.meta.url), { type: 'module' });
let reqId = 0;
const pending = new Map<number, (v: { ok: boolean; result?: unknown; error?: string; ms?: number }) => void>();
worker.onmessage = (ev) => { const cb = pending.get(ev.data.id); if (cb) { pending.delete(ev.data.id); cb(ev.data); } };
function call<T>(msg: object): Promise<{ result: T; ms?: number }> {
  const id = ++reqId;
  return new Promise((res, rej) => {
    pending.set(id, (v) => (v.ok ? res({ result: v.result as T, ms: v.ms }) : rej(new Error(v.error))));
    worker.postMessage({ id, ...msg });
  });
}

// ------------------------------------------------------------------ durum
type Screen = 'club' | 'prep' | 'match' | 'result';
const ROLE_TR: Record<Player['role'], string> = { GK: 'KL', CB: 'STP', FB: 'BEK', DM: 'DOS', CM: 'MO', AM: 'OOS', W: 'KNT', ST: 'FV' };
const SCOUT_KNOWLEDGE = 0.55;

interface State {
  screen: Screen;
  world: World;
  myId: string; oppId: string; home: boolean;
  tactic: TacticPreset; lineup: Lineup; autoSubs: boolean; aiAssist: boolean;
  selSlot: number | null;
  oppPlan: AiPlan | null;
  seed: string; matchNo: number;
  startTactic: TacticPreset | null;
  commands: MatchCommand[];
  result: MatchResult | null;
  simMs: number;
  playT: number; playing: boolean; speed: number; highlights: boolean;
  htShown: boolean; modal: null | 'halftime' | 'change';
  draftTactic: TacticPreset | null; draftSubs: { out: string; in: string }[];
  lab: { running: boolean; alt: TacticPreset; out: [LabSummary, LabSummary] | null; n: number } | null;
}

const S: State = {
  screen: 'club', world: loadWorld(), myId: '', oppId: '', home: true,
  tactic: { formation: '4-4-2', mentality: 'balanced', pressing: 'mid', line: 'normal', passing: 'mixed', width: 'normal' },
  lineup: { slots: [], bench: [] }, autoSubs: true, aiAssist: false, selSlot: null, oppPlan: null,
  seed: '', matchNo: 1, startTactic: null, commands: [], result: null, simMs: 0,
  playT: 0, playing: false, speed: 1, highlights: false, htShown: false, modal: null, draftTactic: null, draftSubs: [], lab: null,
};

const app = document.getElementById('app')!;
const club = (id: string) => S.world.clubs.find((c) => c.id === id)!;
const players = (id: string) => clubPlayers(S.world, club(id));
const pById = new Map<string, Player>(Object.values(S.world.players).map((p) => [p.id, p]));
const mySide = (): Side => (S.home ? 0 : 1);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const r0 = (n: number) => Math.round(n);

function crest(c: Club) {
  return `<div class="crest" style="background:${c.colors.primary};color:${c.colors.text};border-color:${c.colors.secondary}">${esc(c.short)}</div>`;
}

// ------------------------------------------------------------------ çerçeve
function render() {
  const steps: [Screen, string][] = [['club', 'Kulüp'], ['prep', 'Hazırlık'], ['match', 'Maç'], ['result', 'Sonuç']];
  app.innerHTML = `
    <div class="top">
      <div class="brand">HAYAL<span>Teknik Direktör Defteri · dikey dilim 0.1</span></div>
      <div class="steps">${steps.map(([k, l]) => `<div class="s ${S.screen === k ? 'on' : ''}">${l}</div>`).join('')}</div>
    </div>
    <main id="main"></main>`;
  const main = document.getElementById('main')!;
  if (S.screen === 'club') renderClub(main);
  else if (S.screen === 'prep') renderPrep(main);
  else if (S.screen === 'match') renderMatch(main);
  else renderResult(main);
}

// ------------------------------------------------------------------ 1) kulüp seçimi
function renderClub(main: HTMLElement) {
  const cards = S.world.clubs.map((c) => {
    const ps = clubPlayers(S.world, c);
    const lu = autoLineup(ps, c.identity.formation);
    const str = teamStrength(ps, lu, c.identity.formation);
    const cls = c.id === S.myId ? 'sel' : c.id === S.oppId ? 'opp' : '';
    return `<button class="club ${cls}" data-club="${c.id}">
      <div class="row">${crest(c)}<div><div><b>${esc(c.name)}</b></div><div class="small muted">${esc(c.city)} · itibar ${c.reputation}</div></div></div>
      <div style="margin-top:8px"><span class="badge">Kadro gücü ${str.toFixed(0)}</span><span class="badge">${c.identity.formation}</span>
      <span class="badge">${MENTALITY[c.identity.mentality].label}</span><span class="badge">Pres ${PRESSING[c.identity.pressing].label}</span></div>
      ${c.id === S.myId ? '<div class="small" style="color:var(--chalk);margin-top:6px">Senin kulübün</div>' : c.id === S.oppId ? '<div class="small" style="color:var(--accent);margin-top:6px">Rakip</div>' : ''}
    </button>`;
  }).join('');
  main.innerHTML = `
    <h1>Kulübünü seç</h1>
    <p class="muted">Önce yöneteceğin kulübe, sonra rakibe tıkla. Bu dilimde tek bir hazırlık maçı oynanır; lig ve sezon sonraki adımda geliyor. Bütün kulüpler ve oyuncular kurgusaldır.</p>
    <div class="clubs">${cards}</div>
    <div class="row" style="margin-top:16px">
      <label class="tog"><input type="checkbox" id="home" ${S.home ? 'checked' : ''}/> Ev sahibi biziz</label>
      <div class="spacer"></div>
      <button class="btn primary" id="go" ${S.myId && S.oppId ? '' : 'disabled'}>Hazırlığa geç →</button>
    </div>`;
  main.querySelectorAll<HTMLButtonElement>('[data-club]').forEach((b) => b.onclick = () => {
    const id = b.dataset.club!;
    if (!S.myId || (S.myId && S.oppId)) { S.myId = id; S.oppId = ''; }
    else if (id !== S.myId) S.oppId = id;
    render();
  });
  (main.querySelector('#home') as HTMLInputElement).onchange = (e) => { S.home = (e.target as HTMLInputElement).checked; };
  (main.querySelector('#go') as HTMLButtonElement).onclick = () => {
    const c = club(S.myId);
    S.tactic = { ...c.identity };
    S.lineup = autoLineup(players(S.myId), S.tactic.formation);
    S.selSlot = null;
    refreshOppPlan();
    S.screen = 'prep'; render();
  };
}

function refreshOppPlan() {
  const oc = club(S.oppId);
  S.oppPlan = planMatch(players(S.oppId), oc.identity, players(S.myId), S.lineup, S.tactic.formation, !S.home);
}

// ------------------------------------------------------------------ 2) hazırlık
function segmented<K extends string>(name: string, current: K, opts: Record<K, { label: string; desc: string }>) {
  return `<div class="instr"><h3>${name}</h3><div class="seg">${(Object.keys(opts) as K[]).map((k) => `<button data-instr="${name}" data-v="${k}" class="${k === current ? 'on' : ''}">${opts[k].label}</button>`).join('')}</div>
  <div class="desc">${opts[current].desc}</div></div>`;
}

function fitBar(f: number) {
  const c = f > 0.85 ? 'var(--good)' : f > 0.65 ? 'var(--accent)' : 'var(--bad)';
  return `<span class="fitbar"><i style="width:${r0(f * 100)}%;background:${c}"></i></span>`;
}

function renderPrep(main: HTMLElement) {
  const me = club(S.myId), opp = club(S.oppId);
  const ps = players(S.myId);
  const slots = FORMATIONS[S.tactic.formation];
  const issues = validateLineup(ps, S.lineup, S.tactic.formation);
  const errors = issues.filter((i) => i.level === 'error');
  const inXI = new Map(S.lineup.slots.map((id, i) => [id, i]));
  const benchSet = new Set(S.lineup.bench);
  const sorted = [...ps].sort((a, b) => (inXI.has(a.id) ? 0 : benchSet.has(a.id) ? 1 : 2) - (inXI.has(b.id) ? 0 : benchSet.has(b.id) ? 1 : 2) || (inXI.get(a.id) ?? 0) - (inXI.get(b.id) ?? 0) || overall(b) - overall(a));
  const selRole = S.selSlot !== null ? slots[S.selSlot].role : null;
  const rows = sorted.map((p) => {
    const where = inXI.has(p.id) ? slots[inXI.get(p.id)!].label : benchSet.has(p.id) ? 'Yedek' : '—';
    const fitHere = selRole ? roleFit(p.role, p.altRoles, selRole) : null;
    return `<tr class="pick ${inXI.has(p.id) ? 'inxi' : ''} ${S.selSlot !== null && inXI.get(p.id) === S.selSlot ? 'target' : ''}" data-player="${p.id}">
      <td>${p.shirt}</td><td>${esc(p.name)}</td><td>${ROLE_TR[p.role]}${p.altRoles.length ? `<span class="muted small"> /${p.altRoles.map((r) => ROLE_TR[r]).join('/')}</span>` : ''}</td>
      <td class="num">${p.age}</td><td class="num"><b>${r0(overall(p))}</b></td>
      <td class="num">${p.attrs.pace}</td><td class="num">${p.attrs.passing}</td><td class="num">${p.attrs.tackling}</td><td class="num">${p.attrs.finishing}</td><td class="num">${p.attrs.stamina}</td>
      <td>${fitBar(p.fitness)}</td><td class="small">${where}${fitHere !== null ? ` <span class="${fitHere >= 0.94 ? '' : fitHere >= 0.84 ? 'warn' : 'err'}">(${r0(fitHere * 100)}%)</span>` : ''}</td></tr>`;
  }).join('');

  const plan = S.oppPlan!;
  const opps = players(S.oppId);
  const oppXI = plan.lineup.slots.map((id) => opps.find((p) => p.id === id)!);
  const oppRows = oppXI.map((p, i) => {
    const o = overallRange(p, SCOUT_KNOWLEDGE, `scout-${S.myId}`);
    const pace = attrRange(p, 'pace', SCOUT_KNOWLEDGE, `scout-${S.myId}`);
    return `<tr><td class="small">${FORMATIONS[plan.tactic.formation][i].label}</td><td>${esc(p.name)}</td><td class="num">${o.lo}–${o.hi}</td><td class="num">${pace.lo}–${pace.hi}</td></tr>`;
  }).join('');
  const myStr = teamStrength(ps, S.lineup, S.tactic.formation);

  main.innerHTML = `
  <div class="row" style="margin-bottom:12px">${crest(me)}<h1 style="margin:0">${esc(me.name)}</h1><span class="muted">vs</span>${crest(opp)}<h2 style="margin:0">${esc(opp.name)}</h2>
    <span class="badge">${S.home ? 'İç saha' : 'Deplasman'}</span><div class="spacer"></div>
    <button class="btn ghost" id="back">← Kulüp seçimi</button><button class="btn primary" id="play" ${errors.length ? 'disabled' : ''}>Maça çık →</button></div>
  <div class="grid g3">
    <div class="card">
      <div class="row"><h2>Kadro</h2><span class="muted small">İlk 11 gücü ${myStr.toFixed(1)}</span><div class="spacer"></div><button class="btn sm" id="auto">Yardımcı antrenör önersin</button></div>
      <p class="small muted">Sahadaki bir mevkiye tıkla, sonra listeden oyuncu seç. Parantezdeki yüzde, oyuncunun o mevkideki verimi.</p>
      <div style="max-height:560px;overflow:auto"><table><thead><tr><th>#</th><th>Oyuncu</th><th>Mevki</th><th class="num">Yaş</th><th class="num">Güç</th><th class="num">Hız</th><th class="num">Pas</th><th class="num">Top kapma</th><th class="num">Bitiricilik</th><th class="num">Day.</th><th>Kondisyon</th><th>Yeri</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>
    <div class="card">
      <h2>Diziliş</h2>
      <canvas id="form" class="pitch" width="440" height="460"></canvas>
      <div class="issues" style="margin-top:8px">${issues.map((i) => `<div class="${i.level === 'error' ? 'err' : 'warn'}">${i.level === 'error' ? '✖' : '!'} ${esc(i.text)}</div>`).join('') || '<div class="muted">Kadro geçerli.</div>'}</div>
      <h3 style="margin-top:12px">Yetki devri</h3>
      <label class="tog"><input type="checkbox" id="autosubs" ${S.autoSubs ? 'checked' : ''}/> Oyuncu değişikliklerini yardımcı antrenör yapsın (yorgunluk ve kart durumuna göre)</label>
      <label class="tog"><input type="checkbox" id="aiassist" ${S.aiAssist ? 'checked' : ''}/> Maç içi taktik ayarlarını yardımcı antrenör yapsın (skora göre)</label>
    </div>
    <div class="card">
      <h2>Taktik</h2>
      <div class="instr"><h3>Diziliş</h3><select id="formation">${FORMATION_IDS.map((f) => `<option ${f === S.tactic.formation ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
      ${segmented('Anlayış', S.tactic.mentality, MENTALITY)}
      ${segmented('Pres', S.tactic.pressing, PRESSING)}
      ${segmented('Savunma hattı', S.tactic.line, LINE)}
      ${segmented('Pas', S.tactic.passing, PASSING)}
      ${segmented('Genişlik', S.tactic.width, WIDTH)}
      <h2 style="margin-top:14px">Rakip raporu</h2>
      <p class="small muted">Gözlemci tahmini: rakibin beklenen yaklaşımı ve oyuncu güçleri <b>aralık</b> olarak (bilgi düzeyi %${r0(SCOUT_KNOWLEDGE * 100)}). Gerçek değer aralığın içinde, ama tam yeri bilinmiyor.</p>
      <div class="small" style="margin-bottom:6px"><b>${esc(describeTactic(plan.tactic))}</b></div>
      <ul class="small muted" style="margin:0 0 8px 16px;padding:0">${plan.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
      <table><thead><tr><th></th><th>Oyuncu</th><th class="num">Güç</th><th class="num">Hız</th></tr></thead><tbody>${oppRows}</tbody></table>
    </div>
  </div>`;

  const cv = main.querySelector('#form') as HTMLCanvasElement;
  const ctx = cv.getContext('2d')!;
  const names = S.lineup.slots.map((id) => { const p = pById.get(id); return p ? p.name.split(' ').slice(-1)[0] : '?'; });
  const fits = S.lineup.slots.map((id, i) => { const p = pById.get(id); return p ? roleFit(p.role, p.altRoles, slots[i].role) : 0; });
  const pos = drawFormation(ctx, cv.width, cv.height, S.tactic.formation, names, S.selSlot, fits);
  cv.onclick = (e) => {
    const rect = cv.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (cv.width / rect.width), y = (e.clientY - rect.top) * (cv.height / rect.height);
    let best = -1, bd = 22;
    pos.forEach((p, i) => { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = i; } });
    S.selSlot = best >= 0 ? (S.selSlot === best ? null : best) : null;
    render();
  };
  main.querySelectorAll<HTMLTableRowElement>('[data-player]').forEach((tr) => tr.onclick = () => {
    if (S.selSlot === null) return;
    assignToSlot(tr.dataset.player!, S.selSlot);
    S.selSlot = null; refreshOppPlan(); render();
  });
  main.querySelectorAll<HTMLButtonElement>('[data-instr]').forEach((b) => b.onclick = () => {
    const key = ({ 'Anlayış': 'mentality', 'Pres': 'pressing', 'Savunma hattı': 'line', 'Pas': 'passing', 'Genişlik': 'width' } as const)[b.dataset.instr as 'Pres'];
    (S.tactic as unknown as Record<string, string>)[key] = b.dataset.v!;
    render();
  });
  (main.querySelector('#formation') as HTMLSelectElement).onchange = (e) => {
    S.tactic.formation = (e.target as HTMLSelectElement).value as TacticPreset['formation'];
    S.lineup = reslotForFormation(S.lineup, S.tactic.formation);
    refreshOppPlan(); render();
  };
  (main.querySelector('#auto') as HTMLButtonElement).onclick = () => { S.lineup = autoLineup(ps, S.tactic.formation); refreshOppPlan(); render(); };
  (main.querySelector('#autosubs') as HTMLInputElement).onchange = (e) => { S.autoSubs = (e.target as HTMLInputElement).checked; };
  (main.querySelector('#aiassist') as HTMLInputElement).onchange = (e) => { S.aiAssist = (e.target as HTMLInputElement).checked; };
  (main.querySelector('#back') as HTMLButtonElement).onclick = () => { S.screen = 'club'; render(); };
  (main.querySelector('#play') as HTMLButtonElement).onclick = () => startMatch();
}

function assignToSlot(pid: string, slot: number) {
  const lu = S.lineup;
  const cur = lu.slots[slot];
  const otherSlot = lu.slots.indexOf(pid);
  const benchIdx = lu.bench.indexOf(pid);
  if (otherSlot >= 0) { lu.slots[otherSlot] = cur; lu.slots[slot] = pid; }
  else if (benchIdx >= 0) { lu.bench[benchIdx] = cur; lu.slots[slot] = pid; }
  else {
    lu.slots[slot] = pid;
    // çıkan oyuncu yedeğe; yedek sınırı aşılırsa en zayıf yedek kadro dışına
    lu.bench.push(cur);
    if (lu.bench.length > 9) { lu.bench.sort((a, b) => overall(pById.get(b)!) - overall(pById.get(a)!)); lu.bench.length = 9; }
  }
}

/** Formasyon değişince mevcut ilk 11'i koru, sadece slotlara en uygun biçimde yeniden dağıt. */
function reslotForFormation(lu: Lineup, f: TacticPreset['formation']): Lineup {
  const ids = [...lu.slots];
  const ps = ids.map((id) => pById.get(id)!).filter(Boolean);
  const tmp = autoLineup(ps, f, 0);
  return { slots: tmp.slots, bench: lu.bench };
}

// ------------------------------------------------------------------ 3) maç
function setupFor(side: Side): TeamSetup {
  const meSide = mySide();
  if (side === meSide) {
    return { club: club(S.myId), players: players(S.myId), lineup: S.lineup, tactic: S.startTactic!, autoSubs: S.autoSubs, aiManager: S.aiAssist };
  }
  const plan = S.oppPlan!;
  return { club: club(S.oppId), players: players(S.oppId), lineup: plan.lineup, tactic: plan.tactic, autoSubs: true, aiManager: true };
}

function matchInput(): MatchInput {
  return { matchId: `friendly-${S.matchNo}`, seed: S.seed, home: setupFor(0), away: setupFor(1), commands: S.commands };
}

async function simulate() {
  const { result, ms } = await call<MatchResult>({ type: 'sim', input: matchInput() });
  S.result = result; S.simMs = ms ?? 0;
}

async function startMatch() {
  refreshOppPlan();
  S.seed = `${Date.now().toString(36)}-${S.matchNo}`;
  S.startTactic = { ...S.tactic };
  S.commands = []; S.playT = 0; S.htShown = false; S.modal = null; S.lab = null; S.result = null;
  S.screen = 'match'; render();
  await simulate();
  S.playing = true; render(); loop();
}

const looks = (): [TeamLook, TeamLook] => {
  const mk = (c: Club): TeamLook => ({ ...c.colors, shirts: new Map(clubPlayers(S.world, c).map((p) => [p.id, p.shirt])) });
  const h = club(S.home ? S.myId : S.oppId), a = club(S.home ? S.oppId : S.myId);
  const la = mk(a);
  // renk çakışmasında deplasman ikinci rengini kullanır
  if (h.colors.primary.toLowerCase() === a.colors.primary.toLowerCase()) { la.primary = a.colors.secondary; la.secondary = a.colors.primary; la.text = '#111'; }
  return [mk(h), la];
};

function clockText(t: number): string {
  const r = S.result; if (!r) return "0'";
  const ht = r.halftimeTick;
  if (ht === null || t < ht) { const m = Math.floor(t / 60) + 1; return m > 45 ? `45+${m - 45}'` : `${m}'`; }
  const m = 45 + Math.floor((t - ht) / 60) + 1; return m > 90 ? `90+${m - 90}'` : `${m}'`;
}

function highlightSegments(r: MatchResult): [number, number][] {
  const keys = r.events.filter((e) => ['goal', 'save', 'miss', 'woodwork', 'penalty', 'red', 'block'].includes(e.type));
  const segs: [number, number][] = [];
  for (const e of keys) {
    const s = Math.max(0, e.tick - 14), en = e.tick + 3;
    const last = segs[segs.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], en); else segs.push([s, en]);
  }
  return segs;
}

let raf = 0; let lastTs = 0; let toastUntil = 0; let toastText = '';
function loop() {
  cancelAnimationFrame(raf);
  lastTs = performance.now();
  const step = (ts: number) => {
    const dt = Math.min(100, ts - lastTs); lastTs = ts;
    const r = S.result;
    if (r && S.playing && !S.modal) {
      const prev = S.playT;
      const tps = [4, 12, 40, 120][S.speed] ?? 12; // simülasyon saniyesi / gerçek saniye
      S.playT = Math.min(r.frames.ticks - 1, S.playT + (dt / 1000) * tps);
      if (S.highlights) {
        const segs = highlightSegments(r);
        const inSeg = segs.some(([a, b]) => S.playT >= a && S.playT <= b);
        if (!inSeg) { const next = segs.find(([a]) => a > S.playT); S.playT = next ? next[0] : r.frames.ticks - 1; if (r.halftimeTick && prev < r.halftimeTick && S.playT >= r.halftimeTick) S.playT = r.halftimeTick; }
      }
      for (const e of r.events) if (e.tick > prev && e.tick <= S.playT && e.type === 'goal') { toastText = e.text; toastUntil = ts + 3000; }
      if (r.halftimeTick !== null && !S.htShown && S.playT >= r.halftimeTick) {
        S.playT = r.halftimeTick; S.htShown = true; openChange('halftime'); return;
      }
      if (S.playT >= r.frames.ticks - 1) { S.playing = false; drawMatch(); updateFeed(); updateHud(); showEnd(); return; }
    }
    drawMatch(ts); updateHud(); updateFeed();
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}

function drawMatch(ts = performance.now()) {
  const cv = document.getElementById('pitch') as HTMLCanvasElement | null;
  if (!cv || !S.result) return;
  drawFrame(cv.getContext('2d')!, cv.width, cv.height, S.result.frames, S.playT, looks());
  const t = document.getElementById('toast');
  if (t) { t.style.display = ts < toastUntil ? 'block' : 'none'; t.textContent = toastText; }
}

let lastFeedLen = -1;
function updateFeed() {
  const el = document.getElementById('feed'); const r = S.result; if (!el || !r) return;
  const shown = r.events.filter((e) => e.tick <= S.playT && !['kickoff', 'foul'].includes(e.type));
  if (shown.length === lastFeedLen) return; lastFeedLen = shown.length;
  el.innerHTML = shown.slice().reverse().map((e) => {
    const c = club(e.side === mySide() ? S.myId : S.oppId);
    const neutral = e.type === 'halftime' || e.type === 'fulltime';
    const when = e.type === 'halftime' ? 'İY' : e.type === 'fulltime' ? 'MS' : clockText(e.tick);
    return `<div class="${e.type === 'goal' ? 'goal' : ''}"><span class="m">${when}</span>${neutral ? '' : `<span class="badge" style="background:${c.colors.primary};color:${c.colors.text}">${c.short}</span> `}${esc(e.text)}</div>`;
  }).join('');
}

function updateHud() {
  const r = S.result; if (!r) return;
  const goals = [0, 0];
  for (const e of r.events) if (e.type === 'goal' && e.tick <= S.playT) goals[e.side]++;
  const sc = document.getElementById('sc'); if (sc) sc.textContent = `${goals[0]} - ${goals[1]}`;
  const ck = document.getElementById('clock'); if (ck) ck.textContent = clockText(S.playT);
  // anlık kondisyon (kendi takımı)
  const fe = document.getElementById('fit'); if (!fe) return;
  const i = Math.floor(S.playT) * r.frames.stride; const side = mySide();
  const roster = rosterAt(r.frames, Math.floor(S.playT))[side];
  fe.innerHTML = roster.map((id, s) => {
    if (!id) return '';
    const f = r.frames.data[i + 3 + 44 + side * 11 + s];
    const p = pById.get(id)!;
    return `<div class="row small" style="gap:6px"><span style="width:20px" class="muted">${p.shirt}</span><span style="flex:1">${esc(p.name)}</span>${fitBar(f)}<span class="muted" style="width:32px;text-align:right">${r0(f * 100)}</span></div>`;
  }).join('');
}

function renderMatch(main: HTMLElement) {
  lastFeedLen = -1;
  const h = club(S.home ? S.myId : S.oppId), a = club(S.home ? S.oppId : S.myId);
  main.innerHTML = `
  <div class="grid" style="grid-template-columns: 1fr 340px">
    <div class="card">
      <div class="score"><div class="t">${crest(h)} ${esc(h.name)}</div><div id="sc">0 - 0</div><div class="t">${esc(a.name)} ${crest(a)}</div></div>
      <div class="row" style="justify-content:center;margin-bottom:8px">
        <span class="clock" id="clock">0'</span>
        <button class="btn sm" id="pp">${S.playing ? '❚❚ Duraklat' : '▶ Oynat'}</button>
        <div class="seg" style="width:300px">${['4×', '12×', '40×', '120×'].map((l, i) => `<button data-speed="${i}" class="${S.speed === i ? 'on' : ''}">${l}</button>`).join('')}</div>
        <label class="tog small"><input type="checkbox" id="hl" ${S.highlights ? 'checked' : ''}/> Sadece önemli anlar</label>
        <button class="btn sm" id="change">Taktik / değişiklik</button>
        <button class="btn sm ghost" id="skip">Sona atla</button>
      </div>
      <div class="pitchwrap"><canvas id="pitch" class="pitch" width="1050" height="680"></canvas><div class="toast" id="toast" style="display:none"></div></div>
      <div class="small muted" style="margin-top:6px">${S.result ? `Motor ${S.result.engineVersion} · seed ${esc(S.seed)} · simülasyon ${S.simMs.toFixed(0)} ms · gösterilen konumlar motorun her saniye kaydettiği gerçek konumlardır.` : 'Simüle ediliyor…'}</div>
    </div>
    <div class="grid" style="align-content:start">
      <div class="card"><h3>Olaylar</h3><div class="feed" id="feed"></div></div>
      <div class="card"><h3>Kondisyon (senin takımın)</h3><div id="fit"></div></div>
    </div>
  </div>
  ${S.modal ? renderChangeModal() : ''}`;
  bindMatch(main);
  drawMatch(); updateHud(); updateFeed();
}

function bindMatch(main: HTMLElement) {
  const q = (s: string) => main.querySelector(s) as HTMLElement | null;
  q('#pp')!.onclick = () => { S.playing = !S.playing; render(); if (S.playing) loop(); };
  main.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) => b.onclick = () => { S.speed = Number(b.dataset.speed); main.querySelectorAll('[data-speed]').forEach((x) => x.classList.toggle('on', x === b)); });
  (q('#hl') as HTMLInputElement).onchange = (e) => { S.highlights = (e.target as HTMLInputElement).checked; };
  q('#change')!.onclick = () => openChange('change');
  q('#skip')!.onclick = () => {
    if (!S.result) return;
    if (!S.htShown && S.result.halftimeTick !== null) { S.playT = S.result.halftimeTick; S.htShown = true; openChange('halftime'); return; }
    S.playT = S.result.frames.ticks - 1; S.playing = false; drawMatch(); updateHud(); updateFeed(); showEnd();
  };
  if (S.modal) bindChangeModal(main);
}

function showEnd() {
  const main = document.getElementById('main'); if (!main || document.getElementById('endbar')) return;
  const bar = document.createElement('div');
  bar.id = 'endbar'; bar.className = 'card'; bar.style.marginTop = '12px';
  bar.innerHTML = `<div class="row"><b>Maç bitti.</b><span class="muted">Ne olduğunu ve neden olduğunu sonuç ekranında incele.</span><div class="spacer"></div><button class="btn primary" id="toResult">Sonuç ve analiz →</button></div>`;
  main.prepend(bar);
  (bar.querySelector('#toResult') as HTMLButtonElement).onclick = () => { S.screen = 'result'; render(); };
}

function currentOnPitch(): string[] {
  const r = S.result!; return rosterAt(r.frames, Math.floor(S.playT))[mySide()].filter((x): x is string => !!x);
}
function usedSubs(): string[] { return S.commands.filter((c) => c.type === 'sub' && c.side === mySide()).map((c) => (c as { inId: string }).inId); }
function autoSubsDone(): number { const r = S.result!; return r.events.filter((e) => e.type === 'sub' && e.side === mySide() && e.tick <= S.playT).length; }

function openChange(kind: 'halftime' | 'change') {
  S.playing = false; S.modal = kind;
  S.draftTactic = currentTactic();
  S.draftSubs = [];
  render();
}

function currentTactic(): TacticPreset {
  const mine = S.commands.filter((c) => c.type === 'tactic' && c.side === mySide() && c.tick <= S.playT + 2);
  return mine.length ? { ...(mine[mine.length - 1] as { tactic: TacticPreset }).tactic } : { ...S.startTactic! };
}

function renderChangeModal(): string {
  const r = S.result!; const side = mySide();
  const t = S.draftTactic!;
  const me = r.stats[side], op = r.stats[side === 0 ? 1 : 0];
  const tick = Math.floor(S.playT);
  // anlık istatistik: olaylardan
  const upto = r.events.filter((e) => e.tick <= tick);
  const cnt = (s: Side, types: string[]) => upto.filter((e) => e.side === s && types.includes(e.type)).length;
  const xg = (s: Side) => upto.filter((e) => e.side === s && e.xg).reduce((a, e) => a + (e.xg ?? 0), 0);
  const o: Side = side === 0 ? 1 : 0;
  const onPitch = currentOnPitch();
  const bench = S.lineup.bench.filter((id) => !usedSubs().includes(id) && !r.events.some((e) => e.type === 'sub' && e.playerId === id && e.tick <= tick));
  const subsLeft = 5 - autoSubsDone() - S.draftSubs.length - S.commands.filter((c) => c.type === 'sub' && c.side === side && c.tick > tick).length;
  const fIdx = tick * r.frames.stride + 3 + 44 + side * 11;
  const roster = rosterAt(r.frames, tick)[side];
  const fitOf = (id: string) => { const s = roster.indexOf(id); return s >= 0 ? r.frames.data[fIdx + s] : 1; };
  void me; void op;
  return `<div class="modal-bg"><div class="modal">
    <div class="row"><h1>${S.modal === 'halftime' ? 'Devre arası' : `Maç içi müdahale · ${clockText(tick)}`}</h1><div class="spacer"></div><button class="btn primary" id="apply">${S.modal === 'halftime' ? 'İkinci yarıyı başlat →' : 'Uygula ve devam et →'}</button></div>
    <div class="grid g2" style="margin-top:10px">
      <div>
        <h3>Şu ana kadar</h3>
        <div class="small">Şut ${cnt(side, ['goal', 'save', 'miss', 'block', 'woodwork'])} – ${cnt(o, ['goal', 'save', 'miss', 'block', 'woodwork'])} · xG ${xg(side).toFixed(2)} – ${xg(o).toFixed(2)} · Kart ${cnt(side, ['yellow', 'red'])} – ${cnt(o, ['yellow', 'red'])}</div>
        <h3 style="margin-top:12px">Oyuncu değişikliği (kalan hak: ${Math.max(0, subsLeft)})</h3>
        ${S.draftSubs.map((d, i) => `<div class="small">↓ ${esc(pById.get(d.out)!.name)} ↑ ${esc(pById.get(d.in)!.name)} <button class="btn sm ghost" data-undo="${i}">geri al</button></div>`).join('')}
        <div class="row wrap" style="margin-top:6px">
          <select id="subOut">${onPitch.filter((id) => !S.draftSubs.some((d) => d.out === id)).map((id) => `<option value="${id}">${esc(pById.get(id)!.name)} (${ROLE_TR[pById.get(id)!.role]}, %${r0(fitOf(id) * 100)})</option>`).join('')}</select>
          <select id="subIn">${bench.filter((id) => !S.draftSubs.some((d) => d.in === id)).map((id) => `<option value="${id}">${esc(pById.get(id)!.name)} (${ROLE_TR[pById.get(id)!.role]}, ${r0(overall(pById.get(id)!))})</option>`).join('')}</select>
          <button class="btn sm" id="addSub" ${subsLeft > 0 ? '' : 'disabled'}>Ekle</button>
        </div>
        <p class="small muted">Değişiklik oyuncunun mevkisini devralır. Yardımcı antrenör otomatik değişiklik ${S.autoSubs ? 'açık' : 'kapalı'}.</p>
      </div>
      <div>
        <div class="instr"><h3>Diziliş</h3><select id="mformation">${FORMATION_IDS.map((f) => `<option ${f === t.formation ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
        ${segmented('Anlayış', t.mentality, MENTALITY)}
        ${segmented('Pres', t.pressing, PRESSING)}
        ${segmented('Savunma hattı', t.line, LINE)}
        ${segmented('Pas', t.passing, PASSING)}
        ${segmented('Genişlik', t.width, WIDTH)}
      </div>
    </div></div></div>`;
}

function bindChangeModal(main: HTMLElement) {
  main.querySelectorAll<HTMLButtonElement>('.modal [data-instr]').forEach((b) => b.onclick = () => {
    const key = ({ 'Anlayış': 'mentality', 'Pres': 'pressing', 'Savunma hattı': 'line', 'Pas': 'passing', 'Genişlik': 'width' } as const)[b.dataset.instr as 'Pres'];
    (S.draftTactic as unknown as Record<string, string>)[key] = b.dataset.v!;
    render();
  });
  (main.querySelector('#mformation') as HTMLSelectElement).onchange = (e) => { S.draftTactic!.formation = (e.target as HTMLSelectElement).value as TacticPreset['formation']; };
  main.querySelectorAll<HTMLButtonElement>('[data-undo]').forEach((b) => b.onclick = () => { S.draftSubs.splice(Number(b.dataset.undo), 1); render(); });
  const add = main.querySelector('#addSub') as HTMLButtonElement;
  add.onclick = () => {
    const out = (main.querySelector('#subOut') as HTMLSelectElement).value, inn = (main.querySelector('#subIn') as HTMLSelectElement).value;
    if (out && inn) { S.draftSubs.push({ out, in: inn }); render(); }
  };
  (main.querySelector('#apply') as HTMLButtonElement).onclick = async () => {
    const tick = Math.floor(S.playT) + 1;
    const side = mySide();
    const prev = currentTactic();
    const changed = JSON.stringify(prev) !== JSON.stringify(S.draftTactic);
    if (changed) S.commands.push({ tick, side, type: 'tactic', tactic: { ...S.draftTactic! } });
    for (const d of S.draftSubs) S.commands.push({ tick, side, type: 'sub', outId: d.out, inId: d.in });
    S.modal = null;
    if (changed || S.draftSubs.length) { render(); await simulate(); }
    S.playing = true; render(); loop();
  };
}

// ------------------------------------------------------------------ 4) sonuç
function ratingColor(r: number) { return r >= 7.5 ? '#2f8f5b' : r >= 6.5 ? '#4b6b3a' : r >= 6 ? '#5a5a3a' : '#7a3a34'; }

function renderResult(main: HTMLElement) {
  const r = S.result!; const side = mySide(); const o: Side = side === 0 ? 1 : 0;
  const h = club(S.home ? S.myId : S.oppId), a = club(S.home ? S.oppId : S.myId);
  const obs = explainMatch(r, side, S.startTactic!);
  const st = r.stats;
  const tot = st[0].possessionTicks + st[1].possessionTicks;
  const rowsDef: [string, (x: typeof st[0]) => number, number][] = [
    ['Topa sahip olma %', (x) => (x.possessionTicks / tot) * 100, 0], ['Gol beklentisi (xG)', (x) => x.xg, 2], ['Şut', (x) => x.shots, 0], ['İsabetli şut', (x) => x.onTarget, 0],
    ['Ceza sahası içi şut', (x) => x.shotsByZone.box, 0], ['Pas', (x) => x.passes, 0], ['Pas isabeti %', (x) => (x.passesCompleted / Math.max(1, x.passes)) * 100, 0],
    ['Rakip yarıda top kazanma', (x) => x.regainsOppHalf, 0], ['Top kapma', (x) => x.tackles, 0], ['Faul', (x) => x.fouls, 0], ['Korner', (x) => x.corners, 0], ['Ofsayt', (x) => x.offsides, 0],
    ['Koşu (km)', (x) => x.distance / 1000, 1], ['Maç sonu kondisyon %', (x) => x.endFitness * 100, 0],
  ];
  const statRows = rowsDef.map(([l, f, d]) => {
    const v0 = f(st[0]), v1 = f(st[1]); const s = v0 + v1 || 1;
    return `<div class="statrow"><div class="num">${v0.toFixed(d)}</div><div class="lbl">${l}</div><div>${v1.toFixed(d)}</div>
      <div class="bar"><i style="width:${(v0 / s) * 100}%;background:${h.colors.primary}"></i><i style="width:${(v1 / s) * 100}%;background:${a.colors.primary === h.colors.primary ? a.colors.secondary : a.colors.primary}"></i></div></div>`;
  }).join('');
  const goals = r.events.filter((e) => e.type === 'goal');
  const myPlayers = r.players.filter((p) => p.side === side && p.minutes > 0).sort((x, y) => y.rating - x.rating);
  const lab = S.lab;
  main.innerHTML = `
  <div class="card" style="margin-bottom:14px">
    <div class="score"><div class="t">${crest(h)} ${esc(h.name)}</div><div>${r.score[0]} - ${r.score[1]}</div><div class="t">${esc(a.name)} ${crest(a)}</div></div>
    <div class="small muted" style="text-align:center">${goals.map((g) => `${clockText(g.tick)} ${esc(pById.get(g.playerId!)?.name ?? '')}`).join(' · ') || 'Gol yok'}</div>
    <div class="row" style="justify-content:center;margin-top:10px">
      <button class="btn" id="replay">Tekrar izle</button>
      <button class="btn" id="rematch">Rövanş (aynı hazırlık, yeni seed)</button>
      <button class="btn" id="prep">Hazırlığa dön</button>
      <button class="btn ghost" id="new">Yeni maç</button>
    </div>
  </div>
  <div class="grid g3">
    <div class="card"><h2>Ne oldu?</h2>
      ${obs.map((x) => `<div class="obs ${x.tone}"><span class="c">güven: ${x.confidence}</span><b>${esc(x.title)}</b><div class="small muted" style="margin-top:3px">${esc(x.evidence)}</div></div>`).join('')}
      <div class="caveat">${CAVEAT}</div>
    </div>
    <div class="card"><h2>İstatistikler</h2>${statRows}</div>
    <div class="grid" style="align-content:start">
      <div class="card"><h2>Oyuncular</h2><table><thead><tr><th>Oyuncu</th><th class="num">Dk</th><th class="num">Gol</th><th class="num">As</th><th class="num">Pas</th><th class="num">Kond.</th><th class="num">Puan</th></tr></thead><tbody>
      ${myPlayers.map((p) => `<tr><td>${esc(pById.get(p.playerId)!.name)}${p.red ? ' 🟥' : p.yellow ? ' 🟨' : ''}</td><td class="num">${p.minutes}</td><td class="num">${p.goals || ''}</td><td class="num">${p.assists || ''}</td><td class="num">${p.passesCompleted}/${p.passes}</td><td class="num">${r0(p.endFitness * 100)}</td><td class="num"><span class="rating" style="background:${ratingColor(p.rating)}">${p.rating.toFixed(1)}</span></td></tr>`).join('')}
      </tbody></table></div>
      <div class="card"><h2>Taktik laboratuvarı</h2>
        <p class="small muted">Aynı iki kadroyu ${lab?.n ?? 30} farklı seed ile, bir kez başlangıç taktiğinle bir kez aşağıdaki alternatifle oynatır. Aynı seed'ler kullanıldığı için fark büyük ölçüde taktikten gelir; yine de bu bir örneklemdir, kesin sonuç değildir.</p>
        ${labControls()}
        ${lab?.out ? labTable(lab.out) : lab?.running ? '<div class="muted">Çalışıyor…</div>' : ''}
      </div>
    </div>
  </div>`;
  const q = (s: string) => main.querySelector(s) as HTMLElement;
  q('#replay').onclick = () => { S.playT = 0; S.htShown = true; S.screen = 'match'; S.playing = true; render(); loop(); };
  q('#rematch').onclick = () => { S.matchNo++; startMatch(); };
  q('#prep').onclick = () => { S.matchNo++; S.screen = 'prep'; render(); };
  q('#new').onclick = () => { S.matchNo++; S.screen = 'club'; render(); };
  main.querySelectorAll<HTMLButtonElement>('[data-lab]').forEach((b) => b.onclick = () => {
    if (!S.lab) S.lab = { running: false, alt: { ...S.startTactic! }, out: null, n: 30 };
    const [k, v] = b.dataset.lab!.split(':');
    (S.lab.alt as unknown as Record<string, string>)[k] = v;
    S.lab.out = null; render();
  });
  const lf = main.querySelector('#labForm') as HTMLSelectElement | null;
  if (lf) lf.onchange = () => { if (!S.lab) S.lab = { running: false, alt: { ...S.startTactic! }, out: null, n: 30 }; S.lab.alt.formation = lf.value as TacticPreset['formation']; S.lab.out = null; };
  const run = main.querySelector('#runLab') as HTMLButtonElement | null;
  if (run) run.onclick = async () => {
    if (!S.lab) S.lab = { running: false, alt: { ...S.startTactic! }, out: null, n: 30 };
    S.lab.running = true; render();
    const base = { home: setupFor(0), away: setupFor(1) };
    const { result } = await call<LabSummary[]>({ type: 'lab', base, side: mySide(), tactics: [S.startTactic!, S.lab.alt], n: S.lab.n, seed: `lab-${S.seed}` });
    S.lab.out = [result[0], result[1]]; S.lab.running = false; render();
  };
}

function labControls(): string {
  const alt = S.lab?.alt ?? S.startTactic!;
  const seg = (k: keyof TacticPreset, opts: Record<string, { label: string }>) => `<div class="row small" style="margin:4px 0"><span style="width:90px" class="muted">${({ mentality: 'Anlayış', pressing: 'Pres', line: 'Hat', passing: 'Pas', width: 'Genişlik' } as Record<string, string>)[k]}</span><div class="seg" style="flex:1">${Object.keys(opts).map((v) => `<button data-lab="${k}:${v}" class="${alt[k] === v ? 'on' : ''}">${opts[v].label}</button>`).join('')}</div></div>`;
  return `<div class="small" style="margin-bottom:4px">Başlangıç: <b>${esc(describeTactic(S.startTactic!))}</b></div>
    <div class="row small"><span style="width:90px" class="muted">Diziliş</span><select id="labForm">${FORMATION_IDS.map((f) => `<option ${f === alt.formation ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
    ${seg('mentality', MENTALITY)}${seg('pressing', PRESSING)}${seg('line', LINE)}${seg('passing', PASSING)}${seg('width', WIDTH)}
    <button class="btn primary sm" id="runLab" style="margin-top:6px" ${S.lab?.running ? 'disabled' : ''}>Karşılaştır (2 × ${S.lab?.n ?? 30} maç)</button>`;
}

function labTable(out: [LabSummary, LabSummary]): string {
  const row = (l: string, f: (s: LabSummary) => string) => `<tr><td>${l}</td><td class="num">${f(out[0])}</td><td class="num">${f(out[1])}</td></tr>`;
  const n = out[0].n;
  return `<table style="margin-top:8px"><thead><tr><th></th><th class="num">Başlangıç</th><th class="num">Alternatif</th></tr></thead><tbody>
    ${row('G / B / M', (s) => `${s.wins} / ${s.draws} / ${s.losses}`)}
    ${row('Maç başı puan', (s) => (s.points / n).toFixed(2))}
    ${row('Attığı / yediği gol', (s) => `${(s.gf / n).toFixed(2)} / ${(s.ga / n).toFixed(2)}`)}
    ${row('xG lehte / aleyhte', (s) => `${(s.xgF / n).toFixed(2)} / ${(s.xgA / n).toFixed(2)}`)}
    ${row('Şut lehte / aleyhte', (s) => `${(s.shotsF / n).toFixed(1)} / ${(s.shotsA / n).toFixed(1)}`)}
  </tbody></table>
  <p class="small muted">Fark maç başı 0.3 puandan küçükse bu örneklemde anlamlı kabul etmeyin.</p>`;
}

render();
