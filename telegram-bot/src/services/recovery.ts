import type { Activity } from "../providers/types.js";
import type { Lang } from "./storage.js";
import { RECOVERY_KK } from "./recovery-kk.js";

export interface Recovery {
  original: string;
  date: string;
  problem: string | null;
  steps: string[];
  /** Сколько отклонённых попыток содержат то же замечание. */
  repeated: number;
}

const REPEAT_PREFIX = /^Уже лучше, но замечание осталось\.\s*/;
const strip = (text: string) => text.replace(REPEAT_PREFIX, "").trim();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/**
 * Разбирает замечание: первое предложение — проблема, остальные — действия.
 * Текст берётся только из замечания, ничего не додумывается.
 */
export function splitFeedback(feedback: string): { problem: string | null; steps: string[] } {
  const text = strip(feedback);
  const sentences = text.split(/(?<=[.!?])\s+(?=[«A-ZА-ЯЁ])/u).map((s) => s.trim()).filter(Boolean);
  if (sentences.length > 1) return { problem: sentences[0]!, steps: sentences.slice(1) };
  // «Персонаж проходит сквозь стены: добавь Collider…»
  const colon = /^([^:]+):\s+(.+)$/su.exec(text);
  if (colon) return { problem: `${colon[1]}.`, steps: [cap(colon[2]!)] };
  return { problem: text, steps: [] };
}

/** Пункты самопроверки: проблема, которой больше не должно быть, и действия. Только из текста замечания. */
export function checklist(r: Recovery): { kind: "gone" | "done"; text: string }[] {
  return [...(r.problem ? [{ kind: "gone" as const, text: r.problem }] : []), ...r.steps.map((text) => ({ kind: "done" as const, text }))];
}

export function buildRecovery(activity: Activity, lang: Lang): Recovery | null {
  const rejects = activity.attempts.filter((a) => a.status === "Reject" && a.feedback);
  const last = rejects.at(-1);
  if (!last) return null;
  const core = strip(last.feedback);
  const repeated = rejects.filter((a) => strip(a.feedback) === core).length;
  const kk = lang === "kk" ? RECOVERY_KK[core] : undefined;
  const parsed = kk ? { problem: kk[0], steps: kk.slice(1) } : splitFeedback(core);
  return { original: last.feedback, date: last.date, ...parsed, repeated };
}
