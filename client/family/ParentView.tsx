/* Сводка для родителя. Её же видит ученик в предпросмотре, поэтому обещание «увидят ровно это» выполняется само.
   Раздела нет в ответе сервера — здесь о нём нет ни слова. */
import { useState, type ReactNode } from 'react';
import type { Language, ParentSummary } from '@shared/contracts';
import { fmtDate, fmtDay, fmtMonth, fmtRange, makeT, placeLabel, sessionTitle } from '../i18n';
import { ParentLife } from '../life';
import { Button, Chip, Icon, Note } from '../ui';
import { cycleName, defaultWeek, joinDays, visitsText } from './text';

type Part<K extends keyof ParentSummary> = { data: NonNullable<ParentSummary[K]>; language: Language };

/** Внутри кабинета ученика сводка стоит глубже, поэтому заголовки сдвигаются */
export function ParentView({ summary: s, language, preview = false }: { summary: ParentSummary; language: Language; preview?: boolean }) {
  const t = makeT(language);
  const Name = preview ? 'h3' : 'h1';
  const block = (title: string, body: ReactNode) => {
    const H = preview ? 'h4' : 'h2';
    return <section className="fam-block"><H className="fam-block__title">{title}</H>{body}</section>;
  };
  return (
    <article className="fam-view">
      <header className="fam-view__head">
        <Name className="fam-name">{s.childName}</Name>
        <p className="muted">{t(`TUMO Astana, данные на ${fmtDate(s.asOf, language)}`, `TUMO Astana, ${fmtDate(s.asOf, language)} күнгі деректер`)}</p>
      </header>
      {s.attendance && <Risk data={s.attendance} asOf={s.asOf} language={language} />}
      {s.weeks.length > 0 && block(t('Сводка за неделю', 'Апталық қорытынды'), <Week summary={s} language={language} />)}
      <ParentLife summary={s} language={language} preview={preview} />
      <div className="fam-view__cols">
        {s.progress && block(t('Успехи', 'Жетістіктер'), <Progress data={s.progress} language={language} />)}
        {s.attendance && block(t('Посещаемость', 'Сабаққа қатысу'), <Attendance data={s.attendance} language={language} />)}
        {s.schedule && block(t('Расписание', 'Кесте'), <Schedule data={s.schedule} language={language} />)}
        {s.coach && block(t('Коуч', 'Коуч'), <p><b>{s.coach.name}</b></p>)}
      </div>
    </article>
  );
}

function Risk({ data: a, asOf, language }: Part<'attendance'> & { asOf: string }) {
  const t = makeT(language);
  const last = a.lastVisit && t(` Последнее посещение: ${fmtDate(a.lastVisit, language)}.`, ` Соңғы рет келген күні: ${fmtDate(a.lastVisit, language)}.`);
  if (a.status === 'Freeze') return (
    <Note tone="bad" icon="lock" title={t('Аккаунт в статусе Freeze', 'Аккаунт Freeze күйінде')}>
      {t('Аккаунт приостановлен. Причину и дату разморозки подскажет коуч центра.', 'Аккаунт уақытша тоқтатылған. Себебі мен қайта ашылатын күнін орталық коучы айтады.')}{last}
    </Note>
  );
  if (a.atRisk) return (
    <Note tone="wait" title={t('Есть риск Freeze', 'Freeze қаупі бар')}>
      {t(`За 14 дней до ${fmtDate(asOf, language)} не было ни одного посещения. Если так продолжится, аккаунт могут приостановить.`, `${fmtDate(asOf, language)} күніне дейінгі 14 күнде бірде-бір рет сабаққа келмеген. Осылай жалғасса, аккаунт тоқтатылуы мүмкін.`)}{last}
    </Note>
  );
  return null;
}

function Week({ summary: s, language }: { summary: ParentSummary; language: Language }) {
  const t = makeT(language);
  const [picked, setPicked] = useState<string | null>(null);
  // выбор хранится датой, а не номером: обновление раз в 5 секунд его не сбивает
  const from = s.weeks.some((w) => w.from === picked) ? picked : defaultWeek(s);
  const i = s.weeks.findIndex((w) => w.from === from);
  const w = s.weeks[i];
  if (!w) return null;
  return (
    <div className="stack stack--s">
      <div className="fam-week">
        <Button className="no-print" icon="left" disabled={i >= s.weeks.length - 1} onClick={() => setPicked(s.weeks[i + 1]!.from)}><span className="vh">{t('Предыдущая неделя', 'Алдыңғы апта')}</span></Button>
        <p aria-live="polite"><b>{fmtRange(w.from, w.to, language)}</b>{w.to >= s.asOf && <span className="muted small">{t('неделя ещё идёт', 'апта әлі аяқталған жоқ')}</span>}</p>
        <Button className="no-print" icon="right" disabled={i <= 0} onClick={() => setPicked(s.weeks[i - 1]!.from)}><span className="vh">{t('Следующая неделя', 'Келесі апта')}</span></Button>
      </div>
      {w.visits && <p>{w.visits.counted ? <>{t('Посещения: ', 'Қатысу: ')}<b className="num">{visitsText(w.visits, language)}</b></> : t('Занятий с отметкой на этой неделе нет.', 'Бұл аптада белгіленген сабақ жоқ.')}</p>}
      {w.awards && (w.awards.length
        ? <div><p>{t('Принятые активности:', 'Қабылданған тапсырмалар:')}</p><ul className="fam-list">{w.awards.map((a) => <li key={a}><Icon name="check" className="fam-ok" /><span>{a}</span></li>)}</ul></div>
        : <p>{t('Новых принятых активностей нет.', 'Жаңадан қабылданған тапсырма жоқ.')}</p>)}
    </div>
  );
}

function Progress({ data: p, language }: Part<'progress'>) {
  const t = makeT(language);
  return (
    <div className="stack">
      {p.onboarding && (
        <div className="card card--sl">
          <p><b>{t(`Попробовано направлений: ${p.onboarding.tried} из ${p.onboarding.total}`, `Байқап көрген бағыттар: ${p.onboarding.tried}/${p.onboarding.total}`)}</b></p>
          <p>{t('Идёт онбординг. Срок перехода решает коуч, точного числа активностей для этого в правилах нет.', 'Онбординг жүріп жатыр. Қашан өтетінін коуч шешеді, ол үшін қажет тапсырмалардың нақты саны ережеде жоқ.')}</p>
        </div>
      )}
      {p.current && (
        <div className="card card--room">
          <p className="muted small">{t('Текущий воркшоп', 'Қазіргі воркшоп')}</p>
          <p className="sign fam-ws">{p.current.title}</p>
          <p>{t(`Идёт до ${fmtDate(p.current.endDate, language)}`, `${fmtDate(p.current.endDate, language)} дейін`)}</p>
        </div>
      )}
      {p.next && (
        <div className="card card--room stack stack--s">
          <div>
            <p className="muted small">{t('Следующий воркшоп', 'Келесі воркшоп')}</p>
            <p className="sign fam-ws">{p.next.title}</p>
            <p>{t(`Первый урок: ${fmtDay(p.next.firstSession, language)}`, `Алғашқы сабақ: ${fmtDay(p.next.firstSession, language)}`)}</p>
          </div>
          <p><b>{t(`Обязательные активности: сдано ${p.next.done} из ${p.next.total}`, `Міндетті тапсырмалар: ${p.next.done}/${p.next.total} тапсырылды`)}</b></p>
          <ul className="fam-list">
            {p.next.requirements.map((r) => (
              <li key={r.title}><Icon name={r.done ? 'check' : 'circle'} className={r.done ? 'fam-ok' : ''} /><span>{r.title}</span><span className="muted">{r.done ? t('сдано', 'тапсырылды') : t('не сдано', 'тапсырылмаған')}</span></li>
            ))}
          </ul>
        </div>
      )}
      {!p.onboarding && !p.current && <p>{t('Текущего воркшопа сейчас нет.', 'Қазір жүріп жатқан воркшоп жоқ.')}</p>}
      {!p.onboarding && !p.next && <p>{t('Записи на следующий воркшоп пока нет.', 'Келесі воркшопқа әзірге жазылмаған.')}</p>}
      {p.completedCount > 0
        ? <div><p><b>{t(`Пройдено воркшопов: ${p.completedCount}`, `Аяқталған воркшоптар: ${p.completedCount}`)}</b></p><ul className="fam-list">{p.completed.map((c) => <li key={c.title + c.cycle}><Icon name="check" className="fam-ok" /><span>{c.title}</span><span className="muted">{cycleName(c.cycle, language)}</span></li>)}</ul></div>
        : <p>{t('Пройденных воркшопов пока нет.', 'Аяқталған воркшоп әзірге жоқ.')}</p>}
      {p.skills.length > 0 && <p><span className="muted">{t('Направления: ', 'Бағыттар: ')}</span>{p.skills.map((k) => k[language]).join(', ')}</p>}
    </div>
  );
}

function Attendance({ data: a, language }: Part<'attendance'>) {
  const t = makeT(language);
  const o = a.overall;
  return (
    <div className="stack">
      {o.percent === null ? <p><b>{t('Нет данных', 'Дерек жоқ')}</b></p> : (
        <div className="fam-percent"><span className="sign num">{o.percent}%</span><p>{visitsText(o, language)}{o.late > 0 && <span className="muted small">{t(`из них с опозданием: ${o.late}`, `оның ішінде кешіккені: ${o.late}`)}</span>}</p></div>
      )}
      <table className="fam-table">
        <caption className="vh">{t('Посещаемость по месяцам', 'Айлар бойынша қатысу')}</caption>
        <thead><tr><th scope="col">{t('Месяц', 'Ай')}</th><th scope="col">{t('Посещено', 'Келді')}</th><th scope="col">{t('Пропуски', 'Келмеді')}</th><th scope="col">%</th></tr></thead>
        <tbody>{a.months.map((m) => (
          <tr key={m.month}><th scope="row">{fmtMonth(m.month, language)}</th><td className="num">{m.stats.counted ? `${m.stats.attended} / ${m.stats.counted}` : '0'}</td><td className="num">{m.stats.absent}</td><td className="num">{m.stats.percent === null ? t('Нет данных', 'Дерек жоқ') : `${m.stats.percent}%`}</td></tr>
        ))}</tbody>
      </table>
      {o.excused > 0 && <p className="small muted">{t(`По уважительной причине: ${o.excused}. В процент не входит.`, `Себепті: ${o.excused}. Пайызға кірмейді.`)}</p>}
      {!a.atRisk && <p><Chip tone="ok" icon="check">{t('Риска Freeze нет', 'Freeze қаупі жоқ')}</Chip></p>}
      <p className="small muted">{t('Freeze — приостановка аккаунта. Риск появляется, если за 14 дней нет ни одного посещения. Процент на него не влияет.', 'Freeze — аккаунтты уақытша тоқтату. 14 күнде бірде-бір рет келмесе, қауіп пайда болады. Пайыз бұған әсер етпейді.')}</p>
    </div>
  );
}

function Schedule({ data: s, language }: Part<'schedule'>) {
  const t = makeT(language);
  return (
    <div className="stack">
      <p>{t('Дни занятий: ', 'Сабақ күндері: ')}<b>{joinDays(s.pair.days, language)}, <span className="fam-nowrap">{s.pair.start}–{s.pair.end}</span></b></p>
      {s.upcoming.length === 0 ? <p>{t('Ближайших занятий в данных нет.', 'Деректерде жақын сабақ жоқ.')}</p> : (
        <ul className="stack stack--s">{s.upcoming.map((x) => (
          <li key={x.date + x.start} className={`card fam-lesson ${!x.confirmed ? '' : x.kind === 'workshop' ? 'card--room' : 'card--sl'}`}>
            <p><b>{fmtDay(x.date, language)}</b> <span className="fam-nowrap">{x.start}–{x.end}</span></p>
            <p>{sessionTitle(x, language)}. {placeLabel(x.room, x.floor, language)}</p>
            {!x.confirmed && <p><Chip tone="wait" icon="alert">{t('уточните у коуча', 'коучтан нақтылаңыз')}</Chip></p>}
          </li>
        ))}</ul>
      )}
    </div>
  );
}
