import type { AccountStatus, AttemptStatus, AttendanceStatus, IsoDate, LessonMode, Room, Skill, Stage, SubscriptionStatus, Weekday } from '../../shared/contracts';

export type LearnerRow = {
  id: string; firstName: string; lastName: string; age: number; stage: Stage; status: AccountStatus;
  skills: Skill[]; coach: string; pairDays: Weekday[]; pairStart: string; pairEnd: string;
  joinedDate: IsoDate; coachSince: IsoDate;
};
export type WorkshopRow = {
  id: string; skill: Skill; level: 1 | 2; title: string; cycle: string; leader: string; room: string; floor: 2 | 3;
  days: Weekday[]; start: string; end: string; startDate: IsoDate; endDate: IsoDate; sessions: number;
};
export type SubscriptionRow = { learnerId: string; workshopId: string; status: SubscriptionStatus };
export type ActivityRow = { id: string; skill: Skill; branch: string; title: string; requiredForLevel: 1 | 2 | null };
export type AttemptRow = { learnerId: string; activityId: string; n: number; date: IsoDate; status: AttemptStatus; feedback: string | null };
export type AttendanceRow = { learnerId: string; date: IsoDate; mode: LessonMode; workshopId: string | null; status: AttendanceStatus };
export type FriendRow = { from: string; to: string; status: 'accepted' | 'pending'; since: IsoDate };

/** Учебные таблицы без логинов и паролей */
export type StudyData = {
  learners: LearnerRow[]; workshops: WorkshopRow[]; subscriptions: SubscriptionRow[]; activities: ActivityRow[];
  attempts: AttemptRow[]; attendance: AttendanceRow[]; friends: FriendRow[]; rooms: Room[];
};
