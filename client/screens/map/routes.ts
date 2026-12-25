import type { Language, Room, RoomId } from '@shared/contracts';

export type Point = [x: number, y: number];

/**
 * Проходы нарисованы по схемам организаторов и порядку из how_to_get:
 * 3 этаж налево 3–8, направо вокруг лифтов 9, 10, 11, SL, 12, 13, 14. Это схема пути, а не живая навигация.
 */
const LEFT_3: Point[] = [[420, 360], [382, 384], [310, 391], [244, 404], [214, 436], [194, 484], [200, 540], [226, 580], [240, 622], [258, 664], [288, 694]];
const RIGHT_3: Point[] = [[420, 360], [388, 392], [384, 480], [385, 590], [412, 640], [480, 668], [562, 664], [640, 662], [694, 612], [752, 570], [796, 548], [792, 470], [788, 404], [772, 350]];
type Way = { line: Point[]; upTo: number; door: Point };
const WAYS: Record<RoomId, Way> = {
  '3': { line: LEFT_3, upTo: 2, door: [310, 376] },
  '4': { line: LEFT_3, upTo: 4, door: [208, 419] },
  '5': { line: LEFT_3, upTo: 5, door: [159, 481] },
  '6': { line: LEFT_3, upTo: 7, door: [216, 589] },
  '7': { line: LEFT_3, upTo: 9, door: [214, 662] },
  '8': { line: LEFT_3, upTo: 10, door: [306, 734] },
  '9': { line: RIGHT_3, upTo: 6, door: [562, 643] },
  '10': { line: RIGHT_3, upTo: 6, door: [612, 688] },
  '11': { line: RIGHT_3, upTo: 7, door: [692, 743] },
  SL: { line: RIGHT_3, upTo: 8, door: [736, 622] },
  '12': { line: RIGHT_3, upTo: 10, door: [828, 532] },
  '13': { line: RIGHT_3, upTo: 12, door: [811, 404] },
  '14': { line: RIGHT_3, upTo: 13, door: [772, 330] },
  Robotics: { line: [[363, 308], [430, 316], [520, 298], [590, 266]], upTo: 3, door: [622, 232] },
  SL2: { line: [[363, 308], [440, 340], [560, 346], [611, 380], [612, 600]], upTo: 4, door: [624, 640] },
  Кафе: { line: [[363, 308], [262, 356], [150, 380], [122, 440], [122, 660], [168, 738]], upTo: 5, door: [216, 776] },
};

/** Точки пути от винтовой лестницы до двери, в координатах viewBox 1000×1000 */
export const routeTo = (room: RoomId): Point[] => {
  const w = WAYS[room];
  return w ? [...w.line.slice(0, w.upTo + 1), w.door] : [];
};

/** Сглаженная линия: Катмулл — Ром, step точек на отрезок */
export const smooth = (pts: Point[], step = 12): Point[] => {
  if (pts.length < 3) return pts;
  const out: Point[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    for (let k = 0; k < step; k++) {
      const t = k / step;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return [...out, pts.at(-1)!];
};

const HOW_KK: Record<RoomId, string> = {
  Robotics: '2-қабат: бұрандалы баспалдақтан оңға, терезе жанындағы ұзын үстелдер аймағы',
  SL2: '2-қабат: лифт аймағына қарама-қарсы, алтыбұрышты үстелдер аймағы',
  Кафе: '2-қабат: шығатын есік жанындағы үстелдер',
  '3': 'Бұрандалы баспалдақтан солға, сыртқы қабырға жанындағы бірінші Workshop room',
  '4': 'Бұрандалы баспалдақтан солға, екінші Workshop room',
  '5': 'Солға қарай айнала, үшінші Workshop room',
  '6': 'Солға қарай айнала, төртінші Workshop room',
  '7': 'Солға қарай айнала, бесінші Workshop room',
  '8': 'Солға қарай айнала соңына дейін, соңғы Workshop room',
  '9': 'Бұрандалы баспалдақтан оңға, лифт аймағын айналып өт. SL аймағына қарама-қарсы Workshop room',
  '10': 'Оңға, Workshop room 9-дан кейін, үлкен бөлменің сол жақ бөлігі',
  '11': 'Оңға, Workshop room 9-дан кейін, үлкен бөлменің оң жақ бөлігі',
  '12': 'Оңға қарай айнала, SL аймағының жанындағы Workshop room',
  '13': 'Оңға қарай айнала, Workshop room 12-ден кейін',
  '14': 'Оңға қарай айнала соңына дейін, балкон жанындағы Workshop room',
  SL: '3-қабат: оңға, дөңгелек үстелдері бар үлкен аймақ',
};
/** По-русски — исходный how_to_get, по-казахски — перевод команды */
export const howTo = (room: Room, lang: Language) => (lang === 'kk' ? HOW_KK[room.id] ?? room.howToGet : room.howToGet);
