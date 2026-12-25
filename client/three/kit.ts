import {
  BackSide, BufferGeometry, CanvasTexture, Color, ConeGeometry, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, Material, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Scene, SphereGeometry,
  SRGBColorSpace, WebGLRenderer, type Vector3,
} from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

/** Те же цвета, что в tokens.css: сцена рисуется плоскими заливками и контуром, как схемы центра */
/** Цвета, которые ученик меняет в профиле, берём со страницы в момент сборки сцены */
const page = (name: string, spare: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || spare;
export const C = {
  ink: '#111111', inkSoft: '#2A2A2A', muted: '#54595F', white: '#FFFFFF',
  get paper() { return page('--paper', '#FBF7FB'); }, get mist() { return page('--mist', '#EDD9EB'); }, get line() { return page('--line', '#DDB9D8'); },
  get lime() { return page('--accent', '#CA7ED4'); }, get limeSide() { return `#${new Color(page('--accent', '#CA7ED4')).multiplyScalar(0.55).getHexString()}`; },
  /** Карта тёмная: оттенки между чернилами и цветом кабинета */
  dark: (k: number) => `#${new Color('#111111').lerp(new Color(page('--accent', '#CA7ED4')), k ** 1.7).getHexString()}`,
  green: '#43D977', sl: '#EEF9E6', amber: '#FFD27A', amberSide: '#C08A2B', coral: '#FF9F92', coralSide: '#BF5043',
};

export const flat = (color: string, opacity = 1) => new MeshBasicMaterial({ color: new Color(color), transparent: opacity < 1, opacity, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

type LineOpts = { width?: number; opacity?: number; dash?: [number, number]; overlay?: boolean };
const lineMaterial = (color: string, { width = 2, opacity = 1, dash, overlay }: LineOpts) =>
  new LineMaterial({
    color: new Color(color), linewidth: width, transparent: opacity < 1 || !!overlay, opacity, depthTest: !overlay,
    ...(dash ? { dashed: true, dashSize: dash[0], gapSize: dash[1] } : {}),
  });

/** Контур рёбер геометрии толщиной в пикселях */
export const outline = (geo: BufferGeometry, color: string, opts: LineOpts = {}) => {
  const edges = new EdgesGeometry(geo, 25);
  const line = new LineSegments2(new LineSegmentsGeometry().setPositions(edges.getAttribute('position').array as Float32Array), lineMaterial(color, opts));
  edges.dispose();
  if (opts.dash) line.computeLineDistances();
  return line;
};
export const segments = (points: number[], color: string, opts: LineOpts = {}) => {
  const line = new LineSegments2(new LineSegmentsGeometry().setPositions(points), lineMaterial(color, opts));
  if (opts.dash) line.computeLineDistances();
  return line;
};
export const polyline = (points: Vector3[], color: string, opts: LineOpts = {}) => {
  const line = new Line2(new LineGeometry().setPositions(points.flatMap((p) => [p.x, p.y, p.z])), lineMaterial(color, opts));
  if (opts.dash) line.computeLineDistances();
  if (opts.overlay) line.renderOrder = 5;
  return line;
};

/** Табличка с текстом шрифтом вывески. Рисуется после загрузки шрифта */
export const sign = (text: string, w: number, h: number, { color = C.ink, size = 0.7 }: { color?: string; size?: number } = {}) => {
  const k = 256 / Math.max(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  const g = canvas.getContext('2d')!;
  let px = canvas.height * size;
  const font = () => `600 ${px}px "Unbounded Variable", "Geologica Variable", Arial, sans-serif`;
  g.font = font();
  const width = g.measureText(text).width;
  if (width > canvas.width * 0.92) px *= (canvas.width * 0.92) / width;
  g.font = font();
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const m = g.measureText(text);
  g.fillText(text, canvas.width / 2, canvas.height / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map, transparent: true, side: DoubleSide, depthWrite: false }));
};
export const fontsReady = () => Promise.race([document.fonts.load('600 40px "Unbounded Variable"', '0123456789RoboticsSL'), new Promise((r) => setTimeout(r, 1500))]);

/** Фигурка ученика: одна и та же на лестнице и на карте. Тёмный контур — вывернутая чуть большая копия */
export const makePawn = (overlay = false) => {
  const pawn = new Group();
  const part = (geo: BufferGeometry, y: number, grow: number) => {
    const hull = new Mesh(geo, new MeshBasicMaterial({ color: new Color(C.ink), side: BackSide, depthTest: !overlay, transparent: overlay }));
    hull.scale.set(grow, 1 + (grow - 1) * 0.6, grow);
    const body = new Mesh(geo, new MeshBasicMaterial({ color: new Color(C.white), depthTest: !overlay, transparent: overlay }));
    hull.position.y = body.position.y = y;
    if (overlay) { hull.renderOrder = 8; body.renderOrder = 9; }
    pawn.add(hull, body);
  };
  part(new ConeGeometry(0.2, 0.62, 28), 0.31, 1.24);
  part(new SphereGeometry(0.15, 26, 18), 0.7, 1.24);
  return pawn;
};

export const flatShape = (points: [number, number][]) => {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(points.flatMap(([x, z]) => [x, 0, z]), 3));
  return g;
};

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const hasWebGL = () => {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2')); } catch { return false; }
};
export const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
export const damp = (from: number, to: number, dt: number, speed: number) => to + (from - to) * Math.exp(-speed * dt);

/** Сцена рисует кадр только когда что-то меняется: телефон не греется, батарея цела */
export abstract class Stage {
  scene = new Scene();
  camera: PerspectiveCamera;
  renderer: WebGLRenderer;
  private raf = 0;
  private last = 0;
  private watch: ResizeObserver;
  private dead = false;

  constructor(protected canvas: HTMLCanvasElement, fov: number) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setClearColor(0, 0);
    this.camera = new PerspectiveCamera(fov, 1, 0.1, 100);
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(canvas.parentElement!);
  }
  /** Вернуть true, пока нужна следующая перерисовка */
  protected abstract tick(dt: number): boolean;
  protected layout(_w: number, _h: number) {}

  resize() {
    const box = this.canvas.parentElement!;
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h || this.dead) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.layout(w, h);
    this.camera.updateProjectionMatrix();
    this.draw();
  }
  invalidate = () => { if (!this.raf && !this.dead) { this.last = performance.now(); this.raf = requestAnimationFrame(this.loop); } };
  private loop = (now: number) => {
    this.raf = 0;
    if (this.dead) return;
    // метка кадра бывает раньше last после долгой отрисовки: отрицательный шаг уносит лестницу из кадра
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    const more = this.tick(dt);
    this.renderer.render(this.scene, this.camera);
    if (more) this.raf = requestAnimationFrame(this.loop);
  };
  draw() { if (!this.dead) { this.tick(0); this.renderer.render(this.scene, this.camera); this.invalidate(); } }
  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.watch.disconnect();
    freeTree(this.scene);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
export const freeTree = (root: Object3D) => root.traverse((o) => {
  const m = o as Mesh;
  m.geometry?.dispose?.();
  for (const mat of ([] as Material[]).concat(m.material ?? [])) { (mat as MeshBasicMaterial).map?.dispose(); mat.dispose(); }
});
