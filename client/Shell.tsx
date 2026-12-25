import type { ReactNode } from 'react';
import type { Language } from '@shared/contracts';
import { useApp } from './context';
import { useT } from './i18n';
import type { Screen } from './nav';
import { Fallback } from './StairView';
import { Icon, Note, type IconName } from './ui';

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
  const { t, lang, setLang, go, logout, me } = useApp();
  const link = (i: Item, label = t(i.ru, i.kk)) => (
    <a key={i.screen} href={`#/${i.screen}`} aria-current={screen === i.screen ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(i.screen); }}><Icon name={i.icon} /><span>{label}</span></a>
  );
  const inMore = MORE.some((i) => i.screen === screen) || screen === 'more';
  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>{t('К содержанию', 'Мазмұнға өту')}</a>
      <aside className="side on-ink no-print">
        <Brand />
        <nav aria-label={t('Разделы', 'Бөлімдер')}>{NAV.map((i) => link(i))}</nav>
        <div className="side__foot">
          <LangSwitch lang={lang} setLang={setLang} />
          <button type="button" className="side__out" onClick={logout}><Icon name="logout" />{t('Выйти', 'Шығу')}<span className="vh"> {me.dashboard.learner.firstName}</span></button>
        </div>
      </aside>
      <header className="top on-ink no-print"><Brand /><LangSwitch lang={lang} setLang={setLang} /></header>
      <main id="main" tabIndex={-1} className="page"><Fallback key={screen} fallback={<Broken />}>{children}</Fallback></main>
      <nav className="tabbar on-ink no-print" aria-label={t('Разделы', 'Бөлімдер')}>
        {NAV.slice(0, 4).map((i) => link(i))}
        <a href="#/more" aria-current={inMore ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go('more'); }}><Icon name="more" /><span>{t('Ещё', 'Тағы')}</span></a>
      </nav>
    </div>
  );
}
