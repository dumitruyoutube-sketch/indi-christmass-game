import * as THREE from 'three';

// Процедурный асфальт: зерно, пятна, трещины, заплатки, лёгкий снежный налёт
// (больше у бордюров и по оси, меньше в колеях), карта шероховатости (лёд блестит,
// снег матовый) и бамп. Тайлится вдоль дороги; поперёк — вся ширина дороги в одном тайле.
// Дорога: 1024x512 — 12 ед. вдоль, 6 поперёк. Перекрёсток: 512x512 — квадрат 6x6, та же плотность.
export const ROAD_TILE_LENGTH = 12;

function mulberry(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Периодический value-noise: по X тайлится с периодом px клеток, по Y — обычный
function makeNoise(rnd, px, py) {
  const g = new Float32Array(px * (py + 1));
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  const sm = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = sm(x - xi);
    const fy = sm(y - yi);
    const x0 = ((xi % px) + px) % px;
    const x1 = (x0 + 1) % px;
    const y0 = Math.max(0, Math.min(py, yi));
    const y1 = Math.max(0, Math.min(py, yi + 1));
    const a = g[y0 * px + x0] * (1 - fx) + g[y0 * px + x1] * fx;
    const b = g[y1 * px + x0] * (1 - fx) + g[y1 * px + x1] * fx;
    return a * (1 - fy) + b * fy;
  };
}

const cache = {};

export const roadMaterial = () => make('road');
export const junctionMaterial = () => make('junction');

function make(kind) {
  if (cache[kind]) return cache[kind];
  const W = kind === 'junction' ? 512 : 1024;
  const H = 512;
  const rnd = mulberry(kind === 'junction' ? 777 : 4242);
  const n1 = makeNoise(rnd, 6, 3); // крупные пятна
  const n2 = makeNoise(rnd, 24, 12); // среднее
  const n3 = makeNoise(rnd, 96, 48); // мелкое
  const grain = makeNoise(rnd, 256, 128);
  const snowN = makeNoise(rnd, 64, 32);
  const snowFine = makeNoise(rnd, 200, 100);

  const color = new Uint8ClampedArray(W * H * 4);
  const rough = new Uint8ClampedArray(W * H * 4);
  const bump = new Uint8ClampedArray(W * H * 4);

  // Профиль снега поперёк дороги: d = 0 по оси → 1 у бордюра. У бордюров много, по оси немного,
  // в колеях (центры полос) почти чисто
  const profile = (d) => {
    const lane = Math.abs(d - 0.5);
    return (0.5 + 0.45 * d * d + 0.2 * Math.exp(-d * d * 30)) * (0.55 + 0.45 * Math.min(1, lane * 4));
  };

  for (let y = 0; y < H; y++) {
    const v = y / H; // 0..1 поперёк дороги
    const dEdge = Math.abs(v - 0.5) * 2;
    let cover = profile(dEdge);
    for (let x = 0; x < W; x++) {
      const u = x / W;
      // Перекрёсток: на краях, примыкающих к дорогам, профиль снега тот же, что у дороги
      // (стык не виден), к центру — переход к чистому асфальту, где ездят
      if (kind === 'junction') {
        const du = Math.abs(u - 0.5) * 2;
        const dv = dEdge;
        const wx = Math.pow(du, 3); // вес профиля дороги, идущей вдоль X (края u = 0, 1)
        const wz = Math.pow(dv, 3); // то же для дороги вдоль Z (края v = 0, 1)
        const center = 0.34;
        const px = profile(dv);
        const pz = profile(du);
        cover = center * (1 - Math.max(wx, wz)) + (px * wx + pz * wz) / Math.max(1e-3, wx + wz) * Math.max(wx, wz);
      }
      const i = (y * W + x) * 4;
      const big = n1(u * 6, v * 3);
      const mid = n2(u * 24, v * 12);
      const fine = n3(u * 96, v * 48);
      const gr = grain(u * 256, v * 128);
      // Асфальт: тёмный синевато-серый с вариациями
      let lum = 0.2 + 0.08 * big + 0.05 * mid + 0.04 * fine + 0.06 * (gr - 0.5);
      // Редкие светлые «камешки» и тёмные пятна масла
      if (gr > 0.93) lum += 0.1;
      let r = lum * 0.95;
      let g = lum * 1.0;
      let b = lum * 1.18;
      // Снег
      const sn = snowN(u * 64, v * 32) * 0.65 + snowFine(u * 200, v * 100) * 0.35;
      const s = THREE.MathUtils.smoothstep(cover - 0.18 + (sn - 0.5) * 0.6, 0.38, 0.62);
      const snowAmt = Math.min(0.92, s * 1.05);
      const sh = 0.86 + 0.14 * fine;
      r += (0.9 * sh - r) * snowAmt;
      g += (0.94 * sh - g) * snowAmt;
      b += (1.0 * sh - b) * snowAmt;
      color[i] = r * 255; color[i + 1] = g * 255; color[i + 2] = b * 255; color[i + 3] = 255;

      // Шероховатость: голый «замёрзший» асфальт глянцевый, снег матовый
      const ro = THREE.MathUtils.clamp(0.28 + 0.2 * mid + 0.15 * (gr - 0.5) + snowAmt * 0.55, 0, 1);
      rough[i] = rough[i + 1] = rough[i + 2] = ro * 255; rough[i + 3] = 255;
      // Бамп: зерно и снежные бугорки
      const bp = THREE.MathUtils.clamp(0.5 + 0.35 * (gr - 0.5) + 0.2 * (fine - 0.5) + snowAmt * 0.12, 0, 1);
      bump[i] = bump[i + 1] = bump[i + 2] = bp * 255; bump[i + 3] = 255;
    }
  }

  const draw = (data, extra) => {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.putImageData(new ImageData(data, W, H), 0, 0);
    if (extra) extra(ctx);
    return c;
  };

  // Трещины и заплатки поверх цвета (рисуются с копией сдвинутой на W — для бесшовности)
  const cr = mulberry(99);
  const cracks = [];
  for (let i = 0; i < 14; i++) {
    const pts = [];
    let x = cr() * W;
    let y = 40 + cr() * (H - 80);
    let a = (cr() - 0.5) * 1.4;
    const n = 5 + Math.floor(cr() * 7);
    for (let k = 0; k < n; k++) {
      pts.push([x, y]);
      a += (cr() - 0.5) * 1.1;
      x += Math.cos(a) * (14 + cr() * 22);
      y += Math.sin(a) * (14 + cr() * 22);
    }
    cracks.push(pts);
  }
  const patches = [];
  for (let i = 0; i < 4; i++) patches.push([cr() * W, 60 + cr() * (H - 120), 40 + cr() * 60, 14 + cr() * 24]);

  const colorCanvas = draw(color, (ctx) => {
    for (const dx of [-W, 0, W]) {
      ctx.save();
      ctx.translate(dx, 0);
      ctx.fillStyle = 'rgba(8,9,12,0.18)';
      for (const [px, py, rx, ry] of patches) {
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(6,7,10,0.55)';
      ctx.lineWidth = 1.4;
      for (const pts of cracks) {
        ctx.beginPath();
        pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
      ctx.restore();
    }
  });

  const tex = (canvas, srgb) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  cache[kind] = new THREE.MeshStandardMaterial({
    map: tex(colorCanvas, true),
    roughnessMap: tex(draw(rough), false),
    bumpMap: tex(draw(bump), false),
    bumpScale: 1.2,
    roughness: 1,
    metalness: 0.05,
    envMapIntensity: 1.6, // лёгкий отблеск окружения на льду
  });
  if (kind === 'junction') {
    // Концы отрезков дороги заходят под перекрёсток на пару сантиметров (чтобы не было щелей);
    // в этой полоске побеждает перекрёсток
    cache[kind].polygonOffset = true;
    cache[kind].polygonOffsetFactor = -2;
    cache[kind].polygonOffsetUnits = -2;
  }
  return cache[kind];
}
