import { createContext, useContext } from 'react';
import type { Center, Language, Me, NavTarget } from '@shared/contracts';
import type { T } from './i18n';
import type { Screen } from './nav';

export type AppState = {
  me: Me; center: Center | null; lang: Language; t: T;
  go: (to: NavTarget | Screen, replace?: boolean) => void;
  reload: () => Promise<void>; logout: () => Promise<void>; setLang: (l: Language) => void;
};
export const AppContext = createContext<AppState | null>(null);
export const useApp = (): AppState => useContext(AppContext)!;
