import * as THREE from 'three';
import { toon, glossy } from './Toon.js';
import { createWheelRig } from './Wheels.js';
import { mergeByMaterial } from './Fachwerk.js';
import { bulbMaterial, patchDayNight } from './Lights.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Рождественский VW Transporter T1: красно-кремовый кузов, венок на носу,
// багажник с ёлками и подарками, мигающие гирлянды.
// Внутри модель собрана носом в +Z, но снаружи возвращается развёрнутой носом в +X —
// как и остальные машины игры (Player ожидает +X).

const BULB_COLORS = [0xff4d4d, 0xffcf40, 0x4dff88, 0x4dc3ff, 0xe066ff];

// Фары и стопы: днём тусклые, ночью светятся (как окна и фонари)
export const headlightMaterial = patchDayNight(new THREE.MeshBasicMaterial({ color: 0xfff3b0 }));
export const taillightMaterial = patchDayNight(new THREE.MeshBasicMaterial({ color: 0xff2a2a }));

function createMaterials(opts) {
  return {
    body: glossy(opts.bodyColor),
    upper: glossy(opts.upperColor),
    chrome: toon(0xd8e0e8),
    tire: toon(0x22262b),
    glass: toon(0x3b5266),
    wood: toon(0x8c5830),
    snow: toon(0xeef4fa),
    pine: toon(0x1e4d2b),
    berry: toon(0xe02438),
    ribbon: toon(0xc9182b),
    wire: toon(0x1b241e),
    headlight: headlightMaterial,
    taillight: taillightMaterial,
    giftA: toon(0x2b8a3e),
    giftB: toon(0x1971c2),
    giftGold: toon(0xfcc419),
  };
}

// Гирлянда: провод — меши (склеиваются с кузовом), лампочки — в общий список для мигающего материала
export function createGarlandLine(points, sag, bulbsPerSeg, mats, bulbs) {
  const group = new THREE.Group();
  for (let s = 0; s < points.length - 1; s++) {
    const sub = [];
    for (let i = 0; i <= bulbsPerSeg; i++) {
      const t = i / bulbsPerSeg;
      const p = new THREE.Vector3().lerpVectors(points[s], points[s + 1], t);
      p.y -= Math.sin(t * Math.PI) * sag;
      sub.push(p);
      if (i > 0 && i < bulbsPerSeg) {
        bulbs.push({ pos: p.clone().setY(p.y - 0.025), color: BULB_COLORS[(i + s * 2) % BULB_COLORS.length], phase: (i + s * bulbsPerSeg) * 0.9 });
      }
    }
    for (let i = 0; i < sub.length - 1; i++) {
      const a = sub[i];
      const b = sub[i + 1];
      const wire = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, a.distanceTo(b)), mats.wire);
      wire.position.copy(a).lerp(b, 0.5);
      wire.lookAt(b);
      group.add(wire);
    }
  }
  return group;
}

function createWheel(mats) {
  const wheel = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 12), mats.tire);
  tire.rotation.z = Math.PI / 2;
  const whitewall = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.25, 12), mats.upper);
  whitewall.rotation.z = Math.PI / 2;
  const hubcap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.27, 10), mats.chrome);
  hubcap.rotation.z = Math.PI / 2;
  wheel.add(tire, whitewall, hubcap);
  return wheel;
}

export function createMiniPineTree(mats, hasSnow) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.3, 6), mats.wood);
  trunk.position.y = 0.15;
  tree.add(trunk);
  [
    { r: 0.42, h: 0.55, y: 0.45 },
    { r: 0.33, h: 0.48, y: 0.78 },
    { r: 0.22, h: 0.42, y: 1.08 },
  ].forEach((t) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 7), mats.pine);
    cone.position.y = t.y;
    tree.add(cone);
    if (hasSnow) {
      const snowCone = new THREE.Mesh(new THREE.ConeGeometry(t.r * 0.92, t.h * 0.45, 7), mats.snow);
      snowCone.position.y = t.y + t.h * 0.28;
      tree.add(snowCone);
    }
  });
  return tree;
}

export function createGiftBox(w, h, d, boxMat, ribbonMat) {
  const gift = new THREE.Group();
  gift.add(
    new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxMat),
    new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h + 0.02, 0.05), ribbonMat),
    new THREE.Mesh(new THREE.BoxGeometry(0.05, h + 0.02, d + 0.02), ribbonMat)
  );
  return gift;
}

function createNoseWreath(mats) {
  const wreath = new THREE.Group();
  const radius = 0.26;
  const count = 14;
  const coneGeo = new THREE.ConeGeometry(0.065, 0.16, 5);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const seg = new THREE.Mesh(coneGeo, mats.pine);
    seg.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
    seg.rotation.z = a;
    seg.rotation.x = Math.PI / 2 + (i % 2 === 0 ? 0.2 : -0.2);
    wreath.add(seg);
    if (i % 2 === 0) {
      const berry = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), mats.berry);
      berry.position.set(Math.cos(a) * (radius + 0.02), Math.sin(a) * (radius + 0.02), 0.045);
      wreath.add(berry);
    }
  }
  const bow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.06), mats.ribbon);
  bow.position.set(0, -radius, 0.04);
  wreath.add(bow);
  return wreath;
}

// Все лампочки гирлянд — одним мешем с мигающим материалом из Lights.js
export function buildBulbMesh(bulbs) {
  if (!bulbs.length) return null;
  const geos = bulbs.map(({ pos, color, phase }) => {
    const g = new THREE.OctahedronGeometry(0.038, 0);
    g.translate(pos.x, pos.y, pos.z);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('phase', new THREE.BufferAttribute(new Float32Array(n).fill(phase), 1));
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    return g;
  });
  const merged = mergeGeometries(geos);
  geos.forEach((g) => g.dispose());
  return new THREE.Mesh(merged, bulbMaterial);
}

export function createChristmasVW(options = {}) {
  const opts = {
    bodyColor: 0xc92a2a, // красный
    upperColor: 0xf8f0df, // кремовый верх
    hasWreath: true,
    roofCargo: true,
    garlands: true,
    hasSnow: true,
    ...options,
  };
  const mats = createMaterials(opts);
  const bus = new THREE.Group();
  const bulbs = [];

  const W = 1.72; // ширина кузова
  const L = 3.95; // длина кузова

  // Нижняя юбка и кремовая кабина
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(W, 0.68, L), mats.body);
  lowerBody.position.set(0, 0.68, 0);
  const upperBody = new THREE.Mesh(new THREE.BoxGeometry(W - 0.04, 0.64, L - 0.12), mats.upper);
  upperBody.position.set(0, 1.34, -0.04);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 0.12, 0.14, L - 0.18), mats.upper);
  roof.position.set(0, 1.72, -0.04);
  bus.add(lowerBody, upperBody, roof);

  // Фирменный V-образный щиток на носу (+Z)
  const vShape = new THREE.Shape();
  vShape.moveTo(-W / 2 + 0.02, 0.52);
  vShape.lineTo(W / 2 - 0.02, 0.52);
  vShape.lineTo(0, -0.15);
  vShape.closePath();
  const vPanel = new THREE.Mesh(new THREE.ExtrudeGeometry(vShape, { depth: 0.04, bevelEnabled: false }), mats.upper);
  vPanel.position.set(0, 0.5, L / 2 - 0.01);
  bus.add(vPanel);

  // Хромированный молдинг по периметру
  const belt = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.05, L + 0.03), mats.chrome);
  belt.position.set(0, 1.02, 0);
  bus.add(belt);

  // Разделённое лобовое стекло и боковые окна
  [-0.38, 0.38].forEach((x) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.42, 0.06), mats.glass);
    win.position.set(x, 1.36, L / 2 - 0.08);
    win.rotation.x = -0.12;
    bus.add(win);
  });
  [-1, 1].forEach((side) => {
    [-1.35, -0.5, 0.35, 1.2].forEach((z) => {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.68), mats.glass);
      win.position.set(side * (W / 2 - 0.01), 1.36, z);
      bus.add(win);
    });
  });

  // Фары и задние стоп-сигналы
  [-0.58, 0.58].forEach((x) => {
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.08, 10), mats.chrome);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, 0.72, L / 2 + 0.01);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 10), mats.headlight);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(x, 0.72, L / 2 + 0.015);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.06), mats.taillight);
    tail.position.set(x * 1.1, 0.72, -L / 2 - 0.01);
    bus.add(rim, lens, tail);
  });

  // Бамперы
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(W + 0.16, 0.16, 0.16), mats.chrome);
  frontBumper.position.set(0, 0.36, L / 2 + 0.08);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(W + 0.16, 0.16, 0.16), mats.chrome);
  rearBumper.position.set(0, 0.36, -L / 2 - 0.08);
  bus.add(frontBumper, rearBumper);
  if (opts.hasSnow) {
    const bumperSnow = new THREE.Mesh(new THREE.BoxGeometry(W + 0.12, 0.05, 0.14), mats.snow);
    bumperSnow.position.set(0, 0.46, L / 2 + 0.08);
    bus.add(bumperSnow);
  }

  // Колёса: отдельные узлы (руль и вращение), поэтому в склейку не входят
  const rigs = [];
  [[-1, 1.25], [1, 1.25], [-1, -1.25], [1, -1.25]].forEach(([side, z]) => {
    const rig = createWheelRig(createWheel(mats), 0.38, z > 0);
    rig.steer.position.set(side * (W / 2 + 0.02), 0.38, z);
    rigs.push(rig);
  });

  // Венок на носу
  if (opts.hasWreath) {
    const wreath = createNoseWreath(mats);
    wreath.position.set(0, 0.76, L / 2 + 0.06);
    bus.add(wreath);
  }

  // Багажник на крыше с ёлками и подарками
  const rackW = 1.38;
  const rackL = 2.65;
  const rackY = 1.84;
  if (opts.roofCargo) {
    const rack = new THREE.Group();
    rack.position.set(0, rackY, -0.15);
    [-rackW / 2, rackW / 2].forEach((x) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, rackL), mats.chrome);
      rail.position.set(x, 0.07, 0);
      rack.add(rail);
    });
    [-rackL / 2, rackL / 2].forEach((z) => {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(rackW, 0.14, 0.05), mats.chrome);
      cross.position.set(0, 0.07, z);
      rack.add(cross);
    });
    for (let z = -rackL / 2 + 0.2; z < rackL / 2; z += 0.28) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(rackW - 0.06, 0.03, 0.12), mats.wood);
      slat.position.set(0, 0.02, z);
      rack.add(slat);
    }
    const tree1 = createMiniPineTree(mats, opts.hasSnow);
    tree1.rotation.x = Math.PI / 2 - 0.08;
    tree1.rotation.z = 0.18;
    tree1.position.set(-0.22, 0.34, -0.85);
    const tree2 = createMiniPineTree(mats, opts.hasSnow);
    tree2.scale.setScalar(0.75);
    tree2.rotation.x = Math.PI / 2 - 0.05;
    tree2.rotation.z = -0.25;
    tree2.position.set(0.32, 0.28, -0.65);
    const gift1 = createGiftBox(0.45, 0.34, 0.45, mats.giftA, mats.giftGold);
    gift1.position.set(-0.28, 0.19, 0.78);
    gift1.rotation.y = 0.2;
    const gift2 = createGiftBox(0.38, 0.28, 0.38, mats.giftB, mats.ribbon);
    gift2.position.set(0.26, 0.16, 0.82);
    gift2.rotation.y = -0.35;
    const gift3 = createGiftBox(0.3, 0.24, 0.3, mats.giftGold, mats.giftA);
    gift3.position.set(0.02, 0.44, 0.8);
    gift3.rotation.y = 0.4;
    rack.add(tree1, tree2, gift1, gift2, gift3);
    bus.add(rack);
  }

  // Гирлянды: по периметру багажника и вдоль переднего бампера
  if (opts.garlands) {
    if (opts.roofCargo) {
      const zc = -0.15;
      const hw = rackW / 2 + 0.03;
      const hl = rackL / 2 + 0.03;
      const gy = rackY + 0.13;
      bus.add(createGarlandLine([
        new THREE.Vector3(-hw, gy, zc + hl),
        new THREE.Vector3(hw, gy, zc + hl),
        new THREE.Vector3(hw, gy, zc - hl),
        new THREE.Vector3(-hw, gy, zc - hl),
        new THREE.Vector3(-hw, gy, zc + hl),
      ], 0.05, 6, mats, bulbs));
    }
    const bw = W / 2 + 0.06;
    const bz = L / 2 + 0.17;
    bus.add(createGarlandLine([
      new THREE.Vector3(-bw, 0.41, bz),
      new THREE.Vector3(0, 0.41, bz + 0.02),
      new THREE.Vector3(bw, 0.41, bz),
    ], 0.06, 5, mats, bulbs));
  }

  // Сотни мелких мешей → по одному на материал
  const merged = mergeByMaterial(bus);
  const bulbMesh = buildBulbMesh(bulbs);
  if (bulbMesh) merged.add(bulbMesh);

  // Нос из +Z в +X
  rigs.forEach((r) => merged.add(r.steer));
  merged.rotation.y = Math.PI / 2;
  const pivot = new THREE.Group();
  pivot.add(merged);
  pivot.userData.wheelRigs = rigs;
  return pivot;
}
