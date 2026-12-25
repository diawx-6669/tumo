import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { ActivityState, AttendanceStatus } from '@shared/contracts';
import { activityLabel, attendanceLabel, useLang, useT } from '../i18n';

const PATHS = {
  today: 'M4 11.5 12 4l8 7.5V20h-5.5v-5h-5v5H4z', path: 'M4 20h4v-4h4v-4h4V8h4V4', calendar: 'M5 6h14v14H5zM5 10.5h14M9 3.5V8M15 3.5V8',
  family: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 20c0-3.5 2.5-6 5.5-6s5.5 2.5 5.5 6M17 13a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6zM16 15.6c3-.4 5.500 1.400 5.500 4.400', more: 'M5 12h.01M12 12h.01M19 12h.01',
  map: 'M12 21s-7-6.200-7-11.500a7 7 0 0 1 14 0C19 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z', chart: 'M5 20V11M12 20V5M19 20v-6', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20.500c.500-4 3.800-6.500 8-6.500s7.500 2.500 8 6.500',
  users: 'M9 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c.400-3.500 3-5.500 6.500-5.500s6.100 2 6.500 5.500M16 5a3.500 3.500 0 0 1 0 6.500M18 14.800c2 .700 3.300 2.500 3.500 5.200',
  check: 'M5 12.500 10 17.500 19.500 7', cross: 'M6 6l12 12M18 6 6 18', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5.500l3.500 2', redo: 'M4.500 12a7.500 7.500 0 1 0 2.300-5.400M4.500 4v4.500H9', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  circle: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', alert: 'M12 4 2.800 20h18.400zM12 10v4.500M12 17.300h.01', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.500M12 7.700h.01', copy: 'M9 9h11v11H9zM15 5.500V4H4v11h1.500', link: 'M10 14a4 4 0 0 0 6 .400l3-3a4 4 0 0 0-5.700-5.700L12 7M14 10a4 4 0 0 0-6-.400l-3 3a4 4 0 0 0 5.700 5.700L12 17',
  eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', trash: 'M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13', plus: 'M12 5v14M5 12h14', logout: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9.500', chat: 'M4 5h16v11.500H11L6.500 20.500V16.500H4z',
  down: 'M6 9.500 12 15.500 18 9.500', left: 'M14.500 6 8.500 12l6 6', right: 'M9.500 6l6 6-6 6', download: 'M12 4v11M7 10.500 12 15.500 17 10.500M5 20h14', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', send: 'M4 12 20 4l-5 16-3.500-6.500z', phone: 'M7 3h10v18H7zM11 18h2', key: 'M8 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 11h9M18 11v3.500', shield: 'M12 3.500 5 6v6c0 4.300 3 7.300 7 8.500 4-1.200 7-4.200 7-8.500V6z', edit: 'M5 19l1-4L16 5l3 3L9 18z',
} as const;
export type IconName = keyof typeof PATHS;
/** Иконка всегда рядом с текстом, поэтому скрыта от скринридера */
export const Icon = ({ name, className = '' }: { name: IconName; className?: string }) => (
  <svg className={`icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);

/** Та же иконка как маска: для значка у заголовка, который рисует CSS */
export const iconMask = (name: IconName) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${PATHS[name]}"/></svg>`)}")`;

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'main' | 'lime' | 'quiet' | 'bad' | 'plain'; icon?: IconName; wide?: boolean; busy?: boolean };
export const Button = ({ variant = 'plain', icon, wide, busy, className = '', children, disabled, ...rest }: ButtonProps) => (
  <button type="button" {...rest} disabled={disabled || busy} aria-busy={busy || undefined} className={`btn ${variant === 'plain' ? '' : `btn--${variant}`} ${wide ? 'btn--wide' : ''} ${className}`}>
    {icon && <Icon name={icon} />}{children}
  </button>
);

export type Tone = 'ok' | 'wait' | 'bad' | 'none';
export const Chip = ({ tone = 'none', icon, children }: { tone?: Tone; icon?: IconName; children: ReactNode }) => <span className={`chip chip--${tone}`}>{icon && <Icon name={icon} />}{children}</span>;

const ACTIVITY_CHIP: Record<ActivityState, [Tone, IconName]> = { done: ['ok', 'check'], pending: ['wait', 'clock'], rework: ['bad', 'redo'], blocked: ['bad', 'lock'], todo: ['none', 'circle'] };
export const ActivityChip = ({ state }: { state: ActivityState }) => { const lang = useLang(); const [tone, icon] = ACTIVITY_CHIP[state]; return <Chip tone={tone} icon={icon}>{activityLabel(state, lang)}</Chip>; };
const ATTENDANCE_CHIP: Record<AttendanceStatus, [Tone, IconName]> = { present: ['ok', 'check'], late: ['wait', 'clock'], absent: ['bad', 'cross'], excused: ['none', 'info'] };
export const AttendanceChip = ({ status }: { status: AttendanceStatus }) => { const lang = useLang(); const [tone, icon] = ATTENDANCE_CHIP[status]; return <Chip tone={tone} icon={icon}>{attendanceLabel(status, lang)}</Chip>; };

export const Note = ({ tone = 'none', icon = tone === 'ok' ? 'check' : tone === 'none' ? 'info' : 'alert', title, children, role }: { tone?: Tone; icon?: IconName; title?: ReactNode; children?: ReactNode; role?: 'alert' | 'status' }) => (
  <div className={`note note--${tone}`} role={role}><Icon name={icon} /><div>{title && <b>{title}</b>}{children && <div>{children}</div>}</div></div>
);

export const Switch = ({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) => (
  <label className="switch"><input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><b>{label}</b>{hint && <small>{hint}</small>}</label>
);

/** Модальное окно на <dialog>: фокус внутри, Esc и клик по фону закрывают */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useT();
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} className="dialog" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog__head"><h2>{title}</h2><Button variant="quiet" icon="cross" onClick={onClose}><span className="vh">{t('Закрыть', 'Жабу')}</span></Button></div>
      <div className="dialog__body">{children}</div>
    </dialog>
  );
}

let pushToast: (s: string) => void = () => {};
/** Короткое подтверждение внизу экрана: toast('Ссылка скопирована') */
export const toast = (s: string) => pushToast(s);
export function Toasts() {
  const [msg, setMsg] = useState('');
  useEffect(() => {
    let timer = 0;
    pushToast = (s) => { setMsg(s); window.clearTimeout(timer); timer = window.setTimeout(() => setMsg(''), 3200); };
    return () => window.clearTimeout(timer);
  }, []);
  return <div role="status" aria-live="polite">{msg && <div className="toast">{msg}</div>}</div>;
}

/** Настоящее копирование с запасным путём для старых браузеров. true — текст действительно в буфере */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* нет разрешения или не https */ }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.cssText = 'position:fixed;opacity:0';
  (document.querySelector('dialog[open]') ?? document.body).append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok;
}
