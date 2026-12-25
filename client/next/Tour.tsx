/* Экскурсия: сама открывает разделы и говорит одну фразу по настоящим данным. К вёрстке разделов не привязана */
import { useEffect, useRef, useState } from 'react';
import type { Dashboard, Language, NavTarget } from '@shared/contracts';
import { useApp } from '../context';
import { describeAction, fmtDay, fmtPair, makeT, placeLabel, plural, sessionTitle } from '../i18n';
import { Button } from '../ui';

export const TOUR_SECONDS = 90;
export type Stop = { to: NavTarget; title: string; text: string };
export function buildTour(d: Dashboard, lang: Language): Stop[] {
  const t = makeT(lang), s = d.nextSession, all = d.attendance.overall, n = d.activities.filter((a) => a.state === 'done').length, w = d.completedCount;
  return [
    { to: { screen: 'today' }, title: t('Сегодня', 'Бүгін'), text: t(`Здесь одно главное дело. Сейчас это: ${describeAction(d.nextAction, lang).title}.`, `Мұнда бір басты іс тұрады. Қазір ол: ${describeAction(d.nextAction, lang).title}.`) },
    { to: { screen: 'path' }, title: t('Путь', 'Жолым'), text: t(`Каждая ступень это твоя работа: ${n} ${plural(n, 'активность принята', 'активности принято', 'активностей принято')}, пройдено воркшопов: ${w}.`, `Әр баспалдақ сенің жұмысың: қабылданған тапсырма ${n}, аяқталған воркшоп ${w}.`) },
    { to: { screen: 'schedule' }, title: t('Расписание', 'Кесте'), text: s ? t(`Ближайшее занятие: ${fmtDay(s.date, lang)}, ${s.start}, ${sessionTitle(s, lang)}.`, `Жақын сабақ: ${fmtDay(s.date, lang)}, ${s.start}, ${sessionTitle(s, lang)}.`) : t('Ближайших занятий в данных нет.', 'Деректерде жақын сабақ жоқ.') },
    { to: s?.room ? { screen: 'map', roomId: s.room } : { screen: 'map' }, title: t('Карта центра', 'Орталық картасы'), text: s?.room ? t(`Тебе сюда: ${placeLabel(s.room, s.floor, lang)}.`, `Саған осында: ${placeLabel(s.room, s.floor, lang)}.`) : t('Найди любой кабинет на схеме этажа.', 'Қабат сызбасынан кез келген кабинетті тап.') },
    { to: { screen: 'attendance' }, title: t('Посещаемость', 'Қатысу'), text: all.percent === null ? t('Отметок в журнале пока нет.', 'Журналда әзірге белгі жоқ.') : t(`В журнале ${all.percent}%: ${all.attended} из ${all.counted} занятий.`, `Журналда ${all.percent}%: ${all.counted} сабақтың ${all.attended}-іне қатыстың.`) },
    { to: { screen: 'family' }, title: t('Семья', 'Отбасы'), text: t(`Что увидят родители, решаешь ты, ${d.learner.firstName}. Замечаний, попыток и друзей в их сводке нет.`, `Ата-анаң нені көретінін өзің шешесің, ${d.learner.firstName}. Олардың қорытындысында ескерту, әрекет және достар жоқ.`) },
    { to: { screen: 'profile' }, title: t('Профиль', 'Профиль'), text: t(`Твой коуч: ${d.learner.coach}. Твоя пара: ${fmtPair(d.learner.pair, lang)}.`, `Коучың: ${d.learner.coach}. Сабақ уақытың: ${fmtPair(d.learner.pair, lang)}.`) },
  ];
}

export function Tour({ onClose }: { onClose: () => void }) {
  const { me, t, lang, go } = useApp();
  const stops = buildTour(me.dashboard, lang), last = stops.length - 1;
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const panel = useRef<HTMLElement>(null), next = useRef<HTMLButtonElement>(null), inside = useRef(true);
  const stop = stops[i]!;
  const step = (k: number) => { inside.current = !!panel.current?.contains(document.activeElement); setI(k); };
  useEffect(() => {
    go(stop.to);
    // раздел при открытии забирает фокус себе: возвращаем, если человек вёл экскурсию с клавиатуры
    const timer = window.setTimeout(() => { if (inside.current) next.current?.focus({ preventScroll: true }); }, 80);
    return () => window.clearTimeout(timer);
  }, [i]);
  useEffect(() => {
    if (paused || i === last) return;
    const timer = window.setTimeout(() => step(i + 1), (TOUR_SECONDS / stops.length) * 1000);
    return () => window.clearTimeout(timer);
  }, [i, paused, last]);
  return (
    <section ref={panel} className="next-tour on-ink no-print" aria-label={t('Экскурсия', 'Экскурсия')} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div aria-live="polite"><p className="small num">{t(`${i + 1} из ${stops.length}`, `${stops.length} ішінен ${i + 1}`)}</p><h2>{stop.title}</h2><p>{stop.text}</p></div>
      <div className="next-tour__nav">
        <Button variant="quiet" icon="left" disabled={i === 0} onClick={() => step(i - 1)}>{t('Назад', 'Артқа')}</Button>
        <button ref={next} type="button" className="btn btn--lime" onClick={() => (i === last ? onClose() : step(i + 1))}>{i === last ? t('Закончить', 'Аяқтау') : t('Дальше', 'Әрі қарай')}</button>
        {i !== last && <Button variant="quiet" onClick={() => setPaused(!paused)}>{paused ? t('Продолжить', 'Жалғастыру') : t('Пауза', 'Кідірту')}</Button>}
        {i !== last && <Button variant="quiet" icon="cross" onClick={onClose}>{t('Закончить', 'Аяқтау')}</Button>}
      </div>
    </section>
  );
}
