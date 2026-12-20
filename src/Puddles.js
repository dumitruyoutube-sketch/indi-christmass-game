import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { GRID, PITCH, ROAD } from './District.js';
import { nightUniform } from './Lights.js';

// Лужи только на проезжей части: неправильные вытянутые пятна с мягким краем.
// Все лужи — ОДИН Reflector на всю площадь дорог, а форма задаётся маской (canvas):
// плоскость общая, поэтому отражение считается один раз, сколько бы луж ни было.

const SIZE = 116; // сторона плоскости в мировых единицах (дороги уходят до ±54)
const MASK_RES = 2048;
const REFLECTION_FAR = 60; // дальность отражения (дальше — цвет горизонта)
const ROAD_LIMIT = 50; // луж нет у самого края дорог

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const base = Reflector.ReflectorShader;
const SHADER = {
  ...base,
  uniforms: {
    ...base.uniforms,
    tMask: { value: null },
    uTime: { value: 0 },
    uSize: { value: SIZE },
    uNight: nightUniform,
  },
  vertexShader: base.vertexShader.replace(
    'void main() {',
    'varying vec2 vLocal;\nvoid main() {\n vLocal = position.xy;'
  ),
  fragmentShader: base.fragmentShader
    .replace('uniform vec3 color;', 'uniform vec3 color;\nuniform sampler2D tMask;\nuniform float uTime;\nuniform float uSize;\nuniform float uNight;\nvarying vec2 vLocal;')
    .replace(
      'vec4 base = texture2DProj( tDiffuse, vUv );',
      `float m = texture2D( tMask, vLocal / uSize + 0.5 ).r;
       if ( m < 0.03 ) discard;
       // Рябь: слабое искажение отражения
       vec2 w = vec2( sin( vLocal.x * 9.0 + uTime * 1.3 ) + sin( vLocal.y * 7.0 - uTime * 1.1 ),
                      cos( vLocal.y * 8.0 + uTime * 1.2 ) + sin( vLocal.x * 6.0 + uTime ) ) * 0.0018;
       vec4 uvp = vUv;
       uvp.xy += w * uvp.w;
       vec4 base = texture2DProj( tDiffuse, uvp );`
    )
    .replace(
      'gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );',
      `// Мокрый асфальт под водой тёмный; к краю лужа мельче и темнее (мокрая кайма)
       float depth = smoothstep( 0.1, 0.9, m );
       vec3 water = vec3( 0.035, 0.045, 0.06 ) * mix( 1.0, 0.5, uNight );
       vec3 refl = base.rgb * mix( 0.55, 0.95, depth );
       vec3 col = mix( water, refl, 0.35 + 0.55 * depth );
       float edge = smoothstep( 0.03, 0.35, m );
       gl_FragColor = vec4( col, edge * mix( 0.55, 0.92, depth ) );`
    ),
};

// Неправильный контур: эллипс с несколькими гармониками шума
function blobPath(ctx, cx, cy, rx, ry, angle, rand) {
  const n = 28;
  const ph = [rand() * 6.28, rand() * 6.28, rand() * 6.28, rand() * 6.28];
  const amp = [0.16 + rand() * 0.1, 0.12 + rand() * 0.08, 0.08 + rand() * 0.06, 0.05];
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    const k = 1 + amp[0] * Math.sin(2 * t + ph[0]) + amp[1] * Math.sin(3 * t + ph[1]) + amp[2] * Math.sin(5 * t + ph[2]) + amp[3] * Math.sin(8 * t + ph[3]);
    const x = Math.cos(t) * rx * k;
    const y = Math.sin(t) * ry * k;
    const px = cx + x * ca - y * sa;
    const py = cy + x * sa + y * ca;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

// Возвращает { mesh, list } — list: эллипсы для проверки «стоит ли машина в луже»
export function createRoadPuddles(seed, count = 16) {
  const rand = mulberry32((seed ^ 0x51ed270b) >>> 0);
  const list = [];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = MASK_RES;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, MASK_RES, MASK_RES);
  const toPx = (v) => (v / SIZE + 0.5) * MASK_RES;
  const scale = MASK_RES / SIZE;
  ctx.fillStyle = '#fff';
  ctx.filter = 'blur(2px)';

  const lineCoord = (k) => (k - GRID / 2) * PITCH;
  const addBlob = (x, z, rx, rz, along) => {
    // along: true — вытянута вдоль X (дорога идёт по X)
    const ax = along ? rx : rz;
    const az = along ? rz : rx;
    const ang = (rand() - 0.5) * 0.5;
    blobPath(ctx, toPx(x), toPx(z), ax * scale, az * scale, ang, rand);
    ctx.fill();
    list.push({ x, z, r: (ax + az) * 0.5 * 0.85 });
  };

  for (let i = 0; i < count; i++) {
    const k = Math.floor(rand() * (GRID + 1));
    const alongX = rand() < 0.5; // дорога идёт по X (z = const) или по Z
    const line = lineCoord(k);
    const across = (rand() - 0.5) * (ROAD - 2.2); // поперёк дороги, не вплотную к краю
    const along = (rand() - 0.5) * 2 * ROAD_LIMIT;
    const x = alongX ? along : line + across;
    const z = alongX ? line + across : along;
    const len = 0.9 + rand() * rand() * 3.2; // чаще небольшие, изредка крупные
    const wid = Math.min(len * (0.45 + rand() * 0.3), ROAD / 2 - 0.5);
    addBlob(x, z, len, wid, alongX);
    // Основная лужа обычно с «заливами» и брызгами рядом
    if (len > 1.6) {
      const dx = (rand() - 0.5) * len;
      addBlob(alongX ? x + dx : x + (rand() - 0.5) * 0.6, alongX ? z + (rand() - 0.5) * 0.6 : z + dx, len * 0.5, wid * 0.7, alongX);
    }
    const drops = Math.floor(rand() * 3);
    for (let d = 0; d < drops; d++) {
      const off = (rand() - 0.5) * len * 3;
      addBlob(alongX ? x + off : x + (rand() - 0.5) * 1.5, alongX ? z + (rand() - 0.5) * 1.5 : z + off, 0.18 + rand() * 0.3, 0.14 + rand() * 0.2, alongX);
    }
  }
  ctx.filter = 'none';

  const mask = new THREE.CanvasTexture(canvas);
  mask.minFilter = THREE.LinearMipmapLinearFilter;
  mask.anisotropy = 4;

  const mesh = new Reflector(new THREE.PlaneGeometry(SIZE, SIZE), {
    color: 0x888888,
    textureWidth: 512,
    textureHeight: 512,
    clipBias: 0.002,
    shader: SHADER,
  });
  // Uniforms клонируются внутри Reflector — выставляем уже в готовом материале
  mesh.material.uniforms.tMask.value = mask;
  mesh.material.uniforms.uNight = nightUniform;
  mesh.material.transparent = true;
  mesh.material.depthWrite = false;
  mesh.material.polygonOffset = true;
  mesh.material.polygonOffsetFactor = -2;
  mesh.material.polygonOffsetUnits = -2;
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.05;
  mesh.renderOrder = 2;

  // Отражение — второй полный рендер сцены, поэтому делаем его дешёвым: ближняя дальность,
  // без снега, брызг, следов и звёзд (они в отражении лужи не нужны)
  const hide = [];
  const original = mesh.onBeforeRender;
  let frame = 0;
  mesh.onBeforeRender = function (renderer, scene, camera, ...rest) {
    // Отражение обновляем через кадр: текстура и матрица остаются парой, ошибка в 1 кадр незаметна
    if ((frame++ & 1) === 1) return;
    const far = camera.far;
    camera.far = REFLECTION_FAR;
    camera.updateProjectionMatrix();
    const states = hide.map((o) => o.visible);
    hide.forEach((o) => (o.visible = false));
    original.call(this, renderer, scene, camera, ...rest);
    hide.forEach((o, i) => (o.visible = states[i]));
    camera.far = far;
    camera.updateProjectionMatrix();
  };
  return { mesh, list, mask, hide };
}

export function updateRoadPuddles(puddles, time) {
  puddles.mesh.material.uniforms.uTime.value = time;
}

// true, если точка внутри какой-нибудь лужи
export function inPuddle(list, x, z) {
  for (const p of list) {
    const dx = x - p.x;
    const dz = z - p.z;
    // Оценка кругом — для физики достаточно
    if (dx * dx + dz * dz < p.r * p.r) return true;
  }
  return false;
}
