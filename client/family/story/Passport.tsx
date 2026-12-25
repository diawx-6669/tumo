/* Голографический паспорт: карта в объёме, которая следит за курсором или пальцем */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Language } from '@shared/contracts';
import { fmtDate, makeT, plural } from '../../i18n';
import { Button } from '../../ui';
import { Canvas, ease, Stage, useCalm, useLoop, type Draw } from './engine';
import { drawEmblem, emblemOf } from './look';
import { passportOf, type Story } from './model';
import { CARD, drawBack, drawFoil, drawFront, highlightOf, loadFonts, passportPng, saveBlob, THEMES, type ThemeId } from './passport-art';

const themeName = (id: ThemeId, t: ReturnType<typeof makeT>) => ({ night: t('Ночь', 'Түн'), lime: t('Орхидея', 'Орхидея'), paper: t('Бумага', 'Қағаз') })[id];

export default function Passport({ story, language, onClose }: { story: Story; language: Language; onClose: () => void }) {
  const t = makeT(language), calm = useCalm();
  const p = useMemo(() => passportOf(story), [story]), e = useMemo(() => emblemOf(story), [story]);
  const [themeId, setTheme] = useState<ThemeId>('night');
  const theme = THEMES.find((x) => x.id === themeId)!;
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [fonts, setFonts] = useState(false);
  const [full, setFull] = useState(false);
  const [said, setSaid] = useState('');
  const [prints, setPrints] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null), card = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLCanvasElement>(null), back = useRef<HTMLCanvasElement>(null);
  const tilt = useRef({ x: 0, y: 0, tx: 0, ty: 0, held: false, idle: 0, turn: 0, reveal: 1, drag: null as null | { x: number; y: number; moved: boolean } });
  const [foil, setFoil] = useState<{ front: string; back: string } | null>(null);

  useEffect(() => { let on = true; void loadFonts().then(() => on && setFonts(true)); return () => { on = false; }; }, []);
  const surface = (el: HTMLCanvasElement | null) => { const c = el?.getContext('2d'); if (c) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, CARD.w, CARD.h); } return c; };
  useEffect(() => {
    const c = surface(front.current), b = surface(back.current);
    if (c) drawFront(c, p, e, theme, language, { emblem: false });
    if (b) drawBack(b, p, e, theme, language, tilt.current.reveal);
  }, [p, e, theme, language, fonts]);
  useEffect(() => {
    let on = true; const urls: string[] = [];
    const make = (isFront: boolean) => new Promise<string>((done) => {
      const el = document.createElement('canvas'); el.width = CARD.w / 2; el.height = CARD.h / 2;
      const c = el.getContext('2d')!; c.scale(0.5, 0.5); drawFoil(c, p, e, isFront, language);
      el.toBlob((b) => { const u = b ? URL.createObjectURL(b) : ''; urls.push(u); done(u); });
    });
    void Promise.all([make(true), make(false)]).then(([f, b]) => on && setFoil({ front: f!, back: b! }));
    return () => { on = false; urls.forEach((u) => u && URL.revokeObjectURL(u)); };
  }, [p, e, language]);

  useLoop((dt) => {
    const k = tilt.current, el = card.current;
    if (!el) return;
    if (!k.held && !calm) { k.idle += dt; k.tx = Math.sin(k.idle * 0.7) * 0.32; k.ty = Math.cos(k.idle * 0.52) * 0.24; }
    const soft = calm ? 1 : 1 - Math.exp(-dt * 9);
    k.x += (k.tx - k.x) * soft; k.y += (k.ty - k.y) * soft;
    const goal = side === 'back' ? 180 : 0;
    k.turn += (goal - k.turn) * (calm ? 1 : 1 - Math.exp(-dt * 6));
    el.style.setProperty('--rx', `${(-k.y * 13).toFixed(2)}deg`); el.style.setProperty('--ry', `${(k.x * 16 + k.turn).toFixed(2)}deg`);
    el.style.setProperty('--mx', `${(50 + k.x * 50).toFixed(1)}%`); el.style.setProperty('--my', `${(50 + k.y * 50).toFixed(1)}%`);
    if (k.reveal < 1 && k.turn > 80) { k.reveal = calm ? 1 : Math.min(1, k.reveal + dt / 1.4); const b = surface(back.current); if (b) drawBack(b, p, e, theme, language, ease(k.reveal)); }
  });
  const flip = () => { if (side === 'front') tilt.current.reveal = 0; setSide(side === 'front' ? 'back' : 'front'); };
  const point = (ev: PointerEvent) => {
    const r = ev.currentTarget.getBoundingClientRect(), k = tilt.current;
    k.held = true; k.tx = Math.max(-1, Math.min(1, ((ev.clientX - r.left) / r.width) * 2 - 1)); k.ty = Math.max(-1, Math.min(1, ((ev.clientY - r.top) / r.height) * 2 - 1));
    if (k.drag && Math.hypot(ev.clientX - k.drag.x, ev.clientY - k.drag.y) > 10) k.drag.moved = true;
  };
  const release = () => { tilt.current.held = false; tilt.current.idle = 0; };

  const file = `tumo-passport-${side === 'front' ? '1' : '2'}.png`;
  const png = async () => { const b = await passportPng(p, e, theme, language, side).catch(() => null); if (!b) setSaid(t('Браузер не смог нарисовать картинку. Паспорт можно распечатать.', 'Браузер суретті сала алмады. Паспортты басып шығаруға болады.')); return b; };
  const save = async () => { const b = await png(); if (b) { saveBlob(b, file); setSaid(t('Картинка сохранена', 'Сурет сақталды')); } };
  const canShare = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], file, { type: 'image/png' })] });
  const share = async () => { const b = await png(); if (!b) return; try { await navigator.share({ files: [new File([b], file, { type: 'image/png' })], title: 'TUMO Qadam' }); } catch (x) { if ((x as Error).name !== 'AbortError') setSaid(t('Поделиться не получилось. Картинку можно скачать.', 'Бөлісу мүмкін болмады. Суретті жүктеуге болады.')); } };

  // печатаются обе стороны в выбранном оформлении
  useEffect(() => {
    if (!prints.length) return;
    const root = document.documentElement, done = () => { root.classList.remove('fam-print-card'); setPrints((old) => { old.forEach((u) => URL.revokeObjectURL(u)); return []; }); };
    root.classList.add('fam-print-card');
    window.addEventListener('afterprint', done, { once: true });
    const wait = window.setTimeout(() => window.print(), 350);
    return () => { window.clearTimeout(wait); window.removeEventListener('afterprint', done); root.classList.remove('fam-print-card'); };
  }, [prints]);
  const print = async () => { const both = await Promise.all((['front', 'back'] as const).map((s) => passportPng(p, e, theme, language, s).catch(() => null))); if (both.every(Boolean)) setPrints(both.map((b) => URL.createObjectURL(b!))); else setSaid(t('Не получилось подготовить печать.', 'Басып шығаруға дайындау мүмкін болмады.')); };

  const fullscreen = async (on: boolean) => {
    setFull(on);
    try { if (on) await dialog.current?.requestFullscreen?.(); else if (document.fullscreenElement) await document.exitFullscreen(); } catch { /* на iPhone хватает режима без кнопок */ }
  };
  useEffect(() => { const on = () => { if (!document.fullscreenElement) setFull(false); }; document.addEventListener('fullscreenchange', on); return () => document.removeEventListener('fullscreenchange', on); }, []);

  const draw: Draw = (c, w, h, time) => drawEmblem(c, w / 2, h / 2, w * 0.485, e, { t: time, tone: theme.tone, base: theme.accent });
  const big = highlightOf(p, language);
  const legend = [
    e.rays.length ? t(`${e.rays.length} ${plural(e.rays.length, 'цвет', 'цвета', 'цветов')} лучей: направления`, `${e.rays.length} сәуле түсі: бағыттар`) : '',
    e.dots.length ? t(`${e.dots.length} ${plural(e.dots.length, 'точка', 'точки', 'точек')}: принятые задания`, `${e.dots.length} нүкте: қабылданған тапсырмалар`) : '',
    e.rings ? t(`${e.rings} ${plural(e.rings, 'кольцо', 'кольца', 'колец')}: пройденные воркшопы`, `${e.rings} сақина: аяқталған воркшоптар`) : '',
  ].filter(Boolean);
  return (
    <Stage title={t('Паспорт достижений', 'Жетістіктер паспорты')} onClose={() => (full ? void fullscreen(false) : onClose())} className={`fam-pass ${full ? 'is-full' : ''}`} innerRef={dialog}>
      <div className="fam-pass__room">
        <div className="fam-pass__scene" onPointerMove={point} onPointerLeave={release} onPointerCancel={release}
          onPointerDown={(ev) => { tilt.current.drag = { x: ev.clientX, y: ev.clientY, moved: false }; point(ev); }}
          onPointerUp={(ev) => { const d = tilt.current.drag; tilt.current.drag = null; if (ev.pointerType !== 'mouse') release(); if (d && !d.moved) flip(); }}>
          <div ref={card} className={`fam-pass__card is-${themeId}`} style={{ '--foil-front': foil ? `url(${foil.front})` : 'none', '--foil-back': foil ? `url(${foil.back})` : 'none' } as CSSProperties} aria-hidden="true">
            <div className="fam-pass__side is-front">
              <canvas ref={front} width={CARD.w} height={CARD.h} />
              <i className="fam-pass__foil" /><Canvas draw={draw} calm={calm} still={0} className="fam-pass__emblem" /><i className="fam-pass__glare" />
            </div>
            <div className="fam-pass__side is-back"><canvas ref={back} width={CARD.w} height={CARD.h} /><i className="fam-pass__foil" /><i className="fam-pass__glare" /></div>
          </div>
        </div>
        <div className="vh" aria-live="polite">
          {side === 'front' ? `${p.name}. ${p.skills.map((s) => s[language]).join(', ')}. ${big ? `${big.value}, ${big.label}` : ''}` : [...p.completed.map((w) => w.title), ...p.accepted].join(', ')}
        </div>
        <div className="fam-pass__side-panel stack">
          <div className="stack stack--s">
            <p className="fam-stage__lead">{story.voice === 'me' ? t('Знак собран из твоих данных', 'Таңба сенің деректеріңнен құралған') : t('Знак собран из данных ребёнка', 'Таңба баланың деректерінен құралған')}</p>
            {legend.length > 0 && <ul className="fam-pass__legend">{legend.map((l) => <li key={l}>{l}</li>)}</ul>}
          </div>
          <div className="fam-dark-tabs" role="group" aria-label={t('Оформление', 'Безендіру')}>{THEMES.map((x) => <button type="button" key={x.id} aria-pressed={x.id === themeId} onClick={() => setTheme(x.id)}><i style={{ background: x.bg }} />{themeName(x.id, t)}</button>)}</div>
          <div className="row">
            <Button variant="lime" icon="redo" onClick={flip}>{side === 'front' ? t('Перевернуть', 'Аудару') : t('Показать лицо', 'Бетін көрсету')}</Button>
            <Button icon="download" onClick={save}>{t('Скачать PNG', 'PNG жүктеу')}</Button>
            {canShare && <Button icon="send" onClick={share}>{t('Поделиться', 'Бөлісу')}</Button>}
            <Button icon="print" onClick={print}>{t('Распечатать', 'Басып шығару')}</Button>
            <Button icon="eye" onClick={() => fullscreen(true)}>{t('На весь экран', 'Толық экран')}</Button>
          </div>
          <p role="status" className="fam-stage__said">{said}</p>
          <p className="fam-stage__soft">{t(`Данные на ${fmtDate(p.asOf, language)}. Посещаемости, замечаний и друзей на карте нет.`, `${fmtDate(p.asOf, language)} күнгі деректер. Картада қатысу, ескертулер мен достар жоқ.`)}</p>
        </div>
        {full && <div className="fam-pass__exit"><Button icon="cross" onClick={() => fullscreen(false)}>{t('Вернуть кнопки', 'Батырмаларды қайтару')}</Button></div>}
      </div>
      {prints.length > 0 && createPortal(<div className="fam-print fam-print--pass">{prints.map((u, i) => <img key={u} src={u} alt={i ? t('Оборот паспорта', 'Паспорттың артқы жағы') : p.name} />)}</div>, document.body)}
    </Stage>
  );
}
