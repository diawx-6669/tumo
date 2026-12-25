import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, Path, PlaneGeometry, Raycaster, Shape, ShapeGeometry, Vector2, Vector3, type MeshBasicMaterial, type Object3D } from 'three';
import type { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import type { Room, RoomId } from '@shared/contracts';
import type { Point } from '../screens/map/routes';
import { C, damp, ease, flat, freeTree, makePawn, outline, polyline, reducedMotion, segments, sign, Stage } from './kit';
import { PLANS, wayTo } from './plans';

const GAP = 3;
const DISC = 4.7;
/** Из координат плана в координаты сцены */
const scaleOf = (floor: 2 | 3) => DISC / PLANS[floor].radius;
const put = (floor: 2 | 3) => ([x, y]: Point) => new Vector2((x - PLANS[floor].centre[0]) * scaleOf(floor), (y - PLANS[floor].centre[1]) * scaleOf(floor));
const WHOLE = DISC + 0.15;
const FAR = 27;
const FOV = 30;
const levelOf = (floor: 2 | 3) => (floor === 3 ? GAP : 0);

/** Многоугольник в координатах сцены (x, z), вытянутый вверх */
const prism = (pts: Vector2[], tall: number, holes: Vector2[][] = []) => {
  const flip = (a: Vector2[]) => a.map((p) => new Vector2(p.x, -p.y));
  const s = new Shape(flip(pts));
  s.holes.push(...holes.map((h) => new Path(flip(h))));
  const g = new ExtrudeGeometry(s, { depth: tall, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return g;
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
  private pin: Group | null = null;
  private doors = new Map<RoomId, { node: Group; front: Vector3; fov: number }>();
  private focusOn: { room: RoomId | null; floor: 2 | 3 } = { room: null, floor: 3 };

  constructor(canvas: HTMLCanvasElement, rooms: Room[], private onPick: (id: RoomId) => void) {
    super(canvas, FOV);
    for (const f of [2, 3] as const) this.buildFloor(f, rooms.filter((r) => r.floor === f));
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
    const line = segments(pts, C.line, { width: 1.1, opacity: 0.55 });
    line.material.depthWrite = false;
    return line;
  }

  private buildFloor(floor: 2 | 3, rooms: Room[]) {
    const plan = PLANS[floor], at = put(floor), k = scaleOf(floor);
    const g = new Group();
    g.position.y = levelOf(floor);
    const rim = C.dark(0.42), floorTop = C.dark(0.13);

    // плита с настоящими проёмами: линия перил и дуга по внешней стене
    const holes = plan.voids.map((line) => {
      const pts = line.map(at), ang = (p: Vector2) => Math.atan2(p.y, p.x), from = ang(pts.at(-1)!);
      const turn = ((ang(pts[0]!) - from + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      for (let i = 0; i <= 40; i++) { const a = from + (turn * i) / 40; pts.push(new Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(DISC * 0.975)); }
      return pts;
    });
    const edge = Array.from({ length: 128 }, (_, i) => new Vector2(Math.cos((i / 128) * Math.PI * 2), Math.sin((i / 128) * Math.PI * 2)).multiplyScalar(DISC));
    const slabGeo = prism(edge, 0.16, [...holes, plan.atrium.map(at)]);
    slabGeo.translate(0, -0.16, 0);
    const base = new Mesh(slabGeo, [flat(floorTop), flat(C.dark(0.05))]);
    base.add(outline(slabGeo, rim, { width: 2 }));
    g.add(base);

    // перила вдоль проёмов и атриума
    const rail = (pts: Vector2[], closed: boolean) => {
      const line = (h: number) => polyline([...pts, ...(closed ? [pts[0]!] : [])].map((p) => new Vector3(p.x, h, p.y)), rim, { width: 1.6 });
      g.add(line(0.12), line(0.21), segments(pts.flatMap((p) => [p.x, 0, p.y, p.x, 0.21, p.y]), rim, { width: 1.6 }));
    };
    for (const v of plan.voids) rail(v.map(at), false);
    rail(plan.atrium.map(at), true);

    const block = (shape: Point[], tall: number, top: string, side: string) => {
      const geo = prism(shape.map(at), tall), m = new Mesh(geo, [flat(top), flat(side)]);
      m.add(outline(geo, C.dark(0), { width: 2 }));
      g.add(m);
      return m;
    };
    for (const s of plan.solid) block(s, 0.27, C.dark(0.3), C.dark(0.2));
    const tag = (text: string, p: Point, y: number, w: number, h: number) => {
      const node = new Group(), plate = sign(text, w, h, { color: C.white }), q = at(p);
      plate.rotation.x = -Math.PI / 2;
      node.add(plate);
      node.position.set(q.x, y, q.y);
      g.add(node);
      this.labels.push({ node, base: 0 });
    };
    for (const p of plan.wc) tag('WC', p, 0.285, 0.7, 0.3);
    if (plan.desk) { block(plan.desk.shape, 0.16, C.dark(0.55), C.dark(0.35)); tag('Ресепшн', plan.desk.at, 0.175, 1.05, 0.3); }

    // лифты в атриуме
    const mid = plan.atrium.map(at).reduce((a, p) => a.add(p), new Vector2()).divideScalar(plan.atrium.length);
    const icon = new Group();
    icon.add(segments([-0.2, 0, -0.26, 0.2, 0, -0.26, 0.2, 0, -0.26, 0.2, 0, 0.26, 0.2, 0, 0.26, -0.2, 0, 0.26, -0.2, 0, 0.26, -0.2, 0, -0.26, -0.09, 0, -0.05, 0, 0, -0.15, 0, 0, -0.15, 0.09, 0, -0.05, -0.09, 0, 0.05, 0, 0, 0.15, 0, 0, 0.15, 0.09, 0, 0.05], C.lime, { width: 2.4 }));
    icon.position.set(mid.x, 0, mid.y);
    g.add(icon);
    this.labels.push({ node: icon, base: 0 });

    // винтовая лестница: настоящие ступени вокруг столба и поручень
    const spiral = new Group(), q = at(plan.stair), steps = 16, hand: Vector3[] = [];
    const tread = new BoxGeometry(0.26, 0.025, 0.085);
    for (let i = 0; i < steps; i++) {
      const a = 1.6 + (i / steps) * Math.PI * 1.55, y = 0.03 + i * 0.036;
      const m = new Mesh(tread, flat(C.white));
      m.add(outline(tread, C.dark(0), { width: 1.2 }));
      m.position.set(Math.cos(a) * 0.23, y, Math.sin(a) * 0.23);
      m.rotation.y = -a;
      spiral.add(m);
      hand.push(new Vector3(Math.cos(a) * 0.36, y + 0.17, Math.sin(a) * 0.36));
    }
    const pole = new CylinderGeometry(0.045, 0.045, 0.72, 20);
    pole.translate(0, 0.36, 0);
    spiral.add(new Mesh(pole, flat(C.lime)), polyline(hand, C.lime, { width: 2.6 }), segments(hand.flatMap((h) => [h.x, h.y - 0.17, h.z, h.x, h.y, h.z]), C.lime, { width: 1.2, opacity: 0.8 }));
    spiral.position.set(q.x, 0, q.y);
    g.add(spiral);

    for (const room of rooms) {
      const rect = plan.rooms[room.id], zone = plan.zones[room.id];
      if (!rect && !zone) continue;
      const group = new Group(), spot = at(zone ? zone.at : [rect![0], rect![1]]);
      group.position.set(spot.x, 0, spot.y);
      const angle = rect ? (-rect[4] * Math.PI) / 180 : 0;
      const geo = zone ? prism(zone.shape.map((p) => at(p).sub(spot)), 0.05) : slab(rect![2] * k, rect![3] * k, 0.13, 0.27);
      const body = new Mesh(geo, [flat(C.white), flat(C.white)]);
      body.rotation.y = angle;
      body.userData.room = room.id;
      body.add(outline(geo, zone ? C.green : C.dark(0), { width: zone ? 2.4 : 2 }));
      group.add(body);
      if (zone) this.furnish(zone.tables.map(at).map((p) => p.sub(spot)), group);
      const text = zone ? 'SL' : /^\d+$/.test(room.id) ? `WR${room.id}` : room.id;
      const label = new Group();
      const plate = sign(text, zone ? 0.7 : text.length > 4 ? 1.35 : 1.05, 0.36, { color: C.white, size: 0.86 });
      plate.rotation.x = -Math.PI / 2;
      label.add(plate);
      label.position.set(0, zone ? 0.27 : 0.285, 0);
      group.add(label);
      this.labels.push({ node: label, base: 0 });
      const node = { room, group, body, label, plate };
      this.rooms.set(room.id, node);
      this.paint(node, false);
      g.add(group);
    }
    this.floors.set(floor, g);
    this.scene.add(g);
  }

  /** Столы зоны самообучения и стулья вокруг них */
  private furnish(tables: Vector2[], group: Group) {
    const top = new CylinderGeometry(0.15, 0.15, 0.025, 32), leg = new CylinderGeometry(0.025, 0.05, 0.13, 12), seat = new CylinderGeometry(0.045, 0.04, 0.085, 14);
    const seats = new InstancedMesh(seat, flat('#5E9A74'), tables.length * 5), m = new Matrix4();
    tables.forEach((p, i) => {
      const t = new Mesh(top, flat(C.white)), l = new Mesh(leg, flat(C.line));
      t.add(outline(top, C.dark(0), { width: 1.4 }));
      t.position.set(p.x, 0.19, p.y); l.position.set(p.x, 0.115, p.y);
      group.add(t, l);
      for (let s = 0; s < 5; s++) { const a = (s / 5) * Math.PI * 2 + i; seats.setMatrixAt(i * 5 + s, m.makeTranslation(p.x + Math.cos(a) * 0.215, 0.093, p.y + Math.sin(a) * 0.215)); }
    });
    seats.frustumCulled = false;
    group.add(seats);
  }

  /** Показать комнату и путь до неё либо весь этаж */
  focus(roomId: RoomId | null, floor: 2 | 3, instant = false) {
    this.ready = true;
    this.focusOn = { room: roomId, floor };
    if (this.picked) { this.paint(this.picked, false); this.picked.plate.visible = true; }
    this.picked = roomId ? this.rooms.get(roomId) ?? null : null;
    if (this.picked) this.paint(this.picked, true);
    if (this.route) { this.route.group.removeFromParent(); freeTree(this.route.group); this.route = null; }
    if (this.pin) { this.pin.removeFromParent(); freeTree(this.pin); this.pin = null; }
    if (this.picked) { this.route = this.drawRoute(this.picked.room); this.pin = this.drawPin(this.picked); this.picked.plate.visible = false; }
    this.walk = this.still || instant ? 1 : 0;
    this.aim(instant || this.still);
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
    if (!n.body) return;
    const [cap, side] = n.body.material as unknown as { color: { set: (c: string) => void } }[];
    const [top, wall] = on ? [C.lime, C.limeSide] : n.room.kind === 'self-learning' ? ['#2A4C3F', '#3E6B51'] : n.room.kind === 'cafe' ? [C.dark(0.3), C.dark(0.2)] : [C.dark(0.55), C.dark(0.36)];
    cap!.color.set(top!);
    side!.color.set(wall!);
  }

  /** Белый указатель над выбранной комнатой */
  private drawPin(n: RoomNode) {
    const big = n.room.kind === 'self-learning' ? 'SL' : /^\d+$/.test(n.room.id) ? `WR${n.room.id}` : n.room.id;
    const w = big.length > 4 ? 1.7 : 1.15, h = 0.52, r = 0.12, s = new Shape();
    s.moveTo(-w / 2 + r, 0).lineTo(-0.13, 0).lineTo(0, -0.24).lineTo(0.13, 0).lineTo(w / 2 - r, 0).quadraticCurveTo(w / 2, 0, w / 2, r).lineTo(w / 2, h - r).quadraticCurveTo(w / 2, h, w / 2 - r, h)
      .lineTo(-w / 2 + r, h).quadraticCurveTo(-w / 2, h, -w / 2, h - r).lineTo(-w / 2, r).quadraticCurveTo(-w / 2, 0, -w / 2 + r, 0);
    const pin = new Group(), card = new Mesh(new ShapeGeometry(s), flat(C.white)), text = sign(big, w * 0.9, h * 0.8, { size: 0.8 });
    text.position.set(0, h / 2, 0.01);
    pin.add(card, text);
    [card, text].forEach((m, i) => { const mat = m.material as MeshBasicMaterial; mat.depthTest = false; mat.transparent = true; m.renderOrder = 20 + i; });
    // не getWorldPosition: во время переключения этаж ещё стоит в стороне
    const p = n.group.position;
    pin.position.set(p.x, levelOf(n.room.floor) + (n.room.kind === 'self-learning' ? 0.4 : 0.82), p.z);
    this.scene.add(pin);
    return pin;
  }

  private drawRoute(room: Room) {
    const group = new Group();
    const y = levelOf(room.floor) + 0.08;
    const pts = wayTo(room.floor, room.id, 10).map(put(room.floor)).map((p) => new Vector3(p.x, y, p.y));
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
    if (this.pin) { this.pin.quaternion.copy(this.camera.quaternion); this.pin.visible = this.fly > 0.6; }
    if (this.picked?.body) {
      const goal = this.picked.room.kind === 'workshop' ? 1.7 : 1;
      this.picked.body.scale.y = dt ? damp(this.picked.body.scale.y, goal, dt, 7) : this.picked.body.scale.y;
      if (this.still) this.picked.body.scale.y = goal;
      this.picked.label.position.y = this.picked.room.kind === 'self-learning' ? 0.27 : 0.27 * this.picked.body.scale.y + 0.015;
      if (Math.abs(this.picked.body.scale.y - goal) > 0.004) more = true;
    }
    for (const n of this.rooms.values()) if (n !== this.picked && n.body && n.body.scale.y !== 1) {
      n.body.scale.y = Math.abs(n.body.scale.y - 1) < 0.004 || this.still ? 1 : damp(n.body.scale.y, 1, dt, 9);
      n.label.position.y = 0.27 * n.body.scale.y + 0.015;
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
      if (this.drag.moved && this.fly >= 1) { this.cam.az = this.drag.az - dx / 160; this.invalidate(); }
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
