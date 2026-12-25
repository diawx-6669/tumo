/* Общая механика: холст, цикл кадров, счётчики, полноэкранная сцена */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useT } from '../../i18n';
import { Button } from '../../ui';

const QUIET = '(prefers-reduced-motion: reduce)';
export function useCalm(): boolean {
  const [calm, setCalm] = useState(() => typeof matchMedia === 'function' && matchMedia(QUIET).matches);
  useEffect(() => { const q = matchMedia(QUIET), on = () => setCalm(q.matches); q.addEventListener('change', on); return () => q.removeEventListener('change', on); }, []);
  return calm;
}

/** Кадры идут только на видимой вкладке. dt ограничен, чтобы после паузы ничего не прыгало */
export function useLoop(step: (dt: number, now: number) => void, active = true) {
  const fn = useRef(step);
  useLayoutEffect(() => { fn.current = step; });
  useEffect(() => {
    if (!active) return;
    let id = 0, last = 0;
    const tick = (now: number) => { const dt = last ? Math.min((now - last) / 1000, 0.05) : 0; last = now; fn.current(dt, now); id = requestAnimationFrame(tick); };
    const watch = () => { cancelAnimationFrame(id); last = 0; if (!document.hidden) id = requestAnimationFrame(tick); };
    watch();
    document.addEventListener('visibilitychange', watch);
    return () => { cancelAnimationFrame(id); document.removeEventListener('visibilitychange', watch); };
  }, [active]);
}

export type Draw = (c: CanvasRenderingContext2D, w: number, h: number, t: number, dt: number) => void;
/** Холст под размер блока и плотность экрана. При спокойном режиме рисует один готовый кадр и повторяет его при изменениях.
    Если кадры не успевают, плотность холста снижается. */
export function Canvas({ draw, className = '', calm, still = 60, always = false, paused = false }: { draw: Draw; className?: string; calm: boolean; still?: number; always?: boolean; paused?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const s = useRef({ t: 0, w: 0, h: 0, dpr: 1, slow: 0, cap: 2 });
  const fn = useRef(draw);
  useLayoutEffect(() => { fn.current = draw; });
  const size = useCallback(() => {
    const el = ref.current, k = s.current;
    if (!el) return;
    k.w = el.clientWidth; k.h = el.clientHeight; k.dpr = Math.min(devicePixelRatio || 1, k.cap);
    el.width = Math.max(1, Math.round(k.w * k.dpr)); el.height = Math.max(1, Math.round(k.h * k.dpr));
  }, []);
  const paint = useCallback((dt: number) => {
    const c = ref.current?.getContext('2d'), k = s.current;
    if (!c || !k.w) return;
    c.setTransform(k.dpr, 0, 0, k.dpr, 0, 0);
    c.clearRect(0, 0, k.w, k.h);
    fn.current(c, k.w, k.h, k.t, dt);
  }, []);
  useEffect(() => {
    const el = ref.current!;
    size(); paint(0);
    const watch = new ResizeObserver(() => { if (el.clientWidth !== s.current.w || el.clientHeight !== s.current.h) { size(); paint(0); } });
    watch.observe(el);
    return () => watch.disconnect();
  }, [size, paint]);
  useEffect(() => { if (calm) { s.current.t = still; paint(0); } }, [calm, still, draw, paint]);
  useLoop((dt) => {
    const k = s.current;
    if (!calm) k.t += dt;
    if (dt > 0.034) k.slow++; else if (k.slow) k.slow -= 0.5;
    if (k.slow > 40 && k.cap > 1) { k.cap = 1; k.slow = 0; size(); }
    paint(calm ? 0 : dt);
  }, (always || !calm) && !paused);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

export const ease = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;
/** Число плавно догоняет значение. Скринридер читает сразу итог */
export function Count({ value, ms = 700, suffix = '', from }: { value: number; ms?: number; suffix?: string; from?: number }) {
  const calm = useCalm();
  const [shown, setShown] = useState(calm ? value : from ?? value);
  const live = useRef(shown);
  useEffect(() => {
    if (calm) { live.current = value; setShown(value); return; }
    const start = live.current, t0 = performance.now();
    if (start === value) return;
    let id = requestAnimationFrame(function tick(now) {
      const p = Math.min(1, (now - t0) / ms), v = Math.round(start + (value - start) * ease(p));
      live.current = v; setShown(v);
      if (p < 1) id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [value, ms, calm]);
  return <span className="num"><span aria-hidden="true">{shown}{suffix}</span><span className="vh">{value}{suffix}</span></span>;
}

/** Полноэкранная сцена на <dialog>: фокус внутри, Esc закрывает, страница под ней не прокручивается */
export function Stage({ title, onClose, className = '', children, bare = false, innerRef }: { title: string; onClose: () => void; className?: string; children: ReactNode; bare?: boolean; innerRef?: RefObject<HTMLDialogElement | null> }) {
  const own = useRef<HTMLDialogElement>(null), ref = innerRef ?? own;
  const t = useT();
  useEffect(() => {
    const d = ref.current, root = document.documentElement, back = document.activeElement as HTMLElement | null;
    if (d && !d.open) d.showModal();
    root.classList.add('fam-locked');
    return () => { root.classList.remove('fam-locked'); back?.focus?.({ preventScroll: true }); };
  }, [ref]);
  return (
    <dialog ref={ref} className={`fam-stage on-ink ${className}`} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {!bare && <header className="fam-stage__bar"><h2>{title}</h2><Button variant="quiet" icon="cross" onClick={onClose}>{t('Закрыть', 'Жабу')}</Button></header>}
      {children}
    </dialog>
  );
}
