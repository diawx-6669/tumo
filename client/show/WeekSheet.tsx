/* «Моя неделя» на одном чёрно-белом листе А4: пары и дела, без оценок и замечаний */
import { createPortal } from 'react-dom';
import type { Dashboard, IsoDate, Language } from '@shared/contracts';
import { dayLong, floorLabel, fmtDate, fmtRange, makeT, roomLabel, sessionTitle, weekdayOf } from '../i18n';
import { buildPlan } from '../life/plan';
import { Button } from '../ui';

export function WeekSheet({ d, days, language }: { d: Dashboard; days: IsoDate[]; language: Language }) {
  const t = makeT(language), tasks = buildPlan(d);
  return (
    <div className="sheet">
      <header><h1>{t('Моя неделя', 'Менің аптам')}</h1><p>{d.learner.firstName}, {fmtRange(days[0]!, days.at(-1)!, language)}</p></header>
      <ol className="sheet__days">{days.map((x) => {
        const s = d.sessions.find((y) => y.date === x);
        return <li key={x} className={s ? 'is-on' : ''}><span><b>{dayLong(weekdayOf(x), language)}</b>{fmtDate(x, language)}</span>{s && <><strong>{s.start}–{s.end}</strong><span><b>{sessionTitle(s, language)}</b>{s.room && s.floor && `${roomLabel(s.room, language)}, ${floorLabel(s.floor, language)}`}{!s.confirmed && <em>{t('Уточни у коуча', 'Коучтан нақтыла')}</em>}</span></>}</li>;
      })}</ol>
      <section><h2>{t('Дела', 'Істер')}</h2>
        {tasks.length ? <ul className="sheet__tasks">{tasks.map(({ activity: a, workshop }) => <li key={a.id}><i /><span><b>{a.title}</b>{workshop ? t(`Нужно для ${workshop}`, `${workshop} үшін керек`) : a.skill[language]}</span></li>)}</ul> : <p>{t('Новых дел нет', 'Жаңа тапсырма жоқ')}</p>}
      </section>
    </div>
  );
}

const print = () => {
  const root = document.documentElement;
  root.classList.add('print-week');
  addEventListener('afterprint', () => root.classList.remove('print-week'), { once: true });
  window.print();
};
export const WeekPrint = (p: { d: Dashboard; days: IsoDate[]; language: Language }) => (
  <><Button icon="print" onClick={print}>{makeT(p.language)('Печать недели', 'Аптаны басып шығару')}</Button>{createPortal(<WeekSheet {...p} />, document.body)}</>
);
