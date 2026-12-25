import './assistant.css';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Activity, Dashboard, Language, NavTarget } from '@shared/contracts';
import { fmtDate, makeT, plural } from '../i18n';
import { Button, copyText, Icon, Note, toast } from '../ui';
import { answer, answerTopic, QUESTIONS, suggest, type Answer, type Topic } from './answer';
import { draftFor, isRepeated, stepsFrom } from './reject';

export type AssistantPanelProps = { dashboard: Dashboard; language: Language; onNavigate: (target: NavTarget) => void };
type Turn = { id: number; q: string; a: Answer | null };

export function AssistantPanel({ dashboard: d, language: lang, onNavigate }: AssistantPanelProps) {
  const t = makeT(lang);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [turns]);
  const push = (q: string, a: Answer | null) => setTurns((x) => [...x.slice(-19), { id: Date.now() + Math.random(), q, a }]);
  const say = (topic: Topic) => QUESTIONS[topic][lang === 'kk' ? 1 : 0];
  const submit = (e: FormEvent) => { e.preventDefault(); const q = text.trim(); if (!q) return; push(q, answer(q, d, lang)); setText(''); };
  const Topics = ({ list }: { list: Topic[] }) => <ul className="as-topics">{list.map((k) => <li key={k}><button type="button" onClick={() => push(say(k), answerTopic(k, d, lang))}>{say(k)}</button></li>)}</ul>;
  return (
    <div className="stack">
      <div><h1>{t('Быстрые ответы', 'Жылдам жауаптар')}</h1><p className="muted">{t('Отвечаем по твоим данным TUMO. Пиши на русском или қазақша.', 'TUMO деректерің бойынша жауап береміз. Қазақша немесе орысша жаз.')}</p></div>
      <form className="as-ask" onSubmit={submit}>
        <label className="vh" htmlFor="as-q">{t('Твой вопрос', 'Сұрағың')}</label>
        <input id="as-q" className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} autoComplete="off" enterKeyHint="send" placeholder={t('Например: куда мне идти?', 'Мысалы: маған қайда бару керек?')} />
        <Button type="submit" variant="main" icon="send"><span className="as-hide">{t('Спросить', 'Сұрау')}</span></Button>
      </form>
      <Topics list={suggest(d)} />
      <ol className="as-feed" aria-live="polite">
        {turns.map((x, i) => (
          <li key={x.id} ref={i === turns.length - 1 ? end : undefined}>
            <p className="as-q">{x.q}</p>
            {x.a ? (
              <div className="card as-a" lang={x.a.language}>
                <p className="as-main">{x.a.text}</p>
                {x.a.facts.length > 0 && <ul>{x.a.facts.map((f) => <li key={f}>{f}</li>)}</ul>}
                {x.a.action && <Button onClick={() => onNavigate(x.a!.action!.target)}>{x.a.action.label}</Button>}
              </div>
            ) : <div className="card as-a"><p className="as-main">{t('Такого вопроса пока не знаю. Вот что точно подскажу:', 'Бұл сұрақты әзірге білмеймін. Мына тақырыптарға нақты жауап беремін:')}</p><Topics list={suggest(d).slice(0, 4)} /></div>}
          </li>
        ))}
      </ol>
    </div>
  );
}

export type RejectHelpProps = { dashboard: Dashboard; activity: Activity; language: Language };
export function RejectHelp({ dashboard: d, activity: a, language: lang }: RejectHelpProps) {
  const t = makeT(lang);
  const [draft, setDraft] = useState(() => draftFor(d, a, lang));
  const [open, setOpen] = useState(false);
  useEffect(() => { setDraft(draftFor(d, a, lang)); }, [d, a, lang]);
  const lastReject = a.attempts.filter((x) => x.status === 'Reject').at(-1);
  const needsHelp = a.state === 'rework' || a.state === 'blocked';
  return (
    <div className="stack">
      {a.state === 'pending' && <Note tone="wait" icon="clock" title={t('Работа на проверке', 'Жұмыс тексерілуде')}>{t('Сдавать ещё раз не нужно, дождись ответа.', 'Қайта тапсырудың қажеті жоқ, жауабын күт.')}</Note>}
      {a.state === 'blocked' && <Note tone="bad" icon="lock" title={t('Активность заблокирована', 'Тапсырма бұғатталған')}>{t(`Было три Reject без принятой попытки. Открыть её может только центр, начни с коуча: ${d.learner.coach}.`, `Қабылданған әрекетсіз үш Reject болды. Оны тек орталық аша алады, коучтан баста: ${d.learner.coach}.`)}</Note>}
      {needsHelp && lastReject?.feedback && (
        <section className="stack stack--s">
          <h3>{t('Что сделать', 'Не істеу керек')}</h3>
          {isRepeated(a) && <p className="as-again"><Icon name="redo" />{t('Замечание повторилось. Сосредоточься именно на нём.', 'Ескерту қайталанды. Дәл осыған назар аудар.')}</p>}
          <ol className="as-steps">{stepsFrom(lastReject.feedback).map((x) => <li key={x} lang="ru">{x}</li>)}</ol>
        </section>
      )}
      <section className="stack stack--s">
        <h3>{t(`${a.attempts.length} ${plural(a.attempts.length, 'попытка', 'попытки', 'попыток')}`, `Әрекет саны: ${a.attempts.length}`)}</h3>
        <ol className="as-tries">{a.attempts.map((x) => <li key={x.n} className={`as-try as-try--${x.status.toLowerCase()}`}><Icon name={x.status === 'Award' ? 'check' : x.status === 'Reject' ? 'cross' : 'clock'} /><div><b>{fmtDate(x.date, lang)}, {x.date.slice(0, 4)}: {x.status}</b>{x.feedback && <p lang="ru">{x.feedback}</p>}</div></li>)}</ol>
      </section>
      {needsHelp && (open ? (
        <section className="stack stack--s">
          <label className="field"><span>{t(`Вопрос для коуча: ${d.learner.coach}`, `Коучқа сұрақ: ${d.learner.coach}`)}</span><textarea className="input" rows={9} value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
          <Button variant="main" icon="copy" onClick={async () => toast((await copyText(draft)) ? t('Текст скопирован', 'Мәтін көшірілді') : t('Не удалось скопировать, выдели текст вручную', 'Көшіру мүмкін болмады, мәтінді қолмен белгіле'))}>{t('Скопировать', 'Көшіру')}</Button>
          <p className="small muted">{t('Отсюда сообщение не уходит. Скопируй и отправь коучу там, где вы общаетесь.', 'Хабарлама осы жерден жіберілмейді. Көшіріп, коучпен сөйлесетін жерден жібер.')}</p>
        </section>
      ) : <Button variant="main" icon="edit" onClick={() => setOpen(true)}>{t('Подготовить вопрос коучу', 'Коучқа сұрақ дайындау')}</Button>)}
    </div>
  );
}
