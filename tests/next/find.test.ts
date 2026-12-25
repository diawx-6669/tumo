import { describe, expect, it } from 'vitest';
import { loadData } from '../../server/data';
import { buildIndex, distance, search } from '../../client/next/find';
import type { Center } from '../../shared/contracts';
import { dash, LANGS, STUDENTS } from '../life/all';

const center = { rooms: loadData('data').study.rooms, floors: [] } as Center;
const top = (q: string, id = 'TA-2023', lang: 'ru' | 'kk' = 'ru') => search(buildIndex(dash(id), center, lang), q)[0];
describe('поиск', () => {
  it('разделы на двух языках, с опечатками и без казахских букв', () => {
    for (const q of ['расписание', 'распесание', 'расписнаие', 'кесте', 'КЕСТЕ']) expect(top(q)?.key, q).toBe('s-schedule');
    for (const q of ['Қатысу', 'катысу', 'посещаемасть']) expect(top(q, 'TA-2023', 'kk')?.key, q).toBe('s-attendance');
    expect(top('отбасы')?.key).toBe('s-family');
  });
  it('активности, воркшопы, кабинеты', () => {
    expect(top('prompting basics')?.title).toBe('Prompting Basics');
    expect(top('promting')?.title).toBe('Prompting Basics');
    expect(top('этикс')).toBeUndefined();
    expect(top('ethics')?.title).toBe('AI Ethics and Copyright');
    expect(top('программинг левел 1')?.title).toBe('Programming Level 1');
    expect(top('кабинет 9')?.key).toBe('r-9');
    expect(top('9-бөлме бөлме 9', 'TA-2023', 'kk')?.key).toBe('r-9');
  });
  it('друзья находятся у каждого, у кого они есть', () => {
    for (const id of STUDENTS) { const d = dash(id); for (const f of d.friends) expect(search(buildIndex(d, center, 'ru'), `${f.firstName} ${f.lastName}`)[0]?.group, id).toBe('friend'); }
  });
  it('пустой запрос показывает разделы, чепуха ничего', () => {
    expect(search(buildIndex(dash('TA-2012'), null, 'ru'), '  ').filter((e) => e.group === 'section')).toHaveLength(9);
    expect(top('ъъщщжж')).toBeUndefined();
  });
  it('у всех учеников ключи не повторяются, пустых подписей нет', () => {
    for (const id of STUDENTS) for (const lang of LANGS) { const list = buildIndex(dash(id), center, lang); expect(new Set(list.map((e) => e.key)).size, id).toBe(list.length); for (const e of list) expect(`${e.title}|${e.note}`).not.toMatch(/undefined|null|^\||\|$/); }
  });
  it('перестановка соседних букв это одна правка', () => expect([distance('карта', 'кртаа'), distance('кабинет', 'кабнет'), distance('', 'аб')]).toEqual([2, 1, 2]));
});

describe('кнопка поиска на телефоне', () => {
  it('уходит при чтении вниз и возвращается вверху, внизу и при прокрутке назад', async () => {
    const { findAway } = await import('../../client/next/open');
    expect(findAway(300, 400, 700, 3000)).toBe(true);
    expect(findAway(400, 300, 700, 3000)).toBe(false);
    expect(findAway(0, 90, 700, 3000)).toBe(false);
    expect(findAway(2100, 2250, 700, 3000)).toBe(false);
  });
});
