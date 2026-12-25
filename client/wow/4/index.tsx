/* Яркая кнопка в «Моей истории». Сама сцена и three грузятся только по нажатию */
import { Component, lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import type { Dashboard, Language } from '@shared/contracts';
import { LangContext, makeT } from '../../i18n';
import { Canvas } from '../../family/story/engine';
import { toast } from '../../ui';
import { emblemOf } from '../../family/story/look';
import { storyOf } from '../../family/story/model';
import { drawFlat } from './flat';
import { planOf } from './plan';
import './city.css';

const City = lazy(() => import('./City'));
export class Guard extends Component<{ onFail: () => void; children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.bad ? null : this.props.children; }
}

export function CityDoor({ dashboard, language }: { dashboard: Dashboard; language: Language }) {
  const t = makeT(language), [open, setOpen] = useState(false), plan = useMemo(() => planOf(dashboard), [dashboard]), mark = useMemo(() => emblemOf(storyOf(dashboard)), [dashboard]);
  return (
    <LangContext.Provider value={language}>
      <button type="button" className="wow4-door" onClick={() => setOpen(true)}>
        <Canvas calm still={0} draw={(c, w, h) => { const slim = w < 560; c.translate(slim ? 0 : w * 0.4, 0); drawFlat(c, slim ? w : w * 0.6, slim ? h * 0.76 : h, plan, mark); }} />
        <span className="wow4-door__name">{plan.village ? t('Твоя деревня', 'Сенің ауылың') : t('Твой город', 'Сенің қалаң')}</span>
        <span className="wow4-door__sub">{t('Построен из твоих работ и воркшопов', 'Жұмыстарың мен воркшоптарыңнан салынған')}</span>
        <span className="btn btn--lime">{plan.village ? t('Построить деревню', 'Ауылды салу') : t('Построить город', 'Қаланы салу')}</span>
      </button>
      {open && <Guard onFail={() => { setOpen(false); toast(t('Город не загрузился. Нужно обновить страницу.', 'Қала жүктелмеді. Бетті жаңарту керек.')); }}><Suspense fallback={<div className="fam-loading" role="status">{t('Открываем…', 'Ашылып жатыр…')}</div>}><City dashboard={dashboard} language={language} onClose={() => setOpen(false)} /></Suspense></Guard>}
    </LangContext.Provider>
  );
}
