/* Внешность направлений и личный знак ученика */
import type { SkillId } from '@shared/contracts';
import type { Story } from './model';

/* Цвета направлений с сайта TUMO Astana; тёмные осветлены до 4.8:1 на чёрном. У ИИ на сайте радуга, взят её сине-фиолетовый */
export type Look = { en: string; color: string; icon: string };
export const LOOKS: Record<SkillId, Look> = {
  prog: { en: 'Programming', color: '#C4BE87', icon: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14' },
  robo: { en: 'Robotics', color: '#C86543', icon: 'M5 9h14v10H5zM12 9V5M12 5h.01M9 13.500h.01M15 13.500h.01M2.500 12.500v3M21.500 12.500v3' },
  game: { en: 'Game Development', color: '#92B21E', icon: 'M7 8h10a4.500 4.500 0 0 1 4.300 5.800l-.600 2a2.600 2.600 0 0 1-4.600.800L15 15H9l-1.100 1.600a2.600 2.600 0 0 1-4.600-.800l-.600-2A4.500 4.500 0 0 1 7 8zM8 10.500v3M6.500 12h3M16 11.500h.01M17.500 13h.01' },
  anim: { en: 'Animation', color: '#FFA600', icon: 'M4 5h11v11H4zM8 16v3h11V8h-4M7 13c1-4 4-4 5-5' },
  design: { en: 'Graphic Design', color: '#F1375F', icon: 'M4 20l1-5L16 4l4 4L9 19zM13.500 6.500l4 4M4 20l4.500-4.500' },
  genai: { en: 'Generative AI', color: '#A99BF0', icon: 'M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3' },
  music: { en: 'Digital Music', color: '#A5719C', icon: 'M9 18V6l11-2v12M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM20 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z' },
  film: { en: 'Filmmaking', color: '#F85A1A', icon: 'M3 9h18v11H3zM3 9l1-4 17-1-1 5M8 5l-1.500 4M13.500 4.500L12 9' },
  '3d': { en: '3D Modeling', color: '#898640', icon: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM12 12l8-4.500M12 12v9M12 12L4 7.500' },
  motion: { en: 'Motion Design', color: '#D85854', icon: 'M3 17c5 0 4-10 9-10s4 10 9 10M3 21h18M12 3h.01' },
  web: { en: 'Web Development', color: '#4A84C9', icon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 2.500 3.500 6 3.500 9s-.500 6.500-3.500 9c-3-2.500-3.500-6-3.500-9S9 5.500 12 3z' },
};
const IDS = Object.keys(LOOKS) as SkillId[];
/** Воркшоп всегда назван по направлению: «Programming Level 1» */
export const skillOfTitle = (title: string): SkillId | null => IDS.find((id) => title.startsWith(`${LOOKS[id].en} `)) ?? null;
export const colorOf = (id: SkillId | null) => (id ? LOOKS[id].color : '#CA7ED4');

/** Устойчивое число из имени: внутренний ID в узор не попадает */
export const seedOf = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); return h >>> 0; };
export function random(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** #111 тоже понимает: сборка сокращает #111111 в стилях */
const channel = (hex: string, i: number) => parseInt(hex.length === 4 ? hex[1 + i]!.repeat(2) : hex.slice(1 + i * 2, 3 + i * 2), 16);
export const mix = (a: string, b: string, k: number) => `#${[0, 1, 2].map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * k).toString(16).padStart(2, '0')).join('')}`;
export const alpha = (hex: string, a: number) => `rgb(${channel(hex, 0)} ${channel(hex, 1)} ${channel(hex, 2)} / ${a})`;

export type Emblem = { seed: number; rays: string[]; dots: string[]; rings: number };
export function emblemOf(s: Story): Emblem {
  const skills = s.skills.length ? s.skills : s.onboarding?.triedSkills ?? [];
  return { seed: seedOf(s.name), rays: skills.map((k) => LOOKS[k.id].color), dots: s.awards.map((a) => colorOf(a.skill)), rings: s.completedCount };
}

type Paint = { t?: number; tone?: (color: string) => string; base?: string; grow?: number; line?: number };
/** Личный знак: лучи — направления, точки — принятые задания, кольца — пройденные воркшопы. Завиток взят из орнамента «қошқар мүйіз» */
export function drawEmblem(c: CanvasRenderingContext2D, x: number, y: number, R: number, e: Emblem, { t = 0, tone = (k) => k, base = '#CA7ED4', grow = 1, line = 1 }: Paint = {}) {
  const rnd = random(e.seed), rays = e.rays.length >= 3 ? e.rays : e.rays.length ? [...e.rays, ...e.rays, ...e.rays, ...e.rays].slice(0, 4) : [base, base, base, base];
  const n = rays.length, curl = 1.35 + rnd() * 0.75, reach = 0.5 + rnd() * 0.09, spread = 0.34 + rnd() * 0.2, inner = 0.15 + rnd() * 0.05, facets = 4 + Math.floor(rnd() * 5), tail = rnd() > 0.5;
  c.save();
  c.translate(x, y);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.rotate(t * 0.05);
  for (let k = 0; k < n; k++) {
    c.save();
    c.rotate((k / n) * Math.PI * 2 - Math.PI / 2);
    c.strokeStyle = tone(rays[k]!);
    c.lineWidth = R * 0.034 * line;
    c.beginPath(); c.moveTo(R * (inner + 0.05), 0); c.lineTo(R * reach * grow, 0); c.stroke();
    for (const side of [-1, 1]) {
      c.beginPath();
      const size = R * spread * 0.62 * grow, cx = R * reach * grow, cy = side * size * 0.98;
      for (let i = 0; i <= 44; i++) {
        const p = i / 44, a = -side * Math.PI / 2 + side * p * curl * Math.PI * 1.25, r = size * (1 - p * 0.86) * 0.98;
        const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
        if (i) c.lineTo(px, py); else c.moveTo(px, py);
      }
      c.stroke();
      if (tail) { c.beginPath(); c.moveTo(R * reach * 0.62 * grow, 0); c.quadraticCurveTo(R * reach * 0.8, side * R * 0.05, R * reach * 0.78 * grow, side * R * 0.13); c.stroke(); }
    }
    c.fillStyle = tone(rays[k]!);
    c.beginPath(); c.arc(R * (reach + spread * 0.42) * grow, 0, R * 0.026, 0, 7); c.fill();
    // между лучами ступени: «қадам» значит шаг
    c.rotate(Math.PI / n);
    c.strokeStyle = tone(base);
    c.globalAlpha = 0.55;
    c.lineWidth = R * 0.014 * line;
    for (let q = 0; q < 3; q++) { const a = R * (0.3 + q * 0.1) * grow, b = R * (0.03 + q * 0.026); c.beginPath(); c.moveTo(a, -b); c.lineTo(a + R * 0.05, -b); c.lineTo(a + R * 0.05, b); c.lineTo(a, b); c.stroke(); }
    c.restore();
  }
  c.rotate(-t * 0.13);
  c.strokeStyle = tone(base);
  for (const [r, w] of [[inner, 0.03], [inner * 0.55, 0.018]] as const) {
    c.lineWidth = R * w * line;
    c.beginPath();
    for (let i = 0; i <= facets * 2; i++) { const a = (i / (facets * 2)) * Math.PI * 2, q = R * r * (i % 2 ? 1 : 0.72); if (i) c.lineTo(Math.cos(a) * q, Math.sin(a) * q); else c.moveTo(q, 0); }
    c.closePath(); c.stroke();
  }
  for (let i = 0; i < Math.min(e.rings, 4); i++) { c.lineWidth = R * 0.016 * line; c.setLineDash([R * 0.12, R * 0.045]); c.beginPath(); c.arc(0, 0, R * (0.82 + i * 0.035), 0, Math.PI * 2 * grow); c.stroke(); }
  c.setLineDash([]);
  const orbit = R * (0.93 + Math.min(e.rings, 4) * 0.012);
  e.dots.forEach((color, i) => { if (i / e.dots.length > grow) return; const a = (i / e.dots.length) * Math.PI * 2 - Math.PI / 2; c.fillStyle = tone(color); c.beginPath(); c.arc(Math.cos(a) * orbit, Math.sin(a) * orbit, R * 0.021, 0, 7); c.fill(); });
  c.restore();
}
