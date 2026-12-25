/* Сцена «Твоего города»: остров строится по датам, потом темнеет и зажигаются окна */
import {
  AdditiveBlending, BackSide, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, HalfFloatType, HemisphereLight,
  IcosahedronGeometry, InstancedMesh, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, NoToneMapping, Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial, Raycaster, Scene,
  ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, type Material, type Texture,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { C, freeTree, makePawn } from '../../three/kit';
import { drawEmblem, LOOKS, mix, random, type Emblem } from '../../family/story/look';
import { BUILD, DUSK, GROW, type Lot, type Plan } from './plan';

export const END = BUILD + DUSK;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => { const p = clamp((v - a) / (b - a)); return p * p * (3 - 2 * p); };
const back = (p: number) => { const q = clamp(p) - 1; return 1 + 2.2 * q ** 3 + 1.2 * q ** 2; };

type Built = { lot: Lot; root: Group; body: Group; glow: Sprite; jib?: Group; poke: number };
type Walker = { pawn: Group; cx: number; cz: number; r: number; at: number; speed: number };

export class City {
  private scene = new Scene();
  private camera = new PerspectiveCamera(24, 1, 1, 400);
  private renderer: WebGLRenderer;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private orbit: OrbitControls;
  private sun = new DirectionalLight('#FFE3C2', 3);
  private sky = new HemisphereLight('#FFE9FA', '#4A3550', 1.5);
  private night = { value: 0 };
  private built: Built[] = [];
  private walkers: Walker[] = [];
  private lamps: { material: SpriteMaterial | MeshBasicMaterial | PointsMaterial; top: number }[] = [];
  private halo!: Sprite;
  private emblem!: MeshBasicMaterial;
  private ring!: Mesh;
  private paints = new Map<string, MeshStandardMaterial>();
  private icons = new Map<string, MeshBasicMaterial>();
  private soft: Texture;
  private watch: ResizeObserver;
  private raf = 0; private last = 0; private dead = false; private w = 0; private h = 0;
  private picked = -1;
  private goal = new Vector3();
  private touched = false;
  time = 0;

  constructor(private canvas: HTMLCanvasElement, private plan: Plan, emblem: Emblem, private calm: boolean, private onFrame: (time: number, at: (i: number) => { x: number; y: number; on: boolean }) => void) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = new Color(C.ink);
    this.composer = new EffectComposer(this.renderer, new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new Vector2(4, 4), 0, 0.55, 0.62);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.soft = this.paint(128, (c, s) => { const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgb(255 255 255 / 1)'); g.addColorStop(0.35, 'rgb(255 255 255 / .38)'); g.addColorStop(1, 'rgb(255 255 255 / 0)'); c.fillStyle = g; c.fillRect(0, 0, s, s); });

    const R = plan.reach;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(innerWidth < 700 ? 1024 : 2048);
    Object.assign(this.sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: R * 5 });
    this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sky);
    this.ground(emblem);
    this.greens();
    this.plan.lots.forEach((lot) => this.build(lot));
    this.people();
    this.fireworks();

    this.orbit = new OrbitControls(this.camera, canvas);
    Object.assign(this.orbit, { enableDamping: !calm, dampingFactor: 0.07, enablePan: false, minPolarAngle: 0.45, maxPolarAngle: 1.36, autoRotate: !calm, autoRotateSpeed: 0.7, rotateSpeed: 0.7 });
    this.orbit.addEventListener('start', () => { this.touched = true; this.orbit.autoRotate = false; });
    if (calm) this.orbit.addEventListener('change', () => this.render(0));
    this.camera.position.set(1, innerWidth > innerHeight ? 0.78 : 1.15, 1.05);
    canvas.style.touchAction = 'none';
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(canvas.parentElement!);
    this.time = calm ? END : 0;
    this.resize();
    document.addEventListener('visibilitychange', this.wake);
    this.wake();
  }

  /* ── материалы ── */
  private paint(size: number, draw: (c: CanvasRenderingContext2D, size: number) => void) { const el = document.createElement('canvas'); el.width = el.height = size; draw(el.getContext('2d')!, size); const t = new CanvasTexture(el); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t; }
  private tone(color: string) { let m = this.paints.get(color); if (!m) this.paints.set(color, m = new MeshStandardMaterial({ color, roughness: 0.78 })); return m; }
  private icon(id: Lot['skill']['id']) {
    let m = this.icons.get(id);
    if (!m) { const map = this.paint(256, (c, s) => { c.scale(s / 24, s / 24); c.strokeStyle = '#fff'; c.lineWidth = 2; c.lineCap = c.lineJoin = 'round'; c.stroke(new Path2D(LOOKS[id].icon)); }); this.icons.set(id, m = new MeshBasicMaterial({ map, transparent: true, depthWrite: false })); }
    return m;
  }
  private add(to: Object3D, geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, shadow = true) { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = shadow; to.add(m); return m; }
  private light(color: string, size: number, x: number, y: number, z: number, top: number, to: Object3D = this.scene) { const m = new SpriteMaterial({ map: this.soft, color, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }), s = new Sprite(m); s.scale.setScalar(size); s.position.set(x, y, z); to.add(s); this.lamps.push({ material: m, top }); return s; }

  /* ── остров ── */
  private ground(emblem: Emblem) {
    const { cells, size, street } = this.plan, step = size + street, has = (x: number, z: number) => cells.some((c) => Math.abs(c.x - x) < 0.1 && Math.abs(c.z - z) < 0.1);
    this.halo = new Sprite(new SpriteMaterial({ map: this.soft, color: '#B4583A', transparent: true, depthWrite: false, opacity: 0.5 }));
    this.halo.scale.setScalar(this.plan.reach * 6); this.halo.renderOrder = -1;
    this.scene.add(this.halo);
    const road = this.tone('#2C2531'), rock = this.tone('#1B1520'), dash = new MeshBasicMaterial({ color: '#7D6D84' }), dashes: [number, number, boolean][] = [];
    for (const c of cells) {
      this.add(this.scene, new BoxGeometry(step + street, 0.5, step + street), road, c.x, -0.25, c.z);
      this.add(this.scene, new RoundedBoxGeometry(step * 0.92, 1.5, step * 0.92, 2, 0.4), rock, c.x, -1.1, c.z, false);
      const look = c.skill ? LOOKS[c.skill.id].color : '#5E8F63';
      const top = c.kind === 'district' ? mix(look, '#EFE2EC', 0.62) : c.kind === 'plaza' ? '#D9C9DB' : '#6FA673';
      this.add(this.scene, new RoundedBoxGeometry(size, 0.34, size, 3, 0.16), this.tone(top), c.x, 0.05, c.z);
      if (c.kind === 'district') this.add(this.scene, new RoundedBoxGeometry(size + 0.24, 0.2, size + 0.24, 3, 0.1), this.tone(look), c.x, 0.02, c.z);
      if (c.kind === 'pond') {
        const water = this.add(this.scene, new CircleGeometry(size * 0.34, 48), new MeshStandardMaterial({ color: '#4FA8C9', roughness: 0.12, metalness: 0.35, emissive: '#123A55', emissiveIntensity: 0.6 }), c.x, 0.235, c.z);
        water.rotation.x = -Math.PI / 2; water.scale.y = 0.8;
      }
      if (c.kind === 'plaza') {
        const plate = this.add(this.scene, new CylinderGeometry(size * 0.42, size * 0.45, 0.14, 64), this.tone('#241B2A'), c.x, 0.28, c.z);
        plate.castShadow = false;
        this.emblem = new MeshBasicMaterial({ map: this.paint(1024, (g, s) => drawEmblem(g, s / 2, s / 2, s * 0.47, emblem, { line: 1.35, base: C.lime })), transparent: true, depthWrite: false });
        const mark = this.add(this.scene, new PlaneGeometry(size * 0.82, size * 0.82), this.emblem, c.x, 0.36, c.z, false); mark.rotation.x = -Math.PI / 2; mark.rotation.z = Math.PI / 4;
        this.light(C.lime, size * 1.7, c.x, 0.8, c.z, 0.3).material.depthTest = false;
      }
      // разметка и фонари на улицах, которые есть с обеих сторон
      for (const [ix, iz] of [[1, 0], [0, 1]] as const) if (has(c.x + ix * step, c.z + iz * step)) for (let q = -3; q <= 3; q++) { const along = (q / 3.5) * (size / 2); dashes.push([c.x + (ix ? step / 2 : along), c.z + (iz ? step / 2 : along), !!ix]); }
    }
    const lines = new InstancedMesh(new BoxGeometry(0.07, 0.02, 0.42), dash, dashes.length), o = new Object3D();
    dashes.forEach(([x, z, turn], i) => { o.position.set(x, 0.012, z); o.rotation.y = turn ? 0 : Math.PI / 2; o.updateMatrix(); lines.setMatrixAt(i, o.matrix); });
    this.scene.add(lines);
    const posts = cells.flatMap((c) => [1, -1].map((s) => [c.x + s * (size / 2 + 0.26), c.z + s * (size / 2 + 0.26)] as const));
    const pole = new InstancedMesh(new CylinderGeometry(0.03, 0.045, 1.25, 6), this.tone('#4A3D50'), posts.length), bulb = new MeshBasicMaterial({ color: '#8A7D86' }), bulbs = new InstancedMesh(new SphereGeometry(0.11, 12, 8), bulb, posts.length);
    posts.forEach(([x, z], i) => { o.rotation.y = 0; o.position.set(x, 0.62, z); o.updateMatrix(); pole.setMatrixAt(i, o.matrix); o.position.y = 1.3; o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix); this.light('#FFC98A', 1.5, x, 1.3, z, 0.6); });
    pole.castShadow = true;
    this.scene.add(pole, bulbs);
    this.bulb = bulb;
    // звёзды загораются вместе с окнами
    const rnd = random(this.plan.seed ^ 77), pts: number[] = [];
    for (let i = 0; i < 420; i++) { const a = rnd() * Math.PI * 2, e = rnd() * 1.5 - 0.75, r = this.plan.reach * 5.5; pts.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
    const stars = new PointsMaterial({ color: '#EBD6F2', size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
    this.scene.add(new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pts, 3)), stars));
    this.lamps.push({ material: stars, top: 0.75 });
    this.ring = this.add(this.scene, new CircleGeometry(1.45, 48), new MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.4, depthWrite: false, side: DoubleSide }), 0, 0.26, 0, false);
    this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false;
  }
  private bulb!: MeshBasicMaterial;

  private greens() {
    const { trees, seed } = this.plan, rnd = random(seed ^ 5), tall = trees.filter((t) => t.k < 0.45), round = trees.filter((t) => t.k >= 0.45), o = new Object3D(), color = new Color();
    const put = (list: typeof trees, geo: BufferGeometry, lift: number, shades: string[]) => {
      const m = new InstancedMesh(geo, new MeshStandardMaterial({ roughness: 0.9, flatShading: true }), Math.max(1, list.length));
      list.forEach((t, i) => { o.position.set(t.x, 0.22 + lift * t.s, t.z); o.scale.setScalar(t.s); o.rotation.y = t.k * 9; o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, color.set(shades[Math.floor(rnd() * shades.length)]!)); });
      m.count = list.length; m.castShadow = m.receiveShadow = true; this.scene.add(m);
    };
    put(tall, new ConeGeometry(0.42, 1.35, 7), 0.95, ['#3E7F5C', '#4C9468', '#357052']);
    put(round, new IcosahedronGeometry(0.48, 1), 0.78, ['#7DB36A', '#94C46F', '#E4A3C8', '#5FA06A']);
    put(trees, new CylinderGeometry(0.06, 0.08, 0.5, 6), 0.2, ['#6B4B45']);
  }

  /* ── здания ── */
  private windows(w: number, d: number, y0: number, y1: number, rnd: () => number, tint: string, wide = 0.17) {
    const pos: number[] = [], seed: number[] = [], col: number[] = [], idx: number[] = [], c = new Color(), rows = Math.floor((y1 - y0 - 0.2) / 0.42);
    for (let side = 0; side < 4; side++) {
      const len = side % 2 ? d : w, off = (side % 2 ? w : d) / 2 + 0.008, n = Math.max(2, Math.floor((len - 0.14) / (wide + 0.14))), ax = [0, 1, 0, -1][side]!, az = [1, 0, -1, 0][side]!;
      for (let r = 0; r < rows; r++) for (let q = 0; q < n; q++) {
        const u = ((q + 0.5) / n - 0.5) * (len - 0.1), y = y0 + 0.26 + r * 0.42, i = pos.length / 3, s = rnd();
        for (const [du, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { const v = u + du * wide / 2; pos.push(ax * off + az * v, y + dy * 0.12, az * off - ax * v); }
        idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
        c.set(rnd() < 0.24 ? mix(tint, '#FFFFFF', 0.25) : ['#FFC46B', '#FFD995', '#FFB057'][Math.floor(rnd() * 3)]!);
        for (let k = 0; k < 4; k++) { seed.push(s); col.push(c.r, c.g, c.b); }
      }
    }
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3)).setAttribute('aSeed', new Float32BufferAttribute(seed, 1)).setAttribute('aCol', new Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  }
  private glass?: ShaderMaterial;
  private pane() {
    return (this.glass ??= new ShaderMaterial({
      uniforms: { uNight: this.night }, side: DoubleSide,
      vertexShader: 'attribute float aSeed; attribute vec3 aCol; varying float vS; varying vec3 vC; void main(){ vS = aSeed; vC = aCol; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uNight; varying float vS; varying vec3 vC; void main(){ float on = vS > .8 ? 0. : smoothstep(vS * .95, vS * .95 + .22, uNight); vec3 day = mix(vec3(.10,.09,.15), vec3(.02,.017,.03), uNight); gl_FragColor = vec4(mix(day, vC * 1.35, on), 1.); }',
    }));
  }
  private build(lot: Lot) {
    const root = new Group(), body = new Group(), rnd = random(lot.seed), look = LOOKS[lot.skill.id].color, { w, d, h } = lot;
    root.position.set(lot.x, 0.22, lot.z); root.add(body); this.scene.add(root);
    const wall = this.tone(mix(look, '#FFF6F0', [0.12, 0.34, 0.52, 0.02][Math.floor(rnd() * 4)]!)), trim = this.tone(mix(look, '#1A1020', 0.42)), pale = this.tone('#F4E9F0');
    const box = (bw: number, bh: number, bd: number, y: number, m: Material = wall, x = 0, z = 0) => this.add(body, new RoundedBoxGeometry(bw, bh, bd, 2, 0.05), m, x, y + bh / 2, z);
    const panes = (bw: number, bd: number, a: number, b: number, wide?: number) => { const g = this.windows(bw, bd, a, b, rnd, look, wide); body.add(new Mesh(g, this.pane())); };
    let jib: Group | undefined;
    const crane = (tall: number) => {
      const steel = this.tone('#FFB02E'), x = w / 2 + 0.22, z = -d / 2 - 0.1;
      this.add(root, new BoxGeometry(0.13, tall, 0.13), steel, x, tall / 2, z);
      jib = new Group(); jib.position.set(x, tall, z); root.add(jib);
      this.add(jib, new BoxGeometry(2.5, 0.1, 0.1), steel, 0.72, 0.05, 0); this.add(jib, new BoxGeometry(0.1, 0.5, 0.1), steel, 0, 0.25, 0);
      this.add(jib, new BoxGeometry(0.34, 0.26, 0.24), this.tone('#4A3D50'), -0.42, -0.08, 0);
      this.add(jib, new BoxGeometry(0.02, 0.9, 0.02), pale, 1.55, -0.42, 0); this.add(jib, new BoxGeometry(0.34, 0.16, 0.34), wall, 1.55, -0.9, 0);
      this.light('#FF6470', 0.9, 0, 0.58, 0, 1, jib);
    };
    const frame = (from: number, to: number, bw: number, bd: number) => { const n = Math.max(1, Math.round((to - from) / 0.6)), q = (to - from) / n; for (let i = 0; i < n; i++) { for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) box(0.09, q, 0.09, from + i * q, trim, sx * (bw / 2 - 0.06), sz * (bd / 2 - 0.06)); box(bw, 0.08, bd, from + (i + 1) * q - 0.08, pale); } };
    if (lot.kind === 'house') {
      if (lot.style === 1) { // домик с двускатной крышей
        const eave = h * 0.72, over = 0.12, rise = 0.62;
        box(w, eave, d, 0, this.tone(mix(look, '#FFF6F0', 0.72))); panes(w, d, 0, eave, 0.24);
        const a = w / 2 + over, b = d / 2 + over, roof = new BufferGeometry();
        roof.setAttribute('position', new Float32BufferAttribute([-a, 0, b, a, 0, b, 0, rise, b, a, 0, -b, -a, 0, -b, 0, rise, -b, a, 0, b, a, 0, -b, 0, rise, -b, a, 0, b, 0, rise, -b, 0, rise, b, -a, 0, -b, -a, 0, b, 0, rise, b, -a, 0, -b, 0, rise, b, 0, rise, -b, -a, 0, -b, a, 0, -b, a, 0, b, -a, 0, -b, a, 0, b, -a, 0, b], 3)); roof.computeVertexNormals();
        this.add(body, roof, this.tone(look), 0, eave, 0); box(0.2, 0.55, 0.2, eave + 0.12, trim, w * 0.26, -d * 0.2);
      } else {
        const low = lot.style === 2 && h > 1.7 ? h * 0.58 : h, cut = low < h ? 0.66 : 1;
        box(w, low, d, 0); panes(w, d, 0, low);
        if (cut < 1) { box(w * cut, h - low, d * cut, low); panes(w * cut, d * cut, low, h); }
        box(w * cut + 0.1, 0.1, d * cut + 0.1, h, trim);
        if (lot.style === 3) { box(0.3, 0.3, 0.3, h + 0.1, pale, w * 0.26, d * 0.26); this.add(body, new CylinderGeometry(0.018, 0.018, 0.8, 5), pale, w * 0.26, h + 0.75, d * 0.26); }
        const mark = this.add(body, new PlaneGeometry(w * cut * 0.66, w * cut * 0.66), this.icon(lot.skill.id), 0, h + 0.112, 0, false); mark.rotation.x = -Math.PI / 2; mark.rotation.z = Math.PI / 4;
      }
    } else if (lot.kind === 'site') { const done = h * (lot.waiting ? 0.75 : 0.45); box(w, done, d, 0); panes(w, d, 0, done); frame(done, Math.max(h, 1.6), w, d); crane(Math.max(h, 1.6) + 1.2);
    } else if (lot.kind === 'tower' || lot.kind === 'rising') {
      const steps = [[1, 0, 0.5], [0.82, 0.5, 0.82], [0.6, 0.82, 1]] as const, dark = this.tone(mix(look, '#2A1B33', 0.5));
      for (const [k, a, b] of steps) {
        if (lot.kind === 'rising' && a > 0) { frame(a * h, b * h * (b === 1 ? 0.94 : 1), w * k, d * k); continue; }
        box(w * k, (b - a) * h, d * k, a * h, dark); panes(w * k, d * k, a * h, b * h, 0.13); box(w * k + 0.09, 0.1, d * k + 0.09, b * h - 0.05, this.tone(look));
      }
      if (lot.kind === 'tower') { this.add(body, new CylinderGeometry(0.02, 0.09, 1.5, 8), pale, 0, h + 0.78, 0); this.light(look, 2.4, 0, h + 1.5, 0, 0.95, body); } else crane(h + 0.9);
    } else { // запись на будущее: светящийся контур, дома ещё нет
      const shape = new BoxGeometry(w, h, d), line = new LineSegments(new EdgesGeometry(shape), new LineBasicMaterial({ color: mix(look, '#FFFFFF', 0.35), transparent: true, opacity: 0.95 })); line.position.y = h / 2; body.add(line);
      const veil = this.add(body, shape, new MeshBasicMaterial({ color: look, transparent: true, opacity: 0.13, depthWrite: false }), 0, h / 2, 0, false); veil.renderOrder = 2;
      for (let q = 1; q < 6; q++) { const l = new LineSegments(new EdgesGeometry(new BoxGeometry(w, 0.001, d)), new LineBasicMaterial({ color: look, transparent: true, opacity: 0.45 })); l.position.y = (h / 6) * q; body.add(l); }
      box(w + 0.1, 0.14, d + 0.1, 0, trim);
    }
    const glow = this.light(look, lot.kind === 'house' || lot.kind === 'site' ? 3.4 : 6.5, 0, 0.35, 0, 0.42, root), i = this.built.length;
    root.traverse((o) => { o.userData.lot = i; });
    this.built.push({ lot, root, body, glow, jib, poke: 0 });
  }

  /* ── жители ── */
  private skins: MeshBasicMaterial[] = [];
  private people() {
    const { cells, size, street, seed, reach } = this.plan, rnd = random(seed ^ 991), count = Math.min(18, cells.length * 2);
    for (let i = 0; i < count; i++) { const c = cells[i % cells.length]!, pawn = makePawn(); pawn.scale.setScalar(0.78); this.scene.add(pawn); pawn.traverse((q) => { const m = (q as Mesh).material as MeshBasicMaterial | undefined; if (m && m.side !== BackSide) this.skins.push(m); }); this.walkers.push({ pawn, cx: c.x, cz: c.z, r: size / 2 + street * (0.22 + rnd() * 0.12), at: rnd() * 4, speed: (rnd() > 0.5 ? 1 : -1) * (0.55 + rnd() * 0.35) * (4 / reach) }); }
  }

  /** Салют в цветах направлений, когда город достроен */
  private sparks = { value: -1 };
  private fireworks() {
    const rnd = random(this.plan.seed ^ 4242), R = this.plan.reach, colors = this.plan.cells.flatMap((c) => (c.skill ? LOOKS[c.skill.id].color : [])), pos: number[] = [], dir: number[] = [], col: number[] = [], start: number[] = [], c = new Color(), slim = innerWidth < 700;
    for (let b = 0; b < 11 && colors.length; b++) {
      const x = (rnd() - 0.5) * R * 1.5, y = R * (slim ? 0.8 + rnd() * 0.6 : 0.55 + rnd() * 0.35), z = (rnd() - 0.5) * R * 1.5, at = b * 0.5 + rnd() * 0.3, power = R * (slim ? 0.3 : 0.16) + R * rnd() * 0.12;
      c.set(mix(colors[b % colors.length]!, '#FFFFFF', 0.2));
      for (let i = 0; i < 130; i++) { const v = new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).setLength(power * (0.82 + rnd() * 0.18)); for (let tail = 0; tail < 5; tail++) { const dim = 1 - tail * 0.19; pos.push(x, y, z); dir.push(v.x, v.y, v.z); col.push(c.r * dim, c.g * dim, c.b * dim); start.push(at + tail * 0.05); } }
    }
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3)).setAttribute('aDir', new Float32BufferAttribute(dir, 3)).setAttribute('aCol', new Float32BufferAttribute(col, 3)).setAttribute('aAt', new Float32BufferAttribute(start, 1));
    const points = new Points(g, new ShaderMaterial({
      uniforms: { uT: this.sparks, uPx: { value: (slim ? 1.9 : 4.2) * Math.min(devicePixelRatio || 1, 2) } }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `attribute vec3 aDir; attribute vec3 aCol; attribute float aAt; uniform float uT; uniform float uPx; varying vec4 vC; void main(){ float p = (uT - aAt) / 2.1; float on = step(0., p) * step(p, 1.); vec3 at = position + aDir * (1. - pow(1. - clamp(p, 0., 1.), 3.)) - vec3(0., p * p * 1.8, 0.); vC = vec4(aCol * ${slim ? '1.5' : '2.6'}, on * smoothstep(0., .22, p) * pow(1. - clamp(p, 0., 1.), 1.3)); vec4 m = modelViewMatrix * vec4(at, 1.); gl_Position = on > 0. ? projectionMatrix * m : vec4(2., 2., 2., 1.); gl_PointSize = on * uPx * (1.4 - p * .5); }`,
      fragmentShader: 'varying vec4 vC; void main(){ float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(.5, .1, d)); }',
    }));
    points.frustumCulled = false;
    this.scene.add(points);
  }

  /* ── кадр ── */
  private resize() {
    const box = this.canvas.parentElement!, w = box.clientWidth, h = box.clientHeight;
    if (!w || !h || this.dead) return;
    this.w = w; this.h = h;
    const ratio = Math.min(devicePixelRatio || 1, w < 700 ? 1.75 : 2);
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio); this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    const wide = w > h, fit = (this.plan.reach * (wide ? 0.84 : 1.04)) / Math.tan((this.camera.fov * Math.PI) / 360) / Math.min(1, this.camera.aspect * (wide ? 1 : 1.08));
    // подписи сверху и карточка снизу: город чуть ниже середины
    this.camera.setViewOffset(w, h, wide ? -w * 0.14 : 0, wide ? -h * 0.03 : -h * 0.035, w, h);
    this.orbit.minDistance = fit * 0.3; this.orbit.maxDistance = fit * 1.5;
    this.camera.far = fit * 6; this.camera.position.sub(this.orbit.target).setLength(fit).add(this.orbit.target);
    this.camera.updateProjectionMatrix();
    this.orbit.update();
    this.render(0);
  }
  private wake = () => { cancelAnimationFrame(this.raf); if (this.dead || this.calm || document.hidden) return; this.last = performance.now(); this.raf = requestAnimationFrame(this.loop); };
  private loop = (now: number) => { const dt = Math.max(0, Math.min(0.2, (now - this.last) / 1000)); this.last = now; this.render(dt); this.raf = requestAnimationFrame(this.loop); };

  private render(dt: number) {
    if (this.dead || !this.w || !this.orbit) return;
    const before = this.time;
    this.time += dt;
    const t = this.time, night = smooth(BUILD, END, t), dusk = Math.sin(night * Math.PI);
    this.night.value = night;
    const a = 0.7 + night * 0.9, R = this.plan.reach;
    this.sun.position.set(Math.cos(a) * R * 1.6, R * (2 - night * 1.1), Math.sin(a) * R * 0.9);
    this.sun.color.set('#FFE3C2').lerp(new Color('#FF7A45'), dusk).lerp(new Color('#8E86E8'), night * night); this.sun.intensity = 3 - night * 1.9;
    this.sky.color.set('#FFE9FA').lerp(new Color('#A084DA'), night); this.sky.intensity = 1.5 - night * 0.6;
    (this.halo.material as SpriteMaterial).color.set('#94506E').lerp(new Color('#F0703A'), dusk).lerp(new Color('#5B2F78'), night * night); (this.halo.material as SpriteMaterial).opacity = 0.5 + dusk * 0.25;
    this.bulb.color.set('#8A7D86').lerp(new Color('#FFE2B0'), night);
    this.emblem.color.setScalar(0.85 + night * 0.55);
    this.bloom.strength = 0.05 + night * (this.w < 700 ? 0.36 : 0.5);
    for (const l of this.lamps) l.material.opacity = l.top * night;
    // дома вырастают с отскоком, под новым домом вспыхивает цвет направления
    this.built.forEach((b, i) => {
      const p = (t - b.lot.at) / GROW, on = p > 0;
      b.root.visible = on;
      if (!on) return;
      const g = back(p), wide = 0.55 + 0.45 * back(p * 1.5);
      b.poke = Math.max(0, b.poke - dt * 2.2);
      b.root.scale.set(wide, g * (1 + Math.sin(b.poke * 9) * b.poke * 0.08), wide);
      b.glow.material.opacity = Math.max(0.42 * night, (1 - clamp(p * 0.6)) * 0.95) + (i === this.picked ? 0.35 : 0);
      if (b.jib) b.jib.rotation.y = b.lot.seed + (this.calm ? 0 : Math.sin(t * 0.32 + b.lot.seed) * 1.5);
    });
    for (const m of this.skins) m.color.setRGB(1 - night * 0.42, 1 - night * 0.5, 1 - night * 0.4);
    for (const k of this.walkers) {
      k.at = (k.at + (k.speed * dt) / 4 + 4) % 4;
      const s = Math.floor(k.at), f = (k.at - s) * 2 - 1, [x, z] = [[f, -1], [1, f], [-f, 1], [-1, -f]][s]!;
      k.pawn.position.set(k.cx + x! * k.r, 0.02 + Math.abs(Math.sin(k.at * k.r * 5)) * 0.1, k.cz + z! * k.r);
    }
    const pick = this.built[this.picked];
    this.ring.visible = !!pick;
    if (pick) { (this.ring.material as MeshBasicMaterial).color.set(mix(LOOKS[pick.lot.skill.id].color, '#FFFFFF', 0.35)); this.ring.position.set(pick.lot.x, 0.245, pick.lot.z); this.ring.scale.setScalar(this.calm ? 1 : 1 + Math.sin(t * 3) * 0.05); const near = this.w > this.h ? 0.5 : 0.22; this.goal.set(pick.lot.x * near, 0.6, pick.lot.z * near); } else this.goal.set(0, 0.6, 0);
    const shift = this.goal.clone().sub(this.orbit.target).multiplyScalar(this.calm ? 1 : 1 - Math.exp(-3.5 * dt));
    this.orbit.target.add(shift); this.camera.position.add(shift);
    if (dt) this.orbit.update(dt); else this.camera.lookAt(this.orbit.target);
    // тени пересчитываем, пока город строится и темнеет: дальше они почти не меняются
    this.renderer.shadowMap.autoUpdate = before < END + 1;
    // ореол всегда за островом, иначе он ложится на город дымкой
    this.halo.position.copy(this.orbit.target).multiplyScalar(2).sub(this.camera.position).setLength(R * 2.2);
    this.sparks.value = this.calm ? -1 : t - (END - 1.5);
    this.composer.render(dt);
    this.onFrame(t, this.spot);
  }
  private tip = new Vector3();
  private spot = (i: number) => {
    const b = this.built[i]!, p = this.tip.set(b.lot.x, 0.22 + (b.lot.h + (b.lot.kind === 'tower' ? 1.7 : b.lot.kind === 'rising' ? 1.3 : 0.4)) * b.root.scale.y, b.lot.z).project(this.camera);
    return { x: ((p.x + 1) / 2) * this.w, y: ((1 - p.y) / 2) * this.h, on: b.root.visible };
  };

  /* ── управление ── */
  select(i: number) { this.picked = i; const b = this.built[i]; if (b) b.poke = 1; if (this.calm) this.render(0); }
  /** Дом под пальцем или -1 */
  hit(x: number, y: number) {
    const ray = new Raycaster(); ray.setFromCamera(new Vector2((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), this.camera);
    const found = ray.intersectObjects(this.built.filter((b) => b.root.visible).map((b) => b.root), true).find((h) => !(h.object instanceof Sprite));
    return found ? (found.object.userData.lot as number) : -1;
  }
  zoom(k: number) { const v = this.camera.position.clone().sub(this.orbit.target), len = Math.min(this.orbit.maxDistance, Math.max(this.orbit.minDistance, v.length() * k)); this.camera.position.copy(this.orbit.target).add(v.setLength(len)); this.render(0); }
  turn(by: number) { this.touched = true; this.orbit.autoRotate = false; const v = this.camera.position.clone().sub(this.orbit.target).applyAxisAngle(new Vector3(0, 1, 0), by); this.camera.position.copy(this.orbit.target).add(v); this.render(0); }
  replay() { this.time = 0; this.picked = -1; if (!this.touched) this.orbit.autoRotate = true; }
  finish() { this.time = Math.max(this.time, BUILD); }
  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf); document.removeEventListener('visibilitychange', this.wake);
    this.watch.disconnect(); this.orbit.dispose();
    freeTree(this.scene); this.soft.dispose();
    this.composer.passes.forEach((p) => p.dispose()); this.composer.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss();
  }
}
