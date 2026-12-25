import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Center, Language, Me } from '@shared/contracts';
import { api, onSessionLost } from './api';
import { AssistantPanel } from './assistant';
import { AppContext, type AppState } from './context';
import { FamilyScreen, ParentApp } from './family';
import { LangContext, makeT } from './i18n';
import { useRoute } from './nav';
import { AttendanceScreen } from './screens/Attendance';
import { Friends } from './screens/Friends';
import { Login } from './screens/Login';
import { MapScreen } from './screens/Map';
import { Path } from './screens/Path';
import { More, Profile } from './screens/Profile';
import { Schedule } from './screens/Schedule';
import { Today } from './screens/Today';
import { Shell } from './Shell';
import { canRender3d } from './StairView';
import { Toasts } from './ui';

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
      {parent ? <ParentApp key={token} token={token} language={lang} onLanguage={setLang} /> : <Student lang={lang} setLang={setLang} />}
      <Toasts />
    </LangContext.Provider>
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
  if (!me) return <Login lang={lang} setLang={setLang} notice={notice} onLogin={(m) => { setNotice(''); setMe(m); go('today', true); }} />;

  const app: AppState = {
    me, center, lang, t, go, setLang,
    reload: async () => setMe(await api.me()),
    logout: async () => { await api.logout().catch(() => {}); setMe(null); setNotice(''); history.replaceState(null, '', '/'); },
  };
  const d = me.dashboard;
  const body = {
    today: () => <Today />, path: () => <Path activityId={route.extra} />, schedule: () => <Schedule date={route.extra} />, map: () => <MapScreen roomId={route.extra} />,
    attendance: () => <AttendanceScreen focus={route.extra} />, friends: () => <Friends />, profile: () => <Profile />, more: () => <More />,
    family: () => <FamilyScreen dashboard={d} language={lang} onNavigate={go} />, assistant: () => <AssistantPanel dashboard={d} language={lang} onNavigate={go} />,
  }[screen]();
  return <AppContext.Provider value={app}><Shell screen={screen}>{body}</Shell></AppContext.Provider>;
}
