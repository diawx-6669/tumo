import { useMemo, useState, type CSSProperties } from 'react';
import type { Activity, SkillId, Workshop } from '@shared/contracts';
import { SKILLS } from '@shared/skills';
import { RejectHelp } from '../assistant';
import { fmtDateFull } from '../assistant/answer';
import { useApp } from '../context';
import { NextPath } from '../next';
import { activityLabel, fmtDate, fmtPair, plural, subscriptionHint, subscriptionLabel } from '../i18n';
import { buildStaircase, type Step } from '../steps';
import { Fallback, StairView } from '../StairView';
import { TelegramGo } from '../telegram';
import { ActivityChip, Button, Chip, Dialog, Icon, Note } from '../ui';
import { LOOKS } from '../family/story/look';
import { ActivityRow, Details, Readiness, SkillIcon, WorkshopFacts } from './parts';

export function Path({ activityId }: { activityId: string | null }) {
  const { me, t, lang, go } = useApp();
  const d = me.dashboard;
  const open = (id: string) => go({ screen: 'path', activityId: id });
  const selected = activityId ? d.activities.find((a) => a.id === activityId) : undefined;
  return (
    <div className="stack stack--l">
      <h1>{t('Твой путь', 'Сенің жолың')}</h1>
      <Climb onOpen={open} />
      {d.onboarding && <Onboarding onOpen={open} />}
      {!d.onboarding && (
        <section className="two">
          <WorkshopCard w={d.current} now onOpen={open} />
          <WorkshopCard w={d.next} onOpen={open} />
        </section>
      )}
      {!d.next && d.options.length > 0 && <Options onOpen={open} />}
      <NextPath />
      <History />
      {!d.onboarding && <Activities onOpen={open} />}
      {selected && <ActivityDialog a={selected} onClose={() => go('path', true)} />}
    </div>
  );
}

function Climb({ onOpen }: { onOpen: (id: string) => void }) {
  const { me, t, lang, go } = useApp();
  const d = me.dashboard;
  const { steps, here, door } = useMemo(() => buildStaircase(d), [d]);
  const top = steps.length - 1 + (door ? 1 : 0);
  const [at, setAt] = useState(Math.min(here + 1, top));
  const i = Math.min(at, top);
  const step: Step | undefined = steps[i];
  const done = steps.filter((s) => s.state === 'done').length, passed = steps.filter((s) => s.state === 'workshop').length;
  const name = !step ? (d.next ? d.next.title : t('Следующий воркшоп', 'Келесі воркшоп')) : step.kind === 'activity' ? step.activity.title : step.workshop.title;
  return (
    <section className="climb card--core on-ink" aria-label={t('Лестница твоих шагов', 'Қадамдарың баспалдағы')}>
      <div className="climb__view"><StairView steps={steps} here={here} selected={i} door={door} onPick={setAt} /></div>
      <div className="climb__info">
        <p className="climb__sum">{t(`${done} ${plural(done, 'активность принята', 'активности принято', 'активностей принято')}, ${passed} ${plural(passed, 'воркшоп пройден', 'воркшопа пройдено', 'воркшопов пройдено')}`, `Қабылданған тапсырма: ${done}, аяқталған воркшоп: ${passed}`)}</p>
        <div className="climb__step" aria-live="polite">
          {step ? (
            <>
              <h2 className={step.kind === 'workshop' ? 'sign' : ''}>{name}</h2>
              <p className="muted">{step.kind === 'activity' ? step.activity.skill[lang] : t('Воркшоп пройден', 'Воркшоп аяқталды')}{step.date && `, ${fmtDateFull(step.date, d.asOf, lang)}`}</p>
              <div className="row">
                {step.kind === 'activity' ? <ActivityChip state={step.activity.state} /> : <Chip tone="ok" icon="check">{subscriptionLabel('Complete', lang)}</Chip>}
                {step.kind === 'activity' && <Button variant={step.state === 'done' ? 'quiet' : 'lime'} onClick={() => onOpen(step.activity.id)}>{step.state === 'done' || step.state === 'todo' ? t('Открыть', 'Ашу') : t('Разобрать', 'Талдау')}</Button>}
              </div>
            </>
          ) : (
            <>
              <h2 className={d.next ? 'sign' : ''}>{name}</h2>
              {d.next ? <><p className="muted">{t(`Первый урок ${fmtDate(d.next.firstSession, lang)}, ${fmtPair(d.next, lang)}`, `Алғашқы сабақ: ${fmtDate(d.next.firstSession, lang)}, ${fmtPair(d.next, lang)}`)}</p>
                <div className="row">{d.next.doneCount === d.next.totalCount ? <Chip tone="ok" icon="check">{t('Всё сдано', 'Бәрі тапсырылды')}</Chip> : <Chip tone="wait" icon="clock">{t(`Принято ${d.next.doneCount} из ${d.next.totalCount}`, `Қабылданғаны: ${d.next.doneCount}/${d.next.totalCount}`)}</Chip>}
                  <Button variant="lime" icon="map" onClick={() => go({ screen: 'map', roomId: d.next!.room })}>{t('Где это', 'Бұл қайда')}</Button></div></>
                : <p className="muted">{t('Записи ещё нет. Варианты ниже, записывает коуч.', 'Әлі жазылмағансың. Нұсқалар төменде, коуч жазады.')}</p>}
            </>
          )}
        </div>
        <div className="climb__nav">
          <Button variant="quiet" icon="left" disabled={i <= 0} onClick={() => setAt(i - 1)}><span className="vh">{t('Ступень ниже', 'Бір баспалдақ төмен')}</span></Button>
          <input type="range" min={0} max={top} value={i} onChange={(e) => setAt(Number(e.target.value))} aria-label={t('Ступень', 'Баспалдақ')} aria-valuetext={`${i + 1} / ${top + 1}: ${name}${step?.kind === 'activity' ? `, ${activityLabel(step.activity.state, lang)}` : ''}`} style={{ '--fill': `${(100 * Math.min(here, top)) / Math.max(1, top)}%` } as React.CSSProperties} />
          <Button variant="quiet" icon="right" disabled={i >= top} onClick={() => setAt(i + 1)}><span className="vh">{t('Ступень выше', 'Бір баспалдақ жоғары')}</span></Button>
        </div>
      </div>
    </section>
  );
}

function WorkshopCard({ w, now, onOpen }: { w: Workshop | null; now?: boolean; onOpen: (id: string) => void }) {
  const { t, lang, go } = useApp();
  if (!w) return (
    <article className="card stack stack--s">
      <h2>{now ? t('Сейчас', 'Қазір') : t('Дальше', 'Келесі')}</h2>
      <p>{now ? t('Текущего воркшопа нет. На занятиях ты в зоне SL.', 'Қазіргі воркшоп жоқ. Сабақта SL аймағында боласың.') : t('Записи на следующий воркшоп нет. Ниже варианты по твоим направлениям.', 'Келесі воркшопқа жазылмағансың. Төменде бағыттарың бойынша нұсқалар бар.')}</p>
    </article>
  );
  const missing = w.totalCount - w.doneCount;
  return (
    <article className="card card--room stack wcard">
      <div className="wcard__band" style={{ background: LOOKS[w.skill.id].color }}>
        <h2>{now ? t('Сейчас', 'Қазір') : t('Дальше', 'Келесі')}</h2>
        <p className="sign wtitle">{w.title}</p>
        <p>{w.skill[lang]}, {t('уровень', 'деңгей')} {w.level}</p>
        <SkillIcon id={w.skill.id} />
      </div>
      <WorkshopFacts w={w} />
      <div className="stack stack--s">
        <div className="row row--between"><h3>{t('Обязательные активности', 'Міндетті тапсырмалар')}</h3><Readiness w={w} /></div>
        <ul className="alist">{w.requirements.map((r) => <ActivityRow key={r.id} a={r} onOpen={onOpen} />)}</ul>
        {missing === 0 && <p className="small ok-text"><Icon name="check" />{t('Всё сдано', 'Бәрі тапсырылды')}</p>}
        {now && missing > 0 && <p className="small muted">{t('Воркшоп уже идёт, запись от этого не меняется. Долг лучше закрыть до конца цикла.', 'Воркшоп жүріп жатыр, жазылу өзгермейді. Қарызды цикл біткенше жапқан дұрыс.')}</p>}
      </div>
      <Button icon="map" onClick={() => go({ screen: 'map', roomId: w.room })}>{t('Показать кабинет', 'Кабинетті көрсету')}</Button>
    </article>
  );
}

function Options({ onOpen }: { onOpen: (id: string) => void }) {
  const { me, t, lang } = useApp();
  const { options, learner } = me.dashboard;
  return (
    <section className="stack">
      <div className="stack stack--s">
        <h2>{t('Что можно выбрать дальше', 'Әрі қарай нені таңдауға болады')}</h2>
        <p className="muted">{t(`Это подборка по твоим направлениям, а не запись. Свободные места в данных не указаны, записывает коуч ${learner.coach}.`, `Бұл бағыттарың бойынша іріктеме, жазылу емес. Бос орындар деректерде жоқ, коуч ${learner.coach} жазады.`)}</p>
      </div>
      <ul className="options">
        {options.map((o) => (
          <li key={o.id} className="card stack stack--s">
            <b className="sign wtitle">{o.title}</b>
            <p className="muted small">{fmtDate(o.firstSession, lang)}, {fmtPair(o, lang)}</p>
            <div className="row">
              {o.sameSlot ? <Chip tone="ok" icon="check">{t('Твоя пара', 'Сенің уақытың')}</Chip> : <Chip icon="clock">{t('Другое время', 'Басқа уақыт')}</Chip>}
              {o.missing.length === 0 ? <Chip tone="ok" icon="check">{t('Всё сдано', 'Бәрі тапсырылды')}</Chip> : <Chip tone="wait" icon="circle">{t(`Осталось ${o.missing.length} из ${o.totalCount}`, `Қалғаны: ${o.missing.length}/${o.totalCount}`)}</Chip>}
            </div>
            {o.missing.length > 0 && <ul className="alist">{o.missing.map((m) => { const a = me.dashboard.activities.find((x) => x.id === m.id); return a ? <ActivityRow key={m.id} a={a} onOpen={onOpen} /> : null; })}</ul>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function History() {
  const { me, t, lang } = useApp();
  const d = me.dashboard;
  if (!d.history.length) return null;
  return (
    <section className="stack">
      <div className="row row--between"><h2>{t('Все воркшопы', 'Барлық воркшоптар')}</h2><p><b className="sign num">{d.completedCount}</b> {plural(d.completedCount, t('пройден', 'аяқталды'), t('пройдено', 'аяқталды'), t('пройдено', 'аяқталды'))}</p></div>
      <ul className="list">
        {d.history.map((h) => (
          <li key={h.id} className="hist">
            <div><b className="sign">{h.title}</b><span className="muted small">{fmtDate(h.startDate, lang)} – {fmtDate(h.endDate, lang)}, {h.leader}</span></div>
            <Chip tone={h.status === 'Complete' ? 'ok' : h.status === 'Incomplete' || h.status === 'Withdrawn' ? 'bad' : h.status === 'Participated' ? 'wait' : 'none'} icon={h.status === 'Complete' ? 'check' : h.status === 'Subscribed' ? 'calendar' : h.status === 'Ongoing' ? 'clock' : 'info'}>{subscriptionLabel(h.status, lang)}</Chip>
            <p className="small hist__hint">{subscriptionHint(h.status, lang)} <span className="muted">({h.status})</span></p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Activities({ onOpen }: { onOpen: (id: string) => void }) {
  const { me, t, lang } = useApp();
  const d = me.dashboard;
  const [only, setOnly] = useState<'all' | 'open' | 'done'>('all');
  const [pick, setPick] = useState<SkillId | null>(null);
  const fits = (a: Activity) => only === 'all' || (only === 'done') === (a.state === 'done');
  return (
    <section className="stack">
      <div className="row row--between"><h2>{t('Активности по направлениям', 'Бағыттар бойынша тапсырмалар')}</h2>
        <div className="tabs" role="group" aria-label={t('Показать', 'Көрсету')}>{([['all', t('Все', 'Бәрі')], ['open', t('Не сданы', 'Тапсырылмаған')], ['done', t('Приняты', 'Қабылданған')]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(k)}>{l}</button>)}</div></div>
      <div className="skillpick" role="group" aria-label={t('Направление', 'Бағыт')}>{d.learner.skills.map((s) => <button key={s.id} type="button" aria-pressed={pick === s.id} style={{ '--skill': LOOKS[s.id].color } as CSSProperties} onClick={() => setPick(pick === s.id ? null : s.id)}><SkillIcon id={s.id} />{s[lang]}</button>)}</div>
      <div className={`list tuned ${pick ? 'is-tuned' : ''}`}>{d.learner.skills.map((s) => {
        const mine = d.activities.filter((a) => a.skill.id === s.id), list = mine.filter(fits), done = mine.filter((a) => a.state === 'done').length;
        return (
          <div key={s.id} className={pick === s.id ? 'is-lit' : ''} style={{ '--skill': LOOKS[s.id].color } as CSSProperties}>
            <Details key={String(pick === s.id)} open={pick === s.id} summary={<span className="skillhead"><b>{s[lang]}</b><span className="muted num">{t(`${done} из ${mine.length}`, `${done}/${mine.length}`)}</span></span>}>
              {list.length ? <ul className="alist">{list.map((a) => <ActivityRow key={a.id} a={a} onOpen={onOpen} />)}</ul> : <p className="muted">{t('Здесь пусто.', 'Мұнда бос.')}</p>}
            </Details>
          </div>
        );
      })}</div>
    </section>
  );
}

function Onboarding({ onOpen }: { onOpen: (id: string) => void }) {
  const { me, t, lang } = useApp();
  const d = me.dashboard;
  const o = d.onboarding!;
  const tried = new Set(o.triedSkills.map((s) => s.id));
  return (
    <section className="stack">
      <div className="stack stack--s">
        <h2>{t(`Попробовано ${o.triedSkills.length} из ${o.total} направлений`, `Байқап көрген бағыттар: ${o.triedSkills.length}/${o.total}`)}</h2>
        <p className="muted">{t(`Направление засчитано, если принята хотя бы одна вводная активность. Когда выбирать четыре и переходить в Path, решает коуч ${d.learner.coach}: точного числа в правилах нет.`, `Кемінде бір кіріспе тапсырма қабылданса, бағыт есептеледі. Төрт бағытты таңдап, Path-қа қашан өтетініңді коуч ${d.learner.coach} шешеді: ережеде нақты сан жоқ.`)}</p>
      </div>
      <ul className="skills">
        {SKILLS.map((s) => {
          const a = d.activities.filter((x) => x.skill.id === s.id && x.branch === 'Orientation');
          return (
            <li key={s.id} className={`card ${tried.has(s.id) ? 'skills__on' : ''}`}>
              <b>{s[lang]}</b>
              <ul className="alist">{a.map((x) => <ActivityRow key={x.id} a={x} onOpen={onOpen} />)}</ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ActivityDialog({ a, onClose }: { a: Activity; onClose: () => void }) {
  const { me, t, lang } = useApp();
  const d = me.dashboard;
  const need = [d.next, d.current].find((w) => w?.requirements.some((r) => r.id === a.id));
  return (
    <Dialog title={a.title} onClose={onClose}>
      <div className="stack">
        <div className="row"><ActivityChip state={a.state} /><span className="muted small">{a.skill[lang]}, {a.branch}</span></div>
        {need ? <p>{t(`Обязательна для ${need.title}.`, `${need.title} үшін міндетті.`)}</p> : a.requiredForLevel ? <p className="muted">{t(`Нужна для воркшопа уровня ${a.requiredForLevel} по этому направлению.`, `Осы бағыттағы ${a.requiredForLevel}-деңгей воркшобы үшін керек.`)}</p> : <p className="muted">{t('Для записи на воркшоп не обязательна.', 'Воркшопқа жазылу үшін міндетті емес.')}</p>}
        {a.state === 'todo' ? <Note title={t('Попыток ещё нет', 'Әрекет әлі жоқ')}>{t('Открой активность в TUMO и отправь первую работу. Здесь появится ответ workshop leader.', 'Тапсырманы TUMO-да ашып, алғашқы жұмысыңды жібер. Workshop leader жауабы осында шығады.')}</Note> : <Fallback fallback={a.attempts.map((x) => x.feedback && <p key={x.n}>{x.feedback}</p>)}><RejectHelp dashboard={d} activity={a} language={lang} /></Fallback>}
        <div className="row"><TelegramGo target={`task_${a.id}`}>{a.state === 'rework' || a.state === 'blocked' ? t('Разобрать с Qadam в Telegram', 'Telegram-да Qadam-мен талдау') : t('Открыть в Telegram', 'Telegram-да ашу')}</TelegramGo></div>
      </div>
    </Dialog>
  );
}
