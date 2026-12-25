import { useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import type { Language } from '@shared/contracts';
import { AppContext, useApp, type AppState } from './context';
import { useT } from './i18n';
import type { Screen } from './nav';
import { FindButton } from './next/FindButton';
import { morph, pause } from './show/motion';
import { Fallback } from './StairView';
import { Icon, iconMask, Note, type IconName } from './ui';
import './show/show.css';

export const Brand = () => (
  <span className="brand"><svg viewBox="0 0 64 64" width="34" height="34" aria-hidden="true"><path d="M12 50h13V38h13V26h13V14" fill="none" stroke="var(--accent)" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" /></svg><span className="sign">TUMO Qadam</span></span>
);
export const LangSwitch = ({ lang, setLang }: { lang: Language; setLang: (l: Language) => void }) => (
  <div className="lang" role="group" aria-label="Тіл / Язык">
    <button type="button" aria-pressed={lang === 'kk'} onClick={() => setLang('kk')} lang="kk">Қаз</button>
    <button type="button" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')} lang="ru">Рус</button>
  </div>
);

/** Вместо раздела, который упал: остальное приложение продолжает работать */
export const Broken = () => { const t = useT(); return <Note tone="bad" role="alert">{t('Раздел не открылся. Поможет перезагрузка страницы.', 'Бөлім ашылмады. Бетті қайта жүктеу көмектеседі.')}</Note>; };

type Item = { screen: Screen; icon: IconName; ru: string; kk: string };
export const NAV: Item[] = [
  { screen: 'today', icon: 'today', ru: 'Сегодня', kk: 'Бүгін' },
  { screen: 'path', icon: 'path', ru: 'Путь', kk: 'Жолым' },
  { screen: 'schedule', icon: 'calendar', ru: 'Расписание', kk: 'Кесте' },
  { screen: 'family', icon: 'family', ru: 'Семья', kk: 'Отбасы' },
  { screen: 'map', icon: 'map', ru: 'Карта центра', kk: 'Орталық картасы' },
  { screen: 'attendance', icon: 'chart', ru: 'Посещаемость', kk: 'Қатысу' },
  { screen: 'friends', icon: 'users', ru: 'Друзья', kk: 'Достар' },
  { screen: 'assistant', icon: 'chat', ru: 'Быстрые ответы', kk: 'Жылдам жауаптар' },
  { screen: 'profile', icon: 'user', ru: 'Профиль и защита', kk: 'Профиль және қорғау' },
];
export const MORE = NAV.slice(4);

export function Shell({ screen, children }: { screen: Screen; children: ReactNode }) {
  const app = useApp();
  const { t, lang, setLang, logout, me } = app;
  const arrived = useRef<(() => void) | null>(null);
  useLayoutEffect(() => { arrived.current?.(); arrived.current = null; }, [screen]);
  /** Переход между разделами: значок из меню летит к заголовку, линия едет на новое место */
  const go: AppState['go'] = (to, replace) => {
    const next = typeof to === 'string' ? to : to.screen;
    if (next === screen) { app.go(to, replace); return; }
    const icon = [...document.querySelectorAll<SVGElement>(`[data-nav="${next}"] .icon`)].find((x) => x.getBoundingClientRect().width > 0);
    morph('screen', async () => {
      icon?.style.removeProperty('view-transition-name');
      document.documentElement.dataset.vtTo = '';
      await Promise.race([new Promise<void>((r) => { arrived.current = r; app.go(to, replace); }), pause(500)]);
      await pause(20); // прокрутка наверх и фокус из App
    }, () => { delete document.documentElement.dataset.vtTo; icon?.style.setProperty('view-transition-name', 'section-icon'); });
  };
  const inner = useMemo(() => ({ ...app, go }), [app, screen]); // eslint-disable-line react-hooks/exhaustive-deps
  const mark = NAV.find((i) => i.screen === screen)?.icon ?? 'more';
  const link = (i: Item, label = t(i.ru, i.kk)) => (
    <a key={i.screen} data-nav={i.screen} href={`#/${i.screen}`} aria-current={screen === i.screen ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(i.screen); }}><Icon name={i.icon} /><span>{label}</span>{i.screen === 'profile' && !!me.alerts && <span className="alertdot"><span className="vh">{t('Есть события безопасности', 'Қауіпсіздік оқиғалары бар')}</span></span>}</a>
  );
  const inMore = MORE.some((i) => i.screen === screen) || screen === 'more';
  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>{t('К содержанию', 'Мазмұнға өту')}</a>
      <aside className="side on-ink no-print">
        <Brand />
        <FindButton />
        <nav aria-label={t('Разделы', 'Бөлімдер')}>{NAV.map((i) => link(i))}</nav>
        <div className="side__foot">
          <LangSwitch lang={lang} setLang={setLang} />
          <button type="button" className="side__out" onClick={logout}><Icon name="logout" />{t('Выйти', 'Шығу')}<span className="vh"> {me.dashboard.learner.firstName}</span></button>
        </div>
      </aside>
      <header className="top on-ink no-print"><Brand /><LangSwitch lang={lang} setLang={setLang} /></header>
      <main id="main" tabIndex={-1} className="page" style={{ '--mark': iconMask(mark) } as CSSProperties}><AppContext.Provider value={inner}><Fallback key={screen} fallback={<Broken />}>{children}</Fallback></AppContext.Provider></main>
      <nav className="tabbar on-ink no-print" aria-label={t('Разделы', 'Бөлімдер')}>
        {NAV.slice(0, 4).map((i) => link(i))}
        <a href="#/more" data-nav="more" aria-current={inMore ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go('more'); }}><Icon name="more" /><span>{t('Ещё', 'Тағы')}</span></a>
      </nav>
    </div>
  );
}
