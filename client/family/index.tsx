/* ЗАГЛУШКА. Папку client/family/ целиком заменяет Claude №2 (ветка feat/family). Имена и props не менять. */
import type { Dashboard, Language, NavTarget } from '@shared/contracts';

export type FamilyScreenProps = { dashboard: Dashboard; language: Language; onNavigate: (target: NavTarget) => void };
export const FamilyScreen = (_: FamilyScreenProps) => <p>FamilyScreen: здесь будет раздел «Семья».</p>;

export type ParentAppProps = { token: string | null; language: Language; onLanguage: (l: Language) => void };
export const ParentApp = (_: ParentAppProps) => <p>ParentApp: здесь будет страница родителя.</p>;
