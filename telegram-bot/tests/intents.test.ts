import assert from "node:assert/strict";
import { test } from "node:test";
import { detectLanguage, findRoomId, recognize } from "../src/services/intents.js";

const CASES: [string, string][] = [
  ["Когда следующее занятие?", "next"], ["Куда мне идти?", "where"], ["Сколько у меня пропусков?", "absences"], ["Почему у меня Freeze?", "freeze"],
  ["Какие задания мне исправить?", "fix"], ["Кто мой коуч?", "coach"], ["Какой мой следующий воркшоп?", "nextWorkshop"], ["Что мне сейчас делать?", "step"],
  ["Келесі сабағым қашан?", "next"], ["Қай кабинетке баруым керек?", "where"], ["Менің коучым кім?", "coach"], ["Қандай тапсырмаларды орындауым керек?", "todo"],
  ["Менің сабаққа қатысу көрсеткішім қандай?", "attendance"], ["Менің келесі воркшопым қашан?", "nextWorkshop"], ["Келесі воркшобым қандай?", "nextWorkshop"],
  ["КОГДА СЛЕДУЮЩИЙ УРОК", "next"], ["когда следущее занятее", "next"], ["расипсание на неделю", "week"], ["сколько пропуков в декабре", "absences"],
  ["какая у меня посещяемость", "attendance"], ["келеси сабагым кашан", "next"], ["где сидеть на самообучении?", "selfLearning"], ["что осталось сдать?", "todo"],
  ["мне сказали что у меня Participated, это хорошо?", "participated"], ["сколько я уже прошёл воркшопов?", "completed"], ["что у меня сегодня", "today"],
  ["мой следующий шаг", "step"], ["какой у меня процент", "attendance"], ["у меня Reject, что делать", "fix"], ["привет", "hello"], ["рахмет!", "thanks"],
  ["Неше сабақ жібердім?", "absences"], ["Freeze қаупі бар ма?", "freeze"], ["Қай тапсырманы түзету керек?", "fix"], ["Қазір не істеуім керек?", "step"],
  ["Не тапсыруым қалды?", "todo"], ["Қатысу көрсеткішім қандай?", "attendance"], ["бүгін сабақ бар ма?", "today"], ["какая у меня пара завтра", "next"],
];
for (const [text, intent] of CASES) test(`«${text}» → ${intent}`, () => assert.equal(recognize(text)?.intent, intent));

test("месяц в вопросе", () => {
  assert.equal(recognize("Сколько пропусков в декабре?")?.month, "12");
  assert.equal(recognize("Қарашада неше сабақ жібердім?")?.month, "11");
});
test("незнакомый вопрос не угадывается", () => {
  for (const x of ["какая погода в париже", "asdf qwer", "расскажи анекдот", "2+2"]) assert.equal(recognize(x), null, x);
});
test("кабинеты", () => {
  assert.equal(findRoomId("где кабинет 12?"), "12"); assert.equal(findRoomId("12-кабинет қайда"), "12");
  assert.equal(findRoomId("robotics"), "Robotics"); assert.equal(findRoomId("9"), "9"); assert.equal(findRoomId("Куда мне идти?"), null);
});
test("язык вопроса", () => {
  assert.equal(detectLanguage("Менің коучым кім?", "ru"), "kk"); assert.equal(detectLanguage("келеси сабагым кашан", "ru"), "kk");
  assert.equal(detectLanguage("Кто мой коуч?", "kk"), "ru"); assert.equal(detectLanguage("freeze", "kk"), "kk");
});
