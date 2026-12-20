import * as THREE from 'three';
import { toon } from './Toon.js';

// Реалистичный снежный покров ската: неровная шапка с мягкими краями, утолщением у конька и
// нависающим карнизом-«козырьком» над свесом. L — длина вдоль ската (x), D — вдоль конька (z),
// T — средняя толщина, eaveSign — в какую сторону по x свес (+1/-1).
export function roofSnowGeometry(L, D, T, eaveSign, seed) {
  const g = new THREE.BoxGeometry(L, 1, D, 20, 1, 14);
  const pos = g.attributes.position;
  const s1 = seed * 1.7;
  const s2 = seed * 2.3;
  const s3 = seed * 0.9;
  const clamp = THREE.MathUtils.clamp;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const top = pos.getY(i) > 0;
    const along = eaveSign * x; // положительно к свесу
    const s = clamp((along - (L / 2 - 0.5)) / 0.5, 0, 1);
    const droop = 0.22 * s * s; // козырёк опускается за край крыши
    let y = -droop;
    if (top) {
      const n = Math.sin(x * 2.3 + s1) * Math.sin(z * 1.9 + s2) * 0.5 + Math.sin(x * 5.1 + z * 3.7 + s3) * 0.25;
      let h = T * (0.9 + 0.4 * n);
      h *= 1 + 0.3 * clamp((-along - (L / 2 - 1)) / 1, 0, 1); // у конька снег толще
      const ed = Math.min(L / 2 - Math.abs(x), D / 2 - Math.abs(z));
      h *= 0.15 + 0.85 * Math.sqrt(clamp(ed / 0.2, 0, 1)); // скруглённые края
      y += h;
    }
    pos.setY(i, y);
  }
  g.computeVertexNormals();
  return g;
}

const NOM = 4.5; // номинальные размеры общей геометрии (масштабируются на экземпляр)
const NOM_T = 0.4;
const material = toon(0xffffff);
const _m = new THREE.Matrix4();
const _t = new THREE.Matrix4();
const _s = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

// Снег на крышах фахверковых домов района: по одному InstancedMesh на форму (всего 4 draw call'а),
// каждый скат — отдельный экземпляр, поэтому лавина может сойти с одного ската.
export class RoofSnow {
  constructor(scene, houses, splash) {
    this.scene = scene;
    this.splash = splash;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.houses = houses;
    this.slopes = [];
    const groups = [[], [], [], []];
    for (const h of houses) {
      const r = h.roof;
      for (const side of [-1, 1]) {
        const slope = {
          house: h, side, amount: 1, slide: -1, from: 1, cooldown: 0, dirty: true,
          sx: (r.slopeLen + 0.08) / NOM, sz: (r.topD + 0.12) / NOM, sy: r.thick / NOM_T,
          ox: side * Math.cos(h.rot), oz: -side * Math.sin(h.rot), // наружу от ската
        };
        _q.setFromEuler(_e.set(0, h.rot, 0));
        const houseM = new THREE.Matrix4().compose(new THREE.Vector3(h.x, 0, h.z), _q, new THREE.Vector3(h.k, h.k, h.k));
        _q.setFromEuler(_e.set(0, 0, -side * r.slopeAngle));
        const slopeM = new THREE.Matrix4().compose(new THREE.Vector3(side * r.topW / 4, r.baseY + r.roofH / 2, 0), _q, new THREE.Vector3(1, 1, 1));
        slope.base = houseM.multiply(slopeM).multiply(_t.makeTranslation(0, 0.08, 0));
        const gi = (side === 1 ? 2 : 0) + (this.slopes.length % 2);
        slope.gi = gi;
        slope.idx = groups[gi].length;
        groups[gi].push(slope);
        this.slopes.push(slope);
      }
    }
    this.meshes = groups.map((list, gi) => {
      const side = gi >= 2 ? 1 : -1;
      const geo = roofSnowGeometry(NOM, NOM, NOM_T, side, 3 + (gi % 2) * 5);
      const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, list.length));
      mesh.count = list.length;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    });

    // Падающие куски снега (пул)
    this.chunkMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), material, 80);
    this.chunkMesh.castShadow = true;
    this.chunkMesh.frustumCulled = false;
    this.chunks = Array.from({ length: 80 }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 0, rot: 0, t: 0, landed: false }));
    for (let i = 0; i < 80; i++) this.chunkMesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
    this.group.add(this.chunkMesh);
    this.chunkDirty = false;
  }

  dispose() {
    this.scene.remove(this.group);
    this.meshes.forEach((m) => m.geometry.dispose());
    this.chunkMesh.geometry.dispose();
  }

  // Удар о дом с нормалью (nx,nz) от стены к машине. Возвращает данные лавины или null.
  trigger(house, nx, nz) {
    let best = null;
    let bestDot = 0.92; // удар строго в стену под скатом (углы и торцы не считаются)
    for (const s of this.slopes) {
      if (s.house !== house) continue;
      const d = s.ox * nx + s.oz * nz;
      if (d > bestDot && s.amount > 0.3 && s.slide < 0 && s.cooldown <= 0) { best = s; bestDot = d; }
    }
    if (!best) return null;
    best.from = best.amount;
    best.slide = 0;
    best.cooldown = 4;
    const h = house;
    const r = h.roof;
    const wx = Math.sin(h.rot);
    const wz = Math.cos(h.rot);
    const len = r.topD * h.k;
    const edge = h.k * (r.topW / 2 + 0.15);
    const info = { x: h.x, z: h.z, ox: best.ox, oz: best.oz, wx, wz, len, edge, amount: best.from, rot: h.rot, eaveY: h.k * (r.baseY + 0.1) };
    // Куски снега, срывающиеся с карниза
    const n = 20;
    for (let i = 0; i < n; i++) {
      const c = this.chunks.find((q) => !q.on);
      if (!c) break;
      const along = (Math.random() - 0.5) * len;
      const sp = 0.8 + Math.random() * 2.2;
      c.on = true;
      c.landed = false;
      c.t = 0;
      c.p.set(h.x + best.ox * (edge - Math.random() * 0.4) + wx * along, info.eaveY + Math.random() * 0.4, h.z + best.oz * (edge - Math.random() * 0.4) + wz * along);
      c.v.set(best.ox * sp + wx * (Math.random() - 0.5), Math.random() * 1.2, best.oz * sp + wz * (Math.random() - 0.5));
      c.s = (0.22 + Math.random() * 0.35) * (0.5 + 0.5 * best.from);
      c.rot = Math.random() * 6;
    }
    return info;
  }

  // Блобы нового сугроба у стены на месте падения снега
  static pileBlobs(info) {
    const n = Math.max(2, Math.round(info.len / 1.3));
    const blobs = [];
    for (let i = 0; i < n; i++) {
      const along = (i - (n - 1) / 2) * (info.len / n) + (Math.random() - 0.5) * 0.3;
      const dist = info.edge + 0.35 + Math.random() * 0.5;
      blobs.push({
        block: 'pile',
        x: info.x + info.ox * dist + info.wx * along,
        z: info.z + info.oz * dist + info.wz * along,
        sx: (info.len / n) * (0.8 + Math.random() * 0.3),
        sz: 0.85 + Math.random() * 0.5,
        sy: (0.5 + Math.random() * 0.4) * (0.6 + 0.4 * info.amount),
        ry: info.rot - Math.PI / 2 + (Math.random() - 0.5) * 0.3,
        color: 0xffffff,
      });
    }
    return blobs;
  }

  writeSlope(s) {
    const off = s.slide >= 0 ? s.side * Math.min(1, s.slide / 0.7) ** 2 * 1.8 : 0;
    _t.makeTranslation(off, 0, 0);
    _s.makeScale(s.sx, Math.max(1e-4, s.amount * s.sy), s.sz);
    _m.copy(s.base).multiply(_t).multiply(_s);
    this.meshes[s.gi].setMatrixAt(s.idx, _m);
    this.meshes[s.gi].instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    for (const s of this.slopes) {
      if (s.slide >= 0) {
        s.slide += dt;
        const e = Math.min(1, s.slide / 0.7);
        s.amount = s.from * (1 - e * e);
        if (e >= 1) { s.slide = -1; s.amount = 0; }
        this.writeSlope(s);
      } else {
        if (s.cooldown > 0) s.cooldown -= dt;
        if (s.amount < 1 && s.cooldown <= 0) { // снегопад потихоньку наращивает шапку заново (~90 с)
          s.amount = Math.min(1, s.amount + dt / 90);
          s.dirty = true;
        }
        if (s.dirty) { s.dirty = false; this.writeSlope(s); }
      }
    }
    // Куски снега
    let any = false;
    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      if (!c.on) continue;
      any = true;
      c.t += dt;
      if (!c.landed) {
        c.v.y -= 11 * dt;
        c.p.addScaledVector(c.v, dt);
        c.rot += dt * 3;
        if (c.p.y <= 0.2 + c.s * 0.4 && c.v.y < 0) {
          c.landed = true;
          c.t = 0;
          c.p.y = 0.2;
          if (this.splash && Math.random() < 0.5) this.splash.emit(c.p.x, 0.3, c.p.z, (Math.random() - 0.5) * 2, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 2, 0.2);
        }
      } else if (c.t > 0.5) {
        c.on = false;
      }
      const k = c.landed ? Math.max(0, 1 - c.t / 0.5) : 1;
      const s = c.s * k;
      _q.setFromEuler(_e.set(c.rot, c.rot * 0.7, 0));
      _m.compose(c.p, _q, new THREE.Vector3(s * 1.2, s * 0.9, s));
      this.chunkMesh.setMatrixAt(i, _m);
      if (!c.on) this.chunkMesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
    }
    if (any || this.chunkDirty) this.chunkMesh.instanceMatrix.needsUpdate = true;
    this.chunkDirty = any;
  }
}
