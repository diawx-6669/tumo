import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Dashboard, ShareSections } from '../../shared/contracts';
import { makeT } from '../../client/i18n';
import {
  achievementHeading, achievementOf, closedView, cycleName, defaultWeek, draftProblems, draftToCreate, extractToken, joinDays, parentError, shareStateView, studentError, visitsText, wrapText, type ShareDraft,
} from '../../client/family/text';

const dash = (id: string): Dashboard => JSON.parse(readFileSync(`fixtures/${id}.dashboard.json`, 'utf8'));
const token = 'AbC_def-0123456789AbC_def-0123456789AbC_def';
const only = (s: Partial<ShareSections>): ShareSections => ({ progress: false, attendance: false, schedule: false, coach: false, ...s });

describe('ссылка из текста', () => {
  it('берёт токен из адреса, из сообщения и отдельно', () => {
    for (const s of [`http://127.0.0.1:5173/family#${token}`, `  Моя сводка в TUMO http://x.kz/family#${token} \n`, token, `#${token}`]) expect(extractToken(s)).toBe(token);
  });
  it('не принимает посторонний текст', () => {
    for (const s of ['', 'мама', 'https://tumo.org/', 'http://127.0.0.1:5173/family', 'http://127.0.0.1:5173/family#abc', `https://evil.kz/#${token}`]) expect(extractToken(s)).toBeNull();
  });
});

describe('форма новой ссылки', () => {
  const ok: ShareDraft = { label: ' Мама ', sections: only({ progress: true }), hours: 168, usePin: false, pin: '' };
  it('находит всё, чего не хватает', () => {
    expect(draftProblems(ok)).toEqual([]);
    expect(draftProblems({ ...ok, label: '  ', sections: only({}), usePin: true, pin: '12' })).toEqual(['label', 'sections', 'pin']);
    expect(draftProblems({ ...ok, usePin: true, pin: '0042' })).toEqual([]);
  });
  it('код уходит на сервер только при включённом переключателе', () => {
    expect(draftToCreate(ok)).toEqual({ label: 'Мама', sections: ok.sections, hours: 168, pin: null });
    expect(draftToCreate({ ...ok, pin: '1234' }).pin).toBeNull();
    expect(draftToCreate({ ...ok, usePin: true, pin: '1234' }).pin).toBe('1234');
  });
});

describe('тексты', () => {
  it('состояния ссылки различаются словом и иконкой', () => {
    const views = (['active', 'expired', 'revoked', 'locked'] as const).map((s) => shareStateView(s, makeT('ru')));
    expect(new Set(views.map((v) => v.name)).size).toBe(4);
    expect(new Set(views.map((v) => v.icon)).size).toBe(4);
  });
  it('у каждой причины отказа свой экран на двух языках', () => {
    for (const lang of ['ru', 'kk'] as const) expect(new Set((['SHARE_EXPIRED', 'SHARE_REVOKED', 'SHARE_LOCKED', 'SHARE_NOT_FOUND'] as const).map((c) => closedView(c, makeT(lang)).title)).size).toBe(4);
  });
  it('к родителю на «вы», остаток попыток виден', () => {
    expect(parentError({ code: 'INTERNAL' }, 'ru')).toContain('Попробуйте');
    expect(parentError({ code: 'TOO_MANY_ATTEMPTS', retryAfterSec: 30 }, 'ru')).toContain('Подождите 30');
    expect(parentError({ code: 'PIN_INVALID', attemptsLeft: 3 }, 'ru')).toContain('3');
    expect(studentError({ code: 'SHARE_REVOKED' }, 'ru')).not.toContain('Попросите');
  });
  it('дни, циклы и посещения', () => {
    expect(joinDays([2, 5], 'ru')).toBe('вторник и пятница');
    expect(joinDays([2, 5], 'kk')).toBe('сейсенбі және жұма');
    expect(cycleName('Ноябрь', 'kk')).toBe('Қараша');
    expect(cycleName('Лето', 'kk')).toBe('Лето');
    expect(visitsText({ attended: 12, counted: 14 }, 'ru')).toBe('12 из 14 занятий');
    expect(visitsText({ attended: 1, counted: 1 }, 'ru')).toBe('1 из 1 занятия');
  });
  it('сводка начинается с последней закончившейся недели', () => {
    const weeks = [{ from: '2026-12-21', to: '2026-12-27' }, { from: '2026-12-14', to: '2026-12-20' }];
    expect(defaultWeek({ asOf: '2026-12-22', weeks })).toBe('2026-12-14');
    expect(defaultWeek({ asOf: '2026-12-22', weeks: weeks.slice(0, 1) })).toBe('2026-12-21');
    expect(defaultWeek({ asOf: '2026-12-22', weeks: [] })).toBeNull();
  });
  it('перенос строк ничего не теряет', () => {
    const lines = wrapText('Generative AI Level 1 очень длинная строка', 12, (s) => s.length);
    expect(lines.join(' ')).toBe('Generative AI Level 1 очень длинная строка');
    expect(lines.every((l) => l.length <= 12 || !l.includes(' '))).toBe(true);
  });
});

describe('карточка для школы', () => {
  it('считает воркшопы только по Complete', () => {
    const a = achievementOf(dash('TA-2023'));
    expect([a.kind, a.count, a.items]).toEqual(['workshops', 1, [{ title: 'Game Development Level 1', cycle: 'Ноябрь' }]]);
    expect(achievementHeading(a, 'ru')).toBe('Пройден 1 воркшоп');
  });
  it('Participated не выдаёт за пройденный воркшоп', () => {
    for (const id of ['TA-2020', 'TA-2046']) {
      const a = achievementOf(dash(id));
      expect([a.kind, a.count]).toEqual(['activities', 10]);
      expect(achievementHeading(a, 'ru')).toBe('Принято 10 активностей самообучения');
      expect(achievementHeading(a, 'ru')).not.toContain('воркшоп');
    }
  });
  it('без достижений честно пустая', () => {
    const d = dash('TA-2012');
    expect(achievementOf({ ...d, activities: [] }).kind).toBe('empty');
  });
  it('не содержит посещаемости, замечаний, друзей и ID', () => {
    for (const id of ['TA-2023', 'TA-2041', 'TA-2046']) {
      const d = dash(id);
      const json = JSON.stringify(achievementOf(d));
      expect(Object.keys(achievementOf(d)).sort()).toEqual(['asOf', 'count', 'items', 'kind', 'name']);
      expect(json).not.toContain(id);
      for (const a of d.activities) for (const x of a.attempts) if (x.feedback) expect(json).not.toContain(x.feedback);
      for (const f of d.friends) expect(json).not.toContain(`${f.firstName} ${f.lastName}`);
    }
  });
});
