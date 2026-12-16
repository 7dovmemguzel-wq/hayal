/**
 * 2D saha çizimi. Konumlar doğrudan motorun kaydettiği karelerden okunur ve kareler arasında
 * doğrusal enterpolasyonla yumuşatılır. Burada hiçbir oyun sonucu üretilmez.
 */
import type { Frames } from '../sim/types';
import { FORMATIONS } from '../sim/tactics';
import type { FormationId } from '../sim/types';

export const L = 105, W = 68;

export interface TeamLook { primary: string; secondary: string; text: string; shirts: Map<string, number> }

export function drawPitch(ctx: CanvasRenderingContext2D, cw: number, ch: number, pad = 14) {
  const sx = (cw - pad * 2) / L, sy = (ch - pad * 2) / W;
  ctx.fillStyle = '#1f6b3a';
  ctx.fillRect(0, 0, cw, ch);
  for (let i = 0; i < 10; i++) {
    if (i % 2) continue;
    ctx.fillStyle = '#1c6236';
    ctx.fillRect(pad + (i * L / 10) * sx, pad, (L / 10) * sx, W * sy);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.5;
  const X = (x: number) => pad + x * sx, Y = (y: number) => pad + y * sy;
  ctx.strokeRect(X(0), Y(0), L * sx, W * sy);
  ctx.beginPath(); ctx.moveTo(X(L / 2), Y(0)); ctx.lineTo(X(L / 2), Y(W)); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(X(L / 2), Y(W / 2), 9.15 * sx, 9.15 * sy, 0, 0, Math.PI * 2); ctx.stroke();
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 0 : L - 16.5, x1 = side === 0 ? 0 : L - 5.5;
    ctx.strokeRect(X(x0), Y(13.85), 16.5 * sx, 40.3 * sy);
    ctx.strokeRect(X(x1), Y(24.85), 5.5 * sx, 18.3 * sy);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(side === 0 ? X(0) - 4 : X(L), Y(30.34), 4, 7.32 * sy);
  }
  return { X, Y, sx, sy };
}

export function rosterAt(frames: Frames, tick: number): (string | null)[][] {
  const r = frames.playerOrder.map((a) => a.slice() as (string | null)[]);
  for (const c of frames.rosterChanges) if (c.tick <= tick) r[c.side][c.slot] = c.playerId;
  return r;
}

export function drawFrame(ctx: CanvasRenderingContext2D, cw: number, ch: number, frames: Frames, t: number, looks: [TeamLook, TeamLook], highlightOwner = true) {
  const { X, Y, sx } = drawPitch(ctx, cw, ch);
  const i0 = Math.max(0, Math.min(frames.ticks - 1, Math.floor(t)));
  const i1 = Math.min(frames.ticks - 1, i0 + 1);
  const k = Math.max(0, Math.min(1, t - i0));
  const d = frames.data, S = frames.stride;
  const a = i0 * S, b = i1 * S;
  const roster = rosterAt(frames, i0);
  const r = Math.max(5, sx * 1.15);
  for (let side = 0; side < 2; side++) {
    const look = looks[side];
    for (let s = 0; s < 11; s++) {
      const off = 3 + (side * 11 + s) * 2;
      const x0 = d[a + off], y0 = d[a + off + 1], x1 = d[b + off], y1 = d[b + off + 1];
      if (x0 < 0 || x1 < 0) continue;
      const x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k;
      ctx.beginPath();
      ctx.arc(X(x), Y(y), r, 0, Math.PI * 2);
      ctx.fillStyle = s === 0 ? look.secondary : look.primary;
      ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = s === 0 ? look.primary : look.secondary; ctx.stroke();
      const id = roster[side][s];
      const num = id ? look.shirts.get(id) ?? 0 : 0;
      ctx.fillStyle = s === 0 ? look.primary : look.text;
      ctx.font = `700 ${Math.round(r * 1.05)}px ui-sans-serif, system-ui`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(num), X(x), Y(y) + 0.5);
    }
  }
  const bx = d[a] + (d[b] - d[a]) * k, by = d[a + 1] + (d[b + 1] - d[a + 1]) * k;
  const own = d[a + 2];
  ctx.beginPath(); ctx.arc(X(bx) + 2, Y(by) + 2, r * 0.55, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill();
  ctx.beginPath(); ctx.arc(X(bx), Y(by), r * 0.55, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
  if (highlightOwner && own >= 0) {
    ctx.beginPath(); ctx.arc(X(bx), Y(by), r * 1.9, 0, Math.PI * 2);
    ctx.strokeStyle = own === 0 ? looks[0].primary : looks[1].primary; ctx.lineWidth = 2; ctx.globalAlpha = 0.6; ctx.stroke(); ctx.globalAlpha = 1;
  }
}

/** Kadro ekranındaki dikey formasyon önizlemesi (hücum yukarı). */
export function drawFormation(ctx: CanvasRenderingContext2D, cw: number, ch: number, formation: FormationId, labels: string[], selected: number | null, fits: number[]) {
  ctx.fillStyle = '#1f6b3a'; ctx.fillRect(0, 0, cw, ch);
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.2;
  ctx.strokeRect(8, 8, cw - 16, ch - 16);
  ctx.beginPath(); ctx.moveTo(8, ch / 2); ctx.lineTo(cw - 8, ch / 2); ctx.stroke();
  ctx.strokeRect(cw * 0.25, ch - 8 - ch * 0.16, cw * 0.5, ch * 0.16);
  ctx.strokeRect(cw * 0.25, 8, cw * 0.5, ch * 0.16);
  const slots = FORMATIONS[formation];
  slots.forEach((s, i) => {
    const x = 8 + s.lat * (cw - 16), y = ch - 8 - Math.min(0.92, s.depth * 1.25 + 0.04) * (ch - 16);
    ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2);
    const f = fits[i] ?? 1;
    ctx.fillStyle = i === selected ? '#f2c14e' : f >= 0.94 ? '#9be3b5' : f >= 0.84 ? '#d9d17a' : '#ff9a8b';
    ctx.fill();
    ctx.fillStyle = '#0b1a12'; ctx.font = '700 10px ui-sans-serif, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(s.label, x, y);
    ctx.fillStyle = '#fff'; ctx.font = '600 11px ui-sans-serif, system-ui';
    ctx.fillText(labels[i] ?? '', x, y + 25);
  });
  return slots.map((s) => ({ x: 8 + s.lat * (cw - 16), y: ch - 8 - Math.min(0.92, s.depth * 1.25 + 0.04) * (ch - 16) }));
}
