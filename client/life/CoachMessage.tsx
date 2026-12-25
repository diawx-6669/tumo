/* «Написать коучу»: приложение собирает текст, отправляет его сам человек */
import { useId, useState } from 'react';
import type { Dashboard, Language, ParentSummary } from '@shared/contracts';
import { makeT } from '../i18n';
import { Button, copyText, Dialog, Note } from '../ui';
import { absenceText, disputeText, journal, parentAbsenceText, upcoming, upcomingForParent, type Lesson } from './message';
import './life.css';

type FormProps = {
  language: Language;
  /** к родителю на «вы» */
  parent?: boolean;
  kind: 'dispute' | 'absence';
  lessons: Lesson[];
  build: (lessons: Lesson[], words: string) => string;
};
const SHORT = 5;

export function MessageForm({ language, parent, kind, lessons, build }: FormProps) {
  const t = makeT(language);
  const id = useId();
  const absence = kind === 'absence';
  const [picked, setPicked] = useState<string[]>(absence && lessons[0] ? [lessons[0].key] : []);
  const [all, setAll] = useState(false);
  const [words, setWords] = useState('');
  /** Правка запоминает, из какого текста она сделана: так видно, что выбор выше с тех пор изменился */
  const [edit, setEdit] = useState<{ from: string; text: string } | null>(null);
  const [copied, setCopied] = useState<{ text: string; ok: boolean } | null>(null);
  const chosen = lessons.filter((l) => picked.includes(l.key));
  const text = build(chosen, words), value = edit?.text ?? text;
  const result = copied?.text === value ? copied : null;

  if (!lessons.length) return <Note>{absence ? t('Ближайших занятий в расписании нет, поэтому предупреждать пока не о чем.', 'Кестеде жақын сабақ жоқ, сондықтан әзірге ескертетін ештеңе жоқ.') : t('В журнале пока нет отметок. Они появятся после первого занятия.', 'Журналда әзірге белгі жоқ. Алғашқы сабақтан кейін пайда болады.')}</Note>;
  return (
    <div className="stack">
      <fieldset className="life-set">
        <legend>{absence ? t('Какое занятие', 'Қай сабақ') : t('Какие отметки неверные', 'Қай белгілер қате')}</legend>
        {(all ? lessons : lessons.slice(0, SHORT)).map((l) => (
          <label key={l.key} className="life-check"><input type="checkbox" checked={picked.includes(l.key)} onChange={(e) => setPicked(e.target.checked ? [...picked, l.key] : picked.filter((k) => k !== l.key))} /><span>{l.text}</span></label>
        ))}
        {!all && lessons.length > SHORT && <Button variant="quiet" icon="down" onClick={() => setAll(true)}>{t(`Показать все: ${lessons.length}`, `Барлығын көрсету: ${lessons.length}`)}</Button>}
      </fieldset>
      <label className="field">
        <span>{absence ? t('Причина своими словами', parent ? 'Себебі, өз сөзіңізбен' : 'Себебі, өз сөзіңмен') : t('Как было на самом деле', 'Шын мәнінде қалай болды')}</span>
        <input className="input" value={words} maxLength={300} onChange={(e) => setWords(e.target.value)} />
      </label>
      {chosen.length === 0 ? <Note>{parent ? t('Отметьте хотя бы одно занятие, и здесь появится текст.', 'Кемінде бір сабақты белгілеңіз, мәтін осында шығады.') : t('Отметь хотя бы одно занятие, и здесь появится текст.', 'Кемінде бір сабақты белгіле, мәтін осында шығады.')}</Note> : (
        <>
          <div className="field">
            <label htmlFor={id}>{t('Сообщение коучу', 'Коучқа хабарлама')}</label>
            <textarea id={id} className="input life-draft" value={value} maxLength={2000} aria-describedby={`${id}h`} onChange={(e) => setEdit({ from: text, text: e.target.value })} />
            <small id={`${id}h`} className="muted">{parent
              ? t('Текст можно поправить. Допишите фамилию ребёнка и своё имя: в сводке их нет.', 'Мәтінді түзетуге болады. Баланың тегі мен өз атыңызды қосыңыз: қорытындыда олар жоқ.')
              : t('Текст можно поправить.', 'Мәтінді түзетуге болады.')}</small>
          </div>
          {edit && edit.from !== text && <Note tone="wait">{t('Выбор выше изменился, а в сообщении осталась прежняя правка.', 'Жоғарыдағы таңдау өзгерді, ал хабарламада бұрынғы түзету қалды.')}</Note>}
          <div className="row">
            <Button variant="main" icon="copy" disabled={!value.trim()} onClick={async () => setCopied({ text: value, ok: await copyText(value) })}>{t('Скопировать', 'Көшіру')}</Button>
            {edit && edit.text !== text && <Button variant="quiet" icon="redo" onClick={() => setEdit(null)}>{t('Собрать текст заново', 'Мәтінді қайта құрау')}</Button>}
          </div>
          <div role="status">{result && (result.ok
            ? <Note tone="ok">{parent ? t('Скопировано. Теперь отправьте его коучу там, где вы обычно общаетесь.', 'Көшірілді. Енді оны коучқа әдетте жазысатын жерден жіберіңіз.') : t('Скопировано. Теперь отправь его коучу там, где вы обычно общаетесь.', 'Көшірілді. Енді оны коучқа әдетте жазысатын жерден жібер.')}</Note>
            : <Note tone="bad">{parent ? t('Браузер не дал скопировать. Выделите текст и скопируйте сами.', 'Браузер көшіруге рұқсат бермеді. Мәтінді белгілеп, өзіңіз көшіріңіз.') : t('Браузер не дал скопировать. Выдели текст и скопируй сам.', 'Браузер көшіруге рұқсат бермеді. Мәтінді белгілеп, өзің көшір.')}</Note>)}</div>
        </>
      )}
      <p className="small muted">{t('Приложение ничего не отправляет. ', 'Қосымша ештеңе жібермейді. ')}{absence
        ? t('Будет ли причина уважительной, решает центр.', 'Себептің орынды екенін орталық шешеді.')
        : t('Менять ли отметку, решает центр.', 'Белгіні өзгерту керек пе, оны орталық шешеді.')}</p>
    </div>
  );
}

type Student = { dashboard: Dashboard; language: Language };
const nameOf = (d: Dashboard) => `${d.learner.firstName} ${d.learner.lastName}`;

export function AbsenceButton({ dashboard: d, language }: Student) {
  const t = makeT(language);
  const [open, setOpen] = useState(false);
  const title = t('Не смогу прийти', 'Келе алмаймын');
  return (
    <>
      <Button icon="chat" onClick={() => setOpen(true)}>{title}</Button>
      {open && <Dialog title={title} onClose={() => setOpen(false)}>
        <MessageForm kind="absence" language={language} lessons={upcoming(d, language)} build={(lessons, words) => absenceText({ coach: d.learner.coach, lessons, words, lang: language, name: nameOf(d) })} />
      </Dialog>}
    </>
  );
}

/** Карточка в журнале посещаемости */
export function CoachMessage({ dashboard: d, language }: Student) {
  const t = makeT(language);
  const [open, setOpen] = useState(false);
  const title = t('Не согласен с отметкой', 'Белгімен келіспеймін');
  return (
    <section className="card stack">
      <div>
        <h2>{t('Написать коучу', 'Коучқа жазу')}</h2>
        <p className="muted">{t(`Твой коуч: ${d.learner.coach}. Соберём сообщение с датами, останется скопировать и отправить.`, `Коучың: ${d.learner.coach}. Күндері көрсетілген хабарлама құраймыз, көшіріп, жіберу ғана қалады.`)}</p>
      </div>
      <div className="row">
        <Button icon="edit" onClick={() => setOpen(true)}>{title}</Button>
        <AbsenceButton dashboard={d} language={language} />
      </div>
      {open && <Dialog title={title} onClose={() => setOpen(false)}>
        <MessageForm kind="dispute" language={language} lessons={journal(d.attendance.records, language)} build={(lessons, words) => disputeText({ coach: d.learner.coach, lessons, words, lang: language, name: nameOf(d) })} />
      </Dialog>}
    </section>
  );
}

/** У родителя: только если ребёнок открыл и расписание, и коуча */
export function ParentAbsence({ summary: s, language }: { summary: ParentSummary; language: Language }) {
  const t = makeT(language);
  const [open, setOpen] = useState(false);
  if (!s.schedule || !s.coach) return null;
  const { schedule, coach, childName } = s;
  const title = t('Предупредить о пропуске', 'Келе алмайтынын ескерту');
  return (
    <div className="no-print">
      <Button icon="chat" onClick={() => setOpen(true)}>{title}</Button>
      {open && <Dialog title={title} onClose={() => setOpen(false)}>
        <MessageForm parent kind="absence" language={language} lessons={upcomingForParent(schedule, language)} build={(lessons, words) => parentAbsenceText({ coach: coach.name, lessons, words, lang: language, child: childName })} />
      </Dialog>}
    </div>
  );
}
