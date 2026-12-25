/* Таймер хранит время старта, а не счётчик: после сворачивания вкладки и перезагрузки остаток честный */
export const WORK = 25 * 60_000, REST = 5 * 60_000;
export type TimerState = { activityId: string; startedAt: number; /** когда поставили на паузу */ pausedAt: number | null };
export const isTimer = (v: unknown): v is TimerState | null => {
  if (v === null) return true;
  const x = v as Partial<TimerState>;
  return typeof v === 'object' && typeof x.activityId === 'string' && Number.isFinite(x.startedAt) && (x.pausedAt === null || Number.isFinite(x.pausedAt));
};
export type Phase = 'work' | 'rest' | 'done';
export function timerAt(s: TimerState, now: number): { phase: Phase; left: number } {
  const gone = Math.max(0, (s.pausedAt ?? now) - s.startedAt);
  if (gone < WORK) return { phase: 'work', left: WORK - gone };
  if (gone < WORK + REST) return { phase: 'rest', left: WORK + REST - gone };
  return { phase: 'done', left: 0 };
}
export const pause = (s: TimerState, now: number): TimerState => (s.pausedAt === null ? { ...s, pausedAt: now } : s);
export const resume = (s: TimerState, now: number): TimerState => (s.pausedAt === null ? s : { ...s, startedAt: s.startedAt + Math.max(0, now - s.pausedAt), pausedAt: null });
export const clockText = (ms: number) => { const s = Math.ceil(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
