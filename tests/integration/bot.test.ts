import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../server/app';
import { botEnv } from '../../server/bot';
import { botView } from '../../server/bot/adapter';
import { AS_OF, loadData } from '../../server/data';
import { buildDashboard } from '../../server/domain';

const KEY = 'test-key', BOT = '/api/bot/v1';
const stateDir = mkdtempSync(join(tmpdir(), 'qadam-bot-'));
let base = '', server: Server, clock = Date.now();
beforeAll(async () => {
  const app = await createApp({ dataDir: 'data', stateDir, now: () => clock, scryptN: 1024, bot: { key: KEY } });
  server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

const bot = async (method: string, path: string, opts: { subject?: string; body?: unknown; key?: string; origin?: string } = {}) => {
  const res = await fetch(base + BOT + path, {
    method, body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    headers: { authorization: `Bearer ${opts.key ?? KEY}`, 'content-type': 'application/json', ...(opts.subject ? { 'x-qadam-subject': opts.subject } : {}), ...(opts.origin ? { origin: opts.origin } : {}) },
  });
  const raw = await res.text();
  return { status: res.status, raw, json: raw ? JSON.parse(raw) : null };
};
const accounts = () => loadData('data').accounts;
const login = async (learnerId: string, password?: string) => {
  const a = accounts().find((x) => x.learnerId === learnerId)!;
  const res = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: a.username, password: password ?? a.password }) });
  const cookie = res.headers.getSetCookie()[0]!.split(';')[0]!, { csrf } = (await res.json()) as { csrf: string };
  return async (method: string, path: string, body?: unknown, headers = {}) => {
    const r = await fetch(base + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json', ...headers } });
    return { status: r.status, json: await r.json().catch(() => null) as any };
  };
};
const link = async (learnerId: string, telegramUserId: number) => {
  const me = await login(learnerId);
  const { code } = (await me('POST', '/api/telegram/link')).json;
  return { me, code, subject: (await bot('POST', '/links/consume', { body: { code, telegramUserId } })).json.subject as string };
};

describe('привязка Telegram', () => {
  it('код из кабинета подключает своего ученика и второй раз не работает', async () => {
    const { me, code, subject } = await link('TA-2023', 1);
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect((await bot('GET', '/me/profile', { subject })).json.firstName).toBe('Нуржан');
    expect((await bot('POST', '/links/consume', { body: { code, telegramUserId: 2 } })).status).toBe(404);
    expect((await me('GET', '/api/telegram')).json.linkedAt).toBeTruthy();
    const saved = readFileSync(join(stateDir, 'state.json'), 'utf8');
    expect(saved).not.toContain(subject);
    expect(saved).not.toContain(code);
  });
  it('настройки Vercel читаются в любом регистре, без пробелов и @', () => {
    expect(botEnv({ api_service_key: ' k\n', telegram_bot_username: '@Some_bot' })).toEqual({ key: 'k', username: 'Some_bot' });
    expect(botEnv({ API_SERVICE_KEY: 'A', api_service_key: 'b' }).key).toBe('A');
    expect(botEnv({ API_SERVICE_KEY: '' })).toEqual({ key: undefined, username: undefined });
  });
  it('код живёт 5 минут, новый отменяет прежний', async () => {
    const me = await login('TA-2020');
    const old = (await me('POST', '/api/telegram/link')).json.code, fresh = (await me('POST', '/api/telegram/link')).json.code;
    expect((await bot('POST', '/links/consume', { body: { code: old, telegramUserId: 3 } })).status).toBe(404);
    clock += 5 * 60_000;
    expect((await bot('POST', '/links/consume', { body: { code: fresh, telegramUserId: 3 } })).status).toBe(404);
  });
  it('отключение, перенос и смена пароля сразу закрывают бота', async () => {
    const a = await link('TA-2018', 4);
    await a.me('DELETE', '/api/telegram');
    expect((await bot('GET', '/me/profile', { subject: a.subject })).status).toBe(410);
    const b = await link('TA-2018', 4), c = await link('TA-2018', 5);
    expect((await bot('GET', '/me/coach', { subject: b.subject })).status).toBe(410);
    expect((await c.me('POST', '/api/password', { current: 'demo2018', next: 'new-password-1' })).status).toBe(200);
    expect((await bot('GET', '/me/coach', { subject: c.subject })).status).toBe(410);
  });
  it('без ключа, с чужим ключом и из браузера маршруты закрыты', async () => {
    const { subject } = await link('TA-2030', 6);
    expect((await bot('GET', '/me/profile', { subject, key: 'nope' })).status).toBe(401);
    expect((await bot('GET', '/me/profile', { subject, origin: base })).status).toBe(401);
    expect((await fetch(`${base}${BOT}/rooms`)).status).toBe(401);
    expect((await bot('GET', '/me/profile', { subject: 'TA-2030' })).status).toBe(410);
    expect((await bot('GET', '/me/constructor', { subject })).status).toBe(404);
  });
  it('код нельзя создать без входа и без CSRF', async () => {
    expect((await fetch(`${base}/api/telegram/link`, { method: 'POST' })).status).toBe(401);
    const me = await login('TA-2031');
    expect((await me('POST', '/api/telegram/link', undefined, { 'x-csrf-token': 'x' })).status).toBe(403);
  });
  it('подбор кода ограничен', async () => {
    let status = 0;
    for (let i = 0; i < 6; i++) status = (await bot('POST', '/links/consume', { body: { code: 'AAAA-AAAA', telegramUserId: 77 } })).status;
    expect(status).toBe(409);
  });
  it('ссылка на бота появляется, когда он на связи', async () => {
    const me = await login('TA-2032');
    expect((await me('POST', '/api/telegram/link')).json.url).toBeNull();
    expect((await bot('PUT', '/bot', { body: { username: 'qadam_test_bot' } })).status).toBe(204);
    expect((await bot('PUT', '/bot', { body: { username: 'x/../evil' } })).status).toBe(400);
    expect((await me('POST', '/api/telegram/link')).json.url).toMatch(/^https:\/\/t\.me\/qadam_test_bot\?start=[A-Za-z0-9_-]{43}$/);
  });
  it('ссылка работает один раз, сначала показывает чей профиль, данных ученика в ней нет', async () => {
    const me = await login('TA-2033'), l = (await me('POST', '/api/telegram/link', { target: 'map_9' })).json, token = new URL(l.url).searchParams.get('start')!;
    expect(l.url + l.webUrl).not.toMatch(/TA-?2033|login|user/i);
    const peek = await bot('POST', '/links/peek', { body: { code: token, telegramUserId: 21 } });
    expect(peek.json.replaces).toBe(false);
    expect((await me('GET', '/api/telegram')).json.linkedAt).toBeNull();
    const first = await bot('POST', '/links/consume', { body: { code: token, telegramUserId: 21 } });
    expect(first.json.target).toBe('map_9');
    expect((await bot('POST', '/links/consume', { body: { code: token, telegramUserId: 21 } })).status).toBe(404);
    expect((await bot('POST', '/links/consume', { body: { code: l.code, telegramUserId: 21 } })).status).toBe(404);
    expect(readFileSync(join(stateDir, 'state.json'), 'utf8')).not.toContain(token);
    const again = (await me('POST', '/api/telegram/link', {})).json;
    expect((await bot('POST', '/links/peek', { body: { code: again.code, telegramUserId: 22 } })).json.replaces).toBe(true);
    expect((await me('POST', '/api/telegram/link', { target: 'https://evil.example' })).status).toBe(400);
  });
  it('один Telegram — один ученик', async () => {
    const a = await link('TA-2034', 31), b = await link('TA-2035', 31);
    expect((await bot('GET', '/me/profile', { subject: a.subject })).status).toBe(410);
    expect((await bot('GET', '/me/profile', { subject: b.subject })).status).toBe(200);
  });
  it('настройки уведомлений общие, по умолчанию выключены, чужие значения отклоняются', async () => {
    const { me, subject } = await link('TA-2036', 41);
    expect((await bot('GET', '/me/notifications', { subject })).json).toEqual([]);
    expect((await me('PATCH', '/api/telegram', { hour: true, freeze: true })).json.notify).toEqual(['hour', 'freeze']);
    expect((await bot('PUT', '/me/notifications', { subject, body: { hour: false } })).json).toEqual(['freeze']);
    expect((await me('GET', '/api/telegram')).json.notify).toEqual(['freeze']);
    expect((await me('PATCH', '/api/telegram', { evil: true })).status).toBe(400);
    expect((await bot('PUT', '/me/notifications', { subject, body: { hour: 'yes' } })).status).toBe(400);
  });
  it('«Взять с собой»: повторное нажатие не создаёт вторую отправку, чужую отправку не видно', async () => {
    const other = await login('TA-2038');
    expect((await other('POST', '/api/telegram/take')).json.state).toBe('unlinked');
    const { me } = await link('TA-2037', 51);
    clock += 60_000; await bot('PUT', '/bot', { body: { username: 'qadam_test_bot' } });
    const first = (await me('POST', '/api/telegram/take')).json, second = (await me('POST', '/api/telegram/take')).json;
    expect(first.state).toBe('queued'); expect(second.id).toBe(first.id);
    expect((await bot('GET', '/outbox')).json).toHaveLength(1);
    expect((await other('GET', `/api/telegram/take/${first.id}`)).json.state).toBe('failed');
    expect((await bot('POST', `/outbox/${first.id}`, { body: { ok: true } })).status).toBe(204);
    expect((await me('GET', `/api/telegram/take/${first.id}`)).json.state).toBe('sent');
    expect((await bot('GET', '/outbox')).json).toHaveLength(0);
    clock += 20_000;
    const lost = (await me('POST', '/api/telegram/take')).json;
    clock += 60_000;
    expect((await me('GET', `/api/telegram/take/${lost.id}`)).json.state).toBe('failed');
    expect((await bot('GET', '/outbox')).json).toHaveLength(0);
    clock += 10 * 60_000;
    expect((await me('POST', '/api/telegram/take')).json.state).toBe('offline');
  });
  it('привязка переживает перезапуск сайта', async () => {
    const { subject } = await link('TA-2039', 61);
    const app = await createApp({ dataDir: 'data', stateDir, now: () => clock, scryptN: 1024, bot: { key: KEY } }), s2 = app.listen(0, '127.0.0.1');
    await new Promise((r) => s2.once('listening', r));
    const res = await fetch(`http://127.0.0.1:${(s2.address() as AddressInfo).port}${BOT}/me/profile`, { headers: { authorization: `Bearer ${KEY}`, 'x-qadam-subject': subject } });
    s2.close();
    expect(res.status).toBe(200);
  });
  it('без ключа бота сайт работает, а кнопок Telegram нет', async () => {
    const app = await createApp({ dataDir: 'data', stateDir: mkdtempSync(join(tmpdir(), 'qadam-nobot-')), scryptN: 1024 }), s2 = app.listen(0, '127.0.0.1');
    await new Promise((r) => s2.once('listening', r));
    const url = `http://127.0.0.1:${(s2.address() as AddressInfo).port}`, a = accounts()[0]!;
    const res = await fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: a.username, password: a.password }) });
    expect(res.status).toBe(200);
    const st = await (await fetch(`${url}/api/telegram`, { headers: { cookie: res.headers.getSetCookie()[0]!.split(';')[0]! } })).json() as { bot: string | null; online: boolean };
    expect([st.bot, st.online]).toEqual([null, false]);
    expect((await fetch(`${url}${BOT}/rooms`, { headers: { authorization: 'Bearer ' } })).status).toBe(401);
    s2.close();
  });
  it('друзей по именам, логинов и паролей бот не получает', async () => {
    const { subject } = await link('TA-2023', 8);
    const all = (await Promise.all(['/me/profile', '/me/achievements', '/me/recommendations', '/me/schedule?from=2026-11-01&to=2027-03-01'].map((p) => bot('GET', p, { subject })))).map((x) => x.raw).join('');
    for (const a of accounts()) expect(all).not.toContain(a.username);
    const d = buildDashboard(loadData('data').study, 'TA-2023', AS_OF);
    for (const f of d.friends) expect(all).not.toContain(`${f.firstName} ${f.lastName}`);
    expect(all).not.toContain('TA-20');
  });
});

/* Бот без сайта считает сам. Оба расчёта написаны отдельно и обязаны совпасть */
describe.skipIf(!existsSync('telegram-bot/node_modules/csv-parse'))('сайт и бот дают одинаковые данные', () => {
  it('все 60 учеников, все методы', { timeout: 60_000 }, async () => {
    const { LocalDataProvider } = await import(/* @vite-ignore */ '../../telegram-bot/src/providers/local' as string);
    const { relevantActivities } = await import(/* @vite-ignore */ '../../telegram-bot/src/handlers/tasks' as string);
    const p = new LocalDataProvider('telegram-bot/data', AS_OF), { study } = loadData('data');
    const plain = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'workshop' && v ? { ...v, status: undefined } : v)));
    for (const { id } of study.learners) {
      const v = botView(buildDashboard(study, id, AS_OF));
      const range = { from: '2026-10-01', to: '2027-03-01' };
      const pairs: [string, unknown, unknown][] = [
        ['профиль', v['/me/profile'](), await p.getProfile(id)], ['коуч', v['/me/coach'](), await p.getCoach(id)], ['посещаемость', v['/me/attendance'](), await p.getAttendance(id)],
        ['риск', v['/me/freeze-risk'](), await p.getFreezeRisk(id)], ['текущий', v['/me/workshops/current'](), await p.getCurrentWorkshop(id)], ['следующий', v['/me/workshops/next'](), await p.getNextWorkshop(id)],
        ['задания', v['/me/activities'](), relevantActivities(await p.getActivities(id), await p.getProfile(id))],
        ['требования', v['/me/prerequisites']({ target: 'next' }), await p.getPrerequisites(id, 'next')], ['требования сейчас', v['/me/prerequisites']({ target: 'current' }), await p.getPrerequisites(id, 'current')],
        ['расписание', v['/me/schedule'](range), await p.getSchedule(id, range.from, range.to)], ['ближайшее', v['/me/next-session'](), await p.getNextSession(id)],
        ['шаг', v['/me/recommendations'](), await p.getRecommendations(id)], ['достижения', v['/me/achievements'](), await p.getAchievements(id)],
      ];
      for (const [name, site, own] of pairs) expect(plain(site), `${id}: ${name}`).toEqual(plain(own));
    }
  });
});
