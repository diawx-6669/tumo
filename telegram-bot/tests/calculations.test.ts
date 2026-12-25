import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { activityState, parseRequiredLevel } from "../src/calculations/activities.js";
import { attendanceStats, buildFreezeRisk, freezeWindow, simulateVisits } from "../src/calculations/attendance.js";
import { provider as p } from "./helpers.js";

interface Ref { name: string; frozen: boolean; onboarding: boolean; visited: number; counted: number; percent: number; december: number; risk: boolean; friends: number; current: string | null; next: string | null; locked: string | null }
const reference = JSON.parse(readFileSync(new URL("./fixtures/reference.json", import.meta.url), "utf8")) as Record<string, Ref>;
const rec = (status: string, date = "2026-12-15") => ({ status, date, kind: "self-learning", workshopTitle: null }) as never;

test("все 60 профилей совпадают с независимой таблицей из исследования команды", async () => {
  assert.equal(p.listLearnerIds().length, 60);
  for (const [id, r] of Object.entries(reference)) {
    const [profile, a, f, cur, next, acts] = await Promise.all([p.getProfile(id), p.getAttendance(id), p.getFreezeRisk(id), p.getPrerequisites(id, "current"), p.getPrerequisites(id, "next"), p.getActivities(id)]);
    const w = (x: typeof cur) => (x ? `${x.workshop.id}:${x.done}/${x.total}` : null);
    const locked = acts.filter((x) => x.state === "locked").map((x) => x.id).join() || null;
    assert.deepEqual({
      name: profile.firstName, frozen: profile.accountStatus === "Freeze", onboarding: profile.stage === "Онбординг", visited: a.overall.visited,
      counted: a.overall.counted, percent: a.overall.percent, december: a.months["2026-12"]?.absent ?? 0, risk: f.atRisk,
      friends: profile.friends.accepted, current: w(cur), next: w(next), locked,
    }, r, id);
  }
});

test("посещаемость: late засчитан, excused исключён, пустой период — нет данных", () => {
  assert.equal(attendanceStats([rec("present"), rec("late"), rec("absent"), rec("excused")]).percent, 67);
  assert.equal(attendanceStats([rec("excused")]).percent, null);
  assert.equal(attendanceStats([rec("absent")]).percent, 0);
});

test("Freeze: окно 08–21 декабря, процент не влияет", async () => {
  assert.deepEqual(freezeWindow("2026-12-22"), { start: "2026-12-08", end: "2026-12-21" });
  const risk = (r: never[], s: "Active" | "Freeze" = "Active") => buildFreezeRisk(s, r, "2026-12-22").atRisk;
  assert.equal(risk([rec("late", "2026-12-08")]), false);
  assert.equal(risk([rec("present", "2026-12-21")]), false);
  assert.equal(risk([rec("present", "2026-12-07")]), true);
  assert.equal(risk([rec("excused", "2026-12-15")]), true);
  assert.equal(risk([rec("present")], "Freeze"), true);
  const [t, m] = await Promise.all(["TA-2005", "TA-2020"].map(async (id) => [(await p.getAttendance(id)).overall.percent, (await p.getFreezeRisk(id)).atRisk]));
  assert.deepEqual([t, m], [[71, true], [71, false]]);
});

test("активности: Award важнее Reject, три Reject блокируют", () => {
  const s = (...x: string[]) => activityState(x.map((status, i) => ({ number: i + 1, status: status as never })));
  assert.equal(s(), "new");
  assert.equal(s("Reject", "Reject", "Award"), "done");
  assert.equal(s("Reject", "Reject", "Reject"), "locked");
  assert.equal(s("Reject", "Reject"), "rejected");
  assert.equal(s("Reject", "Pending"), "pending");
  assert.equal(parseRequiredLevel(""), null);
  assert.equal(parseRequiredLevel("Level 2"), 2);
});

test("ближайшее занятие и первый урок", async () => {
  const s = async (id: string) => { const x = await p.getNextSession(id); return x && [x.date, x.startTime, x.kind, x.roomId, x.floor, x.confirmed]; };
  assert.deepEqual(await s("TA-2023"), ["2026-12-22", "14:30", "workshop", "9", 3, true]);
  assert.deepEqual(await s("TA-2030"), ["2026-12-22", "10:30", "workshop", "Robotics", 2, true]);
  assert.deepEqual(await s("TA-2005"), ["2026-12-22", "10:30", "self-learning", "SL", 3, true]);
  assert.deepEqual(await s("TA-2001"), ["2026-12-24", "10:30", "workshop", "11", 3, true]);
  assert.equal((await s("TA-2046"))![5], false, "для Freeze занятие не подтверждено");
  const next = (await p.getNextWorkshop("TA-2018"))!;
  assert.deepEqual([next.startDate, next.firstSession], ["2027-01-11", "2027-01-12"]);
  // Между циклами занятий нет, декабрьский воркшоп в январь не продлевается.
  assert.deepEqual(await p.getSchedule("TA-2018", "2026-12-26", "2027-01-11"), []);
  assert.deepEqual(await p.getSchedule("TA-2001", "2026-12-27", "2027-01-10"), []);
  assert.ok((await p.getSchedule("TA-2001", "2027-01-11", "2027-02-28")).every((s) => s.kind === "self-learning"));
  assert.equal((await p.getSchedule("TA-2018", "2027-01-01", "2027-02-28")).length, 8);
});

test("журнал и расписание прошедших недель совпадают", async () => {
  for (const id of p.listLearnerIds()) {
    const past = await p.getSchedule(id, "2026-11-01", "2026-12-21");
    const { records } = await p.getAttendance(id);
    assert.deepEqual(past.map((s) => [s.date, s.attendance]), records.map((r) => [r.date, r.status]), id);
  }
});

test("следующий шаг: порядок приоритетов", async () => {
  const step = async (id: string) => { const { step: s } = await p.getRecommendations(id); return [s.kind, s.activity?.id ?? null]; };
  assert.deepEqual(await step("TA-2046"), ["frozen", null]);
  assert.deepEqual(await step("TA-2005"), ["freeze-risk", null]);
  assert.deepEqual(await step("TA-2041"), ["locked", "MUS-02"]);
  assert.deepEqual(await step("TA-2023"), ["rejected", "GENAI-04"]);
  assert.deepEqual(await step("TA-2020"), ["rejected", "GAME-02"]);
  assert.deepEqual(await step("TA-2011"), ["prerequisite", "ROB-04"]);
  assert.deepEqual(await step("TA-2018"), ["prepare", null]);
  assert.deepEqual(await step("TA-2012"), ["session", null]);
});

test("рекомендации: только без записи, свои направления, будущие даты", async () => {
  for (const id of p.listLearnerIds()) {
    const { workshops } = await p.getRecommendations(id);
    const profile = await p.getProfile(id);
    if (await p.getNextWorkshop(id)) assert.equal(workshops.length, 0);
    for (const w of workshops) {
      assert.ok(profile.skills.includes(w.workshop.skill) && w.workshop.startDate > "2026-12-22" && w.workshop.status === null);
    }
  }
});

test("Participated не считается завершением", async () => {
  let complete = 0, other = 0;
  for (const id of p.listLearnerIds()) { const a = await p.getAchievements(id); complete += a.completedWorkshops.length; other += a.otherWorkshops.length; }
  assert.deepEqual([complete, other], [29, 11]);
});

test("симуляция не меняет данные", async () => {
  const before = await p.getAttendance("TA-2005");
  assert.equal(simulateVisits(before.overall, 5).percent, 79); // 15 из 19
  assert.deepEqual(await p.getAttendance("TA-2005"), before);
});
