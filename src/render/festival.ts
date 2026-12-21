// The living parts of the isles: visitors who walk up to servers and pay (or leave), the storm,
// the button pedestal an islander presses, the archipelago on the map, and the light show.
import * as THREE from 'three';

interface Walker {
  g: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number;
  phase: 'in' | 'wait' | 'out'; host: string | null; wait: number; mood: 'happy' | 'sad' | null; done?: () => void;
}
interface Spark { p: THREE.Vector3; v: THREE.Vector3; life: number; c: THREE.Color }

const DOCK = new THREE.Vector3(0, 0.35, 12.4);
const PEDESTAL = new THREE.Vector3(-4.2, 0.35, 8.2);
const COLORS = [0xff9c6e, 0x5b8cff, 0xffd34d, 0x95de64, 0xf759ab, 0x36cfc9, 0xb37feb];

export class Festival {
  private scene: THREE.Scene;
  private hostPos: (name: string) => THREE.Vector3 | null;
  private hostNames: () => string[];
  private walkers: Walker[] = [];
  private coins: { m: THREE.Mesh; t: number }[] = [];
  private spawnIn = 0;
  private rain: THREE.LineSegments;
  private rainOn = false;
  private flash = 0;
  private pedestal: THREE.Group;
  private dome: THREE.Mesh;
  private press = 0;
  private isles = new THREE.Group();
  private sparks: Spark[] = [];
  private sparkPts: THREE.Points;
  private showOn = 0;
  private nextRocket = 0;
  private stormLight = new THREE.PointLight(0xc8d8ff, 0, 120, 1.2);
  /** Visitors keep coming while this is on. */
  crowd = 0;
  /** Asked when a visitor reaches a server: is it serving? */
  serves: ((host: string) => boolean) | null = null;
  onCoin: ((host: string, ok: boolean) => void) | null = null;
  motion = true;

  /** Called with each object this removes from the scene, so its GPU memory can be freed (Island's Freer). */
  private free: (o: THREE.Object3D) => void;

  constructor(scene: THREE.Scene, hostPos: (name: string) => THREE.Vector3 | null, hostNames: () => string[], free: (o: THREE.Object3D) => void = () => {}) {
    this.scene = scene; this.hostPos = hostPos; this.hostNames = hostNames; this.free = free;
    // Rain: short streaks that fall and wrap around.
    const n = 1400, pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 60, y = Math.random() * 30, z = (Math.random() - 0.5) * 60; pos.set([x, y, z, x + 0.15, y - 0.9, z], i * 6); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xa8c4ff, transparent: true, opacity: 0.45 }));
    this.rain.visible = false;
    this.stormLight.position.set(10, 30, -10);
    // The pedestal: a stone column with a big red button on top.
    this.pedestal = new THREE.Group();
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 1.4, 20), new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.8 }));
    col.position.y = 0.7; col.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.12, 24), new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.5, roughness: 0.4 }));
    rim.position.y = 1.46;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xee0000, emissive: 0x660000, emissiveIntensity: 0.6, roughness: 0.3 }));
    this.dome.position.y = 1.5;
    this.pedestal.add(col, rim, this.dome);
    this.pedestal.position.copy(PEDESTAL);
    this.pedestal.visible = false;
    // Sparks for the light show.
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 3000), 3));
    sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(3 * 3000), 3));
    const dot = document.createElement('canvas'); dot.width = dot.height = 32;
    const dc = dot.getContext('2d');
    if (dc) { const gr = dc.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); dc.fillStyle = gr; dc.fillRect(0, 0, 32, 32); }
    this.sparkPts = new THREE.Points(sg, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dot), size: 0.7, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.sparkPts.frustumCulled = false;
    scene.add(this.rain, this.pedestal, this.isles, this.sparkPts, this.stormLight);
  }

  // ------------------------------------------------------------------ visitors
  private makeWalker(): THREE.Group {
    const g = new THREE.Group();
    const c = COLORS[Math.floor(Math.random() * COLORS.length)];
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.32, 4, 8), new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
    body.position.y = 0.36; body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), new THREE.MeshStandardMaterial({ color: 0xf1c9a5, roughness: 0.8 }));
    head.position.y = 0.74;
    const mark = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    mark.position.y = 1.08; mark.visible = false; mark.name = 'mark';
    g.add(body, head, mark);
    this.scene.add(g);
    return g;
  }

  /** Sends one visitor from the dock to a host. */
  visit(host: string) {
    const to = this.hostPos(host); if (!to) return;
    const g = this.makeWalker();
    const side = (Math.random() - 0.5) * 1.2;
    const from = DOCK.clone().add(new THREE.Vector3(side, 0, 0));
    g.position.copy(from);
    this.walkers.push({ g, from, to: to.clone().add(new THREE.Vector3(side * 0.5, 0.35, 1.3)), t: 0, dur: 2.4 + Math.random(), phase: 'in', host, wait: 0.5, mood: null });
  }

  /** An islander walks to the pedestal and presses the button. */
  islanderPress(done: () => void) {
    if (!this.motion || !this.pedestal.visible) { this.press = 1; done(); return; }
    const g = this.makeWalker();
    g.position.copy(DOCK);
    this.walkers.push({ g, from: DOCK.clone(), to: PEDESTAL.clone().add(new THREE.Vector3(0.7, 0, 0.5)), t: 0, dur: 1.4, phase: 'in', host: null, wait: 0.3, mood: null, done });
  }

  setPedestal(on: boolean) { this.pedestal.visible = on; }
  pedestalAnchor(): THREE.Vector3 { return PEDESTAL.clone().add(new THREE.Vector3(0, 2.2, 0)); }

  clearVisitors() { for (const w of this.walkers) { this.scene.remove(w.g); this.free(w.g); } this.walkers = []; for (const c of this.coins) { this.scene.remove(c.m); this.free(c.m); } this.coins = []; }

  private coin(at: THREE.Vector3, ok: boolean) {
    const m = new THREE.Mesh(ok ? new THREE.CylinderGeometry(0.22, 0.22, 0.06, 16) : new THREE.OctahedronGeometry(0.18), new THREE.MeshStandardMaterial({ color: ok ? 0xffd34d : 0xff5a5f, emissive: ok ? 0xffb020 : 0xff2020, emissiveIntensity: 0.8, metalness: 0.4 }));
    m.rotation.x = Math.PI / 2;
    m.position.copy(at).add(new THREE.Vector3(0, 1.3, 0));
    this.scene.add(m);
    this.coins.push({ m, t: 0 });
  }

  // ------------------------------------------------------------------ weather and events
  setStorm(on: boolean) { this.rainOn = on; this.rain.visible = on; }
  lightning() { this.flash = 1; }

  // ------------------------------------------------------------------ map
  /** Small islands around the main one, one per world reached, joined by ferry lines. */
  setIsles(n: number, names: string[] = []) {
    while (this.isles.children.length) { const c = this.isles.children[0]; this.isles.remove(c); this.free(c); }
    const sand = new THREE.MeshStandardMaterial({ color: 0xe8cf9a, roughness: 0.95 });
    const grass = new THREE.MeshStandardMaterial({ color: 0x4c8a3e, roughness: 0.95 });
    const leaf = new THREE.MeshStandardMaterial({ color: 0x2f6b3f, roughness: 0.85 });
    const wall = new THREE.MeshStandardMaterial({ color: 0xf2e6d0, roughness: 0.8 });
    const lamp = new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffc35a, emissiveIntensity: 1.4 });
    for (let i = 0; i < Math.min(n, 8); i++) {
      // An arc behind the main island, left to right in the order the worlds are reached.
      const a = -1.3 + (i / 7) * 2.6;
      const r = 26 + (i % 2) * 5;
      const g = new THREE.Group();
      const s = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 0.9, 20), sand); s.position.y = -0.4; s.receiveShadow = true;
      const t = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.4, 0.4, 20), grass); t.position.y = 0.1; t.receiveShadow = true;
      g.add(s, t);
      const hut = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.2), wall); hut.position.set(-0.6, 0.85, 0); hut.castShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.1, 0.8, 4), new THREE.MeshStandardMaterial({ color: COLORS[i % COLORS.length], roughness: 0.7 })); roof.position.set(-0.6, 1.8, 0); roof.rotation.y = Math.PI / 4;
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), lamp); l.position.set(1.1, 1.4, 0.6);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), wall); pole.position.set(1.1, 0.85, 0.6);
      g.add(hut, roof, l, pole);
      for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 7), leaf); c.position.set(1.2 - k * 0.9, 0.9, -1.6 + (k % 2) * 0.4); c.castShadow = true; g.add(c); }
      g.position.set(Math.sin(a) * r * 1.15, 0, -Math.cos(a) * r * 0.8 - 2);
      g.userData.isle = names[i] ?? '';
      this.isles.add(g);
      // A glowing ferry line back to the main island.
      const pts = [new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(g.position.x * 0.5, 0.05, g.position.z * 0.5 + 2), new THREE.Vector3(g.position.x, 0.05, g.position.z)];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(new THREE.CatmullRomCurve3(pts).getPoints(30)), new THREE.LineDashedMaterial({ color: 0xffe9a8, dashSize: 0.6, gapSize: 0.5, transparent: true, opacity: 0.7 }));
      line.computeLineDistances();
      this.isles.add(line);
    }
  }
  islePositions(): THREE.Vector3[] { return this.isles.children.filter((c) => c instanceof THREE.Group).map((g) => g.position.clone()); }

  // ------------------------------------------------------------------ light show
  /** 0 turns it off; 0.3 to 1 is how grand it is. */
  lightShow(power: number) { this.showOn = power; if (!power) this.sparks = []; }

  private rocket(power: number) {
    const x = (Math.random() - 0.5) * 22, z = -4 + (Math.random() - 0.5) * 12;
    const c = new THREE.Color(COLORS[Math.floor(Math.random() * COLORS.length)]);
    const at = new THREE.Vector3(x, 6 + Math.random() * 5, z);
    const count = Math.floor(80 + power * 160);
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(4 + Math.random() * 4);
      this.sparks.push({ p: at.clone(), v, life: 1.4 + Math.random() * 0.8, c: c.clone().lerp(new THREE.Color(0xffffff), Math.random() * 0.3) });
    }
    if (this.sparks.length > 2800) this.sparks.splice(0, this.sparks.length - 2800);
  }

  // ------------------------------------------------------------------ frame
  update(dt: number, now: number) {
    const s = dt / 1000;
    // New visitors, now and then, to a random host.
    if (this.crowd > 0 && this.motion) {
      this.spawnIn -= s;
      const names = this.hostNames();
      if (this.spawnIn <= 0 && names.length && this.walkers.length < 18) { this.visit(names[Math.floor(Math.random() * names.length)]); this.spawnIn = 1.6 / this.crowd + Math.random(); }
    }
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i];
      if (w.phase === 'wait') {
        w.wait -= s;
        if (w.wait <= 0) {
          if (w.done) { this.press = 1; const d = w.done; w.done = undefined; d(); }
          w.phase = 'out'; w.t = 0; [w.from, w.to] = [w.to, w.from];
        }
        continue;
      }
      w.t += s / w.dur;
      const k = Math.min(1, w.t);
      w.g.position.lerpVectors(w.from, w.to, k);
      w.g.position.y = 0.35 + Math.abs(Math.sin(k * Math.PI * 8)) * 0.06;
      w.g.lookAt(w.to.x, w.g.position.y, w.to.z);
      if (k >= 1) {
        if (w.phase === 'in') {
          w.phase = 'wait';
          if (w.host) {
            const ok = !!this.serves?.(w.host);
            w.mood = ok ? 'happy' : 'sad';
            const mark = w.g.getObjectByName('mark') as THREE.Mesh;
            mark.visible = true; (mark.material as THREE.MeshBasicMaterial).color.setHex(ok ? 0x3ddc84 : 0xff5a5f);
            this.coin(w.to, ok);
            this.onCoin?.(w.host, ok);
          }
        } else { this.scene.remove(w.g); this.free(w.g); this.walkers.splice(i, 1); }
      }
    }
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i]; c.t += s;
      c.m.position.y += s * 1.2; c.m.rotation.z += s * 6;
      (c.m.material as THREE.MeshStandardMaterial).opacity = 1 - c.t;
      if (c.t > 1) { this.scene.remove(c.m); this.free(c.m); this.coins.splice(i, 1); }
    }
    // Rain falls and wraps; lightning lights the sky for a moment.
    if (this.rainOn) {
      const p = this.rain.geometry.attributes.position as THREE.BufferAttribute;
      const a = p.array as Float32Array;
      const fall = (this.motion ? 30 : 0) * s;
      for (let i = 1; i < a.length; i += 3) { a[i] -= fall; }
      for (let i = 0; i < a.length; i += 6) { if (a[i + 4] < -1) { a[i + 1] += 31; a[i + 4] += 31; } }
      p.needsUpdate = true;
      if (this.motion && Math.random() < s * 0.12) this.flash = 1;
    }
    this.flash = Math.max(0, this.flash - s * 2.5);
    this.stormLight.intensity = this.flash * 900;
    // The pedestal button sinks when pressed.
    this.press = Math.max(0, this.press - s * 2);
    this.dome.position.y = 1.5 - this.press * 0.18;
    (this.dome.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.6 + this.press * 2;
    // Light show.
    if (this.showOn > 0) {
      if (now > this.nextRocket) { this.rocket(this.showOn); this.nextRocket = now + (this.motion ? 900 - this.showOn * 600 : 2500) * (0.6 + Math.random() * 0.8); }
      for (const sp of this.sparks) { sp.v.y -= 3.5 * s; sp.v.multiplyScalar(1 - 0.9 * s); sp.p.addScaledVector(sp.v, s); sp.life -= s; }
      this.sparks = this.sparks.filter((sp) => sp.life > 0);
    }
    const pg = this.sparkPts.geometry;
    const pa = pg.attributes.position.array as Float32Array, ca = pg.attributes.color.array as Float32Array;
    const n = Math.min(this.sparks.length, 3000);
    for (let i = 0; i < n; i++) { const sp = this.sparks[i]; pa.set([sp.p.x, sp.p.y, sp.p.z], i * 3); const f = Math.min(1, sp.life); ca.set([sp.c.r * f, sp.c.g * f, sp.c.b * f], i * 3); }
    pg.setDrawRange(0, n);
    pg.attributes.position.needsUpdate = true; pg.attributes.color.needsUpdate = true;
  }
}
