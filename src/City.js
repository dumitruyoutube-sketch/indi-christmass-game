import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon } from './Toon.js';
import { windowMaterial } from './Lights.js';
import { roofSnowGeometry } from './RoofSnow.js';

// Городской дом в стиле нью-йоркских многоэтажек: кирпич/брауншторн/известняк с процедурной текстурой,
// окна с наличниками, перемычками и подоконниками, карниз, плоская крыша с парапетом и снегом,
// водонапорная башня, надстройка лестницы, кондиционеры и пожарная лестница на задней стене.
export const CITY_STYLES = [
  { id: 'brick', name: 'Красный кирпич', kind: 'brick', base: '#9a4535', mortar: '#b9b0a2', ground: '#7d746b', trim: 0xd9d0bd },
  { id: 'brown', name: 'Брауншторн', kind: 'rust', base: '#7b4a3a', ground: '#6a4033', trim: 0xcdbfa6 },
  { id: 'lime', name: 'Известняк', kind: 'block', base: '#cdbb97', ground: '#a8987a', trim: 0xe6dfcf },
  { id: 'dark', name: 'Тёмный кирпич', kind: 'brick', base: '#5a3b36', mortar: '#8d8379', ground: '#4d4a47', trim: 0xbdb29c },
  { id: 'grey', name: 'Серый камень', kind: 'block', base: '#8f8e8a', ground: '#6f6e6a', trim: 0xd2d0c8 },
  { id: 'cream', name: 'Светлый кирпич', kind: 'brick', base: '#c9a778', mortar: '#c8c0b0', ground: '#9b8f7d', trim: 0xefe8da },
];

const TEX = 256;
const TILE = 2; // сколько метров мира занимает одна текстура

function jitter(hex, amount) {
  const c = new THREE.Color(hex);
  c.offsetHSL((Math.random() - 0.5) * amount * 0.12, (Math.random() - 0.5) * amount * 0.15, (Math.random() - 0.5) * amount * 0.12);
  return '#' + c.getHexString();
}

function speckle(ctx, n) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(Math.random() * TEX, Math.random() * TEX, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

// Рисует и цвет, и карту высот (швы тёмные) — тайлится без стыков
function drawFacade(style, ground) {
  const color = document.createElement('canvas');
  const bump = document.createElement('canvas');
  color.width = color.height = bump.width = bump.height = TEX;
  const c = color.getContext('2d');
  const b = bump.getContext('2d');
  const kind = ground ? 'block' : style.kind;
  const base = ground ? style.ground : style.base;
  const mortar = style.mortar || '#a89f92';

  const rect = (x, y, w, h, fill, gray) => {
    for (const ox of [0, -TEX]) {
      c.fillStyle = fill;
      c.fillRect(x + ox, y, w, h);
      b.fillStyle = gray;
      b.fillRect(x + ox, y, w, h);
    }
  };

  if (kind === 'brick') {
    c.fillStyle = mortar; c.fillRect(0, 0, TEX, TEX);
    b.fillStyle = '#202020'; b.fillRect(0, 0, TEX, TEX);
    for (let r = 0; r < 16; r++) {
      const off = (r % 2) * 16;
      for (let k = 0; k < 8; k++) {
        const g = 150 + Math.floor(Math.random() * 90);
        rect(k * 32 + off + 1, r * 16 + 1, 30, 14, jitter(base, 1), `rgb(${g},${g},${g})`);
      }
    }
    speckle(c, 700);
  } else if (kind === 'block') {
    c.fillStyle = '#5a564f'; c.fillRect(0, 0, TEX, TEX);
    b.fillStyle = '#1a1a1a'; b.fillRect(0, 0, TEX, TEX);
    for (let r = 0; r < 8; r++) {
      const off = (r % 2) * 32;
      for (let k = 0; k < 4; k++) {
        const g = 160 + Math.floor(Math.random() * 80);
        rect(k * 64 + off + 1, r * 32 + 1, 62, 30, jitter(base, 1.6), `rgb(${g},${g},${g})`);
      }
    }
    speckle(c, 1400);
  } else {
    // брауншторн: гладкий камень с горизонтальной рустикой
    c.fillStyle = base; c.fillRect(0, 0, TEX, TEX);
    b.fillStyle = '#b0b0b0'; b.fillRect(0, 0, TEX, TEX);
    for (let r = 0; r < 4; r++) {
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, r * 64, TEX, 2);
      b.fillStyle = '#202020'; b.fillRect(0, r * 64, TEX, 3);
      const x = ((r * 97) % 3) * 70 + 20;
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x, r * 64, 2, 64);
      b.fillStyle = '#303030'; b.fillRect(x, r * 64, 2, 64);
    }
    for (let i = 0; i < 40; i++) {
      c.fillStyle = Math.random() < 0.5 ? 'rgba(255,220,190,0.05)' : 'rgba(0,0,0,0.07)';
      c.beginPath(); c.arc(Math.random() * TEX, Math.random() * TEX, 6 + Math.random() * 22, 0, 7); c.fill();
    }
    speckle(c, 1600);
  }
  // Лёгкие потёки/пятна — стена не выглядит новой
  for (let i = 0; i < 14; i++) {
    c.fillStyle = 'rgba(30,20,15,0.05)';
    c.fillRect(Math.random() * TEX, Math.random() * TEX, 2 + Math.random() * 6, 20 + Math.random() * 90);
  }
  return { color, bump };
}

const matCache = new Map();
export function wallMaterial(style, ground) {
  const key = style.id + (ground ? ':g' : '');
  if (matCache.has(key)) return matCache.get(key);
  const { color, bump } = drawFacade(style, ground);
  const map = new THREE.CanvasTexture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bump);
  for (const t of [map, bumpMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
  }
  const m = new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 2.2, roughness: 0.93, metalness: 0, envMapIntensity: 0.35 });
  matCache.set(key, m);
  return m;
}

// Параллелепипед стены: UV масштабируются под размер, чтобы кирпич был одного размера
export function wallBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) {
    const su = (f < 2 ? d : w) / TILE;
    const sv = (f < 2 || f > 3 ? h : d) / TILE;
    for (let i = 0; i < 4; i++) uv.setXY(f * 4 + i, uv.getX(f * 4 + i) * su, uv.getY(f * 4 + i) * sv);
  }
  return g;
}

// Копилка боксов с цветом на вершинах: одна геометрия на все мелкие детали
class Batch {
  constructor(withPhase) {
    this.geos = [];
    this.withPhase = withPhase;
  }

  box(w, h, d, x, y, z, color, rotZ = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rotZ) g.rotateZ(rotZ);
    g.translate(x, y, z);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (this.withPhase) g.setAttribute('phase', new THREE.BufferAttribute(new Float32Array(n), 1));
    this.geos.push(g);
  }

  build(material, cast = true) {
    if (!this.geos.length) return null;
    const mesh = new THREE.Mesh(mergeGeometries(this.geos), material);
    this.geos.forEach((g) => g.dispose());
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    return mesh;
  }
}

// ---------- Магазины на первом этаже ----------
export const SHOPS = [
  { name: 'DELI', bg: '#1f6b3a', fg: '#ffffff', goods: [0xd62839, 0xf4c20d, 0x2e9b4f] },
  { name: 'PIZZA', bg: '#b3261e', fg: '#ffe9a8', goods: [0xf4a020, 0xd62839, 0xf5deb3] },
  { name: 'CAFE', bg: '#3b2a20', fg: '#f3d9a4', goods: [0xffffff, 0xc89b6d, 0x8d5a3a] },
  { name: 'BAKERY', bg: '#7a3b5a', fg: '#ffe3ef', goods: [0xe8b25d, 0xf5deb3, 0xc8793a] },
  { name: 'BOOKS', bg: '#1f3a5f', fg: '#ffd27a', goods: [0xc0392b, 0x2980b9, 0x27ae60, 0xf1c40f] },
  { name: 'PHARMACY', bg: '#0f6b5c', fg: '#ffffff', goods: [0xffffff, 0x6ec6ff, 0xe0e0e0] },
  { name: 'BARBER', bg: '#222222', fg: '#ffffff', goods: [0xd62839, 0xffffff, 0x2b6fd6] },
  { name: 'DINER', bg: '#a62b2b', fg: '#ffffff', goods: [0xcfd8dc, 0xd62839, 0xf4c20d] },
  { name: 'LIQUORS', bg: '#40204a', fg: '#ffd27a', goods: [0x2e7d32, 0xb71c1c, 0xf9a825] },
  { name: 'TOYS', bg: '#d68a00', fg: '#ffffff', goods: [0xd62839, 0x2b6fd6, 0x2e9b4f, 0xf4c20d] },
  { name: 'FLOWERS', bg: '#2e6b3a', fg: '#ffe3ef', goods: [0xe0569a, 0xf4c20d, 0xffffff] },
  { name: 'LAUNDRY', bg: '#2a5d8f', fg: '#ffffff', goods: [0xffffff, 0x9ecbff, 0xf4c20d] },
];

// Вывески рисуем на canvas: Basic-материал светится ровно (днём яркая краска, ночью — подсветка)
const signCache = new Map();
function signMaterial(kind, shop) {
  const key = kind + shop.name;
  if (signCache.has(key)) return signCache.get(key);
  const c = document.createElement('canvas');
  let font;
  if (kind === 'banner') {
    c.width = 512; c.height = 96;
  } else if (kind === 'blade') {
    c.width = 96; c.height = 384;
  } else {
    c.width = 192; c.height = 80;
  }
  const ctx = c.getContext('2d');
  ctx.fillStyle = kind === 'open' ? '#10131c' : shop.bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (kind === 'banner') {
    ctx.strokeStyle = shop.fg; ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, c.width - 12, c.height - 12);
    ctx.fillStyle = shop.fg;
    font = 'bold 58px Arial, sans-serif';
    ctx.font = font;
    ctx.fillText(shop.name.split('').join(' '), c.width / 2, c.height / 2 + 3, c.width - 40);
  } else if (kind === 'blade') {
    ctx.strokeStyle = shop.fg; ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
    ctx.fillStyle = shop.fg;
    ctx.font = 'bold 50px Arial, sans-serif';
    const letters = shop.name.split('');
    const step = Math.min(56, (c.height - 30) / letters.length);
    letters.forEach((ch, i) => ctx.fillText(ch, c.width / 2, 24 + step * (i + 0.5), 80));
  } else {
    // неоновая надпись OPEN
    ctx.strokeStyle = '#ff3b5c'; ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
    ctx.shadowColor = '#ff3b5c'; ctx.shadowBlur = 10;
    ctx.fillStyle = '#ffd0d8';
    ctx.font = 'bold 44px Arial, sans-serif';
    ctx.fillText('OPEN', c.width / 2, c.height / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.MeshBasicMaterial({ map: tex });
  signCache.set(key, m);
  return m;
}

const TRIM_MATERIAL = toon(0xffffff, { vertexColors: true });
const IRON = 0x1f2327;
const SNOW = 0xffffff;
const FH = 2; // высота этажа

export function createCityBuilding(rng, w, d, opts = {}) {
  // Все случайные решения принимаются заранее — форма не «прыгает» при смене параметров
  const r = Array.from({ length: 12 }, () => rng());
  const floors = Math.max(5, Math.round(opts.floors ?? 5 + Math.floor(r[0] * 5)));
  const h = floors * FH;
  const style = (opts.style && CITY_STYLES.find((s) => s.id === opts.style)) || CITY_STYLES[Math.floor(r[1] * CITY_STYLES.length)];
  const withFire = opts.fireEscape ?? r[2] < 0.6;
  const withProps = opts.roofProps ?? true;
  const snowT = opts.snow ?? 0.3;
  // Магазин на первом этаже: заданный, случайный (~80% домов) или без него
  let shop = null;
  if (opts.shop && opts.shop !== 'auto' && opts.shop !== 'none') shop = SHOPS.find((s) => s.name === opts.shop) || null;
  else if (opts.shop !== 'none' && r[8] < 0.8) shop = SHOPS[Math.floor(r[9] * SHOPS.length)];
  const awningColor = [0xb02a2a, 0x2a6a4a, 0x2a4a80, 0x333333][Math.floor(r[3] * 4)];

  const group = new THREE.Group();
  const trim = new Batch(false);
  const glass = new Batch(true);

  // Стены: цоколь из тёмного камня и кирпичные этажи
  const baseWall = new THREE.Mesh(wallBox(w, FH, d), wallMaterial(style, true));
  baseWall.position.y = FH / 2;
  const upper = new THREE.Mesh(wallBox(w, h - FH, d), wallMaterial(style, false));
  upper.position.y = FH + (h - FH) / 2;
  for (const m of [baseWall, upper]) { m.castShadow = true; m.receiveShadow = true; group.add(m); }

  const T = style.trim;
  trim.box(w + 0.12, 0.14, d + 0.12, 0, FH, 0, T); // пояс над цоколем
  // Карниз и парапет
  trim.box(w + 0.2, 0.2, d + 0.2, 0, h - 0.5, 0, T);
  trim.box(w + 0.5, 0.32, d + 0.5, 0, h - 0.1, 0, T);
  const top = h + 0.06;
  const pw = w + 0.46;
  const pd = d + 0.46;
  trim.box(pw, 0.5, 0.16, 0, top + 0.25, pd / 2 - 0.08, T);
  trim.box(pw, 0.5, 0.16, 0, top + 0.25, -pd / 2 + 0.08, T);
  trim.box(0.16, 0.5, pd - 0.32, pw / 2 - 0.08, top + 0.25, 0, T);
  trim.box(0.16, 0.5, pd - 0.32, -pw / 2 + 0.08, top + 0.25, 0, T);
  // снег на парапете
  trim.box(pw + 0.04, 0.06, 0.22, 0, top + 0.52, pd / 2 - 0.08, SNOW);
  trim.box(pw + 0.04, 0.06, 0.22, 0, top + 0.52, -pd / 2 + 0.08, SNOW);
  trim.box(0.22, 0.06, pd - 0.3, pw / 2 - 0.08, top + 0.52, 0, SNOW);
  trim.box(0.22, 0.06, pd - 0.3, -pw / 2 + 0.08, top + 0.52, 0, SNOW);

  // Бокс на грани: t — положение вдоль грани, off — вынос от стены, bw — ширина вдоль грани, bd — глубина наружу
  const onFace = (batch, face, t, y, off, bw, bh, bd, color) => {
    if (face === 'front') batch.box(bw, bh, bd, t, y, d / 2 + off, color);
    else if (face === 'back') batch.box(bw, bh, bd, t, y, -d / 2 - off, color);
    else if (face === 'left') batch.box(bd, bh, bw, -w / 2 - off, y, t, color);
    else batch.box(bd, bh, bw, w / 2 + off, y, t, color);
  };

  const bays = (len) => Math.max(1, Math.round((len - 0.6) / 1.9));
  const faceWindows = (len, face) => {
    const n = bays(len);
    const ts = [];
    for (let k = 0; k < n; k++) {
      const t = -len / 2 + ((k + 0.5) * len) / n;
      ts.push(t);
      for (let f = 0; f < floors; f++) {
        if (face === 'front' && f === 0 && (shop || Math.abs(t) < 1.0)) continue; // место для двери / витрин
        const tall = f === 0 ? 1.2 : 1.05;
        const y = f === 0 ? 1.0 : f * FH + 1.15;
        const lit = rng();
        const color = lit < 0.62 ? 0xffc857 : lit < 0.75 ? 0xffe8b0 : 0x1c2540;
        onFace(trim, face, t, y, 0.03, 0.92, tall + 0.2, 0.06, 0xece7dc); // наличник
        onFace(glass, face, t, y, 0.07, 0.74, tall, 0.04, color); // стекло (ночью светится)
        onFace(trim, face, t, y + 0.08, 0.1, 0.78, 0.05, 0.03, 0xece7dc); // переплёт: горизонталь
        onFace(trim, face, t, y + tall / 2 + 0.17, 0.08, 1.08, 0.13, 0.15, T); // перемычка
        onFace(trim, face, t, y - tall / 2 - 0.1, 0.09, 1.0, 0.1, 0.18, 0xf2f4f6); // подоконник со снегом
      }
    }
    return ts;
  };
  faceWindows(w, 'front');
  const backTs = faceWindows(w, 'back');
  faceWindows(d, 'left');
  faceWindows(d, 'right');

  const signs = []; // вывески — отдельные плоскости с текстурой
  if (!shop) {
    // Дверь с обрамлением и козырьком
    onFace(trim, 'front', 0, 0.85, 0.035, 1.15, 1.72, 0.07, T);
    onFace(glass, 'front', 0, 0.75, 0.075, 0.9, 1.5, 0.04, 0x4b2e1e);
    onFace(trim, 'front', 0.28, 0.75, 0.11, 0.1, 0.1, 0.05, 0xffd23b);
    onFace(trim, 'front', 0, 1.9, 0.3, 1.5, 0.06, 0.6, awningColor);
    onFace(trim, 'front', 0, 1.93, 0.3, 1.52, 0.05, 0.62, SNOW);
  } else {
    const bg = new THREE.Color(shop.bg).getHex();
    const dark = 0x2c2824;
    const doorW = 1.0;
    const doorX = (r[10] < 0.5 ? -1 : 1) * Math.min(w * 0.22, 1.2);
    // Вывеска над витринами: короб и панель с названием
    onFace(trim, 'front', 0, 1.76, 0.06, w - 0.16, 0.48, 0.12, bg);
    onFace(trim, 'front', 0, 2.03, 0.1, w - 0.12, 0.06, 0.2, SNOW);
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.34, 0.36), signMaterial('banner', shop));
    banner.position.set(0, 1.76, d / 2 + 0.125);
    signs.push(banner);
    // Витрины по обе стороны от двери: цоколь, тёплый свет внутри, полки с товаром, переплёты
    const segs = [[-w / 2 + 0.12, doorX - doorW / 2 - 0.06], [doorX + doorW / 2 + 0.06, w / 2 - 0.12]];
    let bestSeg = null;
    for (const [x0, x1] of segs) {
      const gw = x1 - x0;
      if (gw < 0.45) continue;
      const cx = (x0 + x1) / 2;
      if (!bestSeg || gw > bestSeg.gw) bestSeg = { cx, gw };
      onFace(trim, 'front', cx, 0.17, 0.04, gw + 0.08, 0.3, 0.08, dark); // подоконная панель
      onFace(trim, 'front', cx, 1.5, 0.05, gw + 0.08, 0.08, 0.1, T); // верхний наличник
      onFace(glass, 'front', cx, 0.9, 0.05, gw, 1.1, 0.03, 0xffd890); // освещённый интерьер
      const mull = Math.ceil(gw / 1.1) - 1;
      for (let i = 1; i <= mull; i++) onFace(trim, 'front', x0 + (gw * i) / (mull + 1), 0.9, 0.09, 0.05, 1.1, 0.05, dark);
      for (const sy of [0.62, 1.02]) {
        onFace(trim, 'front', cx, sy, 0.1, gw * 0.9, 0.035, 0.14, dark); // полка
        const n = Math.max(2, Math.floor((gw * 0.9) / 0.28));
        for (let k = 0; k < n; k++) {
          const gx = cx - gw * 0.45 + ((k + 0.5) * gw * 0.9) / n;
          const sz = 0.12 + rng() * 0.1;
          onFace(glass, 'front', gx, sy + sz / 2 + 0.02, 0.1, sz, sz * (1 + rng()), 0.08, shop.goods[Math.floor(rng() * shop.goods.length)]);
        }
      }
    }
    // Стеклянная дверь
    onFace(trim, 'front', doorX, 0.84, 0.04, doorW + 0.14, 1.68, 0.08, dark);
    onFace(glass, 'front', doorX, 0.78, 0.075, doorW - 0.12, 1.5, 0.03, 0xffe0a0);
    onFace(trim, 'front', doorX + 0.3, 0.8, 0.11, 0.05, 0.18, 0.05, 0xd8b04a);
    onFace(trim, 'front', doorX, 1.6, 0.07, doorW, 0.05, 0.04, dark);
    // Неоновая «OPEN» в витрине
    if (bestSeg && bestSeg.gw > 0.8) {
      const open = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.21), signMaterial('open', shop));
      open.position.set(bestSeg.cx, 1.28, d / 2 + 0.11);
      signs.push(open);
    }
    // Консольная вывеска перпендикулярно фасаду у края дома
    const bx = -Math.sign(doorX) * (w / 2 - 0.32);
    trim.box(0.06, 1.1, 0.5, bx, 2.0, d / 2 + 0.31, bg);
    trim.box(0.05, 0.05, 0.3, bx, 2.5, d / 2 + 0.2, IRON);
    for (const s of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 1.06), signMaterial('blade', shop));
      blade.rotation.y = s * Math.PI / 2;
      blade.position.set(bx + s * 0.035, 2.0, d / 2 + 0.31);
      signs.push(blade);
    }
    group.userData.shop = shop.name;
  }
  for (const s of signs) group.add(s);

  // Пожарная лестница на задней стене: площадки с перилами и наклонные марши
  if (withFire) {
    const span0 = backTs[0] - 0.6;
    const span1 = backTs[backTs.length > 1 ? 1 : 0] + 0.6;
    const len = span1 - span0;
    const cx = (span0 + span1) / 2;
    const out = 0.58;
    for (let f = 1; f < floors; f++) {
      const y = f * FH + 0.2;
      onFace(trim, 'back', cx, y, out / 2, len, 0.05, out, IRON);
      onFace(trim, 'back', cx, y + 0.9, out - 0.02, len, 0.04, 0.04, IRON);
      onFace(trim, 'back', cx, y + 0.45, out - 0.02, len, 0.03, 0.03, IRON);
      for (const t of [span0, cx, span1]) onFace(trim, 'back', t, y + 0.45, out - 0.02, 0.04, 0.9, 0.04, IRON);
      for (const t of [span0, span1]) {
        onFace(trim, 'back', t, y + 0.9, out / 2, 0.04, 0.04, out, IRON);
        onFace(trim, 'back', t, y + 0.45, out / 2, 0.03, 0.03, out, IRON);
      }
      if (f < floors - 1) {
        // марш на следующий этаж, направление чередуется
        const dir = f % 2 ? 1 : -1;
        const run = Math.min(1.3, len - 0.3);
        const ang = Math.atan2(FH, run) * dir;
        const sl = Math.hypot(run, FH);
        const x = dir > 0 ? span1 - run / 2 - 0.1 : span0 + run / 2 + 0.1;
        const g = new THREE.BoxGeometry(sl, 0.05, 0.4);
        g.rotateZ(ang);
        g.translate(x, y + FH / 2, -d / 2 - out + 0.22);
        const c = new THREE.Color(IRON);
        const cols = new Float32Array(g.attributes.position.count * 3);
        for (let i = 0; i < g.attributes.position.count; i++) cols.set([c.r, c.g, c.b], i * 3);
        g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        trim.geos.push(g);
      }
    }
  }

  // Плоская крыша: неровный снег внутри парапета
  const snowMesh = new THREE.Mesh(roofSnowGeometry(w + 0.1, d + 0.1, snowT, 1, w * 3.1 + d), toon(0xffffff));
  snowMesh.position.y = top - 0.04;
  snowMesh.receiveShadow = true;
  group.add(snowMesh);

  // Крышные объекты по ячейкам, чтобы не пересекались
  if (withProps) {
    const all = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    const rot = Math.floor(r[4] * 4);
    const slots = all.map((_, i) => all[(i + rot) % 4]);
    const sx = Math.max(0.5, w / 2 - 0.9);
    const sz = Math.max(0.5, d / 2 - 0.9);
    const base = top + snowT * 0.6;
    const place = (i) => [slots[i][0] * sx * 0.55, slots[i][1] * sz * 0.55];
    // Надстройка над лестницей
    {
      const [x, z] = place(0);
      trim.box(1.0, 0.9, 0.9, x, base + 0.45, z, 0x8a7d70);
      trim.box(1.1, 0.07, 1.0, x, base + 0.93, z, SNOW);
    }
    // Водонапорная башня на опорах
    if (r[6] < 0.75) {
      const [x, z] = place(1);
      for (const [lx, lz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) trim.box(0.07, 0.8, 0.07, x + lx, base + 0.4, z + lz, 0x3a3a3a);
      trim.box(0.9, 0.05, 0.9, x, base + 0.82, z, 0x3a3a3a);
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.95, 10), toon(0x6a4a34));
      tank.position.set(x, base + 0.85 + 0.47, z);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.4, 10), toon(0x3b3b3b));
      cap.position.set(x, base + 0.85 + 0.95 + 0.2, z);
      const capSnow = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.22, 10), toon(0xffffff));
      capSnow.position.set(x, base + 0.85 + 0.95 + 0.3, z);
      for (const m of [tank, cap, capSnow]) { m.castShadow = true; group.add(m); }
      for (const dy of [0.25, 0.7]) {
        const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.05, 10), toon(0x222222));
        hoop.position.set(x, base + 0.85 + dy, z);
        group.add(hoop);
      }
    }
    // Кондиционеры / вентиляция
    for (let i = 2; i < 4; i++) {
      if (r[7 + i] < 0.3) continue;
      const [x, z] = place(i);
      trim.box(0.7, 0.45, 0.5, x, base + 0.22, z, 0x9aa0a6);
      trim.box(0.74, 0.05, 0.54, x, base + 0.47, z, SNOW);
      trim.box(0.45, 0.08, 0.04, x, base + 0.3, z + 0.26, 0x555a60);
    }
  }

  const trimMesh = trim.build(TRIM_MATERIAL, false); // детали тень не отбрасывают — стены и так дают силуэт
  if (trimMesh) group.add(trimMesh);
  const glassMesh = glass.build(windowMaterial, false);
  if (glassMesh) group.add(glassMesh);

  group.userData.height = h + 1.6; // для коллизии камеры
  group.userData.eaveY = h - 0.7; // под карнизом — для гирлянды
  group.userData.floors = floors;
  group.userData.lampY = shop ? 2.4 : 1.9; // фонарь над вывеской
  return group;
}
