/* «Игра по твоему пути»: платформы это настоящие записи по порядку дат, наверху дверь следующего воркшопа */
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Dashboard, Language } from '@shared/contracts';
import { fmtDate, makeT, plural } from '../../i18n';
import { Canvas, Stage, useCalm } from '../../family/story/engine';
import { emblemOf } from '../../family/story/look';
import { storyOf } from '../../family/story/model';
import { Button, Icon } from '../../ui';
import { colorOfStep, drawGame, type Play } from './draw';
import { hero, levelOf, move, type Level } from './level';
import './game.css';

const fresh = (): Play => ({ hero: hero(), seen: new Set([0]), sparks: [], trail: [], squash: 0, face: 1, cam: 3.4, zoom: 0, aside: 1, label: null, time: 0 });
const summit = (l: Level): Play => { const p = l.steps.at(-1)!; return { ...fresh(), hero: { ...hero(), x: p.x, y: p.y, on: l.steps.length - 1 }, seen: new Set(l.steps.keys()), cam: p.y, zoom: 1 }; };
const css = (name: string, spare: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || spare;
const TICK = 1 / 120;

export default function Game({ dashboard, language, onClose }: { dashboard: Dashboard; language: Language; onClose: () => void }) {
  const t = makeT(language), calm = useCalm();
  const level = useMemo(() => levelOf(dashboard), [dashboard]), mark = useMemo(() => emblemOf(storyOf(dashboard)), [dashboard]), tint = useMemo(() => ({ accent: css('--accent', '#CA7ED4'), ink: css('--ink', '#111111') }), []);
  const [phase, setPhase] = useState<'start' | 'play' | 'won'>('start'), [found, setFound] = useState(0), [said, setSaid] = useState('');
  const g = useRef<Play>(fresh()), keys = useRef({ left: false, right: false, jump: false }), rest = useRef(0), over = useRef(false);
  // спокойный режим показывает сразу готовый кадр: весь путь целиком
  const still = calm && phase !== 'play', view = useMemo(() => summit(level), [level]);

  const start = () => { g.current = fresh(); keys.current = { left: false, right: false, jump: false }; over.current = false; setFound(0); setSaid(''); setPhase('play'); };
  const burst = (x: number, y: number, color: string, n: number, power = 5) => { if (!calm) for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2; g.current.sparks.push({ x, y, vx: Math.cos(a) * power * Math.random(), vy: Math.abs(Math.sin(a)) * power, life: 0.6 + Math.random() * 0.5, color }); } };
  const land = (i: number) => {
    const p = g.current, s = level.steps[i]!;
    p.squash = 1;
    if (s.lot) { if (p.label?.i !== i) p.label = { i, age: 0 }; } else p.label = null;
    if (p.seen.has(i)) return;
    p.seen.add(i); burst(p.hero.x, s.y, colorOfStep(s, tint.accent), s.save ? 34 : s.lot ? 20 : 7, s.save ? 8 : 5);
    if (s.lot) { setFound((n) => n + 1); setSaid(s.save ? t(`${s.lot.title}. Сохранено`, `${s.lot.title}. Сақталды`) : s.lot.title); }
    if (i === level.steps.length - 1) { over.current = true; p.label = null; for (let q = 0; q < 6; q++) burst((q - 2.5) * 1.6, s.y + 3, level.steps.filter((v) => v.lot).map((v) => colorOfStep(v, tint.accent))[q % Math.max(1, level.named)] ?? tint.accent, 26, 11); setPhase('won'); }
  };
  const step = (dt: number) => {
    const p = g.current, k = keys.current, h = p.hero;
    p.time += dt;
    if (phase === 'play' && !over.current) {
      const dir = +k.right - +k.left; if (dir) p.face = dir;
      for (rest.current += dt; rest.current >= TICK && !over.current; rest.current -= TICK) { const r = move(h, level, { dir, jump: k.jump }, TICK); if (r === 'fell') { p.trail = []; p.label = null; setSaid(t('Ещё раз отсюда', 'Осы жерден қайтадан')); } else if (r !== null) land(r); }
      p.trail.push({ x: h.x, y: h.y }); if (p.trail.length > 16) p.trail.shift();
    } else p.trail.shift();
    p.squash = Math.max(0, p.squash - dt * 5.5);
    if (p.label) p.label.age += dt;
    p.cam += (Math.max(3.4, h.y + 2.4) - p.cam) * (1 - Math.exp(-4.2 * dt));
    if (phase !== 'start') p.aside *= Math.exp(-3 * dt);
    if (phase === 'won') p.zoom += (1 - p.zoom) * (1 - Math.exp(-1.5 * dt * Math.min(1, p.zoom * 6 + 0.25)));
    p.sparks = p.sparks.filter((s) => { s.life -= dt * 0.9; s.vy -= 9 * dt; s.x += s.vx * dt; s.y += s.vy * dt; return s.life > 0; });
  };

  useEffect(() => {
    if (phase !== 'play') return;
    const set = (on: boolean) => (e: KeyboardEvent) => {
      const key = ({ ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'jump', ArrowUp: 'jump', KeyW: 'jump' } as const)[e.code as 'Space'];
      if (key && !(e.target as HTMLElement).closest?.('.wow5__close')) { e.preventDefault(); keys.current[key] = on; }
    }, down = set(true), up = set(false), drop = () => { keys.current = { left: false, right: false, jump: false }; };
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', drop);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', drop); };
  }, [phase]);
  // на телефоне одна кнопка сразу и ведёт, и прыгает: удерживать две одновременно неудобно
  const hold = (side: 'left' | 'right') => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => { e.currentTarget.setPointerCapture(e.pointerId); keys.current[side] = true; keys.current.jump = true; },
    onPointerUp: () => { keys.current[side] = false; keys.current.jump = keys.current.left || keys.current.right; },
    onPointerCancel: () => { keys.current[side] = false; keys.current.jump = keys.current.left || keys.current.right; },
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  });
  const { door, named } = level, words = { door: door?.title ?? 'TUMO', still: t('Ещё в работе', 'Әлі жұмыста') };
  if (import.meta.env.DEV) (window as unknown as { __game?: unknown }).__game = { g, keys, level };

  return (
    <Stage bare title={t('Игра по твоему пути', 'Сенің жолыңмен ойын')} onClose={onClose} className="wow5">
      <Canvas calm={still} still={0} always={!still} className="wow5__canvas" draw={(c, w, h, _, dt) => { if (!still) step(dt); drawGame(c, w, h, level, still ? view : g.current, mark, language, tint, words); }} />
      {phase === 'play' && <p className="wow5__score"><b>{found}</b><span>{t(`из ${named}`, `/ ${named}`)}</span></p>}
      <p className="vh" role="status">{said}</p>
      {phase === 'start' && (
        <div className="wow5__panel">
          <p className="wow5__kind">{t('Игра по твоему пути', 'Сенің жолыңмен ойын')}</p>
          <h2>{dashboard.learner.firstName}</h2>
          <p>{door ? t(`Прыгай по своим работам вверх. За дверью ${door.title}.`, `Жұмыстарың бойымен жоғары секір. Есіктің ар жағында ${door.title}.`) : t('Прыгай по своим работам вверх, до двери TUMO.', 'Жұмыстарың бойымен TUMO есігіне дейін жоғары секір.')}</p>
          <button type="button" className="wow5__go" autoFocus onClick={start}>{t('Играть', 'Ойнау')}</button>
          <p className="wow5__keys"><span className="is-desk">{t('Стрелки ведут, пробел прыгает. Его можно держать.', 'Көрсеткілер бағыттайды, бос орын пернесі секіртеді. Оны басып тұруға болады.')}</span><span className="is-touch">{t('Держи кнопку: она ведёт и прыгает сама.', 'Батырманы басып тұр: ол өзі бағыттап, секіртеді.')}</span></p>
        </div>
      )}
      {phase === 'won' && (
        <div className="wow5__panel is-won">
          <p className="wow5__kind">{door ? t('Дверь открыта', 'Есік ашық') : t('Дверь TUMO открыта', 'TUMO есігі ашық')}</p>
          <h2>{door ? door.title : dashboard.learner.firstName}</h2>
          <p>{door ? t(`Первый урок ${fmtDate(door.date, language)} ${door.date.slice(0, 4)}. Это твой путь целиком: ${named} ${plural(named, 'шаг', 'шага', 'шагов')}.`, `Алғашқы сабақ: ${door.date.slice(0, 4)} жылғы ${fmtDate(door.date, language)}. Бұл сенің бүкіл жолың: ${named} қадам.`) : t(`Это твой путь целиком: ${named} ${plural(named, 'шаг', 'шага', 'шагов')}.`, `Бұл сенің бүкіл жолың: ${named} қадам.`)}</p>
          <button type="button" className="wow5__go" onClick={start}>{t('Ещё раз', 'Тағы бір рет')}</button>
        </div>
      )}
      <Button variant="quiet" icon="cross" className="wow5__close" onClick={onClose}><span className="vh">{t('Закрыть', 'Жабу')}</span></Button>
      {phase === 'play' && <div className="wow5__pads"><button type="button" {...hold('left')}><Icon name="left" /><span className="vh">{t('Прыгать влево', 'Солға секіру')}</span></button><button type="button" {...hold('right')}><Icon name="right" /><span className="vh">{t('Прыгать вправо', 'Оңға секіру')}</span></button></div>}
    </Stage>
  );
}
