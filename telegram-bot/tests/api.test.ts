import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createMockApi } from "../scripts/mock-api.js";
import { loadConfig } from "../src/config/env.js";
import { ApiClient, ApiDataProvider } from "../src/providers/api.js";
import { ApiLinkGateway } from "../src/services/linking.js";
import { Outbox } from "../src/services/outbox.js";
import { ApiPrefs } from "../src/services/prefs.js";
import { targetToRoute } from "../src/bot/site-links.js";
import { harness, provider } from "./helpers.js";

const api = createMockApi("test-service-key");
let base = "";
before(async () => { await new Promise<void>((r) => api.server.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${(api.server.address() as AddressInfo).port}`; });
after(() => { api.server.close(); });
const viaApi = (key = "test-service-key", siteUrl = "", from = base) => {
  const client = new ApiClient(from, key);
  const h = harness({ provider: new ApiDataProvider(client), gateway: new ApiLinkGateway(client), prefs: new ApiPrefs(client), siteUrl });
  /** Код с сайта и «Да, это мой профиль». */
  const join = async (uid: number, id: string, target?: string) => { await h.text(uid, api.issue(id, target)); await h.press(uid, "lk:yes"); };
  return { ...h, client, join };
};

test("режим api показывает те же экраны, что и local", async () => {
  for (const id of ["TA-2023", "TA-2005", "TA-2046", "TA-2012", "TA-2041", "TA-2030"]) {
    const a = viaApi(), l = harness();
    await a.join(1, id);
    assert.notEqual(a.storage.getSubject(1), id, "бот не знает ID ученика");
    l.link(1, id);
    for (const data of ["m", "s:w:0", "a:all", "a:freeze", "t", "t:l:q:0", "w", "w:options", "w:hist", "p", "p:ach", "n:why", "g:mine", "o:p:weekly"]) {
      await a.press(1, data); await l.press(1, data);
      assert.deepEqual(a.screen(), l.screen(), `${id} ${data}`);
    }
  }
});

test("отзыв на сайте сразу закрывает бота", async () => {
  const h = viaApi();
  await h.join(1, "TA-2023");
  api.revoke("TA-2023");
  await h.press(1, "a:all");
  assert.match(h.screen().text, /Аккаунт отключён/); assert.equal(h.storage.getSubject(1), null);
});

test("сайт недоступен или ключ неверный — понятное сообщение, привязка сохраняется", async () => {
  const h = viaApi();
  await h.join(1, "TA-2023");
  const down = new ApiClient("http://127.0.0.1:9", "k");
  const broken = harness({ provider: new ApiDataProvider(down), gateway: new ApiLinkGateway(down), storage: h.storage });
  await broken.press(1, "m"); assert.match(broken.screen().text, /Не получилось загрузить/); assert.ok(h.storage.getSubject(1));
  await broken.text(2, "ABCD-EFGH"); assert.match(broken.screen().text, /Не получилось загрузить/);
  const wrong = viaApi("bad"); wrong.link(1, "x");
  await wrong.press(1, "m"); assert.match(wrong.screen().text, /Не получилось загрузить/);
});

test("конфигурация: http разрешён только для localhost", () => {
  const env = { DATA_PROVIDER: "api", API_SERVICE_KEY: "k" };
  assert.throws(() => loadConfig({ ...env, API_BASE_URL: "http://example.com" }, false), /https/);
  assert.equal(loadConfig({ ...env, API_BASE_URL: "http://localhost:3000/" }, false).apiBaseUrl, "http://localhost:3000");
  void provider;
});

const SITE = "http://127.0.0.1:4173";
const tokenFor = (id: string, target?: string) => {
  // У эталона код короткий; настоящая ссылка сайта несёт токен из 43 символов. Маршрут в боте один и тот же.
  return api.issue(id, target);
};

test("привязка с сайта: сначала показывает имя, без подтверждения ничего не подключает", async () => {
  const h = viaApi(undefined, SITE);
  const code = tokenFor("TA-2023");
  await h.text(1, code);
  assert.match(h.screen().text, /Подключить профиль\?[\s\S]*Нуржан/);
  assert.equal(h.storage.getSubject(1), null);
  await h.press(1, "lk:no"); assert.match(h.screen().text, /ничего не подключаю/);
  await h.press(1, "lk:yes"); assert.equal(h.storage.getSubject(1), null, "старая кнопка после отмены не подключает");
  await h.text(1, code); await h.press(1, "lk:yes");
  assert.ok(h.storage.getSubject(1));
  await h.text(2, code); assert.match(h.screen().text, /не подош|истёк|недейств/i);
  await h.text(2, tokenFor("TA-2023")); assert.match(h.screen().text, /Прежний Telegram этого ученика отключится/);
});

test("длинный токен из ссылки не записывается и не показывается", async () => {
  const h = viaApi(undefined, SITE);
  const token = "A".repeat(43);
  await h.text(1, `/start ${token}`);
  assert.equal(h.storage.getSubject(1), null);
  assert.ok(!JSON.stringify(h.calls).includes(token));
});

test("после подключения открывается та страница, с которой пришёл ученик", async () => {
  const cases: [string, string, RegExp][] = [["TA-2023", "schedule", /асписание/], ["TA-2023", "map_9", /9/], ["TA-2023", "attendance", /осещаемост/]];
  for (const [id, target, expected] of cases) { const h = viaApi(undefined, SITE); await h.join(1, id, target); assert.match(h.screen().text, expected, target); }
});

test("ссылки go_: подключённому открывают раздел, чужие значения не ломают бота", async () => {
  const h = viaApi(undefined, SITE);
  await h.text(1, "/start go_schedule"); assert.match(h.screen().text, /[Кк]од|Подключ/);
  await h.join(1, "TA-2023");
  await h.text(1, "/start go_schedule"); assert.match(h.screen().text, /асписание/);
  for (const bad of ["go_map_99999", "go_task_XX-99", "go_task_TA-2005", "go_" + "x".repeat(40), "go_../../x"]) { await h.text(1, `/start ${bad}`); assert.ok(h.screen().text.length > 5); assert.doesNotMatch(h.screen().text, /undefined|TA-2005/); }
  assert.equal(targetToRoute("constructor"), null); assert.equal(targetToRoute("map_../x"), null);
});

test("отклонённое задание с сайта открывает помощника", async () => {
  const id = "TA-2023", rejected = (await provider.getActivities(id)).find((a) => a.state === "rejected")!;
  const h = viaApi(undefined, SITE); await h.join(1, id);
  await h.text(1, `/start go_task_${rejected.id}`);
  assert.ok(h.screen().text.includes(rejected.title.replace(/&/g, "&amp;")));
  assert.ok(h.screen().buttons.some((b) => b.url === `${SITE}/#/path/${rejected.id}`), "есть «Открыть на сайте» на то же задание");
});

test("в ссылках на сайт нет данных ученика; без сайта их нет совсем", async () => {
  const h = viaApi(undefined, SITE), plain = viaApi();
  await h.join(1, "TA-2023"); await plain.join(1, "TA-2018");
  for (const data of ["s", "a:all", "a:freeze", "t", "w:next", "n", "g:mine", "g:r:9"]) {
    await h.press(1, data);
    const urls = h.screen().buttons.flatMap((b) => b.url ?? []);
    if (data !== "g:mine") assert.equal(urls.length, 1, data);
    for (const u of urls) assert.match(u, /^http:\/\/127\.0\.0\.1:4173\/#\/[a-z]+(\/[A-Za-z0-9-]+)?$/);
    await plain.press(1, data); assert.ok(!plain.screen().buttons.some((b) => b.url));
  }
});

test("Telegram не принял адрес сайта: экран приходит без кнопки-ссылки", async () => {
  const h = viaApi(undefined, "http://localhost:4173"); await h.join(1, "TA-2023");
  h.bot.api.config.use(async (prev, method, payload, signal) => {
    if (JSON.stringify(payload).includes("localhost")) return { ok: false, error_code: 400, description: "Bad Request: inline keyboard button URL 'http://localhost:4173/#/schedule' is invalid: Wrong HTTP URL" } as never;
    return prev(method, payload, signal);
  });
  await h.press(1, "s");
  assert.match(h.screen().text, /асписание/); assert.ok(!h.screen().buttons.some((b) => b.url));
});

test("уведомления одни на сайт и бота", async () => {
  const h = viaApi(undefined, SITE); await h.join(1, "TA-2018");
  const subject = h.storage.getSubject(1)!, prefs = new ApiPrefs(h.client);
  assert.equal((await prefs.get(1, subject)).size, 0, "по умолчанию всё выключено");
  await prefs.set(1, subject, { hour: true }); // включили на сайте
  await h.press(1, "o"); assert.match(h.screen().text + JSON.stringify(h.screen().buttons), /час/);
  const toggle = h.screen().buttons.find((b) => /^o:(t|x):?hour|hour/.test(b.callback_data ?? ""));
  assert.ok(toggle?.callback_data); await h.press(1, toggle!.callback_data!);
  assert.equal((await prefs.get(1, subject)).has("hour"), false, "выключили в боте — выключено на сайте");
});

test("отозвали на сайте: планировщик забывает привязку и ничего не шлёт", async () => {
  const h = viaApi(undefined, SITE); await h.join(1, "TA-2020");
  api.revoke("TA-2020"); h.calls.length = 0;
  await h.scheduler.tick();
  assert.equal(h.storage.getSubject(1), null); assert.ok(!h.calls.some((c) => c.method.startsWith("send")));
});

test("«Взять с собой»: одна карточка, подтверждение только после ответа Telegram", async () => {
  const h = viaApi(undefined, SITE); await h.join(1, "TA-2023");
  const box = new Outbox(h.client, h.storage, h.sendDay);
  const id = api.take("TA-2023"); h.calls.length = 0;
  await Promise.all([box.tick(), box.tick()]); await box.tick();
  assert.equal(h.calls.filter((c) => c.method === "sendMessage").length, 1);
  assert.equal(api.taken(id), true);
  const s = h.screen();
  assert.match(s.text, /TUMO Qadam — мой день/); assert.match(s.text, /Руководитель|Ведёт|воркшоп/i);
  assert.ok(s.buttons.some((b) => b.url === `${SITE}/#/today`));
  h.fail.set("sendMessage", { error_code: 403, description: "Forbidden: bot was blocked by the user" });
  const blocked = api.take("TA-2023"); await box.tick();
  assert.equal(api.taken(blocked), false, "Telegram отказал — сайт не пишет «отправлено»");
});

test("карточка дня есть у всех 60 учеников на двух языках", async () => {
  const h = harness({ siteUrl: SITE });
  for (let n = 2001; n <= 2060; n++) for (const lang of ["ru", "kk"] as const) {
    h.link(n, `TA-${n}`); h.storage.setLang(n, lang); h.calls.length = 0;
    await h.sendDay(n, `TA-${n}`);
    const { text } = h.screen();
    assert.doesNotMatch(text, /undefined|null|NaN|\[object/); assert.ok(text.length < 4096);
    assert.match(text, lang === "ru" ? /мой день/ : /менің күнім/);
  }
});
