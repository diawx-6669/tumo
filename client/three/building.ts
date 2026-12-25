import { CylinderGeometry, ExtrudeGeometry, Group, Mesh, Raycaster, Shape, Vector2, Vector3, type Object3D } from 'three';
import type { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import type { FloorMap, Room, RoomId } from '@shared/contracts';
import { routeTo, smooth } from '../screens/map/routes';
import { C, damp, ease, flat, freeTree, makePawn, outline, polyline, reducedMotion, segments, sign, Stage } from './kit';

const K = 100;
const X = (x: number) => (x - 500) / K;
const Z = (y: number) => (y - 505) / K;
const GAP = 3;
const DISC = 4.7;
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

type Cam = { x: number; y: number; z: number; r: number; az: number; el: number };
type RoomNode = { room: Room; group: Group; body: Mesh | null; label: Object3D };

export class BuildingStage extends Stage {
  private floors = new Map<2 | 3, Group>();
  private rooms = new Map<RoomId, RoomNode>();
  private labels: { node: Object3D; base: number }[] = [];
  private cage: LineSegments2;
  private cam: Cam = { x: 0, y: 1.5, z: 0, r: 27, az: -0.7, el: 0.3 };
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
  private focusOn: { room: RoomId | null; floor: 2 | 3 } = { room: null, floor: 3 };

  constructor(canvas: HTMLCanvasElement, rooms: Room[], maps: FloorMap[], private onPick: (id: RoomId) => void) {
    super(canvas, 30);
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
      this.rooms.set(room.id, { room, group, body, label });
      g.add(group);
    }
    this.floors.set(plan.floor, g);
    this.scene.add(g);
  }

  /** Показать комнату и путь до неё либо весь этаж */
  focus(roomId: RoomId | null, floor: 2 | 3, instant = false) {
    this.ready = true;
    this.focusOn = { room: roomId, floor };
    if (this.picked) this.paint(this.picked, false);
    this.picked = roomId ? this.rooms.get(roomId) ?? null : null;
    if (this.picked) this.paint(this.picked, true);
    if (this.route) { this.route.group.removeFromParent(); freeTree(this.route.group); this.route = null; }
    if (this.picked) this.route = this.drawRoute(this.picked.room);
    this.walk = this.still || instant ? 1 : 0;
    this.aim(instant || this.still);
  }

  private aim(instant: boolean) {
    const { room, floor } = this.focusOn;
    const y = levelOf(floor);
    let x = 0, z = 0.1, span = DISC + 0.15;
    const target = room ? this.rooms.get(room) : null;
    if (target && this.route) {
      const xs = [...this.route.pts.map((p) => p.x), target.group.position.x], zs = [...this.route.pts.map((p) => p.z), target.group.position.z];
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      x = (x0 + x1) / 2; z = (z0 + z1) / 2;
      span = Math.min(DISC, Math.max(2.4, Math.hypot(x1 - x0, z1 - z0) / 2 + 1.15));
    }
    const next: Cam = { x, y, z, r: (span * 1.02) / this.fit, az: 0, el: 0.98 };
    // угол доворачиваем кратчайшим путём
    this.cam.az = ((this.cam.az + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    if (instant) { this.cam = next; this.from = null; this.fly = 1; }
    else {
      this.from = { ...this.cam };
      this.fly = 0;
      this.flyTime = this.cam.r > 20 ? 2.1 : 0.9;
      this.pause = this.cam.r > 20 && !BuildingStage.introSeen ? 0.55 : 0;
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
    const away = Math.max(0, Math.min(1, (c.r - 15) / 9));
    this.cage.material.opacity = 0.55 * away;
    this.cage.visible = away > 0.01;
    const upper = this.floors.get(3)!, lower = this.floors.get(2)!;
    upper.visible = this.focusOn.floor === 3 || away > 0.35;
    lower.visible = this.focusOn.floor === 2 || away > 0.05;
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
