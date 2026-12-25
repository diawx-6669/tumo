/* Карточка достижений для школы. Рисуется прямо в браузере, на сервер ничего не уходит */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Dashboard, Language } from '@shared/contracts';
import { fmtDate, makeT } from '../i18n';
import { Button, Dialog, Note, toast } from '../ui';
import { achievementHeading, achievementOf, cycleName, wrapText, type Achievement } from './text';

const footerOf = (a: Achievement, language: Language) => makeT(language)(`Данные на ${fmtDate(a.asOf, language)} ${a.asOf.slice(0, 4)}`, `${a.asOf.slice(0, 4)} жылғы ${fmtDate(a.asOf, language)} күнгі деректер`);

async function draw(a: Achievement, language: Language): Promise<Blob | null> {
  const css = getComputedStyle(document.documentElement);
  const color = (name: string) => css.getPropertyValue(name).trim();
  const text = "'Geologica Variable', system-ui, Arial, sans-serif", sign = "'Unbounded Variable', 'Geologica Variable', Arial, sans-serif";
  const font = { brand: `600 34px ${sign}`, name: `700 76px ${text}`, head: `700 46px ${text}`, item: `500 36px ${text}`, small: `400 28px ${text}` };
  // без явной загрузки canvas молча нарисует запасным шрифтом
  await Promise.all(Object.values(font).map((f) => document.fonts.load(f, 'Aa Яя Әғқңөұүһі 19').catch(() => []))); 
  const W = 1200, M = 80, inner = W - 2 * M;
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  if (!c) return null;
  const lines = (f: string, s: string, max: number) => { c.font = f; return wrapText(s, max, (x) => c.measureText(x).width); };
  const name = lines(font.name, a.name, inner), head = lines(font.head, achievementHeading(a, language), inner);
  const items = a.items.map((i) => lines(font.item, i.cycle ? `${i.title}, ${cycleName(i.cycle, language).toLowerCase()}` : i.title, inner - 56));
  const top = 170 + name.length * 88;
  canvas.width = W;
  canvas.height = Math.max(800, top + 60 + head.length * 58 + 34 + items.reduce((h, l) => h + l.length * 46 + 16, 0) + 120);
  c.fillStyle = color('--white'); c.fillRect(0, 0, W, canvas.height);
  c.fillStyle = color('--ink'); c.fillRect(0, 0, W, top);
  c.textBaseline = 'top';
  c.fillStyle = color('--lime'); c.font = font.brand; c.fillText('TUMO Astana', M, 70);
  c.fillStyle = color('--white'); c.font = font.name;
  let y = 138;
  for (const l of name) { c.fillText(l, M, y); y += 88; }
  y = top + 60;
  c.fillStyle = color('--ink'); c.font = font.head;
  for (const l of head) { c.fillText(l, M, y); y += 58; }
  y += 34;
  for (const l of items) {
    c.strokeStyle = color('--ok'); c.lineWidth = 6; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(M + 2, y + 20); c.lineTo(M + 13, y + 31); c.lineTo(M + 33, y + 8); c.stroke();
    c.font = font.item;
    for (const s of l) { c.fillText(s, M + 56, y); y += 46; }
    y += 16;
  }
  c.fillStyle = color('--muted'); c.font = font.small; c.fillText(footerOf(a, language), M, canvas.height - 76);
  return new Promise((done) => canvas.toBlob(done, 'image/png'));
}

export function AchievementCard({ dashboard, language, onClose }: { dashboard: Dashboard; language: Language; onClose: () => void }) {
  const t = makeT(language);
  const a = achievementOf(dashboard);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (a.kind === 'empty') return;
    let made = '', gone = false;
    draw(a, language).then((blob) => {
      if (gone) return;
      if (!blob) return setFailed(true);
      made = URL.createObjectURL(blob);
      setUrl(made);
    }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, [dashboard, language]);

  const root = typeof document === 'undefined' ? null : document.documentElement;
  useEffect(() => () => root?.classList.remove('fam-print-card'), [root]);
  const print = () => {
    root?.classList.add('fam-print-card');
    window.addEventListener('afterprint', () => root?.classList.remove('fam-print-card'), { once: true });
    window.print();
  };
  const save = () => {
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tumo-achievements.png';
    link.click();
    toast(t('Картинка сохраняется', 'Сурет сақталып жатыр'));
  };
  return (
    <Dialog title={t('Карточка для школы', 'Мектепке арналған карточка')} onClose={onClose}>
      {a.kind === 'empty' ? <p>{t('Пройденных воркшопов и принятых активностей пока нет. Карточка появится после первой принятой работы.', 'Аяқталған воркшоп та, қабылданған тапсырма да әзірге жоқ. Карточка алғашқы жұмысың қабылданғаннан кейін пайда болады.')}</p> : (
        <div className="stack">
          <p>{t('На карточке только имя и достижения. Посещаемости, замечаний и друзей на ней нет.', 'Карточкада тек атың мен жетістіктерің бар. Қатысу, ескертулер және достарың көрсетілмейді.')}</p>
          {a.kind === 'activities' && <Note>{t('Пройденных воркшопов пока нет, поэтому здесь принятые активности самообучения.', 'Аяқталған воркшоп әзірге жоқ, сондықтан мұнда өздік оқудың қабылданған тапсырмалары көрсетілген.')}</Note>}
          {failed ? <Note tone="bad" role="alert">{t('Браузер не смог нарисовать картинку. Карточку можно распечатать.', 'Браузер суретті сала алмады. Карточканы басып шығаруға болады.')}</Note>
            : url ? <img className="fam-card-img" src={url} alt={`${a.name}. ${achievementHeading(a, language)}: ${a.items.map((i) => i.title).join(', ')}`} /> : <p role="status">{t('Рисуем карточку…', 'Карточка салынып жатыр…')}</p>}
          <div className="row"><Button variant="main" icon="download" disabled={!url} onClick={save}>{t('Скачать PNG', 'PNG жүктеу')}</Button><Button icon="print" onClick={print}>{t('Распечатать карточку', 'Карточканы басып шығару')}</Button></div>
        </div>
      )}
      {a.kind !== 'empty' && createPortal(<PrintCard a={a} language={language} />, document.body)}
    </Dialog>
  );
}

export const PrintCard = ({ a, language }: { a: Achievement; language: Language }) => (
  <div className="fam-print">
    <p className="sign">TUMO Astana</p>
    <h1>{a.name}</h1>
    <h2>{achievementHeading(a, language)}</h2>
    <ul>{a.items.map((i) => <li key={i.title + i.cycle}>{i.title}{i.cycle && `, ${cycleName(i.cycle, language).toLowerCase()}`}</li>)}</ul>
    <p>{footerOf(a, language)}</p>
  </div>
);
