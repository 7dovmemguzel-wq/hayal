/**
 * Platformdan bağımsız, belirlenimci matematik.
 *
 * Math.exp / Math.atan2 / Math.pow / Math.hypot sonuçları JS motorları, glibc ve Apple libm arasında
 * son basamakta farklı olabilir. Maç motoru aynı seed ile iPhone'da (Swift) ve sunucuda yeniden
 * oynatılacağı için yalnızca IEEE-754'te her yerde aynı yuvarlanan işlemleri (+ − × ÷ √) kullanırız.
 * Swift karşılığı: ios/HayalCore/Sources/HayalCore/DetMath.swift — işlem sırası birebir aynı tutulmalı.
 */

const LN2_HI = 0.6931471803691238;
const LN2_LO = 1.9082149292705877e-10;
const LN2 = 0.6931471805599453;
const INV_LN2 = 1.4426950408889634;
const SQRT2 = 1.4142135623730951;
const SQRT3 = 1.7320508075688772;
const PI_2 = 1.5707963267948966;
const PI_6 = 0.5235987755982988;
const TAN_PI_12 = 0.2679491924311227;

export function dsqrt(x: number): number { return Math.sqrt(x); }

export function ddist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx, dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

export function dexp(x: number): number {
  if (x < -700) return 0;
  if (x > 700) return Infinity;
  const k = Math.floor(x * INV_LN2 + 0.5);
  const r = (x - k * LN2_HI) - k * LN2_LO;
  // Taylor, Horner düzeni (|r| ≤ 0.35)
  let p = 1 / 479001600;            // 1/12!
  p = p * r + 1 / 39916800;
  p = p * r + 1 / 3628800;
  p = p * r + 1 / 362880;
  p = p * r + 1 / 40320;
  p = p * r + 1 / 5040;
  p = p * r + 1 / 720;
  p = p * r + 1 / 120;
  p = p * r + 1 / 24;
  p = p * r + 1 / 6;
  p = p * r + 0.5;
  p = p * r + 1;
  p = p * r + 1;
  return scale2(p, k);
}

/** v × 2^k, yalnızca tam (kayıpsız) ikiyle çarpma/bölme ile. */
function scale2(v: number, k: number): number {
  let out = v;
  if (k > 0) for (let i = 0; i < k; i++) out *= 2;
  else for (let i = 0; i < -k; i++) out *= 0.5;
  return out;
}

export function dlog(x: number): number {
  if (!(x > 0)) return -Infinity;
  let m = x, e = 0;
  while (m < 1) { m *= 2; e--; }
  while (m >= 2) { m *= 0.5; e++; }
  if (m > SQRT2) { m *= 0.5; e++; }
  const s = (m - 1) / (m + 1), s2 = s * s;
  let p = 1 / 21;
  p = p * s2 + 1 / 19;
  p = p * s2 + 1 / 17;
  p = p * s2 + 1 / 15;
  p = p * s2 + 1 / 13;
  p = p * s2 + 1 / 11;
  p = p * s2 + 1 / 9;
  p = p * s2 + 1 / 7;
  p = p * s2 + 1 / 5;
  p = p * s2 + 1 / 3;
  p = p * s2 + 1;
  return e * LN2 + 2 * s * p;
}

/** a^b (a ≥ 0). Tamsayı üs için tekrarlı çarpma kullanın: dpowi. */
export function dpow(a: number, b: number): number {
  if (a <= 0) return 0;
  return dexp(b * dlog(a));
}

export function dpowi(a: number, n: number): number {
  let out = 1;
  for (let i = 0; i < n; i++) out *= a;
  return out;
}

function atanSmall(z: number): number {
  // |z| ≤ tan(π/12): z − z³/3 + z⁵/5 − …
  const z2 = z * z;
  let p = -1 / 23;
  p = p * z2 + 1 / 21;
  p = p * z2 - 1 / 19;
  p = p * z2 + 1 / 17;
  p = p * z2 - 1 / 15;
  p = p * z2 + 1 / 13;
  p = p * z2 - 1 / 11;
  p = p * z2 + 1 / 9;
  p = p * z2 - 1 / 7;
  p = p * z2 + 1 / 5;
  p = p * z2 - 1 / 3;
  p = p * z2 + 1;
  return z * p;
}

export function datan(z: number): number {
  if (z < 0) return -datan(-z);
  if (z > 1) return PI_2 - datan(1 / z);
  if (z > TAN_PI_12) return PI_6 + atanSmall((z * SQRT3 - 1) / (z + SQRT3));
  return atanSmall(z);
}

/** atan2 yalnızca x > 0 için (motorun ihtiyacı bu). */
export function datan2pos(y: number, x: number): number {
  return datan(y / x);
}
