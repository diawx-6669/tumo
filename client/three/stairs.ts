import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, PlaneGeometry, Raycaster, Shape, Vector2, Vector3 } from 'three';
import { C, damp, flat, makePawn, outline, polyline, reducedMotion, segments, sign, Stage } from './kit';

export type StepState = 'done' | 'workshop' | 'rework' | 'pending' | 'blocked' | 'todo';
export type StairStep = { key: string; state: StepState };
/** Дверь наверху: номер кабинета следующего воркшопа. open — все требования сданы */
export type StairDoor = { label: string; open: boolean };

const TURN = (24 * Math.PI) / 180;
const RISE = 0.36;
const R0 = 0.24;
const R1 = 2.15;
const THICK = 0.13;
const RAIL = 0.95;
/** Куда смотрит выбранная ступень относительно камеры */
const FRONT = 1.12;

const sector = (width: number, r1 = R1, thick = THICK) => {
  const s = new Shape();
  const a = width / 2;
  s.moveTo(Math.cos(-a) * R0, Math.sin(-a) * R0);
  s.lineTo(Math.cos(-a) * r1, Math.sin(-a) * r1);
  s.absarc(0, 0, r1, -a, a, false);
  s.lineTo(Math.cos(a) * R0, Math.sin(a) * R0);
  s.absarc(0, 0, R0, a, -a, true);
  const g = new ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 10 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -thick, 0);
  return g;
};
const fill = (): Record<Exclude<StepState, 'todo'>, [string, string]> => ({
  done: [C.lime, C.limeSide], workshop: [C.white, C.line], pending: [C.amber, C.amberSide], rework: [C.coral, C.coralSide], blocked: [C.coral, C.coralSide],
});

export class StairStage extends Stage {
  private tower = new Group();
  private treads: Mesh[] = [];
  private pawn = new Group();
  private pos: number;
  private target: number;
  private here: number;
  private hop = 0;
  private drag: { x: number; pos: number; moved: boolean } | null = null;
  private ray = new Raycaster();
  private still = reducedMotion();
  private spin = 0;
  private clock = 0;
  /** Дверь и табличка поворачиваются к зрителю: номер кабинета читается с любой ступени */
  private facing: { node: Group; base: number; lean: number }[] = [];
  private doorAt: number | null = null;
  private mark: ReturnType<typeof outline> | null = null;
  private wide = 1;

  constructor(canvas: HTMLCanvasElement, private steps: StairStep[], here: number, door: StairDoor | null, private opts: { onPick?: (i: number) => void; idle?: boolean } = {}) {
    super(canvas, 30);
    this.here = here;
    this.target = here;
    this.pos = this.still ? here : Math.max(-1, here - 6);
    this.scene.add(this.tower);
    this.build(door);
    if (opts.onPick) this.listen();
    this.resize();
  }

  private at(i: number, r: number, y = 0) { return new Vector3(Math.cos(i * TURN) * r, i * RISE + y, -Math.sin(i * TURN) * r); }

  private build(door: StairDoor | null) {
    const n = this.steps.length;
    const top = n + (door ? 1.2 : 0);
    const treadGeo = sector(TURN * 0.94);
    this.steps.forEach((s, i) => {
      const ghost = s.state === 'todo';
      const [cap, side] = ghost ? [C.paper, C.paper] : fill()[s.state as Exclude<StepState, 'todo'>];
      const mesh = new Mesh(treadGeo, ghost ? [flat(cap, 0.07), flat(side, 0.05)] : [flat(cap), flat(side)]);
      mesh.position.y = i * RISE;
      mesh.rotation.y = i * TURN;
      mesh.userData.i = i;
      mesh.add(outline(treadGeo, ghost ? C.paper : C.ink, ghost ? { width: 1.6, opacity: 0.75, dash: [0.1, 0.07] } : { width: 1.8 }));
      if (s.state === 'blocked') mesh.add(this.lock());
      this.treads.push(mesh);
      this.tower.add(mesh);
    });

    // столб кончается у двери и темнее ступеней: в кадре главные ступени и фигурка
    const poleLen = top * RISE + 1.8 + RAIL;
    const pole = new CylinderGeometry(0.11, 0.11, poleLen, 20, 1);
    const poleMesh = new Mesh(pole, flat(C.limeSide));
    poleMesh.position.y = poleLen / 2 - 1.8;
    this.tower.add(poleMesh);

    // перила: пройденная часть сплошная, будущая пунктиром
    const rail = (from: number, to: number) => {
      const pts: Vector3[] = [];
      for (let i = from; i <= to + 1e-6; i += 0.25) pts.push(this.at(i, R1 - 0.06, RAIL));
      return pts;
    };
    if (this.here > 0) this.tower.add(polyline(rail(-0.4, this.here), C.lime, { width: 3.5 }));
    if (n - 1 > this.here) this.tower.add(polyline(rail(Math.max(0, this.here), n - 1 + 0.4), C.paper, { width: 2, opacity: 0.6, dash: [0.14, 0.1] }));
    const posts = (list: number[]) => list.flatMap((i) => [...this.at(i, R1 - 0.06).toArray(), ...this.at(i, R1 - 0.06, RAIL).toArray()]);
    const built = this.steps.map((_, i) => i);
    const solid = built.filter((i) => i <= this.here), ahead = built.filter((i) => i > this.here);
    if (solid.length) this.tower.add(segments(posts(solid), C.lime, { width: 1.6, opacity: 0.75 }));
    if (ahead.length) this.tower.add(segments(posts(ahead), C.paper, { width: 1.3, opacity: 0.4 }));

    if (door) { this.doorAt = n; this.tower.add(this.landing(n, door)); }

    this.pawn.add(makePawn());
    this.tower.add(this.pawn);
    this.placePawn(this.pos);
  }

  /** Площадка с дверью следующего воркшопа */
  private landing(i: number, door: StairDoor) {
    const g = new Group();
    const geo = sector(TURN * 2.4, R1 + 0.25);
    const mesh = new Mesh(geo, door.open ? [flat(C.lime), flat(C.limeSide)] : [flat(C.paper, 0.1), flat(C.paper, 0.06)]);
    mesh.add(outline(geo, door.open ? C.ink : C.paper, door.open ? { width: 1.8 } : { width: 1.8, opacity: 0.85, dash: [0.12, 0.08] }));
    g.add(mesh);
    const frame = new Group();
    const W = 0.98, H = 1.62, t = 0.1;
    const color = door.open ? C.white : C.mist;
    for (const [w, h, x, y] of [[t, H, -W / 2, H / 2], [t, H, W / 2, H / 2], [W + t, t, 0, H]] as const) {
      const box = new BoxGeometry(w, h, t);
      const m = new Mesh(box, flat(color));
      m.position.set(x, y, 0);
      m.add(outline(box, C.ink, { width: 1.4 }));
      frame.add(m);
    }
    const leaf = new BoxGeometry(W - t, H - t / 2, 0.05);
    const leafMesh = new Mesh(leaf, door.open ? flat(C.lime) : flat(C.inkSoft));
    leafMesh.add(outline(leaf, door.open ? C.ink : C.paper, { width: 1.4, opacity: door.open ? 1 : 0.6 }));
    const hinge = new Group();
    hinge.position.set(-(W - t) / 2, (H - t / 2) / 2, 0);
    leafMesh.position.x = (W - t) / 2;
    hinge.add(leafMesh);
    if (door.open) {
      hinge.rotation.y = -2.05;
      const glow = new Mesh(new PlaneGeometry(W - t, H - t / 2), flat(C.lime, 0.28));
      glow.position.set(0, (H - t / 2) / 2, -0.03);
      frame.add(glow);
    }
    frame.add(hinge);
    const plate = new BoxGeometry(1.1, 0.5, 0.08);
    const plateMesh = new Mesh(plate, flat(C.white));
    plateMesh.add(outline(plate, C.ink, { width: 1.8 }));
    plateMesh.position.set(0, H + 0.4, 0);
    const label = sign(door.label, 1.0, 0.44, { size: 0.72 });
    label.position.z = 0.05;
    plateMesh.add(label);
    frame.add(plateMesh);
    frame.position.set(1.42, 0, 0);
    g.add(frame);
    g.position.y = (i + 0.2) * RISE;
    g.rotation.y = (i + 0.72) * TURN;
    this.facing.push({ node: frame, base: g.rotation.y, lean: 0.42 });
    return g;
  }

  private lock() {
    const g = new Group();
    const box = new BoxGeometry(0.34, 0.26, 0.14);
    const body = new Mesh(box, flat(C.ink));
    body.position.y = 0.2;
    const pts: Vector3[] = [];
    for (let a = 0; a <= Math.PI + 0.01; a += Math.PI / 12) pts.push(new Vector3(Math.cos(a) * 0.1, 0.38 + Math.sin(a) * 0.12, 0));
    g.add(body, polyline([new Vector3(0.1, 0.33, 0), ...pts, new Vector3(-0.1, 0.33, 0)], C.ink, { width: 4 }));
    g.position.set(1.55, 0, 0);
    g.rotation.y = Math.PI / 2;
    return g;
  }

  private placePawn(p: number) {
    const i = Math.min(p, this.here);
    const f = i - Math.floor(i);
    const v = this.at(i, 1.32);
    // на каждую ступень фигурка запрыгивает, а не едет
    v.y = (Math.floor(i) + Math.min(1, f * 1.6)) * RISE + Math.sin(Math.min(1, f * 1.25) * Math.PI) * 0.24;
    this.pawn.position.copy(v);
    this.pawn.rotation.y = i * TURN;
  }

  select(i: number) {
    this.target = i;
    if (this.mark) { this.mark.removeFromParent(); this.mark.geometry.dispose(); this.mark = null; }
    const tread = i !== this.here ? this.treads[i] : undefined;
    if (tread) { this.mark = outline(tread.geometry, C.white, { width: 4 }); this.mark.renderOrder = 3; tread.add(this.mark); }
    if (this.still) this.pos = i;
    this.invalidate();
  }

  protected layout(w: number, h: number) { this.wide = w / h; }
  /** Кадр: пара ступеней снизу и, если близко, дверь целиком */
  private frame() {
    const ahead = this.doorAt === null ? 9 : this.doorAt - this.pos;
    const near = Math.max(0, Math.min(1, (6.5 - ahead) / 1.5));
    const topY = 2.1 + near * Math.max(0, (ahead + 0.2) * RISE + 2.35 - 2.1);
    const low = -1.75;
    const tall = Math.max(topY - low, 5.1 / Math.min(1.25, this.wide)), mid = (topY + low) / 2;
    const dist = (tall / 2) / Math.tan((this.camera.fov * Math.PI) / 360) + 1.2;
    const tilt = 0.52;
    this.camera.position.set(0, mid + Math.sin(tilt) * dist, Math.cos(tilt) * dist);
    this.camera.lookAt(0, mid, 0);
  }

  protected tick(dt: number): boolean {
    // на экране входа лестница чуть покачивается: дверь не уходит за столб
    if (this.opts.idle && !this.still) { this.clock += dt; this.spin = Math.sin(this.clock * 0.35) * 0.3; }
    const before = this.pos;
    if (!this.drag) this.pos = dt ? damp(this.pos, this.target, dt, Math.abs(this.target - this.pos) > 3 ? 1.9 : 5) : this.pos;
    if (Math.abs(this.pos - this.target) < 0.002 && !this.drag) this.pos = this.target;
    this.tower.rotation.y = -this.pos * TURN - FRONT + this.spin;
    this.tower.position.y = -this.pos * RISE;
    for (const f of this.facing) f.node.rotation.y = -this.tower.rotation.y - f.base + f.lean;
    this.frame();
    if (this.hop < 1) this.placePawn(this.pos);
    if (this.pos >= this.here - 0.002) this.hop = 1;
    return this.pos !== before || this.pos !== this.target || !!this.drag || (!!this.opts.idle && !this.still);
  }

  private listen() {
    const el = this.canvas;
    el.style.touchAction = 'pan-y';
    el.addEventListener('pointerdown', (e) => { this.drag = { x: e.clientX, pos: this.pos, moved: false }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      if (!this.drag) { el.style.cursor = this.hit(e) === null ? 'grab' : 'pointer'; return; }
      const dx = e.clientX - this.drag.x;
      if (Math.abs(dx) > 6) this.drag.moved = true;
      if (!this.drag.moved) return;
      this.pos = Math.max(0, Math.min(this.steps.length, this.drag.pos - dx / 46));
      this.invalidate();
    });
    const up = (e: PointerEvent) => {
      const d = this.drag;
      this.drag = null;
      if (!d) return;
      const i = d.moved ? Math.round(this.pos) : this.hit(e);
      if (i !== null) { this.select(i); this.opts.onPick?.(i); }
      this.invalidate();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', () => { this.drag = null; this.invalidate(); });
  }
  private hit(e: PointerEvent): number | null {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const h = this.ray.intersectObjects(this.treads, false)[0];
    return h ? (h.object.userData.i as number) : null;
  }
}
