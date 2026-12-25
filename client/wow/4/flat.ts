/* Город на обычном Canvas: картинка для кнопки и для браузеров без WebGL */
import { drawEmblem, LOOKS, mix, random, type Emblem } from '../../family/story/look';
import type { Plan } from './plan';

export function drawFlat(c: CanvasRenderingContext2D, w: number, h: number, plan: Plan, emblem: Emblem) {
  const R = plan.reach, k = Math.min(w / (R * 2.05), h / (R * 1.7)), ox = w / 2, oy = h * 0.55;
  const at = (x: number, y: number, z: number) => [ox + (x - z) * 0.707 * k, oy + (x + z) * 0.4 * k - y * 0.8 * k] as const;
  const poly = (pts: (readonly [number, number])[], fill: string) => { c.fillStyle = fill; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
  const box = (x: number, z: number, y: number, bw: number, bh: number, bd: number, color: string) => {
    const a = x - bw / 2, b = x + bw / 2, e = z - bd / 2, f = z + bd / 2, t = y + bh;
    poly([at(a, y, f), at(b, y, f), at(b, t, f), at(a, t, f)], mix(color, '#120B14', 0.45));
    poly([at(b, y, f), at(b, y, e), at(b, t, e), at(b, t, f)], mix(color, '#120B14', 0.64));
    poly([at(a, t, e), at(b, t, e), at(b, t, f), at(a, t, f)], color);
  };
  const g = c.createRadialGradient(ox, oy, 0, ox, oy, R * k * 1.5); g.addColorStop(0, 'rgb(142 72 164 / .6)'); g.addColorStop(1, 'rgb(17 17 17 / 0)'); c.fillStyle = g; c.fillRect(-w, -h, w * 3, h * 3);
  const deep = <T extends { x: number; z: number }>(list: T[]) => [...list].sort((a, b) => a.x + a.z - b.x - b.z), step = plan.size + plan.street;
  for (const q of deep(plan.cells)) box(q.x, q.z, -1, step + plan.street, 1, step + plan.street, '#2C2531');
  for (const q of deep(plan.cells)) box(q.x, q.z, 0, plan.size, 0.3, plan.size, q.kind === 'district' ? mix(LOOKS[q.skill!.id].color, '#3A2C42', 0.45) : q.kind === 'plaza' ? '#8E6F98' : '#3F6E52');
  for (const q of plan.cells) {
    if (q.kind !== 'pond' && q.kind !== 'plaza') continue;
    const r = plan.size * 0.4 * k;
    c.save(); c.translate(...at(q.x, 0.3, q.z)); c.scale(1, 0.566); c.fillStyle = q.kind === 'pond' ? '#3C7F9C' : '#241B2A'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
    if (q.kind === 'plaza') drawEmblem(c, 0, 0, r * 0.95, emblem, { line: 1.3 });
    c.restore();
  }
  const things = [...plan.trees.map((v) => ({ x: v.x, z: v.z, tree: v, lot: null })), ...plan.lots.map((v) => ({ x: v.x, z: v.z, tree: null, lot: v }))];
  for (const { x, z, tree, lot } of deep(things)) {
    if (tree) { const [px, py] = at(x, 0.3, z); c.fillStyle = tree.k < 0.45 ? '#3E7F5C' : '#6FA65C'; c.beginPath(); c.moveTo(px - 0.34 * k * tree.s, py); c.lineTo(px, py - 1.2 * k * tree.s); c.lineTo(px + 0.34 * k * tree.s, py); c.fill(); continue; }
    const look = LOOKS[lot.skill.id].color, tall = lot.h, rnd = random(lot.seed), ghost = lot.kind === 'ahead', high = lot.kind === 'site' || lot.kind === 'rising' ? tall * 0.5 : tall;
    c.globalAlpha = ghost ? 0.35 : 1;
    box(x, z, 0.3, lot.w, high, lot.d, look);
    if (!ghost) for (const side of [0, 1]) for (let r = 0; r < Math.floor(high / 0.45); r++) for (let q = -1; q <= 1; q++) {
      if (rnd() < 0.28) continue;
      const y = 0.55 + r * 0.45, u = q * 0.42, s = 0.11, p = (v: number, yy: number) => (side ? at(x + lot.w / 2, yy, z + v) : at(x + v, yy, z + lot.d / 2));
      poly([p(u - s, y), p(u + s, y), p(u + s, y + 0.24), p(u - s, y + 0.24)], rnd() < 0.3 ? mix(look, '#FFFFFF', 0.6) : '#FFD28A');
    }
    if (high < tall) { const a = at(x + lot.w / 2, 0.3, z), b = at(x + lot.w / 2, tall + 1.4, z); c.strokeStyle = '#FFB02E'; c.lineWidth = Math.max(1, 0.12 * k); c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.moveTo(b[0] - 0.5 * k, b[1]); c.lineTo(b[0] + 1.5 * k, b[1]); c.stroke(); }
    c.globalAlpha = 1;
  }
}
