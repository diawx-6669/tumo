import { expect, it } from 'vitest';
import { scaled } from '../../client/life/LargeText';

it('крупный текст: пиксели растут один раз, относительные размеры не трогаем', () => {
  const once = scaled('14px')!;
  expect(once).toBe('calc(14px * var(--life-text, 1))');
  expect(scaled(once)).toBeNull();
  expect(scaled('clamp(24px, 6.4vw, 34px)')).toBe('calc(clamp(24px, 6.4vw, 34px) * var(--life-text, 1))');
  for (const x of ['', 'inherit', '1.2em', '100%']) expect(scaled(x)).toBeNull();
});
