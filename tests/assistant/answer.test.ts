import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Dashboard } from '../../shared/contracts';
import { answer, suggestions } from '../../client/assistant/answer';
import { intentOf, languageOf, nearly, type Intent } from '../../client/assistant/understand';
import { EXTRA } from './phrases';
import { AS_OF, loadData } from '../../server/data';
import { buildDashboard } from '../../server/domain';

const IDS = ['TA-2005', 'TA-2012', 'TA-2018', 'TA-2020', 'TA-2023', 'TA-2041', 'TA-2046', 'TA-2055'];
const D = Object.fromEntries(IDS.map((id) => [id, JSON.parse(readFileSync(`fixtures/${id}.dashboard.json`, 'utf8')) as Dashboard]));
const ask = (id: string, q: string, lang: 'ru' | 'kk' = 'ru') => answer(q, D[id]!, lang)!;
const whole = (a: { text: string; facts: string[] }) => [a.text, ...a.facts].join(' ');

const PHRASES: Record<Intent, string[]> = {
  now: ['Куда идти сейчас?', 'куда мне идти', 'Где у меня ближайшее занятие?', 'Когда ближайшее занятие?', 'Қайда баруым керек?', 'казир кайда барамын'],
  room: ['где мой кабинет на воркшопе? в расписании просто число 12', 'какой у меня кабинет', 'Где проходит мой воркшоп?', 'Кабинетім қайда?'],
  'self-learning': ['где сидеть на самообучении? каждый раз ищу место', 'где зона SL', 'Өздік оқуда қайда отырамын?'],
  'next-workshop': ['когда следующий воркшоп по программированию и что надо сдать до него?', 'Когда следующий воркшоп?', 'кагда следуюший воркшоп', 'Менің келесі воркшопым қашан? Қазақша көрсетуге бола ма?', 'менин келеси воркшопым кашан'],
  requirements: ['мне не дают записаться на воркшоп, пишет пререквизиты. какие?', 'Что надо сдать?', 'что осталось сдать до воркшопа', 'какие задания не сданы', 'Нені тапсыруым керек?'],
  absences: ['Сколько занятий я пропустил в декабре? Коуч сказал, что много, но я не знаю сколько.', 'сколько у меня пропусков', 'СКОЛЬКО ПРОПУСКОВ В ДЕКАБРЕ', 'сколько я прогуляла в ноябре', 'Желтоқсанда қанша сабақ қалдырдым?', 'канша рет келмедим', 'сколько прпоусков'],
  percent: ['в процентах посещаемость можно? коуч говорит ниже 70 плохо', 'посещаемость в приложении не совпадает с тем что говорит коуч', 'какой у меня процент', 'посищаемость', 'Қатысу пайызым қандай?'],
  freeze: ['мне пришло что аккаунт Freeze, что это и почему', 'почему freeze', 'когда разморозят аккаунт', 'есть ли риск', 'фриз это что', 'Неге Freeze?', 'аккаунтым неге тоқтатылды'],
  coach: ['кто мой коуч', 'какие у меня дни', 'Какой у сына коуч и в какие дни он в центре?', 'Менің коучым кім?', 'қай күндері сабағым бар'],
  blocked: ['у меня Reject три раза подряд и активность заблокировалась, что делать', 'почему задание заблокировано', 'активность заблакирована', 'Тапсырмам бұғатталды, не істеймін?'],
  participated: ['мне сказали что у меня Participated, это хорошо или плохо?', 'что значит participated', 'Participated деген не?'],
  completed: ['сколько я уже прошёл воркшопов? хочу показать в школе', 'сколько воркшопов пройдено', 'Қанша воркшоп аяқтадым?'],
  schedule: ['расписание на неделю где посмотреть? я путаю вторник и четверг', 'я сменил пару, а старое расписание всё ещё висит', 'что у меня на этой неделе', 'Осы аптадағы кестем қандай?'],
  friends: ['хочу добавить друга, но не хочу чтобы он видел мои пропуски', 'можно скрыть меня от всех кроме друзей?', 'сколько у меня друзей', 'кто прислал заявку в друзья', 'Достарым қанша?'],
  'friends-now': ['можно видеть, кто из друзей сейчас в центре?', 'Достарымның қайсысы қазір орталықта?'],
  parents: ['я не хочу чтобы родители видели мои переписки, только оценки норм', 'что видит мама', 'Ата-анам не көреді?'],
  protect: ['Мой пароль от детского аккаунта подобрал одноклассник. Как защититься?', 'как сменить пароль', 'Құпиясөзімді қалай қорғаймын?'],
  path: ['Дочь на онбординге. Сколько ей осталось до Path?', 'сколько осталось до path', 'Path-қа дейін қанша қалды?'],
  chat: ['мне кто-то незнакомый пишет в чате, как заблокировать?'],
  step: ['что мне делать дальше', 'с чего начать', 'Енді не істеймін?'],
};
const ALL = Object.entries(PHRASES).flatMap(([intent, list]) => list.map((q) => [q, intent] as const));

describe('распознавание', () => {
  it(`формулировок не меньше 40, на двух языках`, () => {
    expect(ALL.length).toBeGreaterThanOrEqual(40);
    expect(ALL.filter(([q]) => languageOf(q, 'ru') === 'kk').length).toBeGreaterThanOrEqual(15);
  });
  it.each(ALL)('«%s» → %s', (q, intent) => expect(intentOf(q)).toBe(intent));
  it.each(EXTRA)('%s ← «%s»', (intent, q) => expect(intentOf(q)).toBe(intent));
  it.each(['', '   ', '???', 'привет', 'какая погода в Астане', 'реши уравнение x+2=5', 'сәлем', 'asdfgh', 'сколько стоит пицца', 'расскажи анекдот', 'кто президент'])('непонятное «%s» не угадывается', (q) => expect(answer(q, D['TA-2018']!, 'ru')).toBeNull());
  it('язык вопроса важнее языка интерфейса', () => {
    expect(ask('TA-2018', 'Менің келесі воркшопым қашан?', 'ru').language).toBe('kk');
    expect(ask('TA-2018', 'менин келеси воркшопым кашан', 'ru').language).toBe('kk');
    expect(ask('TA-2018', 'когда следующий воркшоп', 'kk').language).toBe('ru');
    expect(ask('TA-2018', 'Freeze?', 'kk').language).toBe('kk');
  });
  it('прощает одну опечатку, но не две', () => {
    expect(nearly('пропуск', 'прпоуск')).toBe(true);
    expect(nearly('воркшоп', 'воркшп')).toBe(true);
    expect(nearly('воркшоп', 'варкшап')).toBe(false);
  });
});

describe('контрольные ответы', () => {
  it('TA-2018, казахский: следующий воркшоп 12 января', () => expect(ask('TA-2018', 'Менің келесі воркшопым қашан?').text).toContain('12 қаңтар'));
  it('TA-2005: 4 пропуска в декабре с датами', () => {
    const a = ask('TA-2005', 'Сколько пропусков в декабре?');
    expect(a.text).toBe('Декабрь: 4 пропуска.');
    for (const r of D['TA-2005']!.attendance.records.filter((x) => x.status === 'absent' && x.date.startsWith('2026-12'))) expect(whole(a)).toContain(`${Number(r.date.slice(8))} декабря`);
  });
  it('TA-2046: причина и дата разморозки не названы', () => {
    for (const q of ['почему freeze', 'когда разморозят аккаунт', 'Неге Freeze?']) {
      const a = ask('TA-2046', q);
      expect(a.text).toMatch(/Причины и даты разморозки в данных нет|себебі де, қайта ашылатын күні де жоқ/);
      expect(whole(a)).not.toMatch(/потому что|из-за|разморозят|откроют/);
      expect(a.text).toContain('Эльмира Шайнурова');
    }
  });
  it('одинаковые 71%, разный риск', () => {
    expect(ask('TA-2005', 'какая посещаемость').text).toContain('71%');
    expect(ask('TA-2020', 'какая посещаемость').text).toContain('71%');
    expect(ask('TA-2005', 'есть риск freeze?').text).toContain('риск Freeze есть');
    expect(ask('TA-2020', 'есть риск freeze?').text).toContain('риска Freeze сейчас нет');
  });
  it('TA-2023: кабинет 9 и последнее требование', () => {
    expect(ask('TA-2023', 'где мой кабинет').text).toContain('Workshop room 9, 3 этаж');
    expect(ask('TA-2023', 'где мой кабинет').target).toEqual({ screen: 'map', roomId: '9' });
    const a = ask('TA-2023', 'что надо сдать?');
    expect(a.text).toContain('2 из 3');
    expect(a.facts).toEqual(['«AI Ethics and Copyright»: нужно исправить.']);
    expect(a.target).toEqual({ screen: 'path', activityId: 'GENAI-04' });
  });
  it('вопрос про конкретное направление не подменяется чужим воркшопом', () => {
    const a = ask('TA-2018', 'когда следующий воркшоп по программированию?');
    expect(a.text).toContain('в данных нет');
    expect(whole(a)).toContain('Motion Design Level 1');
    expect(ask('TA-2018', 'когда воркшоп по моушн дизайну').text).toContain('12 января');
  });
  it('TA-2041: блокировка с последним замечанием', () => {
    const a = ask('TA-2041', 'активность заблокирована что делать');
    expect(a.text).toContain('Elements of Music');
    expect(whole(a)).toContain(D['TA-2041']!.activities.find((x) => x.id === 'MUS-02')!.attempts.at(-1)!.feedback!);
  });
});

describe('пустые случаи', () => {
  it('нет записи, нет друзей, нет блокировки, нет числа до Path, нет присутствия друзей', () => {
    expect(ask('TA-2041', 'когда следующий воркшоп').text).toContain('пока нет');
    expect(ask('TA-2046', 'где мой кабинет').text).toContain('Записи на воркшоп сейчас нет');
    expect(ask('TA-2055', 'сколько у меня друзей').text).toContain('Принятых друзей пока нет');
    expect(ask('TA-2018', 'что с заблокированной активностью').text).toContain('нет');
    expect(ask('TA-2012', 'сколько осталось до path').text).toContain('точного числа');
    expect(ask('TA-2018', 'кто из друзей сейчас в центре').text).toContain('таких данных нет');
    expect(whole(ask('TA-2018', 'кто из друзей сейчас в центре'))).toContain('21 декабря');
    expect(ask('TA-2012', 'сколько пропусков в ноябре').text).toContain('отметок в журнале нет');
    expect(ask('TA-2020', 'сколько воркшопов пройдено').text).toContain('пока нет');
  });
  it('пустой журнал и пустое расписание не дают нулей и ошибок', () => {
    const zero = { present: 0, late: 0, absent: 0, excused: 0, attended: 0, counted: 0, percent: null };
    const d: Dashboard = { ...D['TA-2018']!, attendance: { overall: zero, months: [], records: [] }, sessions: [], nextSession: null };
    expect(answer('какой процент', d, 'ru')!.text).toContain('Процента пока нет');
    expect(answer('куда идти', d, 'ru')!.text).toContain('нет');
    expect(answer('расписание на неделю', d, 'ru')!.text).toContain('занятий в данных нет');
  });
});

describe('все 60 учеников', () => {
  const { study } = loadData('data');
  const people = study.learners.map((l) => buildDashboard(study, l.id, AS_OF));
  it('на каждый вопрос есть чистый ответ: 1–3 факта, кнопка, без пустых значений', () => {
    for (const d of people) for (const [q] of ALL) {
      const a = answer(q, d, 'ru')!;
      const where = `${d.learner.id}: ${q}`;
      expect(a.facts.length, where).toBeGreaterThanOrEqual(1);
      expect(a.facts.length, where).toBeLessThanOrEqual(3);
      expect(a.cta, where).toBeTruthy();
      expect(whole(a), where).not.toMatch(/undefined|null|NaN|\[object|\.\.|TA-20/);
    }
  });
  it('числа совпадают с кабинетом', () => {
    for (const d of people) {
      const get = (q: string) => answer(q, d, 'ru')!;
      const id = d.learner.id;
      const o = d.attendance.overall, dec = d.attendance.months.find((m) => m.month === '2026-12')!.stats.absent;
      expect(get('какой процент').text, id).toBe(`Посещаемость ${o.percent}%: ${o.attended} из ${o.counted} занятий.`);
      expect(get('пропуски в декабре').text, id).toMatch(dec ? new RegExp(`^Декабрь: ${dec} проп`) : /пропусков нет/);
      expect(get('сколько пройдено воркшопов').text, id).toMatch(d.completedCount ? new RegExp(`: ${d.completedCount}\\.$`) : /пока нет/);
      expect(get('сколько друзей').text, id).toMatch(d.friends.length ? new RegExp(`: ${d.friends.length}\\.$`) : /пока нет/);
      if (d.next) expect(get('когда следующий воркшоп').facts.join(), id).toContain(`${d.next.doneCount} из ${d.next.totalCount}`);
      expect(get('кто мой коуч').text, id).toContain(d.learner.coach);
    }
  });
  it('подсказок 4–6, каждая распознаётся и отвечает на своём языке', () => {
    for (const d of people) for (const lang of ['ru', 'kk'] as const) {
      const list = suggestions(d, lang);
      expect(list.length, d.learner.id).toBeGreaterThanOrEqual(4);
      expect(list.length, d.learner.id).toBeLessThanOrEqual(6);
      expect(new Set(list).size).toBe(list.length);
      expect(new Set(list.map(intentOf)).size, list.join()).toBe(list.length);
      for (const q of list) expect(answer(q, d, lang === 'ru' ? 'kk' : 'ru')?.language, q).toBe(lang);
    }
  });
  it('Freeze, онбординг и обычный ученик получают разные подсказки', () => {
    const first = (id: string) => suggestions(D[id]!, 'ru')[0];
    expect([first('TA-2046'), first('TA-2012'), first('TA-2005'), first('TA-2041')]).toEqual(['Почему Freeze?', 'Сколько осталось до Path?', 'Есть ли у меня риск Freeze?', 'Что делать с заблокированной активностью?']);
  });
  it('в казахских ответах нет русских фраз', () => {
    for (const d of people) for (const [q] of ALL.filter(([x]) => languageOf(x, 'ru') === 'kk')) expect(whole(answer(q, d, 'ru')!), q).not.toMatch(/Твой|Правило|Посещаемость|Записи|Ближайш|занятий|пока нет|этаж/);
  });
});
