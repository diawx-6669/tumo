/* Блок родителя под сводкой за неделю. Закрытого раздела нет в summary, поэтому о нём здесь ни слова */
import type { Language, ParentSummary } from '@shared/contracts';
import { ParentAbsence } from './CoachMessage';

export function ParentLife({ summary, language }: { summary: ParentSummary; language: Language; preview: boolean }) {
  return <ParentAbsence summary={summary} language={language} />;
}
