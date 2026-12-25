/* «Моя история»: 5–8 сцен, у каждой свой фон, свой рисунок и свой переход */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { Language } from '@shared/contracts';
import { dayShort, makeT } from '../../i18n';
import { Button, Icon } from '../../ui';
import { Canvas, Count, ease, Stage, useCalm, useLoop, type Draw } from './engine';
import { alpha, drawEmblem, emblemOf, LOOKS, random, type Emblem } from './look';
import { passportOf, type Story } from './model';
import { loadFonts, passportPng, saveBlob, THEMES } from './passport-art';
import { bandIcon, scenesOf, speechOf, type Scene } from './scenes';

const WIPE: Record<Scene['id'], Keyframe[]> = {
  hello: [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(120% at 50% 50%)' }],
  skills: [{ clipPath: 'polygon(0 0, 0 0, 0 100%, 0 100%)' }, { clipPath: 'polygon(0 0, 140% 0, 100% 100%, 0 100%)' }],
  workshops: [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
  awards: [{ clipPath: 'circle(0% at 50% 38%)' }, { clipPath: 'circle(130% at 50% 38%)' }],
  week: [{ clipPath: 'inset(0 50% 0 50%)' }, { clipPath: 'inset(0 0 0 0)' }],
  // ступени: каждая следующая полоса выше предыдущей
  now: [{ clipPath: 'polygon(0 100%, 25% 100%, 25% 110%, 50% 110%, 50% 120%, 75% 120%, 75% 130%, 100% 130%, 100% 140%, 0 140%)' }, { clipPath: 'polygon(0 -40%, 25% -40%, 25% -30%, 50% -30%, 50% -20%, 75% -20%, 75% -10%, 100% -10%, 100% 100%, 0 100%)' }],
  goal: [{ clipPath: 'polygon(50% 50%, 50% 50%, 50% 50%, 50% 50%)' }, { clipPath: 'polygon(50% -60%, 160% 50%, 50% 160%, -60% 50%)' }],
  finale: [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }],
};

export default function Wrapped({ story, language, onClose, onPassport }: { story: Story; language: Language; onClose: () => void; onPassport: () => void }) {
  const t = makeT(language), calm = useCalm();
  const scenes = useMemo(() => scenesOf(story, language), [story, language]), emblem = useMemo(() => emblemOf(story), [story]);
  const [at, setAt] = useState({ i: 0, run: 0 });
  const [prev, setPrev] = useState<{ i: number; run: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const clock = useRef(0), bars = useRef<(HTMLElement | null)[]>([]), stage = useRef<HTMLDivElement>(null), press = useRef(0);
  const i = Math.min(at.i, scenes.length - 1), scene = scenes[i]!, stop = paused || held;

  const go = (to: number) => {
    if (to < 0 || to >= scenes.length) return;
    clock.current = 0;
    setPrev(calm ? null : { ...at, i });
    setAt({ i: to, run: at.run + 1 });
  };
  const replay = () => { setPaused(false); go(0); };
  useEffect(() => { void loadFonts(); }, []);
  // при спокойном режиме сцены не листаются сами: человек решает, когда дальше
  useLoop((dt) => {
    if (!stop && !calm && scene.ms) clock.current += dt * 1000;
    const p = scene.ms && !calm ? Math.min(1, clock.current / scene.ms) : 1;
    bars.current.forEach((b, k) => { if (b) b.style.transform = `scaleX(${k < i ? 1 : k > i ? 0 : p})`; });
    if (scene.ms && !calm && clock.current >= scene.ms) go(i + 1);
  });
  useLayoutEffect(() => {
    // нажатая кнопка могла уйти вместе со сценой: возвращаем фокус, иначе клавиши замолчат
    const room = stage.current?.parentElement;
    const held = document.activeElement;
    if (at.run && room && (!room.contains(held) || held?.closest('[inert]'))) room.focus();
    const el = stage.current?.querySelector<HTMLElement>('[data-now]');
    if (!el || calm || !prev) return;
    const a = el.animate(WIPE[scene.id], { duration: 720, easing: 'cubic-bezier(.7, 0, .2, 1)' });
    a.onfinish = () => setPrev(null);
    return () => a.cancel();
  }, [at.run]);

  const key = (e: KeyboardEvent) => {
    const onButton = (e.target as HTMLElement).closest('button');
    if (e.key === 'ArrowRight') go(i + 1); else if (e.key === 'ArrowLeft') go(i - 1); else if (e.key === 'Home') go(0); else if (e.key === 'End') go(scenes.length - 1);
    else if (e.key === ' ' && !onButton) setPaused(!paused); else return;
    e.preventDefault();
  };
  const down = (e: PointerEvent) => { if (e.button) return; press.current = performance.now(); setHeld(true); };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (!press.current) return;
    const quick = performance.now() - press.current < 280, r = e.currentTarget.getBoundingClientRect();
    press.current = 0; setHeld(false);
    if (quick) go((e.clientX - r.left) / r.width < 0.34 ? i - 1 : i + 1);
  };
  const cancel = () => { press.current = 0; setHeld(false); };
  const view = (k: { i: number; run: number }, now: boolean) => {
    const s = scenes[k.i];
    return s && <section key={k.run} data-now={now || undefined} aria-hidden={!now} inert={!now} className={`fam-w fam-w--${s.id} ${stop ? 'is-paused' : ''} ${calm ? 'is-calm' : ''}`}><Body s={s} story={story} emblem={emblem} language={language} calm={calm} stop={stop} onReplay={replay} onPassport={onPassport} /></section>;
  };
  return (
    <Stage title={story.voice === 'me' ? t('Моя история', 'Менің оқиғам') : t('История обучения', 'Оқу жолы')} onClose={onClose} className="fam-film" bare>
      <div className="fam-film__room" tabIndex={-1} onKeyDown={key}>
        <div className="fam-film__side"><Button variant="quiet" icon="left" disabled={i === 0} onClick={() => go(i - 1)}><span className="vh">{t('Предыдущая сцена', 'Алдыңғы көрініс')}</span></Button></div>
        <div className="fam-film__stage" ref={stage}>
          {prev && view(prev, false)}
          {view({ ...at, i }, true)}
          <div className="fam-film__tap" onPointerDown={down} onPointerUp={up} onPointerCancel={cancel} onPointerLeave={cancel} onContextMenu={(e) => e.preventDefault()} aria-hidden="true" />
          <div className={`fam-film__top is-${scene.id}`}>
            <div className="fam-film__bars" aria-hidden="true">{scenes.map((s, k) => <i key={s.id}><b ref={(el) => { bars.current[k] = el; }} /></i>)}</div>
            <div className="row row--between">
              <span className="small">{t(`Сцена ${i + 1} из ${scenes.length}`, `${scenes.length} көріністің ${i + 1}-і`)}</span>
              <span className="row fam-film__tools">
                {!calm && scene.ms > 0 && <button type="button" onClick={() => setPaused(!paused)} aria-pressed={paused}><svg className="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={paused ? 'M7 4l13 8-13 8z' : 'M6 5h4v14H6zM14 5h4v14h-4z'} /></svg><span className="vh">{paused ? t('Продолжить', 'Жалғастыру') : t('Пауза', 'Кідірту')}</span></button>}
                <button type="button" onClick={onClose}><Icon name="cross" /><span className="vh">{t('Закрыть', 'Жабу')}</span></button>
              </span>
            </div>
          </div>
          <p className="vh" aria-live="polite">{speechOf(scene, language)}</p>
        </div>
        <div className="fam-film__side"><Button variant="quiet" icon="right" disabled={i === scenes.length - 1} onClick={() => go(i + 1)}><span className="vh">{t('Следующая сцена', 'Келесі көрініс')}</span></Button></div>
      </div>
    </Stage>
  );
}

type BodyProps = { s: Scene; story: Story; emblem: Emblem; language: Language; calm: boolean; stop: boolean; onReplay: () => void; onPassport: () => void };
function Body({ s, story, emblem, language, calm, stop, onReplay, onPassport }: BodyProps) {
  const t = makeT(language);
  switch (s.id) {
    case 'hello': return <Hello s={s} emblem={emblem} calm={calm} stop={stop} />;
    case 'skills': return (
      <>
        <div className="fam-w__bands">{s.bands.slice(0, 6).map((b, k) => (
          <div key={b.skill} className="fam-w__band" style={{ '--c': LOOKS[b.skill].color, '--k': k } as CSSProperties}>
            <div className="fam-w__run">{[0, 1, 2, 3].map((x) => <span key={x}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={bandIcon(b.skill)} /></svg>{b.label}</span>)}</div>
          </div>))}</div>
        <div className="fam-w__foot"><h2 className="fam-w__title">{s.title}</h2>{s.note && <p>{s.note}</p>}</div>
      </>
    );
    case 'workshops': return (
      <>
        <svg className="fam-w__rings" viewBox="0 0 400 400" aria-hidden="true">{Array.from({ length: 9 }, (_, k) => <path key={k} style={{ '--k': k } as CSSProperties} d={octagon(34 + k * 21)} />)}</svg>
        <p className="fam-w__huge"><Count from={0} value={s.count} ms={s.count > 3 ? 1400 : 500} /></p>
        <div className="fam-w__foot"><h2 className="fam-w__title">{s.title}</h2><ul className="fam-w__names">{s.names.slice(0, 3).map((n) => <li key={n} className="sign">{n}</li>)}</ul></div>
      </>
    );
    case 'awards': return <Awards s={s} seed={emblem.seed} calm={calm} stop={stop} />;
    case 'week': return (
      <>
        <div className="fam-w__head"><p className="fam-w__title">{s.title}</p><p>{s.note}</p></div>
        {s.days ? <ol className="fam-w__week">{([1, 2, 3, 4, 5, 6, 7] as const).map((d, k) => <li key={d} className={s.days!.includes(k) ? 'is-on' : ''} style={{ '--k': k } as CSSProperties}><i /><span>{dayShort(d, language)}</span></li>)}</ol>
          : <p className="fam-w__huge"><Count from={0} value={s.count} ms={900} /></p>}
        <ul className="fam-w__list">{s.items.slice(0, 4).map((x, k) => <li key={x + k} style={{ '--k': k } as CSSProperties}><Icon name="check" />{x}</li>)}</ul>
      </>
    );
    case 'now': return (
      <>
        <div className="fam-w__head"><p>{s.title}</p><h2 className={`fam-w__title ${/^[\x20-\x7e]+$/.test(s.place) ? 'sign' : ''}`}>{s.place}</h2><p>{s.note}</p></div>
        <svg className="fam-w__stairs" viewBox="0 0 400 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          {Array.from({ length: 7 }, (_, k) => <path key={k} style={{ '--k': k } as CSSProperties} className={k === 4 ? 'is-here' : k > 4 ? 'is-ahead' : ''} d={`M${k * 58 - 4} 430V${366 - k * 46}h58V430z`} />)}
          <g className="fam-w__walker"><circle r="13" /><circle r="22" /></g>
        </svg>
      </>
    );
    case 'goal': return <Goal s={s} language={language} calm={calm} />;
    case 'finale': return <Finale story={story} emblem={emblem} language={language} title={s.title} onReplay={onReplay} onPassport={onPassport} t={t} />;
  }
}
const octagon = (r: number) => `${Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; return `${i ? 'L' : 'M'}${(200 + Math.cos(a) * r).toFixed(1)} ${(200 + Math.sin(a) * r).toFixed(1)}`; }).join('')}z`;

/** Имя собирается из частиц, а потом они дышат на своих местах */
function Hello({ s, emblem, calm, stop }: { s: Extract<Scene, { id: 'hello' }>; emblem: Emblem; calm: boolean; stop: boolean }) {
  const dots = useRef<{ key: string; list: { x: number; y: number; sx: number; sy: number; d: number; c: string; r: number }[] }>({ key: '', list: [] });
  const [ready, setReady] = useState(false);
  useEffect(() => { let on = true; void loadFonts().then(() => on && setReady(true)); return () => { on = false; }; }, []);
  const draw: Draw = (c, w, h, time) => {
    const key = `${w}x${h}${ready}`;
    if (dots.current.key !== key) {
      const el = document.createElement('canvas'), W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(w * 0.36));
      el.width = W; el.height = H;
      const g = el.getContext('2d', { willReadFrequently: true })!;
      let size = H * 0.72;
      const font = () => { g.font = `900 ${size}px 'Geologica Variable', Arial, sans-serif`; };
      font(); const wide = g.measureText(s.name).width; if (wide > W * 0.86) { size *= (W * 0.86) / wide; font(); }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s.name, W / 2, H / 2);
      const px = g.getImageData(0, 0, W, H).data, rnd = random(emblem.seed), step = Math.max(2.6, w / 150), list: typeof dots.current.list = [];
      const colors = emblem.rays.length ? emblem.rays : ['#CA7ED4'];
      for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) if (px[(Math.floor(y) * W + Math.floor(x)) * 4 + 3]! > 120) {
        const a = rnd() * Math.PI * 2, far = w * (0.4 + rnd() * 0.8);
        list.push({ x, y: h * 0.46 - H / 2 + y, sx: w / 2 + Math.cos(a) * far, sy: h * 0.46 + Math.sin(a) * far, d: rnd() * 0.7 + (x / W) * 0.5, c: rnd() < 0.8 ? '#FBF7FB' : colors[Math.floor(rnd() * colors.length)]!, r: step * 0.4 });
      }
      dots.current = { key, list };
    }
    const g = c.createRadialGradient(w / 2, h * 0.46, 0, w / 2, h * 0.46, h * 0.6); g.addColorStop(0, '#411B46'); g.addColorStop(1, '#120B14');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.globalAlpha = 0.3 * ease(time / 2.4); drawEmblem(c, w / 2, h * 0.46, Math.min(w * 0.62, h * 0.4), emblem, { t: time * 2, grow: ease(time / 2.4) }); c.globalAlpha = 1;
    for (const d of dots.current.list) {
      const p = ease((time - d.d) / 1.5), swirl = (1 - p) * 2.4, dx = d.sx - d.x, dy = d.sy - d.y;
      const x = d.x + (dx * Math.cos(swirl) - dy * Math.sin(swirl)) * (1 - p) + Math.sin(time * 1.4 + d.y * 0.05) * 0.7, y = d.y + (dx * Math.sin(swirl) + dy * Math.cos(swirl)) * (1 - p) + Math.cos(time * 1.2 + d.x * 0.04) * 0.9;
      c.globalAlpha = 0.25 + 0.75 * p; c.fillStyle = d.c; c.fillRect(x - d.r, y - d.r, d.r * 2, d.r * 2);
    }
    c.globalAlpha = 1;
  };
  return <><Canvas draw={draw} calm={calm} paused={stop} className="fam-w__fill" /><div className="fam-w__head fam-w__hello"><h2 className="fam-w__title">{s.title}</h2></div><div className="fam-w__foot"><p>{s.note}</p></div></>;
}

/** Созвездие: звёзды зажигаются в том порядке, в котором принимались работы */
function Awards({ s, seed, calm, stop }: { s: Extract<Scene, { id: 'awards' }>; seed: number; calm: boolean; stop: boolean }) {
  const stars = useMemo(() => { const rnd = random(seed ^ 77), n = s.items.length; return s.items.map((x, k) => { const p = n > 1 ? k / (n - 1) : 0.5; return { ...x, x: 0.14 + 0.72 * (0.5 + 0.5 * Math.sin(p * Math.PI * 3.1 + rnd() * 0.7)), y: 0.77 - p * 0.33 + (rnd() - 0.5) * 0.04 }; }); }, [s.items, seed]);
  const dust = useMemo(() => { const rnd = random(seed); return Array.from({ length: 130 }, () => [rnd(), rnd(), rnd(), rnd() * 6] as const); }, [seed]);
  const pace = Math.min(0.42, 3.6 / stars.length);
  const draw: Draw = (c, w, h, time) => {
    c.fillStyle = '#100711'; c.fillRect(0, 0, w, h);
    for (const [x, y, k, p] of dust) { c.globalAlpha = 0.18 + 0.4 * k * (0.6 + 0.4 * Math.sin(time * 1.5 + p)); c.fillStyle = '#E9DDEB'; c.fillRect(x * w, ((y + time * 0.004 * (0.3 + k)) % 1) * h, 1 + k * 1.4, 1 + k * 1.4); }
    c.globalAlpha = 1;
    c.lineWidth = 1.5;
    stars.forEach((a, k) => {
      const p = ease((time - 0.5 - k * pace) / 0.6), b = stars[k - 1];
      if (p <= 0) return;
      const x = a.x * w, y = a.y * h;
      if (b) { c.strokeStyle = 'rgb(247 250 245 / .32)'; c.beginPath(); c.moveTo(b.x * w, b.y * h); c.lineTo(b.x * w + (x - b.x * w) * p, b.y * h + (y - b.y * h) * p); c.stroke(); }
      const r = w * 0.016 * (1 + (1 - p) * 2.6), glow = c.createRadialGradient(x, y, 0, x, y, r * 5.5); glow.addColorStop(0, alpha(a.color, 0.75 * p)); glow.addColorStop(1, alpha(a.color, 0));
      c.fillStyle = glow; c.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
      c.fillStyle = '#FFFFFF'; c.beginPath(); for (let q = 0; q < 8; q++) { const an = (q / 8) * Math.PI * 2 + time * 0.2, rr = q % 2 ? r * 0.42 : r * 1.25; c.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); } c.closePath(); c.fill();
    });
  };
  return (
    <>
      <Canvas draw={draw} calm={calm} paused={stop} className="fam-w__fill" />
      <div className="fam-w__head"><h2 className="fam-w__title"><b className="fam-w__count sign"><Count from={0} value={s.count} ms={Math.min(3600, 500 + s.count * 220)} /></b> {s.title}</h2><p>{s.note}</p></div>
      <div className="fam-w__foot"><Ticker items={s.items.map((x) => x.title)} pace={calm ? 0 : pace} stop={stop} /></div>
    </>
  );
}
function Ticker({ items, pace, stop }: { items: string[]; pace: number; stop: boolean }) {
  const [k, setK] = useState(pace ? 0 : items.length - 1), time = useRef(0);
  useLoop((dt) => { time.current += dt; const n = Math.min(items.length - 1, Math.max(0, Math.floor((time.current - 0.5) / pace))); if (n !== k) setK(n); }, pace > 0 && !stop);
  return <p className="fam-w__ticker">{items[k]}</p>;
}

function Goal({ s, language, calm }: { s: Extract<Scene, { id: 'goal' }>; language: Language; calm: boolean }) {
  const t = makeT(language), ready = s.total > 0 && s.done === s.total;
  return (
    <>
      <div className="fam-w__head"><p>{t('Следующая цель', 'Келесі мақсат')}</p><h2 className={`fam-w__title ${/^[\x20-\x7e]+$/.test(s.title) ? 'sign' : ''}`}>{s.title}</h2><p>{s.note}</p></div>
      {s.total > 0 ? <div className={`fam-w__gate ${ready ? 'is-ready' : ''}`}><Segments done={s.done} total={s.total} calm={calm} /><p><b className="sign"><Count from={0} value={s.done} ms={900} />/{s.total}</b><span>{ready ? t('всё готово', 'бәрі дайын') : t('готово', 'дайын')}</span></p></div>
        : <svg className="fam-w__door" viewBox="0 0 200 200" aria-hidden="true">{[0, 1, 2, 3].map((k) => <path key={k} style={{ '--k': k } as CSSProperties} d={`M${30 + k * 18} 190V${70 + k * 18}a${70 - k * 18} ${70 - k * 18} 0 0 1 ${140 - k * 36} 0V190`} />)}</svg>}
      <div className="fam-w__foot">{s.left.length > 0 && <><p>{t('Осталось сдать', 'Тапсыру керек')}</p><ul className="fam-w__names">{s.left.slice(0, 3).map((x) => <li key={x}>{x}</li>)}</ul></>}</div>
    </>
  );
}
/** Дуги требований. Когда готовы все, зазоры закрываются и кольцо становится целым */
export function Segments({ done, total, added = 0, calm }: { done: number; total: number; added?: number; calm: boolean }) {
  const R = 84, L = 2 * Math.PI * R, full = done + added === total && total > 0, gap = full ? 0 : total > 1 ? 15 : 0, len = L / total - gap;
  return (
    <svg className={`fam-seg ${full ? 'is-full' : ''} ${calm ? 'is-calm' : ''}`} viewBox="0 0 200 200" aria-hidden="true">
      {full && <circle className="fam-seg__flash" cx="100" cy="100" r={R} />}
      {Array.from({ length: total }, (_, k) => (
        <g key={k} transform={`rotate(${(360 / total) * k - 90} 100 100)`}>
          <circle className="fam-seg__track" cx="100" cy="100" r={R} strokeDasharray={`${len} ${L}`} />
          <circle className={`fam-seg__fill ${k < done ? 'is-done' : k < done + added ? 'is-added' : ''}`} style={{ '--k': k, strokeDasharray: `${k < done + added ? len + (full ? 1 : 0) : 0} ${L}` } as CSSProperties} cx="100" cy="100" r={R} />
        </g>
      ))}
    </svg>
  );
}

function Finale({ story, emblem, language, title, onReplay, onPassport, t }: { story: Story; emblem: Emblem; language: Language; title: string; onReplay: () => void; onPassport: () => void; t: ReturnType<typeof makeT> }) {
  const [url, setUrl] = useState(''), [said, setSaid] = useState('');
  const blob = useRef<Blob | null>(null);
  useEffect(() => {
    let on = true, made = '';
    passportPng(passportOf(story), emblem, THEMES[0]!, language, 'front').then((b) => { if (!on || !b) return; blob.current = b; made = URL.createObjectURL(b); setUrl(made); }, () => on && setSaid(t('Карточка не нарисовалась. Открыть паспорт всё равно можно.', 'Карточка салынбады. Паспортты бәрібір ашуға болады.')));
    return () => { on = false; if (made) URL.revokeObjectURL(made); };
  }, [story, emblem, language]);
  return (
    <>
      <p className="fam-w__motto" lang="kk">{title}</p>
      <div className="fam-w__card">{url && <img src={url} alt={story.name} />}</div>
      <div className="fam-w__acts">
        <Button variant="lime" icon="download" disabled={!url} onClick={() => { if (blob.current) { saveBlob(blob.current, 'tumo-story.png'); setSaid(t('Картинка сохранена', 'Сурет сақталды')); } }}>{t('Скачать карточку', 'Карточканы жүктеу')}</Button>
        <Button icon="redo" onClick={onReplay}>{t('Посмотреть ещё раз', 'Қайта көру')}</Button>
        <Button variant="quiet" onClick={onPassport}>{t('Открыть паспорт', 'Паспортты ашу')}</Button>
        <p role="status" className="fam-stage__said">{said}</p>
      </div>
    </>
  );
}
