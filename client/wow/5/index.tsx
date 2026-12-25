/* Яркая кнопка игры в «Моей истории». Сама игра грузится только по нажатию */
import { lazy, Suspense, useMemo, useState } from 'react';
import type { Dashboard, Language } from '@shared/contracts';
import { LangContext, makeT } from '../../i18n';
import { LOOKS } from '../../family/story/look';
import { toast } from '../../ui';
import { Guard } from '../4';
import { levelOf } from './level';
import './game.css';

const Game = lazy(() => import('./Game'));

export function GameDoor({ dashboard, language }: { dashboard: Dashboard; language: Language }) {
  const t = makeT(language), [open, setOpen] = useState(false);
  const colors = useMemo(() => levelOf(dashboard).steps.flatMap((s) => (s.lot ? LOOKS[s.lot.skill.id].color : [])).slice(-6), [dashboard]);
  return (
    <LangContext.Provider value={language}>
      <button type="button" className="wow5-door" onClick={() => setOpen(true)}>
        <svg viewBox="0 0 560 230" preserveAspectRatio="xMaxYMid meet" aria-hidden="true">{colors.map((c, i) => <rect key={i} x={50 + (i + 6 - colors.length) * 78} y={188 - (i + 6 - colors.length) * 26} width="70" height="16" rx="6" fill={c} />)}<g transform={`translate(475 54)`} fill="#fff" stroke="#111" strokeWidth="4" strokeLinejoin="round"><path d="M-14 0L-3-34H3L14 0z" /><circle cy="-42" r="11" /></g></svg>
        <span className="wow5-door__name">{t('Игра по твоему пути', 'Сенің жолыңмен ойын')}</span>
        <span className="wow5-door__sub">{t('Платформы это твои работы, наверху дверь', 'Платформалар — сенің жұмыстарың, жоғарыда есік')}</span>
        <span className="btn btn--lime">{t('Играть', 'Ойнау')}</span>
      </button>
      {open && <Guard onFail={() => { setOpen(false); toast(t('Игра не загрузилась. Нужно обновить страницу.', 'Ойын жүктелмеді. Бетті жаңарту керек.')); }}><Suspense fallback={<div className="fam-loading" role="status">{t('Открываем…', 'Ашылып жатыр…')}</div>}><Game dashboard={dashboard} language={language} onClose={() => setOpen(false)} /></Suspense></Guard>}
    </LangContext.Provider>
  );
}
