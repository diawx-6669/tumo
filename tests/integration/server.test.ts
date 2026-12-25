import { mkdtempSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../server/app';
import { loadData } from '../../server/data';

let base = '', server: Server, clock = Date.now();
const stateDir = mkdtempSync(join(tmpdir(), 'qadam-'));
beforeAll(async () => {
  const app = await createApp({ dataDir: 'data', stateDir, now: () => clock, scryptN: 1024 });
  server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

/** Отдельное окно браузера: свои cookie, свой CSRF */
class Window {
  jar: Record<string, string> = {};
  csrf = '';
  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(base + path, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(this.csrf ? { 'x-csrf-token': this.csrf } : {}),
        cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers,
      },
    });
    for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(';')[0]!.split('='); if (v) this.jar[k!] = v; else delete this.jar[k!]; }
    const raw = await res.text();
    let json: any = null;
    try { json = JSON.parse(raw); } catch { /* не JSON */ }
    return { status: res.status, json, raw, headers: res.headers };
  }
  async login(username: string, password: string) {
    const r = await this.call('POST', '/api/login', { username, password });
    if (r.json?.csrf) this.csrf = r.json.csrf;
    return r;
  }
}
const creds = Object.fromEntries(readFileSync('data/accounts.csv', 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1).map((l) => { const [id, u, p] = l.split(','); return [id!, [u!, p!] as const]; }));
const all = { progress: true, attendance: true, schedule: true, coach: true };
const open = (w: Window, url: string, pin?: string) => w.call('POST', '/api/parent/open', { token: url.split('#')[1], ...(pin ? { pin } : {}) });

describe('вход', () => {
  it('все 60 учеников входят и видят только себя', async () => {
    for (const [id, [u, p]] of Object.entries(creds)) {
      const r = await new Window().login(u, p);
      expect(r.status, id).toBe(200);
      expect(r.json.dashboard.learner.id).toBe(id);
      expect([...new Set(r.raw.match(/TA-20\d\d/g))]).toEqual([id]);
      expect(r.raw).not.toContain(p);
    }
  });
  it('неверный пароль и несуществующий логин дают одинаковый ответ', async () => {
    const a = await new Window().login('zhasmin.utebaeva', 'wrong');
    const b = await new Window().login('nobody.here', 'wrong');
    expect([a.status, a.raw]).toEqual([401, b.raw]);
  });
  it('после 5 ошибок вход закрыт на время даже с верным паролем, потом открывается', async () => {
    const [u, p] = creds['TA-2007']!;
    for (let i = 0; i < 5; i++) await new Window().login(u, 'nope');
    const r = await new Window().login(u, p);
    expect([r.status, r.json.error.code]).toEqual([429, 'TOO_MANY_ATTEMPTS']);
    expect(r.json.error.retryAfterSec).toBeGreaterThan(0);
    clock += 61_000;
    expect((await new Window().login(u, p)).status).toBe(200);
  });
  it('cookie: HttpOnly и SameSite=Strict; выход убивает старую сессию', async () => {
    const w = new Window();
    const r = await w.login(...creds['TA-2018']!);
    expect(r.headers.getSetCookie()[0]).toMatch(/HttpOnly; SameSite=Strict/);
    const stolen = { ...w.jar };
    expect((await w.call('POST', '/api/logout')).status).toBe(200);
    const thief = new Window();
    thief.jar = stolen;
    expect((await thief.call('GET', '/api/me')).status).toBe(401);
  });
  it('сессия истекает при бездействии', async () => {
    const w = new Window();
    await w.login(...creds['TA-2018']!);
    clock += 2 * 3_600_000 + 1000;
    expect((await w.call('GET', '/api/me')).status).toBe(401);
  });
  it('без сессии закрыто всё', async () => {
    for (const p of ['/api/me', '/api/shares', '/api/sessions', '/api/center', '/api/schedule.ics', '/api/parent/summary']) expect((await new Window().call('GET', p)).status, p).toBe(401);
  });
});

describe('CSRF, файлы, заголовки', () => {
  it('изменение без токена или с чужого сайта отклоняется', async () => {
    const w = new Window();
    await w.login(...creds['TA-2018']!);
    const good = { label: 'Мама', sections: all, hours: 24, pin: null };
    expect((await w.call('POST', '/api/shares', good, { 'x-csrf-token': 'x' })).status).toBe(403);
    expect((await w.call('POST', '/api/shares', good, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await w.call('POST', '/api/shares', good, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  });
  it('исходные файлы не раздаются', async () => {
    for (const p of ['/data/accounts.csv', '/accounts.csv', '/data/tumo_demo_data.json', '/.data/state.json', '/..%2fdata%2faccounts.csv', '/assets/../../data/accounts.csv', '/README.md', '/package.json']) {
      const r = await new Window().call('GET', p);
      expect(r.status, p).toBe(404);
      expect(r.raw).not.toContain('demo2018');
    }
  });
  it('CSP, nosniff, no-store', async () => {
    const r = await new Window().call('GET', '/api/me');
    expect(r.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('x-powered-by')).toBeNull();
  });
  it('на диске нет паролей и токенов в открытом виде', async () => {
    const w = new Window();
    await w.login(...creds['TA-2018']!);
    const { json } = await w.call('POST', '/api/shares', { label: 'Диск', sections: all, hours: 1, pin: '4821' });
    const disk = readFileSync(join(stateDir, 'state.json'), 'utf8');
    for (const [, p] of Object.values(creds)) expect(disk).not.toContain(p);
    expect(disk).not.toContain(json.url.split('#')[1]);
    expect(disk).not.toContain('"4821"');
  });
  it('мусор на входе даёт 400, а не 500', async () => {
    const w = new Window();
    await w.login(...creds['TA-2018']!);
    for (const b of [{}, { label: '', sections: all, hours: 24 }, { label: 'x', sections: {}, hours: 24 }, { label: 'x', sections: all, hours: 9999 }, { label: 'x', sections: all, hours: 24, pin: '12' }, [], { label: 'x', sections: { progress: false, attendance: false, schedule: false, coach: false }, hours: 1 }]) {
      expect((await w.call('POST', '/api/shares', b)).status, JSON.stringify(b)).toBe(400);
    }
    expect((await fetch(`${base}/api/login`, { method: 'POST', body: '{bad', headers: { 'content-type': 'application/json' } })).status).toBe(400);
  });
});

describe('ссылка родителя', () => {
  it('полный путь: создать, открыть, урезать права, отозвать — всё действует на уже открытую вкладку', async () => {
    const kid = new Window(), mom = new Window();
    await kid.login(...creds['TA-2023']!);
    const { json: created } = await kid.call('POST', '/api/shares', { label: 'Мама', sections: all, hours: 24, pin: null });
    expect(created.url).toMatch(/\/family#[\w-]{43}$/);
    const o = await open(mom, created.url);
    const sum = o.json.children[0].summary;
    expect(sum.childName).toBe('Нуржан');
    expect(sum.progress.next).toMatchObject({ title: 'Generative AI Level 1', done: 2, total: 3, firstSession: '2027-01-12' });
    expect(o.raw).not.toMatch(/чужие фото|feedback|attempts|friends|TA-20/);
    const preview = await kid.call('POST', '/api/shares/preview', { sections: all });
    expect(preview.json).toEqual(sum);
    await kid.call('PATCH', `/api/shares/${created.share.id}`, { sections: { ...all, attendance: false } });
    const r2 = await mom.call('GET', '/api/parent/summary');
    expect(r2.json.children[0].summary.attendance).toBeUndefined();
    expect(r2.raw).not.toContain('percent');
    await kid.call('DELETE', `/api/shares/${created.share.id}`);
    const r3 = await mom.call('GET', '/api/parent/summary');
    expect(r3.json.children[0]).toMatchObject({ ok: false, reason: 'SHARE_REVOKED' });
    expect(r3.raw).not.toContain('Нуржан');
    expect((await open(new Window(), created.url)).json.error.code).toBe('SHARE_REVOKED');
  });
  it('срок действия проверяется на каждом чтении', async () => {
    const kid = new Window(), mom = new Window();
    await kid.login(...creds['TA-2023']!);
    const { json } = await kid.call('POST', '/api/shares', { label: 'Час', sections: all, hours: 1, pin: null });
    expect((await open(mom, json.url)).status).toBe(200);
    clock += 3_600_001;
    expect((await mom.call('GET', '/api/parent/summary')).json.children[0].reason).toBe('SHARE_EXPIRED');
    expect((await open(new Window(), json.url)).status).toBe(410);
  });
  it('PIN: без кода нет данных, 5 ошибок закрывают ссылку', async () => {
    const kid = new Window();
    await kid.login(...creds['TA-2023']!);
    const { json } = await kid.call('POST', '/api/shares', { label: 'Бабушка', sections: all, hours: 24, pin: '1357' });
    expect((await open(new Window(), json.url)).json.error.code).toBe('PIN_REQUIRED');
    expect((await open(new Window(), json.url, '1357')).status).toBe(200);
    expect((await open(new Window(), json.url, '0000')).json.error).toEqual({ code: 'PIN_INVALID', attemptsLeft: 4 });
    for (let i = 0; i < 3; i++) await open(new Window(), json.url, '0000');
    expect((await open(new Window(), json.url, '0000')).json.error.code).toBe('SHARE_LOCKED');
    expect((await open(new Window(), json.url, '1357')).json.error.code).toBe('SHARE_LOCKED');
  });
  it('параллельный перебор PIN не даёт больше 5 попыток', async () => {
    const kid = new Window();
    await kid.login(...creds['TA-2023']!);
    const { json } = await kid.call('POST', '/api/shares', { label: 'Гонка', sections: all, hours: 24, pin: '9999' });
    const codes = await Promise.all(Array.from({ length: 20 }, (_, i) => open(new Window(), json.url, String(1000 + i)).then((r) => r.json.error.code)));
    expect(codes.filter((c) => c === 'PIN_INVALID').length).toBeLessThanOrEqual(4);
    expect((await open(new Window(), json.url, '9999')).json.error.code).toBe('SHARE_LOCKED');
  });
  it('новый адрес сразу гасит старый', async () => {
    const kid = new Window(), stranger = new Window();
    await kid.login(...creds['TA-2023']!);
    const { json } = await kid.call('POST', '/api/shares', { label: 'Папа', sections: all, hours: 24, pin: null });
    await open(stranger, json.url);
    const fresh = (await kid.call('POST', `/api/shares/${json.share.id}/rotate`)).json;
    expect((await stranger.call('GET', '/api/parent/summary')).json.children[0].ok).toBe(false);
    expect((await open(new Window(), json.url)).json.error.code).toBe('SHARE_REVOKED');
    expect((await open(new Window(), fresh.url)).status).toBe(200);
  });
  it('чужой ученик не видит, не меняет и не отзывает ссылку', async () => {
    const a = new Window(), b = new Window();
    await a.login(...creds['TA-2023']!);
    await b.login(...creds['TA-2005']!);
    const { json } = await a.call('POST', '/api/shares', { label: 'Моя', sections: all, hours: 24, pin: null });
    expect((await b.call('GET', '/api/shares')).raw).not.toContain(json.share.id);
    for (const [m, p, body] of [['PATCH', '', { label: 'x' }], ['DELETE', '', undefined], ['POST', '/rotate', undefined]] as const) expect((await b.call(m, `/api/shares/${json.share.id}${p}`, body)).status).toBe(404);
  });
  it('родитель не получает доступа ученика; двое детей независимы', async () => {
    const a = new Window(), b = new Window(), mom = new Window();
    await a.login(...creds['TA-2023']!);
    await b.login(...creds['TA-2005']!);
    const la = (await a.call('POST', '/api/shares', { label: 'Мама', sections: all, hours: 24, pin: null })).json;
    const lb = (await b.call('POST', '/api/shares', { label: 'Мама', sections: { ...all, attendance: false }, hours: 24, pin: null })).json;
    await open(mom, la.url);
    const both = await open(mom, lb.url);
    expect(both.json.children.map((c: any) => c.summary.childName)).toEqual(['Нуржан', 'Темирлан']);
    expect(both.json.children[1].summary.attendance).toBeUndefined();
    for (const p of ['/api/me', '/api/shares', '/api/center']) expect((await mom.call('GET', p)).status).toBe(401);
    await a.call('DELETE', `/api/shares/${la.share.id}`);
    expect((await mom.call('GET', '/api/parent/summary')).json.children.map((c: any) => c.ok)).toEqual([false, true]);
  });
});

describe('защита аккаунта и приватность', () => {
  it('смена пароля закрывает чужие сессии, старый пароль больше не подходит', async () => {
    const [u, p] = creds['TA-2024']!;
    const me = new Window(), classmate = new Window();
    await me.login(u, p);
    await classmate.login(u, p);
    expect((await me.call('GET', '/api/sessions')).json).toHaveLength(2);
    expect((await me.call('POST', '/api/password', { current: 'bad', next: 'Kerege-2026' })).status).toBe(401);
    expect((await me.call('POST', '/api/password', { current: p, next: '1111' })).json.error.code).toBe('WEAK_PASSWORD');
    expect((await me.call('POST', '/api/password', { current: p, next: 'Kerege-2026' })).status).toBe(200);
    expect((await classmate.call('GET', '/api/me')).status).toBe(401);
    expect((await me.call('GET', '/api/me')).status).toBe(200);
    expect((await new Window().login(u, p)).status).toBe(401);
    expect((await new Window().login(u, 'Kerege-2026')).status).toBe(200);
  });
  it('совпадение пар видно, только когда включили оба', async () => {
    const a = new Window(), b = new Window();
    await a.login(...creds['TA-2001']!);
    const friends = (await a.call('GET', '/api/me')).json.dashboard.friends;
    expect(friends.every((f: any) => f.meet === null)).toBe(true);
    await a.call('PATCH', '/api/privacy', { showPairToFriends: true });
    expect((await a.call('GET', '/api/me')).json.dashboard.friends.every((f: any) => f.meet === null)).toBe(true);
    expect((await b.call('PATCH', '/api/privacy', { showPairToFriends: true })).status).toBe(401);
  });
  it('пары совпали у друзей, включили оба: видно обоим, и только время', async () => {
    const { study } = loadData('data');
    const slot = (id: string) => { const l = study.learners.find((x) => x.id === id)!; return `${l.pairDays}|${l.pairStart}`; };
    const f = study.friends.find((x) => x.status === 'accepted' && slot(x.from) === slot(x.to) && x.from !== 'TA-2001')!;
    const a = new Window(), b = new Window();
    await a.login(...creds[f.from]!);
    await b.login(...creds[f.to]!);
    const met = async (w: Window) => (await w.call('GET', '/api/me')).json.dashboard.friends.filter((x: any) => x.meet);
    await a.call('PATCH', '/api/privacy', { showPairToFriends: true });
    expect([await met(a), await met(b)]).toEqual([[], []]);
    await b.call('PATCH', '/api/privacy', { showPairToFriends: true });
    expect((await met(a)).length).toBe(1);
    expect(Object.keys((await met(b))[0]).sort()).toEqual(['firstName', 'lastName', 'meet', 'ref', 'since']);
    await a.call('PATCH', '/api/privacy', { showPairToFriends: false });
    expect(await met(b)).toEqual([]);
  });
  it('скрытая заявка остаётся скрытой только у этого ученика', async () => {
    const w = new Window();
    await w.login(...creds['TA-2001']!);
    const r = (await w.call('GET', '/api/me')).json.dashboard.requests[0];
    expect((await w.call('PATCH', `/api/requests/${r.ref}`, { hidden: true })).status).toBe(200);
    expect((await w.call('GET', '/api/me')).json.dashboard.requests[0].hidden).toBe(true);
    expect((await w.call('PATCH', '/api/requests/unknown', { hidden: true })).status).toBe(404);
  });
  it('календарь: только подтверждённые занятия, время Астаны', async () => {
    const w = new Window();
    await w.login(...creds['TA-2023']!);
    const r = await w.call('GET', '/api/schedule.ics');
    expect(r.headers.get('content-type')).toContain('text/calendar');
    expect(r.raw).toContain('DTSTART:20261222T093000Z');
    expect(r.raw.split('BEGIN:VEVENT').length - 1).toBe(2 + 8);
  });
});
