import * as THREE from 'three';
import { toon } from './Toon.js';
import { bakeSingleMesh } from './Fachwerk.js';

// Сбиваемые снеговики. Стоящий снеговик — один запечённый меш и круг для столкновений.
// Если машина едет быстрее SMASH_SPEED — он разваливается на три снежных кома, шляпу и нос:
// куски летят, катятся, отскакивают от машины и зданий, а через время снеговик
// вырастает на прежнем месте заново.
const SMASH_SPEED = 2.0;
const BODY_R = 0.75; // радиус стоящего снеговика для столкновений
const RESPAWN_AFTER = 14; // секунд
const PIECE_LIFE = 10; // сколько куски лежат до исчезновения
const GRAVITY = 22;

// Куски: [радиус, высота центра, прыжок вверх]
const BALLS = [[0.7, 0.7, 2], [0.5, 1.75, 3.5], [0.36, 2.55, 5]];

export class Snowmen {
  constructor(scene, spots, createSnowman) {
    this.scene = scene;
    this.remote = false; // true — когда вырасти заново, решает другой игрок комнаты (NpcSync)
    this.outbox = []; // сбитые нами {i, a, b} — остальным игрокам
    this.players = []; // все игроки {x, z}: не вырастаем у них под ногами
    this.events = []; // удары {x, z, strength} для эффектов и звука
    this.items = [];
    this.group = new THREE.Group();
    scene.add(this.group);

    const ballGeo = [0.7, 0.5, 0.36].map((r) => new THREE.SphereGeometry(r, 8, 6));
    const snowMat = toon(0xffffff);

    for (const s of spots) {
      const body = bakeSingleMesh(createSnowman());
      body.position.set(s.x, 0, s.z);
      body.rotation.y = s.rot;
      this.group.add(body);

      // Куски создаём заранее и прячем
      const pieces = BALLS.map(([r], i) => {
        const m = new THREE.Mesh(ballGeo[i], snowMat);
        m.castShadow = true;
        m.visible = false;
        this.group.add(m);
        return { mesh: m, r, pos: new THREE.Vector3(), vel: new THREE.Vector3(), roll: true };
      });
      // Шляпа (цилиндр + поля) и нос — тоже отдельные куски
      const hat = new THREE.Group();
      const dark = toon(0x222222);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.4, 8), dark);
      top.position.y = 0.2;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 8), dark);
      hat.add(top, brim);
      hat.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      hat.visible = false;
      this.group.add(hat);
      pieces.push({ mesh: hat, r: 0.3, pos: new THREE.Vector3(), vel: new THREE.Vector3(), roll: false, hat: true });
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.4, 5), toon(0xff8c1a));
      nose.visible = false;
      this.group.add(nose);
      pieces.push({ mesh: nose, r: 0.12, pos: new THREE.Vector3(), vel: new THREE.Vector3(), roll: false, hat: true });

      this.items.push({ spot: s, body, pieces, state: 'standing', timer: 0, scale: 1 });
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }

  // Круги машины игрока: два (перед и зад)
  static carCircles(player) {
    const fx = Math.cos(player.heading);
    const fz = -Math.sin(player.heading);
    const p = player.mesh.position;
    const o = player.circleOffset;
    return [[p.x + fx * o, p.z + fz * o], [p.x - fx * o, p.z - fz * o]];
  }

  update(dt, player, colliders) {
    const circles = Snowmen.carCircles(player);
    const pf = [Math.cos(player.heading), -Math.sin(player.heading)];
    const pr = [Math.sin(player.heading), Math.cos(player.heading)];
    const vx = pf[0] * player.vF + pr[0] * player.vL;
    const vz = pf[1] * player.vF + pr[1] * player.vL;
    const speed = Math.hypot(player.vF, player.vL);
    const R = player.radius;

    for (const it of this.items) {
      if (it.state === 'standing') {
        for (const [cx, cz] of circles) {
          const dx = it.spot.x - cx;
          const dz = it.spot.z - cz;
          const dist = Math.hypot(dx, dz);
          if (dist >= BODY_R + R) continue;
          if (speed > (player.onFoot ? 4 : SMASH_SPEED)) {
            const [a, b] = [Math.round(vx * 100) / 100, Math.round(vz * 100) / 100]; // как придёт по сети
            this.smash(it, a, b, speed);
            this.outbox.push({ i: this.items.indexOf(it), a, b });
            player.vF *= 0.9;
            player.vL *= 0.9;
          } else {
            // Тихо подъехали — снеговик стоит как стена
            const n = dist > 1e-4 ? [dx / dist, dz / dist] : [1, 0];
            const push = BODY_R + R - dist;
            player.mesh.position.x -= n[0] * push;
            player.mesh.position.z -= n[1] * push;
            player.vF *= 0.7;
          }
          break;
        }
        // Анимация появления
        if (it.scale < 1) {
          it.scale = Math.min(1, it.scale + dt * 2.5);
          it.body.scale.setScalar(Math.max(0.01, it.scale));
        }
      } else {
        this.updatePieces(it, dt, circles, vx, vz, player, colliders);
        it.timer += dt;
        if (it.timer > RESPAWN_AFTER && !this.remote) {
          if (this.players.every((q) => Math.hypot(it.spot.x - q.x, it.spot.z - q.z) > 3)) this.respawn(it); // не вырастаем на машине
        }
      }
    }
  }

  // Снеговика сбил другой игрок
  smashRemote(i, vx, vz) {
    const it = this.items[i];
    if (it && it.state === 'standing') this.smash(it, vx, vz, Math.hypot(vx, vz), true);
  }

  // Снимок для сети: сбитые снеговики и давно ли (×10 с)
  pack() {
    const w = [];
    this.items.forEach((it, i) => { if (it.state !== 'standing') w.push(i, Math.min(9999, Math.round(it.timer * 10))); });
    return w;
  }

  unpack(w) {
    const down = new Map();
    for (let i = 0; i < w.length; i += 2) down.set(w[i], w[i + 1] / 10);
    this.items.forEach((it, i) => {
      if (it.state === 'standing' && down.has(i)) {
        // Сбили до нашего входа: просто нет на месте
        it.state = 'smashed';
        it.timer = down.get(i);
        it.body.visible = false;
      } else if (it.state !== 'standing' && !down.has(i) && it.timer > 2) this.respawn(it); // 2 с — пока о нашем ударе узнает ведущий
    });
  }

  smash(it, vx, vz, speed, remote = false) {
    it.state = 'smashed';
    it.timer = 0;
    it.body.visible = false;
    const { x, z } = it.spot;
    this.events.push({ x, z, strength: speed, remote });
    // Разлёт зависит только от удара — у всех игроков куски летят одинаково
    let seed = Math.round(vx * 10) * 73 + Math.round(vz * 10) * 179 + Math.round(x * 7 + z * 13);
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return Math.abs(seed) / 233280;
    };
    const jitter = () => (rnd() - 0.5) * 3;
    it.pieces.forEach((p, i) => {
      const y = i < 3 ? BALLS[i][1] : i === 3 ? 3.0 : 2.55;
      p.pos.set(x, y, z);
      const up = i < 3 ? BALLS[i][2] : i === 3 ? 6 : 5;
      p.vel.set(vx * 0.95 + jitter(), up + rnd() * 2, vz * 0.95 + jitter());
      p.mesh.visible = true;
      p.mesh.scale.setScalar(1);
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    });
  }

  respawn(it) {
    it.state = 'standing';
    it.scale = 0.01;
    it.body.scale.setScalar(0.01);
    it.body.visible = true;
    it.pieces.forEach((p) => (p.mesh.visible = false));
  }

  updatePieces(it, dt, circles, cvx, cvz, player, colliders) {
    const fade = Math.min(1, Math.max(0, (RESPAWN_AFTER - it.timer) / 2)); // перед исчезновением сжимаются
    for (const p of it.pieces) {
      if (!p.mesh.visible) continue;
      p.vel.y -= GRAVITY * dt;
      p.pos.addScaledVector(p.vel, dt);
      const floor = p.hat ? 0.05 : p.r;
      if (p.pos.y < floor) {
        p.pos.y = floor;
        if (p.vel.y < -1.5) p.vel.y = -p.vel.y * 0.3;
        else p.vel.y = 0;
      }
      const onGround = p.pos.y <= floor + 0.02;
      if (onGround) {
        const k = Math.exp(-(p.hat ? 6 : 1.4) * dt); // шляпа не катится — тормозит быстро
        p.vel.x *= k;
        p.vel.z *= k;
      }

      // Здания и препятствия: отражаем горизонтальную скорость
      for (const c of colliders) {
        const nx = THREE.MathUtils.clamp(p.pos.x, c.minX, c.maxX);
        const nz = THREE.MathUtils.clamp(p.pos.z, c.minZ, c.maxZ);
        let dx = p.pos.x - nx;
        let dz = p.pos.z - nz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= p.r * p.r || d2 < 1e-8) continue;
        const d = Math.sqrt(d2);
        dx /= d; dz /= d;
        p.pos.x += dx * (p.r - d);
        p.pos.z += dz * (p.r - d);
        const vn = p.vel.x * dx + p.vel.z * dz;
        if (vn < 0) {
          p.vel.x -= 1.5 * vn * dx;
          p.vel.z -= 1.5 * vn * dz;
        }
      }

      // Машина игрока толкает куски
      for (const [cx, cz] of circles) {
        let dx = p.pos.x - cx;
        let dz = p.pos.z - cz;
        const d = Math.hypot(dx, dz);
        const min = p.r + player.radius;
        if (d >= min || p.pos.y > p.r + 0.8) continue;
        if (d < 1e-4) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
        p.pos.x += dx * (min - d);
        p.pos.z += dz * (min - d);
        const rel = (p.vel.x - cvx) * dx + (p.vel.z - cvz) * dz;
        if (rel < 0) {
          p.vel.x -= 1.4 * rel * dx;
          p.vel.z -= 1.4 * rel * dz;
          if (p.vel.y < 1) p.vel.y += 1.5;
          if (!p.hat && p.r > 0.4) { player.vF *= 0.985; }
        }
      }

      p.mesh.position.copy(p.pos);
      if (p.roll) {
        // Катится: вращение вокруг оси, перпендикулярной скорости
        const s = Math.hypot(p.vel.x, p.vel.z);
        if (s > 0.05) p.mesh.rotateOnWorldAxis(new THREE.Vector3(p.vel.z, 0, -p.vel.x).normalize(), (s * dt) / p.r);
      }
      if (it.timer > RESPAWN_AFTER - 2) p.mesh.scale.setScalar(Math.max(0.01, fade));
    }
  }
}
