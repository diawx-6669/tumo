import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Dashboard } from '../../shared/contracts';
import { answer, answerTopic, QUESTIONS, recognize, type Topic } from '../../client/assistant/answer';
import { draftFor, isRepeated, stepsFrom } from '../../client/assistant/reject';

const d = (id: string): Dashboard => JSON.parse(readFileSync(`fixtures/TA-${id}.dashboard.json`, 'utf8'));
const IDS = ['2005', '2012', '2018', '2020', '2023', '2041', '2046', '2055'];

describe('распознавание', () => {
  it.each<[string, Topic]>([
    ['Куда мне идти?', 'where'], ['где мой кабинет', 'where'], ['где мой кабинет на воркшопе? в расписании просто число 12', 'where'], ['Маған қайда бару керек?', 'where'], ['бүгін қайда барам', 'where'],
    ['где сидеть на самообучении? каждый раз ищу место', 'selfStudy'], ['өздік оқуда қайда отырамын', 'selfStudy'],
    ['когда следующий воркшоп по программированию и что надо сдать до него?', 'nextWorkshop'], ['Менің келесі воркшопым қашан?', 'nextWorkshop'], ['менин келеси воркшопым кашан', 'nextWorkshop'],
    ['мне не дают записаться на воркшоп, пишет пререквизиты. какие?', 'todo'], ['что осталось сдать', 'todo'], ['что исправить', 'todo'], ['не тапсыруым керек', 'todo'],
    ['Сколько занятий я пропустил в декабре?', 'december'], ['сколько у меня пропусков', 'december'], ['Желтоқсанда қанша сабақ қалдырдым?', 'december'], ['желтоксанда канша сабак калдырдым', 'december'],
    ['в процентах посещаемость можно? коуч говорит ниже 70 плохо', 'percent'], ['посещаемость в приложении не совпадает с тем что говорит коуч', 'percent'], ['Қатысу пайызым қанша?', 'percent'],
    ['мне пришло что аккаунт Freeze, что это и почему', 'freeze'], ['меня заморозят?', 'freeze'], ['Freeze қаупі бар ма?', 'freeze'],
    ['Какой у сына коуч и в какие дни он в центре?', 'coach'], ['коучым кім', 'coach'],
    ['у меня Reject три раза подряд и активность заблокировалась, что делать', 'blocked'], ['тапсырма неге бұғатталған', 'blocked'],
    ['мне сказали что у меня Participated, это хорошо или плохо?', 'participated'], ['сколько я уже прошёл воркшопов? хочу показать в школе', 'completed'], ['қанша воркшоп аяқтадым', 'completed'],
    ['расписание на неделю где посмотреть? я путаю вторник и четверг', 'week'], ['осы аптаның кестесі', 'week'], ['можно видеть, кто из друзей сейчас в центре?', 'friendsNow'], ['сколько у меня друзей', 'friends'], ['достарым қанша', 'friends'],
    ['что увидят родители', 'parents'], ['Ата-анам нені көреді?', 'parents'], ['Мой пароль подобрал одноклассник. Как защититься?', 'security'], ['құпиясөзді қалай ауыстырамын', 'security'], ['Сколько осталось до Path?', 'onboarding'],
  ])('%s → %s', (q, topic) => expect(recognize(q)).toBe(topic));
  it('каждая готовая подсказка ведёт к своей теме', () => { for (const [k, qs] of Object.entries(QUESTIONS)) for (const q of qs) expect(recognize(q), q).toBe(k); });
  it('непонятный вопрос не получает случайный ответ', () => { for (const q of ['', '?', 'какая погода', 'привет', 'asdf qwer']) expect(answer(q, d('2018'), 'ru'), q).toBeNull(); });
});

describe('ответы по данным', () => {
  it('контрольные примеры', () => {
    expect(answer('Менің келесі воркшопым қашан?', d('2018'), 'ru')).toMatchObject({ language: 'kk', text: expect.stringContaining('12 қаңтар') });
    expect(answer('Сколько пропусков в декабре?', d('2005'), 'kk')).toMatchObject({ language: 'ru', text: 'В декабре 4 пропуска.' });
    expect(answer('Куда идти?', d('2023'), 'ru')!.text).toBe('Сегодня, 14:30–16:30: Workshop room 9, 3\u00a0этаж.');
    expect(answer('что сдать', d('2023'), 'ru')).toMatchObject({ text: 'Для Generative AI Level 1 осталось 1 из 3.', action: { target: { screen: 'path', activityId: 'GENAI-04' } } });
    const f = answer('почему freeze', d('2046'), 'ru')!;
    expect(f.facts.join(' ')).toContain('не указывают');
    expect(`${f.text} ${f.facts}`).not.toMatch(/\d+ (января|декабря)/);
  });
  it('процент и число друзей совпадают с кабинетом, пустых ответов нет ни у кого на обоих языках', () => {
    for (const id of IDS) for (const lang of ['ru', 'kk'] as const) {
      const x = d(id);
      expect(answerTopic('percent', x, lang).text).toContain(`${x.attendance.overall.percent}%`);
      if (x.friends.length) expect(answerTopic('friends', x, lang).text).toContain(String(x.friends.length));
      for (const k of Object.keys(QUESTIONS) as Topic[]) { const a = answerTopic(k, x, lang); expect(a.text.length, `${id} ${k}`).toBeGreaterThan(8); expect(a.text + a.facts.join(), `${id} ${k}`).not.toMatch(/undefined|null|NaN/); }
    }
  });
});

describe('разбор Reject', () => {
  const x = d('2041'), a = x.activities.find((y) => y.id === 'MUS-02')!;
  it('повтор найден, шаги взяты из замечания', () => {
    expect(isRepeated(a)).toBe(true);
    expect(stepsFrom(a.attempts.at(-1)!.feedback!)).toEqual(['Темп плавает между 90 и 110 BPM.', 'Включи метроном и запиши заново в 100 BPM.']);
  });
  it('черновик содержит коуча, активность и последнее замечание', () => { const s = draftFor(x, a, 'ru'); for (const part of [x.learner.coach, 'Elements of Music', '100 BPM', '14 декабря']) expect(s).toContain(part); });
});
