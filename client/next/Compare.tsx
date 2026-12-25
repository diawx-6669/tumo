/* Сравнение вариантов следующего воркшопа */
import { useState, type ReactNode } from 'react';
import type { WorkshopOption } from '@shared/contracts';
import { useApp } from '../context';
import { dayShort, fmtDate, placeLabel } from '../i18n';
import { Button, Chip, Dialog, Note } from '../ui';
import { useGoal } from './Goal';

export const LIMIT = 3;
export const togglePick = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : list.length < LIMIT ? [...list, id] : list);

export function Compare({ onClose }: { onClose: () => void }) {
  const { me, t, lang } = useApp();
  const options = me.dashboard.options, { goal, set } = useGoal();
  const [picked, setPicked] = useState(() => options.slice(0, 2).map((o) => o.id));
  const list = options.filter((o) => picked.includes(o.id));
  const rows: [string, (o: WorkshopOption) => ReactNode][] = [
    [t('Дни', 'Күндері'), (o) => o.days.map((x) => dayShort(x, lang)).join(', ')],
    [t('Время', 'Уақыты'), (o) => <>{o.start}–{o.end}{o.sameSlot && <span className="next-block small">{t('Твоя пара', 'Сенің уақытың')}</span>}</>],
    [t('Первый урок', 'Алғашқы сабақ'), (o) => fmtDate(o.firstSession, lang)],
    [t('Кабинет', 'Кабинет'), (o) => placeLabel(o.room, o.floor, lang)],
    [t('Преподаватель', 'Мұғалім'), (o) => o.leader],
    [t('Чего не хватает', 'Не жетпейді'), (o) => (o.missing.length ? <ul>{o.missing.map((m) => <li key={m.id}>{m.title}</li>)}</ul> : t('Всё сдано', 'Бәрі тапсырылды'))],
    [t('Цель', 'Мақсат'), (o) => (goal?.id === o.id ? <Chip tone="ok" icon="check">{t('Твоя цель', 'Сенің мақсатың')}</Chip> : <Button onClick={() => set(o.id)}>{t('Сделать целью', 'Мақсат ету')}<span className="vh">: {o.title}</span></Button>)],
  ];
  return (
    <Dialog title={t('Сравнить воркшопы', 'Воркшоптарды салыстыру')} onClose={onClose}>
      <div className="stack">
        {options.length < 2 ? <Note>{t('Для сравнения нужно хотя бы два варианта, сейчас их меньше.', 'Салыстыру үшін кемінде екі нұсқа керек, қазір одан аз.')}</Note> : (
          <>
            <fieldset className="next-set"><legend>{t(`Выбери два или три: ${list.length}`, `Екі немесе үшеуін таңда: ${list.length}`)}</legend>
              {options.map((o) => <label key={o.id} className="next-check"><input type="checkbox" checked={picked.includes(o.id)} disabled={!picked.includes(o.id) && picked.length >= LIMIT} onChange={() => setPicked(togglePick(picked, o.id))} /><span className="sign">{o.title}</span></label>)}
            </fieldset>
            {list.length < 2 ? <Note>{t('Отметь хотя бы два воркшопа.', 'Кемінде екі воркшопты белгіле.')}</Note> : (
              <table className="next-table">
                <thead><tr><td />{list.map((o) => <th key={o.id} scope="col" className="sign">{o.title}</th>)}</tr></thead>
                <tbody>{rows.map(([name, cell]) => <tr key={name}><th scope="row">{name}</th>{list.map((o) => <td key={o.id}><span className="next-table__of sign small" aria-hidden="true">{o.title}</span><div>{cell(o)}</div></td>)}</tr>)}</tbody>
              </table>
            )}
          </>
        )}
        <p className="small muted">{t('Это подборка, а не запись. Свободные места в данных не указаны, записывает коуч.', 'Бұл іріктеме, жазылу емес. Бос орындар деректерде жоқ, коуч жазады.')}</p>
      </div>
    </Dialog>
  );
}
