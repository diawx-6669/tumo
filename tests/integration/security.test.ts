import { mkdtempSync, readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../server/app';

const DAY = 86_400_000;
let base = '', server: Server, clock = Date.now();
const stateDir = mkdtempSync(join(tmpdir(), 'qadam-sec-'));
beforeAll(async () => {
  const app = await createApp({ dataDir: 'data', stateDir, now: () => clock, scryptN: 1024 });
  server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Chrome/140 Safari/537', PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26) Safari/604';
class Window {
  jar: Record<string, string> = {}; csrf = ''; age = '';
  constructor(private ua = CHROME) {}
  async call(method: string, path: string, body?: unknown) {
    const res = await fetch(base + path, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'user-agent': this.ua, 'x-csrf-token': this.csrf, ...(body === undefined ? {} : { 'content-type': 'application/json' }), cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; ') },
    });
    for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(';')[0]!.split('='); this.age = /Max-Age=(\d+)/.exec(c)?.[1] ?? ''; if (v) this.jar[k!] = v; else delete this.jar[k!]; }
    const raw = await res.text();
    return { status: res.status, json: (raw.startsWith('{') || raw.startsWith('[') ? JSON.parse(raw) : null) as any, raw };
  }
  async login(id: string, extra: object = {}) {
    const [username, password] = creds[id]!;
    const r = await this.call('POST', '/api/login', { username, password, ...extra });
    this.csrf = r.json?.csrf ?? '';
    return r;
  }
}
const creds = Object.fromEntries(readFileSync('data/accounts.csv', 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1).map((l) => { const [id, u, p] = l.split(','); return [id!, [u!, p!] as const]; }));
const all = { progress: true, attendance: true, schedule: true, coach: true };
const share = async (w: Window, extra: object = {}) => (await w.call('POST', '/api/shares', { label: 'Мама', sections: all, hours: 24, pin: null, ...extra })).json as { share: { id: string }; url: string };
const token = (url: string) => url.split('#')[1]!;
const types = async (w: Window) => ((await w.call('GET', '/api/security')).json.events as { type: string }[]).map((e) => e.type);

describe('изоляция всех 60 учеников', () => {
  it('сводка родителя со всеми разделами не содержит друзей, замечаний и ID', async () => {
    for (const id of Object.keys(creds)) {
      const w = new Window();
      const me = (await w.login(id)).json.dashboard;
      const raw = (await w.call('POST', '/api/shares/preview', { sections: all })).raw;
      expect(raw, id).not.toMatch(/TA-20\d\d/);
      for (const f of [...me.friends, ...me.requests]) expect(raw, id).not.toContain(`${f.firstName} ${f.lastName}`);
      for (const a of me.activities) for (const t of a.attempts) if (t.feedback) expect(raw, id).not.toContain(t.feedback);
    }
  }, 60_000);
  it('чужие сессии и чужой журнал недоступны', async () => {
    const a = new Window(), b = new Window();
    await a.login('TA-2001'); await b.login('TA-2002');
    const ref = (await b.call('GET', '/api/sessions')).json[0].ref;
    expect((await a.call('DELETE', `/api/sessions/${ref}`)).status).toBe(404);
    expect((await b.call('GET', '/api/me')).status).toBe(200);
    for (const [m, p] of [['GET', '/api/security'], ['POST', '/api/security/seen'], ['POST', '/api/security/protect'], ['DELETE', '/api/shares'], ['DELETE', `/api/sessions/${ref}`]] as const) expect((await new Window().call(m, p, m === 'POST' ? {} : undefined)).status, p).toBe(401);
  });
});

describe('сессии', () => {
  it('«Запомнить меня» держит вход 30 дней, обычный вход нет', async () => {
    const long = new Window(), short = new Window();
    await long.login('TA-2003', { remember: true }); await short.login('TA-2003');
    expect([long.age, short.age]).toEqual([String(30 * 86400), String(12 * 3600)]);
    clock += 20 * DAY;
    expect((await long.call('GET', '/api/me')).status).toBe(200);
    expect((await short.call('GET', '/api/me')).status).toBe(401);
    clock += 11 * DAY;
    expect((await long.call('GET', '/api/me')).status).toBe(401);
    expect((await new Window().login('TA-2003', { remember: 'да' })).status).toBe(400);
  });
  it('завершается одно выбранное устройство, остальные работают', async () => {
    const a = new Window(), b = new Window(PHONE), c = new Window();
    await a.login('TA-2004'); await b.login('TA-2004'); await c.login('TA-2004');
    const phone = (await a.call('GET', '/api/sessions')).json.find((s: { device: string }) => s.device.includes('iOS'));
    expect((await a.call('DELETE', `/api/sessions/${phone.ref}`)).status).toBe(200);
    expect((await b.call('GET', '/api/me')).status).toBe(401);
    expect((await c.call('GET', '/api/me')).status).toBe(200);
  });
});

describe('журнал и уведомления', () => {
  it('новое устройство видно на других устройствах и гаснет после просмотра', async () => {
    const a = new Window();
    expect((await a.login('TA-2005')).json.alerts).toBe(0);
    clock += 1000;
    await new Window(PHONE).login('TA-2005');
    expect((await a.call('GET', '/api/me')).json.alerts).toBe(1);
    const info = (await a.call('GET', '/api/security')).json;
    expect(info.events[0]).toMatchObject({ type: 'new-device', device: 'Safari · iOS', fresh: true });
    clock += 1000;
    await a.call('POST', '/api/security/seen');
    expect((await a.call('GET', '/api/me')).json.alerts).toBe(0);
  });
  it('серия неудачных попыток попадает в журнал, ответ чужому не меняется', async () => {
    const [u] = creds['TA-2006']!;
    for (let i = 0; i < 5; i++) await new Window().call('POST', '/api/login', { username: u, password: 'wrong' });
    clock += 16 * 60_000;
    const w = new Window(); await w.login('TA-2006');
    expect(await types(w)).toContain('login-blocked');
  });
  it('на диске и в ответе нет паролей, токенов и PIN', async () => {
    const w = new Window(); await w.login('TA-2007');
    const s = await share(w, { pin: '4821' });
    for (let i = 0; i < 5; i++) await new Window().call('POST', '/api/parent/open', { token: token(s.url), pin: '0000' });
    const seen = (await w.call('GET', '/api/security')).raw, disk = readFileSync(join(stateDir, 'state.json'), 'utf8');
    expect(await types(w)).toContain('share-locked');
    for (const secret of [creds['TA-2007']![1], token(s.url), '4821', Object.values(w.jar)[0]!]) { expect(seen).not.toContain(secret); expect(JSON.stringify(JSON.parse(disk).guard)).not.toContain(secret); }
  });
  it('журнал не растёт бесконечно', async () => {
    for (let i = 0; i < 55; i++) await new Window().login('TA-2008');
    const w = new Window(); await w.login('TA-2008');
    expect((await types(w)).length).toBe(50);
  }, 30_000);
});

describe('защитить аккаунт', () => {
  it('без верного пароля ничего не меняется', async () => {
    const a = new Window(), b = new Window(); await a.login('TA-2009'); await b.login('TA-2009');
    expect((await a.call('POST', '/api/security/protect', { password: 'wrong' })).status).toBe(401);
    expect((await b.call('GET', '/api/me')).status).toBe(200);
  });
  it('закрывает другие входы и уже открытую страницу родителя, учёба на месте', async () => {
    const a = new Window(), b = new Window(PHONE), mum = new Window();
    const before = (await a.login('TA-2009')).json.dashboard; await b.login('TA-2009');
    const s = await share(a); await share(a, { label: 'Папа' });
    expect((await mum.call('POST', '/api/parent/open', { token: token(s.url) })).json.children[0].ok).toBe(true);
    const r = await a.call('POST', '/api/security/protect', { password: creds['TA-2009']![1] });
    expect(r.json.shares).toBe(2);
    expect(r.json.sessions).toBeGreaterThanOrEqual(1);
    expect((await b.call('GET', '/api/me')).status).toBe(401);
    expect((await mum.call('GET', '/api/parent/summary')).json.children[0]).toMatchObject({ ok: false, reason: 'SHARE_REVOKED' });
    expect((await a.call('GET', '/api/me')).json.dashboard).toEqual(before);
  });
  it('все ссылки отключаются разом, чужие остаются', async () => {
    const a = new Window(), b = new Window(); await a.login('TA-2010'); await b.login('TA-2011');
    await share(a); await share(a); await share(b);
    await a.call('DELETE', '/api/shares');
    expect((await a.call('GET', '/api/security')).json.shares.active).toBe(0);
    expect((await b.call('GET', '/api/security')).json.shares.active).toBe(1);
  });
});
