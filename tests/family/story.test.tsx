import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FamilyScreen } from '../../client/family';
import { LOOKS, emblemOf, seedOf, skillOfTitle } from '../../client/family/story/look';
import { addDays, bestWeekOf, mondayOf, passportOf, simOf, simOfSummary, simulateAttendance, simulateGoal, snapshotAt, storyOf, storyOfSummary, timelineOf, timelineOfSummary } from '../../client/family/story/model';
import { highlightOf } from '../../client/family/story/passport-art';
import { MOTTO, scenesOf, speechOf } from '../../client/family/story/scenes';
import { Lab } from '../../client/family/story/Simulator';
import { allowed, dataOf, dataOfSummary, Hub } from '../../client/family/story/StoryHub';
import { momentText, scaleOf } from '../../client/family/story/TimeMachine';
import { WorldPanel, worldsOf } from '../../client/family/story/Universe';
import type { Dashboard, ShareSections } from '../../shared/contracts';
import { AS_OF, loadData } from '../../server/data';
import { buildDashboard } from '../../server/domain';
import { buildParentSummary } from '../../server/domain/parent';

const dash = (id: string): Dashboard => JSON.parse(readFileSync(`fixtures/${id}.dashboard.json`, 'utf8'));
const { study } = loadData('data');
const people = study.learners.map((l) => buildDashboard(study, l.id, AS_OF));
const only = (...on: (keyof ShareSections)[]): ShareSections => ({ progress: on.includes('progress'), attendance: on.includes('attendance'), schedule: on.includes('schedule'), coach: on.includes('coach') });
const LANGS = ['ru', 'kk'] as const;

describe('симулятор', () => {
  it('TA-2023: 12/14 = 86%, ещё 5 занятий = 17/19 = 89%', () => {
    const now = simOf(dash('TA-2023')).attendance!;
    expect(simulateAttendance(now, { attend: 0, skip: 0 })).toEqual({ attended: 12, counted: 14, percent: 86 });
    expect(simulateAttendance(now, { attend: 5, skip: 0 })).toEqual({ attended: 17, counted: 19, percent: 89 });
    expect(simulateAttendance(now, { attend: 0, skip: 5 })).toEqual({ attended: 12, counted: 19, percent: 63 });
  });
  it('TA-2023: GENAI-04 закрывает 2/3 до 3/3, исходные данные не меняются', () => {
    const d = dash('TA-2023'), copy = JSON.stringify(d), goal = simOf(d).goals[0]!;
    expect(goal.title).toBe('Generative AI Level 1');
    expect(simulateGoal(goal, [])).toMatchObject({ before: 2, after: 2, total: 3, left: ['AI Ethics and Copyright'] });
    expect(simulateGoal(goal, ['AI Ethics and Copyright'])).toMatchObject({ before: 2, after: 3, left: [] });
    expect(JSON.stringify(d)).toBe(copy);
  });
  it('без сценария совпадает с кабинетом у всех 60, пустой журнал не даёт процента', () => {
    for (const d of people) {
      const o = d.attendance.overall;
      expect(simulateAttendance(simOf(d).attendance!, { attend: 0, skip: 0 }).percent, d.learner.id).toBe(o.percent);
      for (const g of simOf(d).goals) if (g.kind !== 'option') { const w = g.kind === 'next' ? d.next! : d.current!; expect([simulateGoal(g, []).before, g.requirements.length]).toEqual([w.doneCount, w.totalCount]); }
        else { const o2 = d.options.find((x) => x.title === g.title)!; expect([simulateGoal(g, []).before, g.requirements.length]).toEqual([o2.doneCount, o2.totalCount]); }
    }
    expect(simulateAttendance({ attended: 0, counted: 0 }, { attend: 0, skip: 0 }).percent).toBeNull();
  });
  it('ползунки не выходят за 10 и 5', () => expect(simulateAttendance({ attended: 0, counted: 0 }, { attend: 99, skip: 99 })).toMatchObject({ attended: 10, counted: 15 }));
  it('говорит, что это расчёт, а Freeze снимает только центр', () => {
    const out = renderToStaticMarkup(<Lab source={simOf(dash('TA-2046'))} language="ru" initial={{ attend: 10, skip: 0, accepted: [] }} />);
    expect(out).toContain('Freeze снимает только центр');
    expect(out).toContain('не меняются');
    expect(out).toContain('20 / 25 × 100 = 80%');
  });
  it('у родителя каждая половина появляется только со своим разделом', () => {
    const s = (x: ShareSections) => renderToStaticMarkup(<Lab source={simOfSummary(buildParentSummary(dash('TA-2023'), x))} language="ru" />);
    expect(s(only('progress'))).not.toMatch(/посещаемость|Посетить|12 \/ 14|86%/);
    expect(s(only('attendance'))).not.toMatch(/Generative|требования|AI Ethics/);
  });
});

describe('машина времени', () => {
  it('сегодня совпадает с кабинетом у всех 60', () => {
    for (const d of people) {
      const s = snapshotAt(timelineOf(d), d.asOf), o = d.attendance.overall;
      expect(s.planned).toBe(false);
      expect(s.accepted, d.learner.id).toBe(d.activities.filter((a) => a.awardedOn).length);
      expect(s.completed, d.learner.id).toBe(d.completedCount);
      expect(s.attendance, d.learner.id).toEqual({ attended: o.attended, counted: o.counted, percent: o.percent });
    }
  });
  it('будущее не прибавляет результатов, счётчики не убывают', () => {
    for (const d of people) {
      const tl = timelineOf(d), now = snapshotAt(tl, d.asOf);
      let last = -1;
      for (let x = tl.from; x <= tl.to; x = addDays(x, 6)) {
        const s = snapshotAt(tl, x);
        expect(s.accepted!).toBeGreaterThanOrEqual(last); last = s.accepted!;
        if (x > d.asOf) { expect(s.planned).toBe(true); expect([s.accepted, s.completed, s.attendance]).toEqual([now.accepted, now.completed, now.attendance]); }
      }
      expect(tl.moments.filter((m) => m.date > d.asOf).every((m) => m.planned)).toBe(true);
      expect(tl.moments.some((m) => m.planned && (m.kind === 'award' || m.kind === 'visit'))).toBe(false);
    }
  });
  it('до начала журнала посещаемость не выдумывается', () => {
    const tl = timelineOf(dash('TA-2023'));
    expect(snapshotAt(tl, '2026-10-30').attendance).toBeNull();
    expect(snapshotAt(tl, '2026-10-30').accepted).toBeGreaterThan(0);
    expect(snapshotAt(tl, '2026-11-27').completed).toBe(0);
    expect(snapshotAt(tl, '2026-11-28').completed).toBe(1);
  });
  it('план назван планом', () => {
    const tl = timelineOf(dash('TA-2023'));
    for (const lang of LANGS) for (const m of tl.moments.filter((x) => x.planned && (x.kind === 'start' || x.kind === 'end' || x.kind === 'complete'))) expect(momentText({ ...m, kind: m.kind === 'complete' ? 'end' : m.kind } as typeof m, lang, tl.asOf)).toMatch(/По плану|Жоспар/);
  });
  it('шкала обратима', () => { const tl = timelineOf(dash('TA-2023')), s = scaleOf(tl); for (let k = 0; k <= s.total; k += 13) expect(Math.round(s.day(s.x(k)))).toBe(k); });
  it('у родителя нет посещаемости без раздела, наград без «Успехов», занятий без расписания', () => {
    for (const d of people) {
      const p = timelineOfSummary(buildParentSummary(d, only('progress')))!, a = timelineOfSummary(buildParentSummary(d, only('attendance')))!;
      expect(p.moments.some((m) => m.kind === 'visit' || m.kind === 'visits' || m.kind === 'lesson')).toBe(false);
      expect(snapshotAt(p, d.asOf).attendance).toBeNull();
      expect(a.moments.every((m) => m.kind === 'visits')).toBe(true);
      expect([snapshotAt(a, d.asOf).accepted, snapshotAt(a, d.asOf).completed]).toEqual([null, null]);
      expect(timelineOfSummary(buildParentSummary(d, only('schedule', 'coach')))).toBeNull();
      const full = snapshotAt(a, d.asOf).attendance;
      expect(full && [full.attended, full.counted], d.learner.id).toEqual([d.attendance.overall.attended, d.attendance.overall.counted]);
    }
  });
});

describe('фильм', () => {
  it('5–8 сцен, без нулей и пустых значений, у каждого из 60 на двух языках', () => {
    for (const d of people) for (const lang of LANGS) {
      const scenes = scenesOf(storyOf(d), lang), where = `${d.learner.id} ${scenes.map((s) => s.id).join()}`;
      expect(scenes.length, where).toBeGreaterThanOrEqual(5);
      expect(scenes.length, where).toBeLessThanOrEqual(8);
      expect([scenes[0]!.id, scenes.at(-1)!.id]).toEqual(['hello', 'finale']);
      for (const s of scenes) {
        expect(speechOf(s, lang), where).not.toMatch(/undefined|null|NaN|TA-20/);
        if (s.id === 'workshops' || s.id === 'awards' || s.id === 'week') expect(s.count, where).toBeGreaterThan(0);
        if (s.id !== 'finale') { expect(s.ms).toBeGreaterThanOrEqual(4000); expect(s.ms).toBeLessThanOrEqual(6000); }
      }
      expect(scenes.map((s) => speechOf(s, lang)).join(' '), where).not.toMatch(/Freeze|пропус|посещаем|Reject|заблок|топ-|%|рейтинг/i);
    }
  });
  it('TA-2023 получает все восемь сцен с числами кабинета', () => {
    const d = dash('TA-2023'), s = scenesOf(storyOf(d), 'ru');
    expect(s.find((x) => x.id === 'awards')).toMatchObject({ count: 12 });
    expect(s.find((x) => x.id === 'workshops')).toMatchObject({ count: 1, names: ['Game Development Level 1'] });
    expect(s.find((x) => x.id === 'goal')).toMatchObject({ done: 2, total: 3, title: 'Generative AI Level 1' });
    expect(s.at(-1)!.title).toBe(MOTTO);
  });
  it('новичок получает историю начала, Participated не считается пройденным', () => {
    const beginner = scenesOf(storyOf(dash('TA-2012')), 'ru');
    expect(beginner[0]!.title).toBe('Начало пути');
    expect(beginner.some((s) => s.id === 'workshops')).toBe(false);
    expect(scenesOf(storyOf(dash('TA-2046')), 'ru').some((s) => s.id === 'workshops')).toBe(false);
    const empty = storyOf({ ...dash('TA-2012'), activities: [], onboarding: { triedSkills: [], total: 11 } });
    expect(scenesOf(empty, 'ru').map((s) => s.id)).toEqual(['hello', 'now', 'goal', 'finale']);
  });
  it('лучшая неделя: пересчёт по датам, одной награды мало', () => {
    for (const d of people) {
      const b = storyOf(d).bestWeek, by = new Map<string, number>();
      for (const a of d.activities) if (a.awardedOn) by.set(mondayOf(a.awardedOn), (by.get(mondayOf(a.awardedOn)) ?? 0) + 1);
      const max = Math.max(0, ...by.values());
      if (max < 2) expect(b, d.learner.id).toBeNull(); else { expect(b!.titles).toHaveLength(max); expect(b!.tie).toBe([...by.values()].filter((x) => x === max).length > 1); }
    }
    expect(bestWeekOf([{ title: 'a', skill: null, date: null, week: '2026-11-02' }])).toBeNull();
  });
});

describe('паспорт', () => {
  it('содержит только разрешённые поля', () => {
    for (const d of people) {
      const p = passportOf(storyOf(d)), json = JSON.stringify(p);
      expect(Object.keys(p).sort()).toEqual(['accepted', 'acceptedSince', 'asOf', 'beginner', 'completed', 'completedCount', 'name', 'skills']);
      expect(json).not.toContain(d.learner.id);
      expect(json).not.toMatch(/Freeze|percent|absent|status/);
      expect(json).not.toContain(d.learner.coach);
      for (const a of d.activities) for (const x of a.attempts) if (x.status !== 'Award' && x.feedback) expect(json).not.toContain(x.feedback);
      for (const f of [...d.friends, ...d.requests]) if (`${f.firstName} ${f.lastName}` !== p.name) expect(json).not.toContain(`${f.firstName} ${f.lastName}`);
    }
  });
  it('нуля на лицевой стороне нет', () => {
    expect(highlightOf(passportOf(storyOf(dash('TA-2023'))), 'ru')).toEqual({ value: 1, label: 'пройденный воркшоп' });
    expect(highlightOf(passportOf(storyOf(dash('TA-2046'))), 'ru')).toMatchObject({ value: 10 });
    expect(highlightOf(passportOf(storyOf({ ...dash('TA-2012'), activities: [] })), 'ru')).toBeNull();
  });
  it('знак у всех 60 разный и собран из данных', () => {
    expect(new Set(people.map((d) => seedOf(`${d.learner.firstName} ${d.learner.lastName}`))).size).toBe(60);
    const e = emblemOf(storyOf(dash('TA-2023')));
    expect([e.rays.length, e.dots.length, e.rings]).toEqual([4, 12, 1]);
  });
});

describe('вселенная', () => {
  it('направление воркшопа по названию совпадает с данными', () => { for (const w of study.workshops) expect(LOOKS[skillOfTitle(w.title)!], w.title).toBeTruthy(); for (const d of people) for (const h of d.history) expect(skillOfTitle(h.title)).toBe(h.skill.id); });
  it('награды и воркшопы разложены по планетам без потерь', () => {
    for (const d of people) {
      const s = storyOf(d), w = worldsOf(s), shown = w.flatMap((x) => x.awards ?? []).length;
      expect(new Set(w.map((x) => x.skill.id)).size).toBe(w.length);
      expect(w.flatMap((x) => x.workshops)).toHaveLength(s.workshops.length);
      expect(shown).toBe(s.awards.filter((a) => w.some((x) => x.skill.id === a.skill)).length);
    }
  });
  it('в панели планеты нет процентов освоения, у родителя нет разбивки наград', () => {
    const s = storyOf(dash('TA-2023')), out = renderToStaticMarkup(<WorldPanel world={worldsOf(s).find((w) => w.skill.id === 'genai')!} language="ru" onClose={() => {}} />);
    expect(out).toContain('Обязательные задания: 2 из 3');
    expect(out).not.toContain('%');
    expect(worldsOf(storyOfSummary(buildParentSummary(dash('TA-2023'), only('progress')))!).every((w) => w.awards === null)).toBe(true);
  });
});

describe('права родителя', () => {
  it('без «Успехов» нет фильма, паспорта и вселенной, а с ними нет ничего лишнего', () => {
    for (const d of people) {
      const none = dataOfSummary(buildParentSummary(d, only('schedule', 'coach'))), a = dataOfSummary(buildParentSummary(d, only('attendance'))), p = dataOfSummary(buildParentSummary(d, only('progress')));
      expect(['film', 'passport', 'universe', 'sim', 'time'].filter((f) => allowed(none, f as 'film'))).toEqual([]);
      expect([a.story, p.sim?.attendance ?? null]).toEqual([null, null]);
      const json = JSON.stringify([p, a]);
      for (const secret of [d.learner.id, d.learner.coach, d.learner.joinedDate]) expect(json).not.toContain(secret);
      for (const x of d.activities) for (const q of x.attempts) if (q.feedback) expect(json).not.toContain(q.feedback);
      expect(JSON.stringify(p)).not.toMatch(/"visits"|Freeze/);
    }
  });
  it('раздел рисует только доступные входы, на обоих языках', () => {
    const html = (x: ShareSections, lang: 'ru' | 'kk' = 'ru') => renderToStaticMarkup(<Hub data={dataOfSummary(buildParentSummary(dash('TA-2023'), x))} language={lang} />);
    expect(html(only('attendance'))).not.toMatch(/Паспорт|Вселенная|Посмотреть/);
    expect(html(only('progress'))).not.toMatch(/>86<|12 из 14|Посещаемость/);
    expect(html(only('progress', 'attendance'), 'kk')).toMatch(/Уақыт машинасы/);
    expect(html(only('progress', 'attendance'), 'kk')).not.toMatch(/Машина|Вселенная|Посмотреть|Готовность/);
  });
  it('основной экран по-прежнему начинается с доступа для родителей', () => {
    const out = renderToStaticMarkup(<FamilyScreen dashboard={dash('TA-2023')} language="ru" onNavigate={() => {}} />);
    expect(out).toContain('Создать ссылку');
    expect(out).toContain('Моя вселенная');
    expect(allowed(dataOf(dash('TA-2023')), 'film')).toBe(true);
  });
});
