/* Вход для Vercel: тот же сервер, но состояние лежит в закрытом Vercel Blob. На iMac жюри этот файл не используется */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, put } from '@vercel/blob';
import { createApp, type Remote } from './app';

const FILE = process.env.STATE_FILE ?? 'state.json';
let etag: string | undefined;
const remote: Remote = {
  async load() {
    const r = await get(FILE, { access: 'private', useCache: false });
    etag = r?.blob.etag.replace(/^W\//, ''); // при сжатии приходит «слабый» ETag, для записи нужен обычный
    return r?.stream ? new Response(r.stream).text() : null;
  },
  async save(text) {
    try {
      const r = await put(FILE, text, { access: 'private', contentType: 'application/json', allowOverwrite: !!etag, ...(etag ? { ifMatch: etag } : {}) });
      etag = r.etag;
      return true;
    } catch (e) {
      console.error('[qadam] состояние не записано:', (e as Error).message);
      return false;
    }
  },
};

const here = dirname(fileURLToPath(import.meta.url));
let app: ReturnType<typeof createApp> | undefined;
export default async (req: IncomingMessage, res: ServerResponse) => {
  app ??= createApp({ dataDir: join(here, 'data'), stateDir: '/tmp/qadam', bot: { key: process.env.API_SERVICE_KEY || undefined, username: process.env.TELEGRAM_BOT_USERNAME || undefined }, publicDir: join(here, 'public'), remote }).catch((e) => { app = undefined; throw e; });
  (await app)(req, res);
};
