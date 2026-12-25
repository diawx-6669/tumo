/**
 * Контракт между ботом и источником данных.
 * Бот работает только с этими типами и не знает, откуда они: из CSV или с сайта.
 */
export type ISODate = string; // 2026-12-22
export type AttendanceStatus = "present" | "late" | "absent" | "excused";
export type AttemptStatus = "Award" | "Reject" | "Pending";
export type SubscriptionStatus =
  | "Complete" | "Participated" | "Incomplete" | "Withdrawn" | "Ongoing" | "Subscribed";
export type SessionKind = "workshop" | "self-learning" | "onboarding";
/** Состояние активности для конкретного ученика. */
export type ActivityState = "done" | "rejected" | "pending" | "locked" | "new";

export interface Profile {
  firstName: string;
  lastName: string;
  age: number;
  stage: "Self-learning" | "Онбординг";
  accountStatus: "Active" | "Freeze";
  skills: string[];
  pairDays: number[]; // ISO: 1 = понедельник
  pairTime: string; // 14:30-16:30
  joinedDate: ISODate;
  academicToday: ISODate;
  friends: { accepted: number; incoming: number; outgoing: number };
}

export interface Coach { name: string; assignedDate: ISODate }

export interface AttendanceRecord {
  date: ISODate;
  kind: SessionKind;
  workshopTitle: string | null;
  status: AttendanceStatus;
}

export interface AttendanceStats {
  present: number; late: number; absent: number; excused: number;
  visited: number;
  counted: number;
  /** null — в периоде нет занятий, которые участвуют в расчёте. */
  percent: number | null;
}

export interface Attendance {
  overall: AttendanceStats;
  /** Ключ — месяц 2026-11, 2026-12. */
  months: Record<string, AttendanceStats>;
  records: AttendanceRecord[]; // от старых к новым
  lastVisit: ISODate | null;
}

export interface FreezeRisk {
  accountStatus: "Active" | "Freeze";
  /** Freeze ИЛИ ни одного present/late в контрольном окне. */
  atRisk: boolean;
  windowStart: ISODate;
  windowEnd: ISODate;
  windowRecords: AttendanceRecord[];
}

export interface Workshop {
  id: string;
  title: string;
  skill: string;
  level: number;
  leader: string;
  room: string;
  floor: number;
  days: number[];
  time: string;
  startDate: ISODate;
  endDate: ISODate;
  /** Первое занятие группы: не всегда совпадает со startDate цикла. */
  firstSession: ISODate;
  sessions: number;
  status: SubscriptionStatus | null; // null — ученик не записан
}

export interface Attempt { number: number; date: ISODate; status: AttemptStatus; feedback: string }

export interface Activity {
  id: string;
  title: string;
  skill: string;
  branch: string;
  /** Уровень воркшопа, для которого активность обязательна. null — Orientation или бонус. */
  requiredForLevel: number | null;
  state: ActivityState;
  attempts: Attempt[];
}

export interface Prerequisites { workshop: Workshop; done: number; total: number; activities: Activity[] }

export interface Session {
  date: ISODate;
  startTime: string;
  endTime: string;
  kind: SessionKind;
  workshop: Workshop | null;
  roomId: string;
  floor: number;
  /** Отметка журнала, если занятие уже прошло. */
  attendance: AttendanceStatus | null;
  /** false — аккаунт заморожен, посещение нужно подтвердить у коуча. */
  confirmed: boolean;
}

export interface Room {
  id: string;
  floor: number;
  kind: "workshop" | "self-learning" | "cafe";
  svgId: string;
  cx: number; cy: number; w: number; h: number; angle: number;
  howToGet: string;
}

export type StepKind =
  | "frozen" | "freeze-risk" | "locked" | "rejected" | "prerequisite"
  | "pending" | "prepare" | "session" | "none";

export interface NextStep {
  kind: StepKind;
  activity?: Activity;
  /** Воркшоп, к которому относится шаг. */
  workshop?: Workshop;
  prerequisites?: { done: number; total: number };
  session?: Session;
  /** Даты пропусков в контрольном окне — для шагов frozen и freeze-risk. */
  absences?: ISODate[];
}

export interface WorkshopSuggestion {
  workshop: Workshop;
  matchesPair: boolean;
  prerequisitesDone: number;
  prerequisitesTotal: number;
}

export interface Recommendations { step: NextStep; workshops: WorkshopSuggestion[] }

export interface Achievements {
  completedWorkshops: Workshop[];
  otherWorkshops: Workshop[]; // Participated, Incomplete, Withdrawn
  awardedActivities: number;
  awardedBySkill: { skill: string; count: number }[];
}

/**
 * subject — непрозрачный идентификатор привязки. Бот получает его только после
 * проверки одноразового кода и никогда не принимает от пользователя.
 */
export interface DataProvider {
  getAcademicToday(subject: string): Promise<ISODate>;
  getProfile(subject: string): Promise<Profile>;
  getAttendance(subject: string): Promise<Attendance>;
  getFreezeRisk(subject: string): Promise<FreezeRisk>;
  getCurrentWorkshop(subject: string): Promise<Workshop | null>;
  getNextWorkshop(subject: string): Promise<Workshop | null>;
  getActivities(subject: string): Promise<Activity[]>;
  getPrerequisites(subject: string, target: "current" | "next"): Promise<Prerequisites | null>;
  getSchedule(subject: string, from: ISODate, to: ISODate): Promise<Session[]>;
  getNextSession(subject: string): Promise<Session | null>;
  getRecommendations(subject: string): Promise<Recommendations>;
  getAchievements(subject: string): Promise<Achievements>;
  getCoach(subject: string): Promise<Coach | null>;
  /** Схема центра одинакова для всех, персональных данных в ней нет. */
  getRooms(): Promise<Room[]>;
  getRoom(roomId: string): Promise<Room | null>;
}

/** Привязка больше не действует: ученик отозван на сайте или не найден. */
export class AccessRevokedError extends Error {
  constructor() { super("Привязка не действует"); this.name = "AccessRevokedError"; }
}
/** Источник временно недоступен. */
export class DataUnavailableError extends Error {
  constructor(message = "Источник данных недоступен") { super(message); this.name = "DataUnavailableError"; }
}
