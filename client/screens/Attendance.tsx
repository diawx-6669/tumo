import { useEffect, useState } from 'react';
import { useApp } from '../context';
import { fmtDay, fmtMonth, sessionTitle } from '../i18n';
import { CoachMessage } from '../life';
import { TelegramGo } from '../telegram';
import { AttendanceChip } from '../ui';
import { Details, FreezeGuard, MarkLegend, MarkStrip } from './parts';

export function AttendanceScreen({ focus }: { focus: string | null }) {
  const { me, t, lang } = useApp();
  const { attendance: a, freeze, asOf } = me.dashboard;
  const [month, setMonth] = useState<string | null>(focus === 'december' ? asOf.slice(0, 7) : null);
  useEffect(() => { if (focus === 'risk') document.getElementById('risk')?.scrollIntoView({ block: 'start' }); }, [focus]);
  const s = month ? a.months.find((m) => m.month === month)!.stats : a.overall;
  const records = month ? a.records.filter((r) => r.date.startsWith(month)) : a.records;
  const title = month ? fmtMonth(month, lang) : t('Весь период', 'Барлық кезең');
  return (
    <div className="stack">
      <header className="row row--between"><h1>{t('Посещаемость', 'Қатысу')}</h1>
        <div className="tabs" role="group" aria-label={t('Период', 'Кезең')}>
          <button type="button" aria-pressed={month === null} onClick={() => setMonth(null)}>{t('Весь период', 'Барлық кезең')}</button>
          {a.months.map((m) => <button key={m.month} type="button" aria-pressed={month === m.month} onClick={() => setMonth(m.month)}>{fmtMonth(m.month, lang)}</button>)}
        </div></header>
        <section className={`flood att ${freeze.atRisk ? 'flood--bad' : ''}`} aria-live="polite">
          <h2>{title}</h2>
          <p className="big big--xl"><b className="sign num">{s.percent === null ? '—' : `${s.percent}%`}</b><span className="muted">{s.percent === null ? t('Нет данных', 'Дерек жоқ') : t(`${s.attended} из ${s.counted} занятий`, `${s.counted} сабақтың ${s.attended}-і`)}</span></p>
          <dl className="counts">
            {([['present', t('Посещения', 'Болды'), s.present], ['late', t('Опоздания', 'Кешікті'), s.late], ['absent', t('Пропуски', 'Келмеді'), s.absent], ['excused', t('По причине', 'Себепті'), s.excused]] as const).map(([k, l, n]) => <div key={k}><dt>{l}</dt><dd className="sign num">{n}</dd></div>)}
          </dl>
          <Details summary={t('Как посчитано', 'Қалай есептелді')}>
            {s.percent === null ? <p>{t('Все занятия с уважительной причиной, делить не на что.', 'Барлық сабақ себепті, бөлетін сан жоқ.')}</p>
              : <p className="num">{t(`Посещения ${s.present} + опоздания ${s.late} = ${s.attended}. Вместе с пропусками занятий ${s.counted}. ${s.attended} ÷ ${s.counted} = ${s.percent}%.`, `Болды ${s.present} + кешікті ${s.late} = ${s.attended}. Қалдырғанымен бірге барлығы ${s.counted}. ${s.attended} ÷ ${s.counted} = ${s.percent}%.`)}</p>}
            <p className="small muted">{t('Опоздание считается посещением. Уважительная причина в расчёт не входит.', 'Кешігу қатысу болып саналады. Себепті келмеу есепке кірмейді.')}</p>
          </Details>
        </section>
      <FreezeGuard f={freeze} asOf={asOf} />
      <div className="row"><TelegramGo target={freeze.atRisk ? 'risk' : 'attendance'}>{t('Открыть в Telegram', 'Telegram-да ашу')}</TelegramGo></div>
      <section className="open stack">
        <h2>{t('Все занятия по порядку', 'Барлық сабақ ретімен')}</h2>
        {records.length ? <><MarkStrip records={records} window={freeze.window} /><MarkLegend /></> : <p className="muted">{t('В этом периоде записей нет.', 'Бұл кезеңде жазба жоқ.')}</p>}
        <Details summary={t('Показать журнал списком', 'Журналды тізіммен көрсету')}>
          <ul className="log">{[...records].reverse().map((r) => <li key={r.date}><span>{fmtDay(r.date, lang)}</span><span className="muted small">{sessionTitle({ kind: r.mode, title: r.workshopTitle }, lang)}</span><AttendanceChip status={r.status} /></li>)}</ul>
        </Details>
        <p className="small muted">{t(`Журнал заполнен по 21 декабря. Если цифра не совпадает с тем, что говорит коуч, покажи ему этот список.`, `Журнал 21 желтоқсанға дейін толтырылған. Сан коучтың айтқанымен сәйкес келмесе, осы тізімді көрсет.`)}</p>
      </section>
      <CoachMessage dashboard={me.dashboard} language={lang} />
    </div>
  );
}
