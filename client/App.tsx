import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Center, Language, Me } from '@shared/contracts';
import { api, onSessionLost } from './api';
import { AssistantPanel } from './assistant';
import { AppContext, type AppState } from './context';
import { FamilyScreen, ParentApp } from './family';
import { LangContext, makeT } from './i18n';
import { buildReminder } from './reminder';
import { LargeText } from './life';
import { useRoute } from './nav';
import { NextLayer } from './next';
import { AttendanceScreen } from './screens/Attendance';
import { Friends } from './screens/Friends';
import { Login } from './screens/Login';
import { MapScreen } from './screens/Map';
import { Path } from './screens/Path';
import { More, Profile } from './screens/Profile';
import { Schedule } from './screens/Schedule';
import { Today } from './screens/Today';
import { Broken, Shell } from './Shell';
import { canRender3d, Fallback } from './StairView';
import { paint, readColor } from './theme';
import { Button, Toasts } from './ui';

const readLang = (): Language => {
  try { const v = localStorage.getItem('qadam-lang'); if (v === 'ru' || v === 'kk') return v; } catch { /* приватный режим */ }
  return navigator.language?.startsWith('kk') ? 'kk' : 'ru';
};

export function App() {
  const [lang, setLangState] = useState<Language>(readLang);
  const setLang = useCallback((l: Language) => { setLangState(l); try { localStorage.setItem('qadam-lang', l); } catch { /* приватный режим */ } }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const parent = location.pathname === '/family';
  const [token, setToken] = useState(() => location.hash.slice(1) || null);
  useEffect(() => { const on = () => setToken(location.hash.slice(1) || null); if (parent) addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, [parent]);
  return (
    <LangContext.Provider value={lang}>
      {parent ? (
        <main className="parent">
          <Fallback fallback={<Broken />}><ParentApp token={token} language={lang} onLanguage={setLang} /></Fallback>
          {token && <WeeklyReminder token={token} lang={lang} />}
        </main>
      ) : <Student lang={lang} setLang={setLang} />}
      <LargeText />
      <Toasts />
    </LangContext.Provider>
  );
}

/** Видно только рядом с открытой сводкой (см. .parent__remind). Доступ на устройстве живёт 12 часов, поэтому календарь хранит саму ссылку */
function WeeklyReminder({ token, lang }: { token: string; lang: Language }) {
  const t = makeT(lang);
  const save = async () => {
    const ends = (await api.parent.summary()).children.flatMap((c) => (c.ok ? [c.expiresAt] : [])).sort().at(-1);
    if (!ends) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([buildReminder(`${location.origin}/family#${token}`, ends, lang)], { type: 'text/calendar;charset=utf-8' }));
    a.download = 'tumo-qadam-week.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <div className="parent__remind no-print">
      <Button icon="calendar" onClick={() => save().catch(() => {})}>{t('Напоминать по воскресеньям', 'Жексенбі сайын еске салу')}</Button>
      <p className="small muted">{t('Каждое воскресенье в 18:00 календарь откроет эту сводку. В файле ваша личная ссылка, не пересылайте его.', 'Күнтізбе жексенбі сайын 18:00-де осы қорытындыны ашады. Файлда жеке сілтемеңіз бар, оны басқаға жібермеңіз.')}</p>
    </div>
  );
}

function Student({ lang, setLang }: { lang: Language; setLang: (l: Language) => void }) {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const [center, setCenter] = useState<Center | null>(null);
  const [notice, setNotice] = useState('');
  const { route, go } = useRoute();
  const t = useMemo(() => makeT(lang), [lang]);

  useEffect(() => { api.me().then(setMe, () => {}).finally(() => setReady(true)); }, []);
  const learnerId = me?.dashboard.learner.id;
  // до отрисовки 3D, и сбрасываем при выходе: чужой цвет не остаётся
  useLayoutEffect(() => { paint(learnerId ? readColor(learnerId) : null); return () => paint(null); }, [learnerId]);
  useEffect(() => {
    if (!learnerId) { setCenter(null); return; }
    api.center().then(setCenter, () => {});
    if (canRender3d) import('./three/Building').catch(() => {}); // карта понадобится почти наверняка, грузим заранее
  }, [learnerId]);
  // сессию закрыли на другом устройстве или она истекла: личные данные сразу убираем с экрана
  useEffect(() => {
    onSessionLost.handler = () => { setMe(null); setNotice(t('Сессия закончилась. Войди ещё раз.', 'Сессия аяқталды. Қайта кір.')); };
    const check = () => { if (document.visibilityState === 'visible' && learnerId) api.sessions().catch(() => {}); };
    document.addEventListener('visibilitychange', check);
    return () => { onSessionLost.handler = null; document.removeEventListener('visibilitychange', check); };
  }, [t, learnerId]);

  const screen = route.screen;
  const seen = useRef(screen);
  useEffect(() => { if (seen.current !== screen) { seen.current = screen; scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); } }, [screen]);

  if (!ready) return <div className="boot" role="status"><span className="vh">{t('Загружаем…', 'Жүктелуде…')}</span></div>;
  if (!me) return <Login lang={lang} setLang={setLang} notice={notice} onLogin={(m) => { setNotice(''); setMe(m); if (!location.hash) go('today', true); }} />;

  const app: AppState = {
    me, center, lang, t, go, setLang,
    reload: async () => setMe(await api.me()),
    logout: async () => { await api.logout().catch(() => {}); setMe(null); setNotice(''); history.replaceState(null, '', '/'); },
  };
  const d = me.dashboard;
  const body = {
    today: () => <Today />, path: () => <Path activityId={route.extra} />, schedule: () => <Schedule date={route.extra} />, map: () => <MapScreen roomId={route.extra} />,
    attendance: () => <AttendanceScreen focus={route.extra} />, friends: () => <Friends />, profile: () => <Profile />, more: () => <More />,
    family: () => <><h1 className="page__title">{t('Семья', 'Отбасы')}</h1><FamilyScreen dashboard={d} language={lang} onNavigate={go} /></>,
    assistant: () => <><h1 className="vh">{t('Быстрые ответы', 'Жылдам жауаптар')}</h1><AssistantPanel dashboard={d} language={lang} onNavigate={go} /></>,
  }[screen]();
  return <AppContext.Provider value={app}><Shell screen={screen}>{body}</Shell><NextLayer /></AppContext.Provider>;
}
