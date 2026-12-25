/* Личные записи: только этот браузер, ключ с ID ученика. Нет доступа к хранилищу: живут до перезагрузки */
import { useMemo, useSyncExternalStore } from 'react';

const memory = new Map<string, string>(), listeners = new Set<() => void>();
export const keyOf = (what: string, learnerId: string) => `qadam-next-${what}-${learnerId}`;
const raw = (key: string): string | null => {
  if (memory.has(key)) return memory.get(key)!;
  try { return localStorage.getItem(key); } catch { return null; }
};
export function parse<T>(text: string | null, ok: (v: unknown) => v is T, empty: T): T {
  try { const v: unknown = JSON.parse(text ?? ''); return ok(v) ? v : empty; } catch { return empty; }
}
export const write = (key: string, value: unknown) => {
  const text = JSON.stringify(value);
  try { localStorage.setItem(key, text); memory.delete(key); } catch { memory.set(key, text); }
  listeners.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  listeners.add(f); window.addEventListener('storage', f);
  return () => { listeners.delete(f); window.removeEventListener('storage', f); };
};
/** ok и empty должны быть постоянными: объявлять вне компонента */
export function useStored<T>(key: string, ok: (v: unknown) => v is T, empty: T): [T, (v: T) => void] {
  const text = useSyncExternalStore(subscribe, () => raw(key), () => null);
  return [useMemo(() => parse(text, ok, empty), [text, ok, empty]), (v) => write(key, v)];
}
export const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
export const isText = (v: unknown): v is string => typeof v === 'string';
export const NONE: string[] = [];
