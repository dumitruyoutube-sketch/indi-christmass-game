import * as THREE from 'three';

// Процедурная брусчатка в духе Нью-Йорка: плотно уложенные гранитные шашки-«бельгийские блоки»
// (вытянутые прямоугольники ~25×12 см) со смещением рядов, зерно гранита, фаски, узкие швы
// с грязью и песком, пятна от реагентов и жвачки; снег забился в швы, местами наледь (глянец).
// Три карты: цвет, шероховатость и бамп. Тайлится бесшовно (ряды замкнуты по ширине тайла).
const TILE = 1024;
const ROW_H = 32;
const ROWS = TILE / ROW_H;
const JOINT = 3; // ширина шва, px
const GRANITE = ['#7d7a74', '#8b867e', '#6c6963', '#92857a', '#77716b', '#6e7479', '#968d84', '#5f5c58', '#84807a', '#9a948c'];

function mulberry(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Рисует с копиями по ширине тайла, чтобы края были бесшовными
function wrapX(ctx, fn) {
  for (const ox of [0, TILE, -TILE]) {
    ctx.save();
    ctx.translate(ox, 0);
    fn();
    ctx.restore();
  }
}
function wrapped(ctx, fn) {
  for (const [ox, oy] of [[0, 0], [TILE, 0], [-TILE, 0], [0, TILE], [0, -TILE], [TILE, TILE], [-TILE, -TILE], [TILE, -TILE], [-TILE, TILE]]) {
    ctx.save();
    ctx.translate(ox, oy);
    fn();
    ctx.restore();
  }
}

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

let material = null;

// Общий материал для всех тротуаров района
export function cobbleMaterial() {
  if (material) return material;
  const rnd = mulberry(1225);

  // Раскладка: ряды шашек разной длины, сумма длин ряда = TILE (бесшовно), сдвиг ряда случайный
  const rows = [];
  for (let r = 0; r < ROWS; r++) {
    const widths = [];
    let sum = 0;
    while (sum < TILE) {
      const w = [40, 48, 56, 64, 72, 88][Math.floor(rnd() * 6)];
      widths.push(w);
      sum += w;
    }
    let over = sum - TILE;
    for (let i = widths.length - 1; over > 0 && i >= 0; i--) {
      const cut = Math.min(over, widths[i] - 32);
      widths[i] -= cut;
      over -= cut;
    }
    const shift = rnd() * 40;
    let x = shift;
    rows.push(
      widths.map((w) => {
        const s = {
          x, w,
          h: ROW_H,
          color: GRANITE[Math.floor(rnd() * GRANITE.length)],
          tone: 0.9 + rnd() * 0.2,
          snow: rnd(),
          ice: rnd(),
          wear: rnd(),
          grit: Array.from({ length: 46 }, () => [rnd(), rnd(), rnd(), 0.6 + rnd() * 1.4]),
        };
        x += w;
        return s;
      })
    );
  }
  const iceSpots = Array.from({ length: 16 }, () => [rnd() * TILE, rnd() * TILE, 50 + rnd() * 120]);
  const snowSpots = Array.from({ length: 36 }, () => [rnd() * TILE, rnd() * TILE, 10 + rnd() * 30]);
  const stains = Array.from({ length: 70 }, () => [rnd() * TILE, rnd() * TILE, 14 + rnd() * 40, rnd()]);
  const gum = Array.from({ length: 90 }, () => [rnd() * TILE, rnd() * TILE, 2 + rnd() * 2.2]);
  const cracks = Array.from({ length: 26 }, () => {
    const pts = [];
    let x = rnd() * TILE, y = rnd() * TILE, a = rnd() * 6.28;
    for (let k = 0; k < 4; k++) { pts.push([x, y]); a += (rnd() - 0.5) * 1.2; x += Math.cos(a) * (8 + rnd() * 14); y += Math.sin(a) * (8 + rnd() * 14); }
    return pts;
  });
  const jointSand = Array.from({ length: 700 }, () => [rnd() * TILE, rnd() * TILE, rnd()]);

  // mode: 'color' | 'rough' | 'bump'
  const paint = (mode) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = TILE;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = { color: '#1f1d1a', rough: '#e0e0e0', bump: '#0c0c0c' }[mode];
    ctx.fillRect(0, 0, TILE, TILE);

    // Песок и мелкий мусор в швах
    if (mode === 'color') {
      for (const [x, y, t] of jointSand) {
        ctx.fillStyle = t > 0.5 ? 'rgba(96,86,72,0.55)' : 'rgba(52,48,42,0.7)';
        ctx.fillRect(x, y, 2 + t * 2, 1.5);
      }
    }

    for (let r = 0; r < ROWS; r++) {
      const y = r * ROW_H;
      for (const s of rows[r]) {
        const x = s.x + JOINT / 2;
        const w = s.w - JOINT;
        const yy = y + JOINT / 2;
        const h = s.h - JOINT;
        const rad = 3.5;
        wrapX(ctx, () => {
          if (mode === 'color') {
            // Объём: чуть светлее сверху, темнее снизу
            const g = ctx.createLinearGradient(x, yy, x + w * 0.3, yy + h);
            g.addColorStop(0, shade(s.color, s.tone * 1.14));
            g.addColorStop(0.55, shade(s.color, s.tone));
            g.addColorStop(1, shade(s.color, s.tone * 0.82));
            ctx.fillStyle = g;
          } else {
            const v = Math.round(150 + s.wear * 40);
            ctx.fillStyle = mode === 'rough' ? `rgb(${v},${v},${v})` : '#c4c4c4';
          }
          roundRect(ctx, x, yy, w, h, rad);
          ctx.fill();

          if (mode === 'color') {
            // Зерно гранита: тёмные, светлые и розоватые вкрапления
            ctx.save();
            roundRect(ctx, x, yy, w, h, rad);
            ctx.clip();
            for (const [gx, gy, t, sz] of s.grit) {
              ctx.fillStyle = t < 0.4 ? 'rgba(25,22,20,0.38)' : t < 0.75 ? 'rgba(225,220,212,0.34)' : 'rgba(176,120,104,0.3)';
              ctx.fillRect(x + gx * w, yy + gy * h, sz, sz);
            }
            // Фаска: светлая кромка сверху-слева, тёмная снизу-справа
            ctx.lineWidth = 1.6;
            ctx.strokeStyle = 'rgba(255,250,240,0.28)';
            ctx.beginPath(); ctx.moveTo(x + 1, yy + h - 2); ctx.lineTo(x + 1, yy + 1); ctx.lineTo(x + w - 2, yy + 1); ctx.stroke();
            ctx.strokeStyle = 'rgba(10,8,6,0.4)';
            ctx.beginPath(); ctx.moveTo(x + w - 1, yy + 2); ctx.lineTo(x + w - 1, yy + h - 1); ctx.lineTo(x + 2, yy + h - 1); ctx.stroke();
            ctx.restore();
          }

          // Наледь на части камней: глянец, голубоватый оттенок
          if (s.ice > 0.7) {
            ctx.fillStyle = mode === 'color' ? 'rgba(170,205,235,0.3)' : mode === 'rough' ? '#1c1c1c' : '#cfcfcf';
            roundRect(ctx, x + 1, yy + 1, w - 2, h - 2, rad);
            ctx.fill();
          }
          // Снег на камне: шапка со смещением
          if (s.snow > 0.86) {
            const k = s.snow > 0.95 ? 0 : 5;
            ctx.fillStyle = mode === 'color' ? `rgba(244,249,255,${0.8 + s.snow * 0.18})` : mode === 'rough' ? '#f4f4f4' : '#e2e2e2';
            roundRect(ctx, x + k, yy + k * 0.6, w - k * 1.6, h - k * 1.2, rad + 1);
            ctx.fill();
          }
        });
      }
    }

    // Снег и соль в швах: куски горизонтальных швов
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = mode === 'color' ? 'rgba(226,236,248,0.85)' : mode === 'rough' ? '#f2f2f2' : '#6a6a6a';
    for (let r = 0; r <= ROWS; r++) {
      let x = 0;
      while (x < TILE) {
        const len = 20 + ((r * 131 + x * 7) % 90);
        if (((r * 31 + Math.floor(x / 37)) * 2654435761) % 5 < 2) {
          ctx.beginPath();
          ctx.moveTo(x, r * ROW_H);
          ctx.lineTo(Math.min(TILE, x + len), r * ROW_H);
          ctx.stroke();
        }
        x += len + 14;
      }
    }

    // Пятна грязи/реагентов, жвачка — только в цвет
    if (mode === 'color') {
      wrapped(ctx, () => {
        for (const [x, y, rad, t] of stains) {
          const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
          const c = t > 0.5 ? '40,34,28' : '210,206,198';
          g.addColorStop(0, `rgba(${c},${t > 0.5 ? 0.22 : 0.16})`);
          g.addColorStop(1, `rgba(${c},0)`);
          ctx.fillStyle = g;
          ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        }
        for (const [x, y, rr] of gum) {
          ctx.fillStyle = 'rgba(58,56,54,0.7)';
          ctx.beginPath();
          ctx.ellipse(x, y, rr, rr * 0.8, 0, 0, 6.28);
          ctx.fill();
        }
      });
    }

    // Трещинки
    if (mode !== 'rough') {
      ctx.strokeStyle = mode === 'bump' ? 'rgba(0,0,0,0.7)' : 'rgba(15,12,10,0.55)';
      ctx.lineWidth = 1.2;
      for (const pts of cracks) {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
    }

    // Крупные ледяные пятна и снежные заплатки
    wrapped(ctx, () => {
      for (const [x, y, rad] of iceSpots) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        if (mode === 'color') { g.addColorStop(0, 'rgba(185,215,240,0.4)'); g.addColorStop(1, 'rgba(185,215,240,0)'); }
        else if (mode === 'rough') { g.addColorStop(0, 'rgba(15,15,15,0.95)'); g.addColorStop(1, 'rgba(15,15,15,0)'); }
        else { g.addColorStop(0, 'rgba(200,200,200,0.5)'); g.addColorStop(1, 'rgba(200,200,200,0)'); }
        ctx.fillStyle = g;
        ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      for (const [x, y, rad] of snowSpots) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        if (mode === 'color') { g.addColorStop(0, 'rgba(250,252,255,0.92)'); g.addColorStop(1, 'rgba(250,252,255,0)'); }
        else if (mode === 'rough') { g.addColorStop(0, 'rgba(245,245,245,0.95)'); g.addColorStop(1, 'rgba(245,245,245,0)'); }
        else { g.addColorStop(0, 'rgba(235,235,235,0.9)'); g.addColorStop(1, 'rgba(235,235,235,0)'); }
        ctx.fillStyle = g;
        ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
    });

    if (mode === 'bump') {
      // Смягчаем рельеф, чтобы края камней не были «пилой»
      const tmp = document.createElement('canvas');
      tmp.width = tmp.height = TILE;
      const t = tmp.getContext('2d');
      t.filter = 'blur(1.4px)';
      t.drawImage(canvas, 0, 0);
      ctx.drawImage(tmp, 0, 0);
    }
    return canvas;
  };

  const tex = (canvas, srgb) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  material = new THREE.MeshStandardMaterial({
    map: tex(paint('color'), true),
    roughnessMap: tex(paint('rough'), false),
    bumpMap: tex(paint('bump'), false),
    bumpScale: 3,
    roughness: 1,
    metalness: 0.02,
    envMapIntensity: 0.5, // лёд ловит отражение неба и фонарей
  });
  return material;
}
