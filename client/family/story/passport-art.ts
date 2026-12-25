/* Рисунок паспорта. Экран, PNG и печать используют одни и те же функции */
import type { Language } from '@shared/contracts';
import { fmtDate, makeT, plural } from '../../i18n';
import { cycleName, wrapText } from '../text';
import { alpha, drawEmblem, LOOKS, mix, random, type Emblem } from './look';
import type { PassportData } from './model';

export const CARD = { w: 1000, h: 1400 } as const;
export type ThemeId = 'night' | 'lime' | 'paper';
export type Theme = { id: ThemeId; bg: string; deep: string; text: string; soft: string; accent: string; tone: (c: string) => string; dark: boolean };
export const THEMES: Theme[] = [
  { id: 'night', bg: '#0D2226', deep: '#06151A', text: '#F7FAF5', soft: '#A9BDB8', accent: '#B7FF96', tone: (c) => c, dark: true },
  { id: 'lime', bg: '#B7FF96', deep: '#93EE74', text: '#0D2226', soft: '#2C4A40', accent: '#0D2226', tone: (c) => mix(c, '#0D2226', 0.78), dark: false },
  { id: 'paper', bg: '#F7FAF5', deep: '#E3EAE6', text: '#0D2226', soft: '#4E6165', accent: '#12734A', tone: (c) => mix(c, '#0D2226', 0.42), dark: false },
];
const TEXT = "'Geologica Variable', system-ui, Arial, sans-serif", SIGN = "'Unbounded Variable', 'Geologica Variable', Arial, sans-serif";
/** Без явной загрузки холст молча возьмёт запасной шрифт */
export const loadFonts = () => Promise.all([`800 80px ${TEXT}`, `600 30px ${TEXT}`, `400 30px ${TEXT}`, `600 30px ${SIGN}`].map((f) => document.fonts.load(f, 'Aa Яя Әғқңөұүһі 19').catch(() => []))).then(() => undefined);

type C = CanvasRenderingContext2D;
/** Ступенчатая кайма и тонкая сетка. Рисунок сетки у каждого ученика свой */
function pattern(c: C, seed: number, color: string, strength: number) {
  const { w, h } = CARD, rnd = random(seed ^ 0x9e37), a = 5 + Math.floor(rnd() * 6), b = 3 + Math.floor(rnd() * 5), phase = rnd() * 6;
  c.save();
  c.strokeStyle = color; c.lineWidth = 1.6; c.globalAlpha = 0.17 * strength;
  for (let k = 0; k < 26; k++) {
    c.beginPath();
    for (let i = 0; i <= 160; i++) {
      const p = (i / 160) * Math.PI * 2, r = 330 + k * 21 + Math.sin(p * a + phase + k * 0.11) * 34 + Math.cos(p * b - k * 0.09) * 22;
      const x = w / 2 + Math.cos(p) * r, y = 560 + Math.sin(p) * r;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.stroke();
  }
  c.globalAlpha = 0.9 * strength; c.lineWidth = 4; c.lineJoin = 'miter';
  const m = 36, s = 20;
  const edge = (len: number, put: (along: number, off: number) => void) => { for (let x = 0; x <= len + 0.1; x += s * 2) { put(x, 0); put(Math.min(x + s, len), 0); put(Math.min(x + s, len), s * 0.6); put(Math.min(x + s * 2, len), s * 0.6); } };
  for (const side of [0, 1]) {
    c.beginPath(); edge(w - m * 2, (x, o) => c.lineTo(m + x, side ? h - m - o : m + o)); c.stroke();
    c.beginPath(); edge(h - m * 2, (y, o) => c.lineTo(side ? w - m - o : m + o, m + y)); c.stroke();
  }
  c.restore();
}
function base(c: C, th: Theme) {
  c.fillStyle = th.bg; c.fillRect(0, 0, CARD.w, CARD.h);
  const g = c.createRadialGradient(500, 560, 60, 500, 560, 1000);
  g.addColorStop(0, th.dark ? '#17383D' : mix(th.bg, '#FFFFFF', 0.55)); g.addColorStop(1, th.deep);
  c.fillStyle = g; c.fillRect(0, 0, CARD.w, CARD.h);
}
const lines = (c: C, font: string, s: string, max: number) => { c.font = font; return wrapText(s, max, (x) => c.measureText(x).width); };
const fit = (c: C, weight: number, from: number, s: string, max: number, family = TEXT) => { let k = from; do { c.font = `${weight} ${k}px ${family}`; k -= 2; } while (c.measureText(s).width > max && k > 24); };

export type Highlight = { value: number; label: string } | null;
/** Главное число на лицевой стороне. Нулей на паспорте не бывает */
export function highlightOf(p: PassportData, lang: Language): Highlight {
  const t = makeT(lang);
  if (p.completedCount) return { value: p.completedCount, label: t(plural(p.completedCount, 'пройденный воркшоп', 'пройденных воркшопа', 'пройденных воркшопов'), 'аяқталған воркшоп') };
  if (p.accepted.length) return { value: p.accepted.length, label: t(plural(p.accepted.length, 'принятое задание', 'принятых задания', 'принятых заданий'), 'қабылданған тапсырма') };
  return null;
}
export function drawFront(c: C, p: PassportData, e: Emblem, th: Theme, lang: Language, { emblem = true } = {}) {
  const t = makeT(lang);
  c.save();
  base(c, th);
  pattern(c, e.seed, th.accent, 1);
  if (emblem) drawEmblem(c, 500, 545, 330, e, { tone: th.tone, base: th.accent });
  c.textBaseline = 'alphabetic';
  c.fillStyle = th.text; c.font = `600 40px ${SIGN}`; c.fillText('TUMO Qadam', 92, 138);
  c.fillStyle = th.soft; c.font = `600 26px ${TEXT}`; c.textAlign = 'right'; c.fillText(t('Паспорт достижений', 'Жетістіктер паспорты'), 908, 136); c.textAlign = 'left';
  const h = highlightOf(p, lang), words = p.name.split(' ');
  const nameLines = words.length > 1 ? [words[0]!, words.slice(1).join(' ')] : [p.name];
  let y = 1012 + (nameLines.length === 1 ? 50 : 0);
  c.fillStyle = th.text;
  nameLines.forEach((l, i) => { fit(c, i ? 500 : 800, i ? 60 : 96, l, h ? 610 : 816); c.fillText(l, 90, y); y += 72; });
  // пластина с числом
  if (h) {
    c.fillStyle = th.accent; c.beginPath(); c.roundRect(726, 920, 182, 172, 26); c.fill();
    c.fillStyle = th.bg; c.textAlign = 'center'; fit(c, 600, 88, String(h.value), 150, SIGN); c.fillText(String(h.value), 817, 1010);
    c.font = `600 20px ${TEXT}`; lines(c, c.font, h.label, 164).forEach((l, i) => c.fillText(l, 817, 1044 + i * 24)); c.textAlign = 'left';
  }
  let x = 92; y = 1172;
  c.font = `600 28px ${TEXT}`;
  const list = p.skills.length ? p.skills.slice(0, 6) : [];
  if (!list.length) { c.fillStyle = th.soft; c.fillText(t('Начало пути', 'Жолдың басы'), x, y); }
  for (const s of list) {
    const width = c.measureText(s[lang]).width + 62;
    if (x + width > 916) { x = 92; y += 62; }
    if (y > 1300) break;
    c.fillStyle = th.dark ? alpha('#FFFFFF', 0.09) : alpha('#0D2226', 0.09); c.beginPath(); c.roundRect(x, y - 34, width - 12, 48, 12); c.fill();
    c.fillStyle = th.tone(LOOKS[s.id].color); c.beginPath(); c.arc(x + 24, y - 10, 8, 0, 7); c.fill();
    c.fillStyle = th.text; c.fillText(s[lang], x + 42, y); x += width;
  }
  c.restore();
}
/** reveal 0…1: строки достижений появляются по очереди */
export function drawBack(c: C, p: PassportData, e: Emblem, th: Theme, lang: Language, reveal = 1) {
  const t = makeT(lang);
  c.save();
  base(c, th);
  pattern(c, e.seed, th.accent, 0.62);
  c.globalAlpha = 0.16; drawEmblem(c, 860, 1130, 300, e, { tone: () => th.accent, base: th.accent }); c.globalAlpha = 1;
  c.fillStyle = th.text; c.font = `800 62px ${TEXT}`; c.fillText(t('Достижения', 'Жетістіктер'), 90, 170);
  c.fillStyle = th.soft; c.font = `500 30px ${TEXT}`; c.fillText(p.name, 90, 220);
  let y = 300, step = 0;
  const shown = (n: number) => Math.min(1, Math.max(0, reveal * 9 - n * 0.6));
  const head = (s: string) => { c.globalAlpha = shown(step); c.fillStyle = th.accent === '#0D2226' ? th.text : th.accent; c.font = `700 30px ${TEXT}`; c.fillText(s, 90, y); y += 48; };
  const item = (s: string, note = '') => {
    const a = shown(step++); c.globalAlpha = a;
    const dx = (1 - a) * 40;
    c.strokeStyle = th.accent; c.lineWidth = 5; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(92 + dx, y - 10); c.lineTo(101 + dx, y - 1); c.lineTo(117 + dx, y - 20); c.stroke();
    c.fillStyle = th.text;
    for (const l of lines(c, `500 30px ${TEXT}`, s, 740)) { c.font = `500 30px ${TEXT}`; c.fillText(l, 138 + dx, y); y += 39; }
    if (note) { c.fillStyle = th.soft; c.font = `400 25px ${TEXT}`; c.fillText(note, 138 + dx, y - 4); y += 36; }
    y += 7;
  };
  if (p.completed.length) { head(t('Пройденные воркшопы', 'Аяқталған воркшоптар')); for (const w of p.completed.slice(0, 3)) item(w.title, w.cycle ? cycleName(w.cycle, lang) : ''); y += 26; }
  if (p.accepted.length) {
    head(p.acceptedSince ? t(`Принятые задания с ${fmtDate(p.acceptedSince, lang)}`, `${fmtDate(p.acceptedSince, lang)} бері қабылданған тапсырмалар`) : t(`Принятые задания: ${p.accepted.length}`, `Қабылданған тапсырмалар: ${p.accepted.length}`));
    const room = p.completed.length ? 7 : 10, few = p.accepted.slice(0, p.accepted.length === room + 1 ? room + 1 : room);
    let k = 0;
    for (const a of few) { if (y > 1010) break; item(a); k++; }
    const rest = p.accepted.length - k;
    if (rest) { c.globalAlpha = shown(step); c.fillStyle = th.soft; c.font = `500 28px ${TEXT}`; c.fillText(t(`и ещё ${rest}`, `тағы ${rest}`), 138, y); y += 46; }
    y += 26;
  }
  if (!p.completed.length && !p.accepted.length) for (const l of lines(c, `500 34px ${TEXT}`, t('Первая принятая работа появится здесь.', 'Алғашқы қабылданған жұмыс осы жерде пайда болады.'), 760)) { c.fillStyle = th.text; c.fillText(l, 90, y); y += 46; }
  if (p.skills.length) {
    y = Math.min(y, 1130); head(p.beginner ? t('Уже испытано', 'Байқап көрілді') : t('Направления', 'Бағыттар'));
    c.fillStyle = th.text; for (const l of lines(c, `500 30px ${TEXT}`, p.skills.map((s) => s[lang]).join(', '), 620).slice(0, 3)) { c.fillText(l, 90, y); y += 40; }
  }
  c.globalAlpha = 1; c.fillStyle = th.soft; c.font = `400 25px ${TEXT}`;
  c.fillText(t(`Собран по данным на ${fmtDate(p.asOf, lang)} ${p.asOf.slice(0, 4)}`, `${p.asOf.slice(0, 4)} жылғы ${fmtDate(p.asOf, lang)} күнгі деректер бойынша`), 90, 1288);
  c.fillText(t('Личный паспорт, не официальный сертификат', 'Жеке паспорт, ресми сертификат емес'), 90, 1324);
  c.restore();
}
/** Где на карте лежит фольга: узор, пластина и знак. Белое переливается, прозрачное нет */
export function drawFoil(c: C, p: PassportData, e: Emblem, front: boolean, lang: Language) {
  pattern(c, e.seed, '#FFFFFF', 1);
  if (front) { if (highlightOf(p, lang)) { c.fillStyle = 'rgb(255 255 255 / .22)'; c.beginPath(); c.roundRect(726, 920, 182, 172, 26); c.fill(); } } else { c.globalAlpha = 0.2; drawEmblem(c, 860, 1130, 300, e, { tone: () => '#FFFFFF', base: '#FFFFFF' }); c.globalAlpha = 1; }
}
/** 1500 × 2100 точек на сторону */
export async function passportPng(p: PassportData, e: Emblem, th: Theme, lang: Language, side: 'front' | 'back', scale = 1.5): Promise<Blob | null> {
  await loadFonts();
  const el = document.createElement('canvas');
  el.width = CARD.w * scale; el.height = CARD.h * scale;
  const c = el.getContext('2d');
  if (!c) return null;
  c.scale(scale, scale);
  if (side === 'front') drawFront(c, p, e, th, lang); else drawBack(c, p, e, th, lang);
  return new Promise((done) => el.toBlob(done, 'image/png'));
}
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
