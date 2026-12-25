/* Раздел ученика: кому, что и на какой срок открыто. Права хранит и проверяет сервер, экран только показывает и просит */
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { Dashboard, Language, NavTarget, ParentSummary, ShareCreated, ShareInfo } from '@shared/contracts';
import { api, ApiFail } from '../api';
import { fmtMoment, LangContext, makeT, plural } from '../i18n';
import { Button, Chip, copyText, Dialog, Icon, Note, Switch, toast } from '../ui';
import { ParentQr } from '../next';
import { ParentView } from './ParentView';
import { StudentStory, type Feature } from './story/StoryHub';
import { draftProblems, draftToCreate, sectionHint, sectionName, SECTIONS, shareStateView, studentError, termName, TERMS, type ShareDraft } from './text';

export type FamilyScreenProps = { dashboard: Dashboard; language: Language; onNavigate: (target: NavTarget) => void };

type View =
  | { kind: 'list' } | { kind: 'create' } | { kind: 'edit'; share: ShareInfo }
  | { kind: 'link'; created: ShareCreated; pin: string | null; replaced: boolean };
type Ask = { kind: 'extend' | 'rotate' | 'revoke'; share: ShareInfo };
const say = (e: unknown, language: Language) => studentError(e instanceof ApiFail ? e : { code: 'INTERNAL' }, language);

export function FamilyScreen({ dashboard, language, onNavigate }: FamilyScreenProps) {
  const t = makeT(language);
  const [view, setView] = useState<View>({ kind: 'list' });
  const [ask, setAsk] = useState<Ask | null>(null);
  const [tab, setTab] = useState<'access' | 'story'>('access');
  const [first, setFirst] = useState<Feature | undefined>();
  const [all, setAll] = useState(false);
  const [shares, setShares] = useState<ShareInfo[] | null>(null);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    try { const list = await api.shares.list(); if (mine === turn.current) { setShares(list); setError(''); } } catch (e) { if (mine === turn.current) setError(say(e, language)); }
  }, [language]);
  // Счётчик открытий обновляем при возврате на вкладку. Постоянный опрос здесь вреден: он не дал бы сессии закончиться
  useEffect(() => {
    void load();
    const back = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => { turn.current += 1; document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, [load]);
  const put = (s: ShareInfo) => { turn.current += 1; setShares((old) => (old?.some((x) => x.id === s.id) ? old.map((x) => (x.id === s.id ? s : x)) : [s, ...(old ?? [])])); };

  const active = shares?.filter((s) => s.state === 'active') ?? [];
  const closed = shares?.filter((s) => s.state !== 'active') ?? [];
  const row = (s: ShareInfo) => <ShareRow key={s.id} share={s} language={language} onEdit={() => setView({ kind: 'edit', share: s })} onAsk={(kind) => setAsk({ kind, share: s })} />;

  return (
    <LangContext.Provider value={language}>
      <div className="fam-screen stack stack--l">
        {view.kind === 'list' && (
          <div className="tabs fam-tabs" role="group" aria-label={t('Раздел', 'Бөлім')}>
            <button type="button" aria-pressed={tab === 'access'} onClick={() => setTab('access')}>{t('Для родителей', 'Ата-анама')}</button>
            <button type="button" aria-pressed={tab === 'story'} onClick={() => { setFirst(undefined); setTab('story'); }}>{t('Моя история', 'Менің оқиғам')}</button>
          </div>
        )}
        {view.kind === 'list' && tab === 'story' && <StudentStory key={first ?? 'hub'} first={first} dashboard={dashboard} language={language} />}
        {view.kind === 'list' && tab === 'access' && (
          <>
            <header className="stack">
              <div><h2>{t('Доступ для родителей', 'Ата-анаға қолжетімділік')}</h2><p>{t('Родитель открывает сводку по твоей ссылке. Пароль ему не нужен, а закрыть доступ можно в любой момент.', 'Ата-анаң қорытындыны сен берген сілтеме арқылы ашады. Оған құпиясөз керек емес, ал қолжетімділікті кез келген уақытта жаба аласың.')}</p></div>
              <div className="row">
                <Button variant="lime" icon="plus" onClick={() => setView({ kind: 'create' })}>{t('Создать ссылку', 'Сілтеме жасау')}</Button>
                <Button onClick={() => { setFirst('universe'); setTab('story'); }}>{t('Моя вселенная', 'Менің ғаламым')}</Button>
                <Button onClick={() => { setFirst('passport'); setTab('story'); }}>{t('Паспорт для школы', 'Мектепке арналған паспорт')}</Button>
              </div>
            </header>
            {error && <div className="stack stack--s"><Note tone="bad" role="alert">{error}</Note><div><Button icon="redo" onClick={load}>{t('Загрузить ещё раз', 'Қайта жүктеу')}</Button></div></div>}
            {!shares && !error && <p role="status">{t('Загружаем ссылки…', 'Сілтемелер жүктеліп жатыр…')}</p>}
            {shares && shares.length === 0 && <p className="fam-empty">{t('Пока никто не видит твои данные. Создай ссылку, выбери разделы и отправь её родителю.', 'Әзірге деректеріңді ешкім көрмейді. Сілтеме жасап, бөлімдерді таңда да, ата-анаңа жібер.')}</p>}
            {active.length > 0 && <section className="stack stack--s"><h3>{t('Открытые ссылки', 'Ашық сілтемелер')}</h3><ul className="stack stack--s">{active.map(row)}</ul></section>}
            {closed.length > 0 && (
              <section className="stack stack--s"><h3>{t('Больше не открываются', 'Енді ашылмайды')}</h3>
                <ul className="stack stack--s">{(all ? closed : closed.slice(0, 3)).map(row)}</ul>
                {closed.length > 3 && !all && <div><Button variant="quiet" icon="down" onClick={() => setAll(true)}>{t(`Показать ещё ${closed.length - 3}`, `Тағы ${closed.length - 3} көрсету`)}</Button></div>}
              </section>
            )}
            <section className="fam-never">
              <Icon name="shield" />
              <div className="stack stack--s">
                <h3>{t('Родитель никогда не увидит', 'Ата-анаң ешқашан көрмейді')}</h3>
                <p>{t('Друзей и заявки, замечания преподавателей, попытки сдачи и твой пароль. Их нет в сводке, какие бы разделы ты ни включил.', 'Достарың мен өтінімдерді, мұғалім ескертулерін, тапсыру әрекеттерін және құпиясөзіңді. Қай бөлімді қоссаң да, олар қорытындыда болмайды.')}</p>
                <p>{t('Если пароль уже знает кто-то ещё, лучше сменить его.', 'Құпиясөзіңді басқа біреу білсе, оны ауыстырған жөн.')} <Button variant="quiet" icon="key" onClick={() => onNavigate({ screen: 'profile' })}>{t('Открыть профиль', 'Профильді ашу')}</Button></p>
              </div>
            </section>
          </>
        )}
        {(view.kind === 'create' || view.kind === 'edit') && (
          <ShareForm key={view.kind} share={view.kind === 'edit' ? view.share : null} language={language} onCancel={() => setView({ kind: 'list' })}
            onCreated={(created, pin) => { put(created.share); setView({ kind: 'link', created, pin, replaced: false }); }}
            onSaved={(s) => { put(s); setView({ kind: 'list' }); toast(t('Сохранено. У родителя обновится примерно за 5 секунд', 'Сақталды. Ата-анаңда шамамен 5 секундта жаңарады')); }} />
        )}
        {view.kind === 'link' && <FreshLink {...view} language={language} onDone={() => { setView({ kind: 'list' }); void load(); }} />}
        {ask && <Confirm ask={ask} language={language} onClose={() => setAsk(null)}
          onChanged={(s) => { put(s); setAsk(null); }}
          onRotated={(created) => { put(created.share); setAsk(null); setView({ kind: 'link', created, pin: null, replaced: true }); }} />}
      </div>
    </LangContext.Provider>
  );
}

export function ShareRow({ share: s, language, onEdit, onAsk }: { share: ShareInfo; language: Language; onEdit: () => void; onAsk: (kind: Ask['kind']) => void }) {
  const t = makeT(language);
  const state = shareStateView(s.state, t);
  const to = <span className="vh"> ({s.label})</span>;
  return (
    <li className={`card stack stack--s ${s.state === 'active' ? '' : 'fam-dim'}`}>
      <div className="row row--between"><b className="fam-label">{s.label}</b><Chip tone={state.tone} icon={state.icon}>{state.name}</Chip></div>
      <p>{SECTIONS.filter((x) => s.sections[x]).map((x, i) => (i ? sectionName(x, t).toLowerCase() : sectionName(x, t))).join(', ')}</p>
      <p className="small muted">
        {s.state === 'expired' ? t(`Действовала до ${fmtMoment(s.expiresAt, language)}. `, `${fmtMoment(s.expiresAt, language)} дейін жұмыс істеді. `) : s.state !== 'revoked' && t(`Действует до ${fmtMoment(s.expiresAt, language)}. `, `Мерзімі: ${fmtMoment(s.expiresAt, language)}. `)}
        {s.openCount ? t(`Открывали ${s.openCount} ${plural(s.openCount, 'раз', 'раза', 'раз')}`, `${s.openCount} рет ашылды`) : t('Ещё не открывали', 'Әлі ашылмаған')}
        {s.lastOpenedAt ? t(`, последний раз ${fmtMoment(s.lastOpenedAt, language)}.`, `, соңғысы: ${fmtMoment(s.lastOpenedAt, language)}.`) : '.'}
      </p>
      <p className="small muted fam-inline"><Icon name={s.hasPin ? 'key' : 'link'} />{s.hasPin ? t('Открывается с кодом', 'Кодпен ашылады') : t('Открывается без кода', 'Кодсыз ашылады')}</p>
      {s.state !== 'revoked' && (
        <div className="fam-actions">
          {s.state === 'active' && <Button icon="edit" onClick={onEdit}>{t('Изменить разделы', 'Бөлімдерді өзгерту')}{to}</Button>}
          {s.state !== 'locked' && <Button icon="clock" onClick={() => onAsk('extend')}>{t('Продлить доступ', 'Мерзімін ұзарту')}{to}</Button>}
          {s.state !== 'expired' && <Button icon="redo" onClick={() => onAsk('rotate')}>{t('Выдать новый адрес', 'Жаңа мекенжай беру')}{to}</Button>}
          <Button variant="bad" icon="trash" onClick={() => onAsk('revoke')}>{t('Отозвать ссылку', 'Сілтемені жабу')}{to}</Button>
        </div>
      )}
    </li>
  );
}

function Term({ value, onChange, language }: { value: number; onChange: (h: number) => void; language: Language }) {
  const t = makeT(language);
  const id = useId();
  return (
    <div className="field"><span id={id}>{t('Сколько работает', 'Қанша уақыт жұмыс істейді')}</span>
      <div className="tabs fam-tabs" role="group" aria-labelledby={id}>{TERMS.map((h) => <button type="button" key={h} aria-pressed={value === h} onClick={() => onChange(h)}>{termName(h, t)}</button>)}</div>
    </div>
  );
}

function ShareForm({ share, language, onCancel, onCreated, onSaved }: {
  share: ShareInfo | null; language: Language; onCancel: () => void; onCreated: (c: ShareCreated, pin: string | null) => void; onSaved: (s: ShareInfo) => void;
}) {
  const t = makeT(language);
  const id = useId();
  // новая ссылка начинается с минимума: остальное ученик включает сам
  const [d, setD] = useState<ShareDraft>({ label: share?.label ?? '', sections: share?.sections ?? { progress: true, attendance: false, schedule: false, coach: false }, hours: 168, usePin: false, pin: '' });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  const label = useRef<HTMLInputElement>(null);
  const pin = useRef<HTMLInputElement>(null);
  useEffect(() => title.current?.focus(), []);
  const problems = draftProblems(d);
  const wrong = (p: (typeof problems)[number]) => tried && problems.includes(p);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setError('');
    if (busy) return;
    if (problems.length) { if (problems[0] === 'label') label.current?.focus(); else if (problems[0] === 'pin') pin.current?.focus(); return; }
    setBusy(true);
    try {
      if (share) onSaved(await api.shares.update(share.id, { label: d.label.trim(), sections: d.sections }));
      else onCreated(await api.shares.create(draftToCreate(d)), d.usePin ? d.pin : null);
    } catch (x) { setError(say(x, language)); setBusy(false); }
  };
  return (
    <div className="stack">
      <div><Button variant="quiet" icon="left" onClick={onCancel}>{t('Вернуться к ссылкам', 'Сілтемелерге оралу')}</Button></div>
      <h2 ref={title} tabIndex={-1}>{share ? t('Изменить доступ', 'Қолжетімділікті өзгерту') : t('Новая ссылка', 'Жаңа сілтеме')}</h2>
      <div className="fam-split">
        <form className="stack" onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor={`${id}l`}>{t('Для кого', 'Кімге')}</label>
            <input ref={label} id={`${id}l`} className="input" maxLength={40} autoComplete="off" value={d.label} aria-invalid={wrong('label')} aria-describedby={`${id}le`} onChange={(e) => setD({ ...d, label: e.target.value })} />
            {!share && <div className="row">{[t('Мама', 'Анам'), t('Папа', 'Әкем'), t('Бабушка', 'Әжем')].map((x) => <Button key={x} aria-pressed={d.label === x} onClick={() => setD({ ...d, label: x })}>{x}</Button>)}</div>}
            <span id={`${id}le`} className="field__error" role="alert">{wrong('label') && t('Напиши, для кого ссылка. Это видишь только ты.', 'Сілтеме кімге арналғанын жаз. Оны тек сен көресің.')}</span>
          </div>
          <fieldset className="fam-set">
            <legend>{t('Что показать', 'Нені көрсету керек')}</legend>
            {SECTIONS.map((s) => <Switch key={s} label={sectionName(s, t)} hint={sectionHint(s, t)} checked={d.sections[s]} onChange={(on) => setD({ ...d, sections: { ...d.sections, [s]: on } })} />)}
            <span className="field__error" role="alert">{wrong('sections') && t('Включи хотя бы один раздел.', 'Кемінде бір бөлімді қос.')}</span>
          </fieldset>
          {!share && (
            <>
              <Term value={d.hours} onChange={(hours) => setD({ ...d, hours })} language={language} />
              <div>
                <Switch label={t('Спрашивать код', 'Код сұрау')} hint={t('Если ссылку перешлют чужому, без кода она не откроется', 'Сілтеме бөтен адамға жіберілсе, кодсыз ашылмайды')} checked={d.usePin} onChange={(usePin) => setD({ ...d, usePin, pin: '' })} />
                {d.usePin && (
                  <div className="field">
                    <label htmlFor={`${id}p`}>{t('Код из 4 цифр', '4 саннан тұратын код')}</label>
                    <input ref={pin} id={`${id}p`} className="input fam-pin num" inputMode="numeric" autoComplete="off" maxLength={4} value={d.pin} aria-invalid={wrong('pin')} aria-describedby={`${id}pe`} onChange={(e) => setD({ ...d, pin: e.target.value.replace(/\D/g, '') })} />
                    <span id={`${id}pe`} className="field__error" role="alert">{wrong('pin') && t('Нужно ровно 4 цифры.', 'Дәл 4 сан керек.')}</span>
                  </div>
                )}
              </div>
            </>
          )}
          {error && <Note tone="bad" role="alert">{error}</Note>}
          <Button type="submit" variant="lime" wide busy={busy}>{share ? t('Сохранить изменения', 'Өзгерістерді сақтау') : t('Создать ссылку', 'Сілтеме жасау')}</Button>
        </form>
        <Preview sections={d.sections} language={language} />
      </div>
    </div>
  );
}

function Preview({ sections, language }: { sections: ShareDraft['sections']; language: Language }) {
  const t = makeT(language);
  const [summary, setSummary] = useState<ParentSummary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const none = !SECTIONS.some((s) => sections[s]);
  useEffect(() => {
    if (none) { setSummary(null); setError(''); setBusy(false); return; }
    let current = true; // поздний ответ на прошлый набор разделов не перетирает новый
    setBusy(true);
    api.shares.preview(sections).then((s) => { if (current) { setSummary(s); setError(''); } }, (e) => { if (current) { setSummary(null); setError(say(e, language)); } }).finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  }, [sections, none, language]);
  return (
    <section className="fam-preview" aria-busy={busy} aria-label={t('Предпросмотр', 'Алдын ала қарау')}>
      <p className="fam-preview__bar"><Icon name="eye" /><b>{t('Так увидит получатель', 'Алушы осылай көреді')}</b></p>
      <div className="fam-preview__body">
        {none ? <p className="muted">{t('Включи раздел, и он появится здесь.', 'Бөлімді қос, сонда ол осында пайда болады.')}</p>
          : error ? <Note tone="bad" role="alert">{error}</Note>
          : summary ? <ParentView summary={summary} language={language} preview /> : <p className="muted">{t('Готовим предпросмотр…', 'Алдын ала көрініс дайындалып жатыр…')}</p>}
      </div>
    </section>
  );
}

/** Адрес существует только здесь и только сейчас: сервер хранит хеш. Поэтому это экран с явным выходом, а не окно, которое закрывается случайным нажатием */
export function FreshLink({ created, pin, replaced, language, onDone }: { created: ShareCreated; pin: string | null; replaced: boolean; language: Language; onDone: () => void }) {
  const t = makeT(language);
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const copy = async () => toast((await copyText(created.url)) ? t('Ссылка скопирована', 'Сілтеме көшірілді') : t('Не получилось скопировать. Выдели адрес и скопируй вручную', 'Көшіру мүмкін болмады. Мекенжайды белгілеп, өзің көшір'));
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const share = async () => {
    try { await navigator.share({ title: 'TUMO Qadam', text: t('Моя сводка в TUMO', 'TUMO-дағы қорытындым'), url: created.url }); } catch (e) { if ((e as Error).name !== 'AbortError') void copy(); }
  };
  return (
    <section className="card stack fam-gate">
      <h2 ref={title} tabIndex={-1}>{replaced ? t('Новый адрес готов', 'Жаңа мекенжай дайын') : t('Ссылка готова', 'Сілтеме дайын')}</h2>
      <p>{t(`Для кого: ${created.share.label}. Действует до ${fmtMoment(created.share.expiresAt, language)}.`, `Кімге: ${created.share.label}. Мерзімі: ${fmtMoment(created.share.expiresAt, language)}.`)}{replaced && t(' Старый адрес уже не открывается.', ' Ескі мекенжай енді ашылмайды.')}</p>
      <div className="field"><label htmlFor={id}>{t('Адрес', 'Мекенжай')}</label><input id={id} className="input" readOnly value={created.url} onFocus={(e) => e.target.select()} /></div>
      <ParentQr url={created.url} language={language} />
      <div className="row"><Button variant="lime" icon="copy" onClick={copy}>{t('Скопировать адрес', 'Мекенжайды көшіру')}</Button>{canShare && <Button icon="send" onClick={share}>{t('Поделиться', 'Бөлісу')}</Button>}</div>
      {pin && <p>{t('Код: ', 'Код: ')}<b className="num">{pin}</b>. {t('Скажи его отдельно от ссылки.', 'Оны сілтемеден бөлек айт.')}</p>}
      {!pin && created.share.hasPin && <p>{t('Код остался прежним.', 'Код бұрынғыдай қалды.')}</p>}
      <Note tone="wait">{t('Адрес виден только сейчас. Потом его можно только заменить новым.', 'Мекенжай тек қазір көрінеді. Кейін оны тек жаңасына ауыстыруға болады.')}</Note>
      <div><Button icon="left" onClick={onDone}>{t('Вернуться к ссылкам', 'Сілтемелерге оралу')}</Button></div>
    </section>
  );
}

function Confirm({ ask: { kind, share }, language, onClose, onChanged, onRotated }: { ask: Ask; language: Language; onClose: () => void; onChanged: (s: ShareInfo) => void; onRotated: (c: ShareCreated) => void }) {
  const t = makeT(language);
  const [hours, setHours] = useState<number>(168);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      if (kind === 'extend') { onChanged(await api.shares.update(share.id, { hours })); toast(t('Срок изменён', 'Мерзімі өзгертілді')); }
      else if (kind === 'rotate') onRotated(await api.shares.rotate(share.id));
      else { onChanged(await api.shares.revoke(share.id)); toast(t('Ссылка отозвана', 'Сілтеме жабылды')); }
    } catch (e) { setError(say(e, language)); setBusy(false); }
  };
  const text = {
    extend: { title: t('Продлить доступ', 'Мерзімін ұзарту'), go: t('Поставить новый срок', 'Жаңа мерзім қою'), body: t('Новый срок отсчитывается с этой минуты. Адрес останется прежним.', 'Жаңа мерзім осы минуттан бастап есептеледі. Мекенжай өзгермейді.') },
    rotate: { title: t('Выдать новый адрес', 'Жаңа мекенжай беру'), go: t('Заменить адрес', 'Мекенжайды ауыстыру'), body: t('Старый адрес сразу перестанет работать у всех, кому его переслали. Новый нужно будет отправить заново.', 'Ескі мекенжай жіберілген адамдардың бәрінде бірден жұмысын тоқтатады. Жаңасын қайта жіберу керек.') },
    revoke: { title: t('Отозвать ссылку', 'Сілтемені жабу'), go: t('Отозвать ссылку', 'Сілтемені жабу'), body: t('Сводка закроется даже там, где она открыта сейчас. Вернуть эту ссылку нельзя, но можно создать новую. Уже скачанное и распечатанное останется у получателя.', 'Қорытынды қазір ашық тұрған жерде де жабылады. Бұл сілтемені қайтару мүмкін емес, бірақ жаңасын жасауға болады. Жүктелген және басып шығарылған нұсқа алушыда қалады.') },
  }[kind];
  return (
    <Dialog title={text.title} onClose={onClose}>
      <div className="stack">
        <p>{t('Для кого: ', 'Кімге: ')}<b>{share.label}</b></p>
        <p>{text.body}</p>
        {kind === 'extend' && <Term value={hours} onChange={setHours} language={language} />}
        {error && <Note tone="bad" role="alert">{error}</Note>}
        <div className="row"><Button variant={kind === 'revoke' ? 'bad' : 'main'} busy={busy} onClick={run}>{text.go}</Button><Button variant="quiet" onClick={onClose}>{t('Оставить как есть', 'Өзгеріссіз қалдыру')}</Button></div>
      </div>
    </Dialog>
  );
}
