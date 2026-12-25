/* QR рядом со свежей ссылкой: адрес живёт только в памяти этого экрана */
import { useMemo } from 'react';
import type { Language } from '@shared/contracts';
import { makeT } from '../i18n';
import { Note } from '../ui';
import { isLocal, qrMatrix, qrPath } from './qr';
import './next.css';

export function ParentQr({ url, language }: { url: string; language: Language }) {
  const t = makeT(language);
  const m = useMemo(() => qrMatrix(url), [url]);
  if (!m) return <Note>{t('Адрес слишком длинный для QR. Отправь его текстом.', 'Мекенжай QR үшін тым ұзын. Оны мәтінмен жібер.')}</Note>;
  const size = m.length + 8;
  return (
    <figure className="next-qr">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t('QR-код со ссылкой для родителя', 'Ата-анаға арналған сілтеменің QR-коды')} shapeRendering="crispEdges"><path d={qrPath(m)} /></svg>
      <figcaption>
        <b>{t('Наведи камеру телефона', 'Телефон камерасын бағытта')}</b>
        <span className="muted">{t('Сводка откроется без ввода адреса. Код нарисован прямо здесь и нигде не сохраняется. Не публикуй его: он открывает твою сводку.', 'Қорытынды мекенжайды термей-ақ ашылады. Код осы жерде салынған және еш жерде сақталмайды. Оны жариялама: ол қорытындыңды ашады.')}</span>
        {isLocal(url) && <Note tone="wait">{t('Сайт запущен на этом компьютере, поэтому с другого телефона код не откроется. На опубликованном сайте он работает.', 'Сайт осы компьютерде іске қосылған, сондықтан код басқа телефоннан ашылмайды. Жарияланған сайтта ол жұмыс істейді.')}</Note>}
      </figcaption>
    </figure>
  );
}
