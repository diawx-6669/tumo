import { useEffect, useState } from 'react';
import type { IsoDate, Weekday } from '@shared/contracts';
import { useApp } from '../context';
import { dayLong, dayShort, fmtDay, fmtPair, fmtRange, keep, weekdayOf } from '../i18n';
import { WeekPrint } from '../show/WeekSheet';
import { TelegramGo } from '../telegram';
import { Button, Icon } from '../ui';
import { SessionCard } from './parts';

const add = (d: IsoDate, n: number) => new Date(Date.parse(`${d}T00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const monday = (d: IsoDate) => add(d, 1 - weekdayOf(d));

export function Schedule({ date }: { date: string | null }) {
  const { me, t, lang } = useApp();
  const d = me.dashboard;
  const valid = date && d.sessions.some((s) => s.date === date) ? date : null;
  const [from, setFrom] = useState(monday(valid ?? d.asOf));
  useEffect(() => { if (valid) setFrom(monday(valid)); }, [valid]);
  const days = Array.from({ length: 7 }, (_, i) => add(from, i));
  const list = d.sessions.filter((s) => s.date >= from && s.date <= days[6]!);
  const first = monday(d.sessions[0]?.date ?? d.asOf), last = monday(d.sessions.at(-1)?.date ?? d.asOf);
  const current = monday(d.asOf);
  return (
    <div className="stack">
      <header className="row row--between">
        <div><h1>{t('Расписание', 'Кесте')}</h1><p className="muted">{t('Твоя пара', 'Сабақ күндерің')}: {d.learner.pair.days.map((x) => dayLong(x, lang)).join(t(' и ', ' және '))}, {d.learner.pair.start}–{d.learner.pair.end}</p></div>
        <div className="row"><WeekPrint d={d} days={days} language={lang} /><a className="btn" href="/api/schedule.ics" download="tumo-qadam.ics"><Icon name="download" />{t('В календарь телефона', 'Телефон күнтізбесіне')}</a><TelegramGo target="schedule">{t('Открыть в Telegram', 'Telegram-да ашу')}</TelegramGo></div>
      </header>
      <div className="week">
        <div className="week__nav">
          <Button variant="quiet" icon="left" disabled={from <= first} onClick={() => setFrom(add(from, -7))}><span className="vh">{t('Прошлая неделя', 'Алдыңғы апта')}</span></Button>
          <div className="week__name" aria-live="polite"><b>{keep(fmtRange(from, days[6]!, lang))}</b>{from === current ? <span className="muted small">{t('Эта неделя', 'Осы апта')}</span> : <button type="button" className="linkish small" onClick={() => setFrom(current)}>{t('Вернуться к этой неделе', 'Осы аптаға оралу')}</button>}</div>
          <Button variant="quiet" icon="right" disabled={from >= last} onClick={() => setFrom(add(from, 7))}><span className="vh">{t('Следующая неделя', 'Келесі апта')}</span></Button>
        </div>
        <ol className="week__days">
          {days.map((x, i) => {
            const s = list.find((y) => y.date === x);
            const kind = !s ? '' : s.kind === 'workshop' ? 'day--room' : s.kind === 'regular' ? 'day--maybe' : 'day--sl';
            return <li key={x} className={`day ${kind} ${x === d.asOf ? 'day--today' : ''}`} aria-current={x === d.asOf ? 'date' : undefined}><span className="small">{dayShort((i + 1) as Weekday, lang)}</span><b className="num">{Number(x.slice(8))}</b><span className="vh">{s ? t('есть занятие', 'сабақ бар') : t('занятий нет', 'сабақ жоқ')}</span></li>;
          })}
        </ol>
        <ul className="legend small"><li><span className="key key--room" />{t('Воркшоп', 'Воркшоп')}</li><li><span className="key key--sl" />{d.onboarding ? t('Онбординг', 'Онбординг') : t('Самообучение', 'Өздік оқу')}</li><li><span className="key key--maybe" />{t('Не подтверждено', 'Расталмаған')}</li></ul>
      </div>
      <div className="two sessions">
        {list.map((s) => <SessionCard key={s.date} s={s} look={s.date === d.nextSession?.date ? 'next' : 'quiet'} heading={s.date === d.asOf ? t(`Сегодня, ${dayLong(s.weekday, lang)}`, `Бүгін, ${dayLong(s.weekday, lang)}`) : fmtDay(s.date, lang)} />)}
        {!list.length && <p className="muted">{t('На этой неделе занятий нет.', 'Бұл аптада сабақ жоқ.')}</p>}
      </div>
      {d.onboarding && <p className="small muted">{t('Отдельный кабинет для онбординга в данных не указан, поэтому показываем зону SL.', 'Онбординг үшін бөлек кабинет деректерде көрсетілмеген, сондықтан SL аймағын көрсетеміз.')}</p>}
      <p className="vh">{fmtPair(d.learner.pair, lang)}</p>
    </div>
  );
}
