import * as THREE from 'three';
import { setNightUniform } from './Lights.js';

// Переключение дня и ночи с плавным переходом.
// Днём светит солнце. Ночью — только фары машины, фонари, окна и гирлянды:
// статичного освещения почти нет, а источники света подбираются из ближайших к игроку.
const POOL_SIZE = 5; // сколько точечных ламп одновременно (остальные источники — «в тени»)
const POOL_RADIUS = 34;
const TRANSITION = 1.6; // секунд

const C = (hex) => new THREE.Color(hex);
const DAY = {
  top: C(0x4a90d9), horizon: C(0xbcdcf5), fog: 0.007,
  hemiSky: C(0xe6f1ff), hemiGround: C(0xc4d0e4), hemi: 1.0,
  sun: 2.6, env: 0.45,
};
const OVERCAST_DAY = { top: C(0x7f8b99), horizon: C(0xc6cdd6) };
const OVERCAST_NIGHT = { top: C(0x0c0f17), horizon: C(0x1c2030) };
const NIGHT = {
  top: C(0x02040a), horizon: C(0x0b1224), fog: 0.016,
  hemiSky: C(0x1a2a55), hemiGround: C(0x0a0f1f), hemi: 0.22,
  sun: 0, env: 0.04,
};

export class DayNight {
  constructor({ scene, sun, hemi, stars, sky, car, halo }) {
    Object.assign(this, { scene, sun, hemi, stars, sky, halo });
    this.night = 0; // 0 — день, 1 — ночь
    this.weather = { cloud: 0, snow: 0 }; // задаёт Weather: облачность и интенсивность снегопада
    this.target = 0;
    this.sources = [];
    this.tmpColor = new THREE.Color();
    this.greyCol = new THREE.Color();

    // Фары: два прожектора вдоль носа машины (+X) и неоновая подсветка снизу
    this.headlights = [];
    for (const z of [-0.55, 0.55]) {
      const spot = new THREE.SpotLight(0xfff1cc, 90, 32, 0.5, 0.7, 1.6);
      spot.position.set(2.2, 0.55, z);
      spot.target.position.set(16, -0.2, z * 0.6);
      car.add(spot, spot.target);
      this.headlights.push(spot);
    }
    this.underglow = new THREE.PointLight(0x00f3ff, 14, 7, 2);
    this.underglow.position.set(0, 0.2, 0);
    car.add(this.underglow);

    // Пул точечных ламп под фонари / окна / ёлки
    this.pool = [];
    for (let i = 0; i < POOL_SIZE; i++) {
      const l = new THREE.PointLight(0xffc977, 0, 20, 2);
      scene.add(l);
      this.pool.push(l);
    }

    this.apply(0);
  }

  toggle() {
    this.target = this.target ? 0 : 1;
    return this.target === 1;
  }

  setNight(n) {
    this.target = n;
    this.night = n;
    this.apply(n);
  }

  update(dt, playerPos, sources) {
    this.sources = sources;
    if (this.night !== this.target) {
      const step = dt / TRANSITION;
      this.night = this.night < this.target ? Math.min(this.target, this.night + step) : Math.max(this.target, this.night - step);
      this.apply(this.night);
    }
    if (this.night > 0.02) this.updatePool(playerPos);
  }

  lerpColor(out, a, b, t) {
    return out.copy(a).lerp(b, t);
  }

  apply(n) {
    const d = 1 - n;
    const mix = (a, b) => a + (b - a) * n;

    // Погода: облачность гасит солнце и красит небо в серый, снегопад сгущает туман
    const c = this.weather.cloud;
    const sn = this.weather.snow;
    const horizon = this.lerpColor(this.tmpColor, DAY.horizon, NIGHT.horizon, n);
    horizon.lerp(this.greyCol.lerpColors(OVERCAST_DAY.horizon, OVERCAST_NIGHT.horizon, n), c * 0.88);
    this.scene.background.copy(horizon);
    this.scene.fog.color.copy(horizon);
    this.scene.fog.density = mix(DAY.fog, NIGHT.fog) * (1 + c * 0.4) + sn * sn * 0.024;
    const top = new THREE.Color().lerpColors(DAY.top, NIGHT.top, n);
    top.lerp(this.greyCol.lerpColors(OVERCAST_DAY.top, OVERCAST_NIGHT.top, n), c * 0.92);
    this.sky.setColors(top, horizon);

    this.hemi.color.lerpColors(DAY.hemiSky, NIGHT.hemiSky, n).lerp(this.greyCol.setHex(0xb9c2cf), c * 0.45 * d);
    this.hemi.groundColor.lerpColors(DAY.hemiGround, NIGHT.hemiGround, n);
    this.hemi.intensity = mix(DAY.hemi, NIGHT.hemi) * (1 - 0.1 * c);

    this.sun.intensity = DAY.sun * d * (1 - 0.82 * c);
    this.sun.visible = this.sun.intensity > 0.05;
    this.scene.environmentIntensity = mix(DAY.env, NIGHT.env) * (1 - 0.35 * c);

    this.stars.fade = n * (1 - c);
    this.stars.group.visible = n * (1 - c) > 0.02;
    this.halo.opacity = 0.9 * n;
    setNightUniform(n);

    const lightsOn = n > 0.02;
    this.headlights.forEach((s) => {
      s.visible = lightsOn;
      s.intensity = 90 * n;
    });
    this.underglow.visible = lightsOn;
    this.underglow.intensity = 14 * n;
    this.pool.forEach((l) => (l.visible = lightsOn));
  }

  // Выбираем ближайшие источники и привязываем к ним лампы; дальние плавно гаснут
  updatePool(playerPos) {
    const near = [];
    for (const s of this.sources) {
      const dist = Math.hypot(s.x - playerPos.x, s.z - playerPos.z);
      if (dist < POOL_RADIUS) near.push({ s, dist });
    }
    near.sort((a, b) => a.dist - b.dist);

    for (let i = 0; i < this.pool.length; i++) {
      const light = this.pool[i];
      const item = near[i];
      if (!item) {
        light.intensity = 0;
        continue;
      }
      const { s, dist } = item;
      const fade = 1 - THREE.MathUtils.smoothstep(dist / POOL_RADIUS, 0.55, 1);
      light.position.set(s.x, s.y, s.z);
      light.color.setHex(s.color);
      light.distance = s.distance;
      light.intensity = s.intensity * fade * this.night;
    }
  }
}
