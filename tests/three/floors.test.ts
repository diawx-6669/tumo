import { expect, it } from 'vitest';
import { outside } from '../../client/three/building';

it('в кадре «весь этаж» чужой этаж и сетка «Шара» скрыты при любой ширине экрана', () => {
  for (const whole of [15, 17, 18.3, 23, 27, 40]) expect(outside(whole, whole)).toBe(0);
  expect(outside(27, 18.3)).toBe(1);
  expect(outside(8, 18.3)).toBe(0);
});
