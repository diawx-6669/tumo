import { useEffect, useState, type FormEvent } from 'react';
import type { SessionInfo, Skill } from '@shared/contracts';
import { api, ApiFail } from '../api';
import { useApp } from '../context';
import { errorText, fmtDate, fmtMoment, fmtPair } from '../i18n';
import { Button, Chip, Icon, Note, toast } from '../ui';
import { MORE } from '../Shell';
import { LOOKS } from '../family/story/look';
import { NextProfile } from '../next';
import { pour } from '../show/motion';
import { paint, readColor, saveColor, TUMO } from '../theme';
import { SkillIcon, SkillTag } from './parts';
import { TelegramCard } from '../telegram';

const years = (d: string, asOf: string) => `${d.slice(0, 4)}` !== asOf.slice(0, 4) ? ` ${d.slice(0, 4)}` : '';

export function Profile() {
  const { me, t, lang, logout } = useApp();
  const { learner: l, asOf } = me.dashboard;
  return (
    <div className="stack">
      <h1>{l.firstName} {l.lastName}</h1>
      <div className="two">
        <section className="open stack">
          <div className="row">{l.status === 'Freeze' ? <Chip tone="bad" icon="lock">Freeze</Chip> : <Chip tone="ok" icon="check">Active</Chip>}<Chip icon="path">{l.stage === 'onboarding' ? t('Онбординг', 'Онбординг') : t('Самообучение и воркшопы', 'Өздік оқу және воркшоптар')}</Chip></div>
          <dl className="facts">
            <div><dt>{t('Коуч', 'Коуч')}</dt><dd>{l.coach}</dd></div>
            <div><dt>{t('Пара', 'Сабақ уақыты')}</dt><dd className="num">{fmtPair(l.pair, lang)}</dd></div>
            <div><dt>{t('В TUMO с', 'TUMO-да')}</dt><dd>{fmtDate(l.joinedDate, lang)}{years(l.joinedDate, asOf)}</dd></div>
            <div><dt>{t('Возраст', 'Жасы')}</dt><dd className="num">{l.age}</dd></div>
            <div><dt>ID</dt><dd className="num">{l.id}</dd></div>
          </dl>
          <h2>{t('Направления', 'Бағыттар')}</h2>
          {l.skills.length ? <ul className="skillrow">{l.skills.map((s) => <li key={s.id}><SkillTag s={s} /></li>)}</ul> : <p>{t('Ты на онбординге: пробуешь все 11 направлений и выберешь четыре позже.', 'Сен онбордингтесің: 11 бағытты байқап көріп, төртеуін кейін таңдайсың.')}</p>}
          <ColorPick id={l.id} skills={l.skills.length ? l.skills : me.dashboard.onboarding?.triedSkills ?? []} />
        </section>
        <Security />
      </div>
      <NextProfile />
      <TelegramCard />
      <Button icon="logout" onClick={logout}>{t('Выйти из аккаунта', 'Аккаунттан шығу')}</Button>
    </div>
  );
}

/** У каждого направления на сайте TUMO свой цвет: выбранный красит весь кабинет вместе с 3D */
function ColorPick({ id, skills }: { id: string; skills: Skill[] }) {
  const { t, lang } = useApp();
  const [now, setNow] = useState(() => readColor(id));
  if (!skills.length) return null;
  const pick = (s: Skill['id'] | null, from: Element) => { if (s === now) return; setNow(s); saveColor(id, s); pour(from, () => paint(s)); };
  return (
    <div className="stack stack--s">
      <h2 id="color-pick">{t('Цвет кабинета', 'Кабинет түсі')}</h2>
      <p className="muted">{t('Выбери цвет своего направления. Изменится весь сайт, даже лестница.', 'Бағытыңның түсін таңда. Бүкіл сайт, тіпті баспалдақ та өзгереді.')}</p>
      <div className="swatches" role="group" aria-labelledby="color-pick">
        {[null, ...skills].map((s) => (
          <button key={s?.id ?? 'tumo'} type="button" aria-pressed={now === (s?.id ?? null)} style={{ background: s ? LOOKS[s.id].color : TUMO }} onClick={(e) => pick(s?.id ?? null, e.currentTarget)}>
            {s ? <SkillIcon id={s.id} /> : <Icon name="path" />}{s ? s[lang] : 'TUMO'}
          </button>
        ))}
      </div>
    </div>
  );
}

function Security() {
  const { t, lang } = useApp();
  const [list, setList] = useState<SessionInfo[] | null>(null);
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api.sessions().then(setList, () => setList([]));
  useEffect(() => { void load(); }, []);
  const change = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    setFail('');
    if (f.get('next') !== f.get('again')) { setFail(t('Новые пароли не совпадают.', 'Жаңа құпиясөздер сәйкес емес.')); return; }
    setBusy(true);
    try {
      await api.changePassword(String(f.get('current')), String(f.get('next')));
      form.reset();
      await load();
      toast(t('Пароль изменён, на других устройствах выполнен выход', 'Құпиясөз өзгерді, басқа құрылғылардан шықты'));
    } catch (x) { setFail(errorText(x as ApiFail, lang)); } finally { setBusy(false); }
  };
  const others = (list ?? []).filter((s) => !s.current);
  return (
    <section className="open stack">
      <h2>{t('Защита аккаунта', 'Аккаунтты қорғау')}</h2>
      <div className="stack stack--s">
        <h3>{t('Где выполнен вход', 'Қай жерден кірілген')}</h3>
        {list === null ? <p role="status" className="muted">{t('Загружаем…', 'Жүктелуде…')}</p> : (
          <ul className="stack stack--s">{list.map((s) => <li key={s.ref} className="person"><span className="ava"><Icon name="phone" /></span><span><b>{s.device}</b><span className="muted small">{s.current ? t('Это устройство', 'Осы құрылғы') : t(`Был здесь ${fmtMoment(s.lastSeenAt, lang)}`, `Соңғы кіру: ${fmtMoment(s.lastSeenAt, lang)}`)}</span></span></li>)}</ul>
        )}
        {others.length > 0 && <Button icon="logout" onClick={() => api.closeOtherSessions().then(load).then(() => toast(t('На других устройствах выполнен выход', 'Басқа құрылғылардан шықты')))}>{t('Выйти на других устройствах', 'Басқа құрылғылардан шығу')}</Button>}
      </div>
      <form className="stack stack--s" onSubmit={change}>
        <h3>{t('Сменить пароль', 'Құпиясөзді өзгерту')}</h3>
        <p className="small muted">{t('Если пароль узнал кто-то ещё, смени его: чужие входы закроются сразу.', 'Құпиясөзді біреу біліп қойса, ауыстыр: бөтен кірулер бірден жабылады.')}</p>
        <label className="field"><span>{t('Текущий пароль', 'Қазіргі құпиясөз')}</span><input className="input" name="current" type="password" autoComplete="current-password" required /></label>
        <label className="field"><span>{t('Новый пароль, от 8 символов', 'Жаңа құпиясөз, кемінде 8 таңба')}</span><input className="input" name="next" type="password" autoComplete="new-password" minLength={8} required /></label>
        <label className="field"><span>{t('Новый пароль ещё раз', 'Жаңа құпиясөзді қайтала')}</span><input className="input" name="again" type="password" autoComplete="new-password" minLength={8} required /></label>
        {fail && <Note tone="bad" role="alert">{fail}</Note>}
        <Button type="submit" variant="main" icon="key" busy={busy}>{t('Сменить пароль', 'Құпиясөзді өзгерту')}</Button>
      </form>
    </section>
  );
}

/** Меню «Ещё» на телефоне */
export function More() {
  const { me, t, go, logout } = useApp();
  const l = me.dashboard.learner;
  return (
    <div className="stack">
      <h1>{l.firstName} {l.lastName}</h1>
      <ul className="tiles">{MORE.map((i) => <li key={i.screen}><button type="button" data-nav={i.screen} onClick={() => go(i.screen)}><Icon name={i.icon} /><span>{t(i.ru, i.kk)}</span></button></li>)}</ul>
      <Button icon="logout" onClick={logout}>{t('Выйти из аккаунта', 'Аккаунттан шығу')}</Button>
    </div>
  );
}
