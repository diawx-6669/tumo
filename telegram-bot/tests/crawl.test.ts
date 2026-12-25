import assert from "node:assert/strict";
import { test } from "node:test";
import { harness, provider } from "./helpers.js";

/** Проверяет экран так, как это сделал бы сервер Telegram. */
function validate(text: string, photo: boolean, where: string): void {
  assert.ok(text.trim().length > 0, `${where}: пустой текст`);
  const plain = text.replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt);/g, "x");
  assert.ok(plain.length <= (photo ? 1024 : 4096), `${where}: ${plain.length} символов`);
  assert.doesNotMatch(plain, /undefined|NaN|\[object|null|TA-\d{4}|W\d\d\b/, `${where}: ${plain}`);
  const stack: string[] = [];
  for (const m of text.matchAll(/<(\/?)([a-z]+)[^>]*>/g)) {
    assert.ok(["b", "i", "code", "pre", "blockquote"].includes(m[2]!), `${where}: тег ${m[2]}`);
    if (m[1]) assert.equal(stack.pop(), m[2], `${where}: вложенность тегов`); else stack.push(m[2]!);
  }
  assert.equal(stack.length, 0, `${where}: незакрытый тег`);
  assert.doesNotMatch(text.replace(/<\/?(b|i|code|pre|blockquote)>/g, ""), /<|&(?!(amp|lt|gt);)/, `${where}: неэкранированный символ`);
}

// Слова, которые есть только в русском интерфейсе. Замечания преподавателей остаются в оригинале.
const RUSSIAN = /(^|[^\p{L}])(занятие|занятий|занятия|задание|заданий|задания|воркшопа|этаж|нужно|пока нет|пропуск|посещ\p{L}*|направлени\p{L}*|статус|преподавател\p{L}*|декабря|января|сегодня|назад|меню|аккаунта|коуча)(?=$|[^\p{L}])/iu;

for (const lang of ["ru", "kk"] as const) {
  test(`робот нажимает каждую кнопку за всех 60 учеников · ${lang}`, async () => {
    let screens = 0;
    for (const id of provider.listLearnerIds()) {
      const h = harness();
      h.link(1, id); h.storage.setLang(1, lang);
      const others = new Set<string>();
      for (const x of provider.listLearnerIds()) if (x !== id) { const p = await provider.getProfile(x); others.add(`${p.firstName} ${p.lastName}`); }
      const me = await provider.getProfile(id);
      others.delete(`${me.firstName} ${me.lastName}`);
      const comments = new Set((await provider.getActivities(id)).flatMap((a) => a.attempts.map((t) => t.feedback)).filter(Boolean));

      const queue = ["m"], seen = new Set(["m"]);
      while (queue.length) {
        const data = queue.shift()!;
        await h.press(1, data);
        const s = h.screen(), where = `${id} ${lang} ${data}`;
        screens++;
        validate(s.text, s.photo, where);
        assert.ok(!h.toast()?.includes("устарела") && !h.toast()?.includes("ескірген"), `${where}: кнопка ведёт в никуда`);
        for (const name of others) assert.ok(!s.text.includes(name), `${where}: чужое имя ${name}`);
        if (lang === "kk") {
          let own = s.text;
          for (const c of comments) own = own.replaceAll(c.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), "");
          for (const chunk of [own, ...s.buttons.filter((b) => b.callback_data !== "l:ru").map((b) => b.text)]) assert.doesNotMatch(chunk, RUSSIAN, `${where}: русский текст «${chunk}»`);
        }
        assert.ok(s.buttons.some((b) => b.callback_data === "m" || data === "m" || /^c:(un|lang)/.test(data)), `${where}: нет выхода в меню`);
        for (const b of s.buttons) {
          assert.ok(b.text.trim().length > 0 && [...b.text].length <= 64, `${where}: кнопка «${b.text}»`);
          if (!b.callback_data) continue;
          assert.ok(Buffer.byteLength(b.callback_data) <= 64, b.callback_data);
          // Не выходим из аккаунта, не меняем язык и настройки, не шлём примеры.
          if (/^(l:|c:un:yes|x$|o:t:|o:all|o:s:)/.test(b.callback_data) || seen.has(b.callback_data)) continue;
          seen.add(b.callback_data); queue.push(b.callback_data);
        }
      }
    }
    console.log(`   проверено экранов (${lang}): ${screens}`);
    assert.ok(screens > 3000);
  });
}
