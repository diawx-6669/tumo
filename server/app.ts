import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import type {
  ApiError, Center, Dashboard, ErrorCode, Me, ParentEntry, ParentFamily, ProtectReport, SecurityEventType, SecurityInfo, SessionInfo, ShareCreated, ShareInfo, ShareSections, ShareState,
} from '../shared/contracts';
import { AS_OF, loadData } from './data';
import { CATEGORIES, createBotGateway, isTarget } from './bot';
import { buildDashboard, buildParentSummary, friendRef } from './domain';
import { buildCalendar } from './ics';
import { hashPassword, Limiter, parseCookies, randomToken, safeEqual, sha256, verifyPassword } from './security';
import { clearWhatsApp, mountWhatsApp } from './whatsapp/routes';
import { Store, type StoredEvent, type StoredShare } from './store';

const HOUR = 3_600_000;
const SESSION_IDLE = 2 * HOUR;
const SESSION_MAX = 12 * HOUR;
/** «Запомнить меня» */
const REMEMBER = 30 * 24 * HOUR;
const MAX_EVENTS = 50;
const MAX_ACTIVE_SHARES = 10;
const PIN_TRIES = 5;
const STUDENT_COOKIE = 'qadam_sid';
const FAMILY_COOKIE = 'qadam_family';

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400, INVALID_CREDENTIALS: 401, TOO_MANY_ATTEMPTS: 429, UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404,
  WEAK_PASSWORD: 422, LIMIT_REACHED: 409, SHARE_NOT_FOUND: 404, SHARE_EXPIRED: 410, SHARE_REVOKED: 410, SHARE_LOCKED: 423,
  PIN_REQUIRED: 401, PIN_INVALID: 401, INTERNAL: 500,
};
class Fail extends Error {
  constructor(public code: ErrorCode, public extra: Omit<ApiError['error'], 'code'> = {}) { super(code); }
}

const hostOf = (origin: string) => { try { return new URL(origin).host; } catch { return null; } };

type Session = { key: string; learnerId: string; csrf: string; device: string; createdAt: number; seenAt: number; remember?: boolean };
type FamilySession = { key: string; opened: { ref: string; shareId: string; tokenHash: string }[]; seenAt: number };

/** Общее состояние для нескольких копий сервера (Vercel). save отвечает false, если его успел изменить кто-то другой */
export type Remote = { load(): Promise<string | null>; save(text: string): Promise<boolean> };
export type AppOptions = { dataDir: string; stateDir: string; publicDir?: string; now?: () => number; scryptN?: number; remote?: Remote; /** Telegram-бот: служебный ключ и имя. Без ключа маршруты бота закрыты */ bot?: { key?: string; username?: string } };

export async function createApp(opts: AppOptions) {
  const now = opts.now ?? Date.now;
  const scryptN = opts.scryptN ?? 2 ** 15;
  const { study, accounts } = loadData(opts.dataDir);
  const store = new Store(opts.stateDir);
  const userByName = new Map(accounts.map((a) => [a.username, a.learnerId]));

  const sessions = new Map<string, Session>();
  const families = new Map<string, FamilySession>();
  const { remote } = opts;
  // время последнего визита округляем до 10 минут, иначе каждый просмотр был бы записью
  const rough = <T extends { seenAt: number }>(x: T): T => ({ ...x, seenAt: Math.floor(x.seenAt / 600_000) * 600_000 });
  const dump = () => JSON.stringify({ store: store.state, sessions: [...sessions.values()].map(rough), families: [...families.values()].map(rough) });
  const pull = async () => {
    const raw = await remote?.load();
    if (!raw) return;
    const d = JSON.parse(raw) as { store: Store['state']; sessions: Session[]; families: FamilySession[] };
    store.state = d.store;
    sessions.clear(); for (const s of d.sessions) sessions.set(s.key, s);
    families.clear(); for (const f of d.families) families.set(f.key, f);
  };
  await pull();

  /* начальные пароли превращаются в хеши один раз, дальше сервер работает только с ними */
  const fresh = accounts.filter((a) => !store.state.passwords[a.learnerId]);
  await Promise.all(fresh.map(async (a) => { store.state.passwords[a.learnerId] = await hashPassword(a.password, scryptN); }));
  if (fresh.length) store.save();
  if (fresh.length && remote && !(await remote.save(dump()))) await pull();
  for (const a of accounts) a.password = '';
  const decoy = await hashPassword(randomToken(), scryptN);

  const loginByUser = new Limiter(5, 60, now);
  const loginByIp = new Limiter(60, 60, now);
  const openByIp = new Limiter(30, 60, now);
  const passwordChange = new Limiter(5, 60, now);

  const floors = ([2, 3] as const).map((floor) => ({ floor, svg: readFileSync(join(opts.dataDir, `map_floor${floor}.svg`), 'utf8') }));
  const center: Center = { rooms: study.rooms, floors };

  /* ── кабинет с настройками приватности ── */
  const dashboardOf = (learnerId: string): Dashboard => {
    const d = buildDashboard(study, learnerId, AS_OF);
    const mine = store.prefs(learnerId);
    const hidden = new Set(mine.hiddenRequests);
    for (const r of d.requests) r.hidden = hidden.has(r.ref);
    if (mine.showPairToFriends) {
      for (const other of study.learners) {
        const f = d.friends.find((x) => x.ref === friendRef(learnerId, other.id));
        const pair = d.learner.pair;
        if (f && store.prefs(other.id).showPairToFriends && other.pairStart === pair.start && other.pairDays.join() === pair.days.join()) f.meet = pair;
      }
    }
    return d;
  };
  const meOf = (s: Session): Me => ({ csrf: s.csrf, dashboard: dashboardOf(s.learnerId), privacy: { showPairToFriends: store.prefs(s.learnerId).showPairToFriends }, alerts: alertsOf(s).length });

  /* ── журнал безопасности ── */
  const refOf = (s: Session) => sha256(s.key).slice(0, 12);
  /** Пишет только тип, время, устройство и ID ссылки. Сохраняет вызывающий */
  const log = (learnerId: string, type: SecurityEventType, extra: Omit<StoredEvent, 'type' | 'at'> = {}) => {
    const g = store.guard(learnerId);
    g.events = [...g.events, { type, at: now(), ...extra }].slice(-MAX_EVENTS);
  };
  const LOUD = new Set<SecurityEventType>(['new-device', 'login-blocked', 'password', 'share-created', 'share-revoked', 'share-locked', 'protected']);
  const alertsOf = (s: Session) => { const g = store.guard(s.learnerId); return g.events.filter((e) => LOUD.has(e.type) && e.at > g.seenAt && e.session !== refOf(s)); };
  const telegram = createBotGateway({ key: opts.bot?.key, username: opts.bot?.username, seenEvery: remote ? 30 * 60_000 : 60_000, store, now, rooms: study.rooms, dashboard: dashboardOf });

  /* ── сессии ── */
  const dead = (s: Session) => now() - s.seenAt > (s.remember ? REMEMBER : SESSION_IDLE) || now() - s.createdAt > (s.remember ? REMEMBER : SESSION_MAX);
  const sessionsOf = (learnerId: string) => [...sessions.values()].filter((x) => x.learnerId === learnerId && !dead(x));
  const closeOthers = (s: Session) => { const list = sessionsOf(s.learnerId).filter((x) => x.key !== s.key); for (const x of list) sessions.delete(x.key); return list.length; };
  const cookie = (req: Request, res: Response, name: string, value: string, path: string, maxAge: number) =>
    res.append('Set-Cookie', `${name}=${value}; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${req.secure ? '; Secure' : ''}`);
  const sessionOf = (req: Request): Session | null => {
    const raw = parseCookies(req.headers.cookie)[STUDENT_COOKIE];
    const s = raw && sessions.get(sha256(raw));
    if (!s) return null;
    if (dead(s)) { sessions.delete(s.key); return null; }
    s.seenAt = now();
    return s;
  };
  const sweep = () => {
    for (const s of sessions.values()) if (dead(s)) sessions.delete(s.key);
    for (const f of families.values()) if (now() - f.seenAt > SESSION_MAX) families.delete(f.key);
  };
  const student = (req: Request): Session => {
    const s = sessionOf(req);
    if (!s) throw new Fail('UNAUTHENTICATED');
    if (req.method !== 'GET' && !safeEqual(String(req.headers['x-csrf-token'] ?? ''), s.csrf)) throw new Fail('FORBIDDEN');
    return s;
  };
  const deviceOf = (ua = '') => {
    const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '—';
    const br = /Edg\//.test(ua) ? 'Edge' : /YaBrowser/.test(ua) ? 'Yandex' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '—';
    return `${br} · ${os}`;
  };

  /* ── ссылки родителя ── */
  const shareState = (s: StoredShare): ShareState =>
    s.revokedAt ? 'revoked' : s.pinFails >= PIN_TRIES ? 'locked' : s.expiresAt <= now() ? 'expired' : 'active';
  const iso = (t: number) => new Date(t).toISOString();
  const shareInfo = (s: StoredShare): ShareInfo => ({
    id: s.id, label: s.label, sections: s.sections, state: shareState(s), createdAt: iso(s.createdAt), expiresAt: iso(s.expiresAt),
    hasPin: s.pin !== null, openCount: s.openCount, lastOpenedAt: s.lastOpenedAt ? iso(s.lastOpenedAt) : null,
  });
  const ownShare = (learnerId: string, id: unknown) => {
    const s = store.state.shares.find((x) => x.id === id && x.learnerId === learnerId);
    if (!s) throw new Fail('NOT_FOUND');
    return s;
  };
  const revokeAll = (learnerId: string) => {
    const list = store.state.shares.filter((x) => x.learnerId === learnerId && !x.revokedAt && shareState(x) !== 'expired');
    for (const x of list) { clearWhatsApp(store, x.id); x.revokedAt = now(); }
    return list.length;
  };
  const SHARE_REASON = { expired: 'SHARE_EXPIRED', revoked: 'SHARE_REVOKED', locked: 'SHARE_LOCKED' } as const;
  const shareUrl = (req: Request, token: string) => `${req.protocol}://${req.headers.host}/family#${token}`;
  const familyOf = (f: FamilySession): ParentFamily => ({
    children: f.opened.map((o): ParentEntry => {
      const s = store.state.shares.find((x) => x.id === o.shareId);
      if (!s || s.tokenHash !== o.tokenHash) return { ref: o.ref, ok: false, reason: 'SHARE_REVOKED' };
      const state = shareState(s);
      if (state !== 'active') return { ref: o.ref, ok: false, reason: SHARE_REASON[state] };
      return { ref: o.ref, ok: true, expiresAt: iso(s.expiresAt), summary: buildParentSummary(buildDashboard(study, s.learnerId, AS_OF), s.sections) };
    }),
  });
  const familySession = (req: Request): FamilySession | null => {
    const raw = parseCookies(req.headers.cookie)[FAMILY_COOKIE];
    const f = raw ? families.get(sha256(raw)) : undefined;
    if (!f || now() - f.seenAt > SESSION_MAX) return null;
    f.seenAt = now();
    return f;
  };

  /* ── проверка входных данных ── */
  const body = (req: Request): Record<string, unknown> => {
    if (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body)) throw new Fail('BAD_REQUEST');
    return req.body as Record<string, unknown>;
  };
  const text = (v: unknown, max: number): string => {
    if (typeof v !== 'string' || !v || v.length > max) throw new Fail('BAD_REQUEST');
    return v;
  };
  const bool = (v: unknown): boolean => { if (typeof v !== 'boolean') throw new Fail('BAD_REQUEST'); return v; };
  const sectionsOf = (v: unknown): ShareSections => {
    if (typeof v !== 'object' || v === null) throw new Fail('BAD_REQUEST');
    const o = v as Record<string, unknown>;
    return { progress: bool(o.progress), attendance: bool(o.attendance), schedule: bool(o.schedule), coach: bool(o.coach) };
  };
  const nonEmpty = (s: ShareSections) => { if (!Object.values(s).some(Boolean)) throw new Fail('BAD_REQUEST'); return s; };
  const labelOf = (v: unknown) => text(typeof v === 'string' ? v.trim() : v, 40);
  const hoursOf = (v: unknown) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 1 || v > 720) throw new Fail('BAD_REQUEST');
    return v;
  };

  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY) app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy':
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
    });
    if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });

  const api = express.Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET') {
      const site = req.headers['sec-fetch-site'];
      const origin = req.headers.origin;
      // сравниваем только хост: за HTTPS-прокси сервер видит http, а браузер присылает https
      const foreign = (site && site !== 'same-origin' && site !== 'none') || (origin && hostOf(origin) !== req.headers.host);
      if (foreign) throw new Fail('FORBIDDEN');
    }
    next();
  });
  api.use('/whatsapp/webhook', express.raw({ type: 'application/json', limit: '256kb', inflate: false }));
  api.use(express.json({ limit: '10kb' }));
  if (remote) {
    let queue = Promise.resolve();
    // запросы одной копии идут по очереди: прочитать общее состояние, ответить, записать до отправки ответа
    api.use(async (req, res, next) => {
      const turn = queue;
      let release!: () => void;
      queue = new Promise((r) => { release = r; });
      await turn;
      let before: string | undefined;
      const end = res.end.bind(res) as (...a: unknown[]) => Response;
      res.end = ((...args: unknown[]) => {
        void (async () => {
          try {
            const after = dump();
            const saved = before === undefined || after === before || (await remote.save(after));
            if (saved || req.method === 'GET') return void end(...args);
            // shortcut: при одновременной записи из двух копий просим повторить, при большой нагрузке нужна база
            for (const h of ['Set-Cookie', 'Content-Length', 'ETag']) res.removeHeader(h);
            res.statusCode = STATUS.INTERNAL;
            end(JSON.stringify({ error: { code: 'INTERNAL' } } satisfies ApiError));
          } finally { release(); }
        })();
        return res;
      }) as typeof res.end;
      await pull();
      before = dump();
      res.locals.waCheckpoint = async () => {
        // Only send after committing delivery slots through the existing ETag check.
        const planned = dump();
        before = planned;
        return remote.save(planned);
      };
      next();
    });
  }

  mountWhatsApp(api, { store, now, active: s => shareState(s) === 'active', family: familySession });
  api.use('/bot/v1', telegram.router);

  api.post('/login', async (req, res) => {
    const b = body(req);
    const username = text(b.username, 80).trim().toLowerCase();
    const password = text(b.password, 200);
    const remember = b.remember === undefined ? false : bool(b.remember);
    const ip = req.ip ?? '';
    const key = `${username}|${ip}`;
    const wait = Math.max(loginByUser.retryAfter(key), loginByIp.retryAfter(ip));
    if (wait) throw new Fail('TOO_MANY_ATTEMPTS', { retryAfterSec: wait });
    const learnerId = userByName.get(username);
    // для неизвестного логина считаем такой же хеш: по времени ответа логины не перебрать
    const ok = await verifyPassword(password, (learnerId && store.state.passwords[learnerId]) || decoy);
    if (!learnerId || !ok) {
      loginByUser.fail(key);
      loginByIp.fail(ip);
      const locked = loginByUser.retryAfter(key);
      if (locked && learnerId) { log(learnerId, 'login-blocked'); store.save(); }
      throw locked ? new Fail('TOO_MANY_ATTEMPTS', { retryAfterSec: locked }) : new Fail('INVALID_CREDENTIALS');
    }
    loginByUser.clear(key);
    sweep();
    const old = sessionOf(req);
    if (old) sessions.delete(old.key);
    const sid = randomToken();
    const s: Session = { key: sha256(sid), learnerId, csrf: randomToken(24), device: deviceOf(req.headers['user-agent']), createdAt: now(), seenAt: now(), ...(remember ? { remember } : {}) };
    sessions.set(s.key, s);
    const g = store.guard(learnerId);
    log(learnerId, g.devices.length && !g.devices.includes(s.device) ? 'new-device' : 'login', { device: s.device, session: refOf(s) });
    g.devices = [...new Set([...g.devices, s.device])].slice(-20);
    store.save();
    cookie(req, res, STUDENT_COOKIE, sid, '/api', (remember ? REMEMBER : SESSION_MAX) / 1000);
    res.json(meOf(s));
  });
  api.post('/logout', (req, res) => {
    const s = student(req);
    sessions.delete(s.key);
    cookie(req, res, STUDENT_COOKIE, '', '/api', 0);
    res.json({ ok: true });
  });
  api.get('/me', (req, res) => { res.json(meOf(student(req))); });

  api.post('/password', async (req, res) => {
    const s = student(req);
    const b = body(req);
    const current = text(b.current, 200);
    const next = text(b.next, 200);
    const wait = passwordChange.retryAfter(s.learnerId);
    if (wait) throw new Fail('TOO_MANY_ATTEMPTS', { retryAfterSec: wait });
    if (!(await verifyPassword(current, store.state.passwords[s.learnerId]!))) { passwordChange.fail(s.learnerId); throw new Fail('INVALID_CREDENTIALS'); }
    const username = accounts.find((a) => a.learnerId === s.learnerId)!.username;
    if (next.length < 8 || new Set(next).size < 4 || next === current || next.toLowerCase().includes(username.split('.')[0]!)) throw new Fail('WEAK_PASSWORD');
    store.state.passwords[s.learnerId] = await hashPassword(next, scryptN);
    store.guard(s.learnerId).passwordChangedAt = now();
    log(s.learnerId, 'password', { device: s.device, session: refOf(s) });
    store.save();
    passwordChange.clear(s.learnerId);
    closeOthers(s);
    telegram.unlink(s.learnerId); // пароль меняют, когда доступ мог получить чужой: Telegram подключается заново
    res.json({ ok: true });
  });
  const sessionList = (s: Session): SessionInfo[] => sessionsOf(s.learnerId)
    .sort((a, b) => b.seenAt - a.seenAt)
    .map((x) => ({ ref: refOf(x), current: x.key === s.key, device: x.device, createdAt: iso(x.createdAt), lastSeenAt: iso(x.seenAt) }));
  api.get('/sessions', (req, res) => { res.json(sessionList(student(req))); });
  api.delete('/sessions/others', (req, res) => {
    const s = student(req);
    if (closeOthers(s)) { log(s.learnerId, 'session-closed', { device: s.device, session: refOf(s) }); store.save(); }
    res.json({ ok: true });
  });
  api.delete('/sessions/:ref', (req, res) => {
    const s = student(req);
    const x = sessionsOf(s.learnerId).find((o) => refOf(o) === req.params.ref);
    if (!x) throw new Fail('NOT_FOUND');
    sessions.delete(x.key);
    log(s.learnerId, 'session-closed', { device: s.device, session: refOf(s) });
    store.save();
    res.json({ ok: true });
  });

  /* центр безопасности */
  api.get('/security', (req, res) => {
    const s = student(req);
    const g = store.guard(s.learnerId);
    const mine = store.state.shares.filter((x) => x.learnerId === s.learnerId);
    const active = mine.filter((x) => shareState(x) === 'active');
    const fresh = new Set(alertsOf(s));
    const before = g.events.filter((e) => (e.type === 'login' || e.type === 'new-device') && e.session !== refOf(s)).at(-1);
    res.json({
      passwordChangedAt: g.passwordChangedAt ? iso(g.passwordChangedAt) : null,
      previousLogin: before ? { at: iso(before.at), device: before.device ?? '—' } : null,
      sessions: sessionList(s),
      shares: { active: active.length, withoutPin: active.filter((x) => !x.pin).length },
      telegramLinked: telegram.status(s.learnerId).linkedAt !== null,
      events: [...g.events].reverse().map((e) => ({ type: e.type, at: iso(e.at), device: e.device ?? null, label: mine.find((x) => x.id === e.shareId)?.label ?? null, fresh: fresh.has(e) })),
    } satisfies SecurityInfo);
  });
  api.post('/security/seen', (req, res) => {
    store.guard(student(req).learnerId).seenAt = now();
    store.save();
    res.json({ ok: true });
  });
  /** Экстренная защита: личность подтверждаем паролем, учебные данные не трогаем */
  api.post('/security/protect', async (req, res) => {
    const s = student(req);
    const password = text(body(req).password, 200);
    const wait = passwordChange.retryAfter(s.learnerId);
    if (wait) throw new Fail('TOO_MANY_ATTEMPTS', { retryAfterSec: wait });
    if (!(await verifyPassword(password, store.state.passwords[s.learnerId]!))) { passwordChange.fail(s.learnerId); throw new Fail('INVALID_CREDENTIALS'); }
    passwordChange.clear(s.learnerId);
    const report: ProtectReport = { sessions: closeOthers(s), shares: revokeAll(s.learnerId), telegram: telegram.status(s.learnerId).linkedAt !== null };
    telegram.unlink(s.learnerId);
    log(s.learnerId, 'protected', { device: s.device, session: refOf(s) });
    store.save();
    res.json(report);
  });
  api.patch('/privacy', (req, res) => {
    const s = student(req);
    store.prefs(s.learnerId).showPairToFriends = bool(body(req).showPairToFriends);
    store.save();
    res.json({ ok: true });
  });
  api.patch('/requests/:ref', (req, res) => {
    const s = student(req);
    const hidden = bool(body(req).hidden);
    const ref = req.params.ref;
    if (!dashboardOf(s.learnerId).requests.some((r) => r.ref === ref)) throw new Fail('NOT_FOUND');
    const p = store.prefs(s.learnerId);
    p.hiddenRequests = p.hiddenRequests.filter((r) => r !== ref);
    if (hidden) p.hiddenRequests.push(ref);
    store.save();
    res.json({ ok: true });
  });
  /* Telegram */
  api.get('/telegram', (req, res) => { res.json(telegram.status(student(req).learnerId)); });
  api.post('/telegram/link', (req, res) => {
    const s = student(req);
    const { target } = body(req);
    if (target !== undefined && target !== null && !isTarget(target)) throw new Fail('BAD_REQUEST');
    const link = telegram.issue(s.learnerId, isTarget(target) ? target : null);
    if (!link) throw new Fail('TOO_MANY_ATTEMPTS', { retryAfterSec: 30 });
    res.status(201).json(link);
  });
  api.patch('/telegram', (req, res) => {
    const s = student(req);
    const patch = body(req);
    for (const [k, v] of Object.entries(patch)) { if (!(CATEGORIES as string[]).includes(k)) throw new Fail('BAD_REQUEST'); bool(v); }
    telegram.setNotify(s.learnerId, patch as Record<string, boolean>);
    res.json(telegram.status(s.learnerId));
  });
  api.delete('/telegram', (req, res) => { const s = student(req); telegram.unlink(s.learnerId); res.json(telegram.status(s.learnerId)); });
  api.post('/telegram/take', (req, res) => { res.json(telegram.take(student(req).learnerId)); });
  api.get('/telegram/take/:id', (req, res) => { res.json(telegram.taken(student(req).learnerId, req.params.id)); });
  api.get('/center', (req, res) => { student(req); res.json(center); });
  api.get('/schedule.ics', (req, res) => {
    const s = student(req);
    res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="tumo-qadam.ics"' });
    res.send(buildCalendar(dashboardOf(s.learnerId), study.rooms, now()));
  });

  /* ссылки */
  api.get('/shares', (req, res) => {
    const s = student(req);
    res.json(store.state.shares.filter((x) => x.learnerId === s.learnerId).sort((a, b) => b.createdAt - a.createdAt).map(shareInfo));
  });
  api.post('/shares/preview', (req, res) => {
    const s = student(req);
    res.json(buildParentSummary(buildDashboard(study, s.learnerId, AS_OF), sectionsOf(body(req).sections)));
  });
  api.post('/shares', async (req, res) => {
    const s = student(req);
    const b = body(req);
    const label = labelOf(b.label), sections = nonEmpty(sectionsOf(b.sections)), hours = hoursOf(b.hours);
    if (b.pin !== null && b.pin !== undefined && !(typeof b.pin === 'string' && /^\d{4}$/.test(b.pin))) throw new Fail('BAD_REQUEST');
    if (store.state.shares.filter((x) => x.learnerId === s.learnerId && shareState(x) === 'active').length >= MAX_ACTIVE_SHARES) throw new Fail('LIMIT_REACHED');
    const token = randomToken();
    const share: StoredShare = {
      id: randomToken(9), learnerId: s.learnerId, label, sections, tokenHash: sha256(token), retiredHashes: [],
      pin: b.pin ? await hashPassword(b.pin as string, scryptN) : null, pinFails: 0,
      createdAt: now(), expiresAt: now() + hours * HOUR, revokedAt: null, openCount: 0, lastOpenedAt: null,
    };
    store.state.shares.push(share);
    log(s.learnerId, 'share-created', { shareId: share.id, device: s.device, session: refOf(s) });
    store.save();
    res.status(201).json({ share: shareInfo(share), url: shareUrl(req, token) } satisfies ShareCreated);
  });
  api.patch('/shares/:id', (req, res) => {
    const s = student(req);
    const share = ownShare(s.learnerId, req.params.id);
    const b = body(req);
    if (shareState(share) === 'revoked') throw new Fail('SHARE_REVOKED');
    const label = b.label === undefined ? share.label : labelOf(b.label);
    const sections = b.sections === undefined ? share.sections : nonEmpty(sectionsOf(b.sections));
    const expiresAt = b.hours === undefined ? share.expiresAt : now() + hoursOf(b.hours) * HOUR;
    if (shareState(share) !== 'active' || (!sections.progress && !sections.attendance)) clearWhatsApp(store, share.id);
    Object.assign(share, { label, sections, expiresAt });
    store.save();
    res.json(shareInfo(share));
  });
  api.post('/shares/:id/rotate', (req, res) => {
    const s = student(req);
    const share = ownShare(s.learnerId, req.params.id);
    if (shareState(share) === 'revoked') throw new Fail('SHARE_REVOKED');
    const token = randomToken();
    clearWhatsApp(store, share.id);
    share.retiredHashes.push(share.tokenHash);
    Object.assign(share, { tokenHash: sha256(token), pinFails: 0 });
    log(s.learnerId, 'share-rotated', { shareId: share.id, device: s.device, session: refOf(s) });
    store.save();
    res.json({ share: shareInfo(share), url: shareUrl(req, token) } satisfies ShareCreated);
  });
  api.delete('/shares', (req, res) => {
    const s = student(req);
    if (revokeAll(s.learnerId)) log(s.learnerId, 'share-revoked', { device: s.device, session: refOf(s) });
    store.save();
    res.json({ ok: true });
  });
  api.delete('/shares/:id', (req, res) => {
    const s = student(req);
    const share = ownShare(s.learnerId, req.params.id);
    clearWhatsApp(store, share.id);
    if (!share.revokedAt) { share.revokedAt = now(); log(s.learnerId, 'share-revoked', { shareId: share.id, device: s.device, session: refOf(s) }); }
    store.save();
    res.json(shareInfo(share));
  });

  /* родитель */
  api.post('/parent/open', async (req, res) => {
    const b = body(req);
    const ip = req.ip ?? '';
    const wait = openByIp.retryAfter(ip);
    if (wait) throw new Fail('TOO_MANY_ATTEMPTS', { retryAfterSec: wait });
    const tokenHash = sha256(text(b.token, 200));
    const share = store.state.shares.find((x) => x.tokenHash === tokenHash);
    if (!share) {
      if (store.state.shares.some((x) => x.retiredHashes.includes(tokenHash))) throw new Fail('SHARE_REVOKED');
      openByIp.fail(ip);
      throw new Fail('SHARE_NOT_FOUND');
    }
    const state = shareState(share);
    if (state !== 'active') throw new Fail(SHARE_REASON[state]);
    const existing = familySession(req);
    const already = existing?.opened.some((o) => o.shareId === share.id && o.tokenHash === tokenHash);
    if (share.pin && !already) {
      if (b.pin === undefined || b.pin === null || b.pin === '') throw new Fail('PIN_REQUIRED');
      const pin = text(b.pin, 10);
      share.pinFails += 1; // засчитываем до проверки: параллельные запросы не дадут лишних попыток
      if (!(await verifyPassword(pin, share.pin))) {
        if (share.pinFails >= PIN_TRIES) clearWhatsApp(store, share.id);
        if (share.pinFails === PIN_TRIES) log(share.learnerId, 'share-locked', { shareId: share.id });
        store.save();
        throw share.pinFails >= PIN_TRIES ? new Fail('SHARE_LOCKED') : new Fail('PIN_INVALID', { attemptsLeft: PIN_TRIES - share.pinFails });
      }
      share.pinFails = 0;
    }
    share.openCount += 1;
    if (!already) log(share.learnerId, 'share-opened', { shareId: share.id, device: deviceOf(req.headers['user-agent']) });
    share.lastOpenedAt = now();
    store.save();
    let family = existing;
    if (!family) {
      sweep();
      const sid = randomToken();
      family = { key: sha256(sid), opened: [], seenAt: now() };
      families.set(family.key, family);
      cookie(req, res, FAMILY_COOKIE, sid, '/api/parent', SESSION_MAX / 1000);
    }
    family.opened = [...family.opened.filter((o) => o.shareId !== share.id), { ref: randomToken(9), shareId: share.id, tokenHash }].slice(-8);
    res.json(familyOf(family));
  });
  api.get('/parent/summary', (req, res) => {
    const f = familySession(req);
    if (!f) throw new Fail('UNAUTHENTICATED');
    res.json(familyOf(f));
  });
  api.delete('/parent/children/:ref', (req, res) => {
    const f = familySession(req);
    if (!f) throw new Fail('UNAUTHENTICATED');
    f.opened = f.opened.filter((o) => o.ref !== req.params.ref);
    res.json(familyOf(f));
  });
  api.use(() => { throw new Fail('NOT_FOUND'); });
  api.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const badJson = err instanceof SyntaxError || (err as { type?: string })?.type?.startsWith('entity');
    const f = err instanceof Fail ? err : new Fail(badJson ? 'BAD_REQUEST' : 'INTERNAL');
    // в журнал попадает только тип ошибки: без адресов, тел запросов и токенов
    if (f.code === 'INTERNAL') console.error('[qadam] внутренняя ошибка:', err instanceof Error ? err.stack : 'unknown');
    if (f.extra.retryAfterSec) res.set('Retry-After', String(f.extra.retryAfterSec));
    res.status(STATUS[f.code]).json({ error: { code: f.code, ...f.extra } } satisfies ApiError);
  });
  app.use('/api', api);

  if (opts.publicDir) {
    const pub = opts.publicDir;
    app.use('/assets', express.static(join(pub, 'assets'), { immutable: true, maxAge: '1y', index: false, fallthrough: false }));
    // не sendFile: его метка это размер и дата, на Vercel они у всех сборок одинаковые, и браузер оставался на старой версии. send считает метку от содержимого
    app.get(['/', '/family'], async (_req, res) => { res.set('Cache-Control', 'no-cache').type('html').send(await readFile(join(pub, 'index.html'), 'utf8')); });
    app.get(['/icon.svg', '/apple-touch-icon.png', '/manifest.webmanifest'], (req, res) => { res.sendFile(req.path.slice(1), { root: pub }); });
  }
  app.use((_req, res) => { res.status(404).type('txt').send('404'); });
  app.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => { res.status(404).type('txt').send('404'); });
  return app;
}
