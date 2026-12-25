import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { corners, PLANS, wayTo, within } from '../../client/three/plans';

const ids = readFileSync('data/rooms.csv', 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(',')).map(([id, floor]) => [id!, Number(floor) as 2 | 3] as const);
it.each(ids)('кабинет %s стоит на плане, путь к нему не проходит сквозь стены и проёмы', (id, floor) => {
  const p = PLANS[floor], shape = p.rooms[id] ? corners(p.rooms[id]) : p.zones[id]!.shape;
  for (const [x, y] of shape) expect(Math.hypot(x - p.centre[0], y - p.centre[1])).toBeLessThan(p.radius);
  const way = wayTo(floor, id);
  expect(way.length).toBeGreaterThan(10);
  const walls = [...p.solid, p.atrium, ...p.voids, ...(p.desk ? [p.desk.shape] : []), ...Object.entries(p.rooms).filter(([k]) => k !== id).map(([, r]) => corners(r)), ...Object.entries(p.zones).filter(([k]) => k !== id).map(([, z]) => z.shape)];
  const bad = way.filter((q) => walls.some((w) => within(q, w))).map((q) => q.map(Math.round).join());
  expect(bad).toEqual([]);
  const end = way.at(-1)!;
  expect(Math.min(...shape.map((a, i) => { const b = shape[(i + 1) % shape.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]); return Math.abs((b[0] - a[0]) * (a[1] - end[1]) - (a[0] - end[0]) * (b[1] - a[1])) / L; }))).toBeLessThan(6);
});
