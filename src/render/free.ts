// Frees what removed 3D objects hold on the GPU. Many models share geometry and materials, so a removed
// object is only queued; flush() (once a frame) disposes the geometry and materials that nothing left in the
// scene still uses. Without this, a booth running attract mode for hours slowly runs out of GPU memory.
import * as THREE from 'three';

const mats = (m: THREE.Material | THREE.Material[]) => (Array.isArray(m) ? m : [m]);

export class Freer {
  private queue: THREE.Object3D[] = [];
  private scene: THREE.Object3D;
  constructor(scene: THREE.Object3D) { this.scene = scene; }
  add(o: THREE.Object3D | null | undefined) { if (o) this.queue.push(o); }
  flush() {
    if (!this.queue.length) return;
    const used = new Set<unknown>();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) used.add(m.geometry); if (m.material) for (const x of mats(m.material)) used.add(x); });
    for (const root of this.queue.splice(0)) root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && !used.has(m.geometry)) m.geometry.dispose();
      if (m.material) for (const x of mats(m.material)) if (!used.has(x)) x.dispose();
    });
  }
}
