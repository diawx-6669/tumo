import { btn, footer, icon, lines, pairs, quote, type Screen, type View } from "../bot/screen.js";
import { isRequiredFor, lastFeedback } from "../calculations/activities.js";
import type { Activity, ActivityState, Profile } from "../providers/types.js";
import { buildRecovery } from "../services/recovery.js";
import { esc, progressBar, truncate } from "../utils/html.js";
import { pager } from "./attendance.js";

const PAGE = 6;
/** Короткие коды списков: они попадают в callback_data вместе со страницей. */
const LISTS: Record<string, ActivityState> = { d: "done", r: "rejected", p: "pending", b: "locked", n: "new" };
const ORDER = ["r", "b", "p", "n", "d"];
const STATE_ICON: Record<ActivityState, string> = { done: "✅", rejected: "❌", pending: "🕐", locked: "🔒", new: "⚪" };
const ATTEMPT_ICON: Record<string, string> = { Award: "✅", Reject: "❌", Pending: "🕐" };

/** Свои направления; на онбординге — Orientation всех направлений. Плюс всё, где уже есть попытки. */
export function relevantActivities(all: Activity[], profile: Profile): Activity[] {
  return all.filter((a) => a.attempts.length > 0 ||
    (profile.stage === "Онбординг" ? a.branch === "Orientation" : profile.skills.includes(a.skill)));
}

export async function tasksScreen(v: View): Promise<Screen> {
  const { t } = v;
  const [profile, all, next] = await Promise.all([v.p.getProfile(v.s), v.p.getActivities(v.s), v.p.getPrerequisites(v.s, "next")]);
  const list = relevantActivities(all, profile);
  const count = (state: ActivityState) => list.filter((a) => a.state === state).length;
  const onboarding = profile.stage === "Онбординг";
  return {
    text: lines(
      t.tasks.title, "",
      `<code>${progressBar(count("done"), list.length)}</code>`,
      (onboarding ? t.tasks.progressOnboarding : t.tasks.progress)(count("done"), list.length),
      next && `\n${t.home.next(esc(next.workshop.title), next.done, next.total)}`,
      !onboarding && `\n${t.tasks.scope}`,
    ),
    keyboard: [
      ...(next ? [[btn(`${t.tasks.required} · ${next.done}/${next.total}`, "t:l:q:0", next.done < next.total ? "primary" : undefined)]] : []),
      ...pairs(ORDER.map((code) => btn(`${t.tasks.states[LISTS[code]!]} · ${count(LISTS[code]!)}`, `t:l:${code}:0`))),
      footer(t),
    ],
  };
}

export async function taskListScreen(v: View, code: string, page: number): Promise<Screen> {
  const { t } = v;
  const [profile, all, nextP] = await Promise.all([v.p.getProfile(v.s), v.p.getActivities(v.s), v.p.getPrerequisites(v.s, "next")]);
  const state = LISTS[code];
  const items = state
    ? relevantActivities(all, profile).filter((a) => a.state === state)
      .sort((a, b) => rank(a, nextP?.workshop ?? null) - rank(b, nextP?.workshop ?? null))
    : nextP?.activities ?? [];
  const pages = Math.max(1, Math.ceil(items.length / PAGE));
  const at = Math.max(0, Math.min(pages - 1, page));
  const title = state ? `<b>${t.tasks.states[state]}</b> · ${items.length}` : `<b>${t.tasks.required}</b>`;
  return {
    text: lines(
      title,
      !state && (nextP ? lines(`${icon(nextP.workshop.skill)} ${esc(nextP.workshop.title)}`, t.workshops.readiness(nextP.done, nextP.total)) : t.workshops.noNext), "",
      items.length ? t.tasks.pick : state ? t.tasks.empty[state] : null,
    ),
    keyboard: [
      ...items.slice(at * PAGE, (at + 1) * PAGE).map((a) =>
        [btn(truncate(`${state ? icon(a.skill) : STATE_ICON[a.state]} ${a.title}`, 48), `t:o:${a.id}:${code}${at}`)]),
      pager(v, `t:l:${code}`, at, pages),
      footer(t, "t"),
    ].filter((r) => r.length > 0),
  };
}

/** Сначала обязательные для следующего воркшопа, потом обязательные вообще, потом бонусы. */
const rank = (a: Activity, next: Parameters<typeof isRequiredFor>[1]) =>
  isRequiredFor(a, next) ? 0 : a.requiredForLevel !== null ? 1 : 2;

/** ret — откуда открыли: код списка и страница (r0) или «Следующий шаг» (s0). */
const backTo = (ret: string): string => {
  const code = ret[0] ?? "";
  const page = Number(ret.slice(1)) || 0;
  return code === "s" ? "n" : code in LISTS || code === "q" ? `t:l:${code}:${page}` : "t";
};

async function find(v: View, id: string): Promise<Activity | null> {
  return (await v.p.getActivities(v.s)).find((a) => a.id === id) ?? null;
}

export async function activityScreen(v: View, id: string, ret: string): Promise<Screen | null> {
  const a = await find(v, id);
  if (!a) return null;
  const { t } = v;
  const next = await v.p.getNextWorkshop(v.s);
  const feedback = lastFeedback(a);
  const history = a.attempts.map((x) =>
    `${ATTEMPT_ICON[x.status]} ${x.number}. ${t.dateLong(x.date)} — ${t.tasks.attempt[x.status]}` + (x.feedback ? `\n<i>${esc(x.feedback)}</i>` : ""));
  const required = a.requiredForLevel === null ? t.tasks.optional
    : isRequiredFor(a, next) ? t.tasks.neededForNext(esc(next!.title)) : t.tasks.neededFor(esc(t.tasks.level(a.skill, a.requiredForLevel)));
  const showFix = (a.state === "rejected" || a.state === "locked") && feedback !== null;
  return {
    text: lines(
      `${icon(a.skill)} <b>${esc(a.title)}</b>`, "",
      `${t.tasks.status}: <b>${t.tasks.state[a.state]}</b>`,
      `${t.tasks.direction}: ${esc(t.skill(a.skill))}`,
      `${t.tasks.branch}: ${esc(t.branch(a.branch))}`,
      required, "",
      ...(history.length ? [t.tasks.history + ` · ${a.attempts.length}`, quote(history.join("\n"))] : [t.tasks.noAttempts]), "",
      t.tasks.advice, t.tasks.adviceState[a.state],
    ),
    keyboard: [
      ...(showFix ? [[btn(t.tasks.fix, `t:f:${a.id}:${ret}`, "primary")]] : []),
      ...(a.state === "locked" || a.state === "rejected" ? [[btn(t.tasks.question, `t:q:${a.id}:${ret}`, a.state === "locked" ? "primary" : undefined)]] : []),
      footer(t, backTo(ret)),
    ],
  };
}

export async function recoveryScreen(v: View, id: string, ret: string): Promise<Screen | null> {
  const a = await find(v, id);
  if (!a) return null;
  const { t } = v;
  const r = buildRecovery(a, v.lang);
  if (!r) return { text: lines(t.recovery.title, "", t.recovery.none), keyboard: [footer(t, `t:o:${a.id}:${ret}`)] };
  return {
    text: lines(
      t.recovery.title, `${icon(a.skill)} ${esc(a.title)}`, "",
      t.recovery.said(t.dateShort(r.date)), quote(esc(r.original)),
      a.state === "locked" && `\n${t.recovery.lockedNote}`,
      r.repeated > 1 && `\n${t.recovery.repeated(r.repeated)}`,
      r.problem && `\n${t.recovery.problem}\n${esc(r.problem)}`,
      r.steps.length > 0 && `\n${t.recovery.steps}\n${r.steps.map((s, i) => `${i + 1}. ${esc(s)}`).join("\n")}`,
      a.state !== "done" && a.state !== "locked" && `\n☑️ ${t.recovery.check}`,
      "", t.recovery.source,
    ),
    keyboard: [[btn(t.tasks.question, `t:q:${a.id}:${ret}`)], footer(t, `t:o:${a.id}:${ret}`)],
  };
}

export async function coachQuestionScreen(v: View, id: string, ret: string): Promise<Screen | null> {
  const a = await find(v, id);
  if (!a) return null;
  const [profile, coach] = await Promise.all([v.p.getProfile(v.s), v.p.getCoach(v.s)]);
  const text = v.t.recovery.question({
    coach: coach?.name ?? v.t.profile.coach, name: `${profile.firstName} ${profile.lastName}`, activity: a.title, skill: v.t.skill(a.skill),
    rejects: a.attempts.filter((x) => x.status === "Reject").length,
    feedback: lastFeedback(a)?.feedback ?? null, locked: a.state === "locked",
  });
  return questionScreen(v, text, `t:o:${a.id}:${ret}`);
}

/** Черновик для копирования. Бот его никому не отправляет. */
export function questionScreen(v: View, text: string, back: string): Screen {
  return {
    text: lines(v.t.recovery.questionTitle, "", `<pre>${esc(text)}</pre>`, "", `<i>${v.t.recovery.questionHint}</i>`),
    keyboard: [
      // Кнопка копирования Telegram принимает не больше 256 символов; для длинного текста есть <pre>.
      ...(text.length <= 256 ? [[{ text: v.t.recovery.copy, copy_text: { text } }]] : []),
      footer(v.t, back),
    ],
  };
}
