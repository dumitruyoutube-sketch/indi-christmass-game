import * as THREE from 'three';

// Погода: интенсивность снегопада (0..1) определяет облачность, видимость и свет;
// ветер задаётся отдельно (0 — штиль, 1 — метель). Всё меняется плавно.
export const PRESETS = [
  { id: 'clear', name: 'Ясно', snow: 0, wind: 0.08 },
  { id: 'light', name: 'Лёгкий снег', snow: 0.3, wind: 0.15 },
  { id: 'heavy', name: 'Снегопад', snow: 0.65, wind: 0.4 },
  { id: 'blizzard', name: 'Метель', snow: 1, wind: 1 },
];

// Слой облаков: процедурные (fbm) облака на куполе чуть ближе неба; плотность растёт с покрытием,
// цвет темнеет к серому, ночью — почти чёрные с лёгкой городской подсветкой
class CloudLayer {
  constructor() {
    this.uniforms = {
      uCover: { value: 0.1 },
      uDay: { value: 1 },
      uOff: { value: new THREE.Vector2() },
    };
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(390, 24, 12),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          uniform float uCover;
          uniform float uDay;
          uniform vec2 uOff;
          varying vec3 vDir;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          float fbm(vec2 p) {
            float v = 0.0, a = 0.5;
            for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
            return v;
          }
          void main() {
            float h = vDir.y;
            if (h < 0.0) discard;
            vec2 p = vDir.xz / (h + 0.12) * 1.6 + uOff;
            float n = fbm(p);
            float thr = mix(0.86, 0.18, uCover);
            float d = smoothstep(thr, thr + 0.28, n) * smoothstep(0.0, 0.18, h);
            if (d < 0.01) discard;
            float shade = smoothstep(thr, thr + 0.6, n);
            vec3 lit = mix(vec3(1.0), vec3(0.42, 0.46, 0.54), shade * (0.3 + 0.7 * uCover));
            vec3 col = lit * mix(vec3(0.07, 0.08, 0.12), vec3(1.0), uDay);
            gl_FragColor = vec4(col, d * (0.65 + 0.35 * uCover));
            #include <colorspace_fragment>
          }`,
        transparent: true,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      })
    );
    this.mesh.renderOrder = -1;
    this.mesh.frustumCulled = false;
  }
}

export class Weather {
  constructor({ scene, dayNight, snow, audio, drifts }) {
    Object.assign(this, { scene, dayNight, snow, audio });
    this.targetSnow = 0.3;
    this.targetWind = 0.15;
    this.snowLevel = 0.3; // текущие (сглаженные) значения
    this.windLevel = 0.15;
    this.time = 0;
    this.windX = 0;
    this.windZ = 0;
    this.gust = 1;
    this.clouds = new CloudLayer();
    scene.add(this.clouds.mesh);
    this.lastKey = '';
    this.preset = 1;
  }

  get cloud() {
    return this.snowLevel <= 0 ? 0.06 : Math.min(1, 0.1 + 0.9 * Math.pow(this.snowLevel, 0.75));
  }

  // скорость ветра, м/с
  get windSpeed() {
    return 0.4 + 14 * Math.pow(this.windLevel, 1.4);
  }

  setPreset(i) {
    this.preset = i;
    this.targetSnow = PRESETS[i].snow;
    this.targetWind = PRESETS[i].wind;
  }

  cycle() {
    this.setPreset((this.preset + 1) % PRESETS.length);
    return PRESETS[this.preset];
  }

  setSnow(v) { this.targetSnow = v; this.preset = -1; }
  setWind(v) { this.targetWind = v; this.preset = -1; }

  follow(position) {
    this.clouds.mesh.position.copy(position);
  }

  update(dt) {
    this.time += dt;
    const k = Math.min(1, dt * 0.35); // полная смена погоды за несколько секунд
    this.snowLevel += (this.targetSnow - this.snowLevel) * k;
    this.windLevel += (this.targetWind - this.windLevel) * k;
    if (Math.abs(this.snowLevel - this.targetSnow) < 0.002) this.snowLevel = this.targetSnow;
    if (Math.abs(this.windLevel - this.targetWind) < 0.002) this.windLevel = this.targetWind;

    // Порывы и медленный дрейф направления
    const t = this.time;
    this.gust = 0.8 + 0.25 * Math.sin(t * 0.6) + 0.15 * Math.sin(t * 1.7 + 2) + 0.1 * Math.sin(t * 4.1);
    const angle = 0.9 + 0.5 * Math.sin(t * 0.05);
    const speed = this.windSpeed * this.gust;
    this.windX = Math.cos(angle) * speed;
    this.windZ = Math.sin(angle) * speed;

    // Облака
    const dn = this.dayNight;
    const u = this.clouds.uniforms;
    u.uCover.value = this.cloud;
    u.uDay.value = 1 - dn.night * 0.93;
    u.uOff.value.x += this.windX * dt * 0.0012 + dt * 0.0015;
    u.uOff.value.y += this.windZ * dt * 0.0012;
    this.clouds.mesh.visible = this.cloud > 0.07;

    // Освещение/туман зависят от погоды: пересчитываем только когда она заметно изменилась
    const key = `${this.cloud.toFixed(3)}|${this.snowLevel.toFixed(3)}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      dn.weather.cloud = this.cloud;
      dn.weather.snow = this.snowLevel;
      dn.apply(dn.night);
    }

    // Снегопад: количество, размер и наклон хлопьев
    this.snow.setWeather(this.snowLevel, this.windX, this.windZ);

    // Звук ветра
    if (this.audio.setWind) this.audio.setWind(Math.min(1, this.windSpeed * this.gust / 14), this.gust);
  }
}
