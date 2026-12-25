import { btn, footer, lines, pairs, type Screen, type View } from "../bot/screen.js";
import type { Dict } from "../locales/index.js";
import { CATEGORIES, previewMessage, type Category } from "../notifications/messages.js";
import { esc } from "../utils/html.js";

export async function settingsScreen(v: View): Promise<Screen> {
  const p = await v.p.getProfile(v.s);
  const t = v.t.settings;
  return {
    text: lines(t.title, "", t.current, t.account(`${esc(p.firstName)} ${esc(p.lastName)}`)),
    keyboard: [[btn(t.language, "c:lang")], [btn(v.t.buttons.notifications, "o"), btn(t.privacy, "c:priv")], [btn(t.unlink, "c:un")], footer(v.t)],
  };
}
export const languageScreen = (t: Dict, back?: string): Screen => ({
  text: t.settings.chooseLang,
  keyboard: [[btn("🇰🇿 Қазақша", "l:kk"), btn("🇷🇺 Русский", "l:ru")], ...(back ? [[btn(t.buttons.back, back)]] : [])],
});
export const privacyScreen = (t: Dict): Screen => ({ text: t.settings.privacyText, keyboard: [footer(t, "c")] });
export const unlinkScreen = (t: Dict): Screen => ({
  text: t.settings.unlinkAsk, keyboard: [[btn(t.settings.unlinkYes, "c:un:yes", "danger"), btn(t.settings.unlinkNo, "c")]],
});

export function notificationsScreen(v: View, enabled: (c: Category) => boolean, automatic: boolean, staticData: boolean): Screen {
  const t = v.t.notify;
  const allOn = CATEGORIES.every(enabled);
  return {
    text: lines(t.title, !automatic && `\n${t.off}`, automatic && staticData && `\n${t.staticNote}`),
    keyboard: [
      ...CATEGORIES.map((c) => [btn(`${enabled(c) ? "✅" : "▫️"} ${t.category[c]}`, `o:t:${c}`)]),
      [btn(allOn ? t.allOff : t.allOn, allOn ? "o:all:0" : "o:all:1")],
      [btn(t.preview, "o:p", "primary")], footer(v.t),
    ],
  };
}
export const previewMenuScreen = (v: View): Screen => ({
  text: v.t.notify.previewTitle,
  keyboard: [...pairs(CATEGORIES.map((c) => btn(v.t.notify.category[c], `o:p:${c}`)), 1), footer(v.t, "o")],
});

export async function previewScreen(v: View, category: Category): Promise<Screen> {
  const n = await previewMessage(v, category);
  return {
    text: n ? lines(v.t.notify.demoLabel, "", n.text) : lines(`<b>${v.t.notify.category[category]}</b>`, "", v.t.notify.nothing),
    keyboard: [...(n ? [[n.button], [btn(v.t.notify.send, `o:s:${category}`)]] : []), footer(v.t, "o:p")],
  };
}
