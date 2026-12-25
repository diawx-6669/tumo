import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
// @ts-expect-error обычный скрипт без типов
import { findSecrets } from '../../scripts/secrets.mjs';

it('секрет находится по имени файла, сам секрет в отчёт не попадает', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qadam-zip-')), token = `123456789:AA${'x'.repeat(33)}`;
  mkdirSync(join(dir, 'a'));
  writeFileSync(join(dir, 'a', 'bot.ts'), `const t = '${token}'`);
  writeFileSync(join(dir, '.env'), 'X=1');
  writeFileSync(join(dir, 'ok.md'), 'обычный текст');
  const found: string[] = findSecrets([dir]);
  expect(found.length).toBe(2);
  expect(found.join()).toContain('bot.ts');
  expect(found.join()).not.toContain(token);
});
it('в исходниках проекта секретов нет', () => { expect(findSecrets(['client', 'server', 'shared', 'scripts', 'docs', 'fixtures', 'README.md', 'start.sh', 'package.json'])).toEqual([]); });

it('пропускает только пустой пример настроек и отклоняет заполненный ключ WhatsApp', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qadam-wa-zip-'));
  const file = join(dir, '.env.example');
  writeFileSync(file, '# server only\nWA_APP_SECRET=\nWA_VERIFY_TOKEN=\n');
  expect(findSecrets([dir])).toEqual([]);
  const fake = 'x'.repeat(32);
  writeFileSync(file, 'WA_APP_SECRET=' + fake);
  writeFileSync(join(dir, 'other.md'), 'WA_VERIFY_TOKEN=' + fake);
  const found: string[] = findSecrets([dir]);
  expect(found.join()).toContain('.env.example');
  expect(found.join()).toContain('other.md');
  expect(found.join()).not.toContain(fake);
});
