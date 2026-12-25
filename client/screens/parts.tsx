import { useId, useState, type ReactNode } from 'react';
import type { Activity, Attendance, FreezeReport, IsoDate, SessionItem, Skill, SkillId, Workshop, WorkshopInfo } from '@shared/contracts';
import { useApp } from '../context';
import { attendanceLabel, dayShort, floorLabel, fmtDate, fmtDay, fmtMonth, fmtPair, fmtRange, keep, plural, roomLabel, sessionTitle } from '../i18n';
import { LOOKS } from '../family/story/look';
import { ActivityChip, AttendanceChip, Button, Chip, Icon } from '../ui';

const DAY_MS = 86_400_000;
export const daysBetween = (a: IsoDate, b: IsoDate) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);

/** Табличка кабинета: та же форма и тот же угол, что на схеме этажа */
export function RoomPlate({ room, size = 92 }: { room: string | null; size?: number }) {
  const { center } = useApp();
  const r = center?.rooms.find((x) => x.id === room);
  const w = r?.w ?? 112, h = r?.h ?? 60, angle = r?.angle ?? 0, zone = room === 'SL' || room === 'SL2';
  const text = !room ? '?' : zone ? 'SL' : room;
  const box = Math.max(w, h) * 1.22;
  return (
    <svg className="plate" width={size} height={size} viewBox={`${-box / 2} ${-box / 2} ${box} ${box}`} aria-hidden="true">
      <g transform={`rotate(${angle})`}><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={zone ? 22 : 12} className={!room ? 'plate__none' : zone ? 'plate__sl' : 'plate__room'} /></g>
      <text className="sign" textAnchor="middle" dominantBaseline="central" fontSize={text.length > 2 ? 26 : 34}>{text}</text>
    </svg>
  );
}

export const SkillIcon = ({ id }: { id: SkillId }) => <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={LOOKS[id].icon} /></svg>;
/** Направление всегда одинаково: свой цвет, своя иконка и название */
export const SkillTag = ({ s }: { s: Skill }) => { const { lang } = useApp(); return <span className="skill" style={{ background: LOOKS[s.id].color }}><SkillIcon id={s.id} />{s[lang]}</span>; };

/** look: now — цветной блок на «Сегодня», next — чёрный блок в расписании, quiet — остальные занятия */
export function SessionCard({ s, heading, compact, look = 'quiet' }: { s: SessionItem; heading?: ReactNode; compact?: boolean; look?: 'now' | 'next' | 'quiet' }) {
  const { lang, t, go } = useApp();
  const shape = look === 'now' ? 'flood' : look === 'next' ? 'card--core on-ink' : s.kind === 'workshop' ? 'card--room' : s.kind === 'regular' ? '' : 'card--sl';
  return (
    <article className={`card session session--${look} ${shape}`}>
      <div className="session__main">
        {heading && <h2 className="session__heading">{heading}</h2>}
        <p className="session__time sign num">{s.start}<span>–{s.end}</span></p>
        <p className={s.title ? 'session__title sign' : 'session__title'}>{sessionTitle(s, lang)}</p>
        {s.leader && !compact && <p className="muted small">Workshop leader: {s.leader}</p>}
        {!s.confirmed && <p className="small session__doubt"><Icon name="info" />{s.room ? t('Аккаунт в Freeze: уточни занятие у коуча', 'Аккаунт Freeze күйінде: сабақты коучтан нақтыла') : t('Перерыв между циклами. Формат уточни у коуча', 'Циклдер арасындағы үзіліс. Форматын коучтан нақтыла')}</p>}
        {s.mark && <AttendanceChip status={s.mark} />}
      </div>
      {s.room && s.floor && (
        <button type="button" className="session__place" onClick={() => go({ screen: 'map', roomId: s.room! })}>
          <RoomPlate room={s.room} size={76} />
          <span><b>{roomLabel(s.room, lang)}</b><span className="muted small">{keep(floorLabel(s.floor, lang))}</span></span>
          <span className="session__go"><Icon name="map" />{t('Как пройти', 'Қалай бару')}</span>
        </button>
      )}
    </article>
  );
}

/** Готовность к воркшопу: по одной плитке на обязательную активность */
export const Readiness = ({ w }: { w: Workshop }) => {
  const { t } = useApp();
  return (
    <div className="ready" role="img" aria-label={t(`Принято ${w.doneCount} из ${w.totalCount}`, `Қабылданғаны: ${w.doneCount}/${w.totalCount}`)}>
      {w.requirements.map((r) => <span key={r.id} className={`ready__cell ready__cell--${r.state}`} />)}
      <b className="sign num">{w.doneCount}/{w.totalCount}</b>
    </div>
  );
};

export const ActivityRow = ({ a, onOpen }: { a: Activity; onOpen: (id: string) => void }) => (
  <li><button type="button" className="arow" onClick={() => onOpen(a.id)}><span className="arow__title">{a.title}</span><ActivityChip state={a.state} /><Icon name="right" /></button></li>
);

export const WorkshopFacts = ({ w }: { w: WorkshopInfo }) => {
  const { lang, t } = useApp();
  return (
    <dl className="facts">
      <div><dt>{t('Первый урок', 'Алғашқы сабақ')}</dt><dd>{fmtDate(w.firstSession, lang)}</dd></div>
      <div><dt>{t('Дни и время', 'Күні мен уақыты')}</dt><dd className="num">{fmtPair(w, lang)}</dd></div>
      <div><dt>{t('Место', 'Орны')}</dt><dd>{roomLabel(w.room, lang)}, {keep(floorLabel(w.floor, lang))}</dd></div>
      <div><dt>Workshop leader</dt><dd>{w.leader}</dd></div>
    </dl>
  );
};

const GLYPH = { present: 'check', late: 'clock', absent: 'cross', excused: 'info' } as const;
/** Все отметки по порядку. Статус читается по иконке и форме, не только по цвету; контрольное окно подчёркнуто */
export function MarkStrip({ records, window: win }: { records: Attendance[]; window?: FreezeReport['window'] }) {
  const { lang, t } = useApp();
  const months = [...new Set(records.map((r) => r.date.slice(0, 7)))];
  return (
    <div className="marks">
      {months.map((m) => (
        <div key={m} className="marks__month"><h3>{fmtMonth(m, lang)}</h3><ol className="marks__row">
          {records.filter((r) => r.date.startsWith(m)).map((r) => {
            const inside = win && r.date >= win.from && r.date <= win.to;
            const label = `${fmtDay(r.date, lang)}: ${attendanceLabel(r.status, lang)}`;
            return (
              <li key={r.date} className={`mark mark--${r.status} ${inside ? 'mark--window' : ''}`} title={label}>
                <span className="vh">{label}</span><Icon name={GLYPH[r.status]} /><span className="num" aria-hidden="true">{Number(r.date.slice(8))}</span>
              </li>
            );
          })}
        </ol></div>
      ))}
      {win && <p className="small muted marks__note"><span className="marks__bar" />{keep(t(`Контрольное окно Freeze: ${fmtRange(win.from, win.to, lang)}`, `Freeze бақылау аралығы: ${fmtRange(win.from, win.to, lang)}`))}</p>}
    </div>
  );
}
export const MarkLegend = () => {
  const { lang } = useApp();
  return <ul className="legend small">{(['present', 'late', 'absent', 'excused'] as const).map((s) => <li key={s}><span className={`mark mark--${s} mark--mini`}><Icon name={GLYPH[s]} /></span>{attendanceLabel(s, lang)}</li>)}</ul>;
};

/** Freeze Guard: сколько дней в запасе по правилу 14 дней */
export function FreezeGuard({ f, asOf, brief }: { f: FreezeReport; asOf: IsoDate; brief?: boolean }) {
  const { lang, t, go, me } = useApp();
  const left = f.safeUntil ? Math.max(0, daysBetween(asOf, f.safeUntil)) : 0;
  const chip = f.status === 'Freeze' ? <Chip tone="bad" icon="lock">Freeze</Chip> : f.atRisk ? <Chip tone="bad" icon="alert">{t('Риск Freeze', 'Freeze қаупі')}</Chip> : <Chip tone="ok" icon="check">{t('Риска Freeze нет', 'Freeze қаупі жоқ')}</Chip>;
  if (brief) return chip;
  const missed = f.windowRecords.filter((r) => r.status === 'absent');
  const next = me.dashboard.nextSession;
  return (
    <section className={`card guard ${f.atRisk ? 'guard--bad' : ''}`} id="risk">
      <div className="row row--between"><h2>{t('Freeze: где ты сейчас', 'Freeze: қазір қай жердесің')}</h2>{chip}</div>
      {!f.atRisk && f.safeUntil && f.lastVisit && (
        <>
          <div className="fuel" role="img" aria-label={t(`Запас ${left} из 14 дней`, `Қор: ${left}/14 күн`)}>{Array.from({ length: 14 }, (_, i) => <span key={i} className={i < left ? 'on' : ''} />)}</div>
          <p><b>{t(`Запас: ${left} ${plural(left, 'день', 'дня', 'дней')}.`, `Қор: ${left} күн.`)}</b> {t(`Последнее посещение ${fmtDate(f.lastVisit, lang)}. Если больше не приходить, риск появится после ${fmtDate(f.safeUntil, lang)}.`, `Соңғы қатысу: ${fmtDate(f.lastVisit, lang)}. Бұдан әрі келмесең, қауіп ${fmtDate(f.safeUntil, lang)} күнінен кейін пайда болады.`)}</p>
          <p className="small muted">{t('Это сценарий по правилу «14 дней без посещений». Каникулы в данных не указаны.', 'Бұл «14 күн келмеу» ережесі бойынша болжам. Каникул күндері деректерде жоқ.')}</p>
        </>
      )}
      {f.status === 'Freeze' && <p>{t(`Аккаунт уже заморожен. Официальную причину и дату разморозки в данных не указывают. Их знает коуч ${me.dashboard.learner.coach}.`, `Аккаунт қазірдің өзінде Freeze күйінде. Ресми себебі мен ашылу күні деректерде жоқ. Оны коуч ${me.dashboard.learner.coach} біледі.`)}</p>}
      {f.atRisk && (
        <>
          <p>{keep(t(`За ${fmtRange(f.window.from, f.window.to, lang)} посещений: ${f.visitsInWindow}.`, `${fmtRange(f.window.from, f.window.to, lang)} аралығындағы қатысу саны: ${f.visitsInWindow}.`))} {missed.length > 0 && <>{t('Пропуски', 'Келмеген күндер')}: {missed.map((r) => `${dayShort(((new Date(`${r.date}T00:00Z`).getUTCDay() + 6) % 7 + 1) as 1, lang)} ${fmtDate(r.date, lang)}`).join(', ')}.</>}</p>
          {f.status === 'Active' && next && (
            <div className="note note--ok"><Icon name="calendar" /><div><b>{t('Что снимет риск', 'Қауіпті не жояды')}</b><p>{t(`По правилу 14 дней хватит одного посещения, даже с опозданием. Ближайшее занятие: ${fmtDay(next.date, lang)}, ${next.start}.`, `14 күн ережесі бойынша бір рет келу жеткілікті, тіпті кешіксең де. Жақын сабақ: ${fmtDay(next.date, lang)}, ${next.start}.`)}</p><Button variant="quiet" icon="calendar" onClick={() => go({ screen: 'schedule', date: next.date })}>{t('Открыть расписание', 'Кестені ашу')}</Button></div></div>
          )}
        </>
      )}
      <Details summary={t('Правило целиком', 'Ереженің толық мәтіні')}>
        <p>{t('Риск есть, если аккаунт уже в Freeze или за 14 дней нет ни одной отметки present или late. Процент посещаемости и фильтр месяца на риск не влияют.', 'Аккаунт Freeze күйінде болса немесе 14 күнде бірде-бір present не late белгісі болмаса, қауіп бар. Қатысу пайызы мен ай сүзгісі қауіпке әсер етпейді.')}</p>
      </Details>
    </section>
  );
}

export function Details({ summary, children, open: start = false }: { summary: ReactNode; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(start);
  const id = useId();
  return (
    <div className="details">
      <button type="button" className="details__btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}><Icon name="down" />{summary}</button>
      <div id={id} hidden={!open} className="details__body">{children}</div>
    </div>
  );
}
