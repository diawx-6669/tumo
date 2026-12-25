import { btn, footer, lines, pairs, type Button, type Screen, type View } from "../bot/screen.js";
import type { Room, Session } from "../providers/types.js";
import { esc } from "../utils/html.js";
import { sessionTitle } from "./home.js";

const floorRow = (v: View): Button[] => [btn(v.t.map.floor2, "g:f:2"), btn(v.t.map.floor3, "g:f:3")];
const controls = (v: View): Button[][] => [floorRow(v), [btn(v.t.map.mine, "g:mine"), btn(v.t.map.find, "g:find")], footer(v.t)];

export async function mapScreen(v: View): Promise<Screen> {
  const session = await v.p.getNextSession(v.s);
  return {
    text: lines(v.t.map.title, "", session
      ? lines(v.t.schedule.nextIs(v.t.dateDay(session.date)), sessionTitle(v, session), `📍 ${v.t.place(session.roomId, session.floor)}`)
      : v.t.map.noSession),
    keyboard: controls(v),
  };
}

async function roomScreen(v: View, room: Room, session: Session | null): Promise<Screen> {
  const { t } = v;
  const picture = await v.images.floorMap(room.floor, room, v.lang, t);
  return {
    photo: picture.data,
    text: lines(
      session ? t.map.whereTitle : `📍 <b>${esc(t.place(room.id, room.floor))}</b>`,
      session && lines("", `<b>${t.place(room.id, room.floor)}</b>`, sessionTitle(v, session), `🗓 ${t.dateFull(session.date)} · ${session.startTime}–${session.endTime}`),
      "", t.map.how, esc(t.howToGet(room.id, room.howToGet)),
      session?.kind === "self-learning" && `\n🪑 ${t.session.freeSeat}`,
      session?.kind === "onboarding" && `\nℹ️ ${t.session.onboardingPlace}`,
      session && !session.confirmed && `\n🔴 ${t.session.unconfirmed}`,
      room.id === "SL2" && `\nℹ️ ${t.map.sl2Note}`,
      !picture.highlighted && `\n${t.map.fallback}`,
    ),
    keyboard: controls(v),
  };
}

export async function myPlaceScreen(v: View): Promise<Screen> {
  const session = await v.p.getNextSession(v.s);
  const room = session && await v.p.getRoom(session.roomId);
  if (!session || !room) return { text: lines(v.t.map.whereTitle, "", v.t.map.noSession), keyboard: controls(v) };
  return roomScreen(v, room, session);
}

export async function roomByIdScreen(v: View, id: string): Promise<Screen | null> {
  const room = await v.p.getRoom(id);
  return room ? roomScreen(v, room, null) : null;
}

const roomButton = (v: View, r: Room) => btn(/^\d+$/.test(r.id) ? r.id : v.t.roomName(r.id), `g:r:${r.id}`);

export async function floorScreen(v: View, floor: number): Promise<Screen | null> {
  const rooms = (await v.p.getRooms()).filter((r) => r.floor === floor);
  if (!rooms.length) return null;
  const { data } = await v.images.floorMap(floor, null, v.lang, v.t);
  return {
    photo: data,
    text: lines(`🗺 <b>${v.t.floor(floor)}</b>`, "", v.t.map.overview),
    keyboard: [...pairs(rooms.map((r) => roomButton(v, r)), floor === 2 ? 3 : 5), ...controls(v)],
  };
}

export async function findRoomScreen(v: View): Promise<Screen> {
  const rooms = await v.p.getRooms();
  const numbered = rooms.filter((r) => /^\d+$/.test(r.id));
  const named = rooms.filter((r) => !/^\d+$/.test(r.id));
  return {
    text: v.t.map.findTitle,
    keyboard: [...pairs(numbered.map((r) => roomButton(v, r)), 4), ...pairs(named.map((r) => roomButton(v, r))), footer(v.t, "g")],
  };
}
