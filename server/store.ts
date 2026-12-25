import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ShareSections, TelegramCategory } from '../shared/contracts';
import type { PasswordHash } from './security';

export type StoredShare = {
  id: string; learnerId: string; label: string; sections: ShareSections;
  tokenHash: string; retiredHashes: string[]; pin: PasswordHash | null; pinFails: number;
  createdAt: number; expiresAt: number; revokedAt: number | null; openCount: number; lastOpenedAt: number | null;
};
export type Prefs = { showPairToFriends: boolean; hiddenRequests: string[] };
/** Привязки Telegram. Коды, ссылки и идентификаторы лежат только хешами */
export type TelegramState = {
  bot: { username: string; seenAt: number } | null;
  links: { learnerId: string; subjectHash: string; userHash: string; createdAt: number; notify: TelegramCategory[] }[];
  codes: { learnerId: string; hashes: string[]; expiresAt: number; target: string | null }[];
  outbox: { id: string; subjectHash: string; state: 'queued' | 'sent' | 'failed'; createdAt: number }[];
};
type State = { version: 1; passwords: Record<string, PasswordHash>; shares: StoredShare[]; prefs: Record<string, Prefs>; telegram?: TelegramState };

/** Состояние приложения одним JSON-файлом: ставится без установки БД на любом iMac */
export class Store {
  state: State = { version: 1, passwords: {}, shares: [], prefs: {} };
  private file: string;
  constructor(private dir: string) {
    this.file = join(dir, 'state.json');
    try {
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as State;
      if (raw.version === 1) this.state = raw;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`Файл состояния повреждён: ${this.file}. Запусти «bash start.sh --reset».`);
    }
  }
  prefs(learnerId: string): Prefs {
    return (this.state.prefs[learnerId] ??= { showPairToFriends: false, hiddenRequests: [] });
  }
  /** Запись через временный файл: обрыв питания не оставит половину JSON */
  save() {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.state), { mode: 0o600 });
    renameSync(tmp, this.file);
  }
}
