import * as THREE from 'three';
import { roofSnowGeometry } from './RoofSnow.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon } from './Toon.js';
import { houseGlowMaterial, buildBulbMesh } from './Lights.js';
import { createShopFloor } from './Shop.js';

const WALL_COLORS = [0xf4ebd9, 0xe9d8b4, 0xd9e4d0, 0xf0d9d0, 0xd6e0ee];
const ROOF_COLORS = [0x9e3b33, 0x3e4a63, 0x6b4a2f, 0x2f5f4f];
const WOOD_COLORS = [0x4a3222, 0x3a2a20, 0x5a3d28];

const glowMaterial = houseGlowMaterial; // окна: днём тусклые, ночью светятся
const stoneColor = 0x7d848c;

function createBeamsForBox(w, h, d, t, mats) {
  const group = new THREE.Group();
  const geoV = new THREE.BoxGeometry(t, h, t);
  const geoX = new THREE.BoxGeometry(w + t * 0.2, t, t);
  const geoZ = new THREE.BoxGeometry(t, t, d + t * 0.2);

  // Угловые стойки
  [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]].forEach(([x, z]) => {
    const post = new THREE.Mesh(geoV, mats.wood);
    post.position.set(x, 0, z);
    group.add(post);
  });

  // Верхняя и нижняя обвязка
  [-h / 2 + t / 2, h / 2 - t / 2].forEach((y) => {
    [-d / 2, d / 2].forEach((z) => {
      const b = new THREE.Mesh(geoX, mats.wood);
      b.position.set(0, y, z);
      group.add(b);
    });
    [-w / 2, w / 2].forEach((x) => {
      const b = new THREE.Mesh(geoZ, mats.wood);
      b.position.set(x, y, 0);
      group.add(b);
    });
  });

  // Диагональные раскосы на переднем и заднем фасадах
  const diagLen = Math.hypot(w * 0.35, h * 0.8);
  const diagGeo = new THREE.BoxGeometry(t * 0.85, diagLen, t * 0.85);
  const angle = Math.atan2(w * 0.35, h * 0.8);
  [-d / 2, d / 2].forEach((z) => {
    [-1, 1].forEach((dir) => {
      const diag = new THREE.Mesh(diagGeo, mats.wood);
      diag.position.set(dir * (w * 0.28), 0, z);
      diag.rotation.z = dir * angle;
      group.add(diag);
    });
  });
  return group;
}

function createWindow(mats, lit, withSill) {
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.75, 0.14), mats.wood);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.16), lit ? mats.glow : mats.dark);
  g.add(frame, glass);
  if (withSill) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.1, 0.24), mats.snow);
    sill.position.set(0, -0.38, 0.05);
    g.add(sill);
  }
  return g;
}

// Склеивает все меши группы по материалам: ~6 мешей на дом вместо сотен
// В каталоге модели строятся без склейки, чтобы их части можно было выбирать и удалять
export const mergeSettings = { skip: false };

export function mergeByMaterial(root) {
  if (mergeSettings.skip) return root;
  root.updateMatrixWorld(true);
  const buckets = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    // Лишние атрибуты мешают склейке
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    }
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
  });

  const merged = new THREE.Group();
  for (const [material, geos] of buckets) {
    const mesh = new THREE.Mesh(mergeGeometries(geos), material);
    mesh.castShadow = material !== glowMaterial && !material.transparent; // стекло теней не даёт
    mesh.receiveShadow = true;
    merged.add(mesh);
    geos.forEach((g) => g.dispose());
  }
  return merged;
}

// Фахверковый домик. Фасад смотрит в +Z.
// Возвращает { group, footprintW, footprintD, frontZ, frontW, eaveY }
export function createFachwerkHouse(rng, opts = {}) {
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const p = {
    floors: 1 + Math.floor(rng() * 3),
    width: 3 + rng() * 1.2,
    depth: 3.2 + rng() * 1.2,
    floorHeight: 1.5,
    overhang: 0.15 + rng() * 0.15,
    roofHeight: 1.8 + rng() * 1.0,
    snow: 0.25 + rng() * 0.2,
    ...opts, // крупные дома задают свои размеры
  };
  const drawn = [pick(WALL_COLORS), pick(WOOD_COLORS), pick(ROOF_COLORS)];
  const mats = {
    stone: toon(opts.stoneColor ?? stoneColor),
    wall: toon(opts.wallColor ?? drawn[0]),
    wood: toon(opts.woodColor ?? drawn[1]),
    roof: toon(opts.roofColor ?? drawn[2]),
    snow: toon(0xffffff),
    glow: glowMaterial,
    dark: toon(0x2b3a4a),
  };
  const beamThick = 0.14;
  const root = new THREE.Group();
  const shopBulbs = []; // лампочки гирлянды внутри магазина

  // Каменный цоколь
  const plinthH = 0.55;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(p.width, plinthH, p.depth), mats.stone);
  plinth.position.y = plinthH / 2;
  root.add(plinth);

  // Этажи — каждый следующий чуть шире (эффект эркера)
  let currentY = plinthH;
  for (let i = 0; i < p.floors; i++) {
    const w = p.width + i * p.overhang;
    const d = p.depth + i * p.overhang;
    const h = p.floorHeight;

    const floor = new THREE.Group();
    floor.position.y = currentY + h / 2;

    // Магазин на первом этаже: витрина, интерьер, вывеска вместо обычных стен и окон
    if (p.shop && i === 0) {
      floor.add(createShopFloor(rng, { w, d, h, mats, bulbs: shopBulbs, baseY: currentY }));
      root.add(floor);
      currentY += h;
      continue;
    }
    floor.add(new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, h, d - 0.04), mats.wall));
    floor.add(createBeamsForBox(w, h, d, beamThick, mats));

    // Окна: на широком фасаде их несколько. На первом этаже слева место под дверь.
    const doorX = -w * 0.22;
    const nFront = Math.max(1, Math.round(w / 1.9));
    const nSide = Math.max(1, Math.round(d / 2.1));
    for (let k = 0; k < nFront; k++) {
      // у узкого дома одно окно сдвигаем вправо от двери
      const x = i === 0 && nFront === 1 ? w * 0.2 : -w / 2 + ((k + 0.5) * w) / nFront;
      const front = createWindow(mats, rng() < 0.85, true);
      front.position.set(x, 0.05, d / 2);
      if (!(i === 0 && Math.abs(x - doorX) < 0.9)) floor.add(front);
      const back = createWindow(mats, rng() < 0.85, true);
      back.position.set(x, 0.05, -d / 2);
      back.rotation.y = Math.PI;
      floor.add(back);
    }
    for (let k = 0; k < nSide; k++) {
      const z = -d / 2 + ((k + 0.5) * d) / nSide;
      [1, -1].forEach((s) => {
        const win = createWindow(mats, rng() < 0.85, true);
        win.position.set((s * w) / 2, 0.05, z);
        win.rotation.y = (s * Math.PI) / 2;
        floor.add(win);
      });
    }

    if (i === 0) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 0.18), mats.wood);
      door.position.set(-w * 0.22, -h / 2 + 0.55, d / 2);
      floor.add(door);
    }

    root.add(floor);
    currentY += h;
  }

  // Фронтон и двускатная крыша со снегом
  const topW = p.width + (p.floors - 1) * p.overhang + 0.2;
  const topD = p.depth + (p.floors - 1) * p.overhang + 0.5;
  const roofH = p.roofHeight;

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-topW / 2, 0);
  gableShape.lineTo(topW / 2, 0);
  gableShape.lineTo(0, roofH);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: topD - 0.4, bevelEnabled: false });
  gableGeo.translate(0, 0, -(topD - 0.4) / 2);
  const gable = new THREE.Mesh(gableGeo, mats.wall);
  gable.position.y = currentY;
  root.add(gable);

  const slopeLen = Math.hypot(topW / 2 + 0.35, roofH);
  const slopeAngle = Math.atan2(roofH, topW / 2);
  [-1, 1].forEach((side) => {
    const slope = new THREE.Group();
    slope.position.set(side * (topW / 4), currentY + roofH / 2, 0);
    slope.rotation.z = -side * slopeAngle;
    slope.add(new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.16, topD), mats.roof));
    if (!p.snowDynamic) { // в районе шапки динамические (RoofSnow), иначе — статичные
      const cap = new THREE.Mesh(roofSnowGeometry(slopeLen + 0.08, topD + 0.12, p.snow * 1.15, side, topW * 13.7 + side), mats.snow);
      cap.position.y = 0.08;
      slope.add(cap);
    }
    root.add(slope);
  });

  // Труба со снежной шапкой
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.1, 0.45), mats.stone);
  chimney.position.set(topW * 0.25, currentY + roofH * 0.75, -topD * 0.2);
  const chimneySnow = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.55), mats.snow);
  chimneySnow.position.y = 0.58;
  chimney.add(chimneySnow);
  root.add(chimney);

  const group = mergeByMaterial(root);
  const shopBulbMesh = buildBulbMesh(shopBulbs);
  if (shopBulbMesh) group.add(shopBulbMesh);
  group.userData.height = currentY + roofH; // для коллизии камеры
  if (!mergeSettings.skip) root.traverse((o) => o.geometry && o.geometry.dispose());

  const maxW = p.width + (p.floors - 1) * p.overhang;
  const maxD = p.depth + (p.floors - 1) * p.overhang;
  return {
    group,
    footprintW: Math.max(maxW, topW),
    footprintD: Math.max(maxD, topD),
    frontZ: maxD / 2 + 0.1,
    frontW: maxW,
    isShop: !!p.shop,
    groundW: p.width, // габариты первого этажа — для настенного фонаря
    groundD: p.depth,
    eaveY: currentY - 0.12,
    roof: { topW, topD, roofH, baseY: currentY, slopeLen, slopeAngle, thick: p.snow * 1.15 },
  };
}

// Запекает всю группу в ОДИН меш: цвет материалов уходит в вершинные цвета, материал общий.
// Для дальних/массовых объектов (NPC-машины): один draw call вместо 10–20 на каждый проход
// (основной, тени, отражение).
let bakedGloss = null;
// Лакированный материал для запечённых машин: цвета берутся из вершин
function glossBakedMaterial() {
  if (!bakedGloss) {
    bakedGloss = new THREE.MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.38, metalness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.12, envMapIntensity: 1.2,
    });
  }
  return bakedGloss;
}

export function bakeSingleMesh(root, { glossy: gloss = false } = {}) {
  root.updateMatrixWorld(true);
  const geos = [];
  const tmp = new THREE.Color();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    const own = g.attributes.color && !o.material.color ? g.attributes.color : null;
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    const m = o.material;
    if (own) colors.set(own.array.subarray(0, n * 3));
    else {
      tmp.set(m.color ? m.color : 0xffffff);
      // Самосветящиеся (неон, фары) — ярче
      if (m.isMeshBasicMaterial) tmp.multiplyScalar(1.15);
      else if (m.emissive && m.emissive.getHex() !== 0) tmp.lerp(m.emissive, 0.5);
      for (let i = 0; i < n; i++) colors.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geos.push(g);
  });
  const out = new THREE.Group();
  const mesh = new THREE.Mesh(mergeGeometries(geos), gloss ? glossBakedMaterial() : toon(0xffffff, { vertexColors: true }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  out.add(mesh);
  geos.forEach((g) => g.dispose());
  return out;
}
