import { describe, expect, it } from 'vitest';
import { GoScreen } from '../../client/next/GoScreen';
import { describeAction } from '../../client/i18n';
import { dash, LANGS, STUDENTS } from '../life/all';
import { BROKEN, close, show } from './kit';

describe('иду в TUMO', () => {
  it('время, кабинет, дорога и одно дело у всех 60', () => {
    for (const id of STUDENTS) for (const lang of LANGS) {
      const d = dash(id), s = d.nextSession!, out = show(d, lang, <GoScreen onClose={close} />);
      expect(out).toContain(s.start);
      expect(out).toContain(describeAction(d.nextAction, lang).title);
      expect(out).not.toMatch(BROKEN);
      expect(out.includes('next-go__warn')).toBe(!s.confirmed);
    }
  });
  it('без схемы и без занятия честно', () => {
    const d = dash('TA-2023');
    expect(show(d, 'ru', <GoScreen onClose={close} />, null)).toContain('Как пройти: нет данных');
    expect(show({ ...d, nextSession: null }, 'ru', <GoScreen onClose={close} />)).toContain('Ближайших занятий в данных нет');
  });
});
