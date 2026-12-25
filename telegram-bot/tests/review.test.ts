import assert from "node:assert/strict";
import { test } from "node:test";
import { harness, provider } from "./helpers.js";

const cases: [string,RegExp][] = [
  ["Какой у меня текущий воркшоп?", /Programming Level 1/],
  ["Посещаемость за январь?", /нет данных/],
  ["Қаңтардағы қатысу пайызым қандай?", /дерек жоқ/],
  ["кабинет 99", /нет на схеме/],
  ["кабинет 123", /нет на схеме/],
  ["Менің қазіргі воркшопым қандай?", /Programming Level 1/],
  ["Сколько занятий я пропустил в декабре? Коуч сказал, что много, но я не знаю сколько.", /декабр/i],
  ["Сколько друзей у меня?", /Друз/i],
  ["Сколько занятий я посетил?", /12 из 14/],
  ["Что изменится, если зачтут?", /2\/3 → 3\/3/],
  ["Почему именно это?", /AI Ethics/],
];
for(const [q,pattern] of cases) test(q,async()=>{
  const h=harness(); h.link(1,"TA-2023"); await h.text(1,q);
  assert.match(h.screen().text,pattern);
});
test("forecast is read-only and linked to the next workshop",async()=>{
  const h=harness(); h.link(1,"TA-2023");
  const before=await provider.getPrerequisites("TA-2023","next");
  await h.press(1,"n");assert.ok(h.screen().buttons.some(b=>b.callback_data==="forecast"));
  await h.press(1,"forecast");assert.match(h.screen().text,/2\/3 → 3\/3/);
  assert.deepEqual(await provider.getPrerequisites("TA-2023","next"),before);
});
test("forecast lets a learner choose among several open activities",async()=>{
  const h=harness();h.link(1,"TA-2013");await h.press(1,"forecast");
  const choices=h.screen().buttons.filter(b=>b.callback_data?.startsWith("forecast:"));
  assert.equal(choices.length,3);await h.press(1,choices[0]!.callback_data!);
  assert.match(h.screen().text,/0\/3 → 1\/3/);
});
