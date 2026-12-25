import { useEffect, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import type { Language, Me } from '@shared/contracts';
import { api, ApiFail } from '../api';
import { errorText, makeT } from '../i18n';
import { morph, pause } from '../show/motion';
import { StairView } from '../StairView';
import type { StairStep } from '../three/stairs';
import { Button, Icon, Note } from '../ui';
import { Brand, LangSwitch } from '../Shell';

const DEMO: StairStep[] = [...'dddddwdddddwdddddtt'].map((c, i) => ({ key: String(i), state: c === 'd' ? 'done' : c === 'w' ? 'workshop' : 'todo' }));

export function Login({ lang, setLang, onLogin, notice }: { lang: Language; setLang: (l: Language) => void; onLogin: (me: Me) => void; notice: string }) {
  const t = makeT(lang);
  const [error, setError] = useState<ApiFail | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const me = await api.login(String(f.get('username')).trim(), String(f.get('password')), f.has('remember'));
      // лестница со входа перетекает в лестницу «Сегодня»: даём новой сцене собраться до снимка
      morph('login', async () => { flushSync(() => onLogin(me)); scrollTo(0, 0); await pause(60); });
    } catch (x) {
      const fail = x instanceof ApiFail ? x : new ApiFail('INTERNAL');
      setError(fail);
      if (fail.retryAfterSec) setWait(fail.retryAfterSec);
      setBusy(false);
    }
  };
  const locked = error?.code === 'TOO_MANY_ATTEMPTS';
  const message = error && (locked ? (wait > 0 ? errorText({ code: error.code, retryAfterSec: wait }, lang) : t('Можно пробовать снова.', 'Қайта көруге болады.')) : errorText(error, lang));

  return (
    <div className="login on-ink">
      <div className="login__art"><StairView steps={DEMO} here={16} door={{ label: 'TUMO', open: false }} idle /></div>
      <header className="login__top"><Brand /><LangSwitch lang={lang} setLang={setLang} /></header>
      <main className="login__main">
        <h1>{t('Каждая сданная активность — ступень', 'Әр тапсырма — бір баспалдақ')}</h1>
        <p className="login__lead">{t('Твой путь в TUMO Astana: что пройдено, что дальше и где следующее занятие.', 'TUMO Astana-дағы жолың: не өттің, әрі қарай не күтеді және келесі сабақ қайда.')}</p>
        <form className="login__form" onSubmit={submit}>
          {notice && !error && <Note tone="wait">{notice}</Note>}
          <label className="field"><span>{t('Логин', 'Логин')}</span>
            <input className="input" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={t('имя.фамилия латиницей', 'аты.тегі латынша')} required aria-invalid={error?.code === 'INVALID_CREDENTIALS' || undefined} /></label>
          <label className="field"><span>{t('Пароль', 'Құпиясөз')}</span>
            <span className="login__pass"><input className="input" name="password" type={shown ? 'text' : 'password'} autoComplete="current-password" required aria-invalid={error?.code === 'INVALID_CREDENTIALS' || undefined} />
              <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown}><Icon name="eye" /><span className="vh">{t('Показать пароль', 'Құпиясөзді көрсету')}</span></button></span></label>
          <label className="remember"><input type="checkbox" name="remember" /><span>{t('Запомнить меня на 30 дней', 'Мені 30 күнге есте сақтау')}<small>{t('Только на своём устройстве, не в классе.', 'Тек өз құрылғыңда, сыныпта емес.')}</small></span></label>
          <div aria-live="polite">{message && <Note tone={locked && wait <= 0 ? 'ok' : 'bad'}>{message}</Note>}</div>
          <Button type="submit" variant="main" wide busy={busy} disabled={wait > 0}>{t('Войти', 'Кіру')}</Button>
        </form>
        <p className="small login__hint"><Icon name="family" />{t('Родителям пароль не нужен: попросите у ребёнка личную ссылку.', 'Ата-анаға құпиясөз керек емес: баладан жеке сілтеме сұраңыз.')}</p>
      </main>
    </div>
  );
}
