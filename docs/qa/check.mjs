// Независимая сверка: читает только CSV из data/ и считает по README_data.md. Код проекта не импортирует.
//   node docs/qa/check.mjs            таблица по 10 профилям
//   node docs/qa/check.mjs --all      таблица по всем 60
//   node docs/qa/check.mjs --json     данные всех 60 для теста tests/assistant/qa.test.ts
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const TEN = ['TA-2005', 'TA-2012', 'TA-2018', 'TA-2020', 'TA-2023', 'TA-2032', 'TA-2041', 'TA-2046', 'TA-2055', 'TA-2001'];

/** Поле — это либо текст в кавычках, либо всё до запятой или конца строки */
function csv(name) {
  const src = readFileSync(join(DATA, `${name}.csv`), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trimEnd() + '\n';
  const rows = [];
  let row = [];
  for (const m of src.matchAll(/("(?:[^"]|"")*"|[^,\n]*)([,\n])/g)) {
    row.push(m[1].startsWith('"') ? m[1].slice(1, -1).replaceAll('""', '"') : m[1]);
    if (m[2] === '\n') { rows.push(row); row = []; }
  }
  const head = rows.shift();
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
const T = Object.fromEntries(['learners', 'workshops', 'subscriptions', 'activities', 'activity_attempts', 'attendance', 'friends', 'rooms'].map((n) => [n, csv(n)]));
const WEEKDAY = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

const stats = (rows) => {
  let visits = 0, absent = 0;
  for (const r of rows) { if (r.status === 'present' || r.status === 'late') visits++; else if (r.status === 'absent') absent++; }
  return { visits, counted: visits + absent, absent, percent: visits + absent ? Math.round((visits / (visits + absent)) * 100) : null };
};
function check(l) {
  const id = l.learner_id, log = T.attendance.filter((r) => r.learner_id === id);
  const tries = T.activity_attempts.filter((r) => r.learner_id === id);
  const awarded = new Set(tries.filter((r) => r.status === 'Award').map((r) => r.activity_id));
  const subs = T.subscriptions.filter((r) => r.learner_id === id);
  const visitsInWindow = log.filter((r) => r.date >= '2026-12-08' && r.date <= '2026-12-21' && ['present', 'late'].includes(r.status)).length;
  const workshop = (status) => {
    const sub = subs.find((s) => s.status === status);
    if (!sub) return null;
    const w = T.workshops.find((x) => x.workshop_id === sub.workshop_id);
    const need = T.activities.filter((a) => a.skill === w.skill && a.prerequisite_for === `Level ${w.level}`);
    const first = new Date(`${w.start_date}T12:00:00Z`);
    while (!w.days.split(',').map((x) => x.trim()).includes(WEEKDAY[first.getUTCDay()])) first.setUTCDate(first.getUTCDate() + 1);
    return { id: w.workshop_id, title: w.title, room: w.room, floor: Number(T.rooms.find((r) => r.room === w.room).floor), first: first.toISOString().slice(0, 10), done: need.filter((a) => awarded.has(a.activity_id)).length, total: need.length };
  };
  const rejects = {};
  for (const r of tries) if (r.status === 'Reject') rejects[r.activity_id] = (rejects[r.activity_id] ?? 0) + 1;
  const links = T.friends.filter((f) => f.learner_id === id || f.friend_id === id);
  return {
    id, name: l.first_name, status: l.status, onboarding: l.stage === 'Онбординг', coach: l.learning_coach, skills: l.skills.split(';').filter((s) => s.trim()).length,
    all: stats(log), november: stats(log.filter((r) => r.date.startsWith('2026-11'))), december: stats(log.filter((r) => r.date.startsWith('2026-12'))),
    visitsInWindow, risk: l.status === 'Freeze' || visitsInWindow === 0,
    completed: subs.filter((s) => s.status === 'Complete').length, current: workshop('Ongoing'), next: workshop('Subscribed'),
    blocked: Object.keys(rejects).filter((a) => rejects[a] >= 3 && !awarded.has(a)).sort(),
    friends: links.filter((f) => f.status === 'accepted').length,
    incoming: links.filter((f) => f.status === 'pending' && f.friend_id === id).length, outgoing: links.filter((f) => f.status === 'pending' && f.learner_id === id).length,
  };
}
const result = T.learners.map(check);
if (process.argv.includes('--json')) console.log(JSON.stringify(result));
else {
  const list = process.argv.includes('--all') ? result : TEN.map((id) => result.find((r) => r.id === id));
  const ws = (w) => (w ? `${w.title}, ${w.done}/${w.total}, room ${w.room}` : 'нет');
  console.log('| ID | Имя | Статус | Посещаемость | Пропуски в декабре | Визиты 08–21.12 | Риск | Пройдено | Текущий | Следующий, первый урок | Блок | Друзья | Заявки вх/исх |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of list) console.log(`| ${r.id} | ${r.name} | ${r.status}${r.onboarding ? ', онбординг' : ''} | ${r.all.visits}/${r.all.counted}, ${r.all.percent}% | ${r.december.absent} | ${r.visitsInWindow} | ${r.risk ? 'да' : 'нет'} | ${r.completed} | ${ws(r.current)} | ${ws(r.next)}${r.next ? `, ${r.next.first}` : ''} | ${r.blocked.join(', ') || 'нет'} | ${r.friends} | ${r.incoming}/${r.outgoing} |`);
}
