import type { Request, Response, Router } from 'express';
import type { Store, StoredShare } from '../store';
import { Limiter, safeEqual, sha256 } from '../security';
import { incoming, readMode, signed, transmit, unseal } from './cloud';
import {
  blank,
  cancel,
  canUse,
  claimDue,
  commandOf,
  enroll,
  handleText,
  issue,
  optIn,
  prune,
  settings,
  wording,
  type Channel,
  type Command,
} from './flow';

type Hooks = {
  store: Store;
  now: () => number;
  active: (share: StoredShare) => boolean;
  family: (req: Request) => { opened: { ref: string; shareId: string; tokenHash: string }[] } | null;
};
function channel(store: Store) {
  // Remote deployments can replace the whole state between requests.
  return store.state as typeof store.state & { whatsapp?: Channel };
}
export function clearWhatsApp(store: Store, id: string) {
  const db = channel(store).whatsapp;
  if (db) {
    cancel(db, id, 'live');
    cancel(db, id, 'demo');
  }
}

export function mountWhatsApp(api: Router, { store, now, active, family }: Hooks) {
  const modeSetting = readMode(process.env);
  if (modeSetting === 'off') return;
  const config = modeSetting;
  const mode = config === 'demo' ? 'demo' : 'live';
  // Public project contact only. A chat link never contains a family's number or access token.
  const projectNumber = config === 'demo' ? (process.env.WA_PUBLIC_NUMBER ?? '77073881220').trim() : config.number;
  const chatNumber = /^[1-9]\d{6,14}$/.test(projectNumber) ? projectNumber : undefined;
  const limit = new Limiter(8, 60, now);
  const data = () => {
    const db = channel(store).whatsapp ?? blank();
    prune(db, store.state.shares, now(), active);
    return db;
  };
  const save = (db: Channel) => {
    channel(store).whatsapp = db;
    store.save();
  };
  const challenge = '/whatsapp/webhook';
  const parent = '/parent/whatsapp/:ref';
  api.route(parent).get(settingsPage).post(settingsPage);

  function settingsPage(req: Request, res: Response) {
    const opened = family(req)?.opened.find((x) => x.ref === req.params.ref);
    const s = opened && store.state.shares.find((x) => x.id === opened.shareId && x.tokenHash === opened.tokenHash);
    if (!s || !active(s) || !canUse(s)) return res.status(403).json({ closed: true });
    const db = data();
    const current = () => db.active.find((x) => x.share === s.id && x.mode === mode);
    const status = (extra: object = {}) => {
      const sub = current();
      return res.json({
        mode,
        chatNumber,
        subscription: sub
          ? { day: sub.day, hour: sub.hour, lang: sub.lang, until: Math.min(s.expiresAt, sub.until) }
          : null,
        ...extra,
      });
    };
    if (req.method === 'GET') return status();
    if (!req.is('application/json') || req.get('X-Qadam-Action') !== 'whatsapp' || !req.body)
      return res.sendStatus(400);
    const { action } = req.body;
    if (action === 'stop') {
      cancel(db, s.id, mode);
      save(db);
      return status();
    }
    if (action === 'start') {
      const input = settings(req.body);
      if (!input) return res.sendStatus(400);
      if (current()) return res.sendStatus(409);
      if (limit.retryAfter(s.id)) return res.sendStatus(429);
      limit.fail(s.id);
      const { token, deadline } = issue(db, s, input, now(), mode);
      const text = optIn(token, input.lang);
      if (config === 'demo') {
        // No phone number, network transport or real account required.
        enroll(db, text, 'demo:' + s.id, ['demo:' + s.id], now(), null);
        save(db);
        return status({ message: wording(input.lang, 'joined', now()) });
      }
      save(db);
      return status({ link: 'https://wa.me/' + config.number + '?text=' + encodeURIComponent(text), deadline });
    }
    if (action === 'preview' && config === 'demo') {
      const sub = current();
      const command = req.body.command as Command;
      if (!sub || !['weekly', 'summary', 'question', 'switch', 'stop', 'help'].includes(command))
        return res.sendStatus(400);
      const message = wording(sub.lang, command, now());
      if (command === 'stop') {
        cancel(db, s.id, mode);
        save(db);
      }
      return status({ message });
    }
    return res.sendStatus(400);
  }

  if (config === 'demo') return;
  const cfg = config;
  // Persist message IDs / delivery slots before sending. If a remote write conflicts,
  // no outgoing HTTP request is made. Failed attempts require manual review.
  async function claim(db: Channel, res: Response) {
    channel(store).whatsapp = db;
    if (res.locals.waCheckpoint) return (await res.locals.waCheckpoint()) as boolean;
    store.save();
    return true;
  }

  api.get(challenge, (req, res) => {
    const q = req.query;
    if (
      q['hub.mode'] !== 'subscribe' ||
      !safeEqual(String(q['hub.verify_token'] ?? ''), cfg.verify) ||
      typeof q['hub.challenge'] !== 'string'
    )
      return res.sendStatus(403);
    return res.type('text/plain').send(q['hub.challenge']);
  });
  api.post(challenge, async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !signed(req.body, req.get('X-Hub-Signature-256') ?? '', cfg.appSecret))
      return res.sendStatus(403);
    let body: unknown;
    try {
      body = JSON.parse(req.body.toString('utf8'));
    } catch {
      return res.sendStatus(400);
    }
    const db = data();
    const replies = new Map<string, string>();
    let dirty = false;
    for (const m of incoming(body, cfg)) {
      const age = now() - m.sent;
      const hash = sha256(m.id);
      if (age < -120_000 || db.events.some((e) => e.hash === hash)) continue;
      if (age >= 86_340_000 && commandOf(m.text) !== 'stop') continue;
      const reply = handleText(db, m.text, m.to, m.aliases, now(), cfg);
      if (!reply) continue;
      db.events.push({ hash, until: now() + 86_400_000 });
      dirty = true;
      // Old opt-outs are honored silently. Never send service replies outside the window.
      if (age < 86_340_000) replies.set(m.to, reply);
      else replies.delete(m.to);
    }
    if (!dirty) return res.sendStatus(200);
    if (!(await claim(db, res))) return res.sendStatus(503);
    await Promise.all([...replies].map(([to, reply]) => transmit(cfg, to, { reply })));
    return res.sendStatus(200);
  });
  api.post('/whatsapp/dispatch', async (req, res) => {
    if (!safeEqual(req.get('authorization') ?? '', 'Bearer ' + cfg.cron)) return res.sendStatus(403);
    const before = JSON.stringify(channel(store).whatsapp);
    const db = data();
    const batch = claimDue(db, now());
    if (!batch.length && (!before || before === JSON.stringify(db))) return res.json({ accepted: 0, failed: 0 });
    if (!(await claim(db, res))) return res.sendStatus(503);
    const results = await Promise.all(
      batch.map(async (sub) => {
        const s = store.state.shares.find((x) => x.id === sub.share);
        if (
          !s ||
          !active(s) ||
          s.tokenHash !== sub.revision ||
          !canUse(s) ||
          !db.active.includes(sub) ||
          sub.until <= now()
        )
          return false;
        try {
          return await transmit(cfg, unseal(sub.sealed, cfg, sub.share), { weekly: sub.lang });
        } catch {
          return false;
        }
      }),
    );
    const accepted = results.filter(Boolean).length;
    return res.json({ accepted, failed: results.length - accepted });
  });
}
