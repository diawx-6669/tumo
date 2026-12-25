/** Одно состояние привязки на все места сайта: подключился в «Профиле» — кнопка на главной сменилась сама */
import { useEffect, useSyncExternalStore } from 'react';
import type { TelegramStatus } from '@shared/contracts';
import { api } from '../api';
import { useApp } from '../context';

let owner = '';
let now: TelegramStatus | null = null;
const listeners = new Set<() => void>();
export const setStatus = (s: TelegramStatus | null) => { now = s; for (const f of listeners) f(); };
export const refresh = async (): Promise<TelegramStatus> => { const who = owner, s = await api.telegram.status(); if (who === owner) setStatus(s); return s; };

export function useTelegram(): TelegramStatus | null {
  const id = useApp().me.dashboard.learner.id;
  const status = useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => now);
  useEffect(() => {
    if (owner !== id) { owner = id; setStatus(null); refresh().catch(() => {}); }
  }, [id]);
  return owner === id ? status : null;
}
/** Вернулся из Telegram на вкладку — статус обновляется */
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && now?.bot) refresh().catch(() => {}); });
