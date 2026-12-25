/* «План на пару» под ближайшим занятием */
import { useState } from 'react';
import type { Dashboard, Language, NavTarget } from '@shared/contracts';
import { makeT } from '../i18n';
import { Button, Chip, Icon, Note, type IconName, type Tone } from '../ui';
import { AbsenceButton } from './CoachMessage';
import { buildPlan, markKey, type PlanItem } from './plan';
import './life.css';

const CHIP: Record<PlanItem['why'], [Tone, IconName, string, string]> = {
  fix: ['bad', 'redo', 'Исправить', 'Түзету'], required: ['wait', 'alert', 'Обязательное', 'Міндетті'], next: ['none', 'path', 'Следующее', 'Келесі'],
};
const read = (key: string): string[] => {
  try { const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
};

export function PairPlan({ dashboard: d, language, onNavigate }: { dashboard: Dashboard; language: Language; onNavigate: (to: NavTarget) => void }) {
  const t = makeT(language);
  // ключ с учеником: на общем компьютере чужие отметки не подмешиваются
  const store = `qadam-plan-${d.learner.id}`;
  const [marks, setMarks] = useState(() => read(store));
  const plan = buildPlan(d), s = d.nextSession;
  const toggle = (key: string) => {
    const next = marks.includes(key) ? marks.filter((m) => m !== key) : [...marks, key];
    setMarks(next);
    try { localStorage.setItem(store, JSON.stringify(next)); } catch { /* приватный режим: отметка живёт до перезагрузки */ }
  };
  const allDone = plan.length > 0 && plan.every((i) => marks.includes(markKey(i.activity)));

  return (
    <section className="card stack life-plan">
      <div>
        <h2>{t('План на пару', 'Сабаққа жоспар')}</h2>
        <p className="muted">{
          d.learner.status === 'Freeze' ? t(`Аккаунт в Freeze. Сначала узнай у коуча, когда можно вернуться: ${d.learner.coach}. С этого начнёшь потом.`, `Аккаунт Freeze күйінде. Алдымен қашан оралуға болатынын коучтан біл: ${d.learner.coach}. Кейін осыдан бастайсың.`)
            : s?.kind === 'workshop' ? t(`На этой паре идёт воркшоп ${s.title}. План оставь на свободное время.`, `Бұл сабақта ${s.title} воркшопы өтеді. Жоспарды бос уақытыңа қалдыр.`)
              : t('Начни с первого пункта и иди по порядку.', 'Бірінші тармақтан бастап, ретімен орында.')
        }</p>
      </div>
      {plan.length === 0 ? (
        <Note title={t('Новых дел нет', 'Жаңа тапсырма жоқ')}>{t(`Всё сдано, на проверке или заблокировано. Спроси у коуча, чем заняться: ${d.learner.coach}.`, `Бәрі тапсырылған, тексерілуде немесе бұғатталған. Немен айналысуға болатынын коучтан сұра: ${d.learner.coach}.`)}</Note>
      ) : (
        <>
          <ol className="life-items">{plan.map(({ activity: a, why, feedback, workshop }) => {
            const [tone, icon, ru, kk] = CHIP[why], key = markKey(a), done = marks.includes(key);
            return (
              <li key={a.id} className={`life-item ${done ? 'is-done' : ''}`}>
                <button type="button" className="life-open" onClick={() => onNavigate({ screen: 'path', activityId: a.id })}>
                  <span><b>{a.title}</b><span className="muted small">{workshop ? t(`Нужно для ${workshop}`, `${workshop} үшін керек`) : a.skill[language]}</span></span><Icon name="right" />
                </button>
                <Chip tone={tone} icon={icon}>{t(ru, kk)}</Chip>
                {feedback && <p className="life-quote"><span className="muted small">{t('Замечание преподавателя', 'Мұғалімнің ескертуі')}</span>{feedback}</p>}
                <label className="life-check"><input type="checkbox" checked={done} onChange={() => toggle(key)} /><span>{t('Сделано', 'Орындалды')}<span className="vh">: {a.title}</span></span></label>
              </li>
            );
          })}</ol>
          <p className="small muted" role="status">{allDone && <b>{t('Все пункты отмечены. ', 'Барлық тармақ белгіленді. ')}</b>}{t('Это твоя отметка, в TUMO она не уходит. Хранится только в этом браузере.', 'Бұл өзіңнің белгің, TUMO-ға жіберілмейді. Тек осы браузерде сақталады.')}</p>
        </>
      )}
      <div><AbsenceButton dashboard={d} language={language} /></div>
    </section>
  );
}
