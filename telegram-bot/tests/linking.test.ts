import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { LinkService, LocalLinkGateway, normalizeCode } from "../src/services/linking.js";
import { Storage } from "../src/services/storage.js";
import { redact } from "../src/utils/log.js";

const setup = () => {
  const storage = new Storage(":memory:");
  let time = 1_000_000;
  const now = () => time;
  const gateway = new LocalLinkGateway(storage, now);
  return { storage, gateway, links: new LinkService(storage, gateway, now), skip: (ms: number) => { time += ms; } };
};
const MIN = 60_000;

test("код одноразовый", async () => {
  const { gateway, links, storage } = setup();
  const { code } = gateway.issue("TA-2018");
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal((await links.tryLink(1, code)).ok, true);
  assert.equal(storage.getSubject(1), "TA-2018");
  assert.equal((await links.tryLink(2, code)).ok, false);
  assert.equal(storage.getSubject(2), null);
});

test("код действует 5 минут", async () => {
  const a = setup();
  const first = a.gateway.issue("TA-2018");
  a.skip(5 * MIN - 1);
  assert.equal((await a.links.tryLink(1, first.code)).ok, true);
  const b = setup();
  const second = b.gateway.issue("TA-2018");
  b.skip(5 * MIN);
  assert.equal((await b.links.tryLink(1, second.code)).ok, false);
});

test("новый код отменяет прежний, код не хранится открыто", async () => {
  const { gateway, links, storage } = setup();
  const old = gateway.issue("TA-2018"), fresh = gateway.issue("TA-2018");
  assert.ok(!JSON.stringify(storage.db.prepare("SELECT * FROM codes").all()).includes(fresh.code.slice(0, 4) + fresh.code.slice(5)));
  assert.equal((await links.tryLink(1, old.code)).ok, false);
  assert.equal((await links.tryLink(1, fresh.code)).ok, true);
});

test("после 5 ошибок даже верный код не принимается 15 минут", async () => {
  const { gateway, links, skip } = setup();
  for (let i = 0; i < 4; i++) assert.deepEqual(await links.tryLink(1, "AAAA-AAAA"), { ok: false, reason: "invalid", attemptsLeft: 4 - i });
  assert.equal(((await links.tryLink(1, "AAAA-AAAA")) as { reason: string }).reason, "blocked");
  assert.equal(((await links.tryLink(1, gateway.issue("TA-2018").code)) as { reason: string }).reason, "blocked");
  assert.equal((await links.tryLink(2, gateway.issue("TA-2018").code)).ok, true, "другой пользователь не заблокирован");
  skip(15 * MIN + 1);
  assert.equal((await links.tryLink(1, gateway.issue("TA-2020").code)).ok, true);
});

test("привязка, настройки и блокировка переживают перезапуск; CLI и бот работают с одним файлом", async () => {
  const dir = mkdtempSync(join(tmpdir(), "qadam-"));
  const file = join(dir, "q.sqlite");
  const bot = new Storage(file), cli = new Storage(file);
  const { code } = new LocalLinkGateway(cli).issue("TA-2030");
  assert.equal((await new LinkService(bot, new LocalLinkGateway(bot)).tryLink(7, code)).ok, true);
  bot.setNotifyPref(7, "hour", true); bot.setLang(7, "kk");
  bot.close(); cli.close();
  const again = new Storage(file);
  assert.deepEqual([again.getSubject(7), again.getNotifyPref(7, "hour"), again.getLang(7)], ["TA-2030", true, "kk"]);
  again.unlink(7);
  assert.deepEqual([again.getSubject(7), again.getNotifyPref(7, "hour")], [null, null]);
  again.close(); rmSync(dir, { recursive: true });
});

test("ID и логин кодом не считаются", () => {
  for (const x of ["TA-2018", "zhasmin.utebaeva", "привет", "", "ABCD-EFG0"]) assert.equal(normalizeCode(x), null, x);
  assert.equal(normalizeCode(" abcd efgh "), "ABCD-EFGH");
});

test("секреты не попадают в лог", () => {
  const token = "1234567890:AAHabcdefghijklmnopqrstuvwxyz0123456";
  const out = redact(new Error(`https://api.telegram.org/bot${token}/x Bearer secret-key ABCD-EFGH`));
  assert.ok(!out.includes(token) && !out.includes("secret-key") && !out.includes("ABCD-EFGH"));
});
