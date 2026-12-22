

// Камера от третьего лица: следует за машиной, вращается мышью, не проходит сквозь здания.
// Методы подмешиваются в Game.prototype (this — экземпляр Game).
export const cameraMethods = {
  // Камера как в GTA: сзади-сверху, плавно догоняет курс машины; мышь (зажать кнопку) вращает,
  // колесо — приближает. Если мышь отпущена — через ~1.5 с камера возвращается за спину.
  updateCamera(target, dt) {
    const pl = this.player;
    // Курс камеры догоняет курс машины по кратчайшей дуге
    const diff = Math.atan2(Math.sin(pl.heading - this.camYaw), Math.cos(pl.heading - this.camYaw));
    this.camYaw += diff * Math.min(1, dt * (this.camIdle < 1.5 ? 0.8 : 3.2)); // во время ручного вращения догоняет медленнее
    this.camIdle += dt;
    if (this.camIdle > 1.5 && !this.camDrag) {
      this.camUser *= Math.exp(-dt * 2.2);
      this.camPitch += (0.34 - this.camPitch) * Math.min(1, dt * 1.5);
    }

    const a = this.camYaw + this.camUser;
    const cp = Math.cos(this.camPitch);
    const dist = this.camDist * (pl.onFoot ? 0.5 : 1) + Math.min(2, Math.abs(pl.vF) * 0.08); // на скорости камера отъезжает
    const origin = this.cameraOrigin.copy(target);
    origin.y += pl.onFoot ? 0.8 : 1.0;
    const dir = this.cameraDir.set(-Math.cos(a) * cp * dist, Math.sin(this.camPitch) * dist, Math.sin(a) * cp * dist);

    // Здание между машиной и камерой — подтягиваем камеру к машине
    let hit = 1;
    for (const c of this.district.colliders) {
      if (c.height > 0) hit = Math.min(hit, this.rayBoxEntry(origin, dir, c));
    }
    hit = Math.max(hit, 0.2);
    if (hit < this.cameraT) this.cameraT = hit;
    else this.cameraT += (hit - this.cameraT) * Math.min(1, dt * 4);

    this.camera.position.copy(origin).addScaledVector(dir, this.cameraT);
    this.camera.position.y = Math.max(this.camera.position.y, 0.5); // не под землёй
    if (this.shake > 0.003) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.camera.position.z += (Math.random() - 0.5) * this.shake;
    }
    // Смотрим чуть впереди машины, чтобы видеть дорогу
    this.camera.lookAt(target.x + Math.cos(pl.heading) * 1.5, target.y + (pl.onFoot ? 0.75 : 0.9), target.z - Math.sin(pl.heading) * 1.5);
    const fov = 58 + Math.min(10, Math.abs(pl.vF) * 0.7);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 4);
      this.camera.updateProjectionMatrix();
    }
  },

  // Параметр t (0..1) входа луча origin + dir*t в бокс здания (с запасом); 1 — если не пересекает
  rayBoxEntry(o, d, c) {
    const m = 0.4;
    const min = [c.minX - m, 0, c.minZ - m];
    const max = [c.maxX + m, c.height, c.maxZ + m];
    const oo = [o.x, o.y, o.z];
    const dd = [d.x, d.y, d.z];
    let tMin = 0;
    let tMax = 1;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(dd[i]) < 1e-8) {
        if (oo[i] < min[i] || oo[i] > max[i]) return 1;
      } else {
        let t1 = (min[i] - oo[i]) / dd[i];
        let t2 = (max[i] - oo[i]) / dd[i];
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) return 1;
      }
    }
    return tMin;
  },
};
