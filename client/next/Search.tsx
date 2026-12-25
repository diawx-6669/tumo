import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useApp } from '../context';
import { Dialog, Icon } from '../ui';
import { buildIndex, search, type Entry } from './find';
import { openTool } from './open';

export function Search({ onClose }: { onClose: () => void }) {
  const { me, center, t, lang, go } = useApp();
  const [query, setQuery] = useState(''), [at, setAt] = useState(0);
  const id = useId(), input = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null);
  const index = useMemo(() => buildIndex(me.dashboard, center, lang), [me.dashboard, center, lang]);
  const found = useMemo(() => search(index, query), [index, query]);
  // окно открывается позже и само ставит фокус на «Закрыть»
  useEffect(() => { const timer = window.setTimeout(() => input.current?.focus(), 0); return () => window.clearTimeout(timer); }, []);
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: 'nearest' }); }, [at, found]);

  const pick = (e: Entry | undefined) => { if (!e) return; onClose(); if ('tool' in e.to) openTool(e.to.tool); else go(e.to.go); };
  const key = (e: KeyboardEvent) => {
    const n = found.length;
    if (e.nativeEvent.isComposing || !n) return;
    if (e.key === 'ArrowDown') setAt((at + 1) % n); else if (e.key === 'ArrowUp') setAt((at + n - 1) % n);
    else if (e.key === 'Enter') pick(found[at]); else return;
    e.preventDefault();
  };
  return (
    <Dialog title={t('Поиск по кабинету', 'Кабинеттен іздеу')} onClose={onClose}>
      <div className="stack next-search">
        <input ref={input} className="input" type="search" enterKeyHint="go" autoComplete="off" role="combobox" aria-expanded={found.length > 0} aria-controls={`${id}l`} aria-activedescendant={found[at] ? `${id}${at}` : undefined} aria-autocomplete="list"
          aria-label={t('Что найти', 'Нені іздейміз')} placeholder={t('Активность, кабинет, раздел', 'Тапсырма, кабинет, бөлім')} value={query} onChange={(e) => { setQuery(e.target.value); setAt(0); }} onKeyDown={key} />
        <p className="vh" role="status">{found.length ? t(`Найдено: ${found.length}`, `Табылды: ${found.length}`) : ''}</p>
        {found.length ? (
          <ul ref={list} id={`${id}l`} role="listbox" aria-label={t('Результаты', 'Нәтижелер')}>
            {found.map((e, i) => <li key={e.key} id={`${id}${i}`} role="option" aria-selected={i === at} onPointerMove={() => i !== at && setAt(i)} onClick={() => pick(e)}><Icon name={e.icon} /><span><b>{e.title}</b><span className="muted small">{e.note}</span></span></li>)}
          </ul>
        ) : <p role="status">{t('Ничего не нашлось. Попробуй другое слово.', 'Ештеңе табылмады. Басқа сөзді көр.')}</p>}
      </div>
    </Dialog>
  );
}
