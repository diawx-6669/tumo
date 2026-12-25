import { attendanceStats } from "../calculations/attendance.js";
import { fold } from "../services/understand.js";
import { periodMonths, topicOf } from "./context.js";
import { btn, footer, icon, lines, pairs, type Button, type Screen, type View } from "../bot/screen.js";
import { esc } from "../utils/html.js";
import type { Intent, Recognized } from "../services/intents.js";
import { freezeScreen } from "./attendance.js";
import { percentText, stepScreen, whyScreen } from "./home.js";
import { myPlaceScreen, roomByIdScreen } from "./map.js";
import { nextSessionScreen, todayScreen, weekScreen } from "./schedule.js";
import { relevantActivities } from "./tasks.js";
import { forecastScreen, workshopScreen } from "./workshops.js";

const QUICK: [key: keyof View["t"]["ask"]["questions"], intent: Intent][] = [
  ["next", "next"], ["where", "where"], ["absences", "absences"], ["attendance", "attendance"], ["freeze", "freeze"],
  ["fix", "fix"], ["todo", "todo"], ["coach", "coach"], ["nextWorkshop", "nextWorkshop"], ["step", "step"],
];

const questionRows = (v: View): Button[][] => QUICK.map(([key, intent]) => [btn(v.t.ask.questions[key], `q:i:${intent}`)]);

export function askScreen(v: View): Screen {
  return { text: lines(v.t.ask.title, "", v.t.ask.honest), keyboard: [...questionRows(v), footer(v.t)] };
}

export function unknownScreen(v: View): Screen {
  return { text: v.t.ask.unknown, keyboard: [...questionRows(v), footer(v.t)] };
}

/** Ответ на распознанный вопрос — из тех же данных и расчётов, что и основные экраны. */
export async function answerScreen(v: View, { intent, month, year }: Recognized, question = ""): Promise<Screen> {
  const { t, p, s } = v;
  const again = btn(t.buttons.ask, "q");
  const reply = (text: string, ...buttons: Button[]): Screen => ({ text, keyboard: [...pairs(buttons), [again, btn(t.buttons.menu, "m")]] });
  switch (intent) {
    case "hello": return { ...askScreen(v), text: t.ask.hello };
    case "thanks": return reply(t.ask.thanks);
    case "help": return reply(t.help);
    case "coach": {
      const c = await p.getCoach(s);
      if (/дни|дням|кундер/.test(fold(question))) {
        const profile = await p.getProfile(s);
        return reply(lines(c ? t.ask.coach(esc(c.name), t.dateLong(c.assignedDate)) : t.ask.noCoach,
          t.schedule.pair(t.days(profile.pairDays), profile.pairTime.replace("-", "–"))), btn(t.buttons.schedule,"s"));
      }
      return reply(c ? t.ask.coach(esc(c.name), t.dateLong(c.assignedDate)) : t.ask.noCoach, btn(t.buttons.profile, "p"));
    }
    case "freeze": return freezeScreen(v);
    case "currentWorkshop": return workshopScreen(v, "current");
    case "forecast": return forecastScreen(v);
    case "why": return whyScreen(v);
    case "friends": {
      const f = (await p.getProfile(s)).friends;
      return reply(lines(`👥 ${t.profile.friends}: <b>${t.profile.friendsValue(f.accepted)}</b>`, t.profile.requests(f.incoming, f.outgoing) || false, "", t.ask.friendsPrivacy), btn(t.buttons.profile, "p"));
    }
    case "friendsNow": return reply(t.ask.friendsNow);
    case "parents": return reply(t.ask.parents);
    case "protect": return reply(t.ask.protect, btn(t.settings.unlink, "c:un"));
    case "chat": return reply(t.ask.chat);
    case "path": {
      const profile = await p.getProfile(s);
      const tried = (await p.getAchievements(s)).awardedBySkill.length;
      return reply(profile.stage === "Онбординг" ? lines(t.profile.tried(tried), "", t.ask.path) : t.ask.pathDone, btn(t.buttons.profile, "p"));
    }
    case "selfLearning": return (await roomByIdScreen(v, "SL"))!;
    case "step": return stepScreen(v);
    case "where": return myPlaceScreen(v);
    case "today": return todayScreen(v);
    case "next": return nextSessionScreen(v);
    case "week": {
      const q = fold(question);
      return weekScreen(v, /следующ|келеси/.test(q) ? 1 : /прошл|предыдущ|откен/.test(q) ? -1 : 0);
    }
    case "nextWorkshop": {
      const skill = topicOf(question);
      if (skill && (await p.getNextWorkshop(s))?.skill !== skill) {
        return reply(t.ask.noBooking(esc(t.skill(skill))), btn(t.workshops.current, "w:cur"), btn(t.workshops.next, "w:next"));
      }
      return workshopScreen(v, "next");
    }
    case "participated": return reply(t.ask.participated, btn(t.workshops.history, "w:hist"));
    case "completed": {
      const a = await p.getAchievements(s);
      return reply(lines(t.ask.completed(a.completedWorkshops.length), ...a.completedWorkshops.map((w) => `      ${icon(w.skill)} ${esc(w.title)}`)), btn(t.profile.achievements, "p:ach"));
    }
    case "attendance":
    case "absences": {
      const data = await p.getAttendance(s);
      const months = periodMonths(question, await p.getAcademicToday(s));
      const requested = months.length ? months : month ? [month] : [];
      const keys = Object.keys(data.months).sort().filter(k =>
        (!year || k.startsWith(year+"-")) && (!requested.length || requested.some(m => k === m || k.endsWith("-"+m))));
      if ((requested.length || year) && !keys.length) return reply(t.ask.noMonth, btn(t.buttons.attendance,"a:all"));
      if (requested.length > 1 || (requested.length && keys.length > 1)) {
        return reply(lines(t.ask.chooseMonth, ...keys.map(k => {
          const m = data.months[k]!;
          return t.month(k)+" "+k.slice(0,4)+" · "+(intent === "attendance" ? t.ask.percent(percentText(v,m.percent),m.visited,m.counted) : t.ask.absences(m.absent,t.ask.periodMonth(t.inMonth(k))));
        })), ...keys.slice(-6).map(k=>btn(t.month(k)+" "+k.slice(0,4),"a:m:"+k)));
      }
      const key = requested.length ? keys[0] : undefined;
      const records = data.records.filter(r => (!year || r.date.startsWith(year+"-")) && (!key || r.date.startsWith(key)));
      const stats = key ? data.months[key]! : year ? attendanceStats(records) : data.overall;
      const where = key ? t.ask.periodMonth(t.inMonth(key)) : year ?? t.ask.periodAll;
      const more = btn(t.buttons.attendance, key ? `a:m:${key}` : "a:all");
      if (intent === "attendance") {
        return reply(lines(key ? `<b>${t.month(key)} ${key.slice(0,4)}</b>` : year, t.ask.percent(percentText(v, stats.percent), stats.visited, stats.counted)), more);
      }
      const missed = records.filter((r) => r.status === "absent" && (!key || r.date.startsWith(key)));
      return reply(lines(
        t.ask.absences(missed.length, where),
        missed.length > 0 && t.ask.absenceDates(t.listJoin(missed.map((r) => t.dateShort(r.date)))),
        stats.excused > 0 && t.ask.excusedNote(stats.excused),
      ), more, btn(t.attendance.history, "a:h:0"));
    }
    case "fix": {
      const mine = relevantActivities(await p.getActivities(s), await p.getProfile(s));
      const rejected = mine.filter((a) => a.state === "rejected");
      const locked = mine.filter((a) => a.state === "locked");
      const list = (items: typeof mine) => items.map((a) => `      ${icon(a.skill)} ${esc(a.title)}`);
      return {
        text: lines(
          ...(rejected.length ? [t.ask.fixSome(rejected.length), ...list(rejected)] : locked.length ? [] : [t.ask.fixNone]),
          ...(locked.length ? [t.ask.lockedSome(locked.length), ...list(locked)] : []),
        ),
        keyboard: [
          ...rejected.slice(0, 4).map((a) => [btn(`🛠 ${a.title}`, `t:f:${a.id}:r0`, "primary")]),
          ...locked.slice(0, 2).map((a) => [btn(`💬 ${a.title}`, `t:q:${a.id}:b0`, "primary")]),
          [again, btn(t.buttons.menu, "m")],
        ],
      };
    }
    case "todo": {
      const next = await p.getPrerequisites(s, "next");
      if (!next) return reply(t.ask.todoNoNext, btn(t.workshops.options, "w:options"), btn(t.buttons.tasks, "t"));
      const left = next.activities.filter((a) => a.state !== "done");
      return reply(left.length
        ? lines(t.ask.todoSome(esc(next.workshop.title)), ...left.map((a) => `      ${t.tasks.state[a.state].split(" ")[0]} ${esc(a.title)}`))
        : t.ask.todoNone(esc(next.workshop.title)), btn(t.tasks.required, "t:l:q:0"));
    }
  }
}
