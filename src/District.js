import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon } from './Toon.js';
import { createFachwerkHouse } from './Fachwerk.js';
import { createCityBuilding, CITY_STYLES, wallMaterial, wallBox } from './City.js';
import { bulbMaterial, windowMaterial } from './Lights.js';
import { createStreetLamp } from './Lamp.js';
import { createPond } from './Pond.js';
import { cobbleMaterial } from './Cobble.js';
import { roadMaterial, junctionMaterial, ROAD_TILE_LENGTH } from './Road.js';

// Сетка района: GRID x GRID кварталов, между ними дороги.
// Дороги проходят через (0, 0), так что игрок стартует на перекрёстке.
export const BLOCK = 14; // сторона квартала
export const ROAD = 6; // ширина дороги
export const PITCH = BLOCK + ROAD;
export const GRID = 4;
const ROAD_EXTENT = 54; // насколько дороги уходят за район

const WALL_COLORS = [0xc8553d, 0xe0a458, 0x5b8fb9, 0x6fa174, 0xd9cfc1, 0x9b6fb0, 0xd98a8a];
const ROOF_COLORS = [0x5a3a30, 0x3e4a63, 0x6b2f2f, 0x2f4f45];
const TREE_COLORS = [0x2f7d4f, 0x2b6f48, 0x3a8f5c];
const GIFT_COLORS = [0xe63946, 0x2a9d8f, 0xf4d35e, 0x457bff, 0xb565d9, 0xf8f8f8];
const RIBBON_COLORS = [0xffd23b, 0xffffff, 0xe63946, 0x2a9d8f];
const BULB_COLORS = [0xff3b3b, 0x3bd16f, 0xffd23b, 0x3b9bff];

const detailMaterial = windowMaterial; // окна: днём тусклые, ночью светятся
const starMaterial = new THREE.MeshBasicMaterial({ color: 0xffe066 });

// Детерминированный генератор: один seed — один и тот же район
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Копит мелкие светящиеся детали (окна, гирлянды) и склеивает в один меш
class Details {
  constructor() {
    this.geos = [];
  }

  box(w, h, d, x, y, z, color, rotY = 0, phase = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('phase', new THREE.BufferAttribute(new Float32Array(n).fill(phase), 1));
    this.geos.push(g);
  }

  build(material = detailMaterial) {
    if (!this.geos.length) return null;
    const merged = mergeGeometries(this.geos);
    this.geos.forEach((g) => g.dispose());
    return new THREE.Mesh(merged, material);
  }
}

// Гирлянда вдоль фасада: лампочки бегут волной (фаза растёт вдоль гирлянды)
function addGarland(target, width, y, z) {
  const garland = new Details();
  const n = Math.max(2, Math.floor(width / 0.5));
  for (let i = 0; i < n; i++) {
    const x = -width / 2 + 0.2 + (i * (width - 0.4)) / (n - 1);
    garland.box(0.15, 0.15, 0.15, x, y, z, BULB_COLORS[i % BULB_COLORS.length], 0, i * 0.9);
  }
  const mesh = garland.build(bulbMaterial);
  if (mesh) target.add(mesh);
}

function shadowed(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function gableGeometry(span, length, height) {
  const shape = new THREE.Shape();
  shape.moveTo(-span / 2, 0);
  shape.lineTo(span / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
  g.translate(0, 0, -length / 2); // конёк вдоль Z
  return g;
}

// ---------- Здание ----------
// Нью-йоркская многоэтажка (минимум 5 этажей) с плоской крышей; фасад смотрит в +Z
export function createBuilding(rng, w, d, opts = {}) {
  const group = createCityBuilding(rng, w, d, opts);
  addGarland(group, w - 0.4, group.userData.eaveY, d / 2 + 0.3);
  return group;
}

// ---------- Ёлка ----------
export function createTree(rng, scale, lit, opts = {}) {
  const group = new THREE.Group();
  const trunk = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.32, 0.9, 6), toon(0x5a3a22)));
  trunk.position.y = 0.45;
  group.add(trunk);

  const green0 = TREE_COLORS[Math.floor(rng() * TREE_COLORS.length)];
  const green = toon(opts.color ?? green0);
  const details = new Details();
  const layers = opts.layers ?? 3;
  let topY = 0;
  for (let i = 0; i < layers; i++) {
    const r = 1.5 - i * 0.38;
    const base = 0.7 + i * 0.95;
    const cone = shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, 1.7, 7), green));
    cone.position.y = base + 0.85;
    const cap = shadowed(new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, 0.85, 7), toon(0xffffff)), true, false);
    cap.position.y = base + 1.7 - 0.42 + 0.04;
    group.add(cone, cap);
    topY = base + 1.7;

    if (lit) {
      for (let b = 0; b < 7; b++) {
        const a = rng() * Math.PI * 2;
        const t = 0.3 + rng() * 0.6; // доля от вершины конуса
        const rad = r * t + 0.04;
        details.box(0.14, 0.14, 0.14, Math.cos(a) * rad, topY - t * 1.7, Math.sin(a) * rad,
          BULB_COLORS[Math.floor(rng() * BULB_COLORS.length)], 0, rng() * 6.28);
      }
    }
  }
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), starMaterial);
  star.position.y = topY + 0.2;
  group.add(star);

  const detailMesh = details.build(bulbMaterial);
  if (detailMesh) group.add(detailMesh);

  group.scale.setScalar(scale);
  return group;
}

// ---------- Церковь в духе нью-йоркской неоготики (крупное здание) ----------
// Коричневато-серый камень, стрельчатые окна и портал, розетка, контрфорсы, карнизы со снегом,
// колокольня с часами, зубчатым парапетом, пинаклями и восьмигранным шпилем. Фасад смотрит в +Z.

// Геометрия одного цвета склеивается в один меш (мало draw calls)
class StoneParts {
  constructor() {
    this.buckets = new Map();
  }

  add(geo, color, x = 0, y = 0, z = 0, ry = 0) {
    if (ry) geo.rotateY(ry);
    geo.translate(x, y, z);
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv');
    if (!this.buckets.has(color)) this.buckets.set(color, []);
    this.buckets.get(color).push(g);
  }

  box(w, h, d, x, y, z, color, ry = 0) {
    this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, ry);
  }

  build(group) {
    for (const [color, list] of this.buckets) {
      const m = new THREE.Mesh(mergeGeometries(list), toon(color));
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      list.forEach((g) => g.dispose());
    }
  }
}

// Стрельчатая (равносторонняя) арка: ширина w, полная высота h, толщина depth вдоль +Z
function archGeometry(w, h, depth) {
  const hs = Math.max(0.05, h - w * Math.sin(Math.PI / 3)); // высота пят арки
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, hs);
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 3);
    s.lineTo(-w / 2 + w * Math.cos(a), hs + w * Math.sin(a));
  }
  for (let i = 1; i <= 6; i++) {
    const a = (2 * Math.PI) / 3 + (i / 6) * (Math.PI / 3);
    s.lineTo(w / 2 + w * Math.cos(a), hs + w * Math.sin(a));
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
}

export function createChurch(rng, opts = {}) {
  const pivot = new THREE.Group();
  const g = new THREE.Group();
  const w = 6, d = 8, h = 5;
  const tw = 3.2, th = 10.5;
  const STONE_LIGHT = 0xe6dfd2; // обработка проёмов, карнизы
  const STONE_BASE = 0x6c6157; // цоколь
  const DARK = 0x2b2420; // створки, переплёты
  const snowColor = 0xffffff;
  const wallStyle = CITY_STYLES.find((s) => s.id === (opts.style ?? ['brown', 'lime', 'grey', 'brick'][Math.floor(rng() * 4)])) || CITY_STYLES[1];
  let wall = wallMaterial(wallStyle); // та же текстура, что у нью-йоркских многоэтажек
  if (opts.wallColor != null) { wall = wall.clone(); wall.color.set(opts.wallColor); }
  const wallColor = opts.wallColor ?? new THREE.Color(wallStyle.base).getHex();
  const roofMat = toon(opts.roofColor ?? 0x3e4a63);
  const snowMat = toon(snowColor);
  const T = 0.06;

  const tz = d / 2 + tw / 2 - 0.4; // колокольня выступает перед фасадом
  const front = tz + tw / 2;
  const stepsD = 0.6;
  const extFront = front + stepsD;

  // Основные объёмы: неф и колокольня на цоколе
  const nave = shadowed(new THREE.Mesh(wallBox(w, h, d), wall));
  nave.position.y = h / 2;
  const tower = shadowed(new THREE.Mesh(wallBox(tw, th, tw), wall));
  tower.position.set(0, th / 2, tz);
  const roof = shadowed(new THREE.Mesh(gableGeometry(w + 0.7, d + 0.7, 2.8), roofMat));
  roof.position.y = h;
  const roofSnow = shadowed(new THREE.Mesh(gableGeometry(w + 0.7, d + 0.84, 2.8), snowMat), true, false);
  roofSnow.position.y = h + 0.14;
  g.add(nave, tower, roof, roofSnow);

  const stone = new StoneParts();
  const glow = new Details(); // светящиеся окна (ночью горят)

  // Цоколь и карнизы
  stone.box(w + 0.25, 0.7, d + 0.25, 0, 0.35, 0, STONE_BASE);
  stone.box(tw + 0.25, 0.7, tw + 0.25, 0, 0.35, tz, STONE_BASE);
  stone.box(w + 0.35, 0.22, d + 0.35, 0, h - 0.05, 0, STONE_LIGHT); // карниз нефа
  stone.box(w + 0.38, 0.07, d + 0.38, 0, h + 0.1, 0, snowColor); // снег на карнизе
  // Пояса колокольни и снег на них
  for (const y of [4.3, 7.0, th - 2.2]) {
    stone.box(tw + 0.22, 0.16, tw + 0.22, 0, y, tz, STONE_LIGHT);
    stone.box(tw + 0.24, 0.05, tw + 0.24, 0, y + 0.1, tz, snowColor);
  }

  // Рустовка углов колокольни (чередующиеся блоки)
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 15; k++) {
      const y = 0.9 + k * 0.62;
      const long = k % 2 === 0;
      stone.box(long ? 0.42 : 0.26, 0.3, 0.1, sx * (tw / 2 - (long ? 0.21 : 0.13)), y, front + 0.03, STONE_LIGHT);
      stone.box(0.1, 0.3, long ? 0.26 : 0.42, sx * (tw / 2 + 0.03), y, front - (long ? 0.13 : 0.21), STONE_LIGHT);
    }
  }

  // Контрфорсы вдоль нефа с наклонным навершием; между ними — стрельчатые окна
  const bayZ = [-3.6, -1.2, 1.2, 3.6];
  const buttresses = [];
  for (const sx of [-1, 1]) {
    for (const z of bayZ) {
      const bg = wallBox(0.5, h - 0.7, 0.55);
      bg.translate(sx * (w / 2 + 0.22), (h - 0.7) / 2 + 0.7, z);
      buttresses.push(bg);
      stone.box(0.56, 0.12, 0.62, sx * (w / 2 + 0.22), h - 0.9, z, STONE_LIGHT);
      stone.box(0.4, 0.08, 0.46, sx * (w / 2 + 0.22), h - 0.82, z, snowColor);
      stone.box(0.64, 0.3, 0.7, sx * (w / 2 + 0.26), 0.95, z, STONE_BASE);
    }
    for (const z of [-2.4, 0, 2.4]) {
      const face = sx * (w / 2);
      const ry = sx * (Math.PI / 2);
      stone.add(archGeometry(1.0, 2.6, 0.12), STONE_LIGHT, face, 1.55, z, ry); // наличник
      glow.geos.push(posColored(archGeometry(0.72, 2.3, 0.14), 0xffc857, face, 1.7, z, ry));
      stone.box(0.22, 1.7, 0.05, face + sx * 0.08, 2.3, z, DARK); // средник
      stone.box(0.22, 0.06, 0.8, face + sx * 0.08, 2.4, z, DARK); // импост
      stone.box(0.3, 0.1, 1.2, face + sx * 0.1, 1.5, z, STONE_LIGHT); // подоконник
    }
  }
  const buttMesh = shadowed(new THREE.Mesh(mergeGeometries(buttresses), wall));
  g.add(buttMesh);
  // Портал колокольни: три ступенчатые арки, створки и стрельчатое окно-люнет
  const zf = front;
  stone.add(archGeometry(2.4, 3.7, 0.12), STONE_LIGHT, 0, 0.1, zf);
  stone.add(archGeometry(2.05, 3.35, 0.16), 0x8f8476, 0, 0.1, zf);
  stone.add(archGeometry(1.7, 3.0, 0.2), STONE_LIGHT, 0, 0.1, zf);
  stone.add(archGeometry(1.45, 2.78, 0.24), 0x4b2e1e, 0, 0.1, zf);
  stone.box(0.05, 2.0, 0.28, 0, 1.1, zf + 0.0, DARK); // стык створок
  for (const sx of [-1, 1]) {
    stone.box(0.08, 0.28, 0.06, sx * 0.14, 1.1, zf + 0.27, 0xe3b83a); // ручки
    for (let k = 0; k < 3; k++) stone.box(1.3 / 2, 0.06, 0.04, sx * 0.4, 0.55 + k * 0.7, zf + 0.26, DARK);
  }
  // Ступени крыльца
  for (let i = 0; i < 3; i++) {
    const sd = stepsD - i * 0.18; // верхние ступени уже и ближе к двери
    stone.box(2.9 - i * 0.2, 0.16 * (3 - i) / 1.5, sd, 0, (0.16 * (3 - i)) / 3, front + sd / 2 - 0.02, STONE_BASE);
  }
  stone.box(2.7, 0.05, 0.3, 0, 0.18, front + 0.2, snowColor);
  for (const sx of [-1, 1]) stone.box(0.12, 0.55, stepsD + 0.1, sx * 1.45, 0.3, front + stepsD / 2, STONE_LIGHT); // парапеты лестницы

  // Розетка над порталом: кольцо, светящийся круг, переплёт
  const roseY = 5.45;
  stone.add(new THREE.CylinderGeometry(0.98, 0.98, 0.12, 16).rotateX(Math.PI / 2), STONE_LIGHT, 0, roseY, zf + 0.04);
  glow.geos.push(posColored(new THREE.CylinderGeometry(0.8, 0.8, 0.14, 16).rotateX(Math.PI / 2), 0xffc857, 0, roseY, zf + 0.05, 0));
  for (let k = 0; k < 4; k++) {
    const bar = new THREE.BoxGeometry(1.6, 0.06, 0.06);
    bar.rotateZ((k * Math.PI) / 4);
    stone.add(bar, DARK, 0, roseY, zf + 0.13);
  }
  stone.add(new THREE.TorusGeometry(0.42, 0.03, 4, 12), DARK, 0, roseY, zf + 0.13);

  // Часы
  const clockY = th - 3.5;
  stone.add(new THREE.CylinderGeometry(0.58, 0.58, 0.1, 14).rotateX(Math.PI / 2), STONE_LIGHT, 0, clockY, zf + 0.03);
  glow.geos.push(posColored(new THREE.CylinderGeometry(0.46, 0.46, 0.12, 14).rotateX(Math.PI / 2), 0xfff2b0, 0, clockY, zf + 0.04, 0));
  stone.box(0.05, 0.34, 0.04, 0, clockY + 0.1, zf + 0.12, DARK);
  stone.box(0.24, 0.05, 0.04, 0.1, clockY, zf + 0.12, DARK);

  // Ярус колокола: стрельчатые жалюзийные проёмы на четырёх гранях
  const faces = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  for (const [fx, fz] of faces) {
    const px = fx * (tw / 2);
    const pz = tz + fz * (tw / 2);
    const ry = fx ? fx * (Math.PI / 2) : fz > 0 ? 0 : Math.PI;
    stone.add(archGeometry(1.05, 2.0, 0.12), STONE_LIGHT, px, th - 2.0, pz, ry);
    stone.add(archGeometry(0.78, 1.75, 0.16), DARK, px, th - 1.97, pz, ry);
    if (fz > 0) continue; // на фасаде проём открыт — там висит колокол
    for (let k = 0; k < 4; k++) stone.box(fz ? 0.8 : 0.08, 0.05, fz ? 0.08 : 0.8, px + fx * 0.1, th - 1.7 + k * 0.28, pz + fz * 0.1, STONE_LIGHT);
  }

  // Колокол в проёме фасада: балка с кронштейнами и качающийся колокол (swing вращается вокруг оси Z)
  const bellRoot = new THREE.Group();
  bellRoot.position.set(0, th - 0.78, front + 0.3);
  const bronze = toon(0xb8862f);
  const ironMat = toon(0x2a2a2e);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.62), toon(0x4b2e1e)); // ось качания смотрит вглубь башни
  beam.position.z = -0.15;
  bellRoot.add(beam);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.06), ironMat); // плита крепления у стены
  post.position.z = -0.3;
  bellRoot.add(post);
  const swing = new THREE.Group();
  const profile = [[0.0, 0.0], [0.1, 0.0], [0.13, -0.08], [0.16, -0.3], [0.22, -0.5], [0.33, -0.7], [0.36, -0.76], [0.3, -0.76], [0.26, -0.66], [0.17, -0.45], [0.11, -0.2], [0.0, -0.12]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const bellMesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 14), bronze);
  bellMesh.position.y = -0.1;
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.1), ironMat);
  yoke.position.y = -0.06;
  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), ironMat);
  clapper.position.y = -0.82;
  swing.add(bellMesh, yoke, clapper);
  bellRoot.add(swing);
  bellRoot.userData.bellRoot = true;
  bellRoot.traverse((o) => { if (o.isMesh) o.userData.keep = true; }); // не склеивать со статикой
  g.add(bellRoot);

  // Зубчатый парапет, пинакли и восьмигранный шпиль с крестом
  const pTop = th;
  stone.box(tw + 0.3, 0.12, tw + 0.3, 0, pTop + 0.06, tz, STONE_LIGHT);
  for (let i = 0; i < 6; i++) {
    const p = -tw / 2 + 0.2 + (i * (tw - 0.4)) / 5;
    for (const e of [-1, 1]) {
      stone.box(0.3, 0.38, 0.22, p, pTop + 0.32, tz + e * (tw / 2 + 0.04), wallColor);
      stone.box(0.22, 0.38, 0.3, e * (tw / 2 + 0.04), pTop + 0.32, tz + p, wallColor);
    }
  }
  stone.box(tw + 0.1, 0.05, tw + 0.1, 0, pTop + 0.15, tz, snowColor);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * (tw / 2 + 0.02);
      const pz = tz + sz * (tw / 2 + 0.02);
      stone.box(0.38, 0.9, 0.38, px, pTop + 0.45, pz, wallColor);
      stone.add(new THREE.ConeGeometry(0.28, 0.65, 4).rotateY(Math.PI / 4), STONE_LIGHT, px, pTop + 1.22, pz);
      stone.add(new THREE.ConeGeometry(0.2, 0.3, 4).rotateY(Math.PI / 4), snowColor, px, pTop + 1.4, pz);
    }
  }
  const spireH = 5.2;
  const spire = shadowed(new THREE.Mesh(new THREE.ConeGeometry(1.2, spireH, 8), roofMat));
  spire.position.set(0, pTop + 0.2 + spireH / 2, tz);
  const spireSnow = shadowed(new THREE.Mesh(new THREE.ConeGeometry(1.2, spireH, 8), snowMat), true, false);
  spireSnow.position.set(0, pTop + 0.2 + spireH / 2 + 0.1, tz);
  spireSnow.scale.set(0.95, 1, 0.95);
  g.add(spire, spireSnow);
  // Крест на шпиле
  const crossY = pTop + 0.2 + spireH + 0.45;
  stone.box(0.12, 1.0, 0.12, 0, crossY, tz, 0xe3b83a);
  stone.box(0.5, 0.12, 0.12, 0, crossY + 0.2, tz, 0xe3b83a);

  // Конёк крыши нефа и сливы в торце
  stone.box(0.18, 0.14, d + 0.9, 0, h + 2.85, 0, STONE_LIGHT);
  stone.box(0.22, 0.05, d + 0.92, 0, h + 2.95, 0, snowColor);

  // Окно над крыльцом нефа: торцевое стрельчатое окно на задней стене
  stone.add(archGeometry(1.6, 3.4, 0.12), STONE_LIGHT, 0, 1.2, -d / 2, Math.PI);
  glow.geos.push(posColored(archGeometry(1.25, 3.05, 0.14), 0xffc857, 0, 1.3, -d / 2, Math.PI));

  stone.build(g);
  const glowMesh = glow.build();
  if (glowMesh) g.add(glowMesh);

  addGarland(g, tw - 0.5, 4.1, front + 0.1);
  for (const s of [-1, 1]) {
    const lamp = createStreetLamp({ mountType: 'wall' });
    lamp.position.set(s * 1.55, 2.3, front - 0.02); // по бокам портала
    g.add(lamp);
  }

  // Центрируем по оси Z: тогда поворот и коллайдер считаются как у обычных домов
  g.position.z = -(extFront - d / 2) / 2;
  pivot.add(g);
  pivot.userData.height = pTop + 0.2 + spireH + 1.1;
  return { group: pivot, footprintW: w + 1.0, footprintD: d / 2 + extFront + 0.2, bell: { root: bellRoot, swing } };
}

// Геометрия с цветом по вершинам для светящегося материала окон (Details)
function posColored(geo, color, x, y, z, ry) {
  if (ry) geo.rotateY(ry);
  geo.translate(x, y, z);
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('phase', new THREE.BufferAttribute(new Float32Array(n), 1));
  g.deleteAttribute('uv');
  return g;
}

// ---------- Снеговик ----------
export function createSnowman(opts = {}) {
  const g = new THREE.Group();
  const snowMat = toon(opts.snowColor ?? 0xffffff);
  [[0.7, 0.7], [0.5, 1.75], [0.36, 2.55]].forEach(([r, y]) => {
    const s = shadowed(new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), snowMat));
    s.position.y = y;
    g.add(s);
  });
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.4, 5), toon(opts.noseColor ?? 0xff8c1a));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 2.55, 0.42);
  const hat = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.4, 8), toon(opts.hatColor ?? 0x222222)));
  hat.position.y = 3.0;
  const brim = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 8), toon(opts.hatColor ?? 0x222222)));
  brim.position.y = 2.82;
  const scarf = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.14, 8), toon(opts.scarfColor ?? 0xd8283c)));
  scarf.position.y = 2.2;
  g.add(nose, hat, brim, scarf);
  if (opts.scale) g.scale.setScalar(opts.scale);
  return g;
}

// ---------- Склейка статики ----------
// Склеивает меши по (материал, тени, ячейка 40x40), чтобы вместо сотен
// draw call'ов получить десятки. Ячейки сохраняют отсечение по видимости.
const VC_MATERIAL = toon(0xffffff, { vertexColors: true });

function mergeStatic(root, cell = 40) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const lights = [];
  const ponds = [];
  const kept = [];
  const sprites = [];
  const pos = new THREE.Vector3();

  root.traverse((o) => {
    if (o.isLight) lights.push(o);
    if (o.isSprite) { sprites.push(o); return; }
    if (o.userData.bellRoot) kept.push(o);
    if (o.userData.isPond) { ponds.push(o); return; } // пруды склеивать нельзя
    if (!o.isMesh || o.userData.keep) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    // Простые toon-материалы (без текстур/шейдеров) запекаем в вершинные цвета: все они делят
    // один материал, и вместо десятков draw call'ов на ячейку остаётся один-два
    let material = o.material;
    const m = material;
    const plain = m.isMeshToonMaterial && !m.map && !m.transparent && m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && !m.alphaMap && !m.emissiveMap;
    if (plain && (!m.vertexColors || m === VC_MATERIAL)) {
      if (!m.vertexColors) {
        const n = g.attributes.position.count;
        const colors = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) colors.set([m.color.r, m.color.g, m.color.b], i * 3);
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      }
      material = VC_MATERIAL;
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
    } else {
      const keep = ['position', 'normal', 'uv', 'phase'];
      if (m.vertexColors) keep.push('color');
      for (const name of Object.keys(g.attributes)) if (!keep.includes(name)) g.deleteAttribute(name);
    }

    pos.setFromMatrixPosition(o.matrixWorld);
    const key = [material.uuid, o.castShadow, o.receiveShadow, Math.floor(pos.x / cell), Math.floor(pos.z / cell)].join('|');
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { material, cast: o.castShadow, receive: o.receiveShadow, geos: [] }));
    b.geos.push(g);
  });

  const merged = new THREE.Group();
  for (const b of buckets.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(b.geos), b.material);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    merged.add(mesh);
    b.geos.forEach((g) => g.dispose());
  }
  lights.forEach((l) => merged.add(l));
  ponds.forEach((p) => merged.add(p));
  kept.forEach((b) => merged.attach(b)); // колокола остаются живыми объектами
  sprites.forEach((s) => merged.attach(s)); // attach сохраняет мировое положение
  disposeDistrict(root);
  return merged;
}

// ---------- Тротуары и бордюры ----------
const SIDEWALK = 1.6; // ширина тротуара
const CURB = 0.35; // толщина бордюра
const SIDEWALK_Y = 0.12;
const BIG_EDGE = 5.0; // половина допустимой ширины крупного здания
const LOT_EDGE = 4.7; // дальше от центра квартала дома не заходят (тротуар начинается с 5.4, на фасадах есть фонари)
const COBBLE_TILE = 4; // сколько единиц мира занимает одна текстура брусчатки

// Плоская полоса брусчатки; UV масштабируются под размер, чтобы камни были одного размера
function cobbleStrip(cx, cz, w, d) {
  const g = new THREE.PlaneGeometry(w, d);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / COBBLE_TILE, (uv.getY(i) * d) / COBBLE_TILE);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, cobbleMaterial());
  m.position.set(cx, SIDEWALK_Y, cz);
  m.receiveShadow = true;
  return m;
}

// Бордюр: каменный брусок со снежной шапкой
function curbStrip(cx, cz, w, d) {
  const g = new THREE.Group();
  const stone = new THREE.Mesh(new THREE.BoxGeometry(w, 0.15, d), toon(0xb9bfcc));
  stone.position.set(cx, 0.075, cz);
  const snow = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, 0.05, Math.max(0.1, d - 0.1)), toon(0xffffff));
  snow.position.set(cx, 0.17, cz);
  [stone, snow].forEach((m) => {
    m.castShadow = false;
    m.receiveShadow = true;
  });
  g.add(stone, snow);
  return g;
}

function createSidewalk(bx, bz) {
  const g = new THREE.Group();
  const h = BLOCK / 2;
  const inner = BLOCK - 2 * SIDEWALK;
  g.add(
    cobbleStrip(bx, bz + h - SIDEWALK / 2, BLOCK, SIDEWALK),
    cobbleStrip(bx, bz - h + SIDEWALK / 2, BLOCK, SIDEWALK),
    cobbleStrip(bx + h - SIDEWALK / 2, bz, SIDEWALK, inner),
    cobbleStrip(bx - h + SIDEWALK / 2, bz, SIDEWALK, inner),
    curbStrip(bx, bz + h - CURB / 2, BLOCK, CURB),
    curbStrip(bx, bz - h + CURB / 2, BLOCK, CURB),
    curbStrip(bx + h - CURB / 2, bz, CURB, BLOCK - 2 * CURB),
    curbStrip(bx - h + CURB / 2, bz, CURB, BLOCK - 2 * CURB)
  );
  return g;
}

// Сугробы на тротуарах: только данные (блобы-эллипсоиды), меши строит Drifts.js — они динамические
const DRIFT_COLORS = [0xffffff, 0xf3f8ff, 0xe9f1fb];
function addDrifts(rng, drifts, block, bx, bz) {
  const h = BLOCK / 2;
  const sides = [[0, -1], [0, 1], [-1, 0], [1, 0]]; // нормали наружу
  for (const [nx, nz] of sides) {
    if (rng() > 0.55) continue;
    const count = 1 + Math.floor(rng() * 2);
    for (let i = 0; i < count; i++) {
      const t = (rng() - 0.5) * 9; // вдоль стороны, подальше от углов с фонарями
      const depth = h - SIDEWALK + 0.2 + rng() * 0.7; // от центра квартала: ближе к стене дома
      const x0 = bx + nx * depth + (nz ? t : 0);
      const z0 = bz + nz * depth + (nx ? t : 0);
      const yaw = nz ? 0 : Math.PI / 2;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const n = 2 + Math.floor(rng() * 3);
      const len = 0.8 + rng() * 0.9;
      for (let k = 0; k < n; k++) {
        const sx = len * (0.6 + rng() * 0.5);
        const sy = 0.22 + rng() * 0.24;
        const sz = 0.4 + rng() * 0.3;
        const lx = (k - (n - 1) / 2) * len * 0.7 + (rng() - 0.5) * 0.2;
        const lz = (rng() - 0.5) * 0.35;
        drifts.push({
          block, sx, sy, sz,
          x: x0 + lx * cos + lz * sin,
          z: z0 - lx * sin + lz * cos,
          ry: yaw + (rng() - 0.5) * 0.5,
          color: DRIFT_COLORS[Math.floor(rng() * DRIFT_COLORS.length)],
        });
      }
    }
  }
}

// Высота поверхности: дорога 0, тротуар на ступеньке-бордюре, за тротуаром — снежный двор.
// Бордюр — короткий скат (~0.3 м), по которому машина въезжает «на ступеньку».
const WALK_H = 0.14;
const LOT_H = 0.015;
const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function terrainHeight(x, z) {
  const half = (GRID * PITCH) / 2;
  if (Math.abs(x) > half || Math.abs(z) > half) return 0;
  const bi = Math.min(GRID - 1, Math.max(0, Math.floor((x + half) / PITCH)));
  const bj = Math.min(GRID - 1, Math.max(0, Math.floor((z + half) / PITCH)));
  const lx = Math.abs(x - (bi - (GRID - 1) / 2) * PITCH);
  const lz = Math.abs(z - (bj - (GRID - 1) / 2) * PITCH);
  const inset = Math.min(BLOCK / 2 - lx, BLOCK / 2 - lz); // от края квартала внутрь, <0 — дорога
  if (inset < -0.2) return 0;
  const up = smooth(-0.15, 0.2, inset); // бордюр
  const down = smooth(SIDEWALK, SIDEWALK + 0.15, inset); // край тротуара → двор
  return up * (WALK_H + (LOT_H - WALK_H) * down);
}

// true, если в точке дорога или тротуар (там снег убран, следов нет)
export function isPaved(x, z) {
  const half = (GRID * PITCH) / 2;
  const nearRoad = (v) => {
    const k = Math.round(v / PITCH + GRID / 2); // номер ближайшей дороги
    return k >= 0 && k <= GRID && Math.abs(v - (k - GRID / 2) * PITCH) < ROAD / 2;
  };
  if ((nearRoad(z) && Math.abs(x) < ROAD_EXTENT) || (nearRoad(x) && Math.abs(z) < ROAD_EXTENT)) return true;
  if (Math.abs(x) > half || Math.abs(z) > half) return false;
  // Тротуар — кольцо вдоль краёв квартала
  const bi = Math.floor((x + half) / PITCH);
  const bj = Math.floor((z + half) / PITCH);
  const lx = Math.abs(x - ((bi - (GRID - 1) / 2) * PITCH));
  const lz = Math.abs(z - ((bj - (GRID - 1) / 2) * PITCH));
  return lx > BLOCK / 2 - SIDEWALK || lz > BLOCK / 2 - SIDEWALK;
}

// ---------- Район ----------
// Возвращает { group, colliders }, colliders — прямоугольники {minX, maxX, minZ, maxZ}
export function generateDistrict(seed) {
  const rng = mulberry32(seed);
  const group = new THREE.Group();
  const colliders = [];
  // Источники света для ночи: DayNight привязывает к ближайшим из них реальные лампы
  const sources = [];
  // Настенный фонарь на фасаде (локальные координаты здания, фасад смотрит в +Z)
  const hangLamp = (target, x, y, z) => {
    const lamp = createStreetLamp({ mountType: 'wall' });
    lamp.position.set(x, y, z);
    target.add(lamp);
  };
  const addHouseSource = (x, z, rotY, depth, intensity = 22) => {
    const off = depth / 2 + 1.2; // перед фасадом
    sources.push({ x: x + Math.sin(rotY) * off, y: 2.2, z: z + Math.cos(rotY) * off, color: 0xffa850, intensity, distance: intensity > 30 ? 14 : 12 });
  };

  // Все подарки района склеиваются в один меш
  const gifts = new Details();
  const addGifts = (x, z, scale, count) => {
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = (0.75 + rng() * 0.5) * scale;
      const gx = x + Math.cos(a) * r;
      const gz = z + Math.sin(a) * r;
      const s = (0.32 + rng() * 0.25) * (0.8 + 0.2 * scale);
      const h = s * (0.7 + rng() * 0.4);
      const rot = rng() * Math.PI;
      const color = GIFT_COLORS[Math.floor(rng() * GIFT_COLORS.length)];
      let ribbon = RIBBON_COLORS[Math.floor(rng() * RIBBON_COLORS.length)];
      if (ribbon === color) ribbon = 0xffd23b;
      gifts.box(s, h, s, gx, h / 2, gz, color, rot);
      gifts.box(s + 0.03, h + 0.03, s * 0.18, gx, h / 2, gz, ribbon, rot);
      gifts.box(s * 0.18, h + 0.03, s + 0.03, gx, h / 2, gz, ribbon, rot);
      gifts.box(s * 0.3, s * 0.22, s * 0.3, gx, h + s * 0.1, gz, ribbon, rot + Math.PI / 4);
    }
  };

  // height > 0 — препятствие загораживает камеру (здания); мелочь камеру не двигает
  const addCollider = (x, z, hx, hz, height = 0) => {
    const c = { minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, height };
    colliders.push(c);
    return c;
  };
  const churches = []; // позиции церквей — оттуда звонят колокола
  const doors = []; // входные двери всех зданий — адреса для доставки подарков
  const addDoor = (x, z, rot, front) => {
    const nx = Math.sin(rot);
    const nz = Math.cos(rot);
    doors.push({ x: x + nx * front, z: z + nz * front, nx, nz });
  };
  const houses = []; // фахверковые дома с динамическим снегом на крыше (RoofSnow)
  const registerHouse = (collider, h, x, z, rot, k) => {
    const rec = { x, z, rot, k, roof: h.roof };
    collider.house = rec;
    houses.push(rec);
  };

  const roadMat = roadMaterial();
  const dashMat = toon(0xe8d98a);
  const sidewalkMat = toon(0xcfd9ee);

  const roadCenters = [];
  for (let i = 0; i <= GRID; i++) roadCenters.push((i - GRID / 2) * PITCH);
  const blockCenters = [];
  for (let i = 0; i < GRID; i++) blockCenters.push((i - (GRID - 1) / 2) * PITCH);

  // Дороги и разметка. Дороги режутся на отрезки между перекрёстками, а сами перекрёстки —
  // отдельные квадраты: плоскости нигде не перекрываются (раньше они лежали друг на друге
  // и мерцали z-fighting'ом). На въездах — зебры.
  const E = ROAD_EXTENT;
  const H = ROAD / 2;
  const junctionMat = junctionMaterial();
  const stripMesh = (x0, x1, cx, cz, alongX) => {
    const len = x1 - x0;
    if (len < 0.01) return;
    const g = new THREE.PlaneGeometry(len, ROAD);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (len / ROAD_TILE_LENGTH));
    const m = new THREE.Mesh(g, roadMat);
    m.receiveShadow = true;
    if (alongX) {
      m.rotation.x = -Math.PI / 2;
      m.position.set((x0 + x1) / 2, 0.03, cz);
    } else {
      m.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
      m.position.set(cx, 0.03, (x0 + x1) / 2);
    }
    group.add(m);
  };
  const dashGeo = new THREE.PlaneGeometry(2, 0.25);
  const zebraGeo = new THREE.PlaneGeometry(2.2, 0.45);
  const zebraMat = toon(0xdfe6ee);
  const junctionGeo = new THREE.PlaneGeometry(ROAD, ROAD);
  for (const c of roadCenters) {
    // Отрезки между перекрёстками (и до края мира)
    // Концы заходят под перекрёсток на OV — без щелей на стыках
    const OV = 0.06;
    let start = -E;
    for (const x of roadCenters) {
      const s = start === -E ? start : start - OV;
      stripMesh(s, x - H + OV, c, c, true);
      stripMesh(s, x - H + OV, c, c, false);
      start = x + H;
    }
    stripMesh(start - OV, E, c, c, true);
    stripMesh(start - OV, E, c, c, false);

    // Перекрёстки — квадраты своей текстуры
    for (const x of roadCenters) {
      const j = new THREE.Mesh(junctionGeo, junctionMat);
      j.rotation.x = -Math.PI / 2;
      j.position.set(x, 0.03, c);
      j.receiveShadow = true;
      group.add(j);
      // Зебры на всех четырёх въездах
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (let k = 0; k < 7; k++) {
          const off = -2.7 + k * 0.9;
          const z = new THREE.Mesh(zebraGeo, zebraMat);
          z.rotation.x = -Math.PI / 2;
          if (dx) {
            z.position.set(x + dx * (H + 1.5), 0.042, c + off);
          } else {
            z.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
            z.position.set(x + off, 0.042, c + dz * (H + 1.5));
          }
          group.add(z);
        }
      }
    }

    for (const m of blockCenters) {
      for (const off of [-2, 0, 2]) {
        const dh = new THREE.Mesh(dashGeo, dashMat);
        dh.rotation.x = -Math.PI / 2;
        dh.position.set(m + off, 0.042, c);
        const dv = new THREE.Mesh(dashGeo, dashMat);
        dv.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
        dv.position.set(c, 0.042, m + off);
        group.add(dh, dv);
      }
    }
  }

  // Городские фонари на двух противоположных углах каждого перекрёстка (на тротуаре)
  const lampLimit = (GRID * PITCH) / 2 - ROAD / 2; // дальше края кварталов тротуара нет
  for (const x of roadCenters) {
    for (const z of roadCenters) {
      for (const s of [1, -1]) {
        const lx = x + s * 3.3;
        const lz = z + s * 3.3;
        if (Math.abs(lx) > lampLimit || Math.abs(lz) > lampLimit) continue;
        const lamp = createStreetLamp({ mountType: 'standing' });
        lamp.position.set(lx, SIDEWALK_Y, lz);
        lamp.rotation.y = s > 0 ? 0 : Math.PI;
        group.add(lamp);
        addCollider(lx, lz, 0.2, 0.2);
        sources.push({ x: lx, y: 3.6, z: lz, color: 0xffc977, intensity: 35, distance: 18 });
      }
    }
  }

  // Кварталы
  const blocks = [];
  for (const bx of blockCenters) for (const bz of blockCenters) blocks.push([bx, bz]);
  const parkIndex = Math.floor(rng() * blocks.length); // хотя бы один парк с большой ёлкой

  // Тип каждого квартала задаём заранее, чтобы гарантированно разместить 1–2 магазина
  const types = blocks.map((_, i) => (i === parkIndex || rng() < 0.15 ? 'park' : rng() < 0.28 ? 'big' : 'normal'));
  const normals = types.map((t, i) => (t === 'normal' ? i : -1)).filter((i) => i >= 0);
  const drifts = []; // сугробы тротуаров (строятся в Drifts.js)
  const snowmen = []; // сбиваемые снеговики (создаются отдельно, в Snowmen.js)
  const shops = []; // позиции магазинов (для отладки и подсказок)
  const shopLots = new Map(); // индекс квартала -> участок [sx, sz], на котором стоит магазин
  const shopCount = 1 + Math.floor(rng() * 2);
  for (let k = 0; k < shopCount && normals.length; k++) {
    const idx = normals.splice(Math.floor(rng() * normals.length), 1)[0];
    shopLots.set(idx, [rng() < 0.5 ? -1 : 1, rng() < 0.5 ? -1 : 1]);
  }

  const placeTree = (x, z, scale, lit) => {
    const tree = createTree(rng, scale, lit);
    tree.position.set(x, 0, z);
    tree.rotation.y = rng() * Math.PI * 2;
    group.add(tree);
    addCollider(x, z, 0.5 * scale, 0.5 * scale);
    addGifts(x, z, scale, scale > 1.5 ? 6 : 1 + Math.floor(rng() * 3));
  };

  blocks.forEach(([bx, bz], index) => {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(BLOCK, BLOCK), sidewalkMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(bx, 0.015, bz);
    pad.receiveShadow = true;
    group.add(pad);
    group.add(createSidewalk(bx, bz));
    addDrifts(rng, drifts, index, bx, bz);

    if (types[index] === 'park') {
      // Парк: большая ёлка с тёплым светом, ёлочки и снеговик
      placeTree(bx, bz, 2, true);
      sources.push({ x: bx, y: 4, z: bz, color: 0xffb870, intensity: 70, distance: 24 });
      for (const [dx, dz] of [[-4.5, -4.5], [4.5, -4.5], [-4.5, 4.5], [4.5, 4.5]]) {
        if (rng() < 0.6) placeTree(bx + dx, bz + dz, 0.8 + rng() * 0.4, rng() < 0.5);
      }
      snowmen.push({ x: bx + 3.5, z: bz + 3.5, rot: -Math.PI / 4 });
      return;
    }

    // Крупное здание на весь квартал: особняк, многоэтажка или церковь
    if (types[index] === 'big') {
      const kind = rng();
      let big, fw, fd, bigHouse = null, isChurch = false, churchBell = null;
      if (kind < 0.4) {
        const h = createFachwerkHouse(rng, {
          width: 6.5 + rng() * 2,
          depth: 5 + rng() * 1.5,
          floors: 2 + Math.floor(rng() * 2),
          roofHeight: 2.6 + rng(),
          overhang: 0.25,
          snowDynamic: true,
        });
        big = h.group;
        bigHouse = h;
        fw = h.footprintW;
        fd = h.footprintD;
        addGarland(big, h.frontW - 0.2, h.eaveY, h.frontZ);
        hangLamp(big, h.groundW * 0.42, 1.95, h.groundD / 2);
        hangLamp(big, -h.groundW * 0.42, 1.95, h.groundD / 2);
      } else if (kind < 0.75) {
        fw = 7 + rng() * 2.5;
        fd = 6 + rng() * 2.5;
        big = createBuilding(rng, fw, fd, { floors: 7 + Math.floor(rng() * 5) });
        hangLamp(big, fw * 0.3, big.userData.lampY ?? 1.9, fd / 2);
        hangLamp(big, -fw * 0.3, big.userData.lampY ?? 1.9, fd / 2);
      } else {
        const c = createChurch(rng);
        big = c.group;
        isChurch = true;
        churchBell = c.bell;
        fw = c.footprintW;
        fd = c.footprintD;
      }
      const quarter = Math.floor(rng() * 4);
      // Здание целиком внутри квартала: не шире 2 * (BIG_EDGE) по обеим осям
      const kb = Math.min(1, (2 * BIG_EDGE) / Math.max(fw, fd));
      if (kb < 1) big.scale.setScalar(kb);
      big.position.set(bx + (rng() - 0.5) * 0.4, 0, bz + (rng() - 0.5) * 0.4);
      big.rotation.y = (quarter * Math.PI) / 2;
      group.add(big);
      if (isChurch) churches.push({ x: big.position.x, z: big.position.z, h: big.userData.height * kb, bell: churchBell });
      addHouseSource(big.position.x, big.position.z, quarter * Math.PI / 2, fd * kb);
      addDoor(big.position.x, big.position.z, quarter * Math.PI / 2, (fd * kb) / 2);
      const odd = quarter % 2 === 1;
      const bc = addCollider(big.position.x, big.position.z, ((odd ? fd : fw) * kb) / 2 + 0.2, ((odd ? fw : fd) * kb) / 2 + 0.2, big.userData.height * kb);
      if (bigHouse) registerHouse(bc, bigHouse, big.position.x, big.position.z, quarter * Math.PI / 2, kb);
      return;
    }

    // Обычный квартал: 2x2 участка
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = bx + sx * 3.5;
        const cz = bz + sz * 3.5;
        const shopLot = shopLots.get(index);
        const isShop = !!shopLot && shopLot[0] === sx && shopLot[1] === sz;
        const roll = isShop ? 0 : rng();
        if (roll < 0.82) {
          // 70% — фахверковые домики, остальные — простые коробки
          let b, fw, fd, fh = null;
          if (isShop || rng() < 0.7) {
            // Магазин рождественских товаров: фахверковый дом шире обычного, первый этаж — торговый зал
            const h = createFachwerkHouse(rng, isShop ? { shop: true, width: 3.5 + rng() * 0.4, depth: 3.6 + rng() * 0.3, floors: 2, snowDynamic: true } : { snowDynamic: true });
            b = h.group;
            fh = h;
            fw = h.footprintW;
            fd = h.footprintD;
            addGarland(b, h.frontW - 0.2, h.eaveY, h.frontZ);
            if (!isShop && rng() < 0.75) hangLamp(b, h.groundW * 0.42, 1.95, h.groundD / 2);
          } else {
            fw = 4 + rng() * 1.4;
            fd = 4 + rng() * 1.4;
            b = createBuilding(rng, fw, fd);
            if (rng() < 0.75) hangLamp(b, (rng() < 0.5 ? -1 : 1) * fw * 0.32, b.userData.lampY ?? 1.9, fd / 2);
          }
          // Фасад смотрит на ближайшую дорогу по случайно выбранной оси
          const faceX = rng() < 0.5;
          const rotY = faceX ? (sx > 0 ? Math.PI / 2 : -Math.PI / 2) : sz > 0 ? 0 : Math.PI;
          // Участок: от 0.15 до LOT_EDGE от центра квартала по каждой оси. Если дом шире — уменьшаем.
          const k = Math.min(1, (LOT_EDGE - 0.15) / Math.max(fw, fd));
          if (k < 1) b.scale.setScalar(k);
          const sfw = fw * k;
          const sfd = fd * k;
          const ex = faceX ? sfd : sfw; // размеры по осям мира
          const ez = faceX ? sfw : sfd;
          // По оси фасада дом прижат к дороге (отступ от тротуара), по другой — в пределах участка
          const hx = faceX ? LOT_EDGE - ex / 2 : THREE.MathUtils.clamp(3.3, 0.15 + ex / 2, LOT_EDGE - ex / 2);
          const hz = faceX ? THREE.MathUtils.clamp(3.3, 0.15 + ez / 2, LOT_EDGE - ez / 2) : LOT_EDGE - ez / 2;
          const px = bx + sx * hx;
          const pz = bz + sz * hz;
          b.position.set(px, 0, pz);
          b.rotation.y = rotY;
          group.add(b);
          addHouseSource(px, pz, rotY, sfd, isShop ? 45 : 22);
          addDoor(px, pz, rotY, sfd / 2);
          if (isShop) shops.push({ x: px, z: pz, rotY });
          const hc = addCollider(px, pz, ex / 2 + 0.15, ez / 2 + 0.15, b.userData.height * k);
          if (fh) registerHouse(hc, fh, px, pz, rotY, k);
        } else if (roll < 0.93) {
          placeTree(cx, cz, 1 + rng() * 0.4, rng() < 0.6);
        } else {
          snowmen.push({ x: cx, z: cz, rot: rng() * Math.PI * 2 });
        }
      }
    }
  });

  const giftMesh = gifts.build(toon(0xffffff, { vertexColors: true }));
  if (giftMesh) {
    giftMesh.castShadow = true;
    giftMesh.receiveShadow = true;
    group.add(giftMesh);
  }

  const merged = mergeStatic(group);
  const ponds = merged.children.filter((o) => o.userData.isPond);
  return { group: merged, colliders, ponds, sources, shops, snowmen, drifts, houses, doors, churches };
}

export function disposeDistrict(group) {
  group.traverse((o) => {
    // Материалы общие (кэш), чистим только геометрию
    if (o.geometry) o.geometry.dispose();
  });
}
