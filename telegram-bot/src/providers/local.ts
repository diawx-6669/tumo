import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "csv-parse/sync";
import { activityState, parseRequiredLevel, prerequisitesFor } from "../calculations/activities.js";
import { buildAttendance, buildFreezeRisk } from "../calculations/attendance.js";
import { datesOnDays, parseDays } from "../calculations/dates.js";
import { chooseNextStep, suggestWorkshops } from "../calculations/recommend.js";
import { buildSchedule } from "../calculations/schedule.js";
import {
  AccessRevokedError,
  type Achievements, type Activity, type Attempt, type AttemptStatus, type Attendance, type AttendanceRecord,
  type AttendanceStatus, type Coach, type DataProvider, type FreezeRisk, type ISODate, type Prerequisites,
  type Profile, type Recommendations, type Room, type Session, type SessionKind, type SubscriptionStatus,
  type Workshop,
} from "./types.js";

type Row = Record<string, string>;

const MODE_KIND: Record<string, SessionKind> = {
  Workshop: "workshop", "Self-learning": "self-learning", "Онбординг": "onboarding",
};
const ROOM_KIND: Record<string, Room["kind"]> = {
  "workshop room": "workshop", "зона самообучения": "self-learning", "кафе": "cafe",
};

function groupBy(rows: Row[], column: string): Map<string, Row[]> {
  const map = new Map<string, Row[]>();
  for (const row of rows) {
    const key = row[column]!;
    const list = map.get(key);
    if (list) list.push(row); else map.set(key, [row]);
  }
  return map;
}

/** Читает выданные CSV один раз при запуске. Все расчёты — в src/calculations. */
export class LocalDataProvider implements DataProvider {
  private readonly learners: Map<string, Row>;
  private readonly workshops: Map<string, Workshop>;
  private readonly subscriptions: Map<string, Row[]>;
  private readonly attempts: Map<string, Row[]>;
  private readonly attendance: Map<string, Row[]>;
  private readonly activityRows: Row[];
  private readonly friendRows: Row[];
  private readonly rooms: Room[];

  constructor(dataDir: string, private readonly today: ISODate) {
    const read = (name: string): Row[] =>
      parse(readFileSync(join(dataDir, name), "utf8"), { columns: true, bom: true, skip_empty_lines: true, trim: true });

    this.learners = new Map(read("learners.csv").map((r) => [r.learner_id!, r]));
    this.workshops = new Map(read("workshops.csv").map((r) => {
      const days = parseDays(r.days!);
      const firstSession = datesOnDays(r.start_date!, r.end_date!, days)[0]!;
      const workshop: Workshop = {
        id: r.workshop_id!, title: r.title!, skill: r.skill!, level: Number(r.level), leader: r.workshop_leader!,
        room: r.room!, floor: Number(r.floor), days, time: r.time!, startDate: r.start_date!, endDate: r.end_date!,
        firstSession, sessions: Number(r.sessions), status: null,
      };
      return [workshop.id, workshop];
    }));
    this.subscriptions = groupBy(read("subscriptions.csv"), "learner_id");
    this.attempts = groupBy(read("activity_attempts.csv"), "learner_id");
    this.attendance = groupBy(read("attendance.csv"), "learner_id");
    this.activityRows = read("activities.csv");
    this.friendRows = read("friends.csv");
    this.rooms = read("rooms.csv").map((r) => ({
      id: r.room!, floor: Number(r.floor), kind: ROOM_KIND[r.kind!]!, svgId: r.svg_id!,
      cx: Number(r.cx), cy: Number(r.cy), w: Number(r.w), h: Number(r.h), angle: Number(r.angle),
      howToGet: r.how_to_get!,
    }));
  }

  /** Только для локального CLI. Обработчики бота этот список не видят. */
  listLearnerIds(): string[] { return [...this.learners.keys()]; }
  hasLearner(id: string): boolean { return this.learners.has(id); }

  private learner(subject: string): Row {
    const row = this.learners.get(subject);
    if (!row) throw new AccessRevokedError();
    return row;
  }

  private subscribed(subject: string, ...statuses: SubscriptionStatus[]): Workshop[] {
    return (this.subscriptions.get(subject) ?? [])
      .filter((s) => statuses.includes(s.status as SubscriptionStatus))
      .map((s) => ({ ...this.workshops.get(s.workshop_id!)!, status: s.status as SubscriptionStatus }));
  }

  private records(subject: string): AttendanceRecord[] {
    return (this.attendance.get(subject) ?? []).map((r) => ({
      date: r.date!, kind: MODE_KIND[r.mode!]!, status: r.status as AttendanceStatus,
      workshopTitle: r.workshop_id ? this.workshops.get(r.workshop_id)!.title : null,
    }));
  }

  async getAcademicToday(): Promise<ISODate> { return this.today; }

  async getProfile(subject: string): Promise<Profile> {
    const l = this.learner(subject);
    const mine = this.friendRows.filter((f) => f.learner_id === subject || f.friend_id === subject);
    const accepted = new Set(mine.filter((f) => f.status === "accepted")
      .map((f) => (f.learner_id === subject ? f.friend_id : f.learner_id)));
    return {
      firstName: l.first_name!, lastName: l.last_name!, age: Number(l.age),
      stage: l.stage as Profile["stage"], accountStatus: l.status as Profile["accountStatus"],
      skills: l.skills!.split(";").map((s) => s.trim()).filter(Boolean),
      pairDays: parseDays(l.pair_days!), pairTime: l.pair_time!, joinedDate: l.joined_date!,
      academicToday: this.today,
      friends: {
        accepted: accepted.size,
        incoming: mine.filter((f) => f.status === "pending" && f.friend_id === subject).length,
        outgoing: mine.filter((f) => f.status === "pending" && f.learner_id === subject).length,
      },
    };
  }

  async getCoach(subject: string): Promise<Coach | null> {
    const l = this.learner(subject);
    return l.learning_coach ? { name: l.learning_coach, assignedDate: l.coach_assigned_date! } : null;
  }

  async getAttendance(subject: string): Promise<Attendance> {
    this.learner(subject);
    return buildAttendance(this.records(subject));
  }

  async getFreezeRisk(subject: string): Promise<FreezeRisk> {
    return buildFreezeRisk(this.learner(subject).status as "Active" | "Freeze", this.records(subject), this.today);
  }

  async getCurrentWorkshop(subject: string): Promise<Workshop | null> {
    this.learner(subject);
    return this.subscribed(subject, "Ongoing")[0] ?? null;
  }

  async getNextWorkshop(subject: string): Promise<Workshop | null> {
    this.learner(subject);
    return this.subscribed(subject, "Subscribed")[0] ?? null;
  }

  async getActivities(subject: string): Promise<Activity[]> {
    this.learner(subject);
    const byActivity = groupBy(this.attempts.get(subject) ?? [], "activity_id");
    return this.activityRows.map((a) => {
      const attempts: Attempt[] = (byActivity.get(a.activity_id!) ?? [])
        .map((t) => ({
          number: Number(t.attempt), date: t.submitted!, status: t.status as AttemptStatus, feedback: t.wl_feedback!,
        }))
        .sort((x, y) => x.number - y.number);
      return {
        id: a.activity_id!, title: a.title!, skill: a.skill!, branch: a.branch!,
        requiredForLevel: parseRequiredLevel(a.prerequisite_for!), state: activityState(attempts), attempts,
      };
    });
  }

  async getPrerequisites(subject: string, target: "current" | "next"): Promise<Prerequisites | null> {
    const workshop = target === "next" ? await this.getNextWorkshop(subject) : await this.getCurrentWorkshop(subject);
    if (!workshop) return null;
    return { workshop, ...prerequisitesFor(await this.getActivities(subject), workshop) };
  }

  async getSchedule(subject: string, from: ISODate, to: ISODate): Promise<Session[]> {
    const l = this.learner(subject);
    const ranges = new Map([...this.workshops.values()].map((w) => [w.startDate, { start: w.startDate, end: w.endDate }]));
    const future = buildSchedule({
      stage: l.stage as Profile["stage"], accountStatus: l.status as Profile["accountStatus"],
      pairDays: parseDays(l.pair_days!), pairTime: l.pair_time!,
      current: await this.getCurrentWorkshop(subject), next: await this.getNextWorkshop(subject),
      cycleRanges: [...ranges.values()], today: this.today,
    }, from, to);
    const past = (this.attendance.get(subject) ?? [])
      .filter((r) => r.date! >= from && r.date! <= to && r.date! < this.today)
      .map((r): Session => {
        const workshop = r.workshop_id ? this.workshops.get(r.workshop_id)! : null;
        const [startTime = "", endTime = ""] = (workshop?.time ?? l.pair_time!).split("-");
        return {
          date: r.date!, startTime, endTime, kind: MODE_KIND[r.mode!]!, workshop,
          roomId: workshop?.room ?? "SL", floor: workshop?.floor ?? 3,
          attendance: r.status as AttendanceStatus, confirmed: true,
        };
      });
    return [...past, ...future].sort((a, b) => a.date.localeCompare(b.date));
  }

  async getNextSession(subject: string): Promise<Session | null> {
    return (await this.getSchedule(subject, this.today, "2099-12-31"))[0] ?? null;
  }

  async getRecommendations(subject: string): Promise<Recommendations> {
    const profile = await this.getProfile(subject);
    const activities = await this.getActivities(subject);
    const current = await this.getCurrentWorkshop(subject);
    const next = await this.getNextWorkshop(subject);
    const step = chooseNextStep({
      freeze: await this.getFreezeRisk(subject), activities, current, next,
      currentPrereqs: await this.getPrerequisites(subject, "current"),
      nextPrereqs: await this.getPrerequisites(subject, "next"),
      nextSession: await this.getNextSession(subject),
    });
    const workshops = next ? [] : suggestWorkshops(
      [...this.workshops.values()].filter((w) => w.startDate > this.today), activities,
      { ...profile, finished: this.subscribed(subject, "Complete", "Ongoing") },
    );
    return { step, workshops };
  }

  async getAchievements(subject: string): Promise<Achievements> {
    const done = (await this.getActivities(subject)).filter((a) => a.state === "done");
    const bySkill = new Map<string, number>();
    for (const a of done) bySkill.set(a.skill, (bySkill.get(a.skill) ?? 0) + 1);
    return {
      completedWorkshops: this.subscribed(subject, "Complete"),
      otherWorkshops: this.subscribed(subject, "Participated", "Incomplete", "Withdrawn"),
      awardedActivities: done.length,
      awardedBySkill: [...bySkill].map(([skill, count]) => ({ skill, count })).sort((a, b) => b.count - a.count),
    };
  }

  async getRooms(): Promise<Room[]> { return this.rooms; }
  async getRoom(roomId: string): Promise<Room | null> { return this.rooms.find((r) => r.id === roomId) ?? null; }
}
