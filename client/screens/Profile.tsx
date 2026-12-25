import { useState } from 'react';
import type { Skill } from '@shared/contracts';
import { useApp } from '../context';
import { fmtDate, fmtPair } from '../i18n';
import { Button, Chip, Icon } from '../ui';
import { MORE } from '../Shell';
import { LOOKS } from '../family/story/look';
import { pour } from '../show/motion';
import { NextProfile } from '../next';
import { paint, readColor, saveColor, TUMO } from '../theme';
import { SkillIcon, SkillTag } from './parts';
import { Security } from './Security';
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
