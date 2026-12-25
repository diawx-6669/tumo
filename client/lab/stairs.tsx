import '@fontsource-variable/geologica';
import '@fontsource-variable/unbounded';
import { createRoot } from 'react-dom/client';
import Stairs from '../three/Stairs';
import type { StairStep } from '../three/stairs';
const S = (s: string): StairStep[] => [...s].map((c, i) => ({ key: String(i), state: ({ d: 'done', w: 'workshop', r: 'rework', p: 'pending', b: 'blocked', t: 'todo' } as const)[c as 'd']! }));
const V = ({ w, h, ...p }: any) => <div style={{ position: 'relative', width: w, height: h, border: '1px solid #345' }}><Stairs {...p} /></div>;
createRoot(document.getElementById('r')!).render(
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
    <V w={620} h={460} steps={S('dddddwdddddrtt')} here={10} door={{ label: '10', open: false }} onPick={() => {}} />
    <V w={620} h={460} steps={S('ddddddwdddddd')} here={12} door={{ label: 'Robotics', open: true }} onPick={() => {}} />
    <V w={340} h={260} steps={S('dddddddb')} here={6} door={{ label: '?', open: false }} onPick={() => {}} />
    <V w={340} h={260} steps={S('ddd')} here={2} door={null} onPick={() => {}} />
    <V w={500} h={260} steps={S('ddddddwdddddd')} here={12} selected={13} door={{ label: '12', open: true }} onPick={() => {}} />
  </div>,
);
