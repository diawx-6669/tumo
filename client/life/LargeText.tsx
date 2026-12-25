/* «Крупный текст». Размеры в стилях заданы в пикселях, поэтому при первом включении каждый font-size
   один раз оборачивается в calc(… * var(--life-text, 1)), дальше меняется только класс на <html>.
   zoom не подошёл: с ним 100vw и 100dvh больше экрана */
import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n';
import { Button } from '../ui';
import './life.css';

const KEY = 'qadam-large';
const read = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

/** null: размер относительный и вырастет сам */
export const scaled = (size: string): string | null => (/\d(px|vw)/.test(size) && !size.includes('--life-text') ? `calc(${size} * var(--life-text, 1))` : null);
function scaleRules(rules: CSSRuleList) {
  for (const r of rules) {
    // правила самого крупного режима уже написаны в нужном размере
    if (r instanceof CSSStyleRule && !r.selectorText.includes('life-large')) { const size = scaled(r.style.fontSize); if (size) r.style.fontSize = size; }
    if ('cssRules' in r) scaleRules(r.cssRules as CSSRuleList);
  }
}

/** Рядом с выбором языка: шапка телефона, меню на компьютере, вход и страница родителя */
const PLACES = '.top, .login__top, .side__foot, .fam-page > .row:first-child';

export function LargeText() {
  const t = useT();
  const [on, setOn] = useState(read);
  const [places, setPlaces] = useState<Element[]>([]);
  useLayoutEffect(() => {
    if (on) for (const s of document.styleSheets) try { scaleRules(s.cssRules); } catch { /* чужая таблица стилей, например от расширения браузера */ }
    document.documentElement.classList.toggle('life-large', on);
  }, [on]);
  useEffect(() => {
    // шапка появляется и исчезает вместе со входом и выходом
    const find = () => setPlaces((old) => { const now = [...document.querySelectorAll(PLACES)]; return now.length === old.length && now.every((x, i) => x === old[i]) ? old : now; });
    find();
    const watch = new MutationObserver(find);
    watch.observe(document.getElementById('root')!, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);
  const toggle = () => { setOn(!on); try { localStorage.setItem(KEY, on ? '0' : '1'); } catch { /* приватный режим: до перезагрузки */ } };
  const label = t('Крупный текст', 'Ірі мәтін');
  return places.map((place, i) => createPortal(
    place.matches('.top, .login__top')
      ? <button type="button" className="life-size" aria-pressed={on} aria-label={label} title={label} onClick={toggle}>Аа</button>
      : place.matches('.side__foot') ? <button type="button" className="life-size life-size--wide" aria-pressed={on} onClick={toggle}>{label}</button>
        : <Button className="life-size--page" aria-pressed={on} onClick={toggle}>{label}</Button>,
    place, `size-${i}`));
}
