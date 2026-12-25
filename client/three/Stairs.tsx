import { useEffect, useRef } from 'react';
import { fontsReady } from './kit';
import { StairStage, type StairDoor, type StairStep } from './stairs';

type Props = { steps: StairStep[]; here: number; selected?: number; door: StairDoor | null; onPick?: (i: number) => void; idle?: boolean };

/** Рисунок дублируется списком и ползунком, поэтому для скринридера холст скрыт */
export default function Stairs({ steps, here, selected, door, onPick, idle }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<StairStage | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const shape = JSON.stringify([steps, here, door]);
  useEffect(() => {
    let alive = true;
    fontsReady().then(() => {
      if (!alive || !canvas.current) return;
      stage.current = new StairStage(canvas.current, steps, here, door, { idle, onPick: pick.current ? (i) => pick.current?.(i) : undefined });
      if (selected !== undefined && selected !== here) stage.current.select(selected);
    });
    return () => { alive = false; stage.current?.dispose(); stage.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape, idle]);
  useEffect(() => { if (selected !== undefined) stage.current?.select(selected); }, [selected]);
  return <canvas ref={canvas} key={shape} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />;
}
