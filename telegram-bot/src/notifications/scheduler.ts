import { DateTime } from "luxon";
import type { View } from "../bot/screen.js";
import { TIME_ZONE } from "../config/env.js";
import { daysBetween, mondayOf, weekday } from "../calculations/dates.js";
import type { DataProvider } from "../providers/types.js";
import { AccessRevokedError } from "../providers/types.js";
import type { NotifyPrefs } from "../services/prefs.js";
import type { Lang, Storage } from "../services/storage.js";
import { log } from "../utils/log.js";
import {
  attemptMessage, freezeMessage, hourMessage, prerequisitesMessage, todayMessage, weeklyMessage, type Category, type Notification,
} from "./messages.js";

const TICK_MS = 20_000;
export interface Due extends Notification { key: string; category: Category }

const minutesOf = (time: string) => { const [h = 0, m = 0] = time.split(":").map(Number); return h * 60 + m; };

/**
 * Какие уведомления пора отправить. Дата — учебная (в local всегда 22.12.2026, на сайте — сегодняшняя),
 * время суток — настоящее, по Астане.
 */
export async function collectDue(v: View, clock: DateTime, isEnabled: (c: Category) => boolean): Promise<Due[]> {
  const now = clock.setZone(TIME_ZONE);
  const minute = now.hour * 60 + now.minute;
  const between = (from: number, to: number) => now.hour >= from && now.hour < to;
  const today = await v.p.getAcademicToday(v.s);
  const due: Due[] = [];
  const add = (category: Category, key: string, n: Notification | null) => { if (n) due.push({ ...n, category, key: `${category}:${key}` }); };

  if ((isEnabled("today") && between(8, 10)) || isEnabled("hour")) {
    const s = await v.p.getNextSession(v.s);
    if (s?.confirmed && s.date === today) {
      if (isEnabled("today") && between(8, 10)) add("today", today, todayMessage(v, s));
      const left = minutesOf(s.startTime) - minute;
      if (isEnabled("hour") && left > 0 && left <= 60) add("hour", `${s.date}:${s.startTime}`, hourMessage(v, s, left));
    }
  }
  if (isEnabled("freeze") && between(9, 21)) {
    const f = await v.p.getFreezeRisk(v.s);
    // Один раз за эпизод: новый ключ появится после следующего посещения или смены статуса.
    if (f.atRisk) add("freeze", `${f.accountStatus}:${(await v.p.getAttendance(v.s)).lastVisit}`, await freezeMessage(v));
  }
  if (isEnabled("prerequisites") && between(16, 20)) {
    const n = await prerequisitesMessage(v);
    const next = await v.p.getNextWorkshop(v.s);
    if (n && next && daysBetween(today, next.startDate) <= 21) add("prerequisites", n.key, n);
  }
  if (isEnabled("weekly") && weekday(today) === 7 && between(18, 21)) add("weekly", mondayOf(today), await weeklyMessage(v, mondayOf(today)));
  if (between(8, 21)) {
    for (const a of await v.p.getActivities(v.s)) {
      for (const x of a.attempts) {
        if (x.status !== "Pending") add(x.status === "Award" ? "award" : "feedback", `${a.id}:${x.number}:${x.status}`, attemptMessage(v, a, x));
      }
    }
  }
  return due;
}

/** Всё, что проверено до подключения, новым не считается. */
export async function rememberExistingAttempts(p: DataProvider, storage: Storage, telegramId: number, subject: string, now = Date.now()): Promise<void> {
  const activities = await p.getActivities(subject);
  storage.transaction(() => {
    for (const a of activities) {
      for (const x of a.attempts) {
        if (x.status !== "Pending") storage.claimEvent(telegramId, `${x.status === "Award" ? "award" : "feedback"}:${a.id}:${x.number}:${x.status}`, now);
      }
    }
  });
}

export interface SchedulerDeps {
  storage: Storage;
  prefs: NotifyPrefs;
  viewFor(telegramId: number, subject: string, lang: Lang): View;
  send(telegramId: number, n: Notification, v: View): Promise<void>;
  clock?: () => DateTime;
}

export class NotificationScheduler {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  constructor(private readonly d: SchedulerDeps) {}

  start(): void {
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
  }
  stop(): void { if (this.timer) clearInterval(this.timer); }

  /** Возвращает число отправленных сообщений. */
  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let sent = 0;
    try {
      const clock = (this.d.clock ?? (() => DateTime.now()))();
      const { storage } = this.d;
      for (const { telegramId, subject } of storage.listLinks()) {
        try { sent += await this.processUser(telegramId, subject, clock); }
        catch (e) {
          // Отключили на сайте: больше ничего не присылаем и забываем привязку.
          if (e instanceof AccessRevokedError) storage.unlink(telegramId);
          else log.error("Уведомления: пользователь пропущен", e);
        }
      }
    } finally { this.running = false; }
    return sent;
  }

  private async processUser(telegramId: number, subject: string, clock: DateTime): Promise<number> {
    const { storage } = this.d;
    const v = this.d.viewFor(telegramId, subject, storage.getLang(telegramId) ?? "ru");
    const chosen = await this.d.prefs.get(telegramId, subject);
    const enabled = (c: Category) => chosen.has(c);
    let sent = 0;
    for (const n of await collectDue(v, clock, enabled)) {
      // Привязка могла измениться, пока готовились сообщения.
      if (storage.getSubject(telegramId) !== subject) return sent;
      if (!storage.claimEvent(telegramId, n.key, clock.toMillis())) continue;
      if (!enabled(n.category)) continue; // выключено: событие отмечаем, но не присылаем позже
      try { await this.d.send(telegramId, n, v); sent++; }
      catch (e) { storage.releaseEvent(telegramId, n.key); throw e; }
    }
    return sent;
  }
}
