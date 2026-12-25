/* «Начни отсюда»: один раз для каждого ученика в этом браузере */
import { useEffect, useState } from 'react';
import type { NavTarget } from '@shared/contracts';
import { useApp } from '../context';
import { describeAction, fmtDay, roomLabel } from '../i18n';
import { Button, Dialog, Icon } from '../ui';

const key = (learnerId: string) => `qadam-start-${learnerId}`;
export const isFirst = (learnerId: string) => { try { return !localStorage.getItem(key(learnerId)); } catch { return false; } };
export const closeForever = (learnerId: string) => { try { localStorage.setItem(key(learnerId), '1'); } catch { /* приватный режим */ } };

export function StartHere() {
  const { me, t, lang, go } = useApp();
  const d = me.dashboard, id = d.learner.id, s = d.nextSession;
  const [open, setOpen] = useState(false);
  // сначала лестница доезжает на место, потом подсказка
  useEffect(() => { if (!isFirst(id)) return; const timer = setTimeout(() => setOpen(true), 1500); return () => clearTimeout(timer); }, [id]);
  if (!open) return null;
  const close = () => { closeForever(id); setOpen(false); };
  const action = describeAction(d.nextAction, lang);
  const steps: { title: string; text: string; to: NavTarget }[] = [
    { title: t('Где твоя пара', 'Сабағың қайда'), text: s ? `${fmtDay(s.date, lang)}, ${s.start}${s.room ? `. ${roomLabel(s.room, lang)}` : ''}` : t('Ближайшее занятие появится в расписании.', 'Жақын сабақ кестеде пайда болады.'), to: s?.room ? { screen: 'map', roomId: s.room } : { screen: 'schedule' } },
    { title: t('Что сдать', 'Не тапсыру керек'), text: action.title, to: d.nextAction.target },
    { title: t('Как показать родителям', 'Ата-анаңа қалай көрсетесің'), text: t('Создай ссылку в разделе «Семья». Пароль им не нужен.', '«Отбасы» бөлімінде сілтеме жаса. Оларға құпиясөз керек емес.'), to: { screen: 'family' } },
  ];
  return (
    <Dialog title={t('Начни отсюда', 'Осыдан баста')} onClose={close}>
      <ol className="start">{steps.map((x, i) => (
        <li key={x.title}><button type="button" onClick={() => { close(); go(x.to); }}><span className="start__n sign" aria-hidden="true">{i + 1}</span><span><b>{x.title}</b><span>{x.text}</span></span><Icon name="right" /></button></li>
      ))}</ol>
      <Button variant="main" wide onClick={close}>{t('Понятно, больше не показывать', 'Түсінікті, енді көрсетпе')}</Button>
    </Dialog>
  );
}
