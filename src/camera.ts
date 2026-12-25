import * as THREE from 'three';
import type { TableSpec } from './physics/table';

export type CamMode = 'istaka' | 'ust' | 'serbest';
const v = () => new THREE.Vector3();

/** Yumuşatılmış kamera. Hedef konum ve bakış noktası her karede hesaplanır, kamera onlara süzülür. */
export class Rig {
  mode: CamMode = 'istaka'; pos = v(); tgt = v(); private wantP = v(); private wantT = v();
  dist = 1.05; pitch = 0.30; yawOff = 0; free = { yaw: 0.6, pitch: 0.5, dist: 3 }; stiff = 7; fov = 38; private curFov = 38; snapNext = true;
  constructor(public cam: THREE.PerspectiveCamera) { this.cam.up.set(0, 1, 0); }
  private aspectFov(f: number) { const a = this.cam.aspect; return a >= 1.25 ? f : Math.min(82, (2 * Math.atan(Math.tan((f * Math.PI) / 360) * (1.25 / a)) * 180) / Math.PI); }
  behind(cx: number, cz: number, phi: number, R: number, railTop: number) {
    const a = phi + this.yawOff, d = this.dist, c = Math.cos(this.pitch);
    this.wantP.set(cx - Math.cos(a) * d * c, R + Math.sin(this.pitch) * d + 0.02, cz - Math.sin(a) * d * c);
    this.wantP.y = Math.max(this.wantP.y, railTop + 0.055);
    const f = 0.28 + d * 0.22; this.wantT.set(cx + Math.cos(a) * f, 0.02, cz + Math.sin(a) * f); this.fov = 38;
  }
  top(t: TableSpec) {
    const a = this.cam.aspect, wide = a >= 1, w = t.L + 0.62, h = (t.W + (wide ? 0.62 : 0.6)) / (wide ? 1 - 84 / Math.max(320, innerHeight) : 1), f = 30, th = Math.tan((f * Math.PI) / 360);
    const need = wide ? Math.max(h / 2 / th, w / 2 / (th * a)) : Math.max(w * 1.12 / 2 / th, h / 2 / (th * a));
    this.wantP.set(0, need, 0); this.wantT.set(0, 0, 0); this.fov = f;
  }
  orbit(t: TableSpec) {
    const o = this.free, c = Math.cos(o.pitch); void t;
    this.wantP.set(Math.cos(o.yaw) * o.dist * c, Math.sin(o.pitch) * o.dist, Math.sin(o.yaw) * o.dist * c); this.wantP.y = Math.max(0.1, this.wantP.y); this.wantT.set(0, -0.03, 0); this.fov = 40;
  }
  look(px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov = 38) { this.wantP.set(px, py, pz); this.wantT.set(tx, ty, tz); this.fov = fov; }
  update(dt: number, up = false) {
    const k = this.snapNext ? 1 : 1 - Math.exp(-dt * this.stiff); this.snapNext = false;
    this.pos.lerp(this.wantP, k); this.tgt.lerp(this.wantT, k); this.curFov += (this.aspectFov(this.fov) - this.curFov) * k;
    this.cam.position.copy(this.pos); if (Math.abs(this.cam.fov - this.curFov) > 0.005) { this.cam.fov = this.curFov; this.cam.updateProjectionMatrix(); }
    // tepeden bakışta yukarı yön: yatay ekranda z-, dikey ekranda x+
    const d = this.tgt.clone().sub(this.pos).normalize(), s = THREE.MathUtils.smoothstep(-d.y, 0.93, 0.995);
    if (up || s > 0) this.cam.up.set(0, 1 - s, 0).add(new THREE.Vector3(this.cam.aspect >= 1 ? 0 : s, 0, this.cam.aspect >= 1 ? -s : 0)).normalize(); else this.cam.up.set(0, 1, 0);
    this.cam.lookAt(this.tgt); this.cam.updateMatrixWorld();
  }
}
