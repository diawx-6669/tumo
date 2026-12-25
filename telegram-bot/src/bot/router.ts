import type { Screen, View } from "./screen.js";
import { homeScreen, moreScreen, stepScreen, whyScreen } from "../handlers/home.js";
import { nextSessionScreen, scheduleScreen, todayScreen, weekScreen } from "../handlers/schedule.js";
import { simulateAbsence, attendanceScreen, freezeScreen, historyScreen, howScreen, simulateScreen, SIMULATION_OPTIONS } from "../handlers/attendance.js";
import { activityScreen, coachQuestionScreen, questionScreen, recoveryScreen, taskListScreen, tasksScreen } from "../handlers/tasks.js";
import { findRoomScreen, floorScreen, mapScreen, myPlaceScreen, roomByIdScreen } from "../handlers/map.js";
import { forecastScreen, workshopHistoryScreen, workshopOptionsScreen, workshopScreen, workshopsScreen } from "../handlers/workshops.js";
import { achievementCardScreen, achievementsScreen, profileScreen } from "../handlers/profile.js";
import { answerScreen, askScreen } from "../handlers/ask.js";
import type { Intent } from "../services/intents.js";

const INTENTS: ReadonlySet<string> = new Set<Intent>([
  "coach", "freeze", "fix", "todo", "nextWorkshop", "where", "next", "absences", "attendance", "step",
]);
const RET = /^[srpbndq]\d{1,2}$/;
const int = (x: string | undefined): number | null => (x !== undefined && /^-?\d{1,3}$/.test(x) ? Number(x) : null);

/**
 * Кнопка → экран. В callback_data нет ID ученика: чужой профиль подставить нечем.
 * Незнакомые или испорченные данные дают null — бот откроет главное меню.
 */
export async function route(v: View, data: string): Promise<Screen | null> {
  const [section, a, b, c] = data.split(":");
  switch (section) {
    case "m": return homeScreen(v);
    case "more": return moreScreen(v);
    case "n": return a === "why" ? whyScreen(v) : stepScreen(v);
    case "s":
      if (!a) return scheduleScreen(v);
      if (a === "today") return todayScreen(v);
      if (a === "next") return nextSessionScreen(v);
      return a === "w" && int(b) !== null ? weekScreen(v, int(b)!) : null;
    case "a":
      if (a === "all") return attendanceScreen(v, null);
      if (a === "m" && b && /^\d{4}-\d{2}$/.test(b)) return attendanceScreen(v, b);
      if (a === "h" && int(b) !== null) return historyScreen(v, int(b)!);
      if (a === "freeze") return freezeScreen(v);
      if (a === "how") return howScreen(v);
      if (a === "ask") return freezeQuestion(v);
      if (a === "miss" && SIMULATION_OPTIONS.includes(Number(b))) return simulateAbsence(v, Number(b));
      if (a === "sim") {
        if (!b) return simulateScreen(v, null);
        return SIMULATION_OPTIONS.includes(Number(b)) ? simulateScreen(v, Number(b)) : null;
      }
      return null;
    case "t":
      if (!a) return tasksScreen(v);
      if (a === "l") return b && "rpbndq".includes(b) && b.length === 1 && int(c) !== null ? taskListScreen(v, b, int(c)!) : null;
      if (!b || !c || !RET.test(c)) return null;
      return a === "o" ? activityScreen(v, b, c) : a === "f" ? recoveryScreen(v, b, c) : a === "q" ? coachQuestionScreen(v, b, c) : null;
    case "g":
      if (!a) return mapScreen(v);
      if (a === "mine") return myPlaceScreen(v);
      if (a === "find") return findRoomScreen(v);
      if (a === "f" && int(b) !== null) return floorScreen(v, int(b)!);
      return a === "r" && b ? roomByIdScreen(v, b) : null;
    case "forecast": return forecastScreen(v, a);
    case "w":
      if (!a) return workshopsScreen(v);
      if (a === "cur") return workshopScreen(v, "current");
      if (a === "next") return workshopScreen(v, "next");
      if (a === "hist") return workshopHistoryScreen(v);
      return a === "options" ? workshopOptionsScreen(v) : null;
    case "p":
      if (!a) return profileScreen(v);
      return a === "ach" ? achievementsScreen(v) : a === "card" ? achievementCardScreen(v) : null;
    case "q":
      if (!a) return askScreen(v);
      return a === "i" && b && INTENTS.has(b) ? answerScreen(v, { intent: b as Intent, month: null, year: null }) : null;
    default: return null;
  }
}

async function freezeQuestion(v: View): Promise<Screen> {
  const [profile, coach, f] = await Promise.all([v.p.getProfile(v.s), v.p.getCoach(v.s), v.p.getFreezeRisk(v.s)]);
  if (!f.atRisk) return freezeScreen(v);
  return questionScreen(v, v.t.attendance.askCoach({
    coach: coach?.name ?? v.t.profile.coach, name: `${profile.firstName} ${profile.lastName}`, frozen: f.accountStatus === "Freeze",
    from: v.t.dateShort(f.windowStart), to: v.t.dateShort(f.windowEnd),
  }), "a:freeze");
}
