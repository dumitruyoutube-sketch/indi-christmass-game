import * as THREE from 'three';
import { toon } from './Toon.js';
import { mergeByMaterial } from './Fachwerk.js';
import {
  headlightMaterial, taillightMaterial, createGarlandLine, createMiniPineTree, createGiftBox, buildBulbMesh,
} from './Bus.js';

// Рождественский Mini Cooper: красный кузов с белой крышей и полосами на капоте, хромированные
// бампер и решётка, круглые фары, багажник с ёлкой и подарками, гирлянда.
// Собран носом в +Z, снаружи возвращается носом в +X — как остальные машины игры.
export const MINI_SNOW = { x: -0.37, y: 1.31, hx: 0.95, hz: 0.62, h: 0.08 };

function createMaterials(opts) {
  return {
    body: toon(opts.bodyColor),
    white: toon(opts.roofColor),
    chrome: toon(0xdce4ec),
    darkGrill: toon(0x1e242b),
    tire: toon(0x1c2024),
    glass: toon(0x2c3e50),
    interior: toon(0x2b1d16),
    snow: toon(0xeef4fa),
    pine: toon(0x1e4d2b),
    wood: toon(0x8c5830),
    wire: toon(0x1b241e),
    giftA: toon(0x2b8a3e),
    giftB: toon(0x1971c2),
    giftGold: toon(0xfcc419),
    ribbon: toon(0xc9182b),
    blinker: toon(0xff9500),
    headlight: headlightMaterial,
    taillight: taillightMaterial,
  };
}

function createWheel(mats) {
  const wheel = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.2, 12), mats.tire);
  tire.rotation.z = Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.21, 10), mats.white);
  rim.rotation.z = Math.PI / 2;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.23, 8), mats.chrome);
  cap.rotation.z = Math.PI / 2;
  wheel.add(tire, rim, cap);
  return wheel;
}

export function createMiniCooper(options = {}) {
  const opts = {
    bodyColor: 0xd62828,
    roofColor: 0xf8f9fa,
    hasStripes: true,
    roofCargo: true,
    garlands: true,
    hasSnow: true,
    ...options,
  };
  const mats = createMaterials(opts);
  const car = new THREE.Group();
  const bulbs = [];
  const add = (geo, mat, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    car.add(m);
    return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  const W = 1.48;

  // Основной кузов и покатый капот с выпуклыми крыльями
  add(box(W, 0.56, 2.25), mats.body, 0, 0.54, -0.35);
  add(box(W - 0.06, 0.48, 0.92), mats.body, 0, 0.5, 1.12, 0.07);
  for (const xOff of [-0.56, 0.56]) {
    add(box(0.36, 0.52, 0.95), mats.body, xOff, 0.53, 1.1);
    for (const zWheel of [1.05, -1.02]) {
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 10, 1, false, 0, Math.PI), mats.darkGrill);
      arch.rotation.z = Math.PI / 2;
      arch.rotation.y = Math.PI / 2;
      arch.position.set(xOff > 0 ? W / 2 + 0.01 : -W / 2 - 0.01, 0.28, zWheel);
      car.add(arch);
    }
  }

  // Две белые полосы на капоте
  if (opts.hasStripes) {
    for (const x of [-0.31, 0.31]) add(box(0.24, 0.02, 0.88), mats.white, x, 0.745, 1.12, 0.07);
  }

  // Эмблема, решётка радиатора с хромированными рёбрами
  const badge = add(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 8), mats.chrome, 0, 0.7, 1.58);
  badge.rotation.x = Math.PI / 2;
  add(box(0.32, 0.035, 0.025), mats.chrome, 0, 0.7, 1.58);
  add(box(0.76, 0.34, 0.05), mats.darkGrill, 0, 0.46, 1.57);
  add(box(0.68, 0.04, 0.07), mats.chrome, 0, 0.63, 1.57);
  for (let r = 0; r < 6; r++) add(box(0.64 + r * 0.025, 0.018, 0.065), mats.chrome, 0, 0.58 - r * 0.048, 1.575);

  // Кабина: руль справа, зеркало, стойки, стёкла
  const cabinW = W - 0.14;
  const cabinL = 1.95;
  const wheelSteer = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 5, 10), mats.interior);
  wheelSteer.position.set(0.32, 0.88, 0.45);
  wheelSteer.rotation.x = -0.4;
  car.add(wheelSteer);
  add(box(0.16, 0.05, 0.04), mats.interior, 0, 1.15, 0.46);
  [[-1, 0.56], [1, 0.56], [-1, -0.35], [1, -0.35], [-1, -1.28], [1, -1.28]].forEach(([s, pz], idx) => {
    const p = add(box(0.07, 0.46, 0.08), mats.body, s * (cabinW / 2 - 0.04), 1.02, pz);
    if (idx < 2) p.rotation.x = -0.18;
    if (idx >= 4) p.rotation.x = 0.16;
  });
  add(box(cabinW - 0.12, 0.42, 0.04), mats.glass, 0, 1.02, 0.56, -0.18);
  add(box(cabinW - 0.14, 0.38, 0.04), mats.glass, 0, 1.02, -1.28, 0.16);
  for (const s of [-1, 1]) add(box(0.03, 0.4, cabinL - 0.22), mats.glass, s * (cabinW / 2 - 0.03), 1.02, -0.36);

  // Белая крыша (снег на ней — динамический, см. CarSnow)
  add(box(cabinW + 0.06, 0.09, cabinL - 0.08), mats.white, 0, 1.26, -0.37);

  // Бамперы, «клыки», номер
  add(box(W + 0.14, 0.13, 0.14), mats.chrome, 0, 0.27, 1.63);
  for (const x of [-0.36, 0.36]) add(box(0.07, 0.24, 0.16), mats.chrome, x, 0.31, 1.65);
  add(box(0.54, 0.13, 0.04), mats.chrome, 0, 0.23, 1.71);
  add(box(0.48, 0.09, 0.045), mats.darkGrill, 0, 0.23, 1.712);
  add(box(W + 0.12, 0.12, 0.12), mats.chrome, 0, 0.27, -1.5);
  if (opts.hasSnow) add(box(W + 0.1, 0.04, 0.12), mats.snow, 0, 0.35, 1.63);

  // Фары (ночью светятся), поворотники и задние фонари
  for (const xOff of [-0.56, 0.56]) {
    const rim = add(new THREE.CylinderGeometry(0.145, 0.155, 0.08, 12), mats.chrome, xOff, 0.62, 1.56);
    rim.rotation.x = Math.PI / 2;
    const lens = add(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 12), mats.headlight, xOff, 0.62, 1.565);
    lens.rotation.x = Math.PI / 2;
    const blink = add(new THREE.CylinderGeometry(0.055, 0.06, 0.06, 10), mats.blinker, xOff, 0.42, 1.58);
    blink.rotation.x = Math.PI / 2;
    add(box(0.1, 0.09, 0.06), mats.blinker, xOff * 1.08, 0.65, -1.48);
    add(box(0.1, 0.13, 0.06), mats.taillight, xOff * 1.08, 0.53, -1.48);
  }

  // Колёса
  for (const [wx, wz] of [[-W / 2 + 0.02, 1.05], [W / 2 - 0.02, 1.05], [-W / 2 + 0.02, -1.02], [W / 2 - 0.02, -1.02]]) {
    const wheel = createWheel(mats);
    wheel.position.set(wx, 0.28, wz);
    car.add(wheel);
  }

  // Багажник с ёлкой и подарками, гирлянда по периметру
  if (opts.roofCargo) {
    const rackW = 1.12;
    const rackL = 1.45;
    const rack = new THREE.Group();
    rack.position.set(0, 1.35, -0.4);
    for (const x of [-rackW / 2, rackW / 2]) {
      const rail = new THREE.Mesh(box(0.04, 0.1, rackL), mats.chrome);
      rail.position.set(x, 0.05, 0);
      rack.add(rail);
    }
    for (const z of [-rackL / 2, rackL / 2]) {
      const cross = new THREE.Mesh(box(rackW, 0.1, 0.04), mats.chrome);
      cross.position.set(0, 0.05, z);
      rack.add(cross);
    }
    const tree = createMiniPineTree(mats, opts.hasSnow);
    tree.scale.setScalar(0.78);
    tree.rotation.x = Math.PI / 2 - 0.08;
    tree.rotation.z = 0.22;
    tree.position.set(-0.2, 0.26, -0.45);
    const g1 = createGiftBox(0.36, 0.26, 0.36, mats.giftA, mats.giftGold);
    g1.position.set(0.24, 0.14, 0.32);
    g1.rotation.y = 0.25;
    const g2 = createGiftBox(0.3, 0.22, 0.3, mats.giftB, mats.ribbon);
    g2.position.set(-0.18, 0.12, 0.38);
    g2.rotation.y = -0.3;
    rack.add(tree, g1, g2);
    car.add(rack);

    if (opts.garlands) {
      const hw = rackW / 2 + 0.02;
      const hl = rackL / 2 + 0.02;
      const gy = 1.35 + 0.11;
      const zc = -0.4;
      car.add(createGarlandLine([
        new THREE.Vector3(-hw, gy, zc + hl), new THREE.Vector3(hw, gy, zc + hl),
        new THREE.Vector3(hw, gy, zc - hl), new THREE.Vector3(-hw, gy, zc - hl),
        new THREE.Vector3(-hw, gy, zc + hl),
      ], 0.04, 5, mats, bulbs));
    }
  }

  const merged = mergeByMaterial(car);
  const bulbMesh = buildBulbMesh(bulbs);
  if (bulbMesh) merged.add(bulbMesh);
  merged.rotation.y = Math.PI / 2; // нос из +Z в +X
  const pivot = new THREE.Group();
  pivot.add(merged);
  return pivot;
}
