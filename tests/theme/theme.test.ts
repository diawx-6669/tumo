import { expect, it } from 'vitest';
import { LOOKS } from '../../client/family/story/look';
import { contrast, shades } from '../../client/theme';

it.each(Object.entries(LOOKS))('цвет направления %s читается везде', (_id, { color }) => {
  const s = shades(color);
  expect(contrast('#111111', s['--accent'])).toBeGreaterThanOrEqual(4.5);
  expect(contrast(s['--accent-deep'], s['--mist'])).toBeGreaterThanOrEqual(4.5);
  expect(contrast('#54595F', s['--mist'])).toBeGreaterThanOrEqual(4.5);
  expect(contrast('#12734A', s['--paper'])).toBeGreaterThanOrEqual(4.5);
});
