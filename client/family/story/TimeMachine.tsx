/* Машина времени: лента событий едет под неподвижной стрелкой */
import { memo, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { IsoDate, Language } from '@shared/contracts';
import { fmtDate, fmtDay, fmtMonth, makeT, type T } from '../../i18n';
import { Button, Icon } from '../../ui';
import { Count, Stage, useCalm, useLoop } from './engine';
import { colorOf } from './look';
import { addDays, daysBetween, snapshotAt, type Moment, type Timeline } from './model';

/** Месяцы с журналом подробные, более ранние сжаты: там известны только даты принятых работ */
export function scaleOf(tl: Timeline) {
  const total = daysBetween(tl.from, tl.to), split = tl.journalFrom && tl.voice === 'me' ? Math.max(0, daysBetween(tl.from, `${tl.journalFrom.slice(0, 7)}-01`)) : 0, slow = 2.6, fast = 15;
  return { total, width: split * slow + (total - split) * fast, x: (day: number) => Math.min(day, split) * slow + Math.max(0, day - split) * fast, day: (x: number) => Math.min(total, Math.max(0, x <= split * slow ? x / slow : split + (x - split * slow) / fast)) };
}
export function momentText(m: Moment, lang: Language, asOf: IsoDate): string {
  const t = makeT(lang);
  switch (m.kind) {
    case 'joined': return t('Начало в TUMO', 'TUMO-дағы бастау');
    case 'award': return t(`Принято: ${m.title}`, `Қабылданды: ${m.title}`);
    case 'start': return m.planned ? t(`По плану начинается ${m.title}`, `Жоспар бойынша ${m.title} басталады`) : t(`Начался ${m.title}`, `${m.title} басталды`);
    case 'complete': return t(`Пройден ${m.title}`, `${m.title} аяқталды`);
    case 'participated': return t(`${m.title}: участие`, `${m.title}: қатысу`);
    case 'end': return m.planned ? t(`По плану заканчивается ${m.title}`, `Жоспар бойынша ${m.title} аяқталады`) : t(`Закончился ${m.title}`, `${m.title} бітті`);
    case 'lesson': return `${m.title || t('Занятие', 'Сабақ')}, ${m.time}${m.confirmed ? '' : t(', время не подтверждено', ', уақыты расталмаған')}`;
    default: return fmtDate(asOf, lang);
  }
}
const when = (m: Moment, t: T, lang: Language) => (m.precision === 'week' ? t(`неделя до ${fmtDate(m.date, lang)}`, `${fmtDate(m.date, lang)} дейінгі апта`) : m.precision === 'month' ? fmtMonth(m.date.slice(0, 7), lang) : `${fmtDate(m.date, lang)} ${m.date.slice(0, 4)}`);

export default function TimeMachine({ timeline: tl, language, onClose }: { timeline: Timeline; language: Language; onClose: () => void }) {
  const t = makeT(language), calm = useCalm();
  const sc = useMemo(() => scaleOf(tl), [tl]), today = daysBetween(tl.from, tl.asOf);
  const [day, setDay] = useState(today), [play, setPlay] = useState(false), [frame, setFrame] = useState(0);
  const pos = useRef(sc.x(today)), goal = useRef<number | null>(null), strip = useRef<HTMLDivElement>(null), drag = useRef<{ x: number; at: number } | null>(null);
  const shown = Math.min(day, sc.total), date = addDays(tl.from, shown), snap = useMemo(() => snapshotAt(tl, date), [tl, date]);
  const put = () => { if (strip.current) strip.current.style.transform = `translate3d(${-pos.current}px, 0, 0)`; };
  useEffect(() => { pos.current = Math.min(pos.current, sc.width); put(); }, [sc]);
  const jump = (d: number, soft = true) => { setPlay(false); setDay(d); if (soft && !calm) goal.current = sc.x(d); else { goal.current = null; pos.current = sc.x(d); put(); } };
  const start = () => { if (play) { setPlay(false); return; } goal.current = null; if (shown >= sc.total) { pos.current = 0; setDay(0); } setPlay(true); };
  // весь путь укладывается примерно в 14 секунд; при спокойном режиме история идёт шагами по событиям
  const steps = useMemo(() => [...new Set(tl.moments.filter((m) => m.kind !== 'visit').map((m) => daysBetween(tl.from, m.date)))], [tl]);
  useEffect(() => { if (!play || !calm) return; const id = window.setTimeout(() => { const n = steps.find((x) => x > shown); if (n === undefined) setPlay(false); else { pos.current = sc.x(n); put(); setDay(n); setFrame(frame + 1); } }, 1200); return () => window.clearTimeout(id); }, [play, calm, frame, shown]);
  useLoop((dt) => {
    if (play && !calm) {
      pos.current = Math.min(sc.width, pos.current + (sc.width / 14) * dt); put();
      const d = Math.round(sc.day(pos.current)); if (d !== day) setDay(d);
      if (pos.current >= sc.width) setPlay(false);
    } else if (goal.current !== null) { const k = goal.current - pos.current; pos.current += k * (1 - Math.exp(-dt * 7)); if (Math.abs(k) < 0.5) { pos.current = goal.current; goal.current = null; } put(); }
  });
  const down = (e: PointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture(e.pointerId); setPlay(false); goal.current = null; drag.current = { x: e.clientX, at: pos.current }; };
  const move = (e: PointerEvent) => { const d = drag.current; if (!d) return; pos.current = Math.min(sc.width, Math.max(0, d.at - (e.clientX - d.x))); put(); setDay(Math.round(sc.day(pos.current))); };
  const early = tl.has.attendance && tl.journalFrom && date < tl.journalFrom;

  return (
    <Stage title={t('Машина времени', 'Уақыт машинасы')} onClose={onClose} className={`fam-time ${snap.planned ? 'is-planned' : ''}`}>
      <div className="fam-time__room">
        <div className="fam-time__top">
          <div className="fam-time__date"><p>{snap.planned ? t('Запланировано', 'Жоспарланған') : shown === today ? t('Настоящее', 'Қазіргі сәт') : t('Как это было', 'Қалай болды')}</p><h3 className="fam-time__day">{fmtDate(date, language)}</h3><p className="sign">{date.slice(0, 4)}</p></div>
          <dl className="fam-time__counts">
            {snap.accepted !== null && <div><dt>{tl.awardsSince ? t(`Принято заданий с ${fmtDate(tl.awardsSince, language)}`, `${fmtDate(tl.awardsSince, language)} бері қабылданған`) : t('Принято заданий', 'Қабылданған тапсырма')}</dt><dd className="sign"><Count value={snap.accepted} ms={300} /></dd></div>}
            {snap.completed !== null && snap.completed > 0 && <div><dt>{t('Пройдено воркшопов', 'Аяқталған воркшоп')}</dt><dd className="sign"><Count value={snap.completed} ms={300} /></dd></div>}
            {tl.has.attendance && <div><dt>{t('Посещаемость', 'Қатысу')}</dt>{snap.attendance?.percent != null ? <dd className="sign"><Count value={snap.attendance.percent} suffix="%" ms={300} /><small>{t(`${snap.attendance.attended} из ${snap.attendance.counted}`, `${snap.attendance.attended} / ${snap.attendance.counted}`)}</small></dd> : <dd className="fam-time__none">{early ? t(`журнал начинается ${fmtDate(tl.journalFrom!, language)}`, `журнал ${fmtDate(tl.journalFrom!, language)} басталады`) : t('отметок ещё нет', 'белгі әлі жоқ')}</dd>}</div>}
          </dl>
        </div>
        {snap.planned && <p className="fam-time__plan"><Icon name="clock" />{t(`Счётчики остановлены на ${fmtDate(tl.asOf, language)}. Дальше только планы, а не результаты.`, `Есептегіштер ${fmtDate(tl.asOf, language)} күнінде тоқтады. Әрі қарай нәтиже емес, жоспар ғана.`)}</p>}

        <div className="fam-time__window" onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
          <div className="fam-time__strip" ref={strip}><Ribbon tl={tl} language={language} /></div>
          <i className="fam-time__needle" aria-hidden="true" />
        </div>
        <div className="fam-time__bar">
          <Button variant="lime" onClick={start}><svg className="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={play ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M7 4l13 8-13 8z'} /></svg>{play ? t('Остановить', 'Тоқтату') : t('Запустить', 'Ойнату')}</Button>
          <input type="range" className="fam-time__range" min={0} max={sc.total} value={shown} aria-label={t('Дата', 'Күн')} aria-valuetext={`${fmtDate(date, language)} ${date.slice(0, 4)}${snap.planned ? t(', запланировано', ', жоспарланған') : ''}`} onChange={(e) => jump(Number(e.target.value), false)} />
          <Button icon="today" disabled={shown === today} onClick={() => jump(today)}>{t('Вернуться в настоящее', 'Қазіргі сәтке оралу')}</Button>
        </div>
        <div className="fam-time__lists">
          {snap.running.length > 0 && !(snap.planned && snap.running.every((r) => r.planned)) && <section><h4>{t('Идёт в этот день', 'Осы күні жүріп жатыр')}</h4><ul>{snap.running.filter((r) => !r.planned).map((r) => <li key={r.title}><i style={{ background: colorOf(r.skill) }} /><b className="sign">{r.title}</b></li>)}</ul></section>}
          {!snap.planned && snap.recent.length > 0 && <section><h4>{t('Последние события', 'Соңғы оқиғалар')}</h4><ul>{snap.recent.map((m, i) => <li key={`${m.date}${m.title}${i}`} className="is-new"><i style={{ background: colorOf(m.skill) }} /><span>{momentText(m, language, tl.asOf)}</span><small>{when(m, t, language)}</small></li>)}</ul></section>}
          {(snap.planned || shown === today) && <section><h4>{t('Впереди по плану', 'Жоспар бойынша алда')}</h4>{snap.ahead.length ? <ul>{snap.ahead.map((m, i) => <li key={`${m.date}${m.title}${i}`} className="is-ahead"><i /><span>{momentText(m, language, tl.asOf)}</span><small>{fmtDay(m.date, language)}</small></li>)}</ul> : <p>{t('Дальше в данных ничего не запланировано.', 'Деректерде әрі қарай жоспар жоқ.')}</p>}</section>}
        </div>
      </div>
    </Stage>
  );
}

/** Лента рисуется один раз. Дорожки сверху вниз: принятые работы, воркшопы, занятия */
const Ribbon = memo(function Ribbon({ tl, language }: { tl: Timeline; language: Language }) {
  const sc = scaleOf(tl), at = (d: IsoDate) => sc.x(daysBetween(tl.from, d)), H = 190, months: IsoDate[] = [];
  for (let d = `${tl.from.slice(0, 7)}-01`; d <= tl.to; d = `${addDays(d, 32).slice(0, 7)}-01`) months.push(d);
  const now = at(tl.asOf), stack = new Map<string, number>();
  return (
    <svg width={sc.width + 2} height={H} viewBox={`-1 0 ${sc.width + 2} ${H}`} aria-hidden="true">
      <rect x={now} y="0" width={Math.max(0, sc.width - now)} height={H} className="is-future" />
      {months.map((m) => { const x = Math.max(0, at(m < tl.from ? tl.from : m)), room = at(addDays(m, 27)) - x; return <g key={m}><path className="is-month" d={`M${x} 0V${H}`} />{room > 40 && <text x={x + 7} y={H - 8}>{fmtMonth(m.slice(0, 7), language).slice(0, room > 100 ? 12 : 3)}{m.endsWith('-01-01') || m.slice(0, 7) === tl.from.slice(0, 7) ? ` ${m.slice(0, 4)}` : ''}</text>}</g>; })}
      {tl.spans.map((s) => <g key={s.title + s.from}><rect x={at(s.from)} y="74" width={Math.max(8, at(s.to) - at(s.from))} height="26" rx="8" fill={s.planned ? 'none' : colorOf(s.skill)} stroke={colorOf(s.skill)} strokeWidth="2" strokeDasharray={s.planned ? '5 5' : undefined} /><text x={at(s.from) + 10} y="92" className={s.planned ? 'is-light' : 'is-dark'}>{s.title}</text></g>)}
      {tl.moments.map((m, i) => {
        const x = at(m.date);
        if (m.kind === 'award' || m.kind === 'complete') { const k = stack.get(m.date) ?? 0; stack.set(m.date, k + 1); const y = 54 - k * 15, c = colorOf(m.skill); return m.kind === 'award' ? <path key={i} fill={c} d={star(x, y, 7)} /> : <g key={i}><circle cx={x} cy={y} r="11" fill="none" stroke="#CA7ED4" strokeWidth="2" /><path d={star(x, y, 7)} fill="#CA7ED4" /></g>; }
        if (m.kind === 'visit') return <rect key={i} x={x - 3} y={m.status === 'absent' ? 142 : 120} width="6" height={m.status === 'absent' ? 6 : 28} rx="3" className={`is-${m.status}`} />;
        if (m.kind === 'visits') return <g key={i}>{Array.from({ length: m.counted }, (_, k) => <rect key={k} x={x - 40 + k * 14} y={k < m.attended ? 120 : 142} width="8" height={k < m.attended ? 28 : 6} rx="3" className={k < m.attended ? 'is-present' : 'is-absent'} />)}</g>;
        if (m.kind === 'lesson') return <rect key={i} x={x - 3} y="120" width="6" height="28" rx="3" className="is-lesson" />;
        if (!tl.spans.length && (m.kind === 'start' || m.kind === 'end')) return <g key={i}><circle cx={x} cy="87" r="8" className="is-lesson" /><text x={x + 14} y="92" className="is-light">{m.title}</text></g>;
        return null;
      })}
      <path className="is-now" d={`M${now} 0V${H}`} />
    </svg>
  );
});
const star = (x: number, y: number, r: number) => `${Array.from({ length: 8 }, (_, q) => { const a = (q / 8) * Math.PI * 2, k = q % 2 ? r * 0.42 : r; return `${q ? 'L' : 'M'}${(x + Math.cos(a) * k).toFixed(1)} ${(y + Math.sin(a) * k).toFixed(1)}`; }).join('')}z`;
