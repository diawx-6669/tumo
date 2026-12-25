/* Блок родителя под сводкой за неделю. Закрытого раздела нет в summary, поэтому о нём здесь ни слова */
import type { Language, ParentSummary } from '@shared/contracts';
import { keep, makeT } from '../i18n';
import { ParentAbsence } from './CoachMessage';
import { homeTopics } from './topics';
import './life.css';

export function ParentLife({ summary, language, preview }: { summary: ParentSummary; language: Language; preview: boolean }) {
  const t = makeT(language);
  const H = preview ? 'h4' : 'h2';
  return (
    <section className="fam-block">
      <H className="fam-block__title">{t('О чём поговорить дома', 'Үйде не туралы сөйлесуге болады')}</H>
      <ul className="life-topics">{homeTopics(summary, language).map((x) => <li key={x}>{keep(x)}</li>)}</ul>
      <ParentAbsence summary={summary} language={language} />
    </section>
  );
}
