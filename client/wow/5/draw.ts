/* Картинка игры: небо меняется с высотой, пройденные ступени загораются и собираются в светящийся путь */
import type { Language } from '@shared/contracts';
import { fmtMonth } from '../../i18n';
import { alpha, drawEmblem, LOOKS, mix, random, type Emblem } from '../../family/story/look';
import type { Hero, Level, Step } from './level';

export type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string };
export type Play = { hero: Hero; seen: Set<number>; sparks: Spark[]; trail: { x: number; y: number }[]; squash: number; face: number; cam: number; zoom: number; /** 1 на старте: сцена стоит правее текста */ aside: number; label: { i: number; age: number } | null; time: number };
export type Tint = { accent: string; ink: string };
const font = (px: number, weight = 900) => `${weight} ${px}px "Geologica Variable", Arial, sans-serif`;
const plate = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const colorOfStep = (s: Step, accent: string) => (s.lot ? LOOKS[s.lot.skill.id].color : accent);

export function drawGame(c: CanvasRenderingContext2D, w: number, h: number, level: Level, g: Play, emblem: Emblem, language: Language, { accent, ink }: Tint, words: { door: string; still: string }) {
  const { steps, height } = level, wide = w > 700, k = g.zoom;
  const s = lerp(Math.min(w / 10.6, h / 12.5), (h * (wide ? 0.86 : 0.46)) / (height + 7), k), cy = lerp(g.cam - (wide ? 0 : 1.7 + g.aside * 3.4), height / 2 + (wide ? 2.4 : (-0.16 * (height + 7)) / 0.46), k), mid = w / 2 + (wide ? Math.max(k, g.aside) * w * 0.2 : 0), fat = 1 + k * (wide ? 1.9 : 2);
  const X = (x: number) => mid + x * s * fat, Y = (y: number) => h / 2 - (y - cy) * s, up = Math.min(1, Math.max(0, g.cam / height));

  // небо: внизу тёплый закат, наверху ночь
  const sky = c.createLinearGradient(0, 0, 0, h), dusk = 1 - up * 0.85;
  sky.addColorStop(0, ink); sky.addColorStop(0.55, mix(ink, '#3B1B4A', 0.55 + dusk * 0.3)); sky.addColorStop(1, mix('#2A1540', '#B4506A', dusk * 0.75));
  c.fillStyle = sky; c.fillRect(0, 0, w, h);
  const rnd = random(level.seed);
  for (let i = 0; i < 130; i++) { const depth = 0.12 + rnd() * 0.3, x = rnd() * w, y = (((rnd() * h * 1.4 + g.cam * s * depth) % (h * 1.2)) + h * 1.2) % (h * 1.2), tw = 0.5 + 0.5 * Math.sin(g.time * (1 + rnd() * 2) + i); c.fillStyle = `rgb(255 235 250 / ${(0.25 + up * 0.6) * tw * (0.4 + (1 - y / h) * 0.6)})`; c.beginPath(); c.arc(x, y, 0.7 + rnd() * 1.3, 0, 7); c.fill(); }
  // дальний город у подножия
  c.globalAlpha = Math.max(0, 1 - k * 1.6);
  for (const [far, tone] of [[0.35, '#5A2A55'], [0.6, '#331A3C']] as const) for (let i = -9; i < 10; i++) { const bw = 1.6 + rnd() * 1.4, bh = 2 + rnd() * 5 * (1.3 - far), x = mid + i * 2.2 * s, base = h / 2 + (cy * far + 5.2 - k * 3) * s; c.fillStyle = tone; c.fillRect(x, base - bh * s, bw * s, bh * s + h); if (far > 0.5) for (let q = 0; q < 5; q++) { c.fillStyle = rnd() > 0.5 ? '#FFC46B99' : '#0000'; c.fillRect(x + (0.25 + (q % 2) * 0.6) * s, base - (bh - 0.5 - q * 0.55) * s, 0.24 * s, 0.26 * s); } }
  c.globalAlpha = 1;

  // месяцы огромными буквами на заднем плане
  let month = '';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (k < 0.5) steps.forEach((p) => { const m = p.lot?.date.slice(0, 7); if (!m || m === month) return; month = m; const y = Y(p.y + 1); if (y < -200 || y > h + 200) return; c.fillStyle = `rgb(255 255 255 / ${0.14 * (1 - k * 2)})`; const word = fmtMonth(m, language); c.font = font(s * 1.9); c.font = font(s * 1.9 * Math.min(1, (w * 0.9) / c.measureText(word).width)); c.fillText(word, mid, y); c.font = font(s * 1.2); c.fillText(m.slice(0, 4), mid, y + s * 1.55); });

  // путь между пройденными ступенями
  c.lineCap = c.lineJoin = 'round';
  const seen = steps.map((p, i) => ({ p, i })).filter((v) => g.seen.has(v.i));
  for (const [width, a] of [[0.5, 0.12], [0.2, 0.28], [0.07, 0.9]] as const) for (let q = 1; q < seen.length; q++) {
    const a0 = seen[q - 1]!.p, b0 = seen[q]!.p; if (Y(b0.y) > h + 80 || Y(a0.y) < -80) continue;
    const line = c.createLinearGradient(X(a0.x), Y(a0.y), X(b0.x), Y(b0.y)); line.addColorStop(0, alpha(colorOfStep(a0, accent), a)); line.addColorStop(1, alpha(colorOfStep(b0, accent), a));
    c.strokeStyle = line; c.lineWidth = Math.max(1, width * s * (1 + k * 2.6)); c.beginPath(); c.moveTo(X(a0.x), Y(a0.y) - 0.1 * s); c.quadraticCurveTo(X(a0.x), Y(b0.y), X(b0.x), Y(b0.y) - 0.1 * s); c.stroke();
  }

  steps.forEach((p, i) => {
    const y = Y(p.y), last = i === steps.length - 1; if (y < -260 || y > h + 80) return;
    const lit = g.seen.has(i), look = colorOfStep(p, accent), x = X(p.x), pw = p.w * s * fat, ph = (p.lot || p.save ? 0.62 : 0.36) * s * (1 + k * 0.7);
    if (lit || last) { const r = pw * 0.75, glow = c.createRadialGradient(x, y, 0, x, y, r); glow.addColorStop(0, alpha(look, 0.42)); glow.addColorStop(1, alpha(look, 0)); c.fillStyle = glow; c.save(); c.translate(x, y); c.scale(1, 0.55); c.translate(-x, -y); c.fillRect(x - r, y - r, r * 2, r * 2); c.restore(); }
    // толщина ступени уходит вниз: стоят на верхней кромке
    c.fillStyle = mix(p.lot ? look : lit ? accent : '#5B4A63', '#120B14', 0.62); plate(c, x - pw / 2, y + 0.14 * s, pw, ph, 0.16 * s); c.fill();
    c.fillStyle = p.lot ? (lit ? look : mix(look, '#1A1020', 0.42)) : lit ? mix(accent, '#FFFFFF', 0.15) : '#6B5A74'; plate(c, x - pw / 2, y, pw, ph, 0.16 * s); c.fill();
    c.fillStyle = `rgb(255 255 255 / ${lit ? 0.45 : 0.16})`; plate(c, x - pw / 2 + 0.12 * s, y + 0.05 * s, pw - 0.24 * s, 0.07 * s, 0.03 * s); c.fill();
    if (p.lot?.kind === 'site') { c.strokeStyle = '#FFFFFFAA'; c.lineWidth = 0.05 * s; c.setLineDash([0.22 * s, 0.16 * s]); plate(c, x - pw / 2, y, pw, ph, 0.16 * s); c.stroke(); c.setLineDash([]); }
    if (p.lot) { const z = (0.42 * s) / 24; c.save(); c.translate(x - 12 * z, y + 0.1 * s); c.scale(z, z); c.strokeStyle = '#111'; c.lineWidth = 2.4; c.stroke(new Path2D(LOOKS[p.lot.skill.id].icon)); c.restore(); }
    if (p.save && i && !last) { // флаг сохранения
      const fx = x + pw / 2 - 0.45 * s, wave = Math.sin(g.time * 4 + i) * 0.08 * s; c.strokeStyle = '#F4E9F0'; c.lineWidth = Math.max(1, 0.07 * s); c.beginPath(); c.moveTo(fx, y); c.lineTo(fx, y - 1.5 * s); c.stroke();
      c.fillStyle = lit ? look : '#8A7A92'; c.beginPath(); c.moveTo(fx, y - 1.5 * s); c.quadraticCurveTo(fx - 0.4 * s, y - 1.6 * s + wave, fx - 0.85 * s, y - 1.25 * s + wave); c.quadraticCurveTo(fx - 0.4 * s, y - 1.0 * s + wave, fx, y - 0.95 * s); c.fill();
    }
    if (last) { // дверь
      const dw = 2.1 * s * (1 + k * 1.5), dh = 3 * s * (1 + k * 1.2), beam = c.createLinearGradient(0, y - dh, 0, y); beam.addColorStop(0, '#FFFFFF'); beam.addColorStop(1, mix(accent, '#FFFFFF', 0.45));
      const r = 4.6 * s, halo = c.createRadialGradient(x, y - dh / 2, 0, x, y - dh / 2, r); halo.addColorStop(0, alpha(accent, 0.75)); halo.addColorStop(1, alpha(accent, 0)); c.fillStyle = halo; c.fillRect(x - r, y - dh / 2 - r, r * 2, r * 2);
      c.fillStyle = ink; c.beginPath(); c.roundRect(x - dw / 2 - 0.22 * s, y - dh - 0.22 * s, dw + 0.44 * s, dh + 0.22 * s, [dw / 2, dw / 2, 0, 0]); c.fill();
      c.fillStyle = beam; c.beginPath(); c.roundRect(x - dw / 2, y - dh, dw, dh, [dw / 2, dw / 2, 0, 0]); c.fill();
      if (k < 0.4) { drawEmblem(c, x, y - dh * 0.55, 0.85 * s, emblem, { t: g.time * 2, line: 1.4, tone: (v) => mix(v, '#111111', 0.35) }); c.fillStyle = '#fff'; let px = 0.72 * s; c.font = font(px); const tw = c.measureText(words.door).width; if (tw > Math.min(w - 32, 11 * s)) px *= Math.min(w - 32, 11 * s) / tw; c.font = font(px); c.fillText(words.door, w > 700 ? x : w / 2, y - dh - 0.85 * s); }
    }
  });

  // след, искры, герой
  g.trail.forEach((v, i) => { const q = i / g.trail.length; c.fillStyle = alpha(accent, q * 0.5); c.beginPath(); c.arc(X(v.x), Y(v.y + 0.4), q * 0.26 * s, 0, 7); c.fill(); });
  for (const v of g.sparks) { c.fillStyle = alpha(v.color, Math.min(1, v.life * 1.6)); c.beginPath(); c.arc(X(v.x), Y(v.y), Math.max(1.4, 0.09 * s * (0.5 + v.life)), 0, 7); c.fill(); }
  const e = g.hero, size = s * (1 + k * 1.5), sq = 1 + Math.sin(g.squash * Math.PI) * -0.3, st = Math.max(-0.1, Math.min(0.22, Math.abs(e.vy) * 0.013));
  c.save(); c.translate(X(e.x), Y(e.y)); c.rotate(e.vx * 0.028); c.scale(2 - sq - st, sq + st);
  c.lineWidth = 0.09 * size; c.strokeStyle = ink; c.fillStyle = '#fff';
  c.beginPath(); c.moveTo(-0.34 * size, 0); c.quadraticCurveTo(0, 0.06 * size, 0.34 * size, 0); c.lineTo(0.07 * size, -0.8 * size); c.lineTo(-0.07 * size, -0.8 * size); c.closePath(); c.stroke(); c.fill();
  c.beginPath(); c.arc(0, -0.98 * size, 0.27 * size, 0, 7); c.stroke(); c.fill();
  c.fillStyle = ink; for (const q of [-0.09, 0.09]) { c.beginPath(); c.arc((q + g.face * 0.08) * size, -1.0 * size, 0.035 * size, 0, 7); c.fill(); }
  c.fillStyle = accent; c.beginPath(); c.roundRect(-0.17 * size, -0.78 * size, 0.34 * size, 0.1 * size, 0.04 * size); c.fill();
  c.beginPath(); c.moveTo(-g.face * 0.12 * size, -0.74 * size); c.quadraticCurveTo(-g.face * 0.45 * size, (-0.8 + Math.sin(g.time * 9) * 0.07) * size, -g.face * 0.68 * size, (-0.62 + Math.sin(g.time * 9 + 1) * 0.1) * size); c.lineTo(-g.face * 0.2 * size, -0.66 * size); c.fill();
  c.restore();

  // название: появляется, когда ступени коснулись
  const now = g.label && steps[g.label.i];
  if (now?.lot && k < 0.3) {
    const a = Math.min(1, g.label!.age * 6), look = colorOfStep(now, accent), px = Math.max(16, Math.min(24, s * 0.42)), room = w - 24;
    c.font = font(px); let size1 = px; const tw = c.measureText(now.lot.title).width; if (tw > room - 32) size1 *= (room - 32) / tw; c.font = font(size1);
    const sub = now.lot.kind === 'site' ? words.still : now.lot.skill[language], bw = Math.min(room, Math.max(tw * (size1 / px), sub.length * 8) + 32), x = Math.max(12 + bw / 2, Math.min(w - 12 - bw / 2, X(now.x))), y = Y(now.y) + 1.05 * s + (1 - a) * 14;
    c.globalAlpha = a; c.fillStyle = '#111111E6'; plate(c, x - bw / 2, y, bw, px + 40, 10); c.fill(); c.strokeStyle = look; c.lineWidth = 2.5; c.stroke();
    c.fillStyle = '#fff'; c.fillText(now.lot.title, x, y + px * 0.5 + 9); c.fillStyle = look; c.font = font(14, 700); c.fillText(sub, x, y + px + 23); c.globalAlpha = 1;
  }
}
