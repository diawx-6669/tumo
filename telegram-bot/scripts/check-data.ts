import { loadConfig } from "../src/config/env.js";
import { LocalDataProvider } from "../src/providers/local.js";
import { DATA_DIR } from "../src/utils/paths.js";

/** Сводка по всем 60 профилям для ручной сверки с сайтом. */
const p = new LocalDataProvider(DATA_DIR, loadConfig().academicToday);
const rows = await Promise.all(p.listLearnerIds().map(async (id) => {
  const [profile, a, f, cur, next, step, session] = await Promise.all([
    p.getProfile(id), p.getAttendance(id), p.getFreezeRisk(id), p.getPrerequisites(id, "current"), p.getPrerequisites(id, "next"), p.getRecommendations(id), p.getNextSession(id)]);
  const w = (x: typeof cur) => (x ? `${x.workshop.id} ${x.done}/${x.total}` : "—");
  return {
    ID: id, Имя: profile.firstName, Статус: profile.accountStatus, Визиты: `${a.overall.visited}/${a.overall.counted}`, "%": a.overall.percent,
    "Дек.": a.months["2026-12"]?.absent ?? 0, Риск: f.atRisk ? "Да" : "Нет", Сейчас: w(cur), Далее: w(next),
    Шаг: step.step.kind + (step.step.activity ? ` ${step.step.activity.id}` : ""), Занятие: session ? `${session.date} ${session.roomId}` : "—",
  };
}));
console.table(rows);
