/* Переходы между видами. Нет View Transitions или включено «меньше движения»: обычное мгновенное переключение */
export type Morph = 'login' | 'screen' | 'color';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function morph(kind: Morph, update: () => void | Promise<void>, before?: () => void) {
  if (typeof document.startViewTransition !== 'function' || calm()) { void update(); return; }
  const root = document.documentElement;
  root.dataset.vt = kind;
  before?.();
  const vt = document.startViewTransition(update);
  vt.ready.catch(() => {}); // браузер пропустил анимацию: сам вид уже сменился
  vt.finished.catch(() => {}).finally(() => { if (root.dataset.vt === kind) delete root.dataset.vt; });
}

/** Пока снимок не готов, кадры стоят, поэтому ждём таймером, а не requestAnimationFrame */
export const pause = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });

/** Новый цвет разливается кругом из середины нажатой кнопки */
export function pour(from: Element, update: () => void) {
  const b = from.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, s = document.documentElement.style;
  s.setProperty('--pour-x', `${x}px`);
  s.setProperty('--pour-y', `${y}px`);
  s.setProperty('--pour-r', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
  morph('color', update);
}
