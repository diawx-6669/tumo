/* Книга замечаний: всё, что вернули на доработку. Видит только ученик */
import { useState } from 'react';
import type { Activity, Attempt, Dashboard, SkillId } from '@shared/contracts';
import { useApp } from '../context';
import { fmtDateFull } from '../assistant/answer';
import { ActivityChip, Button, Dialog, Note } from '../ui';

export type Remark = { activity: Activity; attempt: Attempt };
export function buildBook(d: Dashboard, skill: SkillId | null = null) {
  const back = d.activities.filter((a) => a.attempts.some((x) => x.status === 'Reject'));
  const shown = back.filter((a) => !skill || a.skill.id === skill);
  const remarks: Remark[] = shown.flatMap((activity) => activity.attempts.filter((x) => x.status === 'Reject').map((attempt) => ({ activity, attempt }))).sort((a, b) => b.attempt.date.localeCompare(a.attempt.date) || b.attempt.n - a.attempt.n);
  /** приняли именно после замечания */
  const accepted = shown.filter((a) => a.attempts.some((x) => x.status === 'Award' && a.attempts.some((r) => r.status === 'Reject' && r.n < x.n))).length;
  return { remarks, total: shown.length, accepted, skills: [...new Map(back.map((a) => [a.skill.id, a.skill])).values()] };
}

export function Book({ onClose }: { onClose: () => void }) {
  const { me, t, lang, go } = useApp();
  const d = me.dashboard;
  const [skill, setSkill] = useState<SkillId | null>(null);
  const b = buildBook(d, skill);
  return (
    <Dialog title={t('Книга замечаний', 'Ескертулер кітабы')} onClose={onClose}>
      <div className="stack">
        {!b.skills.length ? <Note>{t('Замечаний нет: ни одну работу не возвращали.', 'Ескерту жоқ: бірде-бір жұмыс қайтарылмаған.')}</Note> : (
          <>
            <p className="next-fact" role="status"><b className="sign num">{b.accepted}/{b.total}</b><span>{t(`Активностей с замечаниями: ${b.total}. Потом приняли: ${b.accepted}.`, `Ескерту алған тапсырма: ${b.total}. Кейін қабылданғаны: ${b.accepted}.`)}</span></p>
            {b.skills.length > 1 && <div className="row" role="group" aria-label={t('Направление', 'Бағыт')}>{[null, ...b.skills].map((s) => <Button key={s?.id ?? 'all'} variant={skill === (s?.id ?? null) ? 'main' : 'plain'} aria-pressed={skill === (s?.id ?? null)} onClick={() => setSkill(s?.id ?? null)}>{s ? s[lang] : t('Все', 'Бәрі')}</Button>)}</div>}
            <ul className="stack">{b.remarks.map(({ activity: a, attempt: x }) => (
              <li key={`${a.id}${x.n}`} className="stack stack--s next-item">
                <div className="row row--between"><h3>{a.title}</h3><ActivityChip state={a.state} /></div>
                <p className="muted small">{a.skill[lang]}, {fmtDateFull(x.date, d.asOf, lang)}, {t(`попытка ${x.n}`, `${x.n}-әрекет`)}</p>
                <p className="next-quote" lang="ru">{x.feedback ?? t('Нет данных', 'Дерек жоқ')}</p>
                <div><Button variant="quiet" icon="right" onClick={() => { onClose(); go({ screen: 'path', activityId: a.id }); }}>{t('Открыть активность', 'Тапсырманы ашу')}</Button></div>
              </li>
            ))}</ul>
          </>
        )}
        <p className="small muted">{t('Замечания видишь только ты: в сводке для родителей их нет.', 'Ескертулерді тек өзің көресің: ата-анаға арналған қорытындыда олар жоқ.')}</p>
      </div>
    </Dialog>
  );
}
