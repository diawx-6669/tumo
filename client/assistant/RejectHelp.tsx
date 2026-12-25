/* Разбор замечания внутри карточки активности */
import { useEffect, useId, useState } from 'react';
import type { Activity, AttemptStatus, Dashboard, Language } from '@shared/contracts';
import { makeT } from '../i18n';
import { Button, Chip, copyText, Note, toast, type IconName, type Tone } from '../ui';
import { fmtDateFull } from './answer';
import { draftFor, rejects, repeatedIn, steps } from './feedback';

export type RejectHelpProps = { dashboard: Dashboard; activity: Activity; language: Language };

const CHIP: Record<AttemptStatus, [Tone, IconName, string, string]> = {
  Award: ['ok', 'check', 'Принято', 'Қабылданды'], Reject: ['bad', 'redo', 'Не принято', 'Қабылданбады'], Pending: ['wait', 'clock', 'На проверке', 'Тексерілуде'],
};

export function RejectHelp({ dashboard: d, activity: a, language }: RejectHelpProps) {
  const t = makeT(language);
  const last = rejects(a).at(-1), repeated = repeatedIn(a);
  const needsWork = a.state === 'rework' || a.state === 'blocked';
  return (
    <div className="as-reject stack">
      {a.state === 'blocked' && (
        <Note tone="bad" icon="lock" title={t('Активность заблокирована', 'Тапсырма бұғатталған')}>
          {t('Так бывает после трёх Reject без принятой попытки. Сдать её заново сейчас нельзя: открыть может только центр. Напиши коучу.', 'Қабылданған әрекет болмай, үш рет Reject алғанда осылай болады. Қазір оны қайта тапсыру мүмкін емес: тек орталық аша алады. Коучқа жаз.')}
        </Note>
      )}
      {a.state === 'pending' && <Note tone="wait" icon="clock" title={t('Работа на проверке', 'Жұмыс тексеріліп жатыр')}>{t('Повторно сдавать не нужно, дождись результата.', 'Қайта тапсырудың қажеті жоқ, нәтижесін күт.')}</Note>}
      {a.state === 'done' && <Note tone="ok" title={t('Активность принята', 'Тапсырма қабылданды')}>{t('Исправлять ничего не нужно.', 'Ештеңе түзетудің қажеті жоқ.')}</Note>}

      {needsWork && last && (
        <section className="stack stack--s">
          <h3>{t('Что сделать', 'Не істеу керек')}</h3>
          <ol className="as-steps">{steps(last.feedback).map((s) => <li key={s}>{s}</li>)}</ol>
          {repeated.has(last.n) && <Note tone="wait" title={t('Это замечание повторилось', 'Бұл ескерту қайталанды')}>{t('В прошлый раз преподаватель написал то же самое. Начни с него.', 'Мұғалім өткен жолы да осыны жазған. Алдымен осыны түзет.')}</Note>}
        </section>
      )}

      <section className="stack stack--s">
        <h3>{t('История попыток', 'Әрекеттер тарихы')}</h3>
        {a.attempts.length === 0 ? <p>{t('Попыток ещё нет.', 'Әрекет әлі жоқ.')}</p> : (
          <ol className="as-history">{a.attempts.map((x) => {
            const [tone, icon, ru, kk] = CHIP[x.status];
            return (
              <li key={x.n} className={repeated.has(x.n) ? 'as-again' : undefined}>
                <div className="row"><b>{t(`Попытка ${x.n}`, `${x.n}-әрекет`)}</b><span className="muted">{fmtDateFull(x.date, d.asOf, language)}</span><Chip tone={tone} icon={icon}>{t(ru, kk)}</Chip></div>
                {x.feedback && <p>{x.feedback}</p>}
                {repeated.has(x.n) && <p className="small as-again__label">{t('То же замечание, что и раньше', 'Бұрынғы ескерту')}</p>}
              </li>
            );
          })}</ol>
        )}
      </section>

      {needsWork && <Draft key={a.id} text={draftFor(d, a, language)} language={language} />}
    </div>
  );
}

function Draft({ text, language }: { text: string; language: Language }) {
  const t = makeT(language);
  const id = useId();
  // пока ученик не правил текст, он следует за языком интерфейса; свою правку не теряем
  const [edited, setEdited] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const value = edited ?? text;
  useEffect(() => setManual(false), [value]);
  const copy = async () => {
    const ok = await copyText(value);
    setManual(!ok);
    if (ok) toast(t('Вопрос скопирован', 'Сұрақ көшірілді'));
  };
  return (
    <section className="stack stack--s">
      <div className="field">
        <label htmlFor={id}>{t('Вопрос коучу', 'Коучқа сұрақ')}</label>
        <textarea id={id} className="input as-draft" value={value} maxLength={2000} aria-describedby={`${id}h`} onChange={(e) => setEdited(e.target.value)} />
        <small id={`${id}h`} className="muted">{t('Поправь текст, скопируй и отправь коучу там, где вы обычно общаетесь. Приложение само ничего не отправляет.', 'Мәтінді түзет, көшір де, коучпен әдетте жазысатын жерден жібер. Қосымша өзі ештеңе жібермейді.')}</small>
      </div>
      {manual && <Note tone="bad" role="alert">{t('Браузер не дал скопировать. Выдели текст и скопируй сам.', 'Браузер көшіруге рұқсат бермеді. Мәтінді белгілеп, өзің көшір.')}</Note>}
      <div className="row">
        <Button variant="main" icon="copy" disabled={!value.trim()} onClick={copy}>{t('Скопировать', 'Көшіру')}</Button>
        {edited !== null && edited !== text && <Button variant="quiet" icon="redo" onClick={() => setEdited(null)}>{t('Вернуть исходный текст', 'Бастапқы мәтінді қайтару')}</Button>}
      </div>
    </section>
  );
}
