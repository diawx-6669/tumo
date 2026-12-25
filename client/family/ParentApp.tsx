import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ErrorCode, Language, ParentFamily } from '@shared/contracts';
import { api, ApiFail } from '../api';
import { errorText, fmtMoment, makeT } from '../i18n';
import { Button, Note } from '../ui';
import { ParentView } from './ParentView';
import { weeklyReminder } from './reminder';

export type ParentAppProps = { token: string | null; language: Language; onLanguage: (l: Language) => void };

export function ParentApp({ token, language: lang, onLanguage }: ParentAppProps) {
  const t = makeT(lang);
  const [family, setFamily] = useState<ParentFamily | null>(null);
  const [error, setError] = useState<ApiFail | null>(null);
  const [ref, setRef] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Эта ссылка закрыта, но в окне уже открыты другие дети */
  const [others, setOthers] = useState<ParentFamily | null>(null);

  const show = useCallback((f: ParentFamily, last = false) => { setFamily(f); setError(null); if (last) setRef(f.children.at(-1)?.ref ?? null); }, []);
  const open = useCallback(async (tk: string, pin?: string) => {
    setBusy(true);
    try { show(await api.parent.open(tk, pin), true); } catch (e) {
      setFamily(null);
      setError(e as ApiFail);
      api.parent.summary().then((f) => setOthers(f.children.some((c) => c.ok) ? f : null), () => {});
    } finally { setBusy(false); }
  }, [show]);
  useEffect(() => {
    if (token) void open(token);
    else api.parent.summary().then((f) => show(f), (e) => setError(e));
  }, [token, open, show]);
  // права и срок сервер проверяет при каждом чтении: отозванная ссылка гаснет на уже открытом экране
  const live = !!family;
  useEffect(() => {
    if (!live) return;
    const refresh = () => { if (document.visibilityState === 'visible') api.parent.summary().then((f) => show(f), (e) => {
      if ((e as ApiFail).code !== 'UNAUTHENTICATED') return; // нет связи: оставляем экран, попробуем через 5 секунд
      if (token) void open(token); else { setFamily(null); setError(e); }
    }); };
    const timer = setInterval(refresh, 5000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [live, show, token, open]);

  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const raw = String(new FormData(e.currentTarget).get('link')).trim();
    const next = raw.includes('#') ? raw.split('#').pop()! : raw;
    if (next) { e.currentTarget.reset(); location.hash = next; }
  };
  const kid = family?.children.find((c) => c.ref === ref) ?? family?.children.at(-1);
  const needPin = error && ['PIN_REQUIRED', 'PIN_INVALID'].includes(error.code);
  const AddForm = (
    <form className="card stack stack--s no-print" onSubmit={add}>
      <h2>{family ? t('Добавить ещё одного ребёнка', 'Тағы бір баланы қосу') : t('Открыть другую ссылку', 'Басқа сілтемені ашу')}</h2>
      <p className="small muted">{t('Каждый ребёнок разрешает доступ сам и отдельной ссылкой.', 'Әр бала рұқсатты өзі, бөлек сілтемемен береді.')}</p>
      <label className="field"><span>{t('Ссылка от ребёнка', 'Баладан келген сілтеме')}</span><input className="input" name="link" required autoComplete="off" /></label>
      <Button type="submit">{t('Открыть ссылку', 'Сілтемені ашу')}</Button>
    </form>
  );
  const closed = (code: ErrorCode) => (
    <div className="stack">
      <h1>{code === 'SHARE_NOT_FOUND' ? t('Ссылка не найдена', 'Сілтеме табылмады') : code === 'UNAUTHENTICATED' ? t('Откройте ссылку от ребёнка', 'Баладан келген сілтемені ашыңыз') : t('Доступ закрыт', 'Қолжетімділік жабық')}</h1>
      <Note tone="wait" icon="lock">{code === 'UNAUTHENTICATED' ? t('Эта страница показывает успехи только по личной ссылке. Пароль ребёнка не нужен.', 'Бұл бет жетістіктерді жеке сілтеме арқылы ғана көрсетеді. Баланың құпиясөзі керек емес.') : errorText({ code, retryAfterSec: error?.retryAfterSec }, lang)}</Note>
    </div>
  );

  return (
    <div className="fam-wrap">
      <header className="fam-top on-ink no-print">
        <b>{t('TUMO Qadam для семьи', 'TUMO Qadam отбасына')}</b>
        <div className="lang" role="group" aria-label="Тіл / Язык"><button type="button" lang="kk" aria-pressed={lang === 'kk'} onClick={() => onLanguage('kk')}>Қаз</button><button type="button" lang="ru" aria-pressed={lang === 'ru'} onClick={() => onLanguage('ru')}>Рус</button></div>
      </header>
      <main className="fam-body stack">
        {needPin ? (
          <form className="fam-gate card stack" onSubmit={(e) => { e.preventDefault(); void open(token!, String(new FormData(e.currentTarget).get('pin'))); }}>
            <h1>{t('Введите код', 'Кодты енгізіңіз')}</h1>
            <p>{t('Ребёнок защитил ссылку кодом из 4 цифр. Он сообщит его вам отдельно.', 'Бала сілтемені 4 таңбалы кодпен қорғады. Кодты сізге бөлек айтады.')}</p>
            <label className="field"><span className="vh">{t('Код', 'Код')}</span><input className="input fam-pin" name="pin" inputMode="numeric" pattern="\d{4}" maxLength={4} required autoComplete="one-time-code" autoFocus /></label>
            {error.code === 'PIN_INVALID' && <Note tone="bad" role="alert">{errorText(error, lang)}</Note>}
            <Button type="submit" variant="main" busy={busy}>{t('Открыть сводку', 'Қорытындыны ашу')}</Button>
          </form>
        ) : error ? <>{closed(error.code)}{others && <Button variant="main" onClick={() => { show(others); setOthers(null); }}>{t('Показать остальных детей', 'Басқа балаларды көрсету')}</Button>}{AddForm}</> : !family ? <p role="status">{t('Открываем сводку…', 'Қорытынды ашылуда…')}</p> : !kid ? <>{closed('UNAUTHENTICATED')}{AddForm}</> : (
          <>
            {family.children.length > 1 && <div className="fam-kids no-print" role="group" aria-label={t('Дети', 'Балалар')}>{family.children.map((c, i) => <button key={c.ref} type="button" aria-pressed={c === kid} onClick={() => setRef(c.ref)}>{c.ok ? c.summary.childName : t(`Ссылка ${i + 1} закрыта`, `${i + 1}-сілтеме жабық`)}</button>)}</div>}
            {kid.ok ? <><ParentView key={kid.ref} s={kid.summary} lang={lang} /><div className="row no-print"><Button icon="print" onClick={() => print()}>{t('Распечатать или сохранить в PDF', 'Басып шығару немесе PDF сақтау')}</Button>
              {token && <Button icon="calendar" onClick={() => weeklyReminder(kid.summary.childName, kid.expiresAt, lang)}>{t('Напоминать по воскресеньям', 'Жексенбі сайын еске салу')}</Button>}<span className="small muted">{t(`Ссылка действует до ${fmtMoment(kid.expiresAt, lang)}`, `Сілтеме ${fmtMoment(kid.expiresAt, lang)} дейін жарамды`)}</span></div></>
              : <>{closed(kid.reason)}<Button onClick={() => api.parent.forget(kid.ref).then((f) => show(f, true))}>{t('Убрать с этого экрана', 'Осы экраннан алып тастау')}</Button></>}
            {AddForm}
          </>
        )}
      </main>
    </div>
  );
}
