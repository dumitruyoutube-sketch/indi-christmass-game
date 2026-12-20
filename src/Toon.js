import * as THREE from 'three';
import { nightUniform } from './Lights.js';

// Трёхступенчатый градиент даёт мультяшное «ступенчатое» освещение
const gradientMap = (() => {
  const tex = new THREE.DataTexture(new Uint8Array([95, 175, 255]), 3, 1, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
})();

const cache = new Map();

// Материалы кэшируются по цвету, поэтому их можно свободно переиспользовать
export function toon(color, params = {}) {
  const key = color + JSON.stringify(params);
  let mat = cache.get(key);
  if (!mat) {
    mat = new THREE.MeshToonMaterial({ color, gradientMap, ...params });
    cache.set(key, mat);
  }
  return mat;
}

// Глянцевый лак для кузовов машин: отражает небо и фонари, блик скользит по бортам
export function glossy(color) {
  const key = 'gloss' + color;
  let mat = cache.get(key);
  if (!mat) {
    mat = new THREE.MeshPhysicalMaterial({
      color, roughness: 0.32, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.4,
    });
    cache.set(key, mat);
  }
  return mat;
}

// Toon с «ночным свечением»: ночью материал подсвечивается тёплым собственным цветом.
// Для интерьера магазинов — внутри света нет, но он должен читаться через витрину.
export function toonLit(color, params = {}) {
  const key = 'lit' + color + (params.map ? params.map.uuid : '');
  let mat = cache.get(key);
  if (!mat) {
    mat = new THREE.MeshToonMaterial({ color, gradientMap, ...params });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uNight = nightUniform;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uNight;')
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.78, 0.55) * 0.85 * uNight;'
        );
    };
    cache.set(key, mat);
  }
  return mat;
}
