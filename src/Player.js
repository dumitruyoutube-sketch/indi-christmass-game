import * as THREE from 'three';
import { createChristmasVW } from './Bus.js';
import { addRoofSnow, setRoofSnow, BUS_SNOW } from './CarSnow.js';
import { createMiniCooper, MINI_SNOW } from './Mini.js';
import { Suspension } from './Suspension.js';
import { createTaxi, createPolice, createSnowplow, SEDAN_SNOW, PLOW_SNOW } from './Cars80.js';

// Машины, на которых можно ехать: нос вдоль +X, scale подобран так, чтобы колёса совпадали с эффектами
export const PLAYER_CARS = {
  bus: { name: 'Рождественский бусик', create: () => createChristmasVW(), scale: 0.55, snow: BUS_SNOW },
  mini: { name: 'Mini Cooper', create: () => createMiniCooper(), scale: 0.65, snow: MINI_SNOW },
  taxi: { name: 'Такси 80-х', create: () => createTaxi(), scale: 0.5, snow: SEDAN_SNOW },
  police: { name: 'Полиция 80-х (H — сирена)', create: () => createPolice(), scale: 0.5, snow: SEDAN_SNOW },
  plow: { name: 'Снегоуборщик (чистит снег)', create: () => createSnowplow(), scale: 0.5, snow: PLOW_SNOW },
};

export class Player {
  constructor(input, groundSize) {
    this.input = input;
    this.maxSpeed = 13; // предельная скорость, ед/с
    this.speed = this.maxSpeed; // для совместимости (звук, шкалы)
    this.accel = 9;
    this.brakePower = 18;
    this.maxTurn = 2.3; // рад/с на малой скорости
    this.heading = 0; // курс: нос смотрит в (cos, -sin)
    this.vF = 0;
    this.vL = 0;
    this.yawRate = 0;
    this.steer = 0;
    this.pitch = 0;
    this.roll = 0;
    this.hitStrength = 0; // сила последнего удара (для звука/эффектов)
    this.snow = 0.8; // снег на крыше 0..1
    this.wallHits = []; // удары о дома за кадр: {house, nx, nz, strength}
    this.knock = new THREE.Vector2(); // толчок от других машин
    this.circleOffset = 0.55; // окружности столкновений впереди/сзади от центра
    this.direction = new THREE.Vector3();
    this.jumpSpeed = 8; // начальная скорость прыжка
    this.gravity = 25;
    this.velocityY = 0;
    this.colliders = []; // прямоугольники-препятствия {minX,maxX,minZ,maxZ}
    this.radius = 0.55; // радиус каждой из двух окружностей машины
    this.limit = groundSize / 2 - 1.2; // граница с учётом половины длины машины
    this.groundY = 0; // машина стоит колёсами на земле (origin модели у земли)

    // Контейнер машины: свет DayNight и снег крепятся к нему, модель внутри меняется (setCar)
    this.mesh = new THREE.Group();
    this.mesh.position.y = this.groundY;
    this.suspNode = new THREE.Group(); // сюда крепится модель, подвеска качает этот узел
    this.mesh.add(this.suspNode);
    this.susp = new Suspension(this.suspNode);
    this.tilt = 1; // доля наклона по рельефу (в воздухе гаснет)
    this.landVel = 0;
    this.wheelBase = 1.1; // полуколея и полубаза для 4 точек опоры; уточняются в setCar
    this.wheelTrack = 0.55;
    let saved = 'bus';
    try { saved = localStorage.getItem('playerCar') || 'bus'; } catch (e) { /* нет хранилища */ }
    this.setCar(PLAYER_CARS[saved] ? saved : 'bus');
  }

  // Смена модели машины игрока на ходу
  setCar(kind) {
    const def = PLAYER_CARS[kind];
    if (this.model) {
      this.suspNode.remove(this.model);
      this.model.traverse((o) => o.geometry && o.geometry.dispose());
    }
    if (this.snowCap) this.suspNode.remove(this.snowCap);
    this.model = def.create();
    this.model.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    this.suspNode.add(this.model);
    this.mesh.scale.setScalar(def.scale);
    this.susp.scale = def.scale;
    // Точки опоры колёс: по габаритам модели (нос вдоль +X)
    this.mesh.rotation.set(0, 0, 0);
    const savedPos = this.mesh.position.clone();
    this.mesh.position.set(0, 0, 0);
    this.mesh.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(this.model);
    this.mesh.position.copy(savedPos);
    this.wheelBase = Math.max(0.6, (bb.max.x - bb.min.x) * 0.34);
    this.wheelTrack = Math.max(0.35, (bb.max.z - bb.min.z) * 0.42);
    this.snowSpec = def.snow;
    this.snowCap = addRoofSnow(this.suspNode, def.snow, this.snow);
    this.carKind = kind;
    try { localStorage.setItem('playerCar', kind); } catch (e) { /* нет хранилища */ }
  }

  reset() {
    this.mesh.position.set(0, this.groundY, 0);
    this.mesh.rotation.set(0, 0, 0);
    this.heading = 0;
    this.vF = 0; // скорость вдоль корпуса
    this.vL = 0; // боковая скорость (снос)
    this.yawRate = 0;
    this.steer = 0;
    this.velocityY = 0;
    this.groundY = 0;
    this.susp.reset();
    this.knock.set(0, 0);
    this.snow = 0.8;
    setRoofSnow(this.snowCap, this.snowSpec, this.snow);
  }

  // Руль и вращение колёс: передние поворачиваются вслед за рулём, все катятся со скоростью
  updateWheels(dt) {
    const rigs = this.model && this.model.userData.wheelRigs;
    if (!rigs) return;
    const angle = this.steer * 0.5;
    const s = this.mesh.scale.x;
    for (const r of rigs) {
      if (r.front) r.steer.rotation.y = angle;
      r.roll.rotation[r.axis] += (r.sign * this.vF * dt) / (r.radius * s);
    }
  }

  // Доля от максимальной скорости (для звука мотора)
  get speedRatio() {
    return Math.min(1, Math.hypot(this.vF, this.vL) / this.maxSpeed);
  }

  update(dt, surface = {}) {
    this.updateWheels(dt);
    this.updateJump(dt);
    const inp = this.input;
    const air = this.mesh.position.y > this.groundY + 0.05;

    const throttle = (inp.isDown('KeyW') ? 1 : 0) - (inp.isDown('KeyS') ? 1 : 0);
    const steerIn = (inp.isDown('KeyA') ? 1 : 0) - (inp.isDown('KeyD') ? 1 : 0);
    const handbrake = inp.isDown('ShiftLeft') || inp.isDown('ShiftRight');

    // Покрытие: на дороге сцепление полное, на снегу хуже, в луже ещё слегка скользко
    const gripMul = surface.paved ? (surface.wet ? 0.7 : 1) : 0.55;
    const drift = surface.drift || 0; // 0..1 — глубина сугроба под машиной
    const maxSpeed = (surface.paved ? this.maxSpeed : this.maxSpeed * 0.75) * (1 - 0.65 * drift);

    // Руль плавно доворачивается; на скорости руль «тяжелее»
    this.steer += (steerIn - this.steer) * Math.min(1, dt * (steerIn ? 6 : 9));

    // Продольная динамика
    let a = 0;
    if (!air) {
      if (throttle > 0) a = this.vF < 0 ? this.brakePower : this.accel * (1 - Math.max(0, this.vF) / maxSpeed);
      else if (throttle < 0) a = this.vF > 0.3 ? -this.brakePower : -this.accel * 0.55 * (1 + Math.min(0, this.vF) / 5);
      if (throttle > 0 && this.vF < 0) a = this.brakePower;
      a *= gripMul > 0.6 ? 1 : 0.8;
    }
    const drag = this.vF * Math.abs(this.vF) * 0.012 + Math.sign(this.vF) * (throttle === 0 && !air ? 1.6 : 0.2);
    const vBefore = this.vF;
    this.vF += (a - drag) * dt;
    if (handbrake && !air) {
      const s = Math.sign(this.vF);
      this.vF -= s * Math.min(Math.abs(this.vF), 9 * dt);
    }
    // Без газа и при пересечении нуля тормозное усилие не должно разгонять назад
    if (throttle === 0 && !handbrake && Math.sign(vBefore) !== Math.sign(this.vF) && Math.abs(vBefore) < 1.5) this.vF = 0;
    this.vF = THREE.MathUtils.clamp(this.vF, -maxSpeed * 0.35, maxSpeed);

    // Поворот: угловая скорость зависит от скорости, на большой скорости руль «зажимается»
    if (drift > 0 && !air) {
      // Вязнем: сопротивление растёт с глубиной, боковой снос гасится
      const k = Math.exp(-drift * 3.4 * dt);
      this.vF *= k;
      this.vL *= k;
    }
    const speedAbs = Math.abs(this.vF);
    const steerLimit = 1 / (1 + speedAbs * 0.09);
    const dir = this.vF >= 0 ? 1 : -1;
    const targetYaw = air ? this.yawRate : this.steer * this.maxTurn * steerLimit * Math.min(1, speedAbs / 2.5) * dir * (handbrake ? 1.35 : 1);
    this.yawRate += (targetYaw - this.yawRate) * Math.min(1, dt * 9);
    this.heading += this.yawRate * dt;

    // Боковое сцепление: поперечная скорость гасится; ручник и снег — снос
    const grip = (handbrake ? 1.4 : 7.5) * gripMul;
    if (!air) {
      // Вращение корпуса при неизменной скорости в мире даёт боковую составляющую — машину сносит
      this.vL += this.yawRate * this.vF * dt;
      this.vL *= Math.exp(-grip * dt);
    }

    // Перевод в мировые координаты
    const fx = Math.cos(this.heading);
    const fz = -Math.sin(this.heading);
    const rx = Math.sin(this.heading); // вправо от машины
    const rz = Math.cos(this.heading);
    const pos = this.mesh.position;
    pos.x += (fx * this.vF + rx * this.vL + this.knock.x) * dt;
    pos.z += (fz * this.vF + rz * this.vL + this.knock.y) * dt;
    this.knock.multiplyScalar(Math.exp(-4 * dt));

    // Границы мира: гасим скорость в упор
    const lim = this.limit;
    if (Math.abs(pos.x) > lim || Math.abs(pos.z) > lim) {
      pos.x = THREE.MathUtils.clamp(pos.x, -lim, lim);
      pos.z = THREE.MathUtils.clamp(pos.z, -lim, lim);
      this.vF *= 0.9;
    }

    this.collide();

    // Рельеф под четырьмя колёсами: высота кузова, наклон по уклону, подвеска
    const hf = surface.heightAt;
    let gy = 0;
    let gPitch = 0;
    let gRoll = 0;
    if (hf) {
      const hx = fx * this.wheelBase;
      const hz = fz * this.wheelBase;
      const sx = rx * this.wheelTrack;
      const sz = rz * this.wheelTrack;
      const fl = hf(pos.x + hx - sx, pos.z + hz - sz);
      const fr = hf(pos.x + hx + sx, pos.z + hz + sz);
      const rl = hf(pos.x - hx - sx, pos.z - hz - sz);
      const rr = hf(pos.x - hx + sx, pos.z - hz + sz);
      gy = (fl + fr + rl + rr) / 4;
      gPitch = Math.atan2(fl + fr - rl - rr, 4 * this.wheelBase);
      gRoll = Math.atan2(fl + rl - fr - rr, 4 * this.wheelTrack);
    }
    const wasAir = air;
    const dGround = gy - this.groundY;
    this.groundY = gy;
    if (!wasAir || pos.y < gy) {
      pos.y = gy; // на земле: стоим на высоте опор (бордюр, тротуар)
      // колесо упёрлось в бордюр — машина слегка замедляется
      if (dGround > 0.004) this.vF *= 1 - Math.min(0.2, dGround * 2.2);
    }
    this.tilt += ((wasAir ? 0 : 1) - this.tilt) * Math.min(1, dt * 6);
    if (this.landVel) {
      this.susp.kick(this.landVel * 0.2); // приземление: подвеска проседает и отскакивает
      this.landVel = 0;
    }
    this.susp.update(dt, gy, gPitch * this.tilt, gRoll * this.tilt);

    // Положение корпуса: курс + крен в поворотах + клевок при разгоне/торможении
    const accelNow = (this.vF - vBefore) / Math.max(dt, 1e-4);
    this.pitch += (THREE.MathUtils.clamp(accelNow * 0.004, -0.07, 0.07) - this.pitch) * Math.min(1, dt * 8);
    const rollTarget = THREE.MathUtils.clamp(this.yawRate * this.vF * 0.006 + this.vL * 0.01, -0.1, 0.1);
    this.roll += (rollTarget - this.roll) * Math.min(1, dt * 8);
    this.mesh.rotation.set(this.roll + gRoll * this.tilt, this.heading, this.pitch + gPitch * this.tilt, 'YXZ');
    this.direction.set(fx, 0, fz); // куда смотрит нос
  }

  // Мгновенное изменение скорости в мировых осях (удар от другой машины)
  applyImpulse(dvx, dvz) {
    this.vF += dvx * Math.cos(this.heading) - dvz * Math.sin(this.heading);
    this.vL += dvx * Math.sin(this.heading) + dvz * Math.cos(this.heading);
  }

  // Две окружности (перед и зад) против прямоугольных зданий; при ударе гасим скорость,
  // чуть разворачиваем машину и отскакиваем
  collide() {
    const pos = this.mesh.position;
    const r = this.radius;
    const fx = Math.cos(this.heading);
    const fz = -Math.sin(this.heading);
    for (const off of [this.circleOffset, -this.circleOffset]) {
      const ox = fx * off;
      const oz = fz * off;
      for (const c of this.colliders) {
        const px = pos.x + ox;
        const pz = pos.z + oz;
        const nx = THREE.MathUtils.clamp(px, c.minX, c.maxX);
        const nz = THREE.MathUtils.clamp(pz, c.minZ, c.maxZ);
        let dx = px - nx;
        let dz = pz - nz;
        const distSq = dx * dx + dz * dz;
        if (distSq >= r * r) continue;

        let push;
        let normal;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          normal = [dx / dist, dz / dist];
          push = r - dist;
        } else {
          const left = px - c.minX, right = c.maxX - px, back = pz - c.minZ, front = c.maxZ - pz;
          const m = Math.min(left, right, back, front);
          if (m === left) { normal = [-1, 0]; push = left + r; }
          else if (m === right) { normal = [1, 0]; push = right + r; }
          else if (m === back) { normal = [0, -1]; push = back + r; }
          else { normal = [0, 1]; push = front + r; }
        }
        pos.x += normal[0] * push;
        pos.z += normal[1] * push;
        this.impact(normal[0], normal[1], ox, oz, push);
        if (c.house && this.hitStrength > 3.5) this.wallHits.push({ house: c.house, nx: normal[0], nz: normal[1], strength: this.hitStrength });
      }
    }
  }

  // Реакция на удар: нормаль (nx,nz) от препятствия, (ox,oz) — точка контакта относительно центра
  impact(nx, nz, ox, oz, push) {
    const fx = Math.cos(this.heading);
    const fz = -Math.sin(this.heading);
    const rx = Math.sin(this.heading);
    const rz = Math.cos(this.heading);
    // Скорость машины в мире и её составляющая вдоль нормали
    const vx = fx * this.vF + rx * this.vL + this.knock.x;
    const vz = fz * this.vF + rz * this.vL + this.knock.y;
    const vn = vx * nx + vz * nz;
    if (vn < 0) {
      const bounce = 0.25;
      const dvx = -(1 + bounce) * vn * nx;
      const dvz = -(1 + bounce) * vn * nz;
      // Раскладываем изменение скорости обратно в оси машины
      this.vF += dvx * fx + dvz * fz;
      this.vL += dvx * rx + dvz * rz;
      this.hitStrength = Math.max(this.hitStrength, -vn);
      // Трение о стену
      this.vF *= 0.985;
    }
    // Удар смещённой точкой разворачивает машину (рычаг)
    const l2 = ox * ox + oz * oz || 1;
    const turn = ((oz * nx - ox * nz) / l2) * Math.min(push, 0.3);
    this.heading += turn * 1.2;
  }

  updateJump(dt) {
    const onGround = this.mesh.position.y <= this.groundY;
    if (onGround && this.input.isDown('Space')) {
      this.velocityY = this.jumpSpeed;
    }
    if (!onGround || this.velocityY > 0) {
      this.velocityY -= this.gravity * dt;
      this.mesh.position.y += this.velocityY * dt;
      if (this.mesh.position.y <= this.groundY) {
        this.mesh.position.y = this.groundY;
        if (this.velocityY < -2) this.landVel = this.velocityY;
        this.velocityY = 0;
      }
    }
  }
}
