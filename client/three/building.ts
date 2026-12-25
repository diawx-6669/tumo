import { CylinderGeometry, ExtrudeGeometry, Group, Mesh, PlaneGeometry, Raycaster, Shape, Vector2, Vector3, type Object3D } from 'three';
import type { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import type { FloorMap, Room, RoomId } from '@shared/contracts';
import { routeTo, smooth } from '../screens/map/routes';
import { C, damp, ease, flat, freeTree, makePawn, outline, polyline, reducedMotion, segments, sign, Stage } from './kit';

const K = 100;
const X = (x: number) => (x - 500) / K;
const Z = (y: number) => (y - 505) / K;
const GAP = 3;
const DISC = 4.7;
const WHOLE = DISC + 0.15;
const FAR = 27;
const FOV = 30;
const WIDE = 64;
/** Высота глаз и во сколько раз растут стены, пока идём */
const EYES = 0.4;
const TALL = 2.1;
const levelOf = (floor: 2 | 3) => (floor === 3 ? GAP : 0);

type Box = { x: number; y: number; w: number; h: number; r: number };
type FloorPlan = { floor: 2 | 3; cores: Box[]; lift: Box; stairs: { x: number; y: number }; tables: { x: number; y: number }[]; walls: string[] };

/** Стены, лифты и столы читаем из SVG организаторов, а не перерисовываем на глаз */
const readPlan = ({ floor, svg }: FloorMap): FloorPlan => {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const n = (el: Element | null, a: string) => Number(el?.getAttribute(a) ?? 0);
  const box = (el: Element | null): Box => ({ x: n(el, 'x'), y: n(el, 'y'), w: n(el, 'width'), h: n(el, 'height'), r: n(el, 'rx') });
  const c = doc.querySelector('#stairs circle');
  return {
    floor, cores: ['#core-left rect', '#core-right rect'].map((q) => box(doc.querySelector(q))), lift: box(doc.querySelector('#elevators')),
    stairs: { x: n(c, 'cx'), y: n(c, 'cy') }, tables: [...doc.querySelectorAll('[data-room^="SL"] circle')].map((t) => ({ x: n(t, 'cx'), y: n(t, 'cy') })),
    walls: [...doc.querySelectorAll('svg > path')].map((p) => p.getAttribute('d') ?? ''),
  };
};

const slab = (w: number, h: number, r: number, tall: number) => {
  const s = new Shape();
  const x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y).lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r).lineTo(x + w, y + h - r).quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    .lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r).lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y);
  const g = new ExtrudeGeometry(s, { depth: tall, bevelEnabled: false, curveSegments: 6 });
  g.rotateX(-Math.PI / 2);
  return g;
};

/** 0, когда виден этаж, 1, когда снаружи виден весь «Шар». Считаем от кадра «весь этаж»: на узком экране камера и так стоит далеко */
export const outside = (r: number, whole: number) => Math.max(0, Math.min(1, (r - whole - 0.5) / Math.max(1, FAR - whole - 0.5)));

/** Точка сцены внутри комнаты с учётом её поворота */
type Solid = Pick<Room, 'cx' | 'cy' | 'w' | 'h' | 'angle'>;
const inside = (p: Vector3, r: Solid) => {
  const a = (r.angle * Math.PI) / 180, dx = p.x - X(r.cx), dz = p.z - Z(r.cy);
  return Math.abs(dx * Math.cos(a) + dz * Math.sin(a)) < r.w / K / 2 && Math.abs(-dx * Math.sin(a) + dz * Math.cos(a)) < r.h / K / 2;
};

type Cam = { x: number; y: number; z: number; r: number; az: number; el: number };
type RoomNode = { room: Room; group: Group; body: Mesh | null; label: Object3D; plate: Object3D };

export class BuildingStage extends Stage {
  private floors = new Map<2 | 3, Group>();
  private rooms = new Map<RoomId, RoomNode>();
  private labels: { node: Object3D; base: number }[] = [];
  private cage: LineSegments2;
  private cam: Cam = { x: 0, y: 1.5, z: 0, r: FAR, az: -0.7, el: 0.3 };
  private from: Cam | null = null;
  private to: Cam = { ...this.cam };
  private fly = 1;
  /** Здание целиком показываем один раз за вход, дальше камера сразу у этажа */
  private static introSeen = false;
  private pause = 0;
  /** До первого focus() размер кадра не двигает камеру, иначе влёта не видно */
  private ready = false;
  private flyTime = 1;
  private route: { group: Group; lines: { geometry: { instanceCount: number } }[]; pts: Vector3[]; pawn: Group } | null = null;
  private walk = 1;
  private picked: RoomNode | null = null;
  private still = reducedMotion();
  private drag: { x: number; az: number; moved: boolean } | null = null;
  private ray = new Raycaster();
  private fit = 1;
  /** Крышка: 0 — третий этаж на месте, 1 — отъехал и открыл второй */
  private lid: number | null = null;
  /** Прогулка от первого лица: walked 0…1 вдоль маршрута, eye 0…1 — насколько камера опустилась к глазам */
  private strolling = false;
  private walked = 0;
  private eye = 0;
  private blocks: Mesh[] = [];
  private doors = new Map<RoomId, { node: Group; front: Vector3; fov: number }>();
  private focusOn: { room: RoomId | null; floor: 2 | 3 } = { room: null, floor: 3 };

  constructor(canvas: HTMLCanvasElement, rooms: Room[], maps: FloorMap[], private onPick: (id: RoomId) => void, private onArrive: () => void) {
    super(canvas, FOV);
    for (const m of maps) this.buildFloor(readPlan(m), rooms.filter((r) => r.floor === m.floor));
    this.cage = this.sphere();
    this.scene.add(this.cage);
    if (BuildingStage.introSeen) this.cam = { ...this.cam, r: 15, az: -0.35, el: 0.7 };
    this.listen();
    this.resize();
  }

  /** Здание «Шар»: меридианы и параллели */
  private sphere() {
    const R = 6.5, cy = 1.5, pts: number[] = [];
    const p = (lat: number, lon: number) => [Math.cos(lat) * Math.cos(lon) * R, cy + Math.sin(lat) * R, Math.cos(lat) * Math.sin(lon) * R];
    const N = 40;
    for (let m = 0; m < 14; m++) for (let i = 0; i < N; i++) { const lon = (m / 14) * Math.PI * 2; pts.push(...p((i / N - 0.5) * Math.PI, lon), ...p(((i + 1) / N - 0.5) * Math.PI, lon)); }
    for (const lat of [-1.05, -0.7, -0.35, 0, 0.35, 0.7, 1.05]) for (let i = 0; i < 64; i++) pts.push(...p(lat, (i / 64) * Math.PI * 2), ...p(lat, ((i + 1) / 64) * Math.PI * 2));
    const line = segments(pts, C.muted, { width: 1.1, opacity: 0.55 });
    line.material.depthWrite = false;
    return line;
  }

  private buildFloor(plan: FloorPlan, rooms: Room[]) {
    const g = new Group();
    g.position.y = levelOf(plan.floor);
    const disc = new CylinderGeometry(DISC, DISC, 0.14, 128);
    disc.translate(0, -0.07, 0);
    const base = new Mesh(disc, [flat(C.line), flat(C.paper), flat(C.line)]);
    base.add(outline(disc, C.ink, { width: 2.4 }));
    g.add(base);

    for (const d of plan.walls) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      const len = path.getTotalLength(), pts: Vector3[] = [];
      for (let i = 0; i <= 48; i++) { const q = path.getPointAtLength((len * i) / 48); if (Math.hypot(X(q.x), Z(q.y)) <= DISC) pts.push(new Vector3(X(q.x), 0.02, Z(q.y))); }
      if (pts.length > 1) g.add(polyline(pts, C.ink, { width: 1.8 }));
    }
    const block = (b: Box, tall: number, top: string, side: string, line: string, width: number) => {
      const geo = slab(b.w / K, b.h / K, b.r / K, tall);
      const m = new Mesh(geo, [flat(top), flat(side)]);
      m.add(outline(geo, line, { width }));
      m.position.set(X(b.x + b.w / 2), 0, Z(b.y + b.h / 2));
      g.add(m);
      this.blocks.push(m);
      return m;
    };
    for (const c of plan.cores) block(c, 0.36, C.mist, C.line, C.line, 1.4);
    const lift = block(plan.lift, 0.46, C.ink, C.inkSoft, C.ink, 1.4);
    const icon = new Group();
    icon.add(segments([-0.2, 0, -0.26, 0.2, 0, -0.26, 0.2, 0, -0.26, 0.2, 0, 0.26, 0.2, 0, 0.26, -0.2, 0, 0.26, -0.2, 0, 0.26, -0.2, 0, -0.26, -0.09, 0, -0.05, 0, 0, -0.15, 0, 0, -0.15, 0.09, 0, -0.05, -0.09, 0, 0.05, 0, 0, 0.15, 0, 0, 0.15, 0.09, 0, 0.05], C.lime, { width: 2.4 }));
    icon.position.y = 0.48;
    lift.add(icon);
    this.labels.push({ node: icon, base: 0 });

    const stairs = new Mesh(new CylinderGeometry(0.26, 0.26, 0.1, 40), [flat(C.limeSide), flat(C.lime), flat(C.limeSide)]);
    stairs.add(outline(stairs.geometry, C.ink, { width: 1.8 }));
    const spiral: Vector3[] = [];
    for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 3.4; spiral.push(new Vector3(Math.cos(a) * (0.2 - i * 0.004), 0.06, Math.sin(a) * (0.2 - i * 0.004))); }
    stairs.add(polyline(spiral, C.ink, { width: 1.8 }));
    stairs.position.set(X(plan.stairs.x), 0.05, Z(plan.stairs.y));
    g.add(stairs);

    for (const room of rooms) {
      const group = new Group();
      group.position.set(X(room.cx), 0, Z(room.cy));
      const angle = (-room.angle * Math.PI) / 180;
      const w = room.w / K, h = room.h / K;
      const zone = room.kind === 'self-learning';
      const geo = slab(w, h, zone ? 0.22 : 0.12, zone ? 0.05 : 0.3);
      const body = new Mesh(geo, zone ? [flat(C.sl), flat(C.green)] : [flat(room.kind === 'cafe' ? C.mist : C.white), flat(C.mist)]);
      body.rotation.y = angle;
      body.userData.room = room.id;
      body.add(outline(geo, zone ? C.green : room.kind === 'cafe' ? C.muted : C.ink, zone ? { width: 2.2, dash: [0.1, 0.06] } : { width: 2 }));
      group.add(body);
      if (zone) {
        for (const t of plan.tables) {
          const cyl = new CylinderGeometry(0.13, 0.13, 0.12, 24);
          const m = new Mesh(cyl, flat(C.white));
          m.add(outline(cyl, C.green, { width: 1.6 }));
          m.position.set(X(t.x) - group.position.x, 0.11, Z(t.y) - group.position.z);
          group.add(m);
        }
      }
      const text = zone ? 'SL' : room.id;
      const label = new Group();
      const plate = sign(text, zone ? 0.6 : room.id.length > 2 ? 1.2 : 0.62, zone ? 0.24 : room.id.length > 2 ? 0.4 : 0.34, { size: room.id.length > 2 ? 0.7 : 0.92 });
      plate.rotation.x = -Math.PI / 2;
      label.add(plate);
      label.position.set(0, zone ? 0.07 : 0.315, zone ? 0.5 : 0);
      group.add(label);
      this.labels.push({ node: label, base: 0 });
      this.rooms.set(room.id, { room, group, body, label, plate });
      this.addDoor(room, group, angle, [...rooms.filter((r) => r !== room), ...[...plan.cores, plan.lift].map((b) => ({ cx: b.x + b.w / 2, cy: b.y + b.h / 2, w: b.w, h: b.h, angle: 0 }))]);
      g.add(group);
    }
    this.floors.set(plan.floor, g);
    this.scene.add(g);
  }

  /** Дверь на той стене, к которой ведёт маршрут. Видна только на прогулке */
  private addDoor(room: Room, group: Group, angle: number, walls: Solid[]) {
    const end = routeTo(room.id).at(-1);
    if (!end) return;
    const zone = room.kind === 'self-learning', hw = room.w / K / 2, hh = room.h / K / 2;
    const local = new Vector3(X(end[0]) - group.position.x, 0, Z(end[1]) - group.position.z).applyAxisAngle(new Vector3(0, 1, 0), -angle);
    const side = Math.abs(local.x) / hw > Math.abs(local.z) / hh;
    const out = side ? new Vector3(Math.sign(local.x), 0, 0) : new Vector3(0, 0, Math.sign(local.z));
    const along = Math.max(-1, Math.min(1, side ? local.z / hh : local.x / hw)) * 0.45;
    const at = side ? new Vector3(out.x * (hw + 0.004), 0, along * hh) : new Vector3(along * hw, 0, out.z * (hh + 0.004));
    const turn = (v: Vector3) => v.applyAxisAngle(new Vector3(0, 1, 0), angle);
    const node = new Group();
    if (!zone) {
      const leaf = new PlaneGeometry(0.24, 0.42), knob = new PlaneGeometry(0.02, 0.06), face = new PlaneGeometry(0.34, 0.13);
      const door = new Mesh(leaf, flat(C.ink)), handle = new Mesh(knob, flat(C.white)), board = new Mesh(face, flat(C.white));
      board.add(outline(face, C.ink, { width: 2 }));
      door.position.y = 0.21; handle.position.set(0.08, 0.2, 0.004); board.position.set(0, 0.515, 0.004);
      const text = sign(room.id, room.id.length > 2 ? 0.32 : 0.2, 0.11, { size: room.id.length > 2 ? 0.7 : 0.92 });
      text.position.set(0, 0.515, 0.01);
      node.add(door, handle, board, text);
    }
    node.position.copy(turn(at.clone()));
    node.rotation.y = angle + Math.atan2(out.x, out.z);
    node.visible = false;
    group.add(node);
    const front = (d: number) => turn(at.clone().addScaledVector(out, d)).add(group.position);
    // отходим от двери, пока не упрёмся в соседнюю стену; где тесно, угол обзора шире
    let back = 0.14;
    while (back < (zone ? 0.35 : 0.62) && !walls.some((r) => inside(front(back + 0.06), r))) back += 0.02;
    this.doors.set(room.id, { node, front: front(back), fov: zone ? WIDE : Math.max(WIDE, Math.min(118, (2 * Math.atan(0.32 / back) * 180) / Math.PI)) });
  }

  /** Показать комнату и путь до неё либо весь этаж */
  focus(roomId: RoomId | null, floor: 2 | 3, instant = false) {
    this.ready = true;
    this.strolling = false;
    this.focusOn = { room: roomId, floor };
    if (this.picked) { this.paint(this.picked, false); this.picked.plate.visible = true; }
    this.picked = roomId ? this.rooms.get(roomId) ?? null : null;
    if (this.picked) this.paint(this.picked, true);
    if (this.route) { this.route.group.removeFromParent(); freeTree(this.route.group); this.route = null; }
    if (this.picked) this.route = this.drawRoute(this.picked.room);
    this.walk = this.still || instant ? 1 : 0;
    this.aim(instant || this.still);
  }

  /** Пройти выбранный маршрут на высоте глаз или вернуться к виду сверху */
  stroll(on: boolean) {
    if (on && !this.route) return;
    this.strolling = on;
    this.walked = on && !this.still ? 0 : 1;
    if (this.still) this.eye = on ? 1 : 0;
    if (on && this.still) this.onArrive();
    this.invalidate();
  }

  /** Стены растут, номера кабинетов встают вертикально и поворачиваются к идущему */
  private upright(k: number, wide = WIDE) {
    this.camera.fov = FOV + (wide - FOV) * k;
    this.camera.near = 0.1 - 0.08 * k;
    this.camera.updateProjectionMatrix();
    for (const b of this.blocks) b.scale.y = 1 + (TALL - 1) * k;
    for (const d of this.doors.values()) { d.node.visible = k > 0.02; d.node.scale.y = Math.max(0.01, k); }
    for (const r of this.rooms.values()) {
      if (r.room.kind === 'self-learning') continue;
      if (r.body) r.body.scale.y = 1 + (TALL - 1) * k;
      r.plate.visible = r !== this.picked || k < 0.5;
      r.plate.rotation.x = (-Math.PI / 2) * (1 - k);
      r.label.position.y = 0.3 * (1 + (TALL - 1) * k) + 0.015 + 0.2 * k;
      const w = r.group.getWorldPosition(new Vector3());
      r.label.rotation.y = Math.atan2(this.camera.position.x - w.x, this.camera.position.z - w.z) * k + this.cam.az * (1 - k);
    }
  }

  /** Кадр прогулки поверх обычной камеры. eye смешивает два вида, поэтому вход и выход плавные */
  private step(dt: number): boolean {
    const goal = this.strolling ? 1 : 0;
    if (!this.eye && !goal) { if (this.camera.fov !== FOV) this.upright(0); return false; }
    this.eye = goal > this.eye ? Math.min(1, this.eye + dt / 1.3) : Math.max(0, this.eye - dt / 0.9);
    const pts = this.route?.pts;
    if (!pts || pts.length < 2 || !this.picked) { this.eye = 0; this.upright(0); return false; }
    if (this.strolling && this.eye === 1 && this.walked < 1) {
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += pts[i]!.distanceTo(pts[i - 1]!);
      this.walked = Math.min(1, this.walked + dt / Math.max(4, Math.min(9, len * 1.5)));
      if (this.walked === 1) this.onArrive();
    }
    const n = pts.length - 1, at = this.walked * Math.max(1, n - 5), k = ease(this.eye);
    const on = (q: number) => { const i = Math.min(n - 1, Math.floor(q)); return new Vector3().lerpVectors(pts[i]!, pts[i + 1]!, Math.min(1, q - i)); };
    const base = levelOf(this.picked.room.floor);
    const pos = on(at), look = on(Math.min(n, at + 9));
    pos.y = base + EYES + Math.sin(this.walked * n * 0.55) * 0.012;
    look.y = base + EYES;
    // у двери камера встаёт напротив и смотрит на номер
    const near = ease(Math.max(0, Math.min(1, (this.walked - 0.7) / 0.3))), door = this.doors.get(this.picked.room.id)!;
    pos.lerp(new Vector3(door.front.x, base + EYES, door.front.z), near);
    const face = door.node.getWorldPosition(new Vector3());
    look.lerp(new Vector3(face.x, base + (this.picked.room.kind === 'self-learning' ? 0.1 : 0.34 + 0.09 * Math.min(1, (door.fov - WIDE) / 41)), face.z), near);
    const top = this.camera.position.clone(), c = this.cam;
    this.camera.position.lerpVectors(top, pos, k);
    this.camera.lookAt(new Vector3(c.x, c.y, c.z).lerp(look, k));
    this.upright(k, WIDE + (door.fov - WIDE) * near);
    if (this.route) { this.route.pawn.visible = this.eye < 0.3; for (const l of this.route.lines) l.geometry.instanceCount = n; this.route.group.visible = true; }
    this.cage.visible = true;
    this.cage.material.opacity = 0.35 * k;
    return this.eye !== goal || (this.strolling && this.walked < 1) || this.eye > 0 && !this.strolling;
  }

  private distance(span: number) { return (span * 1.02) / this.fit; }

  private aim(instant: boolean) {
    const { room, floor } = this.focusOn;
    const y = levelOf(floor);
    let x = 0, z = 0.1, span = WHOLE;
    const target = room ? this.rooms.get(room) : null;
    if (target && this.route) {
      const xs = [...this.route.pts.map((p) => p.x), target.group.position.x], zs = [...this.route.pts.map((p) => p.z), target.group.position.z];
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      x = (x0 + x1) / 2; z = (z0 + z1) / 2;
      span = Math.min(DISC, Math.max(2.4, Math.hypot(x1 - x0, z1 - z0) / 2 + 1.15));
    }
    const next: Cam = { x, y, z, r: this.distance(span), az: 0, el: 0.98 };
    // угол доворачиваем кратчайшим путём
    this.cam.az = ((this.cam.az + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    if (instant) { this.cam = next; this.from = null; this.fly = 1; }
    else {
      this.from = { ...this.cam };
      this.fly = 0;
      const far = outside(this.cam.r, this.distance(WHOLE)) > 0;
      this.flyTime = far ? 2.1 : 0.9;
      this.pause = far && !BuildingStage.introSeen ? 0.55 : 0;
      BuildingStage.introSeen = true;
    }
    this.to = next;
    this.invalidate();
  }

  private paint(n: RoomNode, on: boolean) {
    if (!n.body || n.room.kind === 'cafe') return;
    const zone = n.room.kind === 'self-learning';
    const [cap, side] = n.body.material as unknown as { color: { set: (c: string) => void } }[];
    cap!.color.set(on ? C.lime : zone ? C.sl : C.white);
    side!.color.set(on ? C.limeSide : zone ? C.green : C.mist);
  }

  private drawRoute(room: Room) {
    const group = new Group();
    const y = levelOf(room.floor) + 0.08;
    const pts = smooth(routeTo(room.id), 10).map(([a, b]) => new Vector3(X(a), y, Z(b)));
    const lines = pts.length > 1 ? [polyline(pts, C.ink, { width: 9, overlay: true }), polyline(pts, C.lime, { width: 5, overlay: true })] : [];
    lines.forEach((l, i) => { l.renderOrder = 5 + i; group.add(l); });
    // фигурка поверх линии и стен: видно, где ты, за любой комнатой
    const pawn = makePawn(true);
    pawn.scale.setScalar(0.62);
    group.add(pawn);
    this.scene.add(group);
    return { group, lines: lines as unknown as { geometry: { instanceCount: number } }[], pts, pawn };
  }

  protected layout(w: number, h: number) {
    const half = (this.camera.fov * Math.PI) / 360;
    const side = Math.atan(Math.tan(half) * (w / h));
    this.fit = Math.sin(Math.min(half * 1.12, side));
    if (this.ready && this.fly >= 1) this.aim(true);
  }

  protected tick(dt: number): boolean {
    let more = false;
    if (this.pause > 0) { this.pause -= dt; more = true; }
    else if (this.fly < 1 && this.from) {
      this.fly = Math.min(1, this.fly + dt / this.flyTime);
      const t = ease(this.fly), a = this.from, b = this.to;
      for (const k of ['x', 'y', 'z', 'r', 'az', 'el'] as const) this.cam[k] = a[k] + (b[k] - a[k]) * t;
      more = true;
    }
    const c = this.cam;
    this.camera.position.set(c.x + Math.sin(c.az) * Math.cos(c.el) * c.r, c.y + Math.sin(c.el) * c.r, c.z + Math.cos(c.az) * Math.cos(c.el) * c.r);
    this.camera.lookAt(c.x, c.y, c.z);
    // шар растворяется, когда камера влетает внутрь
    const away = outside(c.r, this.distance(WHOLE));
    this.cage.material.opacity = 0.55 * away;
    this.cage.visible = away > 0.01;
    const upper = this.floors.get(3)!, lower = this.floors.get(2)!;
    const open = this.focusOn.floor === 2 ? 1 : 0;
    if (this.lid === null || this.still) this.lid = open;
    if (this.lid !== open) { this.lid = open ? Math.min(1, this.lid + dt / 0.9) : Math.max(0, this.lid - dt / 0.9); more = true; }
    upper.position.set(ease(this.lid) * 13, GAP + ease(this.lid) * 1.6, 0);
    upper.visible = this.lid < 1;
    lower.visible = this.lid > 0 || away > 0.05;
    for (const l of this.labels) l.node.rotation.y = c.az;
    if (this.picked?.body) {
      const goal = this.picked.room.kind === 'workshop' ? 1.7 : 1;
      this.picked.body.scale.y = dt ? damp(this.picked.body.scale.y, goal, dt, 7) : this.picked.body.scale.y;
      if (this.still) this.picked.body.scale.y = goal;
      this.picked.label.position.y = this.picked.room.kind === 'self-learning' ? 0.07 : 0.3 * this.picked.body.scale.y + 0.015;
      if (Math.abs(this.picked.body.scale.y - goal) > 0.004) more = true;
    }
    for (const n of this.rooms.values()) if (n !== this.picked && n.body && n.body.scale.y !== 1) {
      n.body.scale.y = Math.abs(n.body.scale.y - 1) < 0.004 || this.still ? 1 : damp(n.body.scale.y, 1, dt, 9);
      n.label.position.y = 0.3 * n.body.scale.y + 0.015;
      more = true;
    }
    if (this.route) {
      if (this.fly > 0.55 && this.walk < 1) { this.walk = Math.min(1, this.walk + dt / (0.5 + this.route.pts.length * 0.013)); more = true; }
      const n = this.route.pts.length - 1, at = this.walk * n;
      for (const l of this.route.lines) l.geometry.instanceCount = Math.max(0, Math.ceil(at));
      // останавливаемся за шаг до двери, чтобы не закрыть номер кабинета
      const stand = Math.min(at, n - 6), i = Math.floor(stand);
      this.route.pawn.position.lerpVectors(this.route.pts[i]!, this.route.pts[Math.min(n, i + 1)]!, stand - i);
      this.route.pawn.position.y += Math.abs(Math.sin(at * 0.9)) * 0.06 * (this.walk < 1 ? 1 : 0);
      this.route.group.visible = this.fly > 0.5;
    }
    if (this.step(dt)) more = true;
    return more || !!this.drag;
  }

  private listen() {
    const el = this.canvas;
    el.style.touchAction = 'pan-y';
    el.addEventListener('pointerdown', (e) => { this.drag = { x: e.clientX, az: this.cam.az, moved: false }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      if (!this.drag) { el.style.cursor = this.hit(e) ? 'pointer' : 'grab'; return; }
      const dx = e.clientX - this.drag.x;
      if (Math.abs(dx) > 6) this.drag.moved = true;
      if (this.drag.moved && this.fly >= 1 && !this.eye) { this.cam.az = this.drag.az - dx / 160; this.invalidate(); }
    });
    el.addEventListener('pointerup', (e) => {
      const d = this.drag;
      this.drag = null;
      if (d && !d.moved) { const id = this.hit(e); if (id) this.onPick(id); }
    });
    el.addEventListener('pointercancel', () => { this.drag = null; });
  }
  private hit(e: PointerEvent): RoomId | null {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const bodies = [...this.rooms.values()].filter((n) => n.room.floor === this.focusOn.floor && n.body).map((n) => n.body!);
    const h = this.ray.intersectObjects(bodies, false)[0];
    return h ? (h.object.userData.room as string) : null;
  }
}
