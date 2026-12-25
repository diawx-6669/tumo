import { test } from "node:test";
import assert from "node:assert/strict";
import { harness, provider } from "./helpers.js";
const cases: [string, RegExp][] = [
  ["Какие занятия завтра?", /23 декабря.*занятий нет/s],
  ["Ертең сабақ бар ма?", /23 желтоқсан.*сабақ жоқ/s],
  ["Что завтра?", /23 декабря/],
  ["Расписание на следующую неделю", /28 декабря.*3 января/],
  ["Расписание на прошлую неделю", /14 декабря.*20 декабря/],
  ["Посещаемость в этом месяце", /100%.*6 из 6/],
  ["Сколько пропусков за прошлый месяц?", /ноябре.*2 пропуска/],
  ["Посещаемость за 2026-11", /75%.*6 из 8/],
  ["Посещаемость за 12.2026", /100%.*6 из 6/],
  ["Посещаемость за ноябрь и декабрь", /75%.*100%/s],
  ["Что будет если пропущу 2 занятия?", /75%.*12 из 16/],
  ["Если пропущу завтра?", /23 декабря.*занятий нет/s],
  ["Что если пропущу 11 занятий?", /от 1 до 10/],
  ["Келесі аптадағы сабақ кестесі", /28 желтоқсан.*3 қаңтар/],
];
for (const [q, re] of cases) test(q, async () => {
 const h = harness(); h.link(1,"TA-2023"); await h.text(1,q); assert.match(h.screen().text,re);
});
test("absence simulator keeps original attendance",async()=>{
 const h=harness(); h.link(1,"TA-2023");
 const before=await provider.getAttendance("TA-2023");
 await h.press(1,"a:miss:2"); assert.match(h.screen().text,/75%/);
 assert.deepEqual(await provider.getAttendance("TA-2023"),before);
});
test("parent help is visible before linking and never opens a student profile", async()=>{
 const h=harness(); await h.text(1,"/start");
 assert.ok(h.screen().buttons.some(b=>b.callback_data==="k:parent"));
 await h.press(1,"k:parent");assert.match(h.screen().text,/Для родителей/);
 assert.equal(h.storage.getSubject(1),null);
});
