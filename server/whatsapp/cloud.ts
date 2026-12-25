import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export type Lang = 'ru' | 'kk';
export type Cloud = {
  phoneId: string;
  number: string;
  access: string;
  appSecret: string;
  verify: string;
  cron: string;
  key: Buffer;
  origin: string;
  version: string;
  template: Record<Lang, string>;
  help: string;
};
export type Mode = 'demo' | 'off' | Cloud;

// Real messaging is an explicit deployment choice. Never fall back to a fake success.
export function readMode(env: NodeJS.ProcessEnv): Mode {
  if (!env.WA_MODE || env.WA_MODE === 'demo') return 'demo';
  if (env.WA_MODE !== 'live') return 'off';
  const get = (k: string) => env['WA_' + k]?.trim() ?? '';
  const key = get('STORAGE_KEY'),
    version = get('GRAPH_VERSION') || 'v27.0';
  const phoneId = get('PHONE_ID'),
    number = get('NUMBER'),
    origin = get('SITE_ORIGIN');
  const template = { ru: get('TEMPLATE_RU'), kk: get('TEMPLATE_KK') };
  const access = get('ACCESS_TOKEN'),
    appSecret = get('APP_SECRET'),
    verify = get('VERIFY_TOKEN'),
    cron = get('CRON_SECRET');
  const help = get('SUPPORT_EMAIL');
  if (
    ![appSecret, verify, cron, access].every((x) => x.length >= 20) ||
    new Set([appSecret, verify, cron, access]).size !== 4 ||
    !/^[0-9a-f]{64}$/i.test(key) ||
    !/^[0-9]{5,25}$/.test(phoneId) ||
    !/^[1-9]\d{6,14}$/.test(number) ||
    !/^v\d{1,3}\.\d$/.test(version) ||
    !Object.values(template).every((x) => /^[a-z0-9_]{1,150}$/.test(x)) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(help)
  )
    return 'off';
  try {
    const u = new URL(origin);
    if (u.protocol !== 'https:' || u.origin !== origin) return 'off';
  } catch {
    return 'off';
  }
  return {
    phoneId,
    number,
    access,
    appSecret,
    verify,
    cron,
    key: Buffer.from(key, 'hex'),
    origin,
    version,
    template,
    help,
  };
}

export function signed(raw: Buffer, signature: string, secret: string) {
  const expected = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw).digest('hex'));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function seal(recipient: string, cfg: Cloud, shareId: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', cfg.key, iv);
  c.setAAD(Buffer.from(shareId));
  const data = Buffer.concat([c.update(recipient, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64url');
}
export function unseal(blob: string, cfg: Cloud, shareId: string) {
  const b = Buffer.from(blob, 'base64url');
  const d = createDecipheriv('aes-256-gcm', cfg.key, b.subarray(0, 12));
  d.setAAD(Buffer.from(shareId));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
export const contactId = (to: string, cfg: Cloud) =>
  createHmac('sha256', cfg.key)
    .update('qadam-wa-recipient:' + to)
    .digest('hex');

type Incoming = { id: string; text: string; to: string; aliases: string[]; sent: number };
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const isPhone = (v: unknown): v is string => typeof v === 'string' && /^[1-9]\d{6,14}$/.test(v);
const isBsuid = (v: unknown): v is string => typeof v === 'string' && /^[A-Z]{2}\.[a-zA-Z0-9]{1,128}$/.test(v);
export function incoming(body: any, cfg: Cloud): Incoming[] {
  const messages: Incoming[] = [];
  if (body?.object !== 'whatsapp_business_account') return messages;
  for (const e of list(body.entry))
    for (const change of list(e?.changes)) {
      const v = change?.value;
      if (
        change?.field !== 'messages' ||
        v?.metadata?.phone_number_id !== cfg.phoneId ||
        v?.messaging_product !== 'whatsapp'
      )
        continue;
      for (const m of list(v.messages)) {
        if (
          m?.type !== 'text' ||
          m.group_id ||
          typeof m.id !== 'string' ||
          !m.id ||
          m.id.length > 512 ||
          typeof m.text?.body !== 'string' ||
          !/^\d{10}$/.test(String(m.timestamp))
        )
          continue;
        const aliases = [isBsuid(m.from_user_id) ? m.from_user_id : '', isPhone(m.from) ? m.from : ''].filter(
          Boolean,
        );
        if (aliases[0])
          messages.push({
            id: m.id,
            text: m.text.body.trim(),
            to: aliases[0],
            aliases,
            sent: Number(m.timestamp) * 1000,
          });
      }
    }
  return messages;
}

// Only two outbound types. A weekly template has static content & a pre-approved public /family button.
export type Content = { weekly: Lang } | { reply: string };
export async function transmit(cfg: Cloud, to: string, content: Content, send: typeof fetch = fetch) {
  if (!isBsuid(to) && !isPhone(to)) return false;
  const data = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    ...(isBsuid(to) ? { recipient: to } : { to }),
    ...('weekly' in content
      ? { type: 'template', template: { name: cfg.template[content.weekly], language: { code: content.weekly } } }
      : { type: 'text', text: { body: content.reply, preview_url: false } }),
  };
  try {
    const r = await send('https://graph.facebook.com/' + cfg.version + '/' + cfg.phoneId + '/messages', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
      headers: { Authorization: 'Bearer ' + cfg.access, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!r.ok) return false;
    const result = (await r.json()) as { messages?: { id?: string }[] };
    return !!result.messages?.[0]?.id; // accepted by Meta, not proof of delivery
  } catch {
    return false;
  }
}
