// The island: a stylized server campus at sea, drawn with three.js. Hosts are little server towers
// with screen faces; the control node is the lighthouse; group pads sit on the grass. Everything
// readable is a DOM label positioned over the scene each frame (data-anchor), never text in 3D.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Status } from '../engine/model.ts';
import { Festival } from './festival.ts';
import { Freer } from './free.ts';

export type Face = 'calm' | 'happy' | 'sad' | 'sleep' | 'busy' | 'wow';
export interface HostView { name: string; groups: string[]; down?: boolean; face?: Face }
export type Pick = { kind: 'host'; name: string } | { kind: 'pad'; name: string } | { kind: 'sea' };

export const STATUS_COLOR: Record<Status | 'idle', number> = { ok: 0x3ddc84, changed: 0xffc53d, failed: 0xff4d4f, skipped: 0x36cfc9, unreachable: 0xff2e63, idle: 0x5b8cff };
export const GROUP_COLORS = [0x5b8cff, 0xb37feb, 0xff9c6e, 0x36cfc9, 0xf759ab, 0x95de64];

interface HostObj {
  name: string; group: THREE.Group; body: THREE.Mesh; screen: THREE.Mesh; tex: THREE.CanvasTexture; ctx: CanvasRenderingContext2D;
  lamp: THREE.Mesh; rings: THREE.Mesh[]; target: THREE.Vector3; face: Face; color: number; flash: number; hop: number; down: boolean; drag: boolean;
}
interface Packet { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t0: number; dur: number; done?: () => void }

const ISLAND_R = 11;

/** Screen pixels kept free under the hosts for their DOM labels (name, role, groups, bet). */
const LABEL_ROOM = 64;

export class Island {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private freer = new Freer(this.scene);
  private camera = new THREE.PerspectiveCamera(36, 1, 0.1, 500);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private sun = new THREE.DirectionalLight(0xffe2b8, 2.4);
  private hemi = new THREE.HemisphereLight(0xbfdcff, 0x3a5a40, 0.9);
  private sea: THREE.Mesh;
  private sky: THREE.Mesh;
  private ground = new THREE.Group();
  private hostsG = new THREE.Group();
  private padsG = new THREE.Group();
  private fx = new THREE.Group();
  private lighthouse = new THREE.Group();
  private lamp!: THREE.Mesh;
  private beam!: THREE.Mesh;
  private hosts = new Map<string, HostObj>();
  private pads = new Map<string, { mesh: THREE.Mesh; pos: THREE.Vector3; color: number }>();
  private packets: Packet[] = [];
  private pool: THREE.Mesh[] = [];
  private overlay: HTMLElement | null = null;
  private ray = new THREE.Raycaster();
  private camTarget = new THREE.Vector3(0, 1.4, 0);
  private camDist = 30;
  private yaw = 0; private pitch = 0.72;
  private userYaw = 0; private userZoom = 1;
  private insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private awaitInsets = false;
  private w = 1; private h = 1;
  private last = performance.now();
  private beamTarget: THREE.Vector3 | null = null;
  private beamUntil = 0;
  private dragHost: HostObj | null = null;
  private down: { x: number; y: number; t: number; host: HostObj | null; moved: boolean } | null = null;
  frames = 0;
  /** Visitors, storm, pedestal, archipelago and the light show. */
  readonly fest: Festival;
  private view: 'island' | 'map' = 'island';
  private storm = 0;
  private flick = 0;
  private baseLight = { sun: 2.4, hemi: 0.9 };
  private bloomOn = true;
  motion = true;
  paused = false;
  dark = true;
  /** A slow orbit for the title screen. */
  drift = false;
  onPick: ((p: Pick) => void) | null = null;
  onDrop: ((host: string, pad: string | null) => void) | null = null;
  /** Hosts may be dragged (inventory tickets). */
  dragHosts = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.28;
    this.scene.fog = new THREE.Fog(0x0b1a33, 60, 160);

    this.sun.position.set(-18, 26, 14);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 80 });
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun, this.hemi);

    this.sky = this.makeSky();
    this.sea = this.makeSea();
    this.scene.add(this.sky, this.sea, this.ground, this.padsG, this.hostsG, this.fx, this.lighthouse);
    this.buildIsland();
    this.buildLighthouse();
    this.fest = new Festival(this.scene, (n) => this.hosts.get(n)?.target ?? null, () => [...this.hosts.values()].filter((h) => !h.down).map((h) => h.name), (o) => this.freer.add(o));

    try {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.35, 0.92);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    } catch { this.composer = null; }

    canvas.addEventListener('pointerdown', (e) => this.pointerDown(e));
    addEventListener('pointermove', (e) => this.pointerMove(e));
    addEventListener('pointerup', (e) => this.pointerUp(e));
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.userZoom = THREE.MathUtils.clamp(this.userZoom * (e.deltaY > 0 ? 1.08 : 0.92), 0.6, 1.5); }, { passive: false });
    addEventListener('resize', () => this.resize());
    this.resize();
    this.setTheme(true);
    const loop = (t: number) => { requestAnimationFrame(loop); this.tick(t); };
    requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------------ world building
  private makeSky(): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x0a1530) }, mid: { value: new THREE.Color(0x1d3b6e) }, bottom: { value: new THREE.Color(0xff9a62) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ float y = vP.y; vec3 c = y > 0.08 ? mix(mid, top, smoothstep(0.08, 0.6, y)) : mix(bottom, mid, smoothstep(-0.05, 0.08, y)); gl_FragColor = vec4(c, 1.0); }',
    });
    return new THREE.Mesh(new THREE.SphereGeometry(240, 32, 16), mat);
  }

  private makeSea(): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(400, 400, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: false, fog: true,
      uniforms: { t: { value: 0 }, deep: { value: new THREE.Color(0x0c2f55) }, shallow: { value: new THREE.Color(0x1f7a9c) }, glint: { value: new THREE.Color(0xffd2a1) }, fogColor: { value: new THREE.Color() }, fogNear: { value: 60 }, fogFar: { value: 160 } },
      vertexShader: 'varying vec3 vW; #include <fog_pars_vertex>\nvoid main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition; #include <fog_vertex>\n}'.replace(/#include <(\w+)>/g, (m) => `\n${m}\n`),
      fragmentShader: 'uniform float t; uniform vec3 deep; uniform vec3 shallow; uniform vec3 glint; varying vec3 vW; #include <fog_pars_fragment>\nvoid main(){ float d = length(vW.xz); float shore = smoothstep(18.0, 11.5, d); float w = sin(vW.x*0.35 + t*0.9) * sin(vW.z*0.3 - t*0.7) + sin((vW.x+vW.z)*0.6 + t*1.3)*0.5; vec3 c = mix(deep, shallow, shore*0.85); c += glint * pow(max(w,0.0),10.0) * 0.09; float foam = smoothstep(12.6, 11.4, d) * (0.5 + 0.5*sin(t*1.6 + d*3.0)); c = mix(c, vec3(0.95), foam*0.35); gl_FragColor = vec4(c,1.0); #include <fog_fragment>\n}'.replace(/#include <(\w+)>/g, (m) => `\n${m}\n`),
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = -0.35;
    m.receiveShadow = false;
    return m;
  }

  private buildIsland() {
    const g = this.ground;
    // Sand rim and grass top: low, wide, slightly irregular.
    const sandGeo = new THREE.CylinderGeometry(ISLAND_R + 1.2, ISLAND_R + 2.4, 1.2, 48, 1);
    const pos = sandGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); const a = Math.atan2(z, x); const k = 1 + Math.sin(a * 5) * 0.04 + Math.sin(a * 11) * 0.02; pos.setX(i, x * k); pos.setZ(i, z * k); }
    sandGeo.computeVertexNormals();
    const sand = new THREE.Mesh(sandGeo, new THREE.MeshStandardMaterial({ color: 0xe8cf9a, roughness: 0.95 }));
    sand.position.y = -0.55; sand.receiveShadow = true;
    const grassGeo = new THREE.CylinderGeometry(ISLAND_R, ISLAND_R + 0.6, 0.5, 64, 1);
    const gp = grassGeo.attributes.position;
    for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), z = gp.getZ(i); const a = Math.atan2(z, x); const k = 1 + Math.sin(a * 5) * 0.04 + Math.sin(a * 11) * 0.02; gp.setX(i, x * k); gp.setZ(i, z * k); }
    grassGeo.computeVertexNormals();
    const grass = new THREE.Mesh(grassGeo, new THREE.MeshStandardMaterial({ color: 0x4c8a3e, roughness: 0.95 }));
    grass.position.y = 0.1; grass.receiveShadow = true;
    g.add(sand, grass);
    // A stone path from the lighthouse to the dock.
    const stone = new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 1 });
    for (let i = 0; i < 9; i++) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.08, 10), stone);
      s.position.set(Math.sin(i * 0.7) * 0.5, 0.38, -6.2 + i * 1.35); s.receiveShadow = true; g.add(s);
    }
    // Pine trees around the edge (the shop is Pinecone Outfitters).
    const trunk = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 });
    const leaf = new THREE.MeshStandardMaterial({ color: 0x2f6b3f, roughness: 0.85 });
    const rnd = mulberry(7);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rnd() * 0.2;
      if (Math.abs(Math.sin(a)) > 0.86 && Math.cos(a) > -0.2 && a > Math.PI * 0.3 && a < Math.PI * 0.7) continue; // keep the dock clear
      const r = ISLAND_R - 0.9 - rnd() * 1.4;
      const tree = new THREE.Group();
      const s = 0.7 + rnd() * 0.6;
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.7, 6), trunk); tr.position.y = 0.35; tr.castShadow = true;
      tree.add(tr);
      for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.9 - k * 0.22, 1.1, 7), leaf); c.position.y = 0.9 + k * 0.55; c.castShadow = true; tree.add(c); }
      tree.scale.setScalar(s);
      tree.position.set(Math.cos(a) * r, 0.35, Math.sin(a) * r);
      g.add(tree);
    }
    // A little dock at the front.
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6143, roughness: 0.9 });
    const dock = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 4), wood); dock.position.set(0, 0.05, ISLAND_R + 2.2); dock.castShadow = dock.receiveShadow = true;
    g.add(dock);
  }

  private buildLighthouse() {
    const L = this.lighthouse;
    const white = new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.7 });
    const red = new THREE.MeshStandardMaterial({ color: 0xd8262b, roughness: 0.55 });
    for (let i = 0; i < 5; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(1.05 - (i + 1) * 0.1, 1.05 - i * 0.1, 1.2, 24), i % 2 ? red : white);
      seg.position.y = 0.35 + 0.6 + i * 1.2; seg.castShadow = true; L.add(seg);
    }
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.15, 24), new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.6, roughness: 0.4 }));
    deck.position.y = 6.75; L.add(deck);
    this.lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.8, 16), new THREE.MeshStandardMaterial({ color: 0xfff2c4, emissive: 0xffc35a, emissiveIntensity: 1.6 }));
    this.lamp.position.y = 7.25; L.add(this.lamp);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.8, 24), red); roof.position.y = 8.05; roof.castShadow = true; L.add(roof);
    const beamGeo = new THREE.ConeGeometry(0.9, 1, 24, 1, true);
    beamGeo.translate(0, -0.5, 0); beamGeo.rotateX(-Math.PI / 2);
    this.beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xfff0b3, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.beam.position.y = 7.25; L.add(this.beam);
    const lt = new THREE.PointLight(0xffd27a, 6, 14, 2); lt.position.y = 7.3; L.add(lt);
    L.position.set(0, 0, -7.2);
  }

  // ------------------------------------------------------------------ hosts and pads
  private makeHost(v: HostView): HostObj {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.5, 2.1, 1.2, 4, 0.18), new THREE.MeshStandardMaterial({ color: 0x2d3446, metalness: 0.35, roughness: 0.45 }));
    body.position.y = 1.25; body.castShadow = true; body.receiveShadow = true;
    const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.84), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.3 }));
    screen.position.set(0, 1.55, 0.61);
    const vents = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.36, 0.02), new THREE.MeshStandardMaterial({ color: 0x1a1f2b, roughness: 0.8 }));
    vents.position.set(0, 0.62, 0.61);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), new THREE.MeshStandardMaterial({ color: 0x5b8cff, emissive: 0x5b8cff, emissiveIntensity: 1.1 }));
    lamp.position.set(0.5, 2.42, 0.3);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.16, 28), new THREE.MeshStandardMaterial({ color: 0x3b4356, roughness: 0.7 }));
    base.position.y = 0.42; base.receiveShadow = true;
    group.add(body, screen, vents, lamp, base);
    group.userData.host = v.name;
    for (const m of [body, screen, vents, base]) m.userData.host = v.name;
    const h: HostObj = { name: v.name, group, body, screen, tex, ctx, lamp, rings: [], target: new THREE.Vector3(), face: v.face ?? 'calm', color: STATUS_COLOR.idle, flash: 0, hop: 0, down: !!v.down, drag: false };
    this.drawFace(h);
    return h;
  }

  private drawFace(h: HostObj) {
    const c = h.ctx, W = 128, H = 96;
    const col = '#' + h.color.toString(16).padStart(6, '0');
    c.fillStyle = '#0b1020'; c.fillRect(0, 0, W, H);
    const gr = c.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, 70); gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gr; c.fillRect(0, 0, W, H);
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 7; c.lineCap = 'round';
    const f = h.down ? 'sleep' : h.face;
    const eye = (x: number) => {
      if (f === 'sleep') { c.beginPath(); c.moveTo(x - 10, 38); c.lineTo(x + 10, 38); c.stroke(); }
      else if (f === 'happy') { c.beginPath(); c.arc(x, 42, 10, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
      else if (f === 'wow') { c.beginPath(); c.arc(x, 38, 9, 0, Math.PI * 2); c.fill(); }
      else if (f === 'busy') { c.fillRect(x - 9, 32, 18, 10); }
      else { c.beginPath(); c.ellipse(x, 38, 7, 10, 0, 0, Math.PI * 2); c.fill(); }
    };
    eye(42); eye(86);
    c.beginPath();
    if (f === 'happy') c.arc(64, 56, 18, Math.PI * 0.15, Math.PI * 0.85);
    else if (f === 'sad') c.arc(64, 80, 16, Math.PI * 1.2, Math.PI * 1.8);
    else if (f === 'wow') c.arc(64, 68, 8, 0, Math.PI * 2);
    else if (f === 'sleep') { c.moveTo(54, 70); c.lineTo(74, 70); }
    else { c.moveTo(52, 68); c.quadraticCurveTo(64, 74, 76, 68); }
    c.stroke();
    if (f === 'sleep') { c.font = 'bold 18px sans-serif'; c.fillText('z', 98, 24); c.font = 'bold 13px sans-serif'; c.fillText('z', 110, 12); }
    h.tex.needsUpdate = true;
  }

  /** Puts the hosts on the island. With pads, hosts stand on their first group's pad; others wait on the dock. */
  setHosts(views: HostView[], pads: string[] = []) {
    for (const h of this.hosts.values()) { this.hostsG.remove(h.group); this.freer.add(h.group); h.tex.dispose(); }
    this.hosts.clear();
    for (const p of this.pads.values()) { this.padsG.remove(p.mesh); this.freer.add(p.mesh); }
    this.pads.clear();
    pads.forEach((name, i) => {
      const color = GROUP_COLORS[i % GROUP_COLORS.length];
      const n = pads.length;
      const x = (i - (n - 1) / 2) * 6.2;
      const pos = new THREE.Vector3(x, 0.38, -1.2);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.8, 0.1, 40), new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true, opacity: 0.55, emissive: color, emissiveIntensity: 0.15 }));
      mesh.position.copy(pos); mesh.receiveShadow = true; mesh.userData.pad = name;
      this.padsG.add(mesh);
      this.pads.set(name, { mesh, pos, color });
    });
    for (const v of views) { const h = this.makeHost(v); this.hosts.set(v.name, h); this.hostsG.add(h.group); }
    this.layout(views, true);
  }

  /** Moves hosts to where their groups say, and refreshes their group rings. */
  updateHosts(views: HostView[]) {
    for (const v of views) { const h = this.hosts.get(v.name); if (!h) continue; h.down = !!v.down; if (v.face) h.face = v.face; this.drawFace(h); }
    this.layout(views, false);
  }

  private layout(views: HostView[], snap: boolean) {
    const padNames = [...this.pads.keys()];
    if (padNames.length) {
      const byPad = new Map<string, HostView[]>(); const dock: HostView[] = [];
      for (const v of views) { const p = v.groups.find((g) => this.pads.has(g)); if (p) byPad.set(p, [...(byPad.get(p) ?? []), v]); else dock.push(v); }
      for (const [p, list] of byPad) {
        const c = this.pads.get(p)!.pos;
        list.forEach((v, i) => { const n = list.length; const cols = Math.min(n, 2); const r = Math.floor(i / cols), k = i % cols; this.place(v.name, c.x + (k - (cols - 1) / 2) * 2.2, c.z - 0.9 + r * 2.0 - (Math.ceil(n / cols) - 1) * 0.6, snap); });
      }
      dock.forEach((v, i) => this.place(v.name, (i - (dock.length - 1) / 2) * 2.1, 6.4, snap));
    } else {
      // A gentle arc in front of the lighthouse, grouped by first group.
      const sorted = [...views].sort((a, b) => (a.groups[0] ?? '~').localeCompare(b.groups[0] ?? '~'));
      const n = sorted.length;
      const rows = n > 7 ? 2 : 1;
      const perRow = Math.ceil(n / rows);
      sorted.forEach((v, i) => {
        const r = Math.floor(i / perRow), k = i % perRow, m = Math.min(perRow, n - r * perRow);
        const span = Math.min(2.4, 16 / Math.max(m, 1));
        const x = (k - (m - 1) / 2) * span;
        this.place(v.name, x, 0.4 + r * 2.8 + Math.abs(x) * 0.12, snap);
      });
    }
    for (const v of views) this.setRings(v);
    this.fit();
  }

  private place(name: string, x: number, z: number, snap: boolean) {
    const h = this.hosts.get(name); if (!h) return;
    h.target.set(x, 0, z);
    if (snap || !this.motion) h.group.position.copy(h.target);
  }

  private setRings(v: HostView) {
    const h = this.hosts.get(v.name); if (!h) return;
    for (const r of h.rings) { h.group.remove(r); this.freer.add(r); }
    h.rings = [];
    const pads = [...this.pads.keys()];
    v.groups.forEach((g, i) => {
      const idx = pads.indexOf(g);
      const color = idx >= 0 ? GROUP_COLORS[idx % GROUP_COLORS.length] : GROUP_COLORS[(hash(g)) % GROUP_COLORS.length];
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0 + i * 0.16, 0.05, 8, 40), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5 }));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.52 + i * 0.02;
      h.group.add(ring); h.rings.push(ring);
    });
  }

  setFace(name: string, face: Face) { const h = this.hosts.get(name); if (!h || h.face === face) return; h.face = face; this.drawFace(h); }

  /** A host shows a run result: its lamp and screen take the status colour, and it hops. */
  showStatus(name: string, s: Status) {
    const h = this.hosts.get(name); if (!h) return;
    h.color = STATUS_COLOR[s];
    h.face = s === 'ok' ? 'happy' : s === 'changed' ? 'wow' : s === 'skipped' ? 'calm' : 'sad';
    if (s === 'unreachable') h.down = true;
    h.flash = 1; h.hop = this.motion ? 1 : 0;
    this.drawFace(h);
    const lm = h.lamp.material as THREE.MeshStandardMaterial; lm.color.setHex(h.color); lm.emissive.setHex(h.color);
  }
  resetStatus(views: HostView[]) {
    for (const v of views) { const h = this.hosts.get(v.name); if (!h) continue; h.color = STATUS_COLOR.idle; h.down = !!v.down; h.face = v.face ?? 'calm'; h.flash = 0; this.drawFace(h); const lm = h.lamp.material as THREE.MeshStandardMaterial; lm.color.setHex(h.color); lm.emissive.setHex(h.color); }
  }

  /** The lighthouse sends a glowing packet to each named host; `done` runs as each arrives. */
  send(names: string[], ms: number, done: (name: string) => void) {
    const from = new THREE.Vector3(0, 7.25, -7.2);
    for (const n of names) {
      const h = this.hosts.get(n); if (!h) { done(n); continue; }
      if (!this.motion) { done(n); continue; }
      const mesh = this.pool.pop() ?? new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff0b3 }));
      mesh.visible = true; if (!mesh.parent) this.fx.add(mesh);
      this.packets.push({ mesh, from, to: h.group.position.clone().add(new THREE.Vector3(0, 2.3, 0)), t0: performance.now(), dur: ms, done: () => done(n) });
    }
    if (names.length) { const h = this.hosts.get(names[0]); if (h) { this.beamTarget = h.group.position.clone(); this.beamUntil = performance.now() + ms + 200; } }
  }
  /** Ends every packet in flight at once (Skip). */
  flush() { const ps = this.packets; this.packets = []; for (const p of ps) { p.mesh.visible = false; this.pool.push(p.mesh); p.done?.(); } }

  // ------------------------------------------------------------------ view
  setTheme(dark: boolean) {
    this.dark = dark;
    const sky = this.sky.material as THREE.ShaderMaterial;
    const sea = this.sea.material as THREE.ShaderMaterial;
    if (dark) {
      sky.uniforms.top.value.setHex(0x070f24); sky.uniforms.mid.value.setHex(0x1b2f5c); sky.uniforms.bottom.value.setHex(0xe0794e);
      sea.uniforms.deep.value.setHex(0x0a2546); sea.uniforms.shallow.value.setHex(0x1a6b8c);
      this.sun.color.setHex(0xffb98a); this.baseLight = { sun: 1.7, hemi: 0.35 }; (this.scene.fog as THREE.Fog).color.setHex(0x1a2a4c);
      this.renderer.toneMappingExposure = 0.95; if (this.bloom) this.bloom.strength = 0.45;
    } else {
      sky.uniforms.top.value.setHex(0x5aa0e6); sky.uniforms.mid.value.setHex(0xa8d4f5); sky.uniforms.bottom.value.setHex(0xffe4c2);
      sea.uniforms.deep.value.setHex(0x1f6fa8); sea.uniforms.shallow.value.setHex(0x3fb5c9);
      this.sun.color.setHex(0xfff1dc); this.baseLight = { sun: 2.3, hemi: 0.6 }; (this.scene.fog as THREE.Fog).color.setHex(0xbcdcf5);
      this.renderer.toneMappingExposure = 1.0; if (this.bloom) this.bloom.strength = 0.2;
    }
    sea.uniforms.fogColor.value.copy((this.scene.fog as THREE.Fog).color);
  }

  setQuality(q: 'high' | 'low') {
    this.bloomOn = q === 'high';
    this.renderer.setPixelRatio(q === 'high' ? Math.min(devicePixelRatio || 1, 2) : 1);
    this.renderer.shadowMap.enabled = q === 'high';
    this.resize();
  }

  /** waitForInsets: keep the labels hidden until the new screen has measured its panels (setInsets). Until then the
   *  insets are the last screen's (or none), and the labels would be spread over space that a panel now covers. */
  setOverlay(el: HTMLElement | null, waitForInsets = false) { this.overlay = el; this.awaitInsets = !!el && waitForInsets; }
  setInsets(top: number, right: number, bottom: number, left = 0) { this.insets = { top, right, bottom, left }; this.awaitInsets = false; this.fit(); }

  private resize() {
    this.w = innerWidth; this.h = innerHeight;
    this.renderer.setSize(this.w, this.h, false);
    this.composer?.setSize(this.w, this.h);
    this.bloom?.resolution.set(this.w / 2, this.h / 2);
    this.camera.aspect = this.w / this.h;
    this.fit();
  }

  /** Frames every host (and the lighthouse) in the space the HUD leaves free. */
  private fit() {
    const { top, right, left } = this.insets;
    const bottom = this.insets.bottom + (this.view === 'map' ? 0 : LABEL_ROOM); // the host labels hang below the hosts
    const fw = Math.max(200, this.w - left - right), fh = Math.max(200, this.h - top - bottom);
    const box = new THREE.Box3().setFromPoints([new THREE.Vector3(-ISLAND_R * 0.85, 0, -9), new THREE.Vector3(ISLAND_R * 0.85, 3, ISLAND_R * 0.8), new THREE.Vector3(0, 8.6, -7.2)]);
    if (this.view === 'map') for (const p of this.fest.islePositions()) box.expandByPoint(p.clone().add(new THREE.Vector3(4, 2, 4))).expandByPoint(p.clone().add(new THREE.Vector3(-4, 0, -4)));
    else for (const h of this.hosts.values()) box.expandByPoint(h.target.clone().add(new THREE.Vector3(1.4, 2.6, 1.4))).expandByPoint(h.target.clone().add(new THREE.Vector3(-1.4, 0, -1)));
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    this.camTarget.set(centre.x, 1.2, centre.z + 0.5);
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const aspect = fw / fh;
    const needH = (size.z * Math.sin(this.pitch) + size.y * Math.cos(this.pitch)) * 1.02;
    const needW = size.x * 1.02;
    const distH = needH / 2 / Math.tan(vfov / 2);
    const distW = needW / 2 / Math.tan(vfov / 2) / aspect;
    this.camDist = Math.max(distH, distW, 14);
    if (top || right || bottom || left) this.camera.setViewOffset(this.w, this.h, (right - left) / 2, (bottom - top) / 2, this.w, this.h);
    else this.camera.clearViewOffset();
    this.camera.fov = 36 * (fh / this.h) < 20 ? 36 : 36;
    this.camera.updateProjectionMatrix();
  }

  /** Screen position of a named thing, for DOM labels: host:web1, pad:webservers, lighthouse. */
  anchor(id: string): { x: number; y: number; vis: boolean } | null {
    const [kind, name] = id.split(':');
    let p: THREE.Vector3 | null = null;
    if (kind === 'host') { const h = this.hosts.get(name); if (h) p = h.group.position.clone().add(new THREE.Vector3(0, -0.1, 0.9)); }
    else if (kind === 'hosttop') { const h = this.hosts.get(name); if (h) p = h.group.position.clone().add(new THREE.Vector3(0, 2.9, 0)); }
    else if (kind === 'pad') { const pd = this.pads.get(name); if (pd) p = pd.pos.clone().add(new THREE.Vector3(0, 0, 2.6)); }
    else if (kind === 'lighthouse') p = new THREE.Vector3(0, 8.9, -7.2);
    else if (kind === 'pedestal') p = this.fest.pedestalAnchor();
    else if (kind === 'isle') { const q = this.fest.islePositions()[Number(name)]; if (q) p = q.clone().add(new THREE.Vector3(0, 3.2, 0)); }
    if (!p) return null;
    p.project(this.camera);
    return { x: (p.x + 1) / 2 * this.w, y: (1 - p.y) / 2 * this.h, vis: p.z < 1 };
  }

  // ------------------------------------------------------------------ festival hooks
  /** 'map' pulls the camera out to show every isle reached; 'island' frames the hosts. */
  setView(v: 'island' | 'map') { if (this.view === v) return; this.view = v; this.fit(); }
  setStorm(on: boolean) { this.storm = on ? 1 : 0; this.fest.setStorm(on); }
  /** The lights stutter: a power flicker. */
  flicker() { this.flick = 1; this.fest.lightning(); }
  /** Points the lighthouse beam at a host for a while (drills, aims). */
  aimBeam(name: string | null, ms = 1600) { const h = name ? this.hosts.get(name) : null; this.beamTarget = h ? h.target.clone() : null; this.beamUntil = performance.now() + ms; }

  // ------------------------------------------------------------------ input
  private pick(e: PointerEvent): { host?: HostObj; pad?: string } {
    const r = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const hit = this.ray.intersectObjects([...this.hostsG.children, ...this.padsG.children], true).find((x) => x.object.userData.host || x.object.userData.pad);
    if (!hit) return {};
    if (hit.object.userData.host) return { host: this.hosts.get(hit.object.userData.host) };
    return { pad: hit.object.userData.pad };
  }
  private padAt(e: PointerEvent): string | null {
    const r = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const pt = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.4), pt)) return null;
    for (const [n, p] of this.pads) if (pt.distanceTo(p.pos) < 3.0) return n;
    return null;
  }
  private pointerDown(e: PointerEvent) {
    const p = this.pick(e);
    this.down = { x: e.clientX, y: e.clientY, t: performance.now(), host: p.host ?? null, moved: false };
    if (p.host && this.dragHosts) { this.dragHost = p.host; this.canvas.setPointerCapture?.(e.pointerId); }
  }
  private pointerMove(e: PointerEvent) {
    const d = this.down; if (!d) { this.hover(e); return; }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) > 6) d.moved = true;
    if (!d.moved) return;
    if (this.dragHost) {
      const r = this.canvas.getBoundingClientRect();
      const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.ray.setFromCamera(v, this.camera);
      const pt = new THREE.Vector3();
      if (this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.4), pt)) { this.dragHost.drag = true; this.dragHost.group.position.set(pt.x, 0.8, pt.z); }
      for (const [n, pd] of this.pads) (pd.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = this.padAt(e) === n ? 0.6 : 0.15;
    } else if (!d.host) {
      this.userYaw = THREE.MathUtils.clamp(this.userYaw - dx * 0.004, -0.7, 0.7);
      d.x = e.clientX; d.y = e.clientY;
    }
  }
  private pointerUp(e: PointerEvent) {
    const d = this.down; this.down = null;
    const dh = this.dragHost; this.dragHost = null;
    for (const pd of this.pads.values()) (pd.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.15;
    if (!d) return;
    if (dh && d.moved) { dh.drag = false; this.onDrop?.(dh.name, this.padAt(e)); return; }
    if (d.moved) return;
    if (e.target !== this.canvas) return;
    const p = this.pick(e);
    if (p.host) this.onPick?.({ kind: 'host', name: p.host.name });
    else if (p.pad) this.onPick?.({ kind: 'pad', name: p.pad });
    else { const pad = this.padAt(e); this.onPick?.(pad ? { kind: 'pad', name: pad } : { kind: 'sea' }); }
  }
  private hover(e: PointerEvent) {
    if (e.target !== this.canvas) return;
    const p = this.pick(e);
    this.canvas.style.cursor = p.host || p.pad ? 'pointer' : 'grab';
  }

  // ------------------------------------------------------------------ frame
  private tick(now: number) {
    const dt = Math.min(50, now - this.last); this.last = now;
    if (document.hidden || this.paused) return;
    this.frames++;
    this.freer.flush();
    const t = now / 1000;
    (this.sea.material as THREE.ShaderMaterial).uniforms.t.value = this.motion ? t : 0;
    if (this.drift && this.motion) this.yaw = Math.sin(t / 9) * 0.35; else this.yaw += (0 - this.yaw) * 0.05;
    const yaw = this.yaw + this.userYaw;
    const dist = this.camDist * this.userZoom;
    const cam = this.camera;
    cam.position.set(this.camTarget.x + Math.sin(yaw) * Math.cos(this.pitch) * dist, this.camTarget.y + Math.sin(this.pitch) * dist, this.camTarget.z + Math.cos(yaw) * Math.cos(this.pitch) * dist);
    cam.lookAt(this.camTarget);
    // Hosts glide to their places, hop when they get a result, and glow briefly.
    for (const h of this.hosts.values()) {
      if (!h.drag) h.group.position.lerp(h.target, this.motion ? Math.min(1, dt / 160) : 1);
      if (h.hop > 0) { h.hop = Math.max(0, h.hop - dt / 420); h.group.position.y = h.target.y + Math.sin((1 - h.hop) * Math.PI) * 0.55; }
      const bm = h.body.material as THREE.MeshStandardMaterial;
      if (h.flash > 0) { h.flash = Math.max(0, h.flash - dt / 900); bm.emissive.setHex(h.color); bm.emissiveIntensity = h.flash * 0.5; } else bm.emissiveIntensity = 0;
      (h.screen.material as THREE.MeshStandardMaterial).emissiveIntensity = h.down ? 0.25 : 0.9;
    }
    // Packets arc from the lighthouse to the hosts.
    for (let i = this.packets.length - 1; i >= 0; i--) {
      const p = this.packets[i];
      const k = Math.min(1, (now - p.t0) / p.dur);
      p.mesh.position.copy(p.from).lerp(p.to, k); p.mesh.position.y += Math.sin(Math.PI * k) * 2.2;
      if (k >= 1) { p.mesh.visible = false; this.pool.push(p.mesh); this.packets.splice(i, 1); p.done?.(); }
    }
    // The beam turns toward the host being worked on, then fades.
    const bmat = this.beam.material as THREE.MeshBasicMaterial;
    if (this.beamTarget && now < this.beamUntil) {
      const from = new THREE.Vector3(0, 7.25, -7.2);
      const to = this.beamTarget.clone().add(new THREE.Vector3(0, 1.4, 0));
      const len = from.distanceTo(to);
      this.beam.scale.set(1.6, 1.6, len);
      this.beam.lookAt(to);
      bmat.opacity += (0.22 - bmat.opacity) * 0.15;
    } else bmat.opacity *= 0.9;
    (this.lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.5 + (this.motion ? Math.sin(t * 2) * 0.3 : 0);
    this.fest.motion = this.motion;
    this.fest.update(dt, now);
    // Storms and power flickers dim the island.
    this.flick = Math.max(0, this.flick - dt / 1400);
    const dim = (1 - this.storm * 0.55) * (1 - (this.flick > 0 ? (Math.sin(this.flick * 40) > 0 ? 0.7 : 0.3) * this.flick : 0));
    this.sun.intensity = this.baseLight.sun * dim; this.hemi.intensity = this.baseLight.hemi * (0.5 + dim * 0.5);
    if (this.composer && this.bloomOn) this.composer.render(); else this.renderer.render(this.scene, cam);
    this.placeLabels();
  }

  private placeLabels() {
    const ov = this.overlay; if (!ov) return;
    if (this.awaitInsets) { for (const el of ov.querySelectorAll<HTMLElement>('[data-anchor]')) el.style.visibility = 'hidden'; return; }
    // Read every size first (a transform doesn't change layout), then spread host labels apart, then write.
    type Spot = { el: HTMLElement; x: number; y: number; w: number; h: number; align: string };
    const spots: Spot[] = [];
    for (const el of ov.querySelectorAll<HTMLElement>('[data-anchor]')) {
      const a = this.anchor(el.dataset.anchor!);
      if (!a || !a.vis) { el.style.visibility = 'hidden'; continue; }
      spots.push({ el, x: a.x, y: a.y, w: el.offsetWidth, h: el.offsetHeight, align: el.dataset.align ?? 'top' });
    }
    const { top, right, bottom, left } = this.insets;
    spreadLabels(spots.filter((s) => s.el.classList.contains('hlabel')), { left: left + 4, right: Math.min(ov.clientWidth, this.w - right) - 4, top: top + 4, bottom: Math.min(ov.clientHeight, this.h - bottom) - 4 });
    for (const s of spots) {
      s.el.style.visibility = '';
      s.el.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px) translate(-50%, ${s.align === 'top' ? '0' : s.align === 'above' ? '-100%' : '-50%'})`;
    }
  }
}

/** Moves host labels (centred on x, top at y) apart so no two overlap, inside the free area the panels leave.
 *  A label moves sideways only a little (so it stays under its own host); one that still collides drops below
 *  the label it meets, making staggered rows; a row that would run past the bottom stacks upward instead.
 *  Deterministic, so labels don't jitter between frames. */
export function spreadLabels(labels: { x: number; y: number; w: number; h: number }[], area: { left: number; right: number; top: number; bottom: number }, gap = 6) {
  type L = typeof labels[0];
  const hit = (a: L, b: L) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y + a.h / 2 - (b.y + b.h / 2)) < (a.h + b.h) / 2 + gap / 2;
  const inside = (l: L) => { l.x = Math.min(Math.max(l.x, area.left + l.w / 2), Math.max(area.left + l.w / 2, area.right - l.w / 2)); };
  const home = labels.map((l) => l.x), reach = 22;
  labels.forEach(inside);
  for (let pass = 0; pass < 8; pass++) {
    let moved = false;
    for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
      const a = labels[i], b = labels[j];
      if (!hit(a, b)) continue;
      const need = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x), dir = a.x <= b.x ? -1 : 1;
      a.x += dir * need / 2; b.x -= dir * need / 2; moved = true;
    }
    labels.forEach((l, i) => { l.x = Math.min(Math.max(l.x, home[i] - reach), home[i] + reach); inside(l); });
    if (!moved) break;
  }
  // Each move only goes one way and lands a full gap clear, so these end; the guards are belt and braces.
  const down = [...labels].sort((a, b) => a.y - b.y || a.x - b.x);
  for (let i = 0, guard = 0; i < down.length; i++) for (let j = 0; j < i && guard < 400; j++) if (hit(down[i], down[j])) { down[i].y = Math.max(down[i].y, down[j].y + down[j].h + gap); j = -1; guard++; }
  if (!down.some((l) => l.y + l.h > area.bottom)) return;
  // Too tall for the room below: pin the lowest to the bottom and stack the rest upward, never above the top.
  const up = [...labels].sort((a, b) => b.y - a.y || a.x - b.x);
  for (const l of up) l.y = Math.min(l.y, area.bottom - l.h);
  for (let i = 0, guard = 0; i < up.length; i++) for (let j = 0; j < i && guard < 400; j++) if (hit(up[i], up[j])) { up[i].y = Math.min(up[i].y, up[j].y - up[i].h - gap); j = -1; guard++; }
  for (const l of labels) l.y = Math.max(l.y, area.top);
}

function mulberry(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
