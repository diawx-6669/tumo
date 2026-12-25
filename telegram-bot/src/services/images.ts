import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import type { Achievements, Profile, Room } from "../providers/types.js";
import { ASSETS_DIR, DATA_DIR } from "../utils/paths.js";
import { esc } from "../utils/html.js";
import { log } from "../utils/log.js";
import type { Dict } from "../locales/index.js";
import type { Lang } from "./storage.js";

const LIME = "#B7FF96", INK = "#0D2226", GREEN = "#43D977", PAPER = "#F7FAF5";
const MAP_WIDTH = 1200;

export interface Picture { data: Buffer; highlighted: boolean }

/**
 * Рисует PNG из SVG организаторов через WebAssembly: на Windows и macOS ничего
 * компилировать не нужно. Если рендер недоступен, карта уходит исходным PNG.
 */
export class ImageService {
  private ready: Promise<boolean> | null = null;
  private fonts: Uint8Array[] = [];
  private readonly cache = new Map<string, Picture>();

  private init(): Promise<boolean> {
    this.ready ??= (async () => {
      try {
        const wasm = createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm");
        await initWasm(readFileSync(wasm)).catch((e: unknown) => {
          if (!String(e).includes("Already initialized")) throw e;
        });
        this.fonts = ["Onest-Regular.ttf", "Onest-Bold.ttf"].map((f) => readFileSync(join(ASSETS_DIR, "fonts", f)));
        return true;
      } catch (e) {
        log.warn(`Подсветка карты недоступна, используем исходные PNG (${String(e)})`);
        return false;
      }
    })();
    return this.ready;
  }

  render(svg: string, width: number): Buffer {
    const image = new Resvg(svg, {
      fitTo: { mode: "width", value: width },
      font: { fontBuffers: this.fonts, defaultFontFamily: "Onest", loadSystemFonts: false },
    }).render();
    const png = Buffer.from(image.asPng());
    image.free();
    return png;
  }

  async floorMap(floor: number, room: Room | null, lang: Lang, t: Dict): Promise<Picture> {
    const key = `${floor}:${room?.id ?? "-"}:${lang}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    let picture: Picture;
    try {
      if (!(await this.init())) throw new Error("render off");
      const svg = readFileSync(join(DATA_DIR, `map_floor${floor}.svg`), "utf8");
      picture = { data: this.render(highlightRoom(svg, room, t), MAP_WIDTH), highlighted: room !== null };
    } catch {
      picture = { data: readFileSync(join(DATA_DIR, `map_floor${floor}.png`)), highlighted: false };
    }
    this.cache.set(key, picture);
    return picture;
  }

  /** Карточка достижений для школы: без посещаемости, замечаний и расписания. */
  async achievementCard(profile: Profile, a: Achievements, t: Dict): Promise<Buffer | null> {
    if (!(await this.init())) return null;
    return this.render(achievementSvg(profile, a, t), 1080);
  }

  async banner(t: Dict): Promise<Buffer | null> {
    if (!(await this.init())) return null;
    return this.render(bannerSvg(t), 1280);
  }

  async custom(svg: string, width: number): Promise<Buffer | null> {
    return (await this.init()) ? this.render(svg, width) : null;
  }
}

/** Выделяет помещение по svg_id из rooms.csv и ставит метку над его центром. */
export function highlightRoom(source: string, room: Room | null, t: Dict): string {
  let svg = source
    .replace(/font-family="[^"]*"/g, 'font-family="Onest"')
    .replace(/font-weight="700"/g, 'font-weight="bold"');
  for (const [ru, translated] of Object.entries(t.map.labels)) svg = svg.replaceAll(`>${ru}<`, `>${translated}<`);
  svg = svg.replace(/>(\d) этаж</, (_, n: string) => `>${t.floor(Number(n))}<`);
  if (!room) return svg;

  const group = new RegExp(`<g id="${room.svgId}"[^>]*>.*?</g>`, "s").exec(svg)?.[0];
  if (!group) throw new Error(`Нет ${room.svgId} на схеме`);
  const active = group.replace(
    /<rect ([^>]*?)fill="[^"]*" stroke="[^"]*" stroke-width="[^"]*"/,
    `<rect $1fill="${LIME}" stroke="${INK}" stroke-width="6"`,
  );
  const halo = `<circle cx="${room.cx}" cy="${room.cy}" r="${Math.max(room.w, room.h) / 2 + 34}" fill="${GREEN}" fill-opacity="0.22"/>`;
  // Высота повёрнутого прямоугольника — чтобы метка не закрывала номер.
  const rad = (room.angle * Math.PI) / 180;
  const top = room.cy - (Math.abs(room.w * Math.sin(rad)) + Math.abs(room.h * Math.cos(rad))) / 2;
  const tip = Math.max(top - 2, 60);
  const pin = `<g transform="translate(${room.cx} ${tip}) scale(0.62)">
    <path d="M 0 0 C -9 -20 -27 -30 -27 -52 A 27 27 0 1 1 27 -52 C 27 -30 9 -20 0 0 Z" fill="${INK}" stroke="#FFFFFF" stroke-width="6"/>
    <circle cx="0" cy="-52" r="11" fill="${LIME}"/></g>`;
  return svg.replace(group, "").replace("</svg>", `${halo}${active}${pin}</svg>`);
}

function steps(x: number, y: number, size: number): string {
  // Три ступени — «қадам»: собственный знак проекта.
  return [0, 1, 2].map((i) =>
    `<rect x="${x + i * size * 0.36}" y="${y + (2 - i) * size * 0.3}" width="${size * 0.3}" height="${size * 0.3 * (i + 1) + size * 0.1}" rx="${size * 0.07}" fill="${LIME}" fill-opacity="${0.45 + i * 0.275}"/>`).join("");
}

function bannerSvg(t: Dict): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 640" font-family="Onest">
    <rect width="1280" height="640" fill="${INK}"/>
    <circle cx="1130" cy="560" r="400" fill="none" stroke="#FFFFFF" stroke-opacity="0.07" stroke-width="70"/>
    <circle cx="1130" cy="560" r="250" fill="none" stroke="${LIME}" stroke-opacity="0.14" stroke-width="50"/>
    ${steps(860, 190, 290)}
    <text x="90" y="300" font-size="150" font-weight="bold" fill="#FFFFFF">Qadam</text>
    <text x="96" y="372" font-size="36" fill="${LIME}">Әр қадам — жаңа мүмкіндік</text>
    <text x="96" y="545" font-size="26" fill="#FFFFFF" fill-opacity="0.65">${esc(t.bannerCaption)}</text></svg>`;
}

export function avatarSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"><rect width="640" height="640" fill="${INK}"/>${steps(143, 160, 345)}</svg>`;
}

function achievementSvg(p: Profile, a: Achievements, t: Dict): string {
  const rows = a.completedWorkshops.slice(0, 4).map((w, i) =>
    `<rect x="80" y="${640 + i * 96}" width="920" height="78" rx="20" fill="#FFFFFF" stroke="#D9E4DD" stroke-width="2"/>
     <circle cx="128" cy="${679 + i * 96}" r="16" fill="${GREEN}"/>
     <text x="166" y="${690 + i * 96}" font-size="32" font-weight="bold" fill="${INK}">${esc(w.title)}</text>`).join("");
  const empty = `<text x="80" y="690" font-size="32" fill="#5F7175">${esc(t.achievements.cardEmpty)}</text>`;
  const bottom = 640 + Math.max(1, Math.min(4, a.completedWorkshops.length)) * 96;
  const height = bottom + 110;
  const name = `${p.firstName} ${p.lastName}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 ${height}" font-family="Onest">
    <rect width="1080" height="${height}" fill="${PAPER}"/><rect width="1080" height="300" fill="${INK}"/>${steps(850, 80, 150)}
    <text x="80" y="110" font-size="28" fill="${LIME}">${esc(t.achievements.cardTitle)}</text>
    <text x="80" y="200" font-size="${name.length > 20 ? 50 : 62}" font-weight="bold" fill="#FFFFFF">${esc(name)}</text>
    <text x="80" y="250" font-size="26" fill="#FFFFFF" fill-opacity="0.7">TUMO Astana</text>
    <text x="80" y="430" font-size="110" font-weight="bold" fill="${INK}">${a.completedWorkshops.length}</text>
    <text x="80" y="480" font-size="28" fill="#5F7175">${esc(t.achievements.cardWorkshops)}</text>
    <text x="560" y="430" font-size="110" font-weight="bold" fill="${INK}">${a.awardedActivities}</text>
    <text x="560" y="480" font-size="28" fill="#5F7175">${esc(t.achievements.cardActivities)}</text>
    <text x="80" y="595" font-size="34" font-weight="bold" fill="${INK}">${esc(t.achievements.cardList)}</text>
    ${rows || empty}
    <text x="80" y="${height - 45}" font-size="24" fill="#5F7175">${esc(t.achievements.cardFooter(t.dateLong(p.academicToday)))}</text></svg>`;
}
