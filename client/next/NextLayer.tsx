/* Поверх всех экранов: поиск и инструменты */
import { useEffect, useState, type ComponentType } from 'react';
import { useApp } from '../context';
import { onOpenTool, type Tool } from './open';
import { Search } from './Search';
import { SelfCheck } from './SelfCheck';
import { Tour } from './Tour';
import { Book } from './Book';
import { GoScreen } from './GoScreen';
import { Compare } from './Compare';
import { Coach } from './Coach';
import { Timer, TimerPill } from './Timer';
import './next.css';

const VIEW: Record<Tool, ComponentType<{ onClose: () => void }>> = {
  search: Search,
  check: SelfCheck,
  tour: Tour,
  book: Book,
  go: GoScreen,
  compare: Compare,
  coach: Coach,
  timer: Timer,
};

export function NextLayer() {
  const { t } = useApp();
  const [tool, setTool] = useState<Tool | null>(null);
  useEffect(() => onOpenTool(setTool), []);
  useEffect(() => {
    // KeyK, а не буква: сочетание работает и в русской, и в казахской раскладке
    const on = (e: KeyboardEvent) => {
      if (e.code !== 'KeyK' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      // поверх чужого открытого окна второе не ставим
      setTool((now) => (now === 'search' ? null : now || document.querySelector('dialog[open]') ? now : 'search'));
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  const View = tool && VIEW[tool];
  return (
    <>
      {tool !== 'tour' && (
      <div className="next-float no-print">
        <TimerPill />
        <button type="button" className="next-find" aria-keyshortcuts="Control+K Meta+K" onClick={() => setTool('search')}><SearchIcon /><span>{t('Поиск', 'Іздеу')}</span><kbd aria-hidden="true">Ctrl K</kbd></button>
      </div>
      )}
      {View && <View key={tool} onClose={() => setTool(null)} />}
    </>
  );
}
const SearchIcon = () => <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>;
