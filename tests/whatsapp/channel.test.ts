import { createHmac, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type Remote } from '../../server/app';
import { loadData } from '../../server/data';
import { readMode } from '../../server/whatsapp/cloud';
import { localSlot, wording } from '../../server/whatsapp/flow';

const http = globalThis.fetch.bind(globalThis);
const now = Date.parse('2026-12-27T13:05:00Z'); // Sunday, 18:05 in Astana
const start = { action: 'start', day: 0, hour: 18, lang: 'ru', consent: true };
const sections = { progress: true, attendance: true, schedule: false, coach: false };
const key = () => randomBytes(32).toString('hex');
const env = {
  WA_PHONE_ID: '100500',
  WA_NUMBER: '77000000001',
  WA_SITE_ORIGIN: 'https://school.example',
  WA_TEMPLATE_RU: 'qadam_week_ru',
  WA_TEMPLATE_KK: 'qadam_week_kk',
  WA_SUPPORT_EMAIL: 'help@school.example',
  WA_ACCESS_TOKEN: key(),
  WA_VERIFY_TOKEN: key(),
  WA_CRON_SECRET: key(),
  WA_APP_SECRET: key(),
  WA_STORAGE_KEY: key(),
};
const phone = '77000000002',
  bsuid = 'KZ.12345678901234';
const api = '/api/whatsapp',
  webhook = api + '/webhook',
  action = { 'X-Qadam-Action': 'whatsapp' };
let server: Server | undefined, dir: string;
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  if (server) {
    server.closeAllConnections();
    await new Promise<void>((done) => server!.close(() => done()));
    server = undefined;
  }
  if (dir) rmSync(dir, { recursive: true, force: true });
});
async function setup(mode = 'demo', remote?: Remote) {
  dir = mkdtempSync(join(tmpdir(), 'wa-test-'));
  let clock = now;
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  vi.stubEnv('WA_MODE', mode);
  vi.stubEnv('WA_GRAPH_VERSION', 'v27.0');
  const calls: any[] = [];
  const graph = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    // All business requests stay inside the test process.
    calls.push({
      url: String(url),
      auth: new Headers(init?.headers).get('authorization'),
      body: JSON.parse(String(init?.body)),
    });
    return Response.json({ messages: [{ id: 'wamid.accepted' }] });
  });
  const app = await createApp({ dataDir: 'data', stateDir: dir, now: () => clock, scryptN: 1024, remote });
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((done) => server!.once('listening', done));
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const request = async (
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
    method = body === undefined ? 'GET' : 'POST',
  ) => {
    const response = await http(base + path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    });
    const raw = await response.text();
    let json: any;
    try {
      json = JSON.parse(raw);
    } catch {
      /* text challenge / HTTP errors */
    }
    return { status: response.status, raw, json, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  const { username, password } = loadData('data').accounts.find((a) => a.learnerId === 'TA-2023')!;
  const login = await request('/api/login', { username, password });
  const student = { cookie: login.cookie, 'x-csrf-token': login.json.csrf };
  const share = async (fields: Record<string, unknown> = {}) => {
    const c = await request('/api/shares', { label: 'test', sections, hours: 720, pin: null, ...fields }, student);
    expect(c.status).toBe(201);
    const token = c.json.url.split('#')[1];
    const parent = await request('/api/parent/open', { token, pin: fields.pin });
    const path = '/api/parent/whatsapp/' + parent.json.children[0].ref;
    const headers = { cookie: parent.cookie, ...action };
    const run = (body?: unknown) => request(path, body, headers);
    const change = (method: string, b?: unknown, suffix = '') =>
      request('/api/shares/' + c.json.share.id + suffix, b, student, method);
    const invite = async (lang = 'ru') => {
      const r = await run({ ...start, lang });
      expect(r.json.subscription).toBeNull();
      return new URL(r.json.link).searchParams.get('text')!;
    };
    return { path, headers, run, token, change, invite };
  };
  let messageNo = 0;
  const post = (
    text: string,
    opts: {
      id?: string;
      bad?: boolean;
      age?: number;
      number?: string;
      user?: string;
      sender?: string;
      group?: boolean;
    } = {},
  ) => {
    const m = {
      type: 'text',
      id: opts.id ?? 'msg' + ++messageNo,
      timestamp: String(Math.floor((clock - (opts.age ?? 0)) / 1000)),
      from: opts.sender ?? phone,
      from_user_id: opts.user,
      group_id: opts.group ? 'a-group' : undefined,
      text: { body: text },
    };
    const body = {
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: opts.number ?? env.WA_PHONE_ID },
                messaging_product: 'whatsapp',
                messages: [m],
              },
            },
          ],
        },
      ],
    };
    const signature = createHmac('sha256', env.WA_APP_SECRET).update(JSON.stringify(body)).digest('hex');
    return request(webhook, body, { 'X-Hub-Signature-256': 'sha256=' + (opts.bad ? 'invalid' : signature) });
  };
  const dispatch = () => request(api + '/dispatch', {}, { Authorization: 'Bearer ' + env.WA_CRON_SECRET });
  const read = () => JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')).whatsapp;
  return {
    request,
    student,
    share,
    calls,
    graph,
    read,
    post,
    dispatch,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

describe('WhatsApp · family privacy and local demo', () => {
  it('disables incomplete or unsafe server configurations', () => {
    expect(readMode({})).toBe('demo');
    for (const override of [
      { WA_MODE: 'off' },
      { WA_ACCESS_TOKEN: '' },
      { WA_VERIFY_TOKEN: env.WA_CRON_SECRET },
      { WA_SITE_ORIGIN: 'http://example.org' },
      { WA_SITE_ORIGIN: 'https://example.org/family#anything' },
      { WA_STORAGE_KEY: 'invalid' },
    ])
      expect(readMode({ ...env, WA_MODE: 'live', ...override })).toBe('off');
  });
  it('hides WhatsApp when disabled', async () => {
    const h = await setup('off');
    expect((await (await h.share()).run()).status).toBe(404);
    expect((await h.request(webhook)).status).toBe(404);
  });
  it('requires an active matching family session and explicit allowed sections', async () => {
    const h = await setup();
    const s = await h.share({ pin: '3479' }),
      other = await h.share();
    expect((await h.request(s.path)).status).toBe(403);
    expect((await h.request(s.path, start, other.headers)).status).toBe(403);
    expect((await h.request(s.path, start, h.student)).status).toBe(403);
    expect((await h.request(s.path, start, { cookie: s.headers.cookie })).status).toBe(400);
    expect((await h.request(s.path, start, { ...s.headers, origin: 'https://outside.example' })).status).toBe(403);
    const coachOnly = await h.share({ sections: { ...sections, attendance: false, progress: false, coach: true } });
    expect((await coachOnly.run()).status).toBe(403);
    expect((await coachOnly.run(start)).status).toBe(403);
  });
  it('returns only a public project number for direct chat, keeping subscriptions separate', async () => {
    vi.stubEnv('WA_PUBLIC_NUMBER', '77000000003');
    const h = await setup(), s = await h.share();
    expect((await s.run()).json).toEqual({ mode: 'demo', chatNumber: '77000000003', subscription: null });
    expect(h.graph).not.toHaveBeenCalled();
  });
  it('hides malformed public contacts', async () => {
    vi.stubEnv('WA_PUBLIC_NUMBER', '77000000003?text=bad');
    const h = await setup(), s = await h.share();
    expect((await s.run()).json.chatNumber).toBeUndefined();
  });
  it('uses the configured Cloud API number for a live chat', async () => {
    vi.stubEnv('WA_PUBLIC_NUMBER', '77000000003');
    const h = await setup('live'), s = await h.share();
    expect((await s.run()).json.chatNumber).toBe(env.WA_NUMBER);
  });
  it('requires valid input and allows no external calls in the demo, including after STOP', async () => {
    const h = await setup(),
      s = await h.share();
    for (const patch of [
      { day: 7 },
      { day: -1 },
      { day: 1.5 },
      { lang: 'en' },
      { hour: 2 },
      { consent: false },
      { consent: 'true' },
    ])
      expect((await s.run({ ...start, ...patch })).status).toBe(400);
    const joined = await s.run({ ...start, lang: 'kk' });
    expect(joined.json).toMatchObject({ mode: 'demo', subscription: { lang: 'kk', day: 0, hour: 18 } });
    expect(joined.json.link).toBeUndefined();
    expect((await s.run(start)).status).toBe(409);
    for (const command of ['summary', 'switch', 'weekly', 'help', 'stop']) {
      const r = await s.run({ action: 'preview', command });
      expect(r.json.message).toMatch(/[әғқүұіө]/i);
      expect(r.raw).not.toMatch(/TA-2023|#|mailto:|http/);
    }
    expect((await s.run()).json.subscription).toBeNull();
    expect((await h.dispatch()).status).toBe(404);
    expect((await h.request(webhook)).status).toBe(404);
    expect(h.graph).not.toHaveBeenCalled();
  });
  it('rotates a neutral conversation starter weekly in both languages', async () => {
    const h = await setup('live'),
      s = await h.share();
    await h.post(await s.invite());
    await h.post('Вопрос недели');
    expect(h.calls[1].body.text.body).toContain(wording('ru', 'question', now));
    for (const lang of ['kk', 'ru'] as const) {
      const q = wording(lang, 'question', now);
      expect(q).toMatch(/\?$/);
      expect(q).not.toContain('http');
      expect(q).not.toBe(wording(lang, 'question', now + 7 * 86400000));
    }
  });
  it('uses Astana time across midnight and a Monday-based week', () => {
    expect(localSlot(Date.parse('2026-12-27T18:59:00Z'))).toEqual({ day: 0, hour: 23, week: '2026-12-21' });
    expect(localSlot(Date.parse('2026-12-27T19:00:00Z'))).toEqual({ day: 1, hour: 0, week: '2026-12-28' });
  });
});

describe('WhatsApp · signed Cloud API webhooks and dispatch with fake transport', () => {
  it('checks challenge, signature, destination, message type and explicit opt-in', async () => {
    const h = await setup('live'),
      s = await h.share();
    const q = webhook + '?hub.mode=subscribe&hub.challenge=713&hub.verify_token=';
    expect((await h.request(q + 'wrong')).status).toBe(403);
    expect((await h.request(q + env.WA_VERIFY_TOKEN)).raw).toBe('713');
    const text = await s.invite();
    expect(text).not.toContain(s.token);
    expect((await h.post(text, { bad: true })).status).toBe(403);
    await h.post(text, { number: '111' });
    await h.post(text, { group: true });
    await h.post(text.split(' ').slice(0, 2).join(' '));
    expect(h.calls).toHaveLength(0);
    expect((await s.run()).json.subscription).toBeNull();
    expect((await h.post(text, { id: 'one' })).status).toBe(200);
    await h.post(text, { id: 'one' });
    await h.post(text, { sender: '77000000003' });
    expect(h.calls).toHaveLength(1);
    expect((await s.run()).json.subscription.lang).toBe('ru');
    expect(JSON.stringify(h.read())).not.toContain(phone);
    expect(JSON.stringify(h.read())).not.toContain(text.split(' ')[1]);
    expect((await s.run({ action: 'preview', command: 'summary' })).status).toBe(400);
  });
  it('expires an invitation in five minutes, replaces older invitations and allows cancellation', async () => {
    const h = await setup('live'),
      s = await h.share();
    const first = await s.invite(),
      second = await s.invite();
    await h.post(first);
    h.advance(300000);
    await h.post(second);
    const third = await s.invite();
    await s.run({ action: 'stop' });
    await h.post(third);
    expect(h.calls).toHaveLength(0);
    expect((await s.run()).json.subscription).toBeNull();
  });
  it('shares only the public parent route and no student details, family tokens or chat history', async () => {
    const h = await setup('live'),
      s = await h.share({ pin: '3479' });
    const invite = await s.invite('kk');
    await h.post(invite, { user: bsuid });
    await h.post('Қорытынды', { user: bsuid, sender: '' });
    expect(h.calls[1].body).toMatchObject({ recipient: bsuid, type: 'text', text: { preview_url: false } });
    expect(h.calls[1].body.text.body).toContain('https://school.example/family');
    await h.post('Баланы ауыстыру', { user: bsuid });
    await h.post('private input to discard', { user: bsuid });
    for (const secret of [s.token, '#', '3479', 'TA-2023', 'private input to discard', invite]) {
      expect(JSON.stringify(h.calls.map((x) => x.body.text))).not.toContain(secret);
    }
    for (const value of [bsuid, phone, 'private input to discard', s.token])
      expect(JSON.stringify(h.read())).not.toContain(value);
    await h.post('Тоқта!');
    expect((await s.run()).json.subscription).toBeNull();
    expect((await h.dispatch()).json.accepted).toBe(0);
  });
  it('accepts only an authenticated scheduler and claims each weekly slot once', async () => {
    const h = await setup('live'),
      s = await h.share();
    await h.post(await s.invite());
    expect((await h.request(api + '/dispatch', {})).status).toBe(403);
    expect((await h.dispatch()).json).toEqual({ accepted: 1, failed: 0 });
    expect(h.calls[1]).toMatchObject({
      url: 'https://graph.facebook.com/v27.0/100500/messages',
      auth: 'Bearer ' + env.WA_ACCESS_TOKEN,
      body: { type: 'template', to: phone, template: { name: env.WA_TEMPLATE_RU, language: { code: 'ru' } } },
    });
    expect((await h.dispatch()).json.accepted).toBe(0);
    h.advance(7 * 86400000);
    expect((await h.dispatch()).json.accepted).toBe(1);
    expect(h.calls).toHaveLength(3);
  });
  it('coalesces reminders for two family links and stops both through the chat', async () => {
    const h = await setup('live'),
      a = await h.share(),
      b = await h.share();
    await h.post(await a.invite());
    await h.post(await b.invite());
    expect((await h.dispatch()).json.accepted).toBe(1);
    await h.post('СТОП.');
    expect((await a.run()).json.subscription).toBeNull();
    expect((await b.run()).json.subscription).toBeNull();
    expect(h.read().active).toHaveLength(0);
  });
  it('handles late opt-outs silently and never replies to stale requests', async () => {
    const h = await setup('live'),
      s = await h.share();
    await h.post(await s.invite());
    await h.post('Сводка', { age: 86400000 });
    await h.post('STOP', { age: 86400001 });
    expect(h.calls).toHaveLength(1);
    expect((await s.run()).json.subscription).toBeNull();
  });
  it('closes a locked family link immediately including the saved recipient', async () => {
    const h = await setup('live'),
      s = await h.share({ pin: '6360' });
    await h.post(await s.invite());
    for (let i = 0; i < 5; i++) await h.request('/api/parent/open', { token: s.token, pin: '0000' });
    expect(h.read().active).toHaveLength(0);
    expect((await s.run()).status).toBe(403);
    expect((await h.dispatch()).json.accepted).toBe(0);
  });
  it('removes subscriptions on rotation, revocation and permission changes', async () => {
    const h = await setup('live');
    for (const reason of ['rotate', 'delete', 'limited', 'all']) {
      const s = await h.share();
      await h.post(await s.invite());
      if (reason === 'rotate') await s.change('POST', {}, '/rotate');
      if (reason === 'delete') await s.change('DELETE');
      if (reason === 'limited')
        await s.change('PATCH', { sections: { ...sections, progress: false, attendance: false, schedule: true } });
      if (reason === 'all') await h.request('/api/shares', undefined, h.student, 'DELETE');
      expect((await s.run()).status).toBe(403);
      expect(h.read().active).toHaveLength(0);
      expect((await h.dispatch()).json.accepted).toBe(0);
    }
  });
  it('honors shortened expiry and never extends consent automatically', async () => {
    const h = await setup('live'),
      a = await h.share({ hours: 1 }),
      b = await h.share();
    await h.post(await a.invite());
    await h.post(await b.invite());
    await a.change('PATCH', { hours: 720 });
    await b.change('PATCH', { hours: 1 });
    h.advance(7 * 86400000);
    expect((await h.dispatch()).json.accepted).toBe(0);
    expect(h.read().active).toHaveLength(0);
  });
  it('never sends before conditional remote persistence succeeds', async () => {
    let stored: string | null = null,
      conflict = false;
    const h = await setup('live', {
      load: async () => stored,
      save: async (s) => {
        if (conflict) return false;
        stored = s;
        return true;
      },
    });
    const s = await h.share(),
      text = await s.invite();
    conflict = true;
    expect((await h.post(text, { id: 'retry' })).status).toBe(503);
    expect(h.graph).not.toHaveBeenCalled();
    conflict = false;
    expect((await h.post(text, { id: 'retry' })).status).toBe(200);
    conflict = true;
    expect((await h.dispatch()).status).toBe(503);
    expect(h.calls).toHaveLength(1);
    conflict = false;
    expect((await h.dispatch()).json.accepted).toBe(1);
  });
  it('counts provider failures without automatic repeat delivery', async () => {
    const h = await setup('live'),
      s = await h.share();
    await h.post(await s.invite());
    h.graph.mockRejectedValueOnce(new Error('network'));
    expect((await h.dispatch()).json).toEqual({ accepted: 0, failed: 1 });
    expect((await h.dispatch()).json).toEqual({ accepted: 0, failed: 0 });
  });
});
