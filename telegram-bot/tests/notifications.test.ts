import assert from "node:assert/strict";
import { test } from "node:test";
import { DateTime } from "luxon";
import { NotificationScheduler, rememberExistingAttempts } from "../src/notifications/scheduler.js";
import { CATEGORIES } from "../src/notifications/messages.js";
import { dictionaries } from "../src/locales/index.js";
import type { Activity, DataProvider } from "../src/providers/types.js";
import { LocalPrefs } from "../src/services/prefs.js";
import { Storage } from "../src/services/storage.js";
import { harness, images, provider } from "./helpers.js";

async function setup(learner: string, time: string, p: DataProvider = provider, on: readonly string[] = CATEGORIES) {
  const storage = new Storage(":memory:");
  storage.link(1, learner, 1);
  for (const c of on) storage.setNotifyPref(1, c, true);
  await rememberExistingAttempts(p, storage, 1, learner);
  const sent: string[] = [];
  const state = { time };
  const scheduler = new NotificationScheduler({
    storage, prefs: new LocalPrefs(storage, CATEGORIES), viewFor: (_i, s, lang) => ({ p, s, lang, t: dictionaries[lang], images }),
    send: async (_id, n) => { sent.push(n.text); }, clock: () => DateTime.fromISO(state.time, { zone: "Asia/Almaty" }),
  });
  return { storage, sent, scheduler, state };
}

test("напоминание за час приходит один раз, даже после перезапуска", async () => {
  const s = await setup("TA-2023", "2026-12-25T13:29", provider, ["hour"]);
  await s.scheduler.tick(); assert.equal(s.sent.length, 0);
  s.state.time = "2026-12-25T13:30"; await s.scheduler.tick(); await s.scheduler.tick();
  assert.equal(s.sent.length, 1); assert.match(s.sent[0]!, /через час/); assert.match(s.sent[0]!, /кабинет 9/);
});

test("риск Freeze — один раз; без риска не приходит", async () => {
  const risky = await setup("TA-2005", "2026-12-25T12:00", provider, ["freeze"]);
  await risky.scheduler.tick(); await risky.scheduler.tick(); assert.equal(risky.sent.length, 1);
  const calm = await setup("TA-2020", "2026-12-25T12:00", provider, ["freeze"]);
  await calm.scheduler.tick(); assert.equal(calm.sent.length, 0);
});

test("по умолчанию всё выключено", async () => {
  const s = await setup("TA-2005", "2026-12-25T12:00", provider, []);
  assert.equal(await s.scheduler.tick(), 0);
});

test("новое замечание приходит, старые — нет; выключенное не догоняет", async () => {
  let extra = false;
  const live = Object.create(provider) as DataProvider;
  live.getActivities = async (id) => (await provider.getActivities(id)).map((a): Activity => a.id === "GENAI-04" && extra
    ? { ...a, attempts: [...a.attempts, { number: 2, date: "2026-12-22", status: "Reject", feedback: "Тест <b>" }] } : a);
  const s = await setup("TA-2023", "2026-12-25T12:00", live, ["feedback"]);
  await s.scheduler.tick(); assert.equal(s.sent.length, 0);
  extra = true; await s.scheduler.tick(); await s.scheduler.tick();
  assert.equal(s.sent.length, 1); assert.match(s.sent[0]!, /Тест &lt;b&gt;/);
  const off = await setup("TA-2023", "2026-12-25T12:00", provider, []);
  (off.scheduler as unknown as { d: { viewFor: unknown } }).d.viewFor = (_i: number, sub: string, lang: "ru") => ({ p: live, s: sub, lang, t: dictionaries[lang], images });
  await off.scheduler.tick(); off.storage.setNotifyPref(1, "feedback", true); await off.scheduler.tick();
  assert.equal(off.sent.length, 0);
});

test("при сбое отправки уведомление повторится", async () => {
  const s = await setup("TA-2005", "2026-12-25T12:00", provider, ["freeze"]);
  const d = (s.scheduler as unknown as { d: { send: unknown } }).d;
  const ok = d.send;
  d.send = async () => { throw new Error("network"); };
  await s.scheduler.tick(); d.send = ok; await s.scheduler.tick();
  assert.equal(s.sent.length, 1);
});

test("примеры строятся на данных ученика, несуществующее событие не выдумывается", async () => {
  const h = harness();
  h.link(1, "TA-2023");
  await h.press(1, "o:p:feedback"); assert.match(h.screen().text, /чужие фото/);
  await h.press(1, "o:p:freeze"); assert.match(h.screen().text, /не было бы/);
  await h.press(1, "o:s:hour"); assert.match(h.toast()!, /Отправил/);
  h.link(2, "TA-2005"); await h.press(2, "o:p:freeze"); assert.match(h.screen().text, /Есть риск Freeze/);
});

test("настройки уведомлений переключаются", async () => {
  const h = harness();
  h.link(1, "TA-2023");
  await h.press(1, "o:t:hour"); assert.equal(h.storage.getNotifyPref(1, "hour"), true);
  await h.press(1, "o:t:hour"); assert.equal(h.storage.getNotifyPref(1, "hour"), false);
  await h.press(1, "o:all:1"); assert.ok(CATEGORIES.every((c) => h.storage.getNotifyPref(1, c)));
});
