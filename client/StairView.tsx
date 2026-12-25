import { Component, lazy, Suspense, type ReactNode } from 'react';
import type { StairDoor, StairStep } from './three/stairs';

const Stairs = lazy(() => import('./three/Stairs'));
const hasWebGL = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();

/** Плоская лестница: пока грузится 3D и вместо него, если видеокарты нет */
const FlatStairs = ({ steps, here }: { steps: StairStep[]; here: number }) => {
  const from = Math.max(0, here - 6), shown = steps.slice(from, here + 5);
  return (
    <svg viewBox="0 0 330 240" className="flat-stairs" aria-hidden="true" preserveAspectRatio="xMidYMax meet">
      {shown.map((s, i) => <rect key={s.key} x={8 + i * 29} y={212 - i * 17} width="27" height={20 + i * 17} rx="4" className={`flat-stairs__${s.state}`} />)}
      <g transform={`translate(${21.5 + (here - from) * 29} ${212 - (here - from) * 17})`} className="flat-stairs__me"><path d="M0-30 10 0H-10z" /><circle cy="-32" r="8" /></g>
    </svg>
  );
};
export class Fallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export const canRender3d = hasWebGL;

export function StairView(p: { steps: StairStep[]; here: number; selected?: number; door: StairDoor | null; onPick?: (i: number) => void; idle?: boolean }) {
  const flat = <FlatStairs steps={p.steps} here={p.here} />;
  return <div className="stair-view">{hasWebGL ? <Fallback fallback={flat}><Suspense fallback={flat}><Stairs {...p} /></Suspense></Fallback> : flat}</div>;
}
