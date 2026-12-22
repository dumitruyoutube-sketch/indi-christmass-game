import * as THREE from 'three';
import { Avatar, POSE } from './Characters.js';

// Игрок пешком. У него те же поля, что у машины (mesh, heading, vF, vL, radius, hitStrength…), поэтому
// камера, задания, мини-карта, Санта и снеговики работают с ним как с обычным game.player.
const WALK = 2.2; // м/с
const RUN = 5;
const TURN = 3.2; // рад/с
const DOWN_TIME = 2.2; // сколько лежим после удара машиной

export class Walker {
  constructor(input, groundSize, look) {
    this.onFoot = true;
    this.carKind = 'foot';
    this.input = input;
    this.avatar = new Avatar(look);
    this.mesh = this.avatar.group;
    this.mesh.visible = false;
    this.heading = 0;
    this.vF = 0;
    this.vL = 0;
    this.velocityY = 0;
    this.groundY = 0;
    this.radius = 0.25;
    this.circleOffset = 0;
    this.limit = groundSize / 2 - 1.2;
    this.colliders = [];
    this.hitStrength = 0;
    this.snow = 0;
    this.knock = new THREE.Vector2();
    this.down = 0;
    this.lift = 0; // высота на сугробе
    this.stepT = 0;
  }

  get speedRatio() { return 0; }

  get pose() {
    if (this.down > 0) return POSE.DOWN;
    return this.mesh.position.y > this.groundY + 0.08 ? POSE.AIR : POSE.WALK;
  }

  place(x, z, heading) {
    this.mesh.position.set(x, 0, z);
    this.heading = heading;
    this.vF = this.vL = this.velocityY = this.down = this.lift = 0;
    this.knock.set(0, 0);
    this.collide();
    this.mesh.rotation.y = heading + Math.PI / 2;
  }

  // surface: {heightAt, drifts, cars: [{x, z, heading, vx, vz}]}
  update(dt, surface) {
    const inp = this.input;
    const pos = this.mesh.position;
    this.down = Math.max(0, this.down - dt);
    const active = this.down <= 0;
    const move = active ? (inp.isDown('KeyW') ? 1 : 0) - (inp.isDown('KeyS') ? 0.6 : 0) : 0;
    const turn = active ? (inp.isDown('KeyA') ? 1 : 0) - (inp.isDown('KeyD') ? 1 : 0) : 0;
    const run = move > 0 && (inp.isDown('ShiftLeft') || inp.isDown('ShiftRight'));
    const onGround = pos.y <= this.groundY + 0.02;

    // Сугроб: взбираемся на плотный снег, в рыхлом вязнем
    const hs = surface.drifts.heightAt(pos.x, pos.z);
    const sink = hs.soft * Math.min(hs.h, 0.6) * 0.6;
    const wantLift = Math.max(0, hs.h - sink);
    const slow = 1 - 0.5 * Math.min(1, sink / 0.3);

    this.heading += turn * TURN * dt;
    this.vF += (move * (run ? RUN : WALK) * slow - this.vF) * Math.min(1, dt * (onGround ? 10 : 2));
    if (Math.abs(this.vF) < 0.01) this.vF = 0;
    this.vL *= Math.exp(-8 * dt);

    const fx = Math.cos(this.heading);
    const fz = -Math.sin(this.heading);
    pos.x += (fx * this.vF - fz * this.vL + this.knock.x) * dt;
    pos.z += (fz * this.vF + fx * this.vL + this.knock.y) * dt;
    this.knock.multiplyScalar(Math.exp(-3 * dt));
    this.collideCars(surface.cars);
    this.collide();
    pos.x = THREE.MathUtils.clamp(pos.x, -this.limit, this.limit);
    pos.z = THREE.MathUtils.clamp(pos.z, -this.limit, this.limit);

    // Высота: рельеф и снег под ногами, прыжок
    this.lift += (wantLift - this.lift) * Math.min(1, dt * 10);
    this.groundY = surface.heightAt(pos.x, pos.z) + this.lift;
    if (onGround && active && inp.isDown('Space')) this.velocityY = 5;
    if (this.velocityY > 0 || pos.y > this.groundY + 0.06) {
      this.velocityY -= 16 * dt;
      pos.y += this.velocityY * dt;
      if (pos.y <= this.groundY) { pos.y = this.groundY; this.velocityY = 0; }
    } else {
      pos.y = this.groundY;
      this.velocityY = 0;
    }

    // Шаги уплотняют снег
    this.stepT -= dt * Math.abs(this.vF);
    if (this.stepT <= 0 && onGround && this.vF) {
      this.stepT = 0.4;
      if (hs.h > 0.04) surface.drifts.stamp(pos.x, pos.z, 0.25, 0.04 + 0.5 * sink);
    }

    this.mesh.rotation.y = this.heading + Math.PI / 2;
    this.avatar.update(dt, this.vF, this.pose);
  }

  // Здания, ёлки, фонари: выталкиваем круг из прямоугольников
  collide() {
    const pos = this.mesh.position;
    const r = this.radius;
    for (const c of this.colliders) {
      const dx = pos.x - THREE.MathUtils.clamp(pos.x, c.minX, c.maxX);
      const dz = pos.z - THREE.MathUtils.clamp(pos.z, c.minZ, c.maxZ);
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        pos.x += (dx / d) * (r - d);
        pos.z += (dz / d) * (r - d);
        continue;
      }
      // Центр внутри: выходим через ближайшую сторону
      const sides = [pos.x - c.minX, c.maxX - pos.x, pos.z - c.minZ, c.maxZ - pos.z];
      const k = sides.indexOf(Math.min(...sides));
      if (k === 0) pos.x = c.minX - r;
      else if (k === 1) pos.x = c.maxX + r;
      else if (k === 2) pos.z = c.minZ - r;
      else pos.z = c.maxZ + r;
    }
  }

  // Машины (своя, NPC, других игроков): стоящая — препятствие, едущая сбивает с ног
  collideCars(cars) {
    const pos = this.mesh.position;
    if (pos.y > this.groundY + 1) return;
    const min = this.radius + 0.55;
    for (const c of cars) {
      if (Math.abs(c.x - pos.x) > 3 || Math.abs(c.z - pos.z) > 3) continue;
      for (const off of [0.65, 0, -0.65]) {
        const dx = pos.x - (c.x + Math.cos(c.heading) * off);
        const dz = pos.z - (c.z - Math.sin(c.heading) * off);
        const d = Math.hypot(dx, dz);
        if (d >= min) continue;
        const nx = d > 1e-4 ? dx / d : 1;
        const nz = d > 1e-4 ? dz / d : 0;
        pos.x += nx * (min - d);
        pos.z += nz * (min - d);
        const v = c.vx * nx + c.vz * nz; // скорость машины в нашу сторону
        if (v > 2 && this.down <= 0) {
          this.down = DOWN_TIME;
          this.vF = 0;
          this.knock.set(nx * v * 1.1, nz * v * 1.1);
          this.velocityY = Math.min(4, 1 + v * 0.25);
          this.hitStrength = Math.max(this.hitStrength, v);
        }
      }
    }
  }
}
