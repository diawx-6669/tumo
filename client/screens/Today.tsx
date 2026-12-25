import { useMemo, useState } from 'react';
import { useApp } from '../context';
import { describeAction, fmtDate, fmtDay, fmtPair, keep, plural } from '../i18n';
import { PairPlan } from '../life';
import { NextToday } from '../next';
import { buildStaircase } from '../steps';
import { StartHere } from '../show/StartHere';
import { StairView } from '../StairView';
import { TelegramStrip } from '../telegram';
import { Button, Chip, Icon } from '../ui';
import { FreezeGuard, Readiness, SessionCard, SkillTag } from './parts';

export function Today() {
  const { me, t, lang, go } = useApp();
  const d = me.dashboard;
  const [why, setWhy] = useState(false);
  const stair = useMemo(() => buildStaircase(d), [d]);
  const action = describeAction(d.nextAction, lang);
  const rest = d.actions.slice(1, 3).map((a) => ({ a, text: describeAction(a, lang) }));
  const s = d.nextSession;
  const all = d.attendance.overall;
  const dec = d.attendance.months.find((m) => m.month === d.asOf.slice(0, 7))?.stats;
  const missed = dec?.absent ?? 0;

  return (
    <div className="today">
      <header className="hello">
        <div>
          <h1>{t('Привет', 'Сәлем')}, {d.learner.firstName}</h1>
          <p className="muted">{fmtDay(d.asOf, lang)}. {t('Твой коуч', 'Коучың')}: {d.learner.coach}</p>
          {d.onboarding ? <p className="muted">{t(`Онбординг: пробуешь все ${d.onboarding.total} направлений`, `Онбординг: ${d.onboarding.total} бағытты байқап көресің`)}</p> : <ul className="skillrow" aria-label={t('Направления', 'Бағыттар')}>{d.learner.skills.map((x) => <li key={x.id}><SkillTag s={x} /></li>)}</ul>}
        </div>
        {d.learner.status === 'Freeze' ? <Chip tone="bad" icon="lock">Freeze</Chip> : <Chip tone="ok" icon="check">Active</Chip>}
      </header>

      <div className={`stage ${s ? '' : 'stage--alone'}`}>
      <section className="hero card--core on-ink" aria-labelledby="next-step">
        <div className="hero__text">
          <h2 id="next-step">{action.title}</h2>
          <p>{keep(action.text)}</p>
          <div className="row">
            <Button variant="lime" onClick={() => go(d.nextAction.target)}>{action.cta}</Button>
            <Button variant="quiet" icon="down" className={why ? 'is-open' : ''} aria-expanded={why} aria-controls="why" onClick={() => setWhy(!why)}>{t('Почему?', 'Неге?')}</Button>
          </div>
          <ul id="why" className="hero__why" hidden={!why}>{action.why.map((w) => <li key={w}>{keep(w)}</li>)}</ul>
        </div>
      </section>
        <button type="button" className="hero__stairs" onClick={() => go('path')} aria-label={t(`Открыть путь: ${stair.here + 1} ступеней пройдено`, `Жолды ашу: ${stair.here + 1} баспалдақ өтілді`)}>
          <StairView steps={stair.steps} here={stair.here} door={stair.door} />
        </button>
        {s && <SessionCard look="now" s={s} heading={s.date === d.asOf ? t('Сегодня', 'Бүгін') : fmtDay(s.date, lang)} />}
      </div>
      <TelegramStrip />
      <StartHere />

      {rest.length > 0 && (
        <ul className="rest">
          {rest.map(({ a, text }) => <li key={`${a.code}${'activityId' in a ? a.activityId : ''}`}><button type="button" onClick={() => go(a.target)}><span><b>{text.title}</b><span className="muted small">{text.text}</span></span><Icon name="right" /></button></li>)}
        </ul>
      )}

      <PairPlan dashboard={d} language={lang} onNavigate={go} />
      <NextToday />

      <section className="open today__att">
        <div className="row row--between"><h2>{t('Посещаемость', 'Қатысу')}</h2><FreezeGuard f={d.freeze} asOf={d.asOf} brief /></div>
        <p className="big"><b className="sign num">{all.percent === null ? t('Нет данных', 'Дерек жоқ') : `${all.percent}%`}</b><span className="muted">{t(`${all.attended} из ${all.counted} занятий`, `${all.counted} сабақтың ${all.attended}-іне қатыстың`)}</span></p>
        <p>{missed === 0 ? t('В декабре пропусков нет.', 'Желтоқсанда қалдырған сабақ жоқ.') : t(`В декабре ${missed} ${plural(missed, 'пропуск', 'пропуска', 'пропусков')}.`, `Желтоқсанда ${missed} сабақ қалдырдың.`)}</p>
        <Button onClick={() => go({ screen: 'attendance' })}>{t('Открыть журнал', 'Журналды ашу')}</Button>
      </section>

      <section className="open today__ws">
        <h2>{t('Воркшопы', 'Воркшоптар')}</h2>
        <ul className="stack">
          {([[t('Сейчас', 'Қазір'), d.current], [t('Дальше', 'Келесі'), d.next]] as const).map(([label, w]) => (
            <li key={label} className="wsline">
              <span className="wsline__when">{label}</span>
              {w ? <div><b className="sign">{w.title}</b><span className="muted small">{w.status === 'Ongoing' ? t(`Идёт до ${fmtDate(w.endDate, lang)}`, `${fmtDate(w.endDate, lang)} дейін`) : t(`Первый урок ${fmtDate(w.firstSession, lang)}`, `Алғашқы сабақ: ${fmtDate(w.firstSession, lang)}`)}, {fmtPair(w, lang)}</span><Readiness w={w} /></div>
                : <div><b>{label === t('Сейчас', 'Қазір') ? t('Текущего воркшопа нет', 'Қазіргі воркшоп жоқ') : t('Записи пока нет', 'Әзірге жазылу жоқ')}</b></div>}
            </li>
          ))}
        </ul>
        <Button onClick={() => go({ screen: 'path' })}>{t('Открыть путь', 'Жолды ашу')}</Button>
      </section>

      <section className="open today__ask">
        <h2>{t('Спроси быстро', 'Жылдам сұра')}</h2>
        <p className="muted">{t('Куда идти, что сдать, сколько пропусков. На русском или казахском.', 'Қайда бару, не тапсыру, қанша сабақ қалдырдың. Қазақша немесе орысша.')}</p>
        <Button icon="chat" onClick={() => go('assistant')}>{t('Открыть быстрые ответы', 'Жылдам жауаптарды ашу')}</Button>
      </section>
    </div>
  );
}
