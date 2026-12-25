/* «Моя цель»: выбор ученика, а не запись. Записывает коуч */
import type { Dashboard, WorkshopOption } from '@shared/contracts';
import { useApp } from '../context';
import { fmtDate, fmtPair } from '../i18n';
import { Button, Icon, Note } from '../ui';
import { ActivityRow } from '../screens/parts';
import { isText, keyOf, useStored } from './store';

/** Цель есть, только пока такой вариант остаётся в данных */
export const goalOf = (d: Dashboard, id: string): WorkshopOption | null => d.options.find((o) => o.id === id) ?? null;
export function useGoal() {
  const d = useApp().me.dashboard;
  const [id, set] = useStored(keyOf('goal', d.learner.id), isText, '');
  return { goal: goalOf(d, id), set };
}

export function GoalCard() {
  const { me, t, lang, go } = useApp();
  const d = me.dashboard, { goal, set } = useGoal();
  if (!d.options.length) return null;
  if (!goal) return (
    <section className="open stack next-goal">
      <div><h2>{t('Моя цель', 'Мақсатым')}</h2><p className="muted">{t('К какому воркшопу готовишься? Покажу, что для него осталось сдать.', 'Қай воркшопқа дайындаласың? Оған не тапсыру қалғанын көрсетемін.')}</p></div>
      <ul className="next-picks">{d.options.map((o) => <li key={o.id}><button type="button" onClick={() => set(o.id)}><Icon name="path" /><span><b className="sign">{o.title}</b><span className="muted small next-block">{fmtDate(o.firstSession, lang)}, {fmtPair(o, lang)}</span></span><Icon name="right" /></button></li>)}</ul>
    </section>
  );
  const left = goal.missing.length;
  return (
    <section className="card card--room stack next-goal">
      <div><h2>{t('Моя цель', 'Мақсатым')}</h2><p className="sign wtitle">{goal.title}</p><p className="muted">{t(`Первый урок ${fmtDate(goal.firstSession, lang)}, ${fmtPair(goal, lang)}`, `Алғашқы сабақ: ${fmtDate(goal.firstSession, lang)}, ${fmtPair(goal, lang)}`)}</p></div>
      {left > 0 ? (
        <div className="stack stack--s">
          <p><b>{t(`Осталось сдать: ${left} из ${goal.totalCount}`, `Тапсыру қалды: ${goal.totalCount} ішінен ${left}`)}</b></p>
          <ul className="alist">{goal.missing.map((m) => { const a = d.activities.find((x) => x.id === m.id); return a ? <ActivityRow key={m.id} a={a} onOpen={(id) => go({ screen: 'path', activityId: id })} /> : <li key={m.id}>{m.title}</li>; })}</ul>
        </div>
      ) : <Note tone="ok" title={t('Все обязательные активности приняты', 'Барлық міндетті тапсырма қабылданған')}>{t(`Скажи коучу, что хочешь на этот воркшоп: ${d.learner.coach}.`, `Осы воркшопқа барғың келетінін коучқа айт: ${d.learner.coach}.`)}</Note>}
      <p className="small muted">{t('Можно готовиться. Это твоя цель, а не запись: записывает коуч, свободные места в данных не указаны.', 'Дайындала беруге болады. Бұл сенің мақсатың, жазылу емес: коуч жазады, бос орындар деректерде жоқ.')}</p>
      <div><Button variant="quiet" icon="redo" onClick={() => set('')}>{t('Выбрать другую', 'Басқасын таңдау')}</Button></div>
    </section>
  );
}
