import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { Center, Language, RoomId } from '@shared/contracts';
import { useApp } from '../context';
import { floorLabel, fmtDay, keep, roomLabel } from '../i18n';
import { canRender3d, Fallback } from '../StairView';
import { TelegramGo } from '../telegram';
import { Button, Note } from '../ui';
import { howTo, routeTo, smooth } from './map/routes';
import { RoomPlate } from './parts';

const Building = lazy(() => import('../three/Building'));
const KK: [string, string][] = [['2 этаж', '2-қабат'], ['3 этаж', '3-қабат'], ['Лифтовая зона', 'Лифт аймағы'], ['Винтовая лестница', 'Бұрандалы баспалдақ'], ['Лестница · WC', 'Баспалдақ · WC'], ['Зона SL', 'SL аймағы'], ['здание «Шар», EXPO', '«Шар» ғимараты, EXPO']];

const PAINT: [string, string][] = [['#0D2226', '#111111'], ['#B7FF96', 'var(--accent)']];

/** Официальная схема организаторов в цветах сайта, поверх неё выделение и путь */
function Plan({ center, floor, room, zoom, lang, onPick }: { center: Center; floor: 2 | 3; room: RoomId | null; zoom: boolean; lang: Language; onPick: (id: RoomId) => void }) {
  const svg = useMemo(() => {
    const raw = center.floors.find((f) => f.floor === floor)!.svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
    return [...PAINT, ...(lang === 'kk' ? KK : [])].reduce((s, [a, b]) => s.replaceAll(a, b), raw);
  }, [center, floor, lang]);
  const r = center.rooms.find((x) => x.id === room && x.floor === floor);
  const pts = r ? smooth(routeTo(r.id)) : [];
  let box = '0 0 1000 1000';
  if (r && zoom) {
    const xs = [...pts.map((p) => p[0]), r.cx - r.w / 2, r.cx + r.w / 2], ys = [...pts.map((p) => p[1]), r.cy - r.h / 2, r.cy + r.h / 2];
    const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 260) + 130;
    box = `${(Math.max(...xs) + Math.min(...xs) - size) / 2} ${(Math.max(...ys) + Math.min(...ys) - size) / 2} ${size} ${size}`;
  }
  return (
    <svg className="plan" viewBox={box} role="group" aria-label={floorLabel(floor, lang)}>
      <g dangerouslySetInnerHTML={{ __html: svg }} aria-hidden="true" />
      {pts.length > 1 && <><polyline key={`a${room}`} className="plan__way plan__way--out" pathLength={1} points={pts.map((p) => p.join()).join(' ')} /><polyline key={`b${room}`} className="plan__way" pathLength={1} points={pts.map((p) => p.join()).join(' ')} /></>}
      {center.rooms.filter((x) => x.floor === floor).map((x) => (
        <g key={x.id} transform={`rotate(${x.angle} ${x.cx} ${x.cy})`} role="button" tabIndex={0} aria-label={roomLabel(x.id, lang)} aria-pressed={x.id === room} className={`plan__room ${x.id === room ? 'is-on' : ''}`}
          onClick={() => onPick(x.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(x.id); } }}>
          <rect x={x.cx - x.w / 2} y={x.cy - x.h / 2} width={x.w} height={x.h} rx={x.kind === 'self-learning' ? 22 : 12} />
        </g>
      ))}
      {r && <text x={r.cx} y={r.cy} className="sign plan__num" textAnchor="middle" dominantBaseline="central" fontSize={r.kind === 'workshop' ? (r.id.length > 2 ? 20 : 26) : 18}>{r.kind === 'self-learning' ? 'SL' : r.id}</text>}
    </svg>
  );
}

export function MapScreen({ roomId }: { roomId: string | null }) {
  const { me, center, t, lang, go } = useApp();
  const d = me.dashboard;
  const wanted = center?.rooms.find((r) => r.id === roomId) ?? null;
  const [floor, setFloor] = useState<2 | 3>(wanted?.floor ?? 3);
  const [mode, setMode] = useState<'3d' | 'plan'>(canRender3d ? '3d' : 'plan');
  const [zoom, setZoom] = useState(false);
  const [stroll, setStroll] = useState<'off' | 'go' | 'there'>('off');
  useEffect(() => setStroll('off'), [roomId, floor, mode]);
  useEffect(() => { if (wanted) setFloor(wanted.floor); }, [wanted]);
  if (!center) return <p role="status">{t('Загружаем схему…', 'Сызба жүктелуде…')}</p>;
  const room = wanted && wanted.floor === floor ? wanted : null;
  const pick = (id: RoomId) => go({ screen: 'map', roomId: id }, true);
  const here = room ? d.sessions.filter((s) => s.date >= d.asOf && s.room === room.id && s.confirmed).slice(0, 3) : [];
  const mine = [...new Set(d.sessions.filter((s) => s.date >= d.asOf && s.room).map((s) => s.room!))];
  const plan = <Plan center={center} floor={floor} room={room?.id ?? null} zoom={zoom} lang={lang} onPick={pick} />;
  return (
    <div className="mapx">
      <header className="row row--between">
        <h1>{room ? roomLabel(room.id, lang) : t('Карта центра', 'Орталық картасы')}</h1>
        <div className="row">
          <div className="tabs" role="group" aria-label={t('Этаж', 'Қабат')}>{([2, 3] as const).map((f) => <button key={f} type="button" aria-pressed={floor === f} onClick={() => { setFloor(f); if (wanted && wanted.floor !== f) go('map', true); }}>{floorLabel(f, lang)}</button>)}</div>
          {canRender3d && <div className="tabs" role="group" aria-label={t('Вид', 'Көрініс')}><button type="button" aria-pressed={mode === '3d'} onClick={() => setMode('3d')}>3D</button><button type="button" aria-pressed={mode === 'plan'} onClick={() => setMode('plan')}>{t('План', 'Жоспар')}</button></div>}
        </div>
      </header>
      <div className="mapx__stage card">
        {mode === '3d' ? <Fallback fallback={plan}><Suspense fallback={null}><Building center={center} room={room?.id ?? null} floor={floor} stroll={stroll !== 'off' && !!room} onPick={pick} onArrive={() => setStroll('there')} /></Suspense></Fallback> : plan}
        {mode === 'plan' && room && <Button className="mapx__zoom" icon="eye" onClick={() => setZoom(!zoom)}>{zoom ? t('Весь этаж', 'Бүкіл қабат') : t('Приблизить', 'Жақындату')}</Button>}
        {mode === '3d' && room && stroll !== 'off' && <p className="mapx__here" role="status">{stroll === 'there' ? t('Ты на месте', 'Орныңа жеттің') : t('Идём от винтовой лестницы', 'Бұрандалы баспалдақтан бара жатырмыз')}<b>{roomLabel(room.id, lang)}</b></p>}
        {mode === '3d' && room && <div className="mapx__tools">
          {stroll === 'off' ? <><Button icon="redo" onClick={() => go('map', true)}>{t('Весь этаж', 'Бүкіл қабат')}</Button><Button variant="lime" icon="eye" onClick={() => setStroll('go')}>{t('Пройти самому', 'Өзің жүріп өт')}</Button></>
            : <Button onClick={() => setStroll('off')}>{t('Вид сверху', 'Жоғарыдан қарау')}</Button>}
        </div>}
      </div>
      <aside className="stack">
        {room ? (
          <section className={`card ${room.kind === 'workshop' ? 'card--room' : room.kind === 'self-learning' ? 'card--sl' : ''} howto`}>
            <RoomPlate room={room.id} size={104} />
            <div className="stack stack--s">
              <h2>{t('Как пройти', 'Қалай бару керек')}</h2>
              <p>{keep(floorLabel(room.floor, lang))}. {howTo(room, lang)}.</p>
              {room.kind === 'self-learning' && <p>{t('Закреплённых мест нет: садись за любой свободный стол.', 'Бекітілген орын жоқ: кез келген бос үстелге отыр.')}</p>}
              <p className="small muted">{t('Линия показывает путь от винтовой лестницы по схеме, а не по геолокации.', 'Сызық бұрандалы баспалдақтан сызба бойынша жолды көрсетеді, геолокация емес.')}</p>
            </div>
          </section>
        ) : <Note icon="map" title={t('Выбери кабинет', 'Кабинетті таңда')}>{t('Нажми на комнату на схеме или в списке: покажем путь от винтовой лестницы.', 'Сызбадан немесе тізімнен бөлмені бас: бұрандалы баспалдақтан жолды көрсетеміз.')}</Note>}
        {room && /^[A-Za-z0-9]{1,8}$/.test(room.id) && <div className="row"><TelegramGo target={`map_${room.id}`}>{t('Открыть маршрут в Telegram', 'Жолды Telegram-да ашу')}</TelegramGo></div>}
        {here.length > 0 && <section className="card stack stack--s"><h2>{t('Твои занятия здесь', 'Осындағы сабақтарың')}</h2><ul className="stack stack--s">{here.map((s) => <li key={s.date}><b className="num">{s.start}</b> {fmtDay(s.date, lang)}</li>)}</ul></section>}
        <section className="card stack stack--s">
          <h2>{t('Все кабинеты', 'Барлық кабинеттер')}</h2>
          {([3, 2] as const).map((f) => (
            <div key={f} className="stack stack--s"><h3 className="muted">{floorLabel(f, lang)}</h3>
              <div className="rooms">{center.rooms.filter((r) => r.floor === f).map((r) => <button key={r.id} type="button" className={`rooms__b rooms__b--${r.kind} ${mine.includes(r.id) ? 'is-mine' : ''}`} aria-pressed={r.id === room?.id} onClick={() => pick(r.id)}><span className={/^[\w]+$/.test(r.id) ? 'sign' : ''}>{r.id === 'SL2' ? 'SL' : r.id}</span>{mine.includes(r.id) && <span className="vh">{t('твой кабинет', 'сенің кабинетің')}</span>}</button>)}</div></div>
          ))}
          <p className="small muted"><span className="dot" />{t('Здесь у тебя занятия', 'Мұнда сабағың бар')}</p>
        </section>
      </aside>
    </div>
  );
}
