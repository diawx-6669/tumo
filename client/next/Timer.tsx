import { useEffect, useState } from 'react';
import { useApp } from '../context';
import { Button, Dialog, Icon, Note } from '../ui';
import { openTool } from './open';
import { keyOf, useStored } from './store';
import { clockText, isTimer, pause, resume, timerAt } from './timer';

function useTimer() {
  const id = useApp().me.dashboard.learner.id;
  const [state, set] = useStored(keyOf('timer', id), isTimer, null);
  const [now, setNow] = useState(() => Date.now());
  const live = state !== null && state.pausedAt === null;
  useEffect(() => {
    if (!live) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 500);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [live, state?.startedAt]);
  return { state, set, at: state && timerAt(state, Math.max(now, state.startedAt)) };
}

export function Timer({ onClose }: { onClose: () => void }) {
  const { me, t, lang, go } = useApp();
  const d = me.dashboard, { state, set, at } = useTimer();
  const open = d.activities.filter((a) => a.state === 'rework' || a.state === 'todo').sort((a, b) => Number(b.state === 'rework') - Number(a.state === 'rework'));
  const first = 'activityId' in d.nextAction ? d.nextAction.activityId : undefined;
  const [pick, setPick] = useState(() => (open.some((a) => a.id === first) ? first! : open[0]?.id ?? ''));
  const activity = d.activities.find((a) => a.id === state?.activityId);
  const start = (activityId: string) => set({ activityId, startedAt: Date.now(), pausedAt: null });
  const says = !at ? '' : state!.pausedAt !== null ? t('Пауза', 'Кідіріс') : { work: t('Работа', 'Жұмыс'), rest: t('Отдых', 'Демалыс'), done: t('Подход закончен', 'Кезең аяқталды') }[at.phase];
  return (
    <Dialog title={t('Таймер самообучения', 'Өздік оқу таймері')} onClose={onClose}>
      <div className="stack">
        {state && at ? (
          <>
            {activity && <p><b>{activity.title}</b><span className="muted small next-block">{activity.skill[lang]}</span></p>}
            <div className="next-clock"><p role="status">{says}</p><b className="sign num" role="timer">{clockText(at.left)}</b></div>
            {at.phase === 'rest' && <p>{t('Отойди от экрана, пройдись, попей воды.', 'Экраннан алыста, жүріп кел, су іш.')}</p>}
            <div className="row">
              {at.phase === 'done' ? <Button variant="main" icon="redo" onClick={() => start(state.activityId)}>{t('Ещё 25 минут', 'Тағы 25 минут')}</Button>
                : <Button variant="main" onClick={() => set(state.pausedAt === null ? pause(state, Date.now()) : resume(state, Date.now()))}>{state.pausedAt === null ? t('Пауза', 'Кідірту') : t('Продолжить', 'Жалғастыру')}</Button>}
              {activity && <Button onClick={() => { onClose(); go({ screen: 'path', activityId: activity.id }); }}>{t('Открыть активность', 'Тапсырманы ашу')}</Button>}
              <Button variant="quiet" icon="cross" onClick={() => set(null)}>{t('Сбросить', 'Тоқтату')}</Button>
            </div>
          </>
        ) : open.length ? (
          <>
            <label className="field"><span>{t('Над чем работаешь', 'Немен жұмыс істейсің')}</span><select className="input" value={pick} onChange={(e) => setPick(e.target.value)}>{open.map((a) => <option key={a.id} value={a.id}>{a.title}, {a.skill[lang]}</option>)}</select></label>
            <p>{t('25 минут работы, потом 5 минут отдыха.', '25 минут жұмыс, содан кейін 5 минут демалыс.')}</p>
            <div><Button variant="main" icon="clock" onClick={() => start(pick)}>{t('Начать', 'Бастау')}</Button></div>
          </>
        ) : <Note>{t('Открытых активностей сейчас нет.', 'Қазір ашық тапсырма жоқ.')}</Note>}
        <p className="small muted">{t('Таймер только для тебя: в посещаемость это время не идёт и в TUMO не отправляется. Вкладку можно свернуть, остаток не собьётся.', 'Таймер тек саған арналған: бұл уақыт қатысуға есептелмейді және TUMO-ға жіберілмейді. Қойындыны жасыруға болады, қалған уақыт бұзылмайды.')}</p>
      </div>
    </Dialog>
  );
}

/** Остаток на любом экране, пока таймер идёт */
export function TimerPill() {
  const { t } = useApp(), { state, at } = useTimer();
  if (!state || !at) return null;
  return <button type="button" className="next-pill" onClick={() => openTool('timer')}><Icon name="clock" /><span className="vh">{t('Таймер', 'Таймер')}: </span><span className="num">{at.phase === 'done' ? t('Готово', 'Бітті') : clockText(at.left)}</span></button>;
}
