/* Планеты направлений. Поверхность считается один раз, шар с тенью и вращением рисуется по готовой таблице */
import type { SkillId } from '@shared/contracts';
import { LOOKS, mix, random, seedOf } from './look';

const TW = 320, TH = 160;
type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

function noise3(seed: number) {
  const rnd = random(seed), p = new Uint8Array(512), v = new Float32Array(256);
  for (let i = 0; i < 256; i++) { p[i] = i; v[i] = rnd(); }
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j]!, p[i]!]; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i]!;
  const f = (t: number) => t * t * (3 - 2 * t), at = (x: number, y: number, z: number) => v[p[p[p[x & 255]! + (y & 255)]! + (z & 255)]!]!;
  const one = (x: number, y: number, z: number) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = f(x - X), w = f(y - Y), q = f(z - Z), l = (a: number, b: number, k: number) => a + (b - a) * k;
    return l(l(l(at(X, Y, Z), at(X + 1, Y, Z), u), l(at(X, Y + 1, Z), at(X + 1, Y + 1, Z), u), w), l(l(at(X, Y, Z + 1), at(X + 1, Y, Z + 1), u), l(at(X, Y + 1, Z + 1), at(X + 1, Y + 1, Z + 1), u), w), q);
  };
  return (x: number, y: number, z: number, oct = 4) => { let s = 0, a = 0.5, k = 1; for (let i = 0; i < oct; i++) { s += one(x * k, y * k, z * k) * a; a *= 0.5; k *= 2.03; } return s / (1 - a * 2 + 1e-9); };
}
const cell = (x: number, y: number, s: number) => { let h = Math.imul(x * 374761393 + y * 668265263 + s, 1274126177); h ^= h >>> 13; return ((Math.imul(h, 1103515245) >>> 0) % 1000) / 1000; };
const frac = (x: number) => x - Math.floor(x), smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 0 — тёмная основа, 1 — цвет направления, 2 — блик. Рисунок говорит о деле: дорожки схемы, пиксели, растр, перфорация */
type Surface = (u: number, v: number, n: (scale: number, oct?: number) => number, s: number) => number;
const SURFACE: Record<SkillId, Surface> = {
  prog: (u, v, n, s) => { const x = u * 40, y = v * 20, a = cell(Math.floor(x), Math.floor(y), s), on = a > 0.42; const fx = frac(x), fy = frac(y); const h = on && Math.abs(fy - 0.5) < 0.13, w = a > 0.72 && Math.abs(fx - 0.5) < 0.13, dot = a > 0.62 && Math.hypot(fx - 0.5, fy - 0.5) < 0.3; return dot ? 1.9 : h || w ? 1.05 : 0.18 + n(2) * 0.32; },
  robo: (u, v, n, s) => { const row = Math.floor(v * 9), k = 6 + Math.floor(cell(row, 3, s) * 6), x = u * k + cell(row, 1, s), c = cell(Math.floor(x) % k, row, s), fx = frac(x), fy = frac(v * 9); const seam = Math.min(fx, 1 - fx) * (9 / k) < 0.035 || Math.min(fy, 1 - fy) < 0.045; const rivet = Math.hypot((fx < 0.5 ? fx : 1 - fx) * 1.6 - 0.18, (fy < 0.5 ? fy : 1 - fy) - 0.17) < 0.045; return seam ? 0.05 : rivet ? 1.9 : 0.5 + c * 0.6 + n(9) * 0.16; },
  game: (u, v, _n, s) => { const a = cell(Math.floor(u * 44), Math.floor(v * 22), s), b = cell(Math.floor(u * 11), Math.floor(v * 5.5), s + 9), k = a * 0.45 + b * 0.75; return k > 0.86 ? 1.75 : k > 0.62 ? 1.1 : k > 0.42 ? 0.7 : 0.22; },
  anim: (u, v, n) => { const w = v * 9 + Math.sin(u * Math.PI * 6 + v * 9) * 0.32 + n(3) * 1.5, k = frac(w); return 0.35 + smooth(0, 0.45, k) * 0.85 - smooth(0.62, 0.95, k) * 0.7 + (Math.abs(k - 0.47) < 0.03 ? 0.8 : 0); },
  design: (u, v, n) => { const row = Math.floor(v * 26), x = u * 52 + (row % 2) * 0.5, d = Math.hypot(frac(x) - 0.5, frac(v * 26) - 0.5), size = 0.1 + n(1.7, 2) * 0.62; return d < size ? 1.15 + (size > 0.44 ? 0.4 : 0) : 0.24; },
  genai: (_u, _v, n) => { const a = n(1.6, 3), b = Math.abs(Math.sin((a * 5 + n(4, 3) * 1.8) * Math.PI)); return b < 0.16 ? 1.8 : 0.22 + (1 - b) * 0.9; },
  music: (u, v, n) => { const a = Math.sin(v * 95 + Math.sin(u * Math.PI * 4) * 3.2) * 0.5 + 0.5, loud = n(2.2, 2); return 0.24 + a * loud * 1.5 + (a > 0.93 && loud > 0.5 ? 0.6 : 0); },
  film: (u, v, n, s) => { const lat = Math.abs(v - 0.5); if (lat < 0.085) { const hole = Math.abs(lat - 0.06) < 0.012 && frac(u * 46) > 0.42, line = frac(u * 11.5) < 0.05; return hole ? 1.9 : line ? 0.9 : 0.12; } const x = u * 14, y = v * 9; let c = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const X = Math.floor(x) + i, Y = Math.floor(y) + j, k = (X + 14) % 14, d = Math.hypot(x - X - cell(k, Y, s), y - Y - cell(k, Y, s + 5)), r = 0.18 + cell(k, Y, s + 7) * 0.32; if (d < r) c = d > r * 0.8 ? 0.45 : -0.32; } return 0.75 + c + n(7) * 0.32; },
  '3d': (u, v, _n, s) => { const x = u * 16, y = v * 9; let best = 9, second = 9, id = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const X = Math.floor(x) + i, Y = Math.floor(y) + j, k = (X + 16) % 16, d = Math.hypot(x - X - cell(k, Y, s), y - Y - cell(k, Y, s + 5)); if (d < best) { second = best; best = d; id = cell(k, Y, s + 11); } else if (d < second) second = d; } return second - best < 0.045 ? 1.8 : 0.25 + id * 0.95; },
  motion: (u, v, n) => { const w = frac(u * 5 + v * 4 + Math.sin(v * 8) * 0.35 + n(2, 2) * 0.7); return w < 0.07 ? 1.8 : 0.25 + (1 - w) * 0.95; },
  web: (u, v, n) => { const g = Math.min(Math.abs(frac(u * 14) - 0.5), Math.abs(frac(v * 8) - 0.5) * 1.3), land = n(1.9, 5); return Math.abs(frac(u * 14) - 0.5) < 0.09 && Math.abs(frac(v * 8) - 0.5) < 0.1 ? 1.9 : g < 0.028 ? 1.2 : land > 0.54 ? 0.95 + (land - 0.54) * 2 : 0.24; },
};

const cache = new Map<SkillId, Uint8Array>();
function texture(id: SkillId): Uint8Array {
  const ready = cache.get(id);
  if (ready) return ready;
  const s = seedOf(id) % 9973, noise = noise3(s), out = new Uint8Array(TW * TH * 3), color = LOOKS[id].color;
  const dark = rgb(mix(color, '#1A101E', 0.74)), main = rgb(color), light = rgb(mix(color, '#FFFFFF', 0.72));
  for (let y = 0; y < TH; y++) {
    const v = (y + 0.5) / TH, lat = (v - 0.5) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat);
    for (let x = 0; x < TW; x++) {
      const u = x / TW, lon = u * Math.PI * 2, X = Math.cos(lon) * cl + 5, Y = sl + 5, Z = Math.sin(lon) * cl + 5;
      const k = Math.min(2, Math.max(0, SURFACE[id](u, v, (scale, oct) => noise(X * scale, Y * scale, Z * scale, oct), s)));
      const a = k < 1 ? dark : main, b = k < 1 ? main : light, q = k < 1 ? k : k - 1, i = (y * TW + x) * 3;
      for (let ch = 0; ch < 3; ch++) out[i + ch] = a[ch]! + (b[ch]! - a[ch]!) * q;
    }
  }
  cache.set(id, out);
  return out;
}

type Ball = { size: number; idx: Uint32Array; u: Uint16Array; v: Uint16Array; lit: Float32Array; rim: Float32Array; edge: Uint8Array };
const balls = new Map<number, Ball>();
function ball(size: number): Ball {
  const ready = balls.get(size);
  if (ready) return ready;
  const idx: number[] = [], us: number[] = [], vs: number[] = [], lit: number[] = [], rim: number[] = [], edge: number[] = [], R = size / 2, tilt = 0.38, ct = Math.cos(tilt), st = Math.sin(tilt), L = [-0.52, -0.58, 0.63] as const;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = (x + 0.5 - R) / R, ny = (y + 0.5 - R) / R, d = nx * nx + ny * ny;
    if (d > 1) continue;
    const nz = Math.sqrt(1 - d), ax = nx * ct + ny * st, ay = -nx * st + ny * ct;
    idx.push(y * size + x); us.push(Math.floor((Math.atan2(ax, nz) / (Math.PI * 2) + 1) * TW) % TW); vs.push(Math.min(TH - 1, Math.floor((Math.asin(Math.max(-1, Math.min(1, ay))) / Math.PI + 0.5) * TH)));
    const day = nx * L[0] + ny * L[1] + nz * L[2];
    lit.push(0.1 + 1.02 * smooth(-0.22, 0.95, day)); rim.push(Math.pow(1 - nz, 2.6) * smooth(-0.3, 0.7, day) * 0.8);
    edge.push(Math.round(255 * Math.min(1, (1 - Math.sqrt(d)) * R)));
  }
  const b = { size, idx: Uint32Array.from(idx), u: Uint16Array.from(us), v: Uint16Array.from(vs), lit: Float32Array.from(lit), rim: Float32Array.from(rim), edge: Uint8Array.from(edge) };
  balls.set(size, b);
  return b;
}

/** Шар со своим холстом. dim — направление ещё не открыто */
export class Planet {
  readonly el = document.createElement('canvas');
  private image: ImageData | null = null;
  private tex: Uint8Array;
  constructor(readonly id: SkillId, private dim = false) { this.tex = texture(id); }
  render(size: number, turn: number) {
    const b = ball(size), c = this.el.getContext('2d');
    if (!c) return;
    if (this.el.width !== size || !this.image) { this.el.width = this.el.height = size; this.image = c.createImageData(size, size); }
    const px = this.image.data, t = this.tex, off = Math.floor(frac(turn) * TW), [r, g, bl] = rgb(LOOKS[this.id].color), k = this.dim ? 0.34 : 1;
    for (let i = 0; i < b.idx.length; i++) {
      const j = (b.v[i]! * TW + ((b.u[i]! + off) % TW)) * 3, o = b.idx[i]! * 4, lit = b.lit[i]! * k, rim = b.rim[i]! * k;
      px[o] = t[j]! * lit + r * rim; px[o + 1] = t[j + 1]! * lit + g * rim; px[o + 2] = t[j + 2]! * lit + bl * rim; px[o + 3] = b.edge[i]!;
    }
    c.putImageData(this.image, 0, 0);
  }
}
