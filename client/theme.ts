/* Цвет кабинета: TUMO или одно из своих направлений. Хранится в браузере отдельно для каждого ученика */
import type { SkillId } from '@shared/contracts';
import { LOOKS, mix } from './family/story/look';

export const TUMO = '#CA7ED4';
const key = (learnerId: string) => `qadam-color-${learnerId}`;
export const readColor = (learnerId: string): SkillId | null => {
  try { const v = localStorage.getItem(key(learnerId)); return v && Object.hasOwn(LOOKS, v) ? (v as SkillId) : null; } catch { return null; }
};
export const saveColor = (learnerId: string, skill: SkillId | null) => {
  try { if (skill) localStorage.setItem(key(learnerId), skill); else localStorage.removeItem(key(learnerId)); } catch { /* приватный режим: цвет живёт до перезагрузки */ }
};

const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i]!, 0);
export const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

/** Все оттенки выводим из одного цвета, тёмный подбираем до читаемого текста */
export const shades = (accent: string) => {
  const mist = mix(accent, '#FFFFFF', 0.74);
  let k = 0;
  while (contrast(mix(accent, '#111111', k), mist) < 4.6) k += 0.04;
  return { '--accent': accent, '--accent-deep': mix(accent, '#111111', k), '--mist': mist, '--line': mix(accent, '#FFFFFF', 0.56), '--paper': mix(accent, '#FFFFFF', 0.95) };
};
export const paint = (skill: SkillId | null) => {
  const s = document.documentElement.style, all = shades(skill ? LOOKS[skill].color : TUMO);
  for (const [name, value] of Object.entries(all)) if (skill) s.setProperty(name, value); else s.removeProperty(name);
};
