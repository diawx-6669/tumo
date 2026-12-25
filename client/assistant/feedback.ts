/* Разбор замечания без единого слова от себя: только деление исходного текста и поиск повторов */
import type { Activity, Attempt, Dashboard, Language } from '@shared/contracts';
import { makeT } from '../i18n';
import { fmtDateFull } from './answer';

const AGAIN = 'Уже лучше, но замечание осталось.';
/** Суть замечания без вводной фразы о повторе */
export const essence = (feedback: string) => (feedback.startsWith(AGAIN) ? feedback.slice(AGAIN.length) : feedback).trim();

/** По предложениям. Граница — знак конца, пробел и заглавная буква или цифра, поэтому «0,5», «.get()» и «i += 1» целы */
export const steps = (feedback: string): string[] =>
  essence(feedback).split(/(?<=[.!?])\s+(?=[«"]?[А-ЯЁӘҒҚҢӨҰҮҺІA-Z0-9])/).map((s) => s.trim()).filter(Boolean);

export const rejects = (a: Activity): (Attempt & { feedback: string })[] => a.attempts.filter((x): x is Attempt & { feedback: string } => x.status === 'Reject' && !!x.feedback);
/** Номера попыток, где замечание то же, что в одной из прошлых */
export const repeatedIn = (a: Activity): Set<number> => {
  const seen = new Set<string>(), out = new Set<number>();
  for (const r of rejects(a)) { const e = essence(r.feedback); if (seen.has(e)) out.add(r.n); seen.add(e); }
  return out;
};

export function draftFor(d: Dashboard, a: Activity, lang: Language): string {
  const t = makeT(lang), list = rejects(a), last = list.at(-1);
  const dates = a.attempts.map((x) => `${fmtDateFull(x.date, d.asOf, lang)} (${x.status})`).join(', ');
  return [
    t(`Здравствуйте, ${d.learner.coach}!`, `Сәлеметсіз бе, ${d.learner.coach}!`),
    '',
    t(`Пишу по активности «${a.title}». Попытки: ${dates}.`, `«${a.title}» тапсырмасы бойынша жазып отырмын. Әрекеттер: ${dates}.`),
    ...(last ? [t(`Последнее замечание: «${last.feedback}»`, `Соңғы ескерту: «${last.feedback}»`)] : []),
    a.state === 'blocked'
      ? t('После трёх Reject активность заблокирована. Помогите, пожалуйста, разобраться с замечанием и открыть её снова.', 'Үш Reject-тен кейін тапсырма бұғатталды. Ескертуді түсініп, оны қайта ашуға көмектесіңізші.')
      : t('Помогите, пожалуйста, понять, что именно нужно исправить.', 'Нақты нені түзету керегін түсінуге көмектесіңізші.'),
    '',
    `${d.learner.firstName} ${d.learner.lastName}`,
  ].join('\n');
}
