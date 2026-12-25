/* «Что, если?». Считает только на экране: ни одного запроса на сервер отсюда нет */
import { useEffect, useId, useState, type CSSProperties } from 'react';
import type { Language } from '@shared/contracts';
import { makeT, plural } from '../../i18n';
import { Button, Icon } from '../../ui';
import { Count, Stage, useCalm } from './engine';
import { LIMITS, NOTHING, simulateAttendance, simulateGoal, type Scenario, type SimSource } from './model';
import { Segments } from './Wrapped';

export default function Simulator({ source, language, onClose }: { source: SimSource; language: Language; onClose: () => void }) {
  const t = makeT(language);
  return (
    <Stage title={t('Что, если?', 'Егер... ше?')} onClose={onClose} className="fam-sim">
      <Lab source={source} language={language} />
    </Stage>
  );
}

export function Lab({ source, language, initial = NOTHING }: { source: SimSource; language: Language; initial?: Scenario }) {
  const t = makeT(language), calm = useCalm(), id = useId();
  const [s, setS] = useState<Scenario>(initial), [pick, setPick] = useState(0);
  const goal = source.goals[Math.min(pick, source.goals.length - 1)], now = source.attendance;
  const g = goal && simulateGoal(goal, s.accepted), a = now && simulateAttendance(now, s), before = now && simulateAttendance(now, NOTHING);
  const touched = s.attend > 0 || s.skip > 0 || (g?.list.some((r) => r.added) ?? false);
  // раздел закрыли или сменился воркшоп: чужие отметки не переносим
  useEffect(() => setS((old) => ({ ...old, accepted: [] })), [goal?.title]);
  const toggle = (title: string) => setS({ ...s, accepted: s.accepted.includes(title) ? s.accepted.filter((x) => x !== title) : [...s.accepted, title] });
  const open = g?.list.filter((r) => !r.done) ?? [];
  const delta = a?.percent != null && before?.percent != null ? a.percent - before.percent : 0;

  return (
    <div className="fam-sim__room">
      <div className="fam-sim__compare" aria-live="polite">
        <Column title={t('Сейчас', 'Қазір')} percent={before?.percent ?? null} text={before ? `${before.attended} / ${before.counted}` : null} goal={g ? { done: g.before, added: 0, total: g.total } : null} calm={calm} t={t} />
        <div className={`fam-sim__bridge ${touched ? 'is-on' : ''}`} aria-hidden="true"><svg viewBox="0 0 80 40"><path d="M2 20h70M60 8l14 12-14 12" /></svg>{a && delta !== 0 && <b className="sign">{delta > 0 ? '+' : '−'}{Math.abs(delta)}</b>}</div>
        <Column mine title={t('Мой сценарий', 'Сценарийім')} percent={a?.percent ?? null} text={a ? `${a.attended} / ${a.counted}` : null} goal={g ? { done: g.before, added: g.after - g.before, total: g.total } : null} calm={calm} t={t} />
      </div>

      <div className="fam-sim__controls">
        {a && before && (
          <section className="stack">
            <h3>{t('Занятия', 'Сабақтар')}</h3>
            <Slider id={`${id}a`} label={t('Посетить следующие', 'Келесі сабақтарға қатысу')} value={s.attend} max={LIMITS.attend} onChange={(attend) => setS({ ...s, attend })} unit={(n) => t(`${n} ${plural(n, 'занятие', 'занятия', 'занятий')}`, `${n} сабақ`)} />
            <Slider id={`${id}s`} label={t('Пропустить', 'Қалдыру')} value={s.skip} max={LIMITS.skip} warm onChange={(skip) => setS({ ...s, skip })} unit={(n) => t(`${n} ${plural(n, 'занятие', 'занятия', 'занятий')}`, `${n} сабақ`)} />
            <p className="fam-sim__formula"><span>{t('Посещено и опоздания, делённые на все занятия без уважительных причин', 'Келген және кешіккен сабақтар себепті күндерсіз барлық сабаққа бөлінеді')}</span><b className="num">{a.counted ? `${a.attended} / ${a.counted} × 100 = ${a.percent}%` : t('Занятий с отметкой ещё нет', 'Белгіленген сабақ әлі жоқ')}</b></p>
          </section>
        )}
        {goal && g && (
          <section className="stack">
            <div className="stack stack--s">
              <h3>{t('Готовность к воркшопу', 'Воркшопқа дайындық')}</h3>
              {source.goals.length > 1 ? <div className="fam-dark-tabs" role="group" aria-label={t('Воркшоп', 'Воркшоп')}>{source.goals.map((x, i) => <button type="button" key={x.title} aria-pressed={x === goal} onClick={() => setPick(i)}>{x.title}</button>)}</div> : <p className="sign">{goal.title}</p>}
              {goal.kind === 'option' && <p className="fam-stage__soft">{t('Это возможный вариант, а не запись.', 'Бұл — ықтимал нұсқа, жазылу емес.')}</p>}
            </div>
            <ul className="fam-sim__reqs">{g.list.map((r) => (
              <li key={r.title}>{r.done ? <span className="is-done"><Icon name="check" />{r.title}<small>{t('уже принято', 'қабылданған')}</small></span>
                : <button type="button" role="switch" aria-checked={r.added} onClick={() => toggle(r.title)}><i /><span>{r.title}{r.blocked && <small>{t('сначала её должен открыть центр', 'алдымен оны орталық ашуы керек')}</small>}</span><b>{r.added ? 'Award' : t('если примут', 'қабылданса')}</b></button>}</li>
            ))}</ul>
            {open.length > 1 && g.left.length > 0 && <div><Button icon="check" onClick={() => setS({ ...s, accepted: open.map((r) => r.title) })}>{t('Выполнить все требования', 'Барлық талапты орындау')}</Button></div>}
            <p>{g.left.length ? <>{t(`Останется сдать: ${g.left.length}`, `Тапсыру қалады: ${g.left.length}`)}</> : <b className="fam-sim__ready">{t('Все обязательные задания приняты', 'Барлық міндетті тапсырма қабылданды')}{open.length > 0 && t(' в этом сценарии', ' (осы сценарийде)')}</b>}</p>
          </section>
        )}
        <div className="fam-sim__note">
          <Button icon="redo" disabled={!touched} onClick={() => setS(NOTHING)}>{t('Сбросить сценарий', 'Сценарийді тазалау')}</Button>
          <p>{t('Это только расчёт на экране. Журнал, задания и запись на воркшоп не меняются.', 'Бұл — тек экрандағы есеп. Журнал, тапсырмалар және воркшопқа жазылу өзгермейді.')} {source.frozen ? t('Freeze снимает только центр, посещения сами его не отменяют.', 'Freeze күйін тек орталық алады, сабаққа қатысу оны өздігінен жоймайды.') : source.attendance && t('Риск Freeze здесь не прогнозируется: он зависит от дат, а не от процента.', 'Freeze қаупі мұнда болжанбайды: ол пайызға емес, күндерге байланысты.')}</p>
        </div>
      </div>
    </div>
  );
}

function Column({ title, percent, text, goal, mine = false, calm, t }: { title: string; percent: number | null; text: string | null; goal: { done: number; added: number; total: number } | null; mine?: boolean; calm: boolean; t: ReturnType<typeof makeT> }) {
  return (
    <section className={`fam-sim__col ${mine ? 'is-mine' : ''}`}>
      <h3>{title}</h3>
      {text !== null && <div className="fam-sim__dial"><Ring value={percent ?? 0} /><p><b className="sign">{percent === null ? '0' : <Count value={percent} suffix="%" />}</b><span className="num">{text}</span></p><small>{t('занятия', 'сабақтар')}</small></div>}
      {goal && <div className="fam-sim__dial"><Segments done={goal.done} added={goal.added} total={goal.total} calm={calm} /><p><b className="sign"><Count value={goal.done + goal.added} />/{goal.total}</b><span>{t('готово', 'дайын')}</span></p><small>{t('задания', 'тапсырма')}</small></div>}
    </section>
  );
}
export const Ring = ({ value }: { value: number }) => (
  <svg className="fam-ring" viewBox="0 0 200 200" aria-hidden="true">
    {Array.from({ length: 50 }, (_, k) => <path key={k} className={k * 2 < value ? 'is-on' : ''} style={{ '--k': k } as CSSProperties} d="M100 8v16" transform={`rotate(${k * 7.2} 100 100)`} />)}
  </svg>
);
function Slider({ id, label, value, max, onChange, unit, warm = false }: { id: string; label: string; value: number; max: number; onChange: (n: number) => void; unit: (n: number) => string; warm?: boolean }) {
  return (
    <div className={`fam-slider ${warm ? 'is-warm' : ''}`} style={{ '--p': value / max } as CSSProperties}>
      <label htmlFor={id}>{label}</label><output htmlFor={id}>{unit(value)}</output>
      <input id={id} type="range" min={0} max={max} step={1} value={value} aria-valuetext={unit(value)} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="fam-slider__ticks" aria-hidden="true">{Array.from({ length: max + 1 }, (_, k) => <i key={k} />)}</span>
    </div>
  );
}
