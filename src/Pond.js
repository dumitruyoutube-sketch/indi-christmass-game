import * as THREE from 'three';
import { nightUniform } from './Lights.js';

// Замёрзший пруд: тёмный лёд с анимированной каустикой (сетка бликов, как на дне).
// Реальное отражение не считается (раньше каждый пруд заново рендерил всю сцену) —
// небо имитируется цветом со скользящим бликом.
const CAUSTIC_FN = /* glsl */ `
  float caustic(vec2 uv, float t) {
    vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
    vec2 i = p;
    float c = 1.0;
    float inten = 0.005;
    for (int n = 0; n < 4; n++) {
      float tt = t * (1.0 - (3.5 / float(n + 1)));
      i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
    }
    c /= 4.0;
    c = 1.17 - pow(c, 1.4);
    return pow(abs(c), 8.0);
  }
`;

const material = new THREE.ShaderMaterial({
  transparent: true,
  fog: false,
  uniforms: { uTime: { value: 0 }, uNight: nightUniform },
  vertexShader: /* glsl */ `
    varying vec3 vPos;
    varying vec3 vWorld;
    void main() {
      vPos = position;
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vPos;
    varying vec3 vWorld;
    uniform float uTime;
    uniform float uNight;
    ${CAUSTIC_FN}
    void main() {
      float c = caustic(vPos.xy * 0.22, uTime * 0.5);
      vec3 view = normalize(cameraPosition - vWorld);
      float fres = pow(1.0 - clamp(view.y, 0.0, 1.0), 3.0);
      vec3 day = mix(vec3(0.09, 0.13, 0.19), vec3(0.55, 0.7, 0.85), fres);
      vec3 night = mix(vec3(0.01, 0.015, 0.03), vec3(0.06, 0.09, 0.16), fres);
      vec3 col = mix(day, night, uNight) + vec3(0.35, 0.8, 1.0) * c * 0.9;
      gl_FragColor = vec4(col, 0.88);
    }`,
});

export function createPond(radius) {
  const pond = new THREE.Mesh(new THREE.CircleGeometry(radius, 28), material);
  pond.rotation.x = -Math.PI / 2;
  pond.userData.isPond = true;
  return pond;
}

export function updatePonds(ponds, time) {
  material.uniforms.uTime.value = time;
}
