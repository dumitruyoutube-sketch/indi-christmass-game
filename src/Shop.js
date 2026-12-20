import * as THREE from 'three';
import { toon, toonLit } from './Toon.js';
import { houseGlowMaterial, glassMaterial } from './Lights.js';

// Первый этаж фахверкового дома, переоборудованный в магазин рождественских товаров:
// остеклённая витрина и стеклянная дверь, вывеска, полосатый навес, внутри — стеллажи
// с подарками, игрушками и свечами, прилавок, кассовый аппарат, наряженная ёлка, гирлянда.
// Координаты — относительно центра этажа; фасад смотрит в +Z.

const SIGN_NAMES = ['Рождественская лавка', 'Ёлочные игрушки', 'Подарки и свечи', 'Лавка Деда Мороза'];
const GIFT_COLORS = [0xd62839, 0x2e9b4f, 0x2b6fd6, 0xf4c20d, 0x9b4fc9, 0xf5f5f5];
const BAUBLE_COLORS = [0xd62839, 0xf4c20d, 0x2b6fd6, 0x2e9b4f, 0xdfe6ee, 0xe0569a];
const RIBBONS = [0xf4c20d, 0xffffff, 0xd62839];

const signTextures = new Map();
function signMaterial(text) {
  let tex = signTextures.get(text);
  if (!tex) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#7a1f26';
    ctx.fillRect(0, 0, 512, 96);
    ctx.strokeStyle = '#f4c20d';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 500, 84);
    ctx.fillStyle = '#f4c20d';
    ctx.font = 'bold 46px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★ ' + text + ' ★', 256, 50, 480);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    signTextures.set(text, tex);
  }
  return toonLit(0xffffff, { map: tex });
}

export function createShopFloor(rng, { w, d, h, mats, bulbs, baseY }) {
  const g = new THREE.Group();
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const fy = -h / 2; // уровень пола внутри этажа

  const add = (geo, mat, x, y, z, ry = 0, rx = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    g.add(m);
    return m;
  };

  // Материалы интерьера светятся ночью (toonLit)
  const M = {
    floor: toonLit(0x9a6b3c),
    ceiling: toonLit(0xf0e2c8),
    lining: toonLit(0xf4e7cf),
    shelf: toonLit(0x8c5830),
    counter: toonLit(0x7a4a28),
    counterTop: toonLit(0xd9b98a),
    rug: toonLit(0xb52a35),
    pine: toonLit(0x1e4d2b),
    white: toonLit(0xffffff),
    gold: toonLit(0xf4c20d),
    dark: toonLit(0x2a2a30),
    brown: toonLit(0x5a3a22),
  };

  // ---------- Оболочка: задняя и боковые стены, пол, потолок ----------
  add(new THREE.BoxGeometry(w - 0.04, h, 0.1), mats.wall, 0, 0, -d / 2 + 0.05);
  [-1, 1].forEach((s) => add(new THREE.BoxGeometry(0.1, h, d - 0.04), mats.wall, s * (w / 2 - 0.05), 0, 0));
  add(new THREE.BoxGeometry(w - 0.06, 0.05, d - 0.06), M.floor, 0, fy + 0.025, 0);
  add(new THREE.BoxGeometry(w - 0.06, 0.06, d - 0.06), M.ceiling, 0, h / 2 - 0.03, 0);
  // Внутренняя обшивка стен — светлее и «горит» ночью
  add(new THREE.PlaneGeometry(w - 0.22, h - 0.1), M.lining, 0, 0, -d / 2 + 0.102);
  add(new THREE.PlaneGeometry(d - 0.22, h - 0.1), M.lining, -(w / 2 - 0.102), 0, 0, Math.PI / 2);
  add(new THREE.PlaneGeometry(d - 0.22, h - 0.1), M.lining, w / 2 - 0.102, 0, 0, -Math.PI / 2);
  // Задние угловые стойки
  [-1, 1].forEach((s) => add(new THREE.BoxGeometry(0.14, h, 0.14), mats.wood, s * (w / 2), 0, -d / 2));

  // ---------- Фасад: цоколь под витрину, стойки, стекло, дверь ----------
  const fz = d / 2 - 0.05;
  const doorW = 0.8;
  const doorX = w * 0.28;
  const topGlass = h / 2 - 0.3; // над стеклом — вывеска
  const botGlass = fy + 0.5;

  add(new THREE.BoxGeometry(w - 0.04, 0.45, 0.1), mats.wall, 0, fy + 0.225, fz); // подоконная стенка
  add(new THREE.BoxGeometry(w - 0.04, 0.05, 0.14), mats.wood, 0, fy + 0.47, fz); // подоконник-раскладка
  add(new THREE.BoxGeometry(w - 0.04, 0.1, 0.12), mats.wood, 0, h / 2 - 0.05, fz + 0.01); // верхняя обвязка

  const leftEdge = -w / 2 + 0.1;
  const doorLeft = doorX - doorW / 2 - 0.06;
  const doorRight = doorX + doorW / 2 + 0.06;
  const rightEdge = w / 2 - 0.1;
  [leftEdge - 0.03, doorLeft, doorRight, rightEdge + 0.03].forEach((x) =>
    add(new THREE.BoxGeometry(0.1, h, 0.12), mats.wood, x, 0, fz + 0.01)
  );

  const glassH = topGlass - botGlass;
  const glassY = (topGlass + botGlass) / 2;
  const pane = (x0, x1) => {
    const gw = x1 - x0;
    if (gw < 0.25) return;
    const cx = (x0 + x1) / 2;
    add(new THREE.BoxGeometry(gw, glassH, 0.02), glassMaterial, cx, glassY, fz + 0.03);
    if (gw > 1.0) {
      // Переплёт: крест из тонких реек
      add(new THREE.BoxGeometry(0.04, glassH, 0.05), mats.wood, cx, glassY, fz + 0.04);
    }
    add(new THREE.BoxGeometry(gw, 0.035, 0.05), mats.wood, cx, glassY, fz + 0.04);
  };
  pane(leftEdge + 0.02, doorLeft - 0.05);
  pane(doorRight + 0.05, rightEdge - 0.02);

  // Стеклянная дверь в деревянной раме
  const doorBot = fy + 0.06;
  const doorH = topGlass - doorBot;
  add(new THREE.BoxGeometry(doorW - 0.1, doorH, 0.02), glassMaterial, doorX, doorBot + doorH / 2, fz + 0.03);
  [-1, 1].forEach((s) => add(new THREE.BoxGeometry(0.06, doorH, 0.06), mats.wood, doorX + s * (doorW / 2 - 0.04), doorBot + doorH / 2, fz + 0.04));
  add(new THREE.BoxGeometry(doorW, 0.06, 0.06), mats.wood, doorX, doorBot, fz + 0.04);
  add(new THREE.BoxGeometry(doorW, 0.06, 0.06), mats.wood, doorX, topGlass, fz + 0.04);
  add(new THREE.BoxGeometry(doorW - 0.1, 0.05, 0.06), mats.wood, doorX, doorBot + doorH * 0.4, fz + 0.04); // перекладина
  add(new THREE.BoxGeometry(0.03, 0.14, 0.05), M.gold, doorX - 0.28, doorBot + doorH * 0.45, fz + 0.08); // ручка

  // ---------- Вывеска и навес ----------
  const name = pick(SIGN_NAMES);
  add(new THREE.BoxGeometry(w - 0.3, 0.27, 0.05), M.brown, 0, h / 2 - 0.15, fz + 0.07);
  add(new THREE.PlaneGeometry(w - 0.38, 0.22), signMaterial(name), 0, h / 2 - 0.15, fz + 0.1);

  const stripes = 8;
  const sw = (w - 0.3) / stripes;
  for (let i = 0; i < stripes; i++) {
    const x = -(w - 0.3) / 2 + sw * (i + 0.5);
    add(new THREE.BoxGeometry(sw, 0.03, 0.4), toon(i % 2 ? 0xf6f6f6 : 0xc92a2a), x, h / 2 - 0.3, d / 2 + 0.1, 0, 0.3);
  }
  // Снег на навесе — тонкая полоска у стены
  add(new THREE.BoxGeometry(w - 0.3, 0.05, 0.14), toon(0xffffff), 0, h / 2 - 0.24, d / 2 - 0.02, 0, 0.3);

  // ---------- Предметы ----------
  const gift = (x, y, z, s, ry = 0) => {
    const c = pick(GIFT_COLORS);
    let r = pick(RIBBONS);
    if (r === c) r = 0xf4c20d;
    const hh = s * (0.75 + rng() * 0.35);
    add(new THREE.BoxGeometry(s, hh, s), toonLit(c), x, y + hh / 2, z, ry);
    add(new THREE.BoxGeometry(s + 0.01, hh + 0.01, s * 0.2), toonLit(r), x, y + hh / 2, z, ry);
    add(new THREE.BoxGeometry(s * 0.2, hh + 0.01, s + 0.01), toonLit(r), x, y + hh / 2, z, ry);
    return hh;
  };
  const bauble = (x, y, z, r) => add(new THREE.IcosahedronGeometry(r, 0), toonLit(pick(BAUBLE_COLORS)), x, y + r, z);
  const tree = (x, y, z, s) => {
    add(new THREE.CylinderGeometry(0.03 * s, 0.04 * s, 0.1 * s, 5), M.brown, x, y + 0.05 * s, z);
    for (let i = 0; i < 3; i++) {
      const r = (0.2 - i * 0.05) * s;
      add(new THREE.ConeGeometry(r, 0.22 * s, 6), M.pine, x, y + (0.2 + i * 0.16) * s, z);
    }
    return 0.6 * s;
  };
  const candle = (x, y, z) => {
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.13, 6), M.white, x, y + 0.065, z);
    add(new THREE.OctahedronGeometry(0.022, 0), houseGlowMaterial, x, y + 0.15, z);
  };
  const shelfItem = (x, y, z) => {
    const k = rng();
    if (k < 0.38) gift(x, y, z, 0.13 + rng() * 0.08, rng() * 1.5);
    else if (k < 0.7) bauble(x, y, z, 0.06 + rng() * 0.03);
    else if (k < 0.88) tree(x, y, z, 0.7);
    else candle(x, y, z);
  };

  // Стеллажи по задней стене
  const shelfZ = -d / 2 + 0.26;
  const shelfW = w - 0.5;
  [0.38, 0.72, 1.06].forEach((lvl) => {
    const y = fy + lvl;
    add(new THREE.BoxGeometry(shelfW, 0.035, 0.26), M.shelf, 0, y, shelfZ);
    for (let x = -shelfW / 2 + 0.15; x < shelfW / 2 - 0.1; x += 0.2 + rng() * 0.08) {
      shelfItem(x, y + 0.0175, shelfZ + (rng() - 0.5) * 0.06);
    }
  });
  [-1, 1].forEach((s) => add(new THREE.BoxGeometry(0.04, 0.85, 0.26), M.shelf, s * (shelfW / 2), fy + 0.5, shelfZ));

  // Прилавок слева с кассой
  const cx = -w / 2 + 1.0;
  const cz = -d / 2 + 1.0;
  add(new THREE.BoxGeometry(1.3, 0.55, 0.45), M.counter, cx, fy + 0.04 + 0.275, cz);
  add(new THREE.BoxGeometry(1.36, 0.04, 0.5), M.counterTop, cx, fy + 0.04 + 0.57, cz);
  const topY = fy + 0.04 + 0.59;
  add(new THREE.BoxGeometry(0.22, 0.14, 0.2), M.dark, cx - 0.4, topY + 0.07, cz); // касса
  add(new THREE.BoxGeometry(0.16, 0.1, 0.03), toonLit(0x6fe0a0), cx - 0.4, topY + 0.19, cz + 0.02, 0, -0.5); // экран
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 8), M.gold, cx - 0.05, topY + 0.015, cz + 0.1); // звонок
  gift(cx + 0.2, topY, cz, 0.15, 0.3);
  gift(cx + 0.45, topY, cz + 0.05, 0.12, -0.4);
  tree(cx + 0.3, topY + 0.15, cz - 0.05, 0.55);

  // Круглый стол-выкладка с подарками и ёлочкой
  const tx = -w * 0.05;
  const tz = d * 0.12;
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.46, 6), M.brown, tx, fy + 0.04 + 0.23, tz);
  add(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 10), toonLit(0xc92a2a), tx, fy + 0.04 + 0.48, tz);
  const tableTop = fy + 0.04 + 0.5;
  const h1 = gift(tx - 0.15, tableTop, tz, 0.2, 0.3);
  gift(tx + 0.12, tableTop, tz + 0.08, 0.17, -0.5);
  gift(tx - 0.15, tableTop + h1, tz, 0.12, 0.8);
  tree(tx + 0.08, tableTop, tz - 0.14, 0.5);
  for (let i = 0; i < 3; i++) bauble(tx - 0.05 + i * 0.1, tableTop, tz + 0.22, 0.045);

  // Ковёр
  add(new THREE.BoxGeometry(1.5, 0.012, 1.0), M.rug, tx, fy + 0.056, tz);

  // Наряженная ёлка в углу у витрины
  const bx = -w / 2 + 0.42;
  const bz = d / 2 - 0.6;
  const ts = 1.15;
  tree(bx, fy + 0.04, bz, ts);
  for (let i = 0; i < 9; i++) {
    const a = rng() * Math.PI * 2;
    const t = 0.25 + rng() * 0.6;
    const r = 0.2 * ts * t * 1.4;
    bauble(bx + Math.cos(a) * r, fy + 0.04 + (0.2 + (1 - t) * 0.45) * ts - 0.03, bz + Math.sin(a) * r, 0.032);
  }
  add(new THREE.OctahedronGeometry(0.06, 0), houseGlowMaterial, bx, fy + 0.04 + 0.68 * ts, bz);

  // Венки на боковых стенах
  [-1, 1].forEach((s) => {
    const x = s * (w / 2 - 0.13);
    add(new THREE.TorusGeometry(0.14, 0.04, 5, 10), M.pine, x, fy + 0.85, d * 0.05, s < 0 ? Math.PI / 2 : -Math.PI / 2);
    add(new THREE.BoxGeometry(0.1, 0.07, 0.06), toonLit(0xd62839), x * 0.98, fy + 0.7, d * 0.05, Math.PI / 2);
  });

  // Потолочная лампа
  add(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 4), M.dark, 0, h / 2 - 0.14, d * 0.1);
  add(new THREE.IcosahedronGeometry(0.09, 0), houseGlowMaterial, 0, h / 2 - 0.25, d * 0.1);

  // Гирлянда под потолком: две провисающие линии лампочек (идёт в общий мигающий меш дома)
  [-0.3, 0.4].forEach((z0, line) => {
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = -w / 2 + 0.15 + t * (w - 0.3);
      const y = baseY + h / 2 - 0.1 - Math.sin(t * Math.PI) * 0.1;
      bulbs.push({
        pos: new THREE.Vector3(x, y, z0 * d / 2.5),
        color: [0xff4d4d, 0xffcf40, 0x4dff88, 0x4dc3ff, 0xe066ff][(i + line) % 5],
        phase: i * 0.9,
      });
    }
  });

  return g;
}
