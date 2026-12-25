import '@fontsource-variable/geologica';
import '@fontsource-variable/unbounded';
import { createRoot } from 'react-dom/client';
import Building from '../three/Building';
import type { Center } from '@shared/contracts';
import { api } from '../api';
await api.login('zhasmin.utebaeva', 'demo2018');
const center: Center = await api.center();
const V = ({ w, h, ...p }: any) => <div style={{ position: 'relative', width: w, height: h, border: '1px solid #ccc' }}><Building center={center} onPick={() => {}} {...p} /></div>;
const q = new URLSearchParams(location.search);
createRoot(document.getElementById('r')!).render(
  q.has('one') ? <V w={900} h={640} room={q.get('one') || null} floor={Number(q.get('f') ?? 3)} /> :
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
    <V w={620} h={460} room="9" floor={3} /><V w={620} h={460} room="14" floor={3} />
    <V w={343} h={360} room="6" floor={3} /><V w={343} h={360} room="Robotics" floor={2} /><V w={343} h={360} room={null} floor={3} />
  </div>,
);
