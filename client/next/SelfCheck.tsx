/* «Проверь себя»: прошлые замечания слово в слово. Решение остаётся за преподавателем */
import type { Activity } from '@shared/contracts';
import { useApp } from '../context';
import { fmtDate } from '../i18n';
import { ActivityChip, Button, Dialog, Note } from '../ui';
import { openTool } from './open';
import { isStrings, keyOf, NONE, useStored } from './store';

export const rejectsOf = (a: Activity) => a.attempts.filter((x) => x.status === 'Reject');
export const checkKey = (a: Activity, n: number) => `${a.id}:${n}`;

export function SelfCheck({ onClose }: { onClose: () => void }) {
  const { me, t, lang, go } = useApp();
  const d = me.dashboard, coach = d.learner.coach;
  const [marks, setMarks] = useStored(keyOf('check', d.learner.id), isStrings, NONE);
  const toggle = (k: string) => setMarks(marks.includes(k) ? marks.filter((m) => m !== k) : [...marks, k]);
  const rework = d.activities.filter((a) => a.state === 'rework'), blocked = d.activities.filter((a) => a.state === 'blocked');
  const open = (a: Activity) => { onClose(); go({ screen: 'path', activityId: a.id }); };
  const noText = t('Нет данных', 'Дерек жоқ');
  return (
    <Dialog title={t('Проверь себя перед сдачей', 'Тапсырар алдында өзіңді тексер')} onClose={onClose}>
      <div className="stack">
        {rework.map((a) => {
          const list = rejectsOf(a), all = list.every((x) => marks.includes(checkKey(a, x.n)));
          return (
            <section key={a.id} className="stack stack--s next-item">
              <div className="row row--between"><h3>{a.title}</h3><ActivityChip state={a.state} /></div>
              <p className="muted">{t('Открой свою работу и пройди по замечаниям. Отмечай то, что уже исправлено.', 'Жұмысыңды ашып, ескертулерді бір-бірлеп қара. Түзетілгенін белгіле.')}</p>
              {list.map((x) => (
                <label key={x.n} className="next-check"><input type="checkbox" checked={marks.includes(checkKey(a, x.n))} onChange={() => toggle(checkKey(a, x.n))} />
                  <span><span className="muted small next-block">{t(`Попытка ${x.n}, ${fmtDate(x.date, lang)}`, `${x.n}-әрекет, ${fmtDate(x.date, lang)}`)}</span><span lang="ru">{x.feedback ?? noText}</span></span></label>
              ))}
              <p role="status">{all && <b>{t('Все замечания отмечены. Можно сдавать, а решение примет преподаватель.', 'Барлық ескерту белгіленді. Тапсыруға болады, шешімді мұғалім қабылдайды.')}</b>}</p>
              <div><Button onClick={() => open(a)}>{t('Открыть активность', 'Тапсырманы ашу')}</Button></div>
            </section>
          );
        })}
        {blocked.map((a) => (
          <section key={a.id} className="stack stack--s next-item">
            <div className="row row--between"><h3>{a.title}</h3><ActivityChip state={a.state} /></div>
            <Note tone="bad" icon="lock" title={t('Сначала к коучу', 'Алдымен коучқа')}>{t(`Здесь три отказа подряд, новую попытку открывает коуч: ${coach}. Покажи замечания и спроси, с чего начать.`, `Мұнда үш рет қайтарылған, жаңа әрекетті коуч ашады: ${coach}. Ескертулерді көрсетіп, неден бастау керегін сұра.`)}</Note>
            <ul className="stack stack--s">{rejectsOf(a).map((x) => <li key={x.n} className="next-quote"><span className="muted small next-block">{t(`Попытка ${x.n}, ${fmtDate(x.date, lang)}`, `${x.n}-әрекет, ${fmtDate(x.date, lang)}`)}</span><span lang="ru">{x.feedback ?? noText}</span></li>)}</ul>
            <div><Button variant="main" icon="chat" onClick={() => openTool('coach')}>{t('Записать вопрос коучу', 'Коучқа сұрақ жазу')}</Button></div>
          </section>
        ))}
        {!rework.length && !blocked.length && <Note tone="ok">{t('Исправлять сейчас нечего.', 'Қазір түзететін ештеңе жоқ.')}</Note>}
        <p className="small muted">{t('Отметки видишь только ты, они хранятся в этом браузере.', 'Белгілерді тек өзің көресің, олар осы браузерде сақталады.')}</p>
      </div>
    </Dialog>
  );
}
