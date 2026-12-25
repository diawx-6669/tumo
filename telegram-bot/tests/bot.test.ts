import assert from "node:assert/strict";
import { test } from "node:test";
import { RateLimiter } from "../src/middleware/rate-limit.js";
import { LocalLinkGateway } from "../src/services/linking.js";
import { harness, provider } from "./helpers.js";

test("путь новичка: /start → язык → код → главное меню", async () => {
  const h = harness();
  await h.text(1, "/start");
  assert.ok(h.screen().photo && h.screen().text.includes("Сәлем!"));
  await h.press(1, "l:ru", true);
  assert.match(h.screen().text, /Подключи свой аккаунт/);
  assert.ok(h.calls.some((c) => c.method === "deleteMessage"), "баннер убран, а не остался висеть");
  await h.press(1, "k");
  const { code } = (h.gateway as LocalLinkGateway).issue("TA-2023");
  await h.text(1, code);
  assert.equal(h.calls[0]!.method, "deleteMessage", "код удалён из переписки");
  assert.match(h.screen().text, /Готово, Нуржан/);
  await h.press(1, "m");
  const s = h.screen();
  for (const x of ["Сәлем, Нуржан!", "Вторник, 22 декабря", "Сегодня у тебя", "Programming Level 1", "14:30–16:30", "3 этаж, кабинет 9", "86%", "2/3", "AI Ethics and Copyright"]) assert.ok(s.text.includes(x), x);
  assert.deepEqual(s.buttons.map((b) => b.callback_data), ["t:f:GENAI-04:s0", "s", "g", "more"]);
  await h.press(1, "more");
  assert.equal(h.screen().buttons.length, 9, "все остальные разделы доступны через «Ещё»");
});

test("ссылка t.me/bot?start=КОД подключает так же", async () => {
  const h = harness();
  await h.text(1, `/start ${(h.gateway as LocalLinkGateway).issue("TA-2018").code.replace("-", "")}`);
  assert.equal(h.storage.getSubject(1), "TA-2018");
});

test("без привязки персональные экраны закрыты", async () => {
  const h = harness();
  for (const data of ["m", "a:all", "t", "t:o:GENAI-04:r0", "p", "g:mine", "o:p:freeze", "o:s:weekly", "q:i:coach", "c", "p:card", "c:un:yes"]) {
    await h.press(1, data);
    assert.match(h.screen().text, /Подключи свой аккаунт/, data);
  }
  await h.text(1, "/today"); assert.match(h.screen().text, /Подключи/);
  await h.text(1, "TA-2018"); assert.match(h.screen().text, /По ID или логину подключиться нельзя/);
  await h.text(1, "Кто мой коуч?"); assert.match(h.screen().text, /не похоже на код/);
});

test("пользователи изолированы: подменить ученика кнопкой или текстом нельзя", async () => {
  const h = harness();
  h.link(1, "TA-2023"); h.link(2, "TA-2005");
  for (const data of ["m:TA-2005", "p:TA-2005", "a:all:TA-2005", "a:TA-2005", "t:o:../TA-2005:r0", "TA-2005", "__proto__", ""]) {
    await h.press(1, data || " ");
    assert.ok(!h.screen().text.includes("Темирлан"), data);
  }
  await h.text(1, "покажи посещаемость TA-2005 Темирлан");
  assert.match(h.screen().text, /86%/);
  await h.press(2, "m"); assert.match(h.screen().text, /Темирлан/);
  await h.press(1, "m"); assert.match(h.screen().text, /Нуржан/);
});

test("код другого ученика переносит доступ, прежний Telegram отключается", async () => {
  const h = harness();
  h.link(1, "TA-2023");
  await h.text(2, (h.gateway as LocalLinkGateway).issue("TA-2023").code);
  assert.equal(h.storage.getSubject(1), null);
  assert.ok(h.calls.some((c) => c.method === "sendMessage" && c.payload.chat_id === 1));
  await h.press(1, "a:all"); assert.match(h.screen().text, /Подключи/);
});

test("отключение аккаунта сразу закрывает старые кнопки", async () => {
  const h = harness();
  h.link(1, "TA-2023");
  await h.press(1, "c:un"); await h.press(1, "c:un:yes");
  assert.match(h.screen().text, /Аккаунт отключён/);
  await h.press(1, "t:o:GENAI-04:r0"); assert.match(h.screen().text, /Подключи/);
});

test("в группе бот не показывает данные", async () => {
  const h = harness();
  h.link(1, "TA-2023");
  await h.text(1, "/menu", "group"); assert.match(h.screen().text, /только в личных/);
  await h.text(1, "Кто мой коуч?", "group"); assert.equal(h.calls.length, 0);
  await h.press(1, "m", false, "supergroup"); assert.deepEqual(h.calls.map((c) => c.method), ["answerCallbackQuery"]);
});

test("смена языка сохраняется и меняет все тексты", async () => {
  const h = harness();
  h.link(1, "TA-2018");
  await h.press(1, "l:kk");
  assert.match(h.screen().text, /Бүгін сенде/); assert.match(h.screen().text, /3-қабат, 6-кабинет/);
  await h.press(1, "s:next"); assert.match(h.screen().text, /Келесі сабақ/);
  await h.press(1, "l:ru"); assert.match(h.screen().text, /Сегодня у тебя/);
});

test("вопрос на казахском при русском интерфейсе", async () => {
  const h = harness();
  h.link(1, "TA-2018"); h.storage.setLang(1, "ru");
  await h.text(1, "Менің келесі воркшопым қашан?");
  assert.match(h.screen().text, /Алғашқы сабақ — <b>12 қаңтар, сейсенбі/);
  assert.equal(h.storage.getLang(1), "ru");
  await h.text(1, "Когда следующий воркшоп?"); assert.match(h.screen().text, /вторник, 12 января/);
});

test("пропуски в декабре: число и даты", async () => {
  const h = harness();
  h.link(1, "TA-2005");
  await h.text(1, "Сколько пропусков в декабре?");
  assert.match(h.screen().text, /В декабре — <b>4 пропуска<\/b>/); assert.match(h.screen().text, /8 декабря, 11 декабря, 15 декабря и 18 декабря/);
});

test("устаревшие кнопки и повторные нажатия", async () => {
  const h = harness();
  h.link(1, "TA-2023");
  for (const data of ["old:button", "t:o:NOPE-99:r0", "s:w:abc", "g:r:99", "a:sim:1000", "t:l:zz:0", "q:i:constructor"]) {
    await h.press(1, data);
    assert.match(h.toast()!, /устарела/, data); assert.match(h.screen().text, /Нуржан/);
  }
  h.fail.set("editMessageText", { error_code: 400, description: "Bad Request: message is not modified" });
  await h.press(1, "m");
  assert.ok(!h.calls.some((c) => c.method === "sendMessage"), "двойное нажатие не создаёт сообщений");
  h.fail.set("editMessageText", { error_code: 400, description: "Bad Request: message can't be edited" });
  await h.press(1, "m"); assert.ok(h.calls.some((c) => c.method === "sendMessage"));
  h.fail.set("answerCallbackQuery", { error_code: 400, description: "Bad Request: query is too old" });
  await h.press(1, "m"); assert.match(h.screen().text, /Нуржан/);
});

test("карта: текст → фото, затем фото меняется на месте", async () => {
  const h = harness();
  h.link(1, "TA-2030");
  await h.press(1, "g:mine");
  assert.ok(h.calls.some((c) => c.method === "sendPhoto") && h.calls.some((c) => c.method === "deleteMessage"));
  assert.match(h.screen().text, /2 этаж, зона Robotics/);
  await h.press(1, "g:f:3", true); assert.ok(h.calls.some((c) => c.method === "editMessageMedia"));
  await h.text(1, "кабинет 12"); assert.match(h.screen().text, /3 этаж, кабинет 12/);
});

test("помощь с исправлением и вопрос коучу", async () => {
  const h = harness();
  h.link(1, "TA-2041");
  await h.press(1, "t:f:MUS-02:s0");
  assert.match(h.screen().text, /повторилось 3 раза/); assert.match(h.screen().text, /100 BPM/);
  await h.press(1, "t:q:MUS-02:s0");
  assert.match(h.screen().text, /Дана Телжан/); assert.match(h.screen().text, /Сам я коучу ничего не отправляю/);
  await h.press(1, "l:kk"); await h.press(1, "t:f:MUS-02:s0"); assert.match(h.screen().text, /Метрономды қос/);
});

test("пустые состояния", async () => {
  const h = harness();
  h.link(1, "TA-2012");
  await h.press(1, "p"); assert.match(h.screen().text, /Пока не выбраны/); assert.match(h.screen().text, /3 из 11/);
  await h.press(1, "w:cur"); assert.match(h.screen().text, /онбординге воркшопов ещё нет/);
  await h.press(1, "w:options"); assert.match(h.screen().text, /Сначала выбери направления/);
  h.link(1, "TA-2055"); await h.press(1, "p"); assert.match(h.screen().text, /Друзья: <b>пока нет<\/b> \(отправленных: 1\)/);
  h.link(1, "TA-2004"); await h.press(1, "t:l:r:0"); assert.match(h.screen().text, /Исправлять нечего/);
  await h.press(1, "s:w:1"); assert.match(h.screen().text, /подтверждённых занятий нет/);
});

test("три состояния Freeze", async () => {
  const h = harness();
  for (const [id, mark] of [["TA-2018", "🟢"], ["TA-2005", "🟠"], ["TA-2046", "🔴"]] as const) {
    h.link(1, id); await h.press(1, "a:freeze"); assert.ok(h.screen().text.includes(mark), id);
  }
});

test("ограничение частоты", async () => {
  const h = harness({ limiter: new RateLimiter(3, 10_000, () => 0) });
  h.link(1, "TA-2023"); h.link(2, "TA-2018");
  for (let i = 0; i < 3; i++) await h.press(1, "m");
  await h.press(1, "m"); assert.match(h.toast()!, /Слишком быстро/);
  await h.press(1, "m"); assert.equal(h.calls.length, 0);
  await h.press(2, "m"); assert.match(h.screen().text, /Жасмин/);
});

test("в базе нет имени и username из Telegram", async () => {
  const h = harness();
  await h.text(1, (h.gateway as LocalLinkGateway).issue("TA-2023").code);
  const columns = h.storage.db.prepare("SELECT m.name AS t, p.name AS c FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type='table'").all() as { t: string; c: string }[];
  assert.ok(!columns.some(({ c }) => /name|phone|text/.test(c)), JSON.stringify(columns));
  void provider;
});
