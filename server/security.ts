import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export type PasswordHash = { salt: string; hash: string; n: number };

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
/** Токены и ID сессий храним только так: утечка файла состояния не даёт рабочих ссылок */
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(sha256(a)), y = Buffer.from(sha256(b));
  return timingSafeEqual(x, y);
};

const derive = (password: string, salt: string, n: number) =>
  new Promise<Buffer>((ok, fail) => scrypt(password, salt, 32, { N: n, r: 8, p: 1, maxmem: 256 * n * 8 }, (e, k) => (e ? fail(e) : ok(k))));

export const hashPassword = async (password: string, n: number): Promise<PasswordHash> => {
  const salt = randomBytes(16).toString('hex');
  return { salt, n, hash: (await derive(password, salt, n)).toString('hex') };
};
export const verifyPassword = async (password: string, stored: PasswordHash) =>
  timingSafeEqual(await derive(password, stored.salt, stored.n), Buffer.from(stored.hash, 'hex'));

/** Ограничение попыток: после limit неудач пауза base секунд, дальше удваивается до 15 минут */
export class Limiter {
  private hits = new Map<string, { fails: number; until: number; seen: number }>();
  constructor(private limit: number, private baseSec: number, private now: () => number) {}
  retryAfter(key: string): number {
    const h = this.hits.get(key);
    return h && h.until > this.now() ? Math.ceil((h.until - this.now()) / 1000) : 0;
  }
  fail(key: string) {
    const t = this.now();
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (t - v.seen > 900_000) this.hits.delete(k);
    const old = this.hits.get(key);
    const h = old && t - old.seen < 900_000 ? old : { fails: 0, until: 0, seen: t };
    h.fails += 1;
    h.seen = t;
    if (h.fails >= this.limit) h.until = t + Math.min(900, this.baseSec * 2 ** (h.fails - this.limit)) * 1000;
    this.hits.set(key, h);
  }
  clear(key: string) { this.hits.delete(key); }
}

export const parseCookies = (header: string | undefined): Record<string, string> =>
  Object.fromEntries((header ?? '').split(';').map((p) => p.trim().split('=')).filter((p) => p.length === 2) as [string, string][]);
