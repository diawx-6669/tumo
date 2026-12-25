import { describe, expect, it } from 'vitest';
import { Coach, coachText } from '../../client/next/Coach';
import { dash } from '../life/all';
import { BROKEN, close, show } from './kit';

describe('вопросы коучу', () => {
  it('одно сообщение с номерами, коучем и подписью', () => {
    const d = dash('TA-2041');
    expect(coachText(d, ['Первый?', 'Второй?'], 'ru')).toBe(`Здравствуйте, ${d.learner.coach}!\nМои вопросы к встрече:\n1. Первый?\n2. Второй?\n${d.learner.firstName} ${d.learner.lastName}`);
    expect(coachText(d, ['Бір?'], 'kk')).toContain('1. Бір?');
  });
  it('пустой список говорит, что вопросов нет', () => { const out = show(dash('TA-2012'), 'ru', <Coach onClose={close} />); expect(out).toContain('Вопросов пока нет'); expect(out).not.toMatch(BROKEN); });
});
