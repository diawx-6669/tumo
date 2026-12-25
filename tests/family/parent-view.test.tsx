import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Dashboard, Language, ParentSummary, ShareInfo, ShareSections } from '../../shared/contracts';
import { FamilyScreen, ParentApp } from '../../client/family';
import { ShareRow } from '../../client/family/FamilyScreen';
import { Closed } from '../../client/family/ParentApp';
import { ParentView } from '../../client/family/ParentView';
import { fmtMonth } from '../../client/i18n';
import { buildParentSummary } from '../../server/domain/parent';

const IDS = ['TA-2005', 'TA-2012', 'TA-2018', 'TA-2020', 'TA-2023', 'TA-2041', 'TA-2046', 'TA-2055'];
const dash = (id: string): Dashboard => JSON.parse(readFileSync(`fixtures/${id}.dashboard.json`, 'utf8'));
const full = (id: string): ParentSummary => JSON.parse(readFileSync(`fixtures/${id}.parent.json`, 'utf8'));
const html = (s: ParentSummary, language: Language = 'ru', preview = false) => renderToStaticMarkup(<ParentView summary={s} language={language} preview={preview} />).replace(/ /g, ' ');
const text = (s: ParentSummary, language: Language = 'ru') => html(s, language).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/** Слова, по которым родитель мог бы догадаться о закрытом разделе */
const TRACES: Record<keyof ShareSections, (d: Dashboard) => string[]> = {
  progress: (d) => ['Успехи', 'Направления', 'Обязательные', 'Пройдено воркшопов', 'Пройденных', 'Принятые активности', 'принятых активностей', 'Попробовано', ...d.history.map((h) => h.title), ...d.activities.map((a) => a.title)],
  attendance: (d) => ['Посещаемость', 'Посещения', 'посещени', 'Freeze', 'Пропуски', '%', ...d.attendance.months.map((m) => `<th scope="row">${fmtMonth(m.month, 'ru')}`)],
  schedule: (d) => ['Расписание', 'Дни занятий', d.learner.pair.start, 'Workshop room', 'Зона SL', 'уточните'],
  coach: (d) => ['Коуч<', d.learner.coach],
};
const SETS = Array.from({ length: 16 }, (_, n): ShareSections => ({ progress: !!(n & 1), attendance: !!(n & 2), schedule: !!(n & 4), coach: !!(n & 8) }));

describe('сводка родителя', () => {
  it.each(IDS)('%s: ни одна из 16 комбинаций не выдаёт закрытые разделы', (id) => {
    const d = dash(id);
    for (const set of SETS) {
      const out = html(buildParentSummary(d, set));
      for (const key of Object.keys(TRACES) as (keyof ShareSections)[]) {
        if (!set[key]) for (const trace of TRACES[key](d)) expect(out, `${key} закрыт, но видно «${trace}»`).not.toContain(trace);
      }
      expect(out.toLowerCase()).not.toMatch(/скрыт|закрыт|недоступ|жасырын/);
    }
  });
  it.each(IDS)('%s: замечаний, друзей и ID нет никогда', (id) => {
    const d = dash(id);
    for (const lang of ['ru', 'kk'] as const) {
      const out = html(buildParentSummary(d, SETS[15]!), lang);
      expect(out).not.toContain(id);
      expect(out).not.toMatch(/Reject|Pending|Award|undefined|null|NaN/);
      for (const a of d.activities) for (const x of a.attempts) if (x.feedback) expect(out).not.toContain(x.feedback);
      for (const f of [...d.friends, ...d.requests]) expect(out).not.toContain(`${f.firstName} ${f.lastName}`);
    }
  });
  it('TA-2023: 2 из 3 требований, 86%, кабинет и дата первого урока', () => {
    const s = text(full('TA-2023'));
    for (const x of ['Нуржан', 'сдано 2 из 3', 'AI Ethics and Copyright не сдано', 'Prompting Basics сдано', '86%', '12 из 14 занятий', 'вторник, 12 января', 'Workshop room 9, 3 этаж', 'Риска Freeze нет', 'Аружан Төребек', '14–20 декабря', 'уточните у коуча']) expect(s).toContain(x);
  });
  it('TA-2012: онбординг без обещаний срока', () => {
    const s = text(full('TA-2012'));
    expect(s).toContain('Попробовано направлений: 3 из 11');
    expect(s).toContain('решает коуч');
    expect(s).not.toContain('Записи на следующий');
  });
  it('Freeze, риск и низкий процент без риска — разные вещи', () => {
    expect(text(full('TA-2046'))).toContain('Аккаунт в статусе Freeze');
    expect(text(full('TA-2046'))).not.toContain('Есть риск');
    const risk = text(full('TA-2005')), calm = text(full('TA-2020'));
    expect(risk).toContain('71%'); expect(risk).toContain('Есть риск Freeze'); expect(risk).toContain('4 декабря');
    expect(calm).toContain('71%'); expect(calm).not.toContain('Есть риск Freeze'); expect(calm).toContain('Риска Freeze нет');
  });
  it('без отметок пишет «Нет данных», а не 0%', () => {
    const s = full('TA-2023');
    const zero = { present: 0, late: 0, absent: 0, excused: 1, attended: 0, counted: 0, percent: null };
    const out = text({ ...s, attendance: { ...s.attendance!, overall: zero, months: [{ month: '2026-12', stats: zero }] } });
    expect(out).toContain('Нет данных');
    expect(out).not.toContain('0%');
    expect(out).toContain('По уважительной причине: 1');
  });
  it('без воркшопов говорит об этом прямо', () => {
    const s = full('TA-2023');
    const out = text({ ...s, progress: { ...s.progress!, current: null, next: null, completed: [], completedCount: 0 } });
    for (const x of ['Текущего воркшопа сейчас нет', 'Записи на следующий воркшоп пока нет', 'Пройденных воркшопов пока нет']) expect(out).toContain(x);
  });
  it('на казахском нет русских подписей интерфейса', () => {
    for (const id of IDS) expect(text(full(id), 'kk')).not.toMatch(/Успехи|Посещаемость|Расписание|сдано|Данные|Первый урок|Месяц|неделя/);
  });
  it('в предпросмотре тот же текст, что и у родителя', () => {
    const strip = (s: string) => s.replace(/<[^>]+>/g, ' ');
    expect(strip(html(full('TA-2023'), 'ru', true))).toBe(strip(html(full('TA-2023'))));
  });
});

describe('экраны', () => {
  const share = (over: Partial<ShareInfo>): ShareInfo => ({ id: 's1', label: 'Мама', sections: { progress: true, attendance: false, schedule: false, coach: false }, state: 'active', createdAt: '2026-12-25T07:00:00Z', expiresAt: '2027-01-01T07:00:00Z', hasPin: true, openCount: 3, lastOpenedAt: '2026-12-25T08:00:00Z', ...over });
  const row = (over: Partial<ShareInfo>) => renderToStaticMarkup(<ul><ShareRow share={share(over)} language="ru" onEdit={() => {}} onAsk={() => {}} /></ul>);
  it('действия зависят от состояния ссылки', () => {
    const on = row({});
    for (const x of ['Работает', 'Успехи', 'Открывали 3 раза', 'Открывается с кодом', 'Изменить разделы', 'Продлить доступ', 'Выдать новый адрес', 'Отозвать ссылку']) expect(on).toContain(x);
    expect(on).not.toContain('Посещаемость');
    expect(row({ state: 'revoked' })).not.toContain('<button');
    expect(row({ state: 'locked' })).toContain('Выдать новый адрес');
    expect(row({ state: 'expired', openCount: 0, lastOpenedAt: null })).toContain('Ещё не открывали');
  });
  it('закрытая ссылка объясняет причину и следующий шаг', () => {
    expect(renderToStaticMarkup(<Closed code="SHARE_EXPIRED" language="ru" main />)).toContain('продлить');
    expect(renderToStaticMarkup(<Closed code="SHARE_REVOKED" language="ru" main />)).toContain('новую ссылку');
  });
  it('оба экрана рисуются до первого ответа сервера', () => {
    expect(renderToStaticMarkup(<FamilyScreen dashboard={dash('TA-2023')} language="ru" onNavigate={() => {}} />)).toContain('Создать ссылку');
    expect(renderToStaticMarkup(<ParentApp token="x" language="kk" onLanguage={() => {}} />)).toContain('Қорытынды ашылып жатыр');
  });
});
