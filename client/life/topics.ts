/* О чём поговорить дома: вопросы по шаблонам из открытых разделов. Ребёнка не оцениваем, упрёков нет */
import type { Language, ParentSummary } from '@shared/contracts';
import { fmtDay, fmtRange, makeT } from '../i18n';
import { defaultWeek, visitsText } from '../family/text';

export function homeTopics(s: ParentSummary, lang: Language): string[] {
  const t = makeT(lang), { progress: p, attendance: a, schedule } = s;
  const names = (list: string[]) => list.map((x) => `«${x}»`).join(', ');
  const warm: string[] = [];

  const awarded = s.weeks.find((w) => w.awards?.length);
  if (awarded) {
    const list = names(awarded.awards!), range = fmtRange(awarded.from, awarded.to, lang);
    warm.push(awarded.to >= s.asOf
      ? t(`На этой неделе приняли ${list}. Попросите показать, что получилось.`, `Осы аптада ${list} қабылданды. Не шыққанын көрсетуін сұраңыз.`)
      : t(`На неделе ${range} приняли ${list}. Попросите показать, что получилось.`, `${range} аптасында ${list} қабылданды. Не шыққанын көрсетуін сұраңыз.`));
  }
  if (p?.onboarding) warm.push(t(`Идёт онбординг: попробовано ${p.onboarding.tried} из ${p.onboarding.total} направлений. Спросите, что уже понравилось и что хочется попробовать дальше.`, `Онбординг жүріп жатыр: байқап көрген бағыттар ${p.onboarding.tried}/${p.onboarding.total}. Не ұнағанын және енді нені байқап көргісі келетінін сұраңыз.`));
  if (p?.current) warm.push(t(`Сейчас идёт воркшоп ${p.current.title}. Спросите, что на занятиях интереснее всего.`, `Қазір ${p.current.title} воркшопы жүріп жатыр. Сабақта ең қызығы не екенін сұраңыз.`));

  const from = defaultWeek(s), week = s.weeks.find((w) => w.from === from), v = week?.visits;
  const visits = week && v && v.counted > 0 ? t(`Посещения за ${fmtRange(week.from, week.to, lang)}: ${visitsText(v, lang)}.`, `${fmtRange(week.from, week.to, lang)} аралығында ${visitsText(v, lang)}.`) : '';
  const missed = !!v && v.attended < v.counted;
  if (visits && !missed) warm.push(`${visits} ${t('Скажите, что вы это заметили, и спросите, что запомнилось.', 'Мұны байқағаныңызды айтып, не есте қалғанын сұраңыз.')}`);
  if (p?.next && p.next.done === p.next.total) warm.push(t(`Впереди ${p.next.title}, всё обязательное уже принято. Спросите, чего хочется от этого воркшопа.`, `Алда ${p.next.title}, міндетті тапсырмалардың бәрі қабылданған. Бұл воркшоптан не күтетінін сұраңыз.`));

  // про трудное не больше одного вопроса
  const left = p?.next?.requirements.filter((r) => !r.done).map((r) => r.title) ?? [];
  const hard = a?.status === 'Freeze' ? t('Аккаунт сейчас приостановлен. Спросите, что помогло бы вернуться, и решите вместе, о чём узнать в центре.', 'Аккаунт қазір уақытша тоқтатылған. Қайта оралуға не көмектесетінін сұрап, орталықтан нені білу керегін бірге шешіңіз.')
    : a?.atRisk ? t('Последние 14 дней прийти в центр не получалось. Спросите, что мешало и чем вы можете помочь.', 'Соңғы 14 күнде орталыққа келудің реті болмады. Не кедергі болғанын және қалай көмектесе алатыныңызды сұраңыз.')
      : p?.next && left.length ? t(`До воркшопа ${p.next.title} ещё предстоит: ${names(left)}. Спросите, что там самое сложное и нужна ли помощь.`, `${p.next.title} воркшопына дейін әлі орындалатыны: ${names(left)}. Ең қиыны не екенін және көмек керек пе, соны сұраңыз.`)
        : visits && missed ? `${visits} ${t('Спросите, как прошли эти дни и чем вы можете помочь.', 'Бұл күндер қалай өткенін және қалай көмектесе алатыныңызды сұраңыз.')}` : null;

  const out = hard ? [...warm.slice(0, 2), hard] : warm.slice(0, 3);
  if (out.length > 1) return out;
  // данных мало: общий вопрос, без догадок
  const lesson = !hard && schedule?.upcoming[0];
  out.push(p?.skills.length ? t(`Направления сейчас: ${p.skills.map((k) => k.ru).join(', ')}. Спросите, какое ближе и почему.`, `Қазіргі бағыттары: ${p.skills.map((k) => k.kk).join(', ')}. Қайсысы жақын және неге екенін сұраңыз.`)
    : lesson ? t(`Ближайшее занятие: ${fmtDay(lesson.date, lang)}. После него спросите, что удалось сделать.`, `Жақын сабақ: ${fmtDay(lesson.date, lang)}. Содан кейін не істеп үлгергенін сұраңыз.`)
      : t('Попросите рассказать об одном деле в TUMO, которым хочется поделиться.', 'TUMO-дағы бөліскісі келетін бір ісі туралы айтып беруін сұраңыз.'));
  return out;
}
