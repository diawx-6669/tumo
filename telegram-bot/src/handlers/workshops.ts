import { btn, footer, icon, lines, pairs, type Screen, type View } from "../bot/screen.js";
import { buildRecovery, checklist } from "../services/recovery.js";
import type { Prerequisites, Workshop } from "../providers/types.js";
import { esc, progressBar } from "../utils/html.js";

const STATE_ICON = { done: "✅", rejected: "❌", pending: "🕐", locked: "🔒", new: "⚪" } as const;

const tabs = (v: View) => pairs([
  btn(v.t.workshops.current, "w:cur"), btn(v.t.workshops.next, "w:next"),
  btn(v.t.workshops.history, "w:hist"), btn(v.t.workshops.options, "w:options"),
]);

export async function workshopsScreen(v: View): Promise<Screen> {
  const { t } = v;
  const [cur, next, ach] = await Promise.all([v.p.getPrerequisites(v.s, "current"), v.p.getPrerequisites(v.s, "next"), v.p.getAchievements(v.s)]);
  const short = (label: string, p: Prerequisites | null) => p
    ? `${label}: <b>${esc(p.workshop.title)}</b>\n      ${t.workshops.readiness(p.done, p.total)}` : `${label}: ${t.workshops.none}`;
  return {
    text: lines(t.workshops.title, "", short(t.workshops.current, cur), short(t.workshops.next, next), t.workshops.completed(ach.completedWorkshops.length).replace(/^/, "🏁 ")),
    keyboard: [...tabs(v), footer(t)],
  };
}

function card(v: View, w: Workshop): string {
  const { t } = v;
  return lines(
    `${icon(w.skill)} <b>${esc(w.title)}</b>`, `${t.workshops.statusLabel}: ${t.workshops.status[w.status!]}`, "",
    t.workshops.when(t.days(w.days), w.time.replace("-", "–")), t.workshops.dates(t.dateShort(w.startDate), t.dateShort(w.endDate)),
    `📍 ${t.place(w.room, w.floor)}`, t.session.leader(esc(w.leader)),
  );
}

export async function workshopScreen(v: View, which: "current" | "next"): Promise<Screen> {
  const { t } = v;
  const p = await v.p.getPrerequisites(v.s, which);
  const title = which === "current" ? t.workshops.currentTitle : t.workshops.nextTitle;
  if (!p) {
    const profile = await v.p.getProfile(v.s);
    const empty = profile.stage === "Онбординг" ? t.workshops.noCurrentOnboarding : which === "current" ? t.workshops.noCurrent : t.workshops.noNext;
    return {
      text: lines(title, "", empty),
      keyboard: [...(which === "next" ? [[btn(t.workshops.options, "w:options", "primary")]] : []), footer(t, "w")],
    };
  }
  const w = p.workshop;
  return {
    text: lines(
      title, "", card(v, w),
      which === "next" && lines("", t.workshops.first(t.dateFull(w.firstSession))),
      "", `<code>${progressBar(p.done, p.total)}</code>  ${t.workshops.readiness(p.done, p.total)}`,
      ...p.activities.map((a) => `${STATE_ICON[a.state]} ${esc(a.title)}`), "", t.workshops.officialNote,
    ),
    keyboard: [
      ...(which === "next" && p.done < p.total ? [[btn(t.ask.forecast, "forecast")]] : []),
      ...(which === "next" ? [[btn(t.tasks.required, "t:l:q:0", p.done < p.total ? "primary" : undefined)]] : []),
      [btn(t.buttons.openMap, `g:r:${w.room}`)], footer(t, "w"),
    ],
  };
}

export async function workshopHistoryScreen(v: View): Promise<Screen> {
  const { t } = v;
  const a = await v.p.getAchievements(v.s);
  const row = (w: Workshop) => `${icon(w.skill)} <b>${esc(w.title)}</b>\n      ${t.workshops.status[w.status!]}`;
  const all = [...a.completedWorkshops, ...a.otherWorkshops];
  return {
    text: lines(t.workshops.historyTitle, "", t.workshops.completed(a.completedWorkshops.length), "", ...(all.length ? all.map(row) : [t.workshops.historyEmpty])),
    keyboard: [[btn(t.profile.achievements, "p:ach")], footer(t, "w")],
  };
}

export async function workshopOptionsScreen(v: View): Promise<Screen> {
  const { t } = v;
  const [profile, next, rec] = await Promise.all([v.p.getProfile(v.s), v.p.getNextWorkshop(v.s), v.p.getRecommendations(v.s)]);
  if (next) return workshopScreen(v, "next"); // запись уже есть: показываем её, а не варианты
  const rows = rec.workshops.map((o) => lines(
    `${icon(o.workshop.skill)} <b>${esc(o.workshop.title)}</b>`,
    `      ${o.matchesPair ? "🟢" : "⚪"} ${t.days(o.workshop.days)}, ${o.workshop.time.replace("-", "–")} — ${o.matchesPair ? t.workshops.match : t.workshops.noMatch}`,
    `      🚀 ${t.dateDay(o.workshop.firstSession)} · ${t.workshops.readiness(o.prerequisitesDone, o.prerequisitesTotal)}`,
  ));
  return {
    text: lines(t.workshops.optionsTitle, "", profile.stage === "Онбординг" ? t.workshops.optionsOnboarding : rows.length ? lines(rows.join("\n\n"), "", t.workshops.optionsNote) : t.workshops.optionsEmpty),
    keyboard: [footer(t, "w")],
  };
}

/** Read-only comparison against the learner's current prerequisites. */
export async function forecastScreen(v: View, id?: string): Promise<Screen> {
  const p = await v.p.getPrerequisites(v.s, "next");
  if (!p || p.done >= p.total) return workshopScreen(v, "next");
  const open = p.activities.filter(a => a.state !== "done");
  const chosen = open.find(a => a.id === id) ?? (open.length === 1 ? open[0] : undefined);
  const { t } = v;
  const header = lines(t.ask.forecast, esc(p.workshop.title), t.workshops.first(t.dateFull(p.workshop.firstSession)));
  if (!chosen) return {
    text: lines(header, "", t.ask.choose),
    keyboard: [...open.map(a => [btn(STATE_ICON[a.state] + " " + a.title, "forecast:" + a.id)]), footer(t, "w:next")],
  };
  const others = open.filter(a => a.id !== chosen.id);
  const action = chosen.state === "locked" ? btn(t.step.actions.ask, "t:q:" + chosen.id + ":q0")
    : chosen.state === "rejected" ? btn(t.step.actions.fix, "t:f:" + chosen.id + ":q0")
    : btn(t.step.actions.open, "t:o:" + chosen.id + ":q0");
  const recovery = chosen.state === "rejected" ? buildRecovery(chosen, v.lang) : null;
  const items = recovery ? checklist(recovery) : [];
  const checked = v.checks?.(chosen.id) ?? new Set<number>();
  return {
    text: lines(header, "", STATE_ICON[chosen.state] + " " + esc(chosen.title), t.tasks.state[chosen.state],
      t.ask.ifPassed, "<b>" + p.done + "/" + p.total + " → " + (p.done + 1) + "/" + p.total + "</b>", "",
      ...(others.length ? others.map(a => STATE_ICON[a.state] + " " + esc(a.title)) : [t.ask.noOther]),
      recovery && `\n${t.recovery.said(t.dateShort(recovery.date))}\n<blockquote>${esc(recovery.original)}</blockquote>`,
      chosen.state === "pending" && `\n🕐 ${t.ask.waiting}`,
      items.length > 0 && `\n${t.ask.checkTitle}\n${items.map((x, i) => `${checked.has(i) ? "☑️" : "⬜"} ${i + 1}. ${x.kind === "gone" ? `${t.ask.checkGone} ` : ""}${esc(x.text)}`).join("\n")}\n<i>${t.ask.checkNote}</i>`,
      "", t.ask.simulation),
    keyboard: [...(items.length ? [items.map((_, i) => btn(`${checked.has(i) ? "☑️" : "⬜"} ${i + 1}`, `ck:${chosen.id}:${i}`))] : []), [action], [btn(t.buttons.openMap, "g:r:" + p.workshop.room)], footer(t, others.length ? "forecast" : "w:next")],
  };
}
