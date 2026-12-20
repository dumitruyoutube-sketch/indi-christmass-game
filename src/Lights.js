import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Анимированные гирлянды: один материал на все лампочки района.
// Каждая лампочка мерцает по своей фазе (атрибут phase), время общее.
const timeUniform = { value: 0 };

export const bulbMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
bulbMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.uTime = timeUniform;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float phase;\nuniform float uTime;')
    .replace(
      '#include <color_vertex>',
      `#include <color_vertex>
      #ifdef USE_COLOR
        float tw = 0.5 + 0.5 * sin(uTime * 3.0 + phase);
        vColor.rgb *= 0.2 + 0.8 * tw * tw;
      #endif`
    );
};

export function updateLights(dt) {
  timeUniform.value += dt;
}

// ---------- День / ночь для светящихся материалов ----------
// uNight: 0 — день, 1 — ночь. Днём окна и фонари — тусклое голубоватое стекло,
// ночью — тёплое свечение.
export const nightUniform = { value: 1 };

export function patchDayNight(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = nightUniform;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float lum = dot(diffuseColor.rgb, vec3(0.333));
        diffuseColor.rgb = mix(vec3(0.5, 0.65, 0.8) * lum * 1.1, diffuseColor.rgb, uNight);`
      );
  };
  return material;
}

export const windowMaterial = patchDayNight(new THREE.MeshBasicMaterial({ vertexColors: true }));
export const houseGlowMaterial = patchDayNight(new THREE.MeshBasicMaterial({ color: 0xffcf56 }));
export const lampMaterial = patchDayNight(new THREE.MeshBasicMaterial({ color: 0xffd98a }));

export function setNightUniform(n) {
  nightUniform.value = n;
}

// Ореол вокруг фонаря (виден только ночью; прозрачность задаёт DayNight)
function makeHaloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
export const haloMaterial = new THREE.SpriteMaterial({
  map: makeHaloTexture(),
  color: 0xffc977,
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});


// Стекло витрин: почти прозрачное, чтобы был виден интерьер магазина
export const glassMaterial = new THREE.MeshBasicMaterial({
  color: 0xbfe6ff,
  transparent: true,
  opacity: 0.16,
  depthWrite: false,
});

// Лампочки гирлянды [{pos, color, phase}] — одним мешем с мигающим материалом
export function buildBulbMesh(bulbs) {
  if (!bulbs.length) return null;
  const geos = bulbs.map(({ pos, color, phase }) => {
    const g = new THREE.OctahedronGeometry(0.04, 0);
    g.translate(pos.x, pos.y, pos.z);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('phase', new THREE.BufferAttribute(new Float32Array(n).fill(phase), 1));
    return g; // normal и uv оставляем: те же атрибуты, что у лампочек гирлянд домов (склейка района)
  });
  const merged = mergeGeometries(geos);
  geos.forEach((g) => g.dispose());
  return new THREE.Mesh(merged, bulbMaterial);
}
