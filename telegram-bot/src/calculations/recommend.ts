import type {
  Activity, FreezeRisk, NextStep, Prerequisites, Session, Workshop, WorkshopSuggestion,
} from "../providers/types.js";
import { isRequiredFor, prerequisitesFor } from "./activities.js";

export interface StepInput {
  freeze: FreezeRisk;
  activities: Activity[];
  current: Workshop | null;
  next: Workshop | null;
  currentPrereqs: Prerequisites | null;
  nextPrereqs: Prerequisites | null;
  nextSession: Session | null;
}

/**
 * Тот же порядок, что на сайте (server/domain/dashboard.ts): Freeze → риск → блокировка →
 * требования следующего воркшопа → всё готово → требования текущего → ближайшее занятие.
 * Внутри воркшопа: сначала исправить, потом сдать новое, потом ждать проверки.
 * Отклонённое задание чужого курса шагом не становится: на ближайший воркшоп оно не влияет.
 */
export function chooseNextStep(input: StepInput): NextStep {
  const { freeze, current, next, nextPrereqs, currentPrereqs } = input;
  const absences = freeze.windowRecords.filter((r) => r.status === "absent").map((r) => r.date);
  if (freeze.accountStatus === "Freeze") return { kind: "frozen", absences };
  if (freeze.atRisk) return { kind: "freeze-risk", absences };

  const targetOf = (a: Activity) => (isRequiredFor(a, next) ? nextPrereqs : isRequiredFor(a, current) ? currentPrereqs : null);
  const step = (kind: NextStep["kind"], activity: Activity, target: Prerequisites | null): NextStep => ({
    kind, activity,
    ...(target ? { workshop: target.workshop, prerequisites: { done: target.done, total: target.total } } : {}),
  });

  const locked = input.activities.find((a) => a.state === "locked");
  if (locked) return step("locked", locked, targetOf(locked));
  for (const target of [nextPrereqs, currentPrereqs]) {
    if (!target) continue;
    for (const [state, kind] of [["rejected", "rejected"], ["new", "prerequisite"], ["pending", "pending"]] as const) {
      const activity = target.activities.find((a) => a.state === state);
      if (activity) return step(kind, activity, target);
    }
    if (target === nextPrereqs && target.done === target.total) {
      return { kind: "prepare", workshop: target.workshop, prerequisites: { done: target.done, total: target.total } };
    }
  }
  if (input.nextSession) return { kind: "session", session: input.nextSession };
  return { kind: "none" };
}

/** Варианты будущего цикла по своим направлениям. Это подсказка, а не запись. */
export function suggestWorkshops(
  future: Workshop[], activities: Activity[],
  learner: { skills: string[]; pairDays: number[]; pairTime: string; finished: Workshop[] },
): WorkshopSuggestion[] {
  const key = (w: Pick<Workshop, "skill" | "level">) => `${w.skill}#${w.level}`;
  const finished = new Set(learner.finished.map(key));
  return future
    .filter((w) => learner.skills.includes(w.skill) && !finished.has(key(w)))
    .map((workshop) => {
      const p = prerequisitesFor(activities, workshop);
      return {
        workshop,
        matchesPair: workshop.time === learner.pairTime && workshop.days.join() === learner.pairDays.join(),
        prerequisitesDone: p.done, prerequisitesTotal: p.total,
      };
    })
    .sort((a, b) =>
      Number(b.matchesPair) - Number(a.matchesPair) ||
      (a.prerequisitesTotal - a.prerequisitesDone) - (b.prerequisitesTotal - b.prerequisitesDone) ||
      a.workshop.firstSession.localeCompare(b.workshop.firstSession));
}
