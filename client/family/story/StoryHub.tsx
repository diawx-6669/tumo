/* Вход в «Мою историю». Тяжёлые сцены грузятся только по нажатию */
import { Component, lazy, Suspense, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { Dashboard, Language, ParentSummary } from '@shared/contracts';
import { fmtDate, LangContext, makeT } from '../../i18n';
import { Icon, Note } from '../../ui';
import { Canvas, useCalm, type Draw } from './engine';
import { drawEmblem, emblemOf, LOOKS } from './look';
import { CityDoor } from '../../wow/4';
import { GameDoor } from '../../wow/5';
import { canSimulate, passportOf, readiness, simOf, simOfSummary, simulateAttendance, NOTHING, storyOf, storyOfSummary, timelineOf, timelineOfSummary, type SimSource, type Story, type Timeline } from './model';

const Wrapped = lazy(() => import('./Wrapped')), Passport = lazy(() => import('./Passport')), Universe = lazy(() => import('./Universe')), Simulator = lazy(() => import('./Simulator')), TimeMachine = lazy(() => import('./TimeMachine'));
export type Feature = 'film' | 'passport' | 'universe' | 'sim' | 'time';
export type StoryData = { story: Story | null; sim: SimSource | null; timeline: Timeline | null };

export const dataOf = (d: Dashboard): StoryData => { const sim = simOf(d); return { story: storyOf(d), sim: canSimulate(sim) ? sim : null, timeline: timelineOf(d) }; };
export const dataOfSummary = (s: ParentSummary): StoryData => { const sim = simOfSummary(s); return { story: storyOfSummary(s), sim: canSimulate(sim) ? sim : null, timeline: timelineOfSummary(s) }; };
/** Функция есть, только если для неё открыты данные */
export const allowed = (d: StoryData, f: Feature) => (f === 'sim' ? d.sim !== null : f === 'time' ? d.timeline !== null : d.story !== null);
export const hasStory = (s: ParentSummary) => (['film', 'sim', 'time'] as const).some((f) => allowed(dataOfSummary(s), f));

export const StudentStory = ({ dashboard, ...rest }: { dashboard: Dashboard; language: Language; first?: Feature }) => { const data = useMemo(() => dataOf(dashboard), [dashboard]); return <Hub data={data} {...rest} city={<><CityDoor dashboard={dashboard} language={rest.language} /><GameDoor dashboard={dashboard} language={rest.language} /></>} />; };
/** Сводка приходит заново каждые 5 секунд. Пока в ней ничего не поменялось, сцены не перезапускаются */
export const ParentStory = ({ summary, language }: { summary: ParentSummary; language: Language }) => { const same = JSON.stringify(summary), data = useMemo(() => dataOfSummary(JSON.parse(same) as ParentSummary), [same]); return <Hub data={data} language={language} />; };

export function FeatureStage({ feature, data, language, onClose, onOpen }: { feature: Feature; data: StoryData; language: Language; onClose: () => void; onOpen: (f: Feature) => void }) {
  const t = makeT(language);
  // раздел закрыли, пока сцена открыта: она исчезает вместе с данными
  if (!allowed(data, feature)) return null;
  const { story, sim, timeline } = data;
  return (
    <LangContext.Provider value={language}>
      <Guard key={feature} fallback={<Note tone="bad" role="alert">{t('Эта сцена не загрузилась. Нужно обновить страницу.', 'Бұл көрініс жүктелмеді. Бетті жаңарту керек.')}</Note>}>
        <Suspense fallback={<div className="fam-loading" role="status">{t('Открываем…', 'Ашылып жатыр…')}</div>}>
          {feature === 'film' && story && <Wrapped story={story} language={language} onClose={onClose} onPassport={() => onOpen('passport')} />}
          {feature === 'passport' && story && <Passport story={story} language={language} onClose={onClose} />}
          {feature === 'universe' && story && <Universe story={story} language={language} onClose={onClose} />}
          {feature === 'sim' && sim && <Simulator source={sim} language={language} onClose={onClose} />}
          {feature === 'time' && timeline && <TimeMachine timeline={timeline} language={language} onClose={onClose} />}
        </Suspense>
      </Guard>
    </LangContext.Provider>
  );
}
class Guard extends Component<{ fallback: ReactNode; children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  render() { return this.state.bad ? this.props.fallback : this.props.children; }
}

export function Hub({ data, language, first, city }: { data: StoryData; language: Language; first?: Feature; city?: ReactNode }) {
  const t = makeT(language), calm = useCalm();
  const [open, setOpen] = useState<Feature | null>(first ?? null);
  const { story, sim, timeline } = data;
  const emblem = useMemo(() => story && emblemOf(story), [story]);
  const me = (story ?? sim ?? timeline)?.voice !== 'parent';
  const sky: Draw = (c, w, h, time) => { if (!emblem) return; const slim = w < 560, R = slim ? w * 0.42 : h * 0.72; drawEmblem(c, slim ? w - R * 0.8 : w - R * 0.62, slim ? R * 0.62 : h / 2, R, emblem, { t: time * 1.4 }); if (slim) { const g = c.createLinearGradient(0, h * 0.2, 0, h * 0.62); g.addColorStop(0, 'rgb(6 21 26 / 0)'); g.addColorStop(1, 'rgb(6 21 26 / .9)'); c.fillStyle = g; c.fillRect(0, 0, w, h); } };
  const next = story?.workshops.find((w) => w.state === 'next'), r = readiness(next), now = sim?.attendance && simulateAttendance(sim.attendance, NOTHING);
  const skills = story ? passportOf(story).skills : [];
  return (
    <div className="fam-hub">
      {story && emblem && (
        <button type="button" className="fam-hub__film" onClick={() => setOpen('film')}>
          <Canvas draw={sky} calm={calm} still={0} className="fam-hub__sky" />
          <span className="fam-hub__name">{story.firstName}</span>
          <span className="fam-hub__sub">{story.onboarding ? t('Короткий фильм о начале пути', 'Жолдың басы туралы қысқа фильм') : t('Короткий фильм о пути в TUMO', 'TUMO-дағы жол туралы қысқа фильм')}</span>
          <span className="btn btn--lime"><svg className="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>{me ? t('Посмотреть мою историю', 'Оқиғамды көру') : t('Посмотреть историю', 'Оқиғаны көру')}</span>
        </button>
      )}
      {city}
      {story && (
        <button type="button" className="fam-hub__uni" onClick={() => setOpen('universe')}>
          <svg viewBox="0 0 320 170" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><radialGradient id="fam-shade" cx=".32" cy=".28" r=".85"><stop offset="0" stopColor="#fff" stopOpacity=".5" /><stop offset=".35" stopColor="#120B14" stopOpacity="0" /><stop offset="1" stopColor="#120B14" stopOpacity=".92" /></radialGradient></defs>{[0, 1, 2].map((k) => <ellipse key={k} cx="160" cy="85" rx={58 + k * 44} ry={22 + k * 23} />)}{(skills.length ? skills : [null, null, null]).slice(0, 6).map((s, i, all) => { const a = (i / all.length) * Math.PI * 2 + 0.6, k = i % 3; const at = { cx: 160 + Math.cos(a) * (58 + k * 44), cy: 85 + Math.sin(a) * (22 + k * 23), r: 10 + k * 5 }; return <g key={i}><circle {...at} style={{ fill: s ? LOOKS[s.id].color : '#54595F' }} /><circle {...at} fill="url(#fam-shade)" /></g>; })}<circle cx="160" cy="85" r="13" className="is-core" /></svg>
          <span><b>{me ? t('Моя вселенная', 'Менің ғаламым') : t('Вселенная навыков', 'Дағдылар ғаламы')}</b><small>{t('Направления и воркшопы на карте', 'Картадағы бағыттар мен воркшоптар')}</small></span>
        </button>
      )}
      {story && (
        <button type="button" className="fam-hub__pass" onClick={() => setOpen('passport')}>
          <span className="fam-hub__mini" aria-hidden="true"><Canvas calm={calm} still={0} draw={(c, w, h, time) => { if (emblem) drawEmblem(c, w / 2, h * 0.44, w * 0.38, emblem, { t: time }); }} /><i>{story.firstName}</i></span>
          <span><b>{t('Паспорт достижений', 'Жетістіктер паспорты')}</b><small>{t('Карта, которую можно показать', 'Көрсетуге болатын карта')}</small></span>
        </button>
      )}
      {sim && (
        <button type="button" className="fam-hub__sim" onClick={() => setOpen('sim')}>
          <span className="fam-hub__figure sign" aria-hidden="true">{now?.percent != null ? <>{now.percent}<i>%</i></> : r ? <>{r.done}<i>/{r.total}</i></> : '?'}<svg viewBox="0 0 80 40"><path d="M2 20h70M60 8l14 12-14 12" /></svg>?</span>
          <span><b>{t('Что, если?', 'Егер... ше?')}</b><small>{sim.attendance ? t('Посещаемость и готовность в разных сценариях', 'Әр сценарийдегі қатысу мен дайындық') : t('Готовность к воркшопу в разных сценариях', 'Әр сценарийдегі воркшопқа дайындық')}</small></span>
        </button>
      )}
      {timeline && (
        <button type="button" className="fam-hub__time" onClick={() => setOpen('time')}>
          <span className="fam-hub__ruler" aria-hidden="true">{Array.from({ length: 41 }, (_, i) => <i key={i} className={i === 28 ? 'is-now' : i > 28 ? 'is-ahead' : ''} style={{ '--h': 0.28 + 0.62 * Math.abs(Math.sin(i * 1.9) * Math.cos(i * 0.73)) } as CSSProperties} />)}</span>
          <span><b>{t('Машина времени', 'Уақыт машинасы')}</b><small>{t(`С ${fmtDate(timeline.from, language)} ${timeline.from.slice(0, 4)} до планов на ${timeline.to.slice(0, 4)}`, `${timeline.from.slice(0, 4)} жылғы ${fmtDate(timeline.from, language)} бастап ${timeline.to.slice(0, 4)} жоспарларына дейін`)}</small></span>
        </button>
      )}
      <p className="fam-hub__note"><Icon name="shield" />{me ? t('Всё считается в твоём браузере по данным кабинета. Родитель увидит свою версию: только из разделов, которые открыты по ссылке.', 'Бәрі браузеріңде кабинет деректері бойынша есептеледі. Ата-анаң өз нұсқасын көреді: тек сілтемеде ашық бөлімдерден.') : t('История собрана только из разделов, которые открыл ребёнок.', 'Оқиға бала ашқан бөлімдерден ғана құралған.')}</p>
      {open && <FeatureStage feature={open} data={data} language={language} onClose={() => setOpen(null)} onOpen={setOpen} />}
    </div>
  );
}
