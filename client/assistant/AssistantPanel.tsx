/* Экран быстрых ответов. Внутри шаблоны и данные кабинета: запросов в сеть нет, поэтому и называем это честно */
import { useId, useRef, useState, type FormEvent } from 'react';
import type { Dashboard, Language, NavTarget } from '@shared/contracts';
import { makeT } from '../i18n';
import { Button } from '../ui';
import { answer, suggestions, type Answer } from './answer';
import { languageOf } from './understand';

export type AssistantPanelProps = { dashboard: Dashboard; language: Language; onNavigate: (target: NavTarget) => void };
type Entry = { id: number; question: string; language: Language; reply: Answer | null };
const KEEP = 20;
/** Темы с числами из журнала и заданий. У остальных под ответом пояснения, а не расчёт */
const COUNTED = new Set<Answer['intent']>(['absences', 'percent', 'freeze', 'completed', 'requirements', 'next-workshop', 'path']);

export function AssistantPanel({ dashboard, language, onNavigate }: AssistantPanelProps) {
  const t = makeT(language);
  const id = useId();
  const [text, setText] = useState('');
  const [log, setLog] = useState<Entry[]>([]);
  const next = useRef(1);
  const input = useRef<HTMLInputElement>(null);

  const ask = (raw: string) => {
    const question = raw.trim();
    if (!question) { input.current?.focus(); return; }
    const reply = answer(question, dashboard, language);
    const entry: Entry = { id: next.current++, question, language: reply?.language ?? languageOf(question, language), reply };
    setLog((old) => [entry, ...old].slice(0, KEEP));
    setText('');
  };
  const submit = (e: FormEvent) => { e.preventDefault(); ask(text); };

  return (
    <section className="as-panel stack" aria-labelledby={`${id}h`}>
      <div className="stack stack--s">
        <h2 id={`${id}h`}>{t('Быстрые ответы', 'Жылдам жауаптар')}</h2>
        <p>{t('Спроси про занятия, задания или посещаемость, на русском или казахском. Ответы собираются по шаблонам из данных твоего кабинета.', 'Сабақ, тапсырма немесе қатысу туралы орысша не қазақша сұра. Жауаптар кабинетіңдегі деректерден дайын үлгілер бойынша құралады.')}</p>
      </div>
      <form className="as-form" onSubmit={submit}>
        <label className="vh" htmlFor={`${id}q`}>{t('Твой вопрос', 'Сұрағың')}</label>
        <input ref={input} id={`${id}q`} className="input" value={text} maxLength={200} autoComplete="off" enterKeyHint="send" placeholder={t('Твой вопрос', 'Сұрағың')} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" variant="lime">{t('Спросить', 'Сұрау')}</Button>
      </form>
      <Topics list={suggestions(dashboard, language)} label={t('Частые вопросы', 'Жиі қойылатын сұрақтар')} onAsk={ask} />
      {/* новое сверху: ответ появляется рядом с полем и не прячется под клавиатурой телефона */}
      <ol className="as-log" aria-live="polite" aria-relevant="additions" aria-label={t('Вопросы и ответы', 'Сұрақтар мен жауаптар')}>
        {log.map((e) => <Reply key={e.id} entry={e} topics={suggestions(dashboard, e.language).slice(0, 4)} onAsk={ask} onNavigate={onNavigate} />)}
      </ol>
    </section>
  );
}

const Topics = ({ list, label, onAsk }: { list: string[]; label: string; onAsk: (q: string) => void }) => (
  <ul className="as-topics" aria-label={label}>{list.map((q) => <li key={q}><button type="button" className="as-topic" onClick={() => onAsk(q)}>{q}</button></li>)}</ul>
);

export function Reply({ entry: { question, language, reply }, topics, onAsk, onNavigate }: { entry: Entry; topics: string[]; onAsk: (q: string) => void; onNavigate: (target: NavTarget) => void }) {
  const t = makeT(language);
  return (
    <li className="as-entry stack stack--s" lang={language}>
      <p className="muted"><span className="vh">{t('Вопрос: ', 'Сұрақ: ')}</span>{question}</p>
      {reply ? (
        <>
          <p className="as-answer">{reply.text}</p>
          <div className="as-facts"><p className="small muted">{COUNTED.has(reply.intent) ? t('Как посчитано', 'Қалай есептелді') : t('Подробности', 'Толығырақ')}</p><ul>{reply.facts.map((f) => <li key={f}>{f}</li>)}</ul></div>
          {reply.target && reply.cta && <div><Button icon="right" onClick={() => onNavigate(reply.target!)}>{reply.cta}</Button></div>}
        </>
      ) : (
        <>
          <p className="as-answer">{t('Такого ответа здесь нет. Можно спросить:', 'Мұнда ондай жауап жоқ. Мынаны сұрауға болады:')}</p>
          <Topics list={topics} label={t('Темы', 'Тақырыптар')} onAsk={onAsk} />
        </>
      )}
    </li>
  );
}
