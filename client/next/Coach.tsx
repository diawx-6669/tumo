/* Вопросы коучу: копятся за неделю, уходят одним сообщением. Отправляет сам ученик */
import { useState, type FormEvent } from 'react';
import type { Dashboard, Language } from '@shared/contracts';
import { useApp } from '../context';
import { makeT } from '../i18n';
import { Button, copyText, Dialog, Icon, Note } from '../ui';
import { isStrings, keyOf, NONE, useStored } from './store';

export function coachText(d: Dashboard, list: string[], lang: Language) {
  const t = makeT(lang), { coach, firstName, lastName } = d.learner;
  return [t(`Здравствуйте, ${coach}!`, `Сәлеметсіз бе, ${coach}!`), t('Мои вопросы к встрече:', 'Кездесуге арналған сұрақтарым:'), ...list.map((q, i) => `${i + 1}. ${q}`), `${firstName} ${lastName}`].join('\n');
}

export function Coach({ onClose }: { onClose: () => void }) {
  const { me, t, lang } = useApp();
  const d = me.dashboard;
  const [list, setList] = useStored(keyOf('coach', d.learner.id), isStrings, NONE);
  const [draft, setDraft] = useState(''), [copied, setCopied] = useState<{ text: string; ok: boolean } | null>(null), [sure, setSure] = useState(false);
  const text = coachText(d, list, lang), result = copied?.text === text ? copied : null;
  const add = (e: FormEvent) => { e.preventDefault(); const q = draft.trim().replace(/\s+/g, ' '); if (!q) return; setList([...list, q]); setDraft(''); setSure(false); };
  return (
    <Dialog title={t('Вопросы коучу', 'Коучқа сұрақтар')} onClose={onClose}>
      <div className="stack">
        <p className="muted">{t(`Записывай вопросы всю неделю, а перед встречей скопируй их одним сообщением. Твой коуч: ${d.learner.coach}.`, `Сұрақтарды апта бойы жаз, кездесу алдында бәрін бір хабарламамен көшір. Коучың: ${d.learner.coach}.`)}</p>
        <form className="stack stack--s" onSubmit={add}>
          <label className="field"><span>{t('Новый вопрос', 'Жаңа сұрақ')}</span><input className="input" value={draft} maxLength={300} onChange={(e) => setDraft(e.target.value)} /></label>
          <div><Button type="submit" variant={list.length ? 'plain' : 'main'} icon="plus" disabled={!draft.trim()}>{t('Добавить', 'Қосу')}</Button></div>
        </form>
        {list.length === 0 ? <p>{t('Вопросов пока нет.', 'Әзірге сұрақ жоқ.')}</p> : (
          <>
            <ol className="next-list">{list.map((q, i) => <li key={`${i}${q}`}><span>{q}</span><Button variant="quiet" icon="trash" onClick={() => setList(list.filter((_, k) => k !== i))}><span className="vh">{t('Удалить', 'Жою')}: {q}</span></Button></li>)}</ol>
            <div className="row">
              <Button variant="main" icon="copy" onClick={async () => setCopied({ text, ok: await copyText(text) })}>{t('Скопировать все', 'Бәрін көшіру')}</Button>
              {sure ? <Button variant="bad" icon="trash" onClick={() => { setList([]); setSure(false); }}>{t('Да, удалить все', 'Иә, бәрін жою')}</Button> : <Button variant="quiet" onClick={() => setSure(true)}>{t('Начать новую неделю', 'Жаңа аптаны бастау')}</Button>}
            </div>
            <div role="status">{result && (result.ok ? <p className="next-ok"><Icon name="check" />{t('Скопировано. Вставь в чат с коучем.', 'Көшірілді. Коучпен чатқа қой.')}</p> : <Note tone="wait">{t('Не получилось скопировать. Выдели текст ниже.', 'Көшіру мүмкін болмады. Төмендегі мәтінді белгіле.')}</Note>)}</div>
            {result && !result.ok && <textarea className="input" readOnly value={text} aria-label={t('Сообщение коучу', 'Коучқа хабарлама')} onFocus={(e) => e.target.select()} />}
          </>
        )}
        <p className="small muted">{t('Сайт ничего не отправляет. Вопросы хранятся только в этом браузере.', 'Сайт ештеңе жібермейді. Сұрақтар тек осы браузерде сақталады.')}</p>
      </div>
    </Dialog>
  );
}
