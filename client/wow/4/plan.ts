/* План города: чистый расчёт из данных кабинета. Одни данные дают один и тот же город.
   Замечания, пропуски, фамилия и ID сюда не попадают: в seed уходит только необратимое число */
import type { Dashboard, IsoDate, Skill } from '@shared/contracts';
import { random, seedOf } from '../../family/story/look';

/** house: работа принята. site: ещё в работе. tower: воркшоп прошёл. rising: воркшоп идёт. ahead: запись на будущий воркшоп */
export type LotKind = 'house' | 'site' | 'tower' | 'rising' | 'ahead';
export type Lot = {
  kind: LotKind; skill: Skill; title: string; date: IsoDate;
  /** работа сдана и ждёт проверки */ waiting?: boolean; /** Participated: участие, а не «пройден» */ joined?: boolean;
  x: number; z: number; w: number; d: number; h: number; style: number; seed: number;
  /** секунда, на которой начинается стройка */ at: number;
};
export type Cell = { x: number; z: number; kind: 'plaza' | 'district' | 'park' | 'pond'; skill?: Skill };
export type Tree = { x: number; z: number; s: number; k: number };
export type Plan = { name: string; seed: number; village: boolean; size: number; street: number; reach: number; cells: Cell[]; lots: Lot[]; trees: Tree[] };

/** Город строится ровно столько секунд, потом наступает вечер */
export const BUILD = 20, DUSK = 5, GROW = 1.1;
const PITCH = 2.15, STREET = 1.7;

export type Raw = Pick<Lot, 'kind' | 'skill' | 'title' | 'date' | 'waiting' | 'joined'>;
export function rawLots(d: Dashboard): Raw[] {
  const out: Raw[] = [];
  for (const a of d.activities) {
    const last = a.attempts.at(-1);
    if (a.state === 'done' && a.awardedOn) out.push({ kind: 'house', skill: a.skill, title: a.title, date: a.awardedOn });
    else if (a.state !== 'todo' && last) out.push({ kind: 'site', skill: a.skill, title: a.title, date: last.date, waiting: a.state === 'pending' });
  }
  for (const h of d.history) {
    const base = { skill: h.skill, title: h.title };
    if (h.status === 'Complete' || h.status === 'Participated') out.push({ ...base, kind: 'tower', date: h.endDate, joined: h.status === 'Participated' });
    else if (h.status === 'Ongoing') out.push({ ...base, kind: 'rising', date: h.firstSession });
    else if (h.status === 'Subscribed') out.push({ ...base, kind: 'ahead', date: h.firstSession });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

export function planOf(d: Dashboard): Plan {
  const raw = rawLots(d), { firstName, lastName, joinedDate } = d.learner;
  const seed = seedOf([firstName, lastName, joinedDate, ...raw.map((r) => r.title + r.date)].join('|')), rnd = random(seed);
  const shuffled = <T,>(list: T[]) => list.map((v) => [rnd(), v] as const).sort((a, b) => a[0] - b[0]).map((v) => v[1]);

  const skills = [...new Map([...d.learner.skills, ...raw.map((r) => r.skill)].map((s) => [s.id, s])).values()].filter((s) => raw.some((r) => r.skill.id === s.id));
  const most = Math.max(1, ...skills.map((s) => raw.filter((r) => r.skill.id === s.id).length));
  const n = Math.max(2, Math.ceil(Math.sqrt(most))), size = n * PITCH + 0.35, step = size + STREET;
  const village = raw.length < 9;

  // Кварталы растут от площади, каждый следующий касается уже построенных
  const cells: Cell[] = [{ x: 0, z: 0, kind: 'plaza' }], taken = new Set(['0,0']), edge = new Map<string, { i: number; j: number; far: number }>();
  const open = (i: number, j: number) => { for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const k = `${i + a},${j + b}`; if (!taken.has(k) && !edge.has(k)) edge.set(k, { i: i + a, j: j + b, far: Math.hypot(i + a, j + b) + rnd() * 0.75 }); } };
  open(0, 0);
  const grow = (cell: Omit<Cell, 'x' | 'z'>) => { const [key, c] = [...edge].sort((a, b) => a[1].far - b[1].far)[0]!; edge.delete(key); taken.add(key); open(c.i, c.j); cells.push({ ...cell, x: c.i * step, z: c.j * step }); };
  const parks = skills.length > 2 ? 2 : 3, order: Omit<Cell, 'x' | 'z'>[] = [...skills.map((skill) => ({ kind: 'district' as const, skill })), ...Array.from({ length: parks }, (_, i) => ({ kind: i === 0 ? 'pond' as const : 'park' as const }))];
  for (const c of shuffled(order)) grow(c);

  const lots: Lot[] = [], trees: Tree[] = [];
  const when = (i: number) => 0.8 + (raw.length > 1 ? i / (raw.length - 1) : 0) * (BUILD - 0.8 - GROW);
  for (const c of cells) {
    const slot = (k: number) => ({ x: c.x + ((k % n) - (n - 1) / 2) * PITCH, z: c.z + (Math.floor(k / n) - (n - 1) / 2) * PITCH });
    let free = shuffled(Array.from({ length: n * n }, (_, k) => k));
    if (c.kind === 'district') {
      const mine = raw.map((r, i) => ({ r, i })).filter((v) => v.r.skill.id === c.skill!.id), big = (r: Raw) => r.kind !== 'house' && r.kind !== 'site';
      let count = 0;
      for (const { r, i } of [...mine.filter((v) => big(v.r)), ...mine.filter((v) => !big(v.r))]) {
        const at = slot(free.shift()!), w = big(r) ? 1.62 : 1.25 + rnd() * 0.3, deep = big(r) ? 1.62 : 1.25 + rnd() * 0.3;
        const level = r.title.endsWith('2') ? 1.8 : 0;
        const h = big(r) ? 6 + level + rnd() * 1.4 : village ? 0.85 + rnd() * 0.35 : 1.1 + count++ * 0.34 + rnd() * 0.8;
        lots.push({ ...r, ...at, w, d: deep, h, style: village ? 1 : Math.floor(rnd() * 4), seed: Math.floor(rnd() * 1e9), at: when(i) });
      }
      for (const k of free) for (let q = 0; q < 3; q++) { const p = slot(k); trees.push({ x: p.x + (rnd() - 0.5) * 1.3, z: p.z + (rnd() - 0.5) * 1.3, s: 0.6 + rnd() * 0.5, k: rnd() }); }
    } else if (c.kind === 'park') for (let q = 0; q < n * n * 3; q++) trees.push({ x: c.x + (rnd() - 0.5) * size * 0.86, z: c.z + (rnd() - 0.5) * size * 0.86, s: 0.65 + rnd() * 0.85, k: rnd() });
    else { const ring = c.kind === 'pond' ? 12 : 8; for (let q = 0; q < ring; q++) { const a = (q + 0.5) / ring * Math.PI * 2, r = size * (c.kind === 'pond' ? 0.44 : 0.46); trees.push({ x: c.x + Math.sign(Math.cos(a)) * Math.min(size * 0.43, Math.abs(Math.cos(a)) * r * 1.25), z: c.z + Math.sign(Math.sin(a)) * Math.min(size * 0.43, Math.abs(Math.sin(a)) * r * 1.25), s: 0.55 + rnd() * 0.35, k: rnd() }); } }
  }
  lots.sort((a, b) => a.at - b.at);
  // остров всегда вокруг нуля, чтобы камера крутилась вокруг его середины
  const mid = (k: 'x' | 'z') => (Math.min(...cells.map((c) => c[k])) + Math.max(...cells.map((c) => c[k]))) / 2, mx = mid('x'), mz = mid('z');
  for (const p of [...cells, ...lots, ...trees]) { p.x -= mx; p.z -= mz; }
  return { name: firstName, seed, village, size, street: STREET, reach: Math.max(...cells.map((c) => Math.hypot(Math.abs(c.x) + step / 2, Math.abs(c.z) + step / 2))), cells, lots, trees };
}
