import * as THREE from 'three';

// Процедурная брусчатка: старые гранитные камни, швы забиты снегом, местами лёд (глянец)
// и снежные шапки. Три карты: цвет, шероховатость (лёд блестит, снег матовый) и бамп.
// Тайлится бесшовно (камни повторяются по модулю колонок).
const TILE = 512;
const STONE = 64;
const COLS = TILE / STONE;
const ROWS = TILE / STONE;
const STONE_COLORS = ['#6b6258', '#7a7066', '#5d5750', '#857b70', '#70675d', '#65707a'];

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

// Рисует с копиями вокруг тайла, чтобы края были бесшовными
function wrapped(ctx, fn) {
  for (const [ox, oy] of [[0, 0], [TILE, 0], [-TILE, 0], [0, TILE], [0, -TILE], [TILE, TILE], [-TILE, -TILE], [TILE, -TILE], [-TILE, TILE]]) {
    ctx.save();
    ctx.translate(ox, oy);
    fn();
    ctx.restore();
  }
}

let material = null;

// Общий материал для всех тротуаров района
export function cobbleMaterial() {
  if (material) return material;
  const rnd = mulberry(1225);

  // Параметры камней и пятен общие для всех трёх карт
  const stones = [];
  for (let r = 0; r < ROWS; r++) {
    stones.push([]);
    for (let c = 0; c < COLS; c++) {
      stones[r].push({
        color: STONE_COLORS[Math.floor(rnd() * STONE_COLORS.length)],
        snow: rnd(),
        ice: rnd(),
        dx: (rnd() - 0.5) * 12,
        dy: (rnd() - 0.5) * 12,
        wob: rnd(),
      });
    }
  }
  const specks = Array.from({ length: 900 }, () => [rnd() * TILE, rnd() * TILE, 0.5 + rnd() * 1.6, rnd()]);
  const iceSpots = Array.from({ length: 22 }, () => [rnd() * TILE, rnd() * TILE, 30 + rnd() * 70]);
  const snowSpots = Array.from({ length: 34 }, () => [rnd() * TILE, rnd() * TILE, 8 + rnd() * 20]);
  const cracks = Array.from({ length: 24 }, () => {
    const pts = [];
    let x = rnd() * TILE, y = rnd() * TILE, a = rnd() * 6.28;
    for (let k = 0; k < 4; k++) { pts.push([x, y]); a += (rnd() - 0.5) * 1.2; x += Math.cos(a) * (6 + rnd() * 10); y += Math.sin(a) * (6 + rnd() * 10); }
    return pts;
  });

  // mode: 'color' | 'rough' | 'bump'
  const paint = (mode) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = TILE;
    const ctx = canvas.getContext('2d');
    const C = {
      color: { seam: '#2c2a28', snowSeam: 'rgba(232,241,252,0.8)' },
      rough: { seam: '#d8d8d8', snowSeam: '#f2f2f2' },
      bump: { seam: '#101010', snowSeam: '#707070' },
    }[mode];
    ctx.fillStyle = C.seam;
    ctx.fillRect(0, 0, TILE, TILE);

    for (let r = 0; r < ROWS; r++) {
      const offset = r % 2 ? STONE / 2 : 0;
      for (let c = -1; c <= COLS; c++) {
        const s = stones[r][((c % COLS) + COLS) % COLS];
        const x = c * STONE + offset + 3;
        const y = r * STONE + 3;
        const w = STONE - 6 - s.wob * 3;
        const h = STONE - 6 - s.wob * 2;
        const rad = 10 + s.wob * 5;
        if (mode === 'color') {
          // Камень с лёгким объёмом: градиент светлее сверху-слева
          const g = ctx.createLinearGradient(x, y, x + w, y + h);
          g.addColorStop(0, shade(s.color, 1.18));
          g.addColorStop(0.5, s.color);
          g.addColorStop(1, shade(s.color, 0.8));
          ctx.fillStyle = g;
        } else if (mode === 'rough') ctx.fillStyle = '#a2a2a2'; // гранит, чуть полированный временем
        else ctx.fillStyle = '#bdbdbd';
        roundRect(ctx, x, y, w, h, rad);
        ctx.fill();

        // Ледяная корка на части камней: глянец, голубоватый оттенок
        if (s.ice > 0.45) {
          ctx.fillStyle = mode === 'color' ? 'rgba(170,205,235,0.38)' : mode === 'rough' ? '#1c1c1c' : '#c8c8c8';
          roundRect(ctx, x + 2, y + 2, w - 4, h - 4, rad - 2);
          ctx.fill();
        }

        // Снежная шапка со смещением
        if (s.snow > 0.8) {
          const k = s.snow > 0.9 ? 0 : 7;
          ctx.fillStyle = mode === 'color' ? `rgba(244,249,255,${0.78 + s.snow * 0.2})` : mode === 'rough' ? '#f4f4f4' : '#e0e0e0';
          roundRect(ctx, x + k + s.dx * 0.25, y + k + s.dy * 0.25, w - k * 1.4, h - k * 1.4, rad + 2);
          ctx.fill();
        }
      }
    }

    // Снег в швах: на горизонтальных линиях и точками на стыках
    ctx.strokeStyle = C.snowSeam;
    ctx.lineWidth = 3.5;
    for (let r = 0; r <= ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * STONE);
      ctx.lineTo(TILE, r * STONE);
      ctx.stroke();
    }

    // Зерно камня
    if (mode !== 'rough') {
      for (const [x, y, rr, t] of specks) {
        ctx.fillStyle = mode === 'color' ? (t > 0.5 ? 'rgba(20,18,16,0.28)' : 'rgba(210,205,198,0.22)') : t > 0.5 ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.18)';
        ctx.fillRect(x, y, rr, rr);
      }
    }
    // Трещинки
    ctx.strokeStyle = mode === 'bump' ? 'rgba(0,0,0,0.6)' : 'rgba(20,18,16,0.45)';
    ctx.lineWidth = 1.2;
    if (mode !== 'rough') {
      for (const pts of cracks) {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
    }

    // Крупные ледяные пятна (наледь поверх камней и швов) — глянец + светлый оттенок
    wrapped(ctx, () => {
      for (const [x, y, rad] of iceSpots) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        if (mode === 'color') { g.addColorStop(0, 'rgba(185,215,240,0.42)'); g.addColorStop(1, 'rgba(185,215,240,0)'); }
        else if (mode === 'rough') { g.addColorStop(0, 'rgba(15,15,15,0.95)'); g.addColorStop(1, 'rgba(15,15,15,0)'); }
        else { g.addColorStop(0, 'rgba(200,200,200,0.55)'); g.addColorStop(1, 'rgba(200,200,200,0)'); }
        ctx.fillStyle = g;
        ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      // Мелкие снежные заплатки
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
      t.filter = 'blur(1.6px)';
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
    bumpScale: 2.2,
    roughness: 1,
    metalness: 0.02,
    envMapIntensity: 0.5, // лёд ловит отражение неба и фонарей
  });
  return material;
}

// Сдвиг яркости цвета '#rrggbb'
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
