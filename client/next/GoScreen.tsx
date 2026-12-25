/* «Иду в TUMO»: один экран, который читается на вытянутой руке */
import { useEffect, useRef } from 'react';
import { useApp } from '../context';
import { describeAction, fmtDay, floorLabel, roomLabel, sessionTitle } from '../i18n';
import { Button, Icon } from '../ui';

export function GoScreen({ onClose }: { onClose: () => void }) {
  const { me, center, t, lang, go } = useApp();
  const d = me.dashboard, s = d.nextSession, ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const el = ref.current; if (el && !el.open) el.showModal(); }, []);
  const room = s?.room ? center?.rooms.find((r) => r.id === s.room) : undefined;
  const plate = s?.room === 'SL2' ? 'SL' : s?.room;
  return (
    <dialog ref={ref} className="next-go on-ink" aria-label={t('Иду в TUMO', 'TUMO-ға барамын')} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="next-go__body">
        <div className="next-go__top"><h2>{t('Иду в TUMO', 'TUMO-ға барамын')}</h2><Button variant="quiet" icon="cross" onClick={onClose}>{t('Закрыть', 'Жабу')}</Button></div>
        {!s ? <p className="next-go__mid">{t(`Ближайших занятий в данных нет. Спроси у коуча: ${d.learner.coach}.`, `Деректерде жақын сабақ жоқ. Коучтан сұра: ${d.learner.coach}.`)}</p> : (
          <>
            <div><p className="next-go__mid">{s.date === d.asOf ? t('Сегодня', 'Бүгін') : fmtDay(s.date, lang)}</p><p className="next-go__time sign num">{s.start}</p><p className="next-go__mid">{t(`до ${s.end}`, `${s.end} дейін`)}, {sessionTitle(s, lang)}</p></div>
            {!s.confirmed && <p className="next-go__warn"><Icon name="alert" />{t('Занятие не подтверждено, уточни у коуча', 'Сабақ расталмаған, коучтан нақтыла')}</p>}
            <div className="next-go__where">
              {plate && <b className={`next-go__room ${/^[\w ]+$/.test(plate) ? 'sign' : ''} ${plate.length > 3 ? 'is-long' : ''}`} aria-hidden="true">{plate}</b>}
              <p className="next-go__mid"><b>{roomLabel(s.room, lang)}</b>{s.floor && <span className="next-block">{floorLabel(s.floor, lang)}</span>}</p>
            </div>
            <p className="next-go__how" lang={room ? 'ru' : undefined}>{room?.howToGet ?? t('Как пройти: нет данных', 'Қалай бару керегі: дерек жоқ')}</p>
          </>
        )}
        <div className="next-go__do"><p>{t('Главное дело', 'Басты іс')}</p><b>{describeAction(d.nextAction, lang).title}</b></div>
        {s?.room && <Button variant="lime" icon="map" onClick={() => { onClose(); go({ screen: 'map', roomId: s.room! }); }}>{t('Показать на карте', 'Картадан көрсету')}</Button>}
      </div>
    </dialog>
  );
}
