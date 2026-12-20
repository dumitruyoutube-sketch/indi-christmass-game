import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon } from './Toon.js';

// Сугробы на тротуарах — динамические: каждый квартал это один меш, вершины которого можно
// продавливать. Проезжая, колёса оставляют колею (вершины опускаются до тротуара),
// уплотнённый снег меньше тормозит. Данные сугробов приходят из District: список блобов
// {x, z, sx, sy, sz, ry, color, block}.
const FLOOR_Y = 0.135; // уровень тротуара + запас
const BASE_Y = 0.12;
const REFILL_SPEED = 0.012; // м/с: полная колея заметается примерно за 25 с
const material = toon(0xffffff, { vertexColors: true });

export class Drifts {
  constructor(scene, blobs) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.chunks = [];
    this.refillRate = 1; // зависит от интенсивности снегопада
    this.build(blobs, false);
  }

  // Новый сугроб-лавина: растёт за ~1 с
  addPile(blobs) {
    this.build(blobs, true);
  }

  build(blobs, grow) {
    const byBlock = new Map();
    for (const b of blobs) {
      if (!byBlock.has(b.block)) byBlock.set(b.block, []);
      byBlock.get(b.block).push(b);
    }

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const col = new THREE.Color();
    for (const list of byBlock.values()) {
      const geos = [];
      const info = [];
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const b of list) {
        const g = new THREE.SphereGeometry(1, 12, 8).toNonIndexed();
        g.deleteAttribute('uv');
        e.set(0, b.ry, 0);
        q.setFromEuler(e);
        m.compose(new THREE.Vector3(b.x, BASE_Y + b.sy * 0.35, b.z), q, new THREE.Vector3(b.sx, b.sy, b.sz));
        g.applyMatrix4(m);
        const n = g.attributes.position.count;
        const colors = new Float32Array(n * 3);
        col.setHex(b.color);
        for (let i = 0; i < n; i++) colors.set([col.r, col.g, col.b], i * 3);
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geos.push(g);
        const reach = Math.max(b.sx, b.sz);
        minX = Math.min(minX, b.x - reach); maxX = Math.max(maxX, b.x + reach);
        minZ = Math.min(minZ, b.z - reach); maxZ = Math.max(maxZ, b.z + reach);
        info.push({ ...b, cos: Math.cos(b.ry), sin: Math.sin(b.ry), packed: 0 });
      }
      const geometry = mergeGeometries(geos);
      geos.forEach((g) => g.dispose());
      geometry.attributes.position.usage = THREE.DynamicDrawUsage;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      if (grow) mesh.scale.y = 0.001;
      this.chunks.push({ grow: grow ? 0 : 1, mesh, geometry, blobs: info, minX, maxX, minZ, maxZ, dirty: false, deformed: false, orig: geometry.attributes.position.array.slice() });
    }
  }

  dispose() {
    this.scene.remove(this.group);
    for (const c of this.chunks) c.geometry.dispose();
  }

  // Какая доля «глубины» сугроба в точке (0 — нет сугроба, до 1 — свежий глубокий снег).
  // Уплотнённая колея даёт меньше сопротивления.
  depthAt(x, z) {
    let best = 0;
    for (const c of this.chunks) {
      if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
      for (const b of c.blobs) {
        const dx = x - b.x;
        const dz = z - b.z;
        const lx = dx * b.cos - dz * b.sin;
        const lz = dx * b.sin + dz * b.cos;
        const k = (lx / (b.sx * 0.9)) ** 2 + (lz / (b.sz * 0.9)) ** 2;
        if (k >= 1) continue;
        // Глубже к центру; уплотнение снижает сопротивление
        const depth = Math.min(1, (1 - k) * 2.2 * Math.min(1, b.sy / 0.3)) * (1 - 0.75 * b.packed);
        if (depth > best) best = depth;
      }
    }
    return best;
  }

  // Высота снежной поверхности над тротуаром в точке и мягкость снега (0 — утоптан, 1 — рыхлый).
  // Форма берётся из эллипсоида сугроба, минус вмятины от колёс и ног (средняя просадка вершин рядом).
  heightAt(x, z) {
    let top = 0;
    let packed = 0;
    const out = this._hs || (this._hs = { h: 0, soft: 1 });
    for (const c of this.chunks) {
      if (c.grow < 1 || x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
      let ct = 0;
      for (const b of c.blobs) {
        const dx = x - b.x;
        const dz = z - b.z;
        const lx = dx * b.cos - dz * b.sin;
        const lz = dx * b.sin + dz * b.cos;
        const k = (lx / b.sx) ** 2 + (lz / b.sz) ** 2;
        if (k >= 1) continue;
        const h = b.sy * (0.35 + Math.sqrt(1 - k));
        if (h > ct) ct = h;
        if (b.packed > packed) packed = b.packed;
      }
      if (ct <= 0) continue;
      // Вмятина: взвешенная средняя просадка верхних вершин в радиусе 0.7 м
      if (c.deformed) {
        const pos = c.geometry.attributes.position.array;
        const orig = c.orig;
        let sum = 0;
        let wsum = 0;
        for (let i = 0; i < pos.length; i += 3) {
          if (orig[i + 1] < BASE_Y + 0.06) continue;
          const ddx = pos[i] - x;
          const ddz = pos[i + 2] - z;
          const d2 = ddx * ddx + ddz * ddz;
          if (d2 > 0.49) continue;
          const w = 1 - d2 / 0.49;
          sum += (orig[i + 1] - pos[i + 1]) * w;
          wsum += w;
        }
        if (wsum > 0) ct = Math.max(0, ct - sum / wsum);
      }
      if (ct > top) top = ct;
    }
    out.h = top;
    out.soft = 1 - 0.75 * packed;
    return out;
  }

  // Продавливает колесо в точке (x, z): вершины в радиусе r опускаются (колея), снег уплотняется
  stamp(x, z, r, depth) {
    let hit = false;
    for (const c of this.chunks) {
      if (c.grow < 1) continue;
      if (x < c.minX - r || x > c.maxX + r || z < c.minZ - r || z > c.maxZ + r) continue;
      const pos = c.geometry.attributes.position;
      const r2 = r * r;
      let changed = false;
      for (let i = 0; i < pos.count; i++) {
        const dx = pos.getX(i) - x;
        const dz = pos.getZ(i) - z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r2) continue;
        const y = pos.getY(i);
        if (y <= FLOOR_Y + 0.001) continue;
        const f = 1 - d2 / r2;
        pos.setY(i, Math.max(FLOOR_Y, y - depth * f));
        changed = true;
      }
      if (changed) {
        pos.needsUpdate = true;
        c.dirty = true;
        hit = true;
        c.deformed = true;
        for (const b of c.blobs) {
          const dx = x - b.x, dz = z - b.z;
          if (dx * dx + dz * dz < (Math.max(b.sx, b.sz) + r) ** 2) b.packed = Math.min(0.9, b.packed + depth * 0.8);
        }
      }
    }
    return hit;
  }

  // Снегопад постепенно заметает колеи: вершины поднимаются к исходной форме, уплотнение спадает
  refill(dt) {
    this.refillTimer = (this.refillTimer || 0) + dt;
    if (this.refillTimer < 0.25) return;
    const step = this.refillTimer * REFILL_SPEED * this.refillRate;
    const packStep = this.refillTimer * 0.03;
    this.refillTimer = 0;
    for (const c of this.chunks) {
      if (!c.deformed) continue;
      const attr = c.geometry.attributes.position;
      const arr = attr.array;
      const orig = c.orig;
      let left = false;
      for (let i = 1; i < arr.length; i += 3) {
        if (arr[i] < orig[i]) {
          arr[i] = Math.min(orig[i], arr[i] + step);
          if (arr[i] < orig[i]) left = true;
        }
      }
      for (const b of c.blobs) b.packed = Math.max(0, b.packed - packStep);
      attr.needsUpdate = true;
      c.dirty = true;
      if (!left) c.deformed = false;
    }
  }

  // Нормали пересчитываем раз в кадр и только у изменённых кварталов
  update(dt = 0) {
    for (const c of this.chunks) {
      if (c.grow >= 1) continue;
      c.grow = Math.min(1, c.grow + dt);
      const e = 1 - (1 - c.grow) ** 3; // быстро вырастает и замедляется
      c.mesh.scale.y = Math.max(0.001, e);
    }
    this.refill(dt);
    // Нормали пересчитываем не чаще ~20 раз в секунду: при езде по сугробам они меняются каждый кадр
    this.normalTimer = (this.normalTimer || 0) + dt;
    if (this.normalTimer < 0.05) return;
    this.normalTimer = 0;
    for (const c of this.chunks) {
      if (!c.dirty) continue;
      c.dirty = false;
      c.geometry.computeVertexNormals();
    }
  }
}
