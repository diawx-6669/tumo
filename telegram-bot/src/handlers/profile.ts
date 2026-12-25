import { btn, footer, icon, lines, type Screen, type View } from "../bot/screen.js";
import { esc } from "../utils/html.js";
import { riskLine } from "./attendance.js";

export async function profileScreen(v: View): Promise<Screen> {
  const { t } = v;
  const [p, coach, freeze, ach] = await Promise.all([v.p.getProfile(v.s), v.p.getCoach(v.s), v.p.getFreezeRisk(v.s), v.p.getAchievements(v.s)]);
  const requests = t.profile.requests(p.friends.incoming, p.friends.outgoing);
  return {
    text: lines(
      t.profile.title, "", `<b>${esc(p.firstName)} ${esc(p.lastName)}</b>`, riskLine(v, freeze), "",
      `🎂 ${t.profile.age}: ${t.profile.ageValue(p.age)}`,
      `🌱 ${t.profile.stage}: <b>${t.profile.stages[p.stage] ?? esc(p.stage)}</b>`,
      `👋 ${t.profile.coach}: <b>${esc(coach?.name ?? t.profile.noCoach)}</b>`,
      `🕐 ${t.profile.pair}: <b>${t.days(p.pairDays)}, ${p.pairTime.replace("-", "–")}</b>`,
      `👥 ${t.profile.friends}: <b>${t.profile.friendsValue(p.friends.accepted)}</b>${requests ? ` (${requests})` : ""}`,
      "", `<b>${t.profile.skills}</b>`,
      ...(p.skills.length ? p.skills.map((s) => `${icon(s)} ${esc(t.skill(s))}`) : [t.profile.noSkills, "", t.profile.tried(ach.awardedBySkill.length)]),
    ),
    keyboard: [[btn(t.profile.achievements, "p:ach"), btn(t.buttons.workshops, "w")], footer(t)],
  };
}

export async function achievementsScreen(v: View): Promise<Screen> {
  const { t } = v;
  const a = await v.p.getAchievements(v.s);
  return {
    text: lines(
      t.achievements.title, "", t.achievements.workshops(a.completedWorkshops.length),
      ...a.completedWorkshops.map((w) => `      ${icon(w.skill)} ${esc(w.title)}`),
      t.achievements.activities(a.awardedActivities),
      ...(a.awardedBySkill.length ? ["", t.achievements.bySkill, ...a.awardedBySkill.map((x) => `${icon(x.skill)} ${esc(t.skill(x.skill))} — <b>${x.count}</b>`)] : []),
    ),
    keyboard: [[btn(t.achievements.card, "p:card", "primary")], footer(t, "p")],
  };
}

export async function achievementCardScreen(v: View): Promise<Screen> {
  const [profile, a] = await Promise.all([v.p.getProfile(v.s), v.p.getAchievements(v.s)]);
  const photo = await v.images.achievementCard(profile, a, v.t);
  return {
    text: photo ? v.t.achievements.cardCaption : v.t.achievements.cardUnavailable,
    ...(photo ? { photo } : {}),
    keyboard: [footer(v.t, "p:ach")],
  };
}
