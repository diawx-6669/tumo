import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AttemptStatus, AttendanceStatus, LessonMode, Room, SubscriptionStatus, Weekday } from '../shared/contracts';
import { skillByRu } from '../shared/skills';
import type { StudyData } from './domain/types';

/** Учебная дата кейса. Сроки сессий и ссылок считаются по настоящим часам, не по ней */
export const AS_OF = '2026-12-22';

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1)!.push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1)!.push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  if (cell || rows.at(-1)!.length) rows.at(-1)!.push(cell);
  const [head, ...body] = rows.filter((r) => r.length > 1 || r[0]);
  return body.map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i] ?? ''])));
}

const DAY: Record<string, Weekday> = { Пн: 1, Вт: 2, Ср: 3, Чт: 4, Пт: 5, Сб: 6, Вс: 7 };
const MODE: Record<string, LessonMode> = { Workshop: 'workshop', 'Self-learning': 'self-learning', Онбординг: 'onboarding' };
const KIND: Record<string, Room['kind']> = { 'workshop room': 'workshop', 'зона самообучения': 'self-learning', кафе: 'cafe' };
const pick = <T>(map: Record<string, T>, key: string): T => {
  const v = map[key];
  if (v === undefined) throw new Error(`Неизвестное значение в данных: «${key}»`);
  return v;
};
const days = (s: string) => s.split(',').map((d) => pick(DAY, d.trim()));
const span = (s: string) => { const [start, end] = s.split('-'); return { start: start!.trim(), end: end!.trim() }; };

export type Account = { learnerId: string; username: string; password: string };

export function loadData(dir: string): { study: StudyData; accounts: Account[] } {
  const read = (name: string) => parseCsv(readFileSync(join(dir, `${name}.csv`), 'utf8')) as Record<string, any>[];
  const study: StudyData = {
    learners: read('learners').map((r) => {
      const t = span(r.pair_time);
      return {
        id: r.learner_id, firstName: r.first_name, lastName: r.last_name, age: Number(r.age),
        stage: r.stage === 'Онбординг' ? 'onboarding' : 'self-learning', status: r.status,
        skills: r.skills.split(';').map((s: string) => s.trim()).filter(Boolean).map(skillByRu),
        coach: r.learning_coach, pairDays: days(r.pair_days), pairStart: t.start, pairEnd: t.end,
        joinedDate: r.joined_date, coachSince: r.coach_assigned_date,
      };
    }),
    workshops: read('workshops').map((r) => ({
      id: r.workshop_id, skill: skillByRu(r.skill), level: Number(r.level) as 1 | 2, title: r.title, cycle: r.cycle, leader: r.workshop_leader,
      room: r.room, floor: Number(r.floor) as 2 | 3, days: days(r.days), ...span(r.time), startDate: r.start_date, endDate: r.end_date, sessions: Number(r.sessions),
    })),
    subscriptions: read('subscriptions').map((r) => ({ learnerId: r.learner_id, workshopId: r.workshop_id, status: r.status as SubscriptionStatus })),
    activities: read('activities').map((r) => ({
      id: r.activity_id, skill: skillByRu(r.skill), branch: r.branch, title: r.title,
      requiredForLevel: r.prerequisite_for ? (Number(r.prerequisite_for.replace('Level ', '')) as 1 | 2) : null,
    })),
    attempts: read('activity_attempts').map((r) => ({
      learnerId: r.learner_id, activityId: r.activity_id, n: Number(r.attempt), date: r.submitted, status: r.status as AttemptStatus, feedback: r.wl_feedback || null,
    })),
    attendance: read('attendance').map((r) => ({
      learnerId: r.learner_id, date: r.date, mode: pick(MODE, r.mode), workshopId: r.workshop_id || null, status: r.status as AttendanceStatus,
    })),
    friends: read('friends').map((r) => ({ from: r.learner_id, to: r.friend_id, status: r.status, since: r.since })),
    rooms: read('rooms').map((r) => ({
      id: r.room, floor: Number(r.floor) as 2 | 3, kind: pick(KIND, r.kind), svgId: r.svg_id,
      cx: Number(r.cx), cy: Number(r.cy), w: Number(r.w), h: Number(r.h), angle: Number(r.angle), howToGet: r.how_to_get,
    })),
  };
  const accounts = read('accounts').map((r) => ({ learnerId: r.learner_id, username: r.username, password: r.password }));
  return { study, accounts };
}
