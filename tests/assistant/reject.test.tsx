import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AssistantPanel, RejectHelp } from '../../client/assistant';
import { answer } from '../../client/assistant/answer';
import { Reply } from '../../client/assistant/AssistantPanel';
import { draftFor, essence, rejects, repeatedIn, steps } from '../../client/assistant/feedback';
import type { Dashboard } from '../../shared/contracts';
import { AS_OF, loadData } from '../../server/data';
import { buildDashboard } from '../../server/domain';

const dash = (id: string): Dashboard => JSON.parse(readFileSync(`fixtures/${id}.dashboard.json`, 'utf8'));
const { study } = loadData('data');
const act = (d: Dashboard, id: string) => d.activities.find((a) => a.id === id)!;
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const html = (d: Dashboard, id: string, language: 'ru' | 'kk' = 'ru') => unescape(renderToStaticMarkup(<RejectHelp dashboard={d} activity={act(d, id)} language={language} />));

describe('разбор замечания', () => {
  it('шаги складываются обратно в исходный текст, ничего не добавлено — на всех 184 Reject', () => {
    const all = study.attempts.filter((a) => a.status === 'Reject').map((a) => a.feedback!);
    expect(all).toHaveLength(184);
    for (const f of all) { const s = steps(f); expect(s.join(' ')).toBe(essence(f)); expect(s.length).toBeGreaterThanOrEqual(1); }
  });
  it('не режет дроби, методы и сокращения', () => {
    expect(steps('Звук прыжка длится 3 секунды, для игры нужно до 0,5 секунды. Обрежь и добавь затухание.')).toHaveLength(2);
    expect(steps('Словарь собран, но поиск по ключу не обрабатывает отсутствующее имя. Используй .get() и выведи «не найдено».')).toHaveLength(2);
    expect(steps('Уже лучше, но замечание осталось. Темп плавает. Включи метроном.')).toEqual(['Темп плавает.', 'Включи метроном.']);
  });
  it('повтор отмечен только там, где суть совпала', () => {
    const d = dash('TA-2041'), a = act(d, 'MUS-02');
    expect(a.attempts.map((x) => x.status)).toEqual(['Reject', 'Reject', 'Reject']);
    expect(repeatedIn(a).size).toBeGreaterThan(0);
    expect(repeatedIn(a).has(1)).toBe(false);
    expect(repeatedIn(act(dash('TA-2023'), 'GENAI-04')).size).toBe(0);
  });
  it('blocked: правило, дословная история, черновик, без отправки', () => {
    const d = dash('TA-2041'), out = html(d, 'MUS-02');
    for (const x of ['трёх Reject', 'только центр', 'Это замечание повторилось', 'Скопировать', 'там, где вы обычно общаетесь']) expect(out).toContain(x);
    for (const r of rejects(act(d, 'MUS-02'))) expect(out).toContain(r.feedback);
    expect(out).not.toMatch(/>Отправить/);
  });
  it('черновик содержит коуча, активность, даты и последнее замечание на обоих языках', () => {
    for (const l of study.learners) {
      const d = buildDashboard(study, l.id, AS_OF);
      for (const a of d.activities.filter((x) => x.state === 'rework' || x.state === 'blocked')) for (const lang of ['ru', 'kk'] as const) {
        const s = draftFor(d, a, lang);
        for (const x of [d.learner.coach, a.title, a.attempts.at(-1)!.feedback!]) expect(s).toContain(x);
        for (const x of a.attempts) expect(s).toContain(String(Number(x.date.slice(8))));
        expect(s).not.toMatch(/undefined|null/);
      }
    }
  });
  it('pending и done не предлагают исправлять и писать коучу', () => {
    const d = dash('TA-2041');
    const pending = html(d, 'FILM-15'), done = html(d, d.activities.find((a) => a.state === 'done')!.id);
    expect(pending).toContain('Повторно сдавать не нужно');
    expect(done).toContain('Исправлять ничего не нужно');
    for (const x of [pending, done]) { expect(x).not.toContain('Что сделать'); expect(x).not.toContain('<textarea'); }
  });
  it('рисуется на казахском без русских подписей', () => {
    const out = html(dash('TA-2041'), 'MUS-02', 'kk');
    for (const x of ['Не істеу керек', 'Әрекеттер тарихы', 'Көшіру']) expect(out).toContain(x);
    expect(out).not.toMatch(/Что сделать|История попыток|Скопировать/);
  });
});

describe('панель', () => {
  it('называется быстрыми ответами и не выдаёт себя за ИИ', () => {
    const out = renderToStaticMarkup(<AssistantPanel dashboard={dash('TA-2046')} language="ru" onNavigate={() => {}} />);
    expect(out).toContain('Быстрые ответы');
    expect(out).toContain('Почему Freeze?');
    expect(out).toContain('aria-live="polite"');
    expect(out).not.toMatch(/ИИ|нейросет|робот/i);
  });
  it('на непонятный вопрос одна строка и темы', () => {
    const entry = { id: 1, question: 'погода', language: 'ru' as const, reply: answer('погода', dash('TA-2018'), 'ru') };
    const out = renderToStaticMarkup(<Reply entry={entry} topics={['а', 'б', 'в', 'г']} onAsk={() => {}} onNavigate={() => {}} />);
    expect(out).toContain('Такого ответа здесь нет');
    expect(out.match(/<button/g)).toHaveLength(4);
    expect(out).not.toContain('Как посчитано');
  });
});
