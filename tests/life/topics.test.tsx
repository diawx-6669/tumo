import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ShareSections } from '../../shared/contracts';
import { ParentLife } from '../../client/life';
import { homeTopics } from '../../client/life/topics';
import { buildParentSummary } from '../../server/domain';
import { clean, dash, LANGS, STUDENTS } from './all';

const SETS = Array.from({ length: 16 }, (_, n): ShareSections => ({ progress: !!(n & 1), attendance: !!(n & 2), schedule: !!(n & 4), coach: !!(n & 8) }));
const BLAME = /ленив|лентя|плох|должен|обязан|почему не|опять|снова|жалқау|нашар|неге келме/i;

describe('о чём поговорить дома', () => {
  it.each(STUDENTS)('%s: 16 наборов разделов, два языка, закрытое не просачивается', (id) => {
    const d = dash(id);
    for (const set of SETS) for (const lang of LANGS) {
      const s = buildParentSummary(d, set), list = homeTopics(s, lang), all = list.join('\n'), out = clean(renderToStaticMarkup(<ParentLife summary={s} language={lang} preview={false} />));
      expect(list.length).toBeGreaterThanOrEqual(1);
      expect(list.length).toBeLessThanOrEqual(3);
      expect(new Set(list).size).toBe(list.length);
      for (const x of list) { expect(x.trim()).not.toBe(''); expect(x).toMatch(/\.$/); }
      expect(out).not.toMatch(/undefined|null|NaN/);
      expect(all).not.toMatch(BLAME);
      const hidden = [
        ...(set.progress ? [] : [...d.activities.map((a) => a.title), ...d.history.map((h) => h.title), d.current?.title, d.next?.title, ...d.learner.skills.flatMap((k) => [k.ru, k.kk]), 'онбординг', 'Онбординг', 'Направлени', 'бағыт']),
        ...(set.attendance ? [] : ['осещени', 'приостановлен', '14 дней', 'тоқтатылған', '14 күн', 'рет келді']),
        ...(set.schedule ? [] : ['лижайшее занятие', 'ақын сабақ', d.learner.pair.start]),
        ...(set.coach ? [] : [d.learner.coach]),
        id, d.learner.lastName, 'Reject',
      ];
      for (const x of hidden) if (x) expect(out, JSON.stringify(set)).not.toContain(x);
    }
  });
  it('TA-2023: принятая активность названа вместе с настоящей неделей', () => {
    const list = homeTopics(buildParentSummary(dash('TA-2023'), SETS[15]!), 'ru');
    expect(list).toHaveLength(3);
    expect(list[0]).toMatch(/^На неделе .+ ноября приняли «.+»\. Попросите показать, что получилось\.$/);
    expect(list[1]).toContain('Programming Level 1');
    expect(list[2]).toContain('AI Ethics and Copyright');
  });
  it('«на этой неделе» только для текущей недели', () => {
    const s = buildParentSummary(dash('TA-2023'), SETS[1]!);
    s.weeks[0]!.awards = ['Image Generation'];
    expect(homeTopics(s, 'ru')[0]).toBe('На этой неделе приняли «Image Generation». Попросите показать, что получилось.');
  });
  it('риск и Freeze: вопрос о помощи, один на весь список', () => {
    expect(homeTopics(buildParentSummary(dash('TA-2005'), SETS[2]!), 'ru')[0]).toContain('чем вы можете помочь');
    expect(homeTopics(buildParentSummary(dash('TA-2046'), SETS[15]!), 'ru').filter((x) => x.includes('приостановлен'))).toHaveLength(1);
  });
  it('мало данных: один общий вопрос', () => {
    expect(homeTopics(buildParentSummary(dash('TA-2023'), SETS[8]!), 'ru')).toEqual(['Попросите рассказать об одном деле в TUMO, которым хочется поделиться.']);
  });
});
