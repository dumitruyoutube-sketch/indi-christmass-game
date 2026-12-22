import * as THREE from 'three';
import { RoofSnow } from './RoofSnow.js';
import { setRoofSnow, stepSnow } from './CarSnow.js';
import { inPuddle } from './Puddles.js';
import { updateCarLights } from './Cars80.js';

// Методы Game, отвечающие за эффекты и спецсистемы: удары и снег, лавины с крыш, снег на машинах,
// мигалки/сирена/отвал. Подмешиваются в Game.prototype (this — экземпляр Game).
export const effectMethods = {
  // Спецмашины: мигалки, сирена, отвал снегоуборщика, снег из-под отвала NPC
  updateSpecialCars(dt, isPlow) {
    updateCarLights(performance.now() / 1000);
    const pl = this.player;
    // Сирена: у полицейской игрока по H, у NPC — когда гонятся за лихачом
    let level = this.player.carKind === 'police' && this.input.isDown('KeyH') ? 0.07 : 0;
    const cd = this.traffic.chaseDist;
    if (cd < 30) level = Math.max(level, 0.05 * (1 - cd / 30));
    this.audio.siren(level > 0, Math.max(level, 0.01));
    // Отвал игрока: сгребает сугробы перед капотом
    if (isPlow && Math.hypot(pl.vF, pl.vL) > 0.8 && pl.mesh.position.y <= pl.groundY + 0.05) {
      const bx = pl.mesh.position.x + Math.cos(pl.heading) * 1.7;
      const bz = pl.mesh.position.z - Math.sin(pl.heading) * 1.7;
      const hit = this.drifts.stamp(bx, bz, 1.3, dt * 9);
      if (hit && Math.random() < Math.min(1, dt * 8)) this.splash.impactPuff(bx, bz, 2.2);
    }
    for (const p of this.traffic.puffs) this.splash.impactPuff(p.x, p.z, p.strength);
    this.traffic.puffs.length = 0;
  },

  // Удар о дом со стороны ската: снег съезжает, падает и засыпает всё внизу, на земле остаётся новый сугроб
  updateAvalanches() {
    const pl = this.player;
    const hits = this.car.wallHits;
    for (const h of hits) {
      const info = this.roofSnow.trigger(h.house, h.nx, h.nz);
      if (!info) continue;
      const blobs = RoofSnow.pileBlobs(info);
      this.drifts.addPile(blobs);
      this.shake = Math.max(this.shake, 0.25);
      this.audio.splash(0.9); // глухой «бух» упавшего снега
      // Что оказалось под сугробом
      const buried = (x, z) => this.drifts.depthAt(x, z) > 0.3;
      const pp = pl.mesh.position;
      if (buried(pp.x, pp.z)) {
        pl.snow = 1;
        pl.vF *= 0.3;
        pl.vL *= 0.3;
        this.splash.impactPuff(pp.x, pp.z, 6, 0.9);
      }
      for (const car of this.traffic.cars) {
        const p = car.mesh.position;
        if (buried(p.x, p.z)) {
          car.snow = 1;
          car.speed *= 0.2;
          this.splash.impactPuff(p.x, p.z, 5, 0.9);
        }
      }
    }
    hits.length = 0;
  },

  // Снег на крышах: копится на стоянке, сдувается ветром при езде, слетает при ударах
  updateCarSnow(dt) {
    const pl = this.car;
    const ppos = pl.mesh.position;
    const blow = (mesh, speed, heading, amount, hy) => {
      // Ветер срывает снежную пыль с крыши назад
      if (speed < 3 || amount < 0.08) return;
      if (Math.random() > Math.min(1, dt * 30 * amount * (speed / 12))) return;
      const fx = Math.cos(heading);
      const fz = -Math.sin(heading);
      const p = mesh.position;
      this.splash.emit(
        p.x + (Math.random() - 0.5) * 1.0, hy, p.z + (Math.random() - 0.5) * 0.6,
        -fx * speed * 0.55 + (Math.random() - 0.5), 0.5 + Math.random() * 1.2, -fz * speed * 0.55 + (Math.random() - 0.5),
        0.14 + Math.random() * 0.14
      );
    };
    // Игрок
    const ps = Math.hypot(pl.vF, pl.vL);
    const snowRate = 0.15 + 2.4 * this.weather.snowLevel;
    pl.snow = stepSnow(pl.snow, dt, ps, snowRate);
    setRoofSnow(pl.snowCap, pl.snowSpec, pl.snow);
    blow(pl.mesh, ps, pl.heading, pl.snow, 1.25);
    // NPC: тот же расчёт, только рядом с игроком тратим частицы
    for (const car of this.traffic.cars) {
      car.snow = stepSnow(car.snow, dt, car.speed, snowRate);
      setRoofSnow(car.cap, car.snowSpec, car.snow);
      const dx = car.mesh.position.x - ppos.x;
      const dz = car.mesh.position.z - ppos.z;
      if (dx * dx + dz * dz < 40 * 40) blow(car.mesh, car.speed, car.heading, car.snow, 1.1);
    }
  },

  // Звук удара, тряска камеры, брызги и плеск в лужах
  updateEffects(dt) {
    const pl = this.player;
    this.crashCooldown -= dt;
    if (pl.hitStrength > 1.5 && this.crashCooldown <= 0) {
      const s = Math.min(1, pl.hitStrength / 10);
      this.audio.crash(s);
      this.shake = Math.max(this.shake, s * 0.35);
      this.crashCooldown = 0.25;
      if (pl.snow > 0.05) {
        this.splash.impactPuff(pl.mesh.position.x, pl.mesh.position.z, 3 + s * 8, 0.8);
        pl.snow = Math.max(0, pl.snow - s * 0.9);
      }
    }
    // Удары: здания (игрок) → облачко снега у носа; машины (игрок/NPC) — из очереди Traffic
    if (pl.hitStrength > 1.5) {
      const px = pl.mesh.position.x + Math.cos(pl.heading) * 1.0 * Math.sign(pl.vF || 1);
      const pz = pl.mesh.position.z - Math.sin(pl.heading) * 1.0 * Math.sign(pl.vF || 1);
      if (this.crashCooldown > 0.2) this.splash.impactPuff(px, pz, pl.hitStrength);
    }
    for (const h of this.traffic.hits) {
      this.splash.impactPuff(h.x, h.z, h.strength);
      if (h.npc) {
        // Столкновение NPC слышно, пока они недалеко
        const d = Math.hypot(h.x - pl.mesh.position.x, h.z - pl.mesh.position.z);
        if (d < 30) this.audio.crash(Math.min(1, h.strength / 8) * (1 - d / 30));
      }
    }
    this.traffic.hits.length = 0;
    // Сбитые снеговики: облако снега и глухой шлепок
    for (const h of this.snowmen.events) {
      this.splash.impactPuff(h.x, h.z, h.strength + 3);
      if (h.remote) {
        // Сбил другой игрок: слышно, если близко
        const d = Math.hypot(h.x - pl.mesh.position.x, h.z - pl.mesh.position.z);
        if (d < 30) this.audio.splash(0.8 * (1 - d / 30));
        continue;
      }
      this.audio.splash(0.8);
      this.shake = Math.max(this.shake, 0.05);
    }
    this.snowmen.events.length = 0;
    // Сбитые пешеходы: облачко снега и шлепок
    for (const h of this.pedestrians.hits) {
      this.splash.impactPuff(h.x, h.z, h.strength);
      this.audio.splash(0.5);
      this.shake = Math.max(this.shake, 0.04);
    }
    this.shake *= Math.exp(-dt * 7);

    const speed = Math.hypot(pl.vF, pl.vL);
    const pos = pl.mesh.position;
    this.splashTimer -= dt;
    if (!pl.onFoot && speed > 1.5 && pos.y <= pl.groundY + 0.05) {
      const c = Math.cos(pl.heading), s = -Math.sin(pl.heading);
      const rx = Math.sin(pl.heading), rz = Math.cos(pl.heading);
      let wet = false;
      // Колёса: [вдоль корпуса, поперёк]; задние бросают брызги сильнее
      for (const [lx, lz, mul] of [[0.69, 0.48, 0.6], [0.69, -0.48, 0.6], [-0.69, 0.48, 1], [-0.69, -0.48, 1]]) {
        const wx = pos.x + c * lx + rx * lz;
        const wz = pos.z + s * lx + rz * lz;
        if (this.drifts.stamp(wx, wz, 0.36, dt * 2.6) && Math.random() < Math.min(1, dt * 25)) {
          this.splash.wheelSpray(wx, wz, pl.heading, speed * 0.7, Math.sign(lz));
        }
        if (!inPuddle(this.roadPuddles.list, wx, wz)) continue;
        wet = true;
        if (Math.random() < Math.min(1, dt * 30 * mul)) this.splash.wheelSpray(wx, wz, pl.heading, speed, Math.sign(lz));
      }
      if (wet && this.splashTimer <= 0) {
        this.audio.splash(Math.min(1, speed / 12));
        this.splashTimer = 0.12 + Math.random() * 0.1;
      }
    }
    this.updateCarSnow(dt);
    this.roofSnow.update(dt);
    this.updateAvalanches();
    this.missions.update(dt);
    this.drifts.update(dt);
    this.splash.update(dt);
    this.splash.setScale((window.innerHeight * this.renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)));
  },
};
