/* ЗАГЛУШКА. Папку client/assistant/ целиком заменяет Claude №3 (ветка feat/assistant). Имена и props не менять. */
import type { Activity, Dashboard, Language, NavTarget } from '@shared/contracts';

export type AssistantPanelProps = { dashboard: Dashboard; language: Language; onNavigate: (target: NavTarget) => void };
export const AssistantPanel = (_: AssistantPanelProps) => <p>AssistantPanel: здесь будут быстрые ответы.</p>;

export type RejectHelpProps = { dashboard: Dashboard; activity: Activity; language: Language };
export const RejectHelp = (_: RejectHelpProps) => <p>RejectHelp: здесь будет разбор замечания.</p>;
