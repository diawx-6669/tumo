/* Уровень и физика прыжков. Всё считается без экрана, поэтому бот в тестах проходит те же уровни, что и ученик */
import type { Dashboard, IsoDate } from '@shared/contracts';
import { random, seedOf } from '../../family/story/look';
import { rawLots, type Raw } from '../4/plan';

/** lot: настоящая запись. Без lot это обычная ступень: она ничего не означает и подписи не имеет */
export type Step = { x: number; y: number; w: number; lot: Raw | null; save: boolean };
export type Level = { steps: Step[]; door: { title: string; date: IsoDate } | null; height: number; seed: number; named: number };
export const HALF = 5, G = 30, JUMP = 13.5, SPEED = 6.6, BODY = 0.3;
const HOPS = 44, REST = 8;

export function levelOf(d: Dashboard): Level {
  const lots = rawLots(d).filter((r) => r.kind !== 'ahead'), n = Math.max(HOPS, lots.length * 2);
  const seed = seedOf([d.learner.firstName, d.learner.lastName, d.learner.joinedDate, ...lots.map((r) => r.title + r.date)].join('|')), rnd = random(seed);
  const at = new Map(lots.map((r, i) => [Math.round(((i + 1) * n) / (lots.length + 1)), r]));
  const steps: Step[] = [{ x: 0, y: 0, w: HALF * 2, lot: null, save: true }];
  let side = rnd() > 0.5 ? 1 : -1, rest = 0;
  for (let i = 1; i <= n; i++) {
    const lot = at.get(i) ?? null, workshop = lot?.kind === 'tower' || lot?.kind === 'rising', save = workshop || ++rest >= REST;
    if (save) rest = 0;
    const w = save ? 4.4 : lot ? 3.1 : 2.2, last = steps[i - 1]!, edge = HALF - w / 2, far = 1.7 + rnd() * 1.7;
    if (Math.abs(last.x + side * far) > edge || rnd() < 0.22) side = -side;
    steps.push({ x: Math.max(-edge, Math.min(edge, last.x + side * far)), y: last.y + 2 + rnd() * 0.35, w, lot, save });
  }
  steps.push({ x: 0, y: steps[n]!.y + 2.2, w: 6.4, lot: null, save: true });
  return { steps, door: d.next && { title: d.next.title, date: d.next.firstSession }, height: steps.at(-1)!.y, seed, named: lots.length };
}

export type Hero = { x: number; y: number; vx: number; vy: number; on: number; save: number; late: number; early: number };
export type Input = { dir: number; jump: boolean };
export const hero = (): Hero => ({ x: 0, y: 0, vx: 0, vy: 0, on: 0, save: 0, late: 0, early: 0 });
/** Один шаг. Вернёт номер ступени при приземлении, 'fell' при возврате на сохранение, иначе null */
export function move(h: Hero, { steps }: Level, k: Input, dt: number): number | 'fell' | null {
  h.vx += (k.dir * SPEED - h.vx) * Math.min(1, dt * (h.on >= 0 ? 18 : 11));
  h.x = Math.max(-HALF + BODY, Math.min(HALF - BODY, h.x + h.vx * dt));
  // прыжок прощает промах на 0,12 с: и чуть раньше земли, и чуть позже края
  h.early = k.jump ? 0.12 : Math.max(0, h.early - dt);
  h.late = h.on >= 0 ? 0.12 : Math.max(0, h.late - dt);
  if (h.early > 0 && h.late > 0) { h.vy = JUMP; h.on = -1; h.late = h.early = 0; }
  const s = steps[h.on];
  if (s) { if (Math.abs(h.x - s.x) > s.w / 2 + BODY) h.on = -1; else return null; }
  const before = h.y;
  h.vy = Math.max(-19, h.vy - G * dt); h.y += h.vy * dt;
  if (h.vy <= 0) for (let i = steps.length - 1; i >= 0; i--) {
    const p = steps[i]!;
    if (before >= p.y - 1e-6 && h.y <= p.y && Math.abs(h.x - p.x) <= p.w / 2 + BODY) { h.y = p.y; h.vy = 0; h.on = i; if (p.save && i > h.save) h.save = i; return i; }
  }
  const safe = steps[h.save]!;
  if (h.y < safe.y - 5) { Object.assign(h, { x: safe.x, y: safe.y, vx: 0, vy: 0, on: h.save, late: 0, early: 0 }); return 'fell'; }
  return null;
}
