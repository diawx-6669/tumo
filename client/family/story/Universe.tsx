/* «Моя вселенная»: знак ученика в центре, направления — планеты, воркшопы — спутники, путь между ними — реальный порядок обучения */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import type { Language, Skill, SkillId } from '@shared/contracts';
import { fmtDate, fmtDay, makeT } from '../../i18n';
import { Button, Icon } from '../../ui';
import { cycleName } from '../text';
import { Canvas, Stage, useCalm, type Draw } from './engine';
import { alpha, drawEmblem, emblemOf, LOOKS, random } from './look';
import { readiness, type Story, type StoryWorkshop } from './model';
import { Planet } from './planets';

export type World = { skill: Skill; lit: boolean; workshops: StoryWorkshop[]; /** null: сводка не говорит, к какому направлению относится награда */ awards: string[] | null };
/** Планеты: направления ученика и те, где у него уже есть воркшоп или принятая работа */
export function worldsOf(s: Story): World[] {
  const names = new Map<SkillId, Skill>([...(s.onboarding?.allSkills ?? []), ...s.skills].map((k) => [k.id, k]));
  const own = s.onboarding ? s.onboarding.allSkills : s.skills;
  const ids = new Set<SkillId>(own.map((k) => k.id));
  for (const w of s.workshops) if (w.skill) ids.add(w.skill);
  return [...ids].map((id): World => {
    const workshops = s.workshops.filter((w) => w.skill === id), known = s.awards.some((a) => a.skill !== null) || s.awardsSince === null;
    const awards = known ? s.awards.filter((a) => a.skill === id).map((a) => a.title) : null;
    const en = LOOKS[id].en;
    return { skill: names.get(id) ?? { id, ru: en, kk: en, en }, workshops, awards, lit: s.onboarding ? s.onboarding.triedSkills.some((k) => k.id === id) : true };
  });
}

type View = { x: number; y: number; z: number };
const TAU = Math.PI * 2;
export default function Universe({ story, language, onClose }: { story: Story; language: Language; onClose: () => void }) {
  const t = makeT(language), calm = useCalm();
  const worlds = useMemo(() => worldsOf(story), [story]), emblem = useMemo(() => emblemOf(story), [story]);
  const planets = useMemo(() => worlds.map((w) => new Planet(w.skill.id, !w.lit)), [worlds]);
  const route = useMemo(() => story.workshops.filter((w) => w.skill !== null), [story]);
  const [open, setOpen] = useState<SkillId | null>(null);
  const cam = useRef<View>({ x: 0, y: 0, z: 0.35 }), goal = useRef<View>({ x: 0, y: 0, z: 1 }), clock = useRef(emblem.seed % 60);
  const spots = useRef<{ x: number; y: number; r: number; depth: number }[]>([]), size = useRef({ w: 1, h: 1 });
  const labels = useRef<(HTMLButtonElement | null)[]>([]), sparks = useRef<{ x: number; y: number; vx: number; vy: number; life: number; c: string }[]>([]), turn = useRef(0);
  const touches = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(false);
  const stars = useMemo(() => { const rnd = random(emblem.seed); return Array.from({ length: 330 }, () => ({ x: rnd(), y: rnd(), d: 0.12 + rnd() ** 2 * 0.9, p: rnd() * 6, c: rnd() > 0.88 ? '#B7FF96' : rnd() > 0.8 ? '#FFD9A8' : '#E6F1EE' })); }, [emblem.seed]);
  const world = worlds.find((w) => w.skill.id === open) ?? null;
  // планета исчезла из данных, пока её панель открыта
  useEffect(() => { if (open && !world) setOpen(null); }, [open, world]);

  const pick = (id: SkillId | null) => {
    setOpen(id);
    if (!id) { goal.current = { x: 0, y: 0, z: 1 }; return; }
    const i = worlds.findIndex((w) => w.skill.id === id), s = spots.current[i], got = (worlds[i]?.awards?.length ?? 0) + (worlds[i]?.workshops.filter((w) => w.state === 'complete').length ?? 0);
    if (!s || calm || !got) return;
    const rnd = random(performance.now());
    for (let k = 0; k < 26 + got * 8; k++) { const a = rnd() * TAU, v = 40 + rnd() * 150; sparks.current.push({ x: s.x, y: s.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.7 + rnd() * 0.8, c: k % 3 ? LOOKS[id].color : '#F7FAF5' }); }
  };
  const zoom = (k: number) => { goal.current = { ...goal.current, z: Math.min(4, Math.max(0.5, goal.current.z * k)) }; };

  const draw: Draw = (c, w, h, time, dt) => {
    size.current = { w, h };
    const focus = worlds.findIndex((x) => x.skill.id === open);
    clock.current += dt * (focus >= 0 ? 0.12 : 1);
    const n = worlds.length, tall = h > w * 1.1, unit = Math.min(w, h), long = tall ? h : w, few = n <= 6;
    const base = few ? unit * (tall ? 0.105 : 0.088) : unit * (tall ? 0.066 : 0.056);
    const spot = worlds.map((_, i) => {
      // чётные и нечётные планеты на разных орбитах, чтобы подписи не сходились
      const lane = few ? i / Math.max(1, n - 1) : (i % 2) * 0.62 + (i / n) * 0.38, k = 0.6 + lane * 0.4;
      const A = Math.min(long * (tall ? 0.33 : 0.36), unit * 0.86) * k, B = unit * (tall ? 0.35 : 0.33) * k, a = (i / n) * TAU + 0.5 + clock.current * 0.045 * (1.25 - lane * 0.35);
      const p = Math.cos(a) * A, q = Math.sin(a) * B, near = (Math.sin(a) + 1) / 2;
      return { x: tall ? q : p, y: tall ? p : q, A, B, r: base * (0.8 + near * 0.35) * (worlds[i]!.lit ? 1 : 0.8), depth: near };
    });
    const f = focus >= 0 ? spot[focus]! : null, wide = w > 860;
    if (f) { const z = Math.min(3.4, (unit * 0.19) / f.r); goal.current = { x: f.x + (wide ? (w * 0.17) / z : 0), y: f.y + (wide ? 0 : (h * 0.2) / z), z }; }
    const go = calm ? 1 : 1 - Math.exp(-dt * 3.4), v = cam.current, to = goal.current;
    v.x += (to.x - v.x) * go; v.y += (to.y - v.y) * go; v.z += (to.z - v.z) * go;
    const X = (x: number) => w / 2 + (x - v.x) * v.z, mid = tall ? h * 0.465 : h / 2, Y = (y: number) => mid + (y - v.y) * v.z;

    const bg = c.createRadialGradient(X(0), Y(0), 0, X(0), Y(0), Math.max(w, h) * 0.8);
    bg.addColorStop(0, '#12353B'); bg.addColorStop(0.42, '#081C21'); bg.addColorStop(1, '#030B0E'); c.fillStyle = bg; c.fillRect(0, 0, w, h);
    for (const s of stars) {
      const px = (((s.x * w - v.x * v.z * s.d * 0.35) % w) + w) % w, py = (((s.y * h - v.y * v.z * s.d * 0.35) % h) + h) % h, r = 0.5 + s.d * 1.5;
      c.globalAlpha = 0.25 + s.d * 0.6 * (0.7 + 0.3 * Math.sin(time * 1.3 + s.p)); c.fillStyle = s.c; c.fillRect(px, py, r, r);
    }
    c.globalAlpha = 1; c.lineWidth = 1;
    for (const s of spot) { c.strokeStyle = 'rgb(183 255 150 / .13)'; c.beginPath(); c.ellipse(X(0), Y(0), (tall ? s.B : s.A) * v.z, (tall ? s.A : s.B) * v.z, 0, 0, TAU); c.stroke(); }

    // путь: воркшопы в том порядке, в котором они идут. К будущему ведёт пунктир
    for (let k = 1; k < route.length; k++) {
      const a = spot[worlds.findIndex((x) => x.skill.id === route[k - 1]!.skill)], b = spot[worlds.findIndex((x) => x.skill.id === route[k]!.skill)];
      if (!a || !b || a === b) continue;
      const mx = X((a.x + b.x) / 2 + (a.y - b.y) * 0.24), my = Y((a.y + b.y) / 2 + (b.x - a.x) * 0.24), g = c.createLinearGradient(X(a.x), Y(a.y), X(b.x), Y(b.y));
      g.addColorStop(0, LOOKS[route[k - 1]!.skill!].color); g.addColorStop(1, LOOKS[route[k]!.skill!].color);
      c.strokeStyle = g; c.lineWidth = 2.4; c.globalAlpha = 0.85; c.setLineDash(route[k]!.state === 'next' ? [3, 11] : [22, 7]); c.lineCap = 'round'; c.lineDashOffset = -time * 16;
      c.beginPath(); c.moveTo(X(a.x), Y(a.y)); c.quadraticCurveTo(mx, my, X(b.x), Y(b.y)); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    }
    const core = unit * 0.155 * v.z, pulse = 1 + Math.sin(time * 1.1) * 0.04, cg = c.createRadialGradient(X(0), Y(0), 0, X(0), Y(0), core * 1.9 * pulse);
    cg.addColorStop(0, 'rgb(183 255 150 / .5)'); cg.addColorStop(0.35, 'rgb(183 255 150 / .16)'); cg.addColorStop(1, 'rgb(183 255 150 / 0)');
    const drawCore = () => { c.fillStyle = cg; c.fillRect(X(0) - core * 2, Y(0) - core * 2, core * 4, core * 4); drawEmblem(c, X(0), Y(0), core, emblem, { t: time * 1.6 }); c.fillStyle = '#F7FAF5'; c.textAlign = 'center'; c.font = `700 ${Math.max(14, 17 * Math.min(1.5, v.z))}px 'Geologica Variable', Arial, sans-serif`; c.fillText(story.firstName, X(0), Y(0) + core + 22); };

    // за кадр обновляем две планеты по очереди: на слабом телефоне вращение остаётся дешёвым
    turn.current = (turn.current + 2) % Math.max(1, n);
    let cored = false;
    [...spot.keys()].sort((a, b) => spot[a]!.depth - spot[b]!.depth).forEach((i) => {
      const s = spot[i]!, wd = worlds[i]!, id = wd.skill.id, r = s.r * v.z, x = X(s.x), y = Y(s.y), color = LOOKS[id].color;
      if (!cored && s.depth > 0.5) { drawCore(); cored = true; }
      spots.current[i] = { x, y, r, depth: s.depth };
      const label = labels.current[i];
      if (label) { const hit = Math.max(26, r + 6); label.style.width = label.style.height = `${hit * 2}px`; label.style.transform = `translate(${x - hit}px, ${y - hit}px)`; label.style.zIndex = String(Math.round(s.depth * 20)); label.style.opacity = focus >= 0 && focus !== i ? '.25' : '1'; const half = wd.skill[language].length * 4.6 + 12; label.style.setProperty('--dx', `${x > 0 && x < w ? Math.max(0, half - x) - Math.max(0, x + half - w) : 0}px`); }
      if (x < -r * 3 || x > w + r * 3 || y < -r * 3 || y > h + r * 3) return;
      const p = planets[i]!, big = i === focus && v.z > 1.5 ? 420 : 200;
      if (p.el.width !== big || i === focus || i === turn.current || i === (turn.current + 1) % n) p.render(big, clock.current * 0.02 * (i % 2 ? 1 : 1.3) + time * (i === focus ? 0.016 : 0) + i * 0.19);
      const active = wd.workshops.some((q) => q.state === 'current');
      if (wd.lit) { const g = c.createRadialGradient(x, y, r * 0.9, x, y, r * (active ? 1.95 : 1.55)); g.addColorStop(0, alpha(color, active ? 0.42 + Math.sin(time * 2) * 0.08 : 0.24)); g.addColorStop(1, alpha(color, 0)); c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 2, 0, TAU); c.fill(); }
      // кольцо из принятых работ: одна искра — одна работа
      const dots = wd.awards?.length ?? 0, ring = (front: boolean) => {
        for (let k = 0; k < dots; k++) { const a = (k / dots) * TAU + time * 0.18, sx = Math.cos(a) * r * 1.52, sy = Math.sin(a) * r * 0.42; if (sy > 0 !== front) continue; const px = x + sx * 0.93 + sy * 0.37, py = y - sx * 0.37 + sy * 0.93; c.fillStyle = '#F7FAF5'; c.beginPath(); c.arc(px, py, Math.max(1.3, r * 0.05), 0, TAU); c.fill(); }
        if (!front && dots) { c.save(); c.translate(x, y); c.rotate(-0.38); c.strokeStyle = alpha(color, 0.4); c.lineWidth = Math.max(1, r * 0.03); c.beginPath(); c.ellipse(0, 0, r * 1.52, r * 0.42, 0, 0, TAU); c.stroke(); c.restore(); }
      };
      ring(false);
      c.imageSmoothingQuality = 'high'; c.drawImage(p.el, x - r, y - r, r * 2, r * 2);
      if (dots) { c.save(); c.translate(x, y); c.rotate(-0.38); c.strokeStyle = alpha(color, 0.75); c.lineWidth = Math.max(1, r * 0.03); c.beginPath(); c.ellipse(0, 0, r * 1.52, r * 0.42, 0, 0, Math.PI); c.stroke(); c.restore(); }
      ring(true);
      wd.workshops.forEach((q, k) => {
        const a = time * 0.35 + (k / wd.workshops.length) * TAU + i, mx = x + Math.cos(a) * r * 1.9, my = y + Math.sin(a) * r * 1.25, m = Math.max(3.5, r * 0.15);
        c.beginPath(); c.arc(mx, my, m, 0, TAU);
        if (q.state === 'next') { c.strokeStyle = '#F7FAF5'; c.lineWidth = 1.6; c.setLineDash([3, 3]); c.stroke(); c.setLineDash([]); }
        else { c.fillStyle = q.state === 'complete' ? '#B7FF96' : '#FFFFFF'; c.fill(); if (q.state === 'current') { c.strokeStyle = 'rgb(255 255 255 / .6)'; c.lineWidth = 1.4; c.beginPath(); c.arc(mx, my, m * (1.5 + Math.sin(time * 3) * 0.25), 0, TAU); c.stroke(); } }
      });
    });
    if (!cored) drawCore();
    sparks.current = sparks.current.filter((s) => (s.life -= dt) > 0);
    for (const s of sparks.current) { s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.975; s.vy *= 0.975; c.globalAlpha = Math.min(1, s.life * 1.6); c.fillStyle = s.c; c.beginPath(); c.arc(s.x, s.y, 2.2, 0, TAU); c.fill(); }
    c.globalAlpha = 1;
  };

  const down = (e: PointerEvent) => { touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (touches.current.size === 1) moved.current = false; };
  const move = (e: PointerEvent) => {
    const old = touches.current.get(e.pointerId);
    if (!old) return;
    const now = { x: e.clientX, y: e.clientY }, dx = now.x - old.x, dy = now.y - old.y, g = goal.current;
    if (!moved.current && Math.hypot(dx, dy) < 6 && touches.current.size === 1) return;
    if (!moved.current) { moved.current = true; if (open) setOpen(null); }
    const other = [...touches.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) { const was = Math.hypot(old.x - other.x, old.y - other.y), is = Math.hypot(now.x - other.x, now.y - other.y); if (was > 10) zoom(is / was); }
    else { const lim = Math.max(size.current.w, size.current.h) * 0.5; goal.current = { ...g, x: Math.max(-lim, Math.min(lim, g.x - dx / g.z)), y: Math.max(-lim, Math.min(lim, g.y - dy / g.z)) }; cam.current.x = goal.current.x; cam.current.y = goal.current.y; }
    touches.current.set(e.pointerId, now);
  };
  const up = (e: PointerEvent) => { touches.current.delete(e.pointerId); };
  const wheel = (e: WheelEvent) => { if (open) setOpen(null); zoom(Math.exp(-e.deltaY * 0.0014)); };
  const key = (e: KeyboardEvent) => { if (e.key === '+' || e.key === '=') zoom(1.3); else if (e.key === '-') zoom(1 / 1.3); else if (e.key === '0') pick(null); };

  return (
    <Stage title={story.voice === 'me' ? t('Моя вселенная', 'Менің ғаламым') : t('Вселенная навыков', 'Дағдылар ғаламы')} onClose={onClose} className="fam-uni">
      <div className="fam-uni__sky" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} onWheel={wheel} onKeyDown={key}>
        <Canvas draw={draw} calm={calm} still={6} always className="fam-uni__canvas" />
        {worlds.map((w, i) => (
          <button type="button" key={w.skill.id} ref={(el) => { labels.current[i] = el; }} className="fam-uni__planet" aria-pressed={open === w.skill.id} onClick={() => { if (!moved.current) pick(open === w.skill.id ? null : w.skill.id); }}>
            <span className={w.lit ? '' : 'is-dim'}>{w.skill[language]}</span>
          </button>
        ))}
        {!world && <div className="fam-uni__zoom">
          <button type="button" onClick={() => zoom(1.35)}><Icon name="plus" /><span className="vh">{t('Приблизить', 'Жақындату')}</span></button>
          <button type="button" onClick={() => zoom(1 / 1.35)}><svg className="icon" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg><span className="vh">{t('Отдалить', 'Алыстату')}</span></button>
          <button type="button" onClick={() => pick(null)}><Icon name="redo" /><span className="vh">{t('Показать всё', 'Бәрін көрсету')}</span></button>
        </div>}
        {!world && <p className="fam-uni__hint">{worlds.length === 0 ? (story.onboarding ? t(`Идёт онбординг: ${story.onboarding.tried} из ${story.onboarding.total} направлений уже испытано. Планеты появятся, когда направления будут выбраны.`, `Онбординг жүріп жатыр: ${story.onboarding.total} бағыттың ${story.onboarding.tried}-і байқап көрілді. Бағыттар таңдалғанда ғаламшарлар пайда болады.`) : t('Направления ещё не выбраны. Первая планета впереди.', 'Бағыттар әлі таңдалмаған. Алғашқы ғаламшар алда.')) : story.onboarding ? t('Светлые планеты уже испытаны, остальные ждут', 'Жарық ғаламшарлар байқап көрілген, қалғандары күтіп тұр') : t('Планету можно открыть, карту двигать и приближать', 'Ғаламшарды ашуға, картаны жылжытуға және жақындатуға болады')}</p>}
        {world && <WorldPanel key={world.skill.id} world={world} language={language} onClose={() => pick(null)} />}
      </div>
    </Stage>
  );
}

export function WorldPanel({ world: w, language, onClose }: { world: World; language: Language; onClose: () => void }) {
  const t = makeT(language), complete = w.workshops.filter((x) => x.state === 'complete'), current = w.workshops.find((x) => x.state === 'current'), next = w.workshops.find((x) => x.state === 'next'), r = readiness(next);
  const nothing = !w.workshops.length && !w.awards?.length;
  return (
    <aside className="fam-uni__panel" onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()} style={{ borderColor: LOOKS[w.skill.id].color }}>
      <div className="row row--between"><h3><svg className="icon" viewBox="0 0 24 24" fill="none" stroke={LOOKS[w.skill.id].color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={LOOKS[w.skill.id].icon} /></svg>{w.skill[language]}</h3><button type="button" className="fam-uni__x" onClick={onClose}><Icon name="cross" /><span className="vh">{t('Вернуться к карте', 'Картаға оралу')}</span></button></div>
      <div className="fam-uni__facts">
        {nothing && <p>{w.lit ? t('По этому направлению воркшопов пока нет. Всё впереди.', 'Бұл бағыт бойынша әзірге воркшоп жоқ. Бәрі алда.') : t('Это направление ещё ждёт первой пробы.', 'Бұл бағыт алғашқы қадамды күтіп тұр.')}</p>}
        {complete.map((x) => <div key={x.title}><small>{t('Пройден', 'Аяқталды')}{x.cycle && `, ${cycleName(x.cycle, language).toLowerCase()}`}</small><b className="sign">{x.title}</b></div>)}
        {current && <div><small>{t('Сейчас', 'Қазір')}{current.endDate && t(`, до ${fmtDate(current.endDate, language)}`, `, ${fmtDate(current.endDate, language)} дейін`)}</small><b className="sign">{current.title}</b></div>}
        {next && <div><small>{t('Следующий', 'Келесі')}{next.firstSession && `, ${fmtDay(next.firstSession, language)}`}</small><b className="sign">{next.title}</b>
          {r && <><p>{t(`Обязательные задания: ${r.done} из ${r.total}`, `Міндетті тапсырмалар: ${r.done}/${r.total}`)}</p><ul>{next.requirements.map((q) => <li key={q.title} className={q.done ? 'is-done' : ''}><Icon name={q.done ? 'check' : 'circle'} />{q.title}<span className="vh">{q.done ? t(', сдано', ', тапсырылды') : t(', не сдано', ', тапсырылмаған')}</span></li>)}</ul></>}</div>}
        {w.awards && w.awards.length > 0 && <div><small>{t(`Принято заданий: ${w.awards.length}`, `Қабылданған тапсырмалар: ${w.awards.length}`)}</small><ul>{w.awards.map((a) => <li key={a} className="is-done"><Icon name="check" />{a}</li>)}</ul></div>}
      </div>
      <Button variant="lime" onClick={onClose}>{t('Вернуться к карте', 'Картаға оралу')}</Button>
    </aside>
  );
}
