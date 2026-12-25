/* Поверх всех экранов: поиск и инструменты */
import { useEffect, useState, type ComponentType } from 'react';
import { findAway, onOpenTool, type Tool } from './open';
import { FindButton } from './FindButton';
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
  const [away, setAway] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 8) return;
      setAway(findAway(last, y, window.innerHeight, document.documentElement.scrollHeight));
      last = y;
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const View = tool && VIEW[tool];
  return (
    <>
      {tool !== 'tour' && (
      <div className={`next-float no-print ${away ? 'is-away' : ''}`}>
        <TimerPill />
        <FindButton />
      </div>
      )}
      {View && <View key={tool} onClose={() => setTool(null)} />}
    </>
  );
}
