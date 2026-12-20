import * as THREE from 'three';
import { toon } from './Toon.js';
import { lampMaterial, haloMaterial } from './Lights.js';

// Рождественский фонарь: отдельно стоящий столб или настенный кронштейн (для домов).
// Материалы toon общие и кэшируются, стекло — lampMaterial (днём тусклое, ночью светится).
// Настоящий свет для ночи даёт пул ламп в DayNight, поэтому PointLight здесь нет.

const DEFAULTS = {
  mountType: 'standing', // 'standing' — уличный столб, 'wall' — кронштейн на стену
  poleHeight: 3.4,
  lanternScale: 1.0,
  hasWreath: true,
  hasSnow: true,
  mound: false, // сугроб у основания столба
  halo: true, // ореол вокруг плафона (виден ночью)
};

function materials(opts = {}) {
  return {
    iron: toon(opts.ironColor ?? 0x23282e),
    stone: toon(0x7d848c),
    snow: toon(0xeef4fa),
    pine: toon(0x1e4d2b),
    berry: toon(0xd92638),
    ribbon: toon(0xb81d2c),
    glass: lampMaterial,
  };
}

function mesh(geometry, material, { cast = true } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = cast;
  return m;
}

// Старинный шестигранный плафон
function createLanternHead(mats, opts) {
  const head = new THREE.Group();

  const baseCup = mesh(new THREE.CylinderGeometry(0.16, 0.08, 0.12, 6), mats.iron);
  baseCup.position.y = 0.06;
  head.add(baseCup);

  const glass = mesh(new THREE.CylinderGeometry(0.24, 0.15, 0.38, 6), mats.glass, { cast: false });
  glass.position.y = 0.31;
  head.add(glass);

  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const rib = mesh(new THREE.BoxGeometry(0.025, 0.4, 0.025), mats.iron, { cast: false });
    rib.position.set(Math.cos(angle) * 0.195, 0.31, Math.sin(angle) * 0.195);
    rib.rotation.y = -angle;
    rib.rotation.z = -0.22;
    head.add(rib);
  }

  const cap = mesh(new THREE.ConeGeometry(0.32, 0.24, 6), mats.iron);
  cap.position.y = 0.62;
  head.add(cap);

  const finial = mesh(new THREE.OctahedronGeometry(0.055, 0), mats.iron, { cast: false });
  finial.position.y = 0.76;
  head.add(finial);

  if (opts.hasSnow) {
    const snowCap = mesh(new THREE.ConeGeometry(0.31, 0.18, 6), mats.snow, { cast: false });
    snowCap.position.y = 0.67;
    snowCap.scale.set(1.03, 0.85, 1.03);
    head.add(snowCap);
  }

  if (opts.halo) {
    const halo = new THREE.Sprite(haloMaterial);
    halo.scale.setScalar(3.2 / Math.max(0.5, opts.lanternScale) * 0.9);
    halo.position.y = 0.32;
    head.add(halo);
  }
  return head;
}

// Венок из хвои с ягодами и красным бантом
function createChristmasWreath(mats) {
  const wreath = new THREE.Group();
  const radius = 0.22;
  const segments = 12;
  const coneGeo = new THREE.ConeGeometry(0.065, 0.16, 5);

  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    const seg = mesh(coneGeo, mats.pine, { cast: false });
    seg.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
    seg.rotation.z = angle;
    seg.rotation.x = Math.PI / 2 + (i % 2 === 0 ? 0.2 : -0.2);
    wreath.add(seg);

    if (i % 2 === 0) {
      const berry = mesh(new THREE.OctahedronGeometry(0.032, 0), mats.berry, { cast: false });
      berry.position.set(Math.cos(angle) * (radius + 0.02), Math.sin(angle) * (radius + 0.02), 0.045);
      wreath.add(berry);
    }
  }

  const knot = mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), mats.ribbon, { cast: false });
  knot.position.set(0, -radius, 0.05);
  wreath.add(knot);
  [-1, 1].forEach((side) => {
    const wing = mesh(new THREE.ConeGeometry(0.055, 0.13, 4), mats.ribbon, { cast: false });
    wing.position.set(side * 0.065, -radius, 0.045);
    wing.rotation.z = side * (Math.PI / 2 - 0.25);
    wreath.add(wing);
    const tail = mesh(new THREE.BoxGeometry(0.035, 0.14, 0.015), mats.ribbon, { cast: false });
    tail.position.set(side * 0.035, -radius - 0.08, 0.04);
    tail.rotation.z = side * 0.25;
    wreath.add(tail);
  });
  return wreath;
}

// Для настенного фонаря начало координат — точка крепления к стене, кронштейн вытянут по +Z
export function createStreetLamp(options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const mats = materials(opts);
  const root = new THREE.Group();

  const head = createLanternHead(mats, opts);
  head.scale.setScalar(opts.lanternScale);

  if (opts.mountType === 'standing') {
    const h = opts.poleHeight;

    if (opts.mound && opts.hasSnow) {
      const mound = mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.16, 8), mats.snow, { cast: false });
      mound.position.y = 0.08;
      root.add(mound);
    }

    const plinth = mesh(new THREE.BoxGeometry(0.46, 0.35, 0.46), mats.stone);
    plinth.position.y = 0.175;
    root.add(plinth);

    const baseCone = mesh(new THREE.CylinderGeometry(0.11, 0.2, 0.45, 6), mats.iron);
    baseCone.position.y = 0.55;
    root.add(baseCone);

    const shaftH = h - 0.75;
    const shaft = mesh(new THREE.CylinderGeometry(0.06, 0.09, shaftH, 6), mats.iron);
    shaft.position.y = 0.75 + shaftH / 2;
    root.add(shaft);

    const crossBar = mesh(new THREE.BoxGeometry(0.65, 0.045, 0.045), mats.iron);
    crossBar.position.y = h - 0.15;
    root.add(crossBar);
    if (opts.hasSnow) {
      const barSnow = mesh(new THREE.BoxGeometry(0.63, 0.035, 0.05), mats.snow, { cast: false });
      barSnow.position.y = h - 0.115;
      root.add(barSnow);
    }

    head.position.y = h;
    root.add(head);

    if (opts.hasWreath) {
      const wreath = createChristmasWreath(mats);
      wreath.position.set(0, h - 0.52, 0.08);
      root.add(wreath);
    }
  } else {
    const wallPlate = mesh(new THREE.BoxGeometry(0.14, 0.75, 0.04), mats.iron);
    wallPlate.position.set(0, 0, 0.02);
    root.add(wallPlate);
    [-0.28, 0.28].forEach((y) => {
      const bolt = mesh(new THREE.BoxGeometry(0.04, 0.04, 0.06), mats.iron, { cast: false });
      bolt.position.set(0, y, 0.03);
      root.add(bolt);
    });

    const armLength = 0.62;
    const topArm = mesh(new THREE.BoxGeometry(0.05, 0.05, armLength), mats.iron);
    topArm.position.set(0, 0.18, armLength / 2);
    root.add(topArm);
    if (opts.hasSnow) {
      const armSnow = mesh(new THREE.BoxGeometry(0.055, 0.035, armLength - 0.06), mats.snow, { cast: false });
      armSnow.position.set(0, 0.22, armLength / 2);
      root.add(armSnow);
    }

    const braceLen = Math.hypot(0.38, 0.42);
    const brace = mesh(new THREE.BoxGeometry(0.04, braceLen, 0.04), mats.iron);
    brace.position.set(0, -0.02, 0.22);
    brace.rotation.x = Math.atan2(0.42, 0.38);
    root.add(brace);

    const ring = mesh(new THREE.TorusGeometry(0.11, 0.018, 5, 8), mats.iron, { cast: false });
    ring.position.set(0, 0.04, 0.38);
    ring.rotation.y = Math.PI / 2;
    root.add(ring);

    head.position.set(0, 0.2, armLength - 0.05);
    root.add(head);

    if (opts.hasWreath) {
      const wreath = createChristmasWreath(mats);
      wreath.scale.setScalar(0.75);
      wreath.position.set(0, -0.18, 0.36);
      wreath.rotation.y = Math.PI / 2;
      root.add(wreath);
    }
  }
  return root;
}
