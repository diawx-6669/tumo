/* Отдельная страница /family. Пароль ребёнка не нужен: доступ даёт ссылка, права сервер проверяет при каждом запросе */
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { ErrorCode, Language, ParentEntry, ParentFamily } from '@shared/contracts';
import { api, ApiFail } from '../api';
import { fmtMoment, LangContext, makeT } from '../i18n';
import { Button, Dialog, Icon, Note, toast } from '../ui';
import { WhatsApp } from '../whatsapp/WhatsApp';
import { ParentView } from './ParentView';
import { hasStory, ParentStory } from './story/StoryHub';
import { closedView, extractToken, isClosed, parentError, PIN, type ClosedCode } from './text';

export type ParentAppProps = { token: string | null; language: Language; onLanguage: (l: Language) => void };

const POLL_MS = 5000;
const MAX_CHILDREN = 8;
type Problem = { code: ErrorCode; retryAfterSec?: number; attemptsLeft?: number };
type Gate =
  | { kind: 'loading' } | { kind: 'family' } | { kind: 'welcome'; ended: boolean }
  | { kind: 'pin'; token: string; error: Problem | null }
  | { kind: 'closed'; code: ClosedCode }
  | { kind: 'failed'; token: string | null; error: Problem };
const problemOf = (e: unknown): Problem => (e instanceof ApiFail ? e : { code: 'INTERNAL' });

export function ParentApp({ token, language, onLanguage }: ParentAppProps) {
  const t = makeT(language);
  const [gate, setGate] = useState<Gate>({ kind: 'loading' });
  const [children, setChildren] = useState<ParentEntry[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [notice, setNotice] = useState<ClosedCode | null>(null);
  const [offline, setOffline] = useState(false);
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<'summary' | 'story'>('summary');
  const [busy, setBusy] = useState(false);
  /** Номер последнего действия: ответ, начатый раньше него, уже не применяется */
  const turn = useRef(0);
  const acting = useRef(false);

  const accept = useCallback((f: ParentFamily, pickLast = false) => {
    setChildren(f.children);
    setNames((old) => ({ ...old, ...Object.fromEntries(f.children.flatMap((c) => (c.ok ? [[c.ref, c.summary.childName]] : []))) }));
    // выбор закрепляем сразу: если этого ребёнка закроют, экран скажет об этом, а не подменит его другим
    setPicked((old) => (pickLast ? f.children.at(-1) : f.children.find((c) => c.ref === old) ?? f.children.find((c) => c.ok) ?? f.children[0])?.ref ?? null);
    setOffline(false);
    setGate(f.children.length ? { kind: 'family' } : { kind: 'welcome', ended: false });
  }, []);
  const act = useCallback(async <R,>(work: () => Promise<R>): Promise<R> => {
    turn.current += 1;
    acting.current = true;
    setBusy(true);
    try { return await work(); } finally { turn.current += 1; acting.current = false; setBusy(false); }
  }, []);
  /** Адрес не остаётся в строке браузера, в истории и на распечатке. Дальше доступ держит cookie */
  const cleanAddress = () => { if (location.hash) history.replaceState(null, '', location.pathname); };
  const opened = useCallback((f: ParentFamily) => {
    cleanAddress();
    setNotice(null);
    accept(f, true);
  }, [accept]);

  const start = useCallback((link: string | null, pin?: string) => act(async () => {
    try {
      if (link) opened(await api.parent.open(link, pin));
      else accept(await api.parent.summary());
    } catch (e) {
      const p = problemOf(e);
      if (!link) return setGate(p.code === 'UNAUTHENTICATED' ? { kind: 'welcome', ended: false } : { kind: 'failed', token: null, error: p });
      if (p.code === 'PIN_REQUIRED') return setGate({ kind: 'pin', token: link, error: null });
      if (p.code === 'PIN_INVALID' || pin && !isClosed(p.code)) return setGate({ kind: 'pin', token: link, error: p });
      if (!isClosed(p.code)) return setGate({ kind: 'failed', token: link, error: p });
      // эта ссылка закрыта, но на устройстве могли остаться другие дети: их доступ от неё не зависит
      const rest = await api.parent.summary().catch(() => null);
      if (rest?.children.some((c) => c.ok)) { cleanAddress(); setNotice(p.code); accept(rest); } else { setChildren([]); setGate({ kind: 'closed', code: p.code }); }
    }
  }), [accept, act, opened]);

  const last = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    // оболочка может передать token заново при любой перерисовке, а после очистки адреса передаст null
    if (last.current === undefined || (token && token !== last.current)) { last.current = token; void start(token); }
  }, [token, start]);
  useEffect(() => {
    const onHash = () => { const link = location.hash.slice(1); if (link && !acting.current) { last.current = link; void start(link); } };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [start]);

  const live = gate.kind === 'family';
  useEffect(() => {
    if (!live) return;
    let stopped = false, asking = false, timer = 0;
    const tick = async () => {
      window.clearTimeout(timer);
      if (stopped) return;
      if (document.visibilityState === 'visible' && !acting.current && !asking) {
        asking = true;
        const mine = turn.current;
        try {
          const f = await api.parent.summary();
          if (!stopped && mine === turn.current) accept(f);
        } catch (e) {
          if (!stopped && mine === turn.current) {
            if (problemOf(e).code === 'UNAUTHENTICATED') { setChildren([]); setGate({ kind: 'welcome', ended: true }); } else setOffline(true);
          }
        }
        asking = false;
      }
      window.clearTimeout(timer);
      if (!stopped) timer = window.setTimeout(tick, POLL_MS);
    };
    const back = () => { if (document.visibilityState === 'visible') void tick(); };
    timer = window.setTimeout(tick, POLL_MS);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pageshow', back);
    return () => { stopped = true; window.clearTimeout(timer); document.removeEventListener('visibilitychange', back); window.removeEventListener('pageshow', back); };
  }, [live, accept]);

  const forget = (ref: string) => act(async () => {
    try { accept(await api.parent.forget(ref)); toast(t('Убрали с этого устройства', 'Бұл құрылғыдан алынды')); } catch (e) { toast(parentError(problemOf(e), language)); }
  });

  const child = children.find((c) => c.ref === picked) ?? children[0];
  const nameOf = (c: ParentEntry, i: number) => (c.ok ? c.summary.childName : names[c.ref] ?? t(`Ссылка ${i + 1}`, `${i + 1}-сілтеме`));

  return (
    <LangContext.Provider value={language}>
      <div className="fam-page">
        <div className="row row--between no-print">
          <span className="sign">TUMO Qadam</span>
          <div className="tabs fam-tabs" role="group" aria-label={t('Язык', 'Тіл')}>
            <button type="button" aria-pressed={language === 'ru'} lang="ru" onClick={() => onLanguage('ru')}>Русский</button>
            <button type="button" aria-pressed={language === 'kk'} lang="kk" onClick={() => onLanguage('kk')}>Қазақша</button>
          </div>
        </div>

        {gate.kind === 'loading' && <p role="status">{t('Открываем сводку…', 'Қорытынды ашылып жатыр…')}</p>}
        {gate.kind === 'failed' && (
          <div className="stack">
            <Note tone="bad" role="alert" title={t('Сводка не открылась', 'Қорытынды ашылмады')}>{parentError(gate.error, language)}</Note>
            <Button variant="main" icon="redo" busy={busy} onClick={() => start(gate.token)}>{t('Открыть ещё раз', 'Қайта ашу')}</Button>
          </div>
        )}
        {gate.kind === 'pin' && (
          <div className="card stack fam-gate">
            <div><h1>{t('Введите код', 'Кодты енгізіңіз')}</h1><p>{t('Ребёнок защитил ссылку кодом из 4 цифр. Спросите код у ребёнка.', 'Бала сілтемені 4 саннан тұратын кодпен қорғады. Кодты баладан сұраңыз.')}</p></div>
            <PinForm language={language} error={gate.error} busy={busy} onSubmit={(pin) => start(gate.token, pin)} />
          </div>
        )}
        {gate.kind === 'closed' && (
          <div className="stack fam-gate">
            <Closed code={gate.code} language={language} main />
            <LinkForm language={language} onOpened={opened} act={act} />
          </div>
        )}
        {gate.kind === 'welcome' && (
          <div className="stack fam-gate">
            <div>
              <h1>{t('Сводка для родителя', 'Ата-анаға арналған қорытынды')}</h1>
              <p>{gate.ended ? parentError({ code: 'UNAUTHENTICATED' }, language) : t('Откройте ссылку, которую прислал ребёнок, или вставьте её сюда. Пароль ребёнка не нужен.', 'Балаңыз жіберген сілтемені ашыңыз немесе осында қойыңыз. Баланың құпиясөзі керек емес.')}</p>
            </div>
            <LinkForm language={language} onOpened={opened} act={act} />
          </div>
        )}

        {gate.kind === 'family' && child && (
          <>
            {notice && <div className="no-print"><Note tone="wait" role="alert" title={closedView(notice, t).title}>{closedView(notice, t).next}</Note></div>}
            {offline && <div className="no-print"><Note tone="wait" role="status">{t('Связи с сервером нет, данные могли устареть. Пробуем снова.', 'Сервермен байланыс жоқ, деректер ескіруі мүмкін. Қайта қосылып жатырмыз.')}</Note></div>}
            <div className="row no-print">
              {children.length > 1 && (
                <div className="tabs fam-tabs" role="group" aria-label={t('Дети', 'Балалар')}>
                  {children.map((c, i) => <button type="button" key={c.ref} aria-pressed={c.ref === child.ref} onClick={() => setPicked(c.ref)}>{nameOf(c, i)}{!c.ok && <Icon name="lock" className="fam-tab-icon" />}{!c.ok && <span className="vh">{t(', доступ закрыт', ', қолжетімділік жабық')}</span>}</button>)}
                </div>
              )}
              {children.length < MAX_CHILDREN && <Button icon="plus" onClick={() => setAdding(true)}>{t('Добавить ребёнка', 'Бала қосу')}</Button>}
            </div>
            {child.ok ? (
              <>
                {hasStory(child.summary) && (
                  <div className="tabs fam-tabs no-print" role="group" aria-label={t('Раздел', 'Бөлім')}>
                    <button type="button" aria-pressed={tab === 'summary'} onClick={() => setTab('summary')}>{t('Сводка', 'Қорытынды')}</button>
                    <button type="button" aria-pressed={tab === 'story'} onClick={() => setTab('story')}>{t('История обучения', 'Оқу жолы')}</button>
                  </div>
                )}
                {tab === 'summary' && child.summary.weeks.length > 0 && !offline && (
                  <WhatsApp key={child.ref} childRef={child.ref} language={language} expires={child.expiresAt} />
                )}
                {tab === 'story' && hasStory(child.summary) ? <ParentStory key={child.ref} summary={child.summary} language={language} /> : <ParentView key={child.ref} summary={child.summary} language={language} />}
                <footer className="stack stack--s fam-foot no-print">
                  <p className="small muted">{t(`Доступ открыт до ${fmtMoment(child.expiresAt, language)}. Ребёнок может изменить его или закрыть раньше.`, `Қолжетімділік мерзімі: ${fmtMoment(child.expiresAt, language)}. Бала оны өзгерте алады немесе ертерек жаба алады.`)}</p>
                  <div className="row">
                    {tab === 'summary' && <Button icon="print" onClick={() => window.print()}>{t('Распечатать или сохранить в PDF', 'Басып шығару немесе PDF сақтау')}</Button>}
                    <Button variant="quiet" icon="logout" busy={busy} onClick={() => forget(child.ref)}>{t('Убрать с этого устройства', 'Бұл құрылғыдан алып тастау')}</Button>
                  </div>
                </footer>
              </>
            ) : (
              <div className="stack fam-gate">
                <Closed code={child.reason} language={language} main name={names[child.ref]} />
                <div className="row">
                  <Button icon="link" onClick={() => setAdding(true)}>{t('Вставить новую ссылку', 'Жаңа сілтемені қою')}</Button>
                  <Button variant="quiet" icon="trash" busy={busy} onClick={() => forget(child.ref)}>{t('Убрать из списка', 'Тізімнен алып тастау')}</Button>
                </div>
              </div>
            )}
            {adding && (
              <Dialog title={t('Открыть ещё одну ссылку', 'Тағы бір сілтемені ашу')} onClose={() => setAdding(false)}>
                <div className="stack">
                  <p>{t('Каждый ребёнок сам решает, что показать. Если одна ссылка закроется, остальные продолжат работать.', 'Нені көрсететінін әр бала өзі шешеді. Бір сілтеме жабылса, қалғандары жұмыс істей береді.')}</p>
                  <LinkForm language={language} act={act} onOpened={(f) => { opened(f); setAdding(false); }} />
                </div>
              </Dialog>
            )}
          </>
        )}
      </div>
    </LangContext.Provider>
  );
}

export function Closed({ code, language, main, name }: { code: ClosedCode; language: Language; main?: boolean; name?: string }) {
  const v = closedView(code, makeT(language));
  const H = main ? 'h1' : 'h2';
  return (
    <div className="card stack stack--s" role="alert">
      <Icon name={v.icon} className="fam-closed-icon" />
      {name && <p className="muted">{name}</p>}
      <H>{v.title}</H>
      <p>{v.what}</p>
      <p><b>{v.next}</b></p>
    </div>
  );
}

export function PinForm({ language, error, busy, onSubmit }: { language: Language; error: Problem | null; busy: boolean; onSubmit: (pin: string) => void }) {
  const t = makeT(language);
  const id = useId();
  const [pin, setPin] = useState('');
  const [short, setShort] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (error) { setPin(''); input.current?.focus(); } }, [error]);
  const problem = short ? t('В коде 4 цифры.', 'Код 4 саннан тұрады.') : error ? parentError(error, language) : '';
  const submit = (e: FormEvent) => { e.preventDefault(); if (busy) return; if (PIN.test(pin)) onSubmit(pin); else { setShort(true); input.current?.focus(); } };
  return (
    <form className="stack" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor={id}>{t('Код из 4 цифр', '4 саннан тұратын код')}</label>
        <input ref={input} id={id} className="input fam-pin num" inputMode="numeric" autoComplete="off" maxLength={4} autoFocus value={pin} aria-invalid={!!problem} aria-describedby={`${id}e`}
          onChange={(e) => { setPin(e.target.value.replace(/\D/g, '')); setShort(false); }} />
        <span id={`${id}e`} className="field__error" role="alert">{problem}</span>
      </div>
      <Button type="submit" variant="lime" wide busy={busy}>{t('Открыть сводку', 'Қорытындыны ашу')}</Button>
    </form>
  );
}

/** Поле для вставки ссылки. Код и причина отказа показываются здесь же, остальные дети на экране не пропадают */
function LinkForm({ language, onOpened, act }: { language: Language; onOpened: (f: ParentFamily) => void; act: <R>(work: () => Promise<R>) => Promise<R> }) {
  const t = makeT(language);
  const id = useId();
  const [text, setText] = useState('');
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [notLink, setNotLink] = useState(false);
  const [busy, setBusy] = useState(false);
  const open = async (token: string, pin?: string) => {
    setBusy(true);
    try { onOpened(await act(() => api.parent.open(token, pin))); } catch (e) {
      const p = problemOf(e);
      if (p.code === 'PIN_REQUIRED') { setLink(token); setError(null); } else { setError(p); if (isClosed(p.code)) setLink(null); }
    } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const token = extractToken(text);
    setNotLink(!token);
    setError(null);
    if (token && !busy) void open(token);
  };
  if (link) return <PinForm language={language} error={error} busy={busy} onSubmit={(pin) => open(link, pin)} />;
  const problem = notLink ? t('Здесь нет ссылки TUMO Qadam. Скопируйте её целиком из сообщения ребёнка.', 'Мұнда TUMO Qadam сілтемесі жоқ. Оны баланың хабарламасынан толық көшіріңіз.')
    : error ? (isClosed(error.code) ? `${closedView(error.code, t).title}. ${closedView(error.code, t).next}` : parentError(error, language)) : '';
  return (
    <form className="stack" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor={id}>{t('Ссылка от ребёнка', 'Баладан келген сілтеме')}</label>
        <input id={id} className="input" type="text" inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false} value={text} aria-invalid={!!problem} aria-describedby={`${id}e`}
          onChange={(e) => { setText(e.target.value); setNotLink(false); }} />
        <span id={`${id}e`} className="field__error" role="alert">{problem}</span>
      </div>
      <Button type="submit" variant="lime" wide busy={busy}>{t('Открыть сводку', 'Қорытындыны ашу')}</Button>
    </form>
  );
}
