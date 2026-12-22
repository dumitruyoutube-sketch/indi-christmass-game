import { terrainHeight, isPaved } from './District.js';
import { inPuddle } from './Puddles.js';

// Пешком и за рулём: посадка, высадка, стоянка машины, места старта.
// Методы подмешиваются в Game.prototype (this — экземпляр Game).
const ENTER_DIST = 2.4;
const PARKED_INPUT = { isDown: (code) => code === 'ShiftLeft' }; // без водителя: на ручнике
const DIRS = [[1, 0], [0, -1], [-1, 0], [0, 1]];

export const onFootMethods = {
  // Новый случайный район; в комнате его выбирает только хозяин
  newDistrict() {
    if (this.net.online && !this.net.isHost) return this.missions.toast('Район меняет хозяин комнаты');
    this.buildDistrict(Math.floor(Math.random() * 1e9));
  },

  // Старт: в одиночной игре — в мастерской, в комнате — у тротуара, каждому своё место
  placePlayer() {
    const car = this.car;
    car.reset();
    const slot = this.net.online ? this.net.slot : -1;
    let wx = 0;
    let wz = 1.4;
    if (slot >= 0) {
      const [dx, dz] = DIRS[slot % 4];
      const r = 8 + Math.floor(slot / 4) * 4;
      car.heading = Math.atan2(-dz, dx);
      car.mesh.position.set(dx * r - dz * 2.3, 0, dz * r + dx * 2.3);
      car.mesh.rotation.y = car.heading;
      wx = dx * r - dz * 3.7;
      wz = dz * r + dx * 3.7;
    }
    this.walker.place(wx, wz, car.heading);
    this.camYaw = car.heading;
    this.camUser = 0;
  },

  setOnFoot(on) {
    this.player = on ? this.walker : this.car;
    this.walker.mesh.visible = on;
    this.car.input = on ? PARKED_INPUT : this.input;
    this.audio.engineOff = on;
  },

  // E: выйти из машины или сесть в свою
  toggleCar() {
    const car = this.car;
    const cp = car.mesh.position;
    if (!this.player.onFoot) {
      if (Math.hypot(car.vF, car.vL) > 3 || cp.y > car.groundY + 0.1) return this.missions.toast('Сначала остановитесь');
      // Водительская дверь слева; если там стена — выходим справа
      const free = (x, z) => !this.district.colliders.some((c) => x > c.minX - 0.25 && x < c.maxX + 0.25 && z > c.minZ - 0.25 && z < c.maxZ + 0.25);
      const at = (side) => [cp.x + Math.sin(car.heading) * side, cp.z + Math.cos(car.heading) * side];
      let [x, z] = at(-1.05);
      if (!free(x, z)) [x, z] = at(1.05);
      this.setOnFoot(true);
      this.walker.place(x, z, car.heading);
      return undefined;
    }
    const wp = this.walker.mesh.position;
    const d = Math.hypot(wp.x - cp.x, wp.z - cp.z);
    if (this.walker.down > 0) return undefined;
    if (d > ENTER_DIST) return this.missions.toast(`Ваша машина в ${Math.round(d)} м — синяя точка на карте`);
    this.setOnFoot(false);
    return undefined;
  },

  // H: гудок из машины, пешком — помахать рукой; в комнате это видят и слышат остальные
  greet() {
    if (this.player.onFoot) {
      this.walker.avatar.wave();
      this.net.event('wave');
    } else if (this.car.carKind !== 'police') {
      this.audio.horn();
      this.net.event('horn');
    }
  },

  // Препятствия для NPC: машина на стоянке и другие игроки
  updateObstacles() {
    const cars = this.net.cars();
    const people = this.net.walkers();
    const own = this.car;
    if (this.player.onFoot) cars.push({ x: own.mesh.position.x, z: own.mesh.position.z, heading: own.heading, vx: 0, vz: 0 });
    this.traffic.extra = [...cars, ...people];
    const pl = this.player;
    this.traffic.players = [
      { x: pl.mesh.position.x, z: pl.mesh.position.z, speed: Math.hypot(pl.vF, pl.vL) },
      ...cars.map((c) => ({ x: c.x, z: c.z, speed: Math.hypot(c.vx, c.vz) })),
    ];
    this.snowmen.players = this.traffic.players.concat(people);
    const circles = people.map((p) => ({ x: p.x, z: p.z, r: 0.5 }));
    for (const c of cars) {
      if (Math.hypot(c.vx, c.vz) > 1.2) continue;
      for (const off of [0.75, 0, -0.75]) circles.push({ x: c.x + Math.cos(c.heading) * off, z: c.z - Math.sin(c.heading) * off, r: 0.8 });
    }
    this.pedestrians.extra = circles;
    this.otherCars = cars;
  },

  updateOnFoot(dt) {
    const car = this.car;
    const cp = car.mesh.position;
    car.hitStrength = 0;
    car.update(dt, { heightAt: terrainHeight, paved: isPaved(cp.x, cp.z), wet: inPuddle(this.roadPuddles.list, cp.x, cp.z), drift: 0 });
    const npc = this.traffic.cars.map((c) => ({
      x: c.mesh.position.x, z: c.mesh.position.z, heading: c.heading,
      vx: Math.cos(c.heading) * c.speed, vz: -Math.sin(c.heading) * c.speed,
    }));
    this.walker.update(dt, { heightAt: terrainHeight, drifts: this.drifts, cars: [...this.otherCars, ...npc] });
  },

  // Наша машина против машин других игроков. Каждый считает удар у себя: сдвигаем только свою
  collideRemoteCars() {
    const car = this.car;
    const p = car.mesh.position;
    const min = car.radius * 2;
    for (const c of this.net.cars()) {
      if (Math.abs(c.x - p.x) > 4 || Math.abs(c.z - p.z) > 4) continue;
      for (const a of [car.circleOffset, -car.circleOffset]) {
        for (const b of [car.circleOffset, -car.circleOffset]) {
          const dx = p.x + Math.cos(car.heading) * a - (c.x + Math.cos(c.heading) * b);
          const dz = p.z - Math.sin(car.heading) * a - (c.z - Math.sin(c.heading) * b);
          const d = Math.hypot(dx, dz);
          if (d >= min) continue;
          const nx = d > 1e-4 ? dx / d : 1;
          const nz = d > 1e-4 ? dz / d : 0;
          p.x += nx * (min - d);
          p.z += nz * (min - d);
          const vx = Math.cos(car.heading) * car.vF + Math.sin(car.heading) * car.vL;
          const vz = -Math.sin(car.heading) * car.vF + Math.cos(car.heading) * car.vL;
          const rel = (vx - c.vx) * nx + (vz - c.vz) * nz;
          if (rel < 0) {
            car.applyImpulse(-rel * 0.7 * nx, -rel * 0.7 * nz);
            car.hitStrength = Math.max(car.hitStrength, -rel);
          }
        }
      }
    }
  },
};
