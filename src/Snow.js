import * as THREE from 'three';

// Падающий снег: частицы живут в коробке вокруг центра (игрока) и зацикливаются
export class Snow {
  constructor({ count = 2500, radius = 32, height = 26 } = {}) {
    this.count = count;
    this.radius = radius;
    this.height = height;
    this.time = 0;
    this.intensity = 0.3; // 0..1 — сколько хлопьев показываем
    this.wind = { x: 0, z: 0 };
    this.active = count;
    this.density = 1; // доля частиц по настройкам графики

    this.positions = new Float32Array(count * 3);
    this.speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.positions[i * 3] = (Math.random() * 2 - 1) * radius;
      this.positions[i * 3 + 1] = Math.random() * height;
      this.positions[i * 3 + 2] = (Math.random() * 2 - 1) * radius;
      this.speeds[i] = 1.2 + Math.random() * 1.8;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));

    this.points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.22,
        map: Snow.flakeTexture(),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
    );
    this.points.frustumCulled = false;
    this.setWeather(0.3, 0, 0);
  }

  // Интенсивность снегопада и ветер (м/с): больше и крупнее хлопья, быстрее падают, сносит ветром
  setWeather(intensity, windX, windZ) {
    this.intensity = intensity;
    this.wind.x = windX;
    this.wind.z = windZ;
    this.active = intensity <= 0 ? 0 : Math.floor(this.count * this.density * (0.05 + 0.95 * intensity));
    this.points.geometry.setDrawRange(0, this.active);
    this.points.material.size = 0.2 + 0.12 * intensity;
    this.points.visible = this.active > 0;
  }

  // Настройки графики: максимум частиц относительно count (0..1)
  setDensity(d) {
    this.density = d;
    this.setWeather(this.intensity, this.wind.x, this.wind.z);
  }

  static flakeTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  }

  update(dt, center) {
    this.time += dt;
    const p = this.positions;
    const R = this.radius;
    const fall = 1 + this.intensity * 0.6;
    const wx = this.wind.x;
    const wz = this.wind.z;
    const calm = 1 / (1 + Math.hypot(wx, wz) * 0.15); // при сильном ветре качание гасится
    for (let i = 0; i < this.active; i++) {
      const ix = i * 3;
      p[ix] += Math.sin(this.time * 0.7 + i) * 0.4 * dt * calm + wx * dt * (0.55 + this.speeds[i] * 0.2);
      p[ix + 2] += wz * dt * (0.55 + this.speeds[i] * 0.2);
      p[ix + 1] -= this.speeds[i] * fall * dt;
      if (p[ix + 1] < 0) p[ix + 1] += this.height;

      // Зацикливание относительно центра, чтобы снег был вокруг игрока
      const dx = p[ix] - center.x;
      if (dx < -R || dx > R) p[ix] = center.x + ((((dx + R) % (2 * R)) + 2 * R) % (2 * R)) - R;
      const dz = p[ix + 2] - center.z;
      if (dz < -R || dz > R) p[ix + 2] = center.z + ((((dz + R) % (2 * R)) + 2 * R) % (2 * R)) - R;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}
