import * as THREE from 'three';
import { toon } from './Toon.js';

// Следы колёс на снегу: кольцевой буфер штампов (InstancedMesh).
// Штамп ставится каждые STEP единиц пути под каждым колесом; со временем следы
// «заметает» — цвет штампа плавно возвращается к цвету снега.
const MAX = 3000;
const STEP = 0.2;
const FADE_SECONDS = 45;
const TRACK_COLOR = new THREE.Color(0x8fa3c4);
const SNOW_COLOR = new THREE.Color(0xeaf1ff); // тот же, что у земли в Game.js
const LIFT = 0.04;

// Колёса машины в её локальных координатах (после масштаба 0.5)
const WHEELS = [
  [0.675, 0.475], [0.675, -0.475], [-0.675, 0.475], [-0.675, -0.475],
];

export class Tracks {
  constructor(scene) {
    const geo = new THREE.PlaneGeometry(0.38, 0.24);
    geo.rotateX(-Math.PI / 2);
    // depthWrite выключен: перекрывающиеся штампы не мерцают друг через друга
    this.mesh = new THREE.InstancedMesh(geo, toon(0xffffff, { depthWrite: false }), MAX);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    scene.add(this.mesh);

    this.births = new Float32Array(MAX);
    this.next = 0;
    this.filled = 0;
    this.time = 0;
    this.fadeTimer = 0;
    this.last = new THREE.Vector3(Infinity, 0, Infinity);
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.up = new THREE.Vector3(0, 1, 0);
    this.p = new THREE.Vector3();
    this.one = new THREE.Vector3(1, 1, 1);
    this.color = new THREE.Color();
  }

  clear() {
    this.next = 0;
    this.filled = 0;
    this.mesh.count = 0;
    this.last.set(Infinity, 0, Infinity);
  }

  // car — меш машины, onGround — стоит ли на земле, isPaved(x, z) — true на дороге/тротуаре
  update(dt, car, onGround, isPaved) {
    this.time += dt;

    if (onGround && car.position.distanceToSquared(this.last) >= STEP * STEP) {
      this.last.copy(car.position);
      const th = car.rotation.y;
      const c = Math.cos(th);
      const s = Math.sin(th);
      this.q.setFromAxisAngle(this.up, th);
      for (const [lx, lz] of WHEELS) {
        const x = car.position.x + lx * c + lz * s;
        const z = car.position.z - lx * s + lz * c;
        if (isPaved(x, z)) continue; // на дороге и тротуаре снег убран
        this.stamp(x, z);
      }
    }

    // Заметание: раз в 0.3 с пересчитываем цвета
    this.fadeTimer += dt;
    if (this.fadeTimer > 0.3 && this.filled > 0) {
      this.fadeTimer = 0;
      for (let i = 0; i < this.filled; i++) {
        const k = Math.min(1, (this.time - this.births[i]) / FADE_SECONDS);
        this.color.copy(TRACK_COLOR).lerp(SNOW_COLOR, k);
        this.mesh.setColorAt(i, this.color);
      }
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  stamp(x, z) {
    const i = this.next;
    this.p.set(x, LIFT, z);
    this.m.compose(this.p, this.q, this.one);
    this.mesh.setMatrixAt(i, this.m);
    this.mesh.setColorAt(i, TRACK_COLOR);
    this.births[i] = this.time;
    this.next = (i + 1) % MAX;
    this.filled = Math.min(MAX, this.filled + 1);
    this.mesh.count = this.filled;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }
}
