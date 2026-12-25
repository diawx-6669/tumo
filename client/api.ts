import type {
  ApiError, Center, ErrorCode, Me, ParentFamily, ParentSummary, ProtectReport, SecurityInfo, SessionInfo, ShareCreate, ShareCreated, ShareInfo, SharePatch, ShareSections,
  TelegramCategory, TelegramLink, TelegramStatus, TelegramTake,
} from '@shared/contracts';

/** Любая неудача запроса. Текст для человека: errorText(e, lang) из client/i18n */
export class ApiFail extends Error {
  constructor(public code: ErrorCode, public retryAfterSec?: number, public attemptsLeft?: number) { super(code); }
}

let csrf = '';
/** Вызывается, когда сессия закончилась: приложение возвращает на вход */
export const onSessionLost: { handler: (() => void) | null } = { handler: null };

async function call<R>(method: string, path: string, body?: unknown): Promise<R> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, credentials: 'same-origin',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(method === 'GET' ? {} : { 'X-CSRF-Token': csrf }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiFail('INTERNAL');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = (data as ApiError | null)?.error;
    if (e?.code === 'UNAUTHENTICATED' && !path.startsWith('/parent') && path !== '/me') onSessionLost.handler?.();
    throw new ApiFail(e?.code ?? 'INTERNAL', e?.retryAfterSec, e?.attemptsLeft);
  }
  return data as R;
}
const keepCsrf = (me: Me) => { csrf = me.csrf; return me; };
const id = encodeURIComponent;

export const api = {
  login: (username: string, password: string, remember = false) => call<Me>('POST', '/login', { username, password, remember }).then(keepCsrf),
  logout: () => call<{ ok: true }>('POST', '/logout'),
  me: () => call<Me>('GET', '/me').then(keepCsrf),
  changePassword: (current: string, next: string) => call<{ ok: true }>('POST', '/password', { current, next }),
  sessions: () => call<SessionInfo[]>('GET', '/sessions'),
  closeOtherSessions: () => call<{ ok: true }>('DELETE', '/sessions/others'),
  closeSession: (ref: string) => call<{ ok: true }>('DELETE', `/sessions/${id(ref)}`),
  security: {
    get: () => call<SecurityInfo>('GET', '/security'),
    seen: () => call<{ ok: true }>('POST', '/security/seen'),
    protect: (password: string) => call<ProtectReport>('POST', '/security/protect', { password }),
  },
  setPrivacy: (showPairToFriends: boolean) => call<{ ok: true }>('PATCH', '/privacy', { showPairToFriends }),
  hideRequest: (ref: string, hidden: boolean) => call<{ ok: true }>('PATCH', `/requests/${id(ref)}`, { hidden }),
  telegram: {
    status: () => call<TelegramStatus>('GET', '/telegram'),
    link: (target: string | null) => call<TelegramLink>('POST', '/telegram/link', { target }),
    notify: (patch: Partial<Record<TelegramCategory, boolean>>) => call<TelegramStatus>('PATCH', '/telegram', patch),
    unlink: () => call<TelegramStatus>('DELETE', '/telegram'),
    take: () => call<TelegramTake>('POST', '/telegram/take'),
    taken: (id: string) => call<TelegramTake>('GET', `/telegram/take/${id}`),
  },
  center: () => call<Center>('GET', '/center'),
  shares: {
    list: () => call<ShareInfo[]>('GET', '/shares'),
    preview: (sections: ShareSections) => call<ParentSummary>('POST', '/shares/preview', { sections }),
    create: (body: ShareCreate) => call<ShareCreated>('POST', '/shares', body),
    update: (shareId: string, patch: SharePatch) => call<ShareInfo>('PATCH', `/shares/${id(shareId)}`, patch),
    rotate: (shareId: string) => call<ShareCreated>('POST', `/shares/${id(shareId)}/rotate`),
    revokeAll: () => call<{ ok: true }>('DELETE', '/shares'),
    revoke: (shareId: string) => call<ShareInfo>('DELETE', `/shares/${id(shareId)}`),
  },
  parent: {
    open: (token: string, pin?: string) => call<ParentFamily>('POST', '/parent/open', pin ? { token, pin } : { token }),
    summary: () => call<ParentFamily>('GET', '/parent/summary'),
    forget: (ref: string) => call<ParentFamily>('DELETE', `/parent/children/${id(ref)}`),
  },
};
