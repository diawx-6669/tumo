/* Временная оболочка стартера: вход и два подключаемых модуля. Настоящие экраны делает Claude №1. */
import { useEffect, useState, type FormEvent } from 'react';
import type { Language, Me, NavTarget } from '@shared/contracts';
import { api, ApiFail } from './api';
import { AssistantPanel, RejectHelp } from './assistant';
import { FamilyScreen, ParentApp } from './family';
import { describeAction, errorText, LangContext, makeT } from './i18n';
import { Button, Note, Toasts, toast } from './ui';

export function App() {
  const [lang, setLang] = useState<Language>('ru');
  const t = makeT(lang);
  const [me, setMe] = useState<Me | null>(null);
  const [tab, setTab] = useState<'family' | 'assistant' | 'reject'>('family');
  const [error, setError] = useState('');
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => { if (location.pathname !== '/family') api.me().then(setMe, () => {}); }, []);
  const onNavigate = (target: NavTarget) => toast(`onNavigate ${JSON.stringify(target)}`);

  let view;
  if (location.pathname === '/family') view = <ParentApp token={location.hash.slice(1) || null} language={lang} onLanguage={setLang} />;
  else if (!me) {
    const submit = async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      try { setMe(await api.login(String(f.get('u')), String(f.get('p')))); } catch (x) { setError(errorText(x as ApiFail, lang)); }
    };
    view = (
      <form className="card stack" onSubmit={submit}>
        <h1>TUMO Qadam</h1>
        <label className="field"><span>{t('Логин', 'Логин')}</span><input className="input" name="u" autoComplete="username" /></label>
        <label className="field"><span>{t('Пароль', 'Құпиясөз')}</span><input className="input" name="p" type="password" autoComplete="current-password" /></label>
        {error && <Note tone="bad" role="alert">{error}</Note>}
        <Button type="submit" variant="main" wide>{t('Войти', 'Кіру')}</Button>
      </form>
    );
  } else {
    const d = me.dashboard;
    const rejected = d.activities.find((a) => a.state === 'blocked' || a.state === 'rework');
    view = (
      <div className="stack">
        <div className="row row--between"><b>{d.learner.firstName} {d.learner.lastName}</b>
          <span className="row"><Button onClick={() => setLang(lang === 'ru' ? 'kk' : 'ru')}>{lang === 'ru' ? 'Қаз' : 'Рус'}</Button><Button icon="logout" onClick={() => api.logout().then(() => setMe(null))}>{t('Выйти', 'Шығу')}</Button></span></div>
        <p className="muted">{describeAction(d.nextAction, lang).title}</p>
        <div className="tabs">{(['family', 'assistant', 'reject'] as const).map((x) => <button key={x} aria-pressed={tab === x} onClick={() => setTab(x)}>{x}</button>)}</div>
        {tab === 'family' && <FamilyScreen dashboard={d} language={lang} onNavigate={onNavigate} />}
        {tab === 'assistant' && <AssistantPanel dashboard={d} language={lang} onNavigate={onNavigate} />}
        {tab === 'reject' && (rejected ? <RejectHelp dashboard={d} activity={rejected} language={lang} /> : <p>Нет Reject. Войди как arman (TA-2041).</p>)}
      </div>
    );
  }
  return <LangContext.Provider value={lang}><main style={{ maxWidth: 860, margin: '0 auto', padding: 16 }}>{view}</main><Toasts /></LangContext.Provider>;
}
