import { btn, lines, type Screen, type View } from "../bot/screen.js";
import { esc } from "../utils/html.js";
import { sessionCard } from "./home.js";

/** «Взять с собой»: ближайшее занятие одной карточкой. Требования — только если они относятся к этому воркшопу. */
export async function dayScreen(v: View, siteUrl: string): Promise<Screen> {
  const { t } = v;
  const s = await v.p.getNextSession(v.s);
  if (!s) return { text: lines(t.day.title, "", t.day.none), keyboard: [[btn(t.buttons.menu, "m")]] };
  const need = s.workshop ? await Promise.all([v.p.getPrerequisites(v.s, "current"), v.p.getPrerequisites(v.s, "next")]).then((x) => x.find((p) => p?.workshop.id === s.workshop!.id)) : null;
  const left = need?.activities.filter((a) => a.state !== "done") ?? [];
  const room = await v.p.getRoom(s.roomId);
  return {
    text: lines(
      t.day.title, "", `🗓 <b>${t.dateFull(s.date)}</b>`, sessionCard(v, s),
      s.workshop && t.session.leader(esc(s.workshop.leader)),
      room && `🚶 ${esc(t.howToGet(room.id, room.howToGet))}`,
      !s.confirmed && `🔴 ${t.session.unconfirmed}`,
      need && lines("", ...(left.length ? [t.day.prepare, ...left.map((a) => `${t.tasks.state[a.state].split(" ")[0]} ${esc(a.title)}`)] : [t.day.ready])),
    ),
    keyboard: [
      [btn(t.day.room, "g:mine", "primary"), btn(t.buttons.schedule, "s")],
      [btn(t.buttons.step, "n")],
      ...(siteUrl ? [[{ text: t.site.open, url: `${siteUrl}/#/today` }]] : []),
      [btn(t.buttons.menu, "m")],
    ],
  };
}
