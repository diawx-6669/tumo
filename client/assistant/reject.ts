import type { Activity, Dashboard, Language } from '@shared/contracts';
import { fmtDate, makeT } from '../i18n';

const AGAIN = 'Уже лучше, но замечание осталось.';
/** Текст замечания без вводной фразы повтора */
export const core = (feedback: string) => feedback.replace(AGAIN, '').trim();
export const isRepeated = (a: Activity) => {
  const r = a.attempts.filter((t) => t.status === 'Reject' && t.feedback).map((t) => core(t.feedback!));
  return r.length > 1 && r.at(-1) === r.at(-2);
};
/** Шаги — это предложения самого замечания, от себя ничего не добавляем */
export const stepsFrom = (feedback: string): string[] => {
  // без lookbehind: Safari до 16.4 его не понимает и не запустил бы весь файл
  const parts = core(feedback).split(/([.!?])\s+(?=[А-ЯA-ZЁ«])/);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i += 2) out.push(`${parts[i]}${parts[i + 1] ?? ''}`.trim());
  return out.filter(Boolean);
};

export const draftFor = (d: Dashboard, a: Activity, lang: Language): string => {
  const t = makeT(lang);
  const fb = a.attempts.at(-1)?.feedback ?? '';
  const dates = a.attempts.map((x) => fmtDate(x.date, lang)).join(', ');
  const ask = a.state === 'blocked'
    ? t('Активность заблокировалась после трёх Reject. Подскажите, пожалуйста, что показать, чтобы её открыли, и можно ли разобрать работу на занятии?', 'Тапсырма үш Reject-тен кейін бұғатталды. Оны ашу үшін не көрсетуім керек және жұмысты сабақта талдауға бола ма?')
    : t('Хочу убедиться, что правильно понимаю замечание. Посмотрите, пожалуйста, мою правку перед новой попыткой?', 'Ескертуді дұрыс түсінгеніме көз жеткізгім келеді. Жаңа әрекет алдында түзетуімді қарап бере аласыз ба?');
  return [t(`Здравствуйте, ${d.learner.coach}!`, `Сәлеметсіз бе, ${d.learner.coach}!`), t(`Это ${d.learner.firstName} ${d.learner.lastName}. Пишу про активность «${a.title}». Попытки: ${dates}.`, `Бұл ${d.learner.firstName} ${d.learner.lastName}. «${a.title}» тапсырмасы туралы жазып отырмын. Әрекеттер: ${dates}.`), t(`Последнее замечание: «${fb}»`, `Соңғы ескерту: «${fb}»`), ask, t('Спасибо!', 'Рақмет!')].join('\n\n');
};
