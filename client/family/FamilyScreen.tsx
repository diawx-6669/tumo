import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Dashboard, Language, NavTarget, ParentSummary, ShareCreated, ShareInfo, ShareSection, ShareSections } from '@shared/contracts';
import { api, ApiFail } from '../api';
import { errorText, fmtMoment, makeT, plural, type T } from '../i18n';
import { Button, Chip, copyText, Dialog, Icon, Note, Switch, toast } from '../ui';
import { ParentView } from './ParentView';

export type FamilyScreenProps = { dashboard: Dashboard; language: Language; onNavigate: (target: NavTarget) => void };
const ORDER: ShareSection[] = ['progress', 'attendance', 'schedule', 'coach'];
const names = (t: T): Record<ShareSection, [string, string]> => ({
  progress: [t('Успехи', 'Жетістіктер'), t('Воркшопы и сданные активности', 'Воркшоптар мен тапсырылған жұмыстар')],
  attendance: [t('Посещаемость', 'Қатысу'), t('Процент, пропуски по месяцам и риск Freeze', 'Пайыз, айлар бойынша қалдырғаны және Freeze қаупі')],
  schedule: [t('Расписание', 'Кесте'), t('Дни, время и кабинет', 'Күні, уақыты және кабинет')],
  coach: [t('Коуч', 'Коуч'), t('Имя коуча', 'Коучтың аты')],
});

export function FamilyScreen({ dashboard, language: lang }: FamilyScreenProps) {
  const t = makeT(lang);
  const [list, setList] = useState<ShareInfo[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<null | 'new' | ShareInfo>(null);
  const [fresh, setFresh] = useState<ShareCreated | null>(null);
  const [badge, setBadge] = useState(false);
  const [closing, setClosing] = useState<ShareInfo | null>(null);
  const load = () => api.shares.list().then((l) => { setList(l); setError(''); }, (e) => setError(errorText(e as ApiFail, lang)));
  useEffect(() => { void load(); const timer = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 8000); return () => clearInterval(timer); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (job: Promise<unknown>, done: string) => { try { await job; toast(done); await load(); } catch (e) { toast(errorText(e as ApiFail, lang)); } };
  const active = (list ?? []).filter((s) => s.state === 'active'), past = (list ?? []).filter((s) => s.state !== 'active');
  const N = names(t);
  const STATE = { active: ['ok', 'check', t('Действует', 'Жарамды')], expired: ['none', 'clock', t('Срок закончился', 'Мерзімі бітті')], revoked: ['none', 'lock', t('Отозвана', 'Жабылған')], locked: ['bad', 'lock', t('Закрыта: 5 неверных кодов', 'Жабық: 5 қате код')] } as const;
  const Card = ({ s }: { s: ShareInfo }) => {
    const [tone, icon, label] = STATE[s.state];
    return (
      <li className={`card fam-link ${s.state === 'active' ? '' : 'fam-link--off'}`}>
        <div className="row row--between"><h3>{s.label}</h3><Chip tone={tone} icon={icon}>{label}</Chip></div>
        <p>{ORDER.filter((k) => s.sections[k]).map((k) => N[k][0]).join(', ')}</p>
        <p className="small muted">{s.state === 'active' && t(`До ${fmtMoment(s.expiresAt, lang)}. `, `${fmtMoment(s.expiresAt, lang)} дейін. `)}{s.hasPin && t('С кодом. ', 'Кодпен. ')}{s.openCount ? t(`Открывали ${s.openCount} ${plural(s.openCount, 'раз', 'раза', 'раз')}, последний ${fmtMoment(s.lastOpenedAt!, lang)}.`, `${s.openCount} рет ашылды, соңғысы ${fmtMoment(s.lastOpenedAt!, lang)}.`) : t('Ещё не открывали.', 'Әлі ашылмаған.')}</p>
        {s.state !== 'revoked' && <div className="row">
          {s.state !== 'locked' && <Button icon="edit" onClick={() => setOpen(s)}>{t('Изменить', 'Өзгерту')}</Button>}
          <Button icon="redo" onClick={() => api.shares.rotate(s.id).then((c) => { setFresh(c); void load(); }, (e) => toast(errorText(e as ApiFail, lang)))}>{t('Новый адрес', 'Жаңа мекенжай')}</Button>
          <Button variant="bad" icon="lock" onClick={() => setClosing(s)}>{t('Отозвать', 'Жабу')}</Button>
        </div>}
      </li>
    );
  };
  return (
    <div className="stack">
      <header className="row row--between"><div><h1>{t('Семья', 'Отбасы')}</h1><p className="muted">{t('Ты решаешь, что увидят родители и как долго.', 'Ата-анаң нені және қанша уақыт көретінін өзің шешесің.')}</p></div>
        <Button variant="lime" icon="plus" onClick={() => setOpen('new')}>{t('Создать ссылку', 'Сілтеме жасау')}</Button></header>
      {error && <Note tone="bad" role="alert">{error}</Note>}
      {list === null && !error && <p role="status">{t('Загружаем ссылки…', 'Сілтемелер жүктелуде…')}</p>}
      {list && !active.length && <Note icon="link" title={t('Действующих ссылок нет', 'Жарамды сілтеме жоқ')}>{t('Создай ссылку для мамы, папы или бабушки. Пароль им не нужен, а закрыть доступ можно в любой момент.', 'Анаңа, әкеңе немесе әжеңе сілтеме жаса. Құпиясөз керек емес, рұқсатты кез келген сәтте жаба аласың.')}</Note>}
      {active.length > 0 && <ul className="stack">{active.map((s) => <Card key={s.id} s={s} />)}</ul>}
      <div className="fam-grid">
        <section className="card stack stack--s"><h2>{t('Родитель никогда не увидит', 'Ата-ана ешқашан көрмейді')}</h2><ul className="fam-never">{[t('друзей и заявки', 'достар мен өтініштерді'), t('замечания преподавателей и попытки', 'мұғалім ескертулері мен әрекеттерді'), t('твой пароль и настройки', 'құпиясөзің мен баптауларды')].map((x) => <li key={x}><Icon name="lock" />{x}</li>)}</ul></section>
        <section className="card stack stack--s"><h2>{t('Показать в школе', 'Мектепте көрсету')}</h2><p>{t('Карточка с пройденными воркшопами, без пропусков и замечаний.', 'Аяқталған воркшоптар картасы, қалдырған сабақ пен ескертусіз.')}</p><Button icon="download" onClick={() => setBadge(true)}>{t('Карточка для школы', 'Мектепке арналған карта')}</Button></section>
      </div>
      {past.length > 0 && <section className="stack stack--s"><h2>{t('Закрытые ссылки', 'Жабылған сілтемелер')}</h2><ul className="stack stack--s">{past.map((s) => <Card key={s.id} s={s} />)}</ul></section>}
      {open && <Editor lang={lang} share={open === 'new' ? null : open} onClose={() => setOpen(null)} onDone={(c) => { setOpen(null); if (c) setFresh(c); else toast(t('Доступ изменён, родитель увидит это сразу', 'Рұқсат өзгерді, ата-ана бірден көреді')); void load(); }} />}
      {fresh && <Fresh lang={lang} c={fresh} onClose={() => setFresh(null)} />}
      {closing && <Dialog title={t(`Отозвать ссылку «${closing.label}»?`, `«${closing.label}» сілтемесін жабу керек пе?`)} onClose={() => setClosing(null)}><div className="stack"><p>{t('Адрес перестанет работать сразу, даже на уже открытой странице. Вернуть его нельзя, можно только создать новый.', 'Мекенжай бірден жұмысын тоқтатады, тіпті ашық тұрған бетте де. Оны қайтаруға болмайды, тек жаңасын жасауға болады.')}</p><div className="row"><Button variant="bad" icon="lock" onClick={() => { void act(api.shares.revoke(closing.id), t('Ссылка отозвана', 'Сілтеме жабылды')); setClosing(null); }}>{t('Отозвать ссылку', 'Сілтемені жабу')}</Button><Button onClick={() => setClosing(null)}>{t('Оставить', 'Қалдыру')}</Button></div></div></Dialog>}
      {badge && <Badge lang={lang} d={dashboard} onClose={() => setBadge(false)} />}
    </div>
  );
}

function Editor({ lang, share, onClose, onDone }: { lang: Language; share: ShareInfo | null; onClose: () => void; onDone: (c: ShareCreated | null) => void }) {
  const t = makeT(lang), N = names(t);
  const [label, setLabel] = useState(share?.label ?? '');
  const [sections, setSections] = useState<ShareSections>(share?.sections ?? { progress: true, attendance: false, schedule: true, coach: true });
  const [hours, setHours] = useState<number | null>(share ? null : 168);
  const [usePin, setUsePin] = useState(false);
  const [pin, setPin] = useState('');
  const [preview, setPreview] = useState<ParentSummary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const turn = useRef(0);
  const none = !Object.values(sections).some(Boolean);
  useEffect(() => { const my = ++turn.current; api.shares.preview(sections).then((p) => { if (my === turn.current) setPreview(p); }, () => {}); }, [sections]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (share) { await api.shares.update(share.id, { label: label.trim(), sections, ...(hours ? { hours } : {}) }); onDone(null); }
      else onDone(await api.shares.create({ label: label.trim(), sections, hours: hours!, pin: usePin ? pin : null }));
    } catch (x) { setError(errorText(x as ApiFail, lang)); setBusy(false); }
  };
  const terms: [number, string][] = [[24, t('1 день', '1 күн')], [168, t('7 дней', '7 күн')], [720, t('30 дней', '30 күн')]];
  return (
    <Dialog title={share ? t('Изменить доступ', 'Рұқсатты өзгерту') : t('Новая ссылка', 'Жаңа сілтеме')} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field"><span>{t('Для кого', 'Кімге')}</span><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} required placeholder={t('Мама', 'Анам')} /></label>
        <div><h3>{t('Что показать', 'Нені көрсету')}</h3>{ORDER.map((k) => <Switch key={k} label={N[k][0]} hint={N[k][1]} checked={sections[k]} onChange={(v) => setSections({ ...sections, [k]: v })} />)}{none && <p className="field__error">{t('Включи хотя бы один раздел.', 'Кемінде бір бөлімді қос.')}</p>}</div>
        <div className="stack stack--s"><h3>{share ? t('Продлить с этого момента', 'Осы сәттен ұзарту') : t('Сколько действует', 'Қанша уақыт жарамды')}</h3><div className="fam-seg">{terms.map(([h, l]) => <button key={h} type="button" aria-pressed={hours === h} onClick={() => setHours(share && hours === h ? null : h)}>{l}</button>)}</div>{share && !hours && <p className="small muted">{t(`Сейчас до ${fmtMoment(share.expiresAt, lang)}.`, `Қазір ${fmtMoment(share.expiresAt, lang)} дейін.`)}</p>}</div>
        {!share && <div><Switch label={t('Защитить кодом', 'Кодпен қорғау')} hint={t('Код скажи отдельно. После 5 ошибок ссылка закроется.', 'Кодты бөлек айт. 5 қатеден кейін сілтеме жабылады.')} checked={usePin} onChange={setUsePin} />{usePin && <label className="field"><span>{t('4 цифры', '4 сан')}</span><input className="input fam-pin" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" pattern="\d{4}" required /></label>}</div>}
        {error && <Note tone="bad" role="alert">{error}</Note>}
        <Button type="submit" variant="main" wide busy={busy} disabled={none}>{share ? t('Сохранить изменения', 'Өзгерістерді сақтау') : t('Создать ссылку', 'Сілтеме жасау')}</Button>
        <div className="stack stack--s"><h3>{t('Так увидит родитель', 'Ата-ана осылай көреді')}</h3><div className="fam-preview">{preview && !none ? <ParentView s={preview} lang={lang} small /> : <p className="muted">{t('Пока показывать нечего.', 'Әзірге көрсететін ештеңе жоқ.')}</p>}</div></div>
      </form>
    </Dialog>
  );
}

function Fresh({ lang, c, onClose }: { lang: Language; c: ShareCreated; onClose: () => void }) {
  const t = makeT(lang);
  return (
    <Dialog title={t(`Ссылка для «${c.share.label}»`, `«${c.share.label}» үшін сілтеме`)} onClose={onClose}>
      <div className="stack">
        <code className="fam-url">{c.url}</code>
        <div className="row"><Button variant="lime" icon="copy" onClick={async () => toast((await copyText(c.url)) ? t('Ссылка скопирована', 'Сілтеме көшірілді') : t('Не удалось скопировать. Выдели адрес вручную', 'Көшіру мүмкін болмады. Мекенжайды қолмен белгіле'))}>{t('Скопировать', 'Көшіру')}</Button>
          {'share' in navigator && <Button icon="send" onClick={() => navigator.share({ title: 'TUMO Qadam', url: c.url }).catch(() => {})}>{t('Поделиться', 'Бөлісу')}</Button>}
          <a className="btn" href={c.url} target="_blank" rel="noreferrer noopener"><Icon name="eye" />{t('Открыть как родитель', 'Ата-ана ретінде ашу')}</a></div>
        <Note tone="wait">{t('Адрес показываем один раз: у нас хранится только его отпечаток. Потеряется — нажми «Новый адрес».', 'Мекенжай бір рет көрсетіледі: бізде оның тек ізі сақталады. Жоғалса, «Жаңа мекенжай» түймесін бас.')}</Note>
      </div>
    </Dialog>
  );
}

function Badge({ lang, d, onClose }: { lang: Language; d: Dashboard; onClose: () => void }) {
  const t = makeT(lang);
  const done = d.history.filter((h) => h.status === 'Complete');
  const awards = d.activities.filter((a) => a.state === 'done');
  const has = done.length > 0;
  const items = has ? done.map((h) => h.title) : awards.slice(-6).map((a) => a.title);
  const count = has ? done.length : awards.length;
  const caption = has ? t(plural(count, 'воркшоп пройден', 'воркшопа пройдено', 'воркшопов пройдено'), 'воркшоп аяқталды') : t(plural(count, 'активность принята', 'активности принято', 'активностей принято'), 'тапсырма қабылданды');
  const save = async () => {
    const W = 1080, H = 1350, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d')!;
    const sign = '"Unbounded Variable", Arial, sans-serif', text = '"Geologica Variable", Arial, sans-serif';
    await Promise.all([document.fonts.load(`700 40px ${sign}`), document.fonts.load(`700 40px ${text}`, 'Әқ')]).catch(() => {});
    g.fillStyle = '#0D2226'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#B7FF96'; g.lineWidth = 16; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.moveTo(80, 150); for (const [x, y] of [[126, 150], [126, 116], [172, 116], [172, 82], [218, 82], [218, 52]] as const) g.lineTo(x, y); g.stroke();
    const line = (s: string, y: number, font: string, color: string) => { g.font = font; g.fillStyle = color; g.fillText(s, 80, y, W - 160); };
    line('TUMO Astana', 260, `600 38px ${sign}`, '#B5C6C2');
    line(d.learner.firstName, 360, `700 86px ${text}`, '#FFFFFF');
    line(d.learner.lastName, 456, `700 86px ${text}`, '#FFFFFF');
    line(String(count), 720, `700 230px ${sign}`, '#B7FF96');
    line(caption, 790, `600 46px ${text}`, '#FFFFFF');
    items.forEach((s, i) => { g.fillStyle = '#B7FF96'; g.fillRect(80, 868 + i * 62, 26, 26); g.font = `600 34px ${sign}`; g.fillStyle = '#FFFFFF'; g.fillText(s, 128, 893 + i * 62, W - 210); });
    line(d.asOf.split('-').reverse().join('.'), H - 70, `500 32px ${text}`, '#B5C6C2');
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
    if (!blob) return toast(t('Не удалось сохранить картинку', 'Суретті сақтау мүмкін болмады'));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'tumo-qadam-card.png'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <Dialog title={t('Карточка для школы', 'Мектепке арналған карта')} onClose={onClose}>
      <div className="stack">
        <div className="fam-badge"><span className="sign">TUMO Astana</span><h2>{d.learner.firstName} {d.learner.lastName}</h2><div><b className="sign num">{count}</b><p>{caption}</p></div><ul>{items.map((x) => <li key={x} className="sign small">{x}</li>)}</ul></div>
        <p className="small muted">{t('На карточке нет посещаемости, замечаний, расписания и друзей.', 'Картада қатысу, ескертулер, кесте мен достар жоқ.')}</p>
        <Button variant="main" icon="download" onClick={save}>{t('Скачать PNG', 'PNG жүктеу')}</Button>
      </div>
    </Dialog>
  );
}
