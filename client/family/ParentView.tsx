import { useState } from 'react';
import type { Language, ParentSummary } from '@shared/contracts';
import { fmtDate, fmtDay, fmtMonth, fmtPair, fmtRange, makeT, placeLabel, plural, sessionTitle } from '../i18n';
import { Button, Chip, Icon } from '../ui';

/** Одна сводка для предпросмотра ученика и для настоящей ссылки. Чего нет в ответе сервера, того нет на экране */
export function ParentView({ s, lang, small }: { s: ParentSummary; lang: Language; small?: boolean }) {
  const t = makeT(lang);
  // эта неделя только началась, поэтому сначала показываем последнюю полную
  const [week, setWeek] = useState(s.weeks.length > 1 ? 1 : 0);
  const p = s.progress, a = s.attendance, c = s.schedule;
  const w = s.weeks[Math.min(week, s.weeks.length - 1)];
  return (
    <div className={`stack fam-view ${small ? 'fam-view--small' : ''}`}>
      <div><h1>{s.childName}</h1><p className="muted">{t(`Данные TUMO на ${fmtDate(s.asOf, lang)}`, `TUMO деректері: ${fmtDate(s.asOf, lang)}`)}</p></div>
      <div className="fam-cols">
        {p && (
          <section className="card stack stack--s">
            <h2>{t('Успехи', 'Жетістіктер')}</h2>
            {p.onboarding ? <p>{t(`Ребёнок на онбординге: попробовал ${p.onboarding.tried} из ${p.onboarding.total} направлений. Сколько осталось до Path, заранее не известно: решает коуч.`, `Бала онбордингте: ${p.onboarding.total} бағыттың ${p.onboarding.tried} бағытын байқап көрді. Path-қа қашан өтетінін коуч шешеді.`)}</p>
              : <p className="big"><b className="sign num">{p.completedCount}</b><span>{lang === 'kk' ? 'воркшоп аяқталды' : `${plural(p.completedCount, 'воркшоп пройден', 'воркшопа пройдено', 'воркшопов пройдено')}`}</span></p>}
            {p.completed.length > 0 && <ul>{p.completed.map((x) => <li key={x.title + x.cycle} className="ok-text"><Icon name="check" /><span className="sign">{x.title}</span></li>)}</ul>}
            {!p.onboarding && <p>{t('Сейчас', 'Қазір')}: {p.current ? <><b>{p.current.title}</b> {t(`до ${fmtDate(p.current.endDate, lang)}`, `(${fmtDate(p.current.endDate, lang)} дейін)`)}</> : t('самообучение', 'өздік оқу')}</p>}
            {p.skills.length > 0 && <p className="muted small">{t('Направления', 'Бағыттар')}: {p.skills.map((x) => x[lang]).join(', ')}</p>}
          </section>
        )}
        {p?.next && (
          <section className="card card--room stack stack--s">
            <h2>{t('Следующий воркшоп', 'Келесі воркшоп')}</h2>
            <p className="sign">{p.next.title}</p>
            <p>{t(`Первый урок ${fmtDate(p.next.firstSession, lang)}`, `Алғашқы сабақ: ${fmtDate(p.next.firstSession, lang)}`)}</p>
            <p><b className="num">{t(`Сдано ${p.next.done} из ${p.next.total}`, `Тапсырылды: ${p.next.done}/${p.next.total}`)}</b></p>
            <ul className="fam-req">{p.next.requirements.map((r) => <li key={r.title} className={r.done ? 'is-done' : ''}><Icon name={r.done ? 'check' : 'circle'} /><span>{r.title}</span><span className="small">{r.done ? t('сдано', 'тапсырылды') : t('не сдано', 'тапсырылмады')}</span></li>)}</ul>
          </section>
        )}
        {a && (
          <section className="card stack stack--s">
            <div className="row row--between"><h2>{t('Посещаемость', 'Қатысу')}</h2>{a.status === 'Freeze' ? <Chip tone="bad" icon="lock">Freeze</Chip> : a.atRisk ? <Chip tone="bad" icon="alert">{t('Риск Freeze', 'Freeze қаупі')}</Chip> : <Chip tone="ok" icon="check">{t('Риска нет', 'Қауіп жоқ')}</Chip>}</div>
            <p className="big"><b className="sign num">{a.overall.percent === null ? '—' : `${a.overall.percent}%`}</b><span className="muted">{a.overall.percent === null ? t('Нет данных', 'Дерек жоқ') : t(`${a.overall.attended} из ${a.overall.counted} занятий`, `${a.overall.attended}/${a.overall.counted} сабақ`)}</span></p>
            <ul>{a.months.map((m) => <li key={m.month}>{fmtMonth(m.month, lang)}: <b className="num">{m.stats.percent === null ? '—' : `${m.stats.percent}%`}</b>, {t(`${m.stats.absent} ${plural(m.stats.absent, 'пропуск', 'пропуска', 'пропусков')}`, `қалдырғаны: ${m.stats.absent}`)}</li>)}</ul>
            {a.lastVisit && <p className="small muted">{t(`Последнее посещение ${fmtDate(a.lastVisit, lang)}.`, `Соңғы қатысу: ${fmtDate(a.lastVisit, lang)}.`)}</p>}
            {a.atRisk && <p className="small">{a.status === 'Freeze' ? t('Аккаунт заморожен. Как вернуться к занятиям, подскажет коуч.', 'Аккаунт қатырылған. Сабаққа қалай оралуды коуч айтады.') : t('Две недели без посещений ведут к заморозке аккаунта. Одно занятие снимает риск.', 'Екі апта келмеу аккаунтты қатыруға әкеледі. Бір сабақ қауіпті жояды.')}</p>}
          </section>
        )}
        {c && (
          <section className="card stack stack--s">
            <h2>{t('Расписание', 'Кесте')}</h2>
            <p><b className="num">{fmtPair(c.pair, lang)}</b></p>
            <ul className="stack stack--s">{c.upcoming.map((u) => <li key={u.date}><b>{fmtDay(u.date, lang)}</b><br /><span className="num">{u.start}–{u.end}</span>, {placeLabel(u.room, u.floor, lang)}{u.title && <>, {u.title}</>}{!u.title && u.kind !== 'workshop' && <>, {sessionTitle({ kind: u.kind, title: null }, lang).toLowerCase()}</>}{!u.confirmed && <span className="small muted"> ({t('уточните у коуча', 'коучтан нақтылаңыз')})</span>}</li>)}</ul>
          </section>
        )}
        {s.coach && <section className="card stack stack--s"><h2>{t('Коуч', 'Коуч')}</h2><p><b>{s.coach.name}</b></p><p className="small muted">{t('К коучу можно обратиться в центре в дни занятий.', 'Коучпен сабақ күндері орталықта сөйлесуге болады.')}</p></section>}
        {w && (
          <section className="card stack stack--s">
            <h2>{t('Сводка за неделю', 'Апталық қорытынды')}</h2>
            <div className="fam-week"><Button variant="quiet" icon="left" className="no-print" disabled={week >= s.weeks.length - 1} onClick={() => setWeek(week + 1)}><span className="vh">{t('Предыдущая неделя', 'Алдыңғы апта')}</span></Button><b aria-live="polite">{fmtRange(w.from, w.to, lang)}</b><Button variant="quiet" icon="right" className="no-print" disabled={week <= 0} onClick={() => setWeek(week - 1)}><span className="vh">{t('Следующая неделя', 'Келесі апта')}</span></Button></div>
            {w.visits && <p>{w.visits.counted ? t(`Посещения: ${w.visits.attended} из ${w.visits.counted}`, `Қатысу: ${w.visits.attended}/${w.visits.counted}`) : t('Занятий с отметкой не было', 'Белгіленген сабақ болмады')}</p>}
            {w.awards && (w.awards.length ? <ul>{w.awards.map((x) => <li key={x} className="ok-text"><Icon name="check" />{x}</li>)}</ul> : <p className="muted">{t('Новых принятых активностей нет', 'Жаңа қабылданған тапсырма жоқ')}</p>)}
          </section>
        )}
      </div>
    </div>
  );
}
