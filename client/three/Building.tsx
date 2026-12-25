import { useEffect, useRef } from 'react';
import type { Center, RoomId } from '@shared/contracts';
import { BuildingStage } from './building';
import { fontsReady } from './kit';

type Props = { center: Center; room: RoomId | null; floor: 2 | 3; stroll: boolean; onPick: (id: RoomId) => void; onArrive: () => void };

export default function Building({ center, room, floor, stroll, onPick, onArrive }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<BuildingStage | null>(null);
  const live = useRef({ room, floor, onPick, onArrive });
  live.current = { room, floor, onPick, onArrive };
  useEffect(() => {
    let alive = true;
    fontsReady().then(() => {
      if (!alive || !canvas.current) return;
      stage.current = new BuildingStage(canvas.current, center.rooms, center.floors, (id) => live.current.onPick(id), () => live.current.onArrive());
      stage.current.focus(live.current.room, live.current.floor);
    });
    return () => { alive = false; stage.current?.dispose(); stage.current = null; };
  }, [center]);
  useEffect(() => { stage.current?.focus(room, floor); }, [room, floor]);
  useEffect(() => { stage.current?.stroll(stroll); }, [stroll]);
  return <canvas ref={canvas} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />;
}
