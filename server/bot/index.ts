/** Связь с Telegram-ботом. Токена бота здесь нет: бот сам ходит на сайт со служебным ключом. Контракт: telegram-bot/INTEGRATION.md */
import { randomInt } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { Dashboard, Room, TelegramCategory, TelegramLink, TelegramStatus, TelegramTake } from '../../shared/contracts';
import { Limiter, randomToken, safeEqual, sha256 } from '../security';
import type { Store, TelegramState } from '../store';
import { botView } from './adapter';

export const CATEGORIES: TelegramCategory[] = ['today', 'hour', 'freeze', 'feedback', 'award', 'prerequisites', 'weekly'];
const CODE_TTL = 5 * 60_000;
const TAKE_TTL = 60_000;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Куда бот откроется после привязки. Только из этого списка, данных ученика здесь нет */
const TARGET = /^(home|schedule|attendance|risk|workshops|step|map_[A-Za-z0-9]{1,8}|task_[A-Z0-9]{2,6}-\d{2})$/;
export const isTarget = (v: unknown): v is string => typeof v === 'string' && TARGET.test(v);

/** seenEvery: как часто записывать, что бот на связи. На Vercel каждая запись стоит обращения к хранилищу */
type Deps = { key: string | undefined; username?: string; seenEvery: number; store: Store; now: () => number; rooms: Room[]; dashboard: (learnerId: string) => Dashboard };

/** Настройки бота на Vercel. Там их завели строчными буквами, а Linux различает регистр: читаем оба написания */
export const botEnv = (env: Record<string, string | undefined>) => ({
  key: (env.API_SERVICE_KEY || env.api_service_key)?.trim() || undefined,
  username: (env.TELEGRAM_BOT_USERNAME || env.telegram_bot_username)?.trim().replace(/^@/, '') || undefined,
});

const EMPTY: TelegramState = { bot: null, links: [], codes: [], outbox: [] };

export function createBotGateway({ key, username, seenEvery, store, now, rooms, dashboard }: Deps) {
  const byUser = new Limiter(5, 60, now), all = new Limiter(100, 60, now), issueBy = new Limiter(10, 30, now);
  // чтение не создаёт запись: иначе каждый просмотр страницы менял бы общее состояние
  const read = (): TelegramState => store.state.telegram ?? EMPTY;
  const write = (): TelegramState => (store.state.telegram ??= { bot: null, links: [], codes: [], outbox: [] });
  const save = () => store.save();

  const linkOf = (learnerId: string) => read().links.find((l) => l.learnerId === learnerId);
  const botName = () => username ?? read().bot?.username ?? null;
  const online = () => { const b = read().bot; return !!b && now() - b.seenAt < seenEvery + 60_000; };

  const drop = (keep: (l: TelegramState['links'][number]) => boolean) => {
    const s = write(), gone = new Set(s.links.filter((l) => !keep(l)).map((l) => l.subjectHash));
    s.links = s.links.filter(keep);
    s.outbox = s.outbox.filter((o) => !gone.has(o.subjectHash));
  };
  const unlink = (learnerId: string) => {
    if (!linkOf(learnerId) && !read().codes.some((c) => c.learnerId === learnerId)) return;
    drop((l) => l.learnerId !== learnerId);
    write().codes = read().codes.filter((c) => c.learnerId !== learnerId);
    save();
  };
  const status = (learnerId: string): TelegramStatus => {
    const link = linkOf(learnerId);
    return { bot: botName(), online: online(), linkedAt: link ? new Date(link.createdAt).toISOString() : null, notify: link ? CATEGORIES.filter((c) => link.notify.includes(c)) : [] };
  };
  /** Ссылка и код — два входа в одну одноразовую запись. Возвращает null, если просят слишком часто */
  const issue = (learnerId: string, target: string | null): TelegramLink | null => {
    if (issueBy.retryAfter(learnerId)) return null;
    issueBy.fail(learnerId);
    const raw = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    const code = `${raw.slice(0, 4)}-${raw.slice(4)}`, token = randomToken(), expiresAt = now() + CODE_TTL, s = write();
    s.codes = s.codes.filter((c) => c.learnerId !== learnerId && c.expiresAt > now());
    s.codes.push({ learnerId, hashes: [sha256(code), sha256(token)], expiresAt, target });
    save();
    const bot = botName();
    return {
      code, expiresAt: new Date(expiresAt).toISOString(),
      url: bot && `https://t.me/${bot}?start=${token}`,
      webUrl: bot && `https://web.telegram.org/k/#?tgaddr=${encodeURIComponent(`tg://resolve?domain=${bot}&start=${token}`)}`,
    };
  };
  const setNotify = (learnerId: string, patch: Partial<Record<TelegramCategory, boolean>>) => {
    const link = write().links.find((l) => l.learnerId === learnerId);
    if (!link) return;
    link.notify = CATEGORIES.filter((c) => patch[c] ?? link.notify.includes(c));
    save();
  };
  /** «Взять с собой»: ставим в очередь, отправляет бот. Повторное нажатие возвращает ту же отправку */
  const take = (learnerId: string): TelegramTake => {
    const link = linkOf(learnerId);
    if (!link) return { id: null, state: 'unlinked' };
    if (!online()) return { id: null, state: 'offline' };
    const s = write();
    s.outbox = s.outbox.filter((o) => now() - o.createdAt < 10 * TAKE_TTL);
    const recent = s.outbox.find((o) => o.subjectHash === link.subjectHash && o.state !== 'failed' && now() - o.createdAt < 15_000);
    if (recent) return { id: recent.id, state: recent.state };
    const item = { id: randomToken(9), subjectHash: link.subjectHash, state: 'queued' as const, createdAt: now() };
    s.outbox.push(item);
    save();
    return { id: item.id, state: 'queued' };
  };
  const taken = (learnerId: string, id: string): TelegramTake => {
    const link = linkOf(learnerId), item = read().outbox.find((o) => o.id === id && o.subjectHash === link?.subjectHash);
    return { id, state: !item ? 'failed' : item.state === 'queued' && now() - item.createdAt >= TAKE_TTL ? 'failed' : item.state };
  };

  /* ── маршруты бота ── */
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // у запросов бота нет Origin: из браузера сюда не попасть даже с ключом
    if (!key || req.headers.origin || !safeEqual(String(req.headers.authorization ?? ''), `Bearer ${key}`)) return void res.status(401).json({ error: 'unauthorized' });
    next();
  });
  const seen = (name?: string) => {
    const b = read().bot;
    if (b && (!name || b.username === name) && now() - b.seenAt < seenEvery) return;
    if (!name && !b) return;
    write().bot = { username: name ?? b!.username, seenAt: now() };
    save();
  };
  router.put('/bot', (req, res) => {
    const name = (req.body as { username?: unknown } | undefined)?.username;
    if (typeof name !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(name)) return void res.status(400).json({ error: 'bad_request' });
    seen(name);
    res.status(204).end();
  });
  /** Общая проверка кода для показа «чей это профиль» и для самой привязки */
  const findCode = (req: Request, res: Response) => {
    const b = (req.body ?? {}) as { code?: unknown; telegramUserId?: unknown };
    if (typeof b.code !== 'string' || b.code.length > 64 || !Number.isSafeInteger(b.telegramUserId)) { res.status(400).json({ error: 'bad_request' }); return null; }
    const user = String(b.telegramUserId);
    if (byUser.retryAfter(user) || all.retryAfter('all')) { res.status(409).json({ error: 'too_many' }); return null; }
    const hash = sha256(b.code), hit = read().codes.find((c) => c.hashes.includes(hash) && c.expiresAt > now());
    if (!hit) { byUser.fail(user); all.fail('all'); res.status(404).json({ error: 'invalid_code' }); return null; }
    return { hit, user };
  };
  router.post('/links/peek', (req, res) => {
    const found = findCode(req, res);
    if (!found) return;
    const { learner } = dashboard(found.hit.learnerId), other = linkOf(found.hit.learnerId);
    res.json({ name: `${learner.firstName} ${learner.lastName}`, replaces: !!other && other.userHash !== sha256(`tg|${found.user}`) });
  });
  router.post('/links/consume', (req, res) => {
    const found = findCode(req, res);
    if (!found) return;
    const { hit, user } = found, userHash = sha256(`tg|${user}`), subject = randomToken(24);
    write().codes = read().codes.filter((c) => c !== hit); // гасим до ответа: второй раз не сработает
    const before = linkOf(hit.learnerId);
    // один ученик — один Telegram, один Telegram — один ученик
    drop((l) => l.learnerId !== hit.learnerId && l.userHash !== userHash);
    write().links.push({ learnerId: hit.learnerId, subjectHash: sha256(subject), userHash, createdAt: now(), notify: before?.userHash === userHash ? before.notify : [] });
    save();
    byUser.clear(user);
    res.json({ subject, target: hit.target });
  });
  router.get('/rooms', (_req, res) => { seen(); res.json(rooms); });
  router.get('/outbox', (_req, res) => {
    seen();
    res.json(read().outbox.filter((o) => o.state === 'queued' && now() - o.createdAt < TAKE_TTL).map(({ id, subjectHash }) => ({ id, subjectHash })));
  });
  router.post('/outbox/:id', (req, res) => {
    const item = read().outbox.find((o) => o.id === req.params.id), ok = (req.body as { ok?: unknown } | undefined)?.ok;
    if (!item || typeof ok !== 'boolean') return void res.status(item ? 400 : 404).json({ error: 'bad_request' });
    if (item.state === 'queued') { write().outbox.find((o) => o.id === item.id)!.state = ok ? 'sent' : 'failed'; save(); }
    res.status(204).end();
  });
  router.use((req, res) => {
    const hash = sha256(String(req.headers['x-qadam-subject'] ?? '')), link = read().links.find((l) => l.subjectHash === hash);
    if (!link) return void res.status(410).json({ error: 'link_revoked' });
    if (req.method === 'DELETE' && req.path === '/links/current') { unlink(link.learnerId); return void res.status(204).end(); }
    if (req.path === '/me/notifications') {
      if (req.method === 'PUT') {
        const patch = (req.body ?? {}) as Record<string, unknown>;
        if (Object.entries(patch).some(([k, v]) => !CATEGORIES.includes(k as TelegramCategory) || typeof v !== 'boolean')) return void res.status(400).json({ error: 'bad_request' });
        setNotify(link.learnerId, patch);
      } else if (req.method !== 'GET') return void res.status(404).json({ error: 'not_found' });
      return void res.json(status(link.learnerId).notify);
    }
    const view = botView(dashboard(link.learnerId));
    if (req.method !== 'GET' || !Object.prototype.hasOwnProperty.call(view, req.path)) return void res.status(404).json({ error: 'not_found' });
    const q = (k: string) => (typeof req.query[k] === 'string' ? (req.query[k] as string) : undefined);
    const data = view[req.path as keyof typeof view]({ target: q('target'), from: q('from'), to: q('to') });
    if (data === null) return void res.status(204).end();
    res.json(data);
  });
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[qadam] ошибка маршрута бота:', err instanceof Error ? err.message : 'unknown');
    res.status(500).json({ error: 'internal' });
  });
  return { router, status, issue, unlink, setNotify, take, taken };
}
