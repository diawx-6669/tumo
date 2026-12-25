import { useCallback, useEffect, useState } from 'react';
import type { NavTarget } from '@shared/contracts';

/** Экран хранится в адресе после #: работает «Назад», серверу ничего лишнего не уходит */
export const toHash = (n: NavTarget): string => {
  const extra = 'activityId' in n ? n.activityId : 'date' in n ? n.date : 'roomId' in n ? n.roomId : 'focus' in n ? n.focus : undefined;
  return `#/${n.screen}${extra ? `/${encodeURIComponent(extra)}` : ''}`;
};
export type Screen = NavTarget['screen'] | 'more' | 'assistant';
export type Route = { screen: Screen; extra: string | null };
const SCREENS: Screen[] = ['today', 'path', 'schedule', 'map', 'attendance', 'friends', 'family', 'profile', 'more', 'assistant'];
export const parseHash = (hash: string): Route => {
  const [screen = '', extra] = hash.replace(/^#\/?/, '').split('/');
  let value: string | null = null;
  try { value = extra ? decodeURIComponent(extra) : null; } catch { /* битый адрес: открываем раздел без деталей */ }
  return SCREENS.includes(screen as Screen) ? { screen: screen as Screen, extra: value } : { screen: 'today', extra: null };
};

export function useRoute() {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash));
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((to: NavTarget | Screen, replace = false) => {
    const hash = typeof to === 'string' ? `#/${to}` : toHash(to);
    if (hash === location.hash) { setRoute(parseHash(hash)); return; }
    if (replace) { history.replaceState(null, '', hash); setRoute(parseHash(hash)); } else location.hash = hash;
  }, []);
  return { route, go };
}
