import type { Activity, ActivityState, Attempt, Workshop } from "../providers/types.js";

export const REJECTS_TO_LOCK = 3;

/** Любой Award засчитывает активность. Три Reject без Award — блокировка. */
export function activityState(attempts: Pick<Attempt, "number" | "status">[]): ActivityState {
  if (attempts.length === 0) return "new";
  if (attempts.some((a) => a.status === "Award")) return "done";
  if (attempts.filter((a) => a.status === "Reject").length >= REJECTS_TO_LOCK) return "locked";
  const last = attempts.reduce((x, y) => (y.number > x.number ? y : x));
  return last.status === "Pending" ? "pending" : "rejected";
}

export function parseRequiredLevel(value: string): number | null {
  const match = /^Level (\d+)$/.exec(value.trim());
  return match ? Number(match[1]) : null;
}

export function prerequisitesFor(activities: Activity[], workshop: Pick<Workshop, "skill" | "level">) {
  const list = activities.filter((a) => a.skill === workshop.skill && a.requiredForLevel === workshop.level);
  return { activities: list, done: list.filter((a) => a.state === "done").length, total: list.length };
}

export const isRequiredFor = (activity: Activity, workshop: Workshop | null): boolean =>
  workshop !== null && activity.skill === workshop.skill && activity.requiredForLevel === workshop.level;

export const lastFeedback = (activity: Activity): Attempt | null =>
  activity.attempts.findLast((a) => a.status === "Reject" && a.feedback !== "") ?? null;
