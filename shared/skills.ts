import type { Skill, SkillId } from './contracts';

export const SKILLS: Skill[] = [
  { id: 'genai', ru: 'Генеративный ИИ', kk: 'Генеративті ЖИ', en: 'Generative AI' },
  { id: 'prog', ru: 'Программирование', kk: 'Бағдарламалау', en: 'Programming' },
  { id: 'game', ru: 'Разработка игр', kk: 'Ойын әзірлеу', en: 'Game Development' },
  { id: 'robo', ru: 'Робототехника', kk: 'Робототехника', en: 'Robotics' },
  { id: 'film', ru: 'Кинопроизводство', kk: 'Кино өндірісі', en: 'Filmmaking' },
  { id: 'design', ru: 'Графический дизайн', kk: 'Графикалық дизайн', en: 'Graphic Design' },
  { id: 'anim', ru: 'Анимация', kk: 'Анимация', en: 'Animation' },
  { id: '3d', ru: '3D-моделирование', kk: '3D модельдеу', en: '3D Modeling' },
  { id: 'music', ru: 'Цифровая музыка', kk: 'Цифрлық музыка', en: 'Digital Music' },
  { id: 'web', ru: 'Веб-разработка', kk: 'Веб-әзірлеу', en: 'Web Development' },
  { id: 'motion', ru: 'Моушн-дизайн', kk: 'Моушн-дизайн', en: 'Motion Design' },
];

const byRu = new Map(SKILLS.map((s) => [s.ru, s]));
export const skillByRu = (ru: string): Skill => {
  const s = byRu.get(ru.trim());
  if (!s) throw new Error(`Неизвестное направление: ${ru}`);
  return s;
};
export const skillById = (id: SkillId): Skill => SKILLS.find((s) => s.id === id)!;
