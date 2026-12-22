import * as THREE from 'three';
import { createCyberpunkCar } from './Car.js';
import { bakeSingleMesh } from './Fachwerk.js';
import { GRID, PITCH, isPaved } from './District.js';
import { haloMaterial } from './Lights.js';
import { Suspension } from './Suspension.js';
import { createChristmasVW } from './Bus.js';
import { addRoofSnow, BUS_SNOW, CYBER_SNOW } from './CarSnow.js';
import { createMiniCooper, MINI_SNOW } from './Mini.js';
import { createTaxi, createPolice, createSnowplow, SEDAN_SNOW, PLOW_SNOW } from './Cars80.js';

// Машины-NPC ездят по дорогам района: держатся правой полосы, на перекрёстках
// случайно едут прямо или поворачивают, притормаживают перед другими машинами.
const LANE = 1.5; // смещение полосы от оси дороги
const APPROACH = 3.6; // расстояние от центра перекрёстка до точек входа/выхода
const TURN_RATE = 3.4; // рад/с
const DIRS = [[1, 0], [0, -1], [-1, 0], [0, 1]]; // восток, север, запад, юг (dx, dz)

// [корпус, неон, акцент]
const PALETTES = [
  [0x1a1a2e, 0x00f3ff, 0xff0055],
  [0x3a1030, 0xff2bd6, 0xffd23b],
  [0x10302a, 0x39ff88, 0xff5522],
  [0x2a2a2a, 0xffa200, 0x00c8ff],
  [0x20253f, 0x7a5cff, 0xff3b6b],
];

// Mini Cooper разных раскрасок: [кузов, крыша]
const MINI_PALETTES = [
  [0xd62828, 0xf8f9fa],
  [0x1971c2, 0xf8f9fa],
  [0x2b8a3e, 0xf4eee0],
  [0xfcc419, 0x222222],
  [0x151515, 0xd62828],
  [0xe56fa0, 0xffffff],
];

// Машины из 80-х: такси, полиция, снегоуборщик
const TAXI_COLORS = [0xf5c518, 0xe8a700];
const POLICE_COLORS = [[0x15171c, 0xf4f4f2], [0x1f3f8f, 0xf4f4f2], [0xf4f4f2, 0x1a1a1a]];
const PLOW_COLORS = [0xe8741a, 0xd8c010];

// Бусики VW T1 разных цветов: [низ кузова, верх]
const BUS_PALETTES = [
  [0x1b8a8a, 0xf8f0df],
  [0xe8b923, 0xfafafa],
  [0x2f6fd0, 0xf8f0df],
  [0x2e9b4f, 0xe9f2d8],
  [0xe2702b, 0xf8f0df],
  [0x8a4fc9, 0xf4eefb],
  [0xd9477a, 0xfdf1f4],
];

const inGrid = (i, j) => i >= 0 && i <= GRID && j >= 0 && j <= GRID;
const nodeX = (i) => (i - GRID / 2) * PITCH;

// Точка на правой полосе: центр перекрёстка (i, j) со сдвигом вдоль d на along
function lanePoint(i, j, d, along) {
  const right = [-d[1], d[0]]; // правая сторона по ходу движения
  return {
    x: nodeX(i) + d[0] * along + right[0] * LANE,
    z: nodeX(j) + d[1] * along + right[1] * LANE,
  };
}

// Шаблон NPC-машины: кузов склеен в один меш, колёса — отдельные запечённые меши, чтобы вращаться
function bakeCarTemplate(model, scale, noseX, snowSpec, kind = 'car') {
  const extras = model.userData.extras || [];
  extras.forEach((e) => e.parent && e.parent.remove(e));
  const rigs = model.userData.wheelRigs || [];
  rigs.forEach((r) => r.steer.parent && r.steer.parent.remove(r.steer));
  const group = bakeSingleMesh(model, { glossy: true });
  const wheels = rigs.map((r) => {
    const pos = r.steer.position.clone();
    r.steer.position.set(0, 0, 0);
    return { pos, front: r.front, radius: r.radius, axis: r.axis, sign: r.sign, frameRot: r.frameRot, mesh: bakeSingleMesh(r.steer) };
  });
  return { group, wheels, extras, scale, noseX, snowSpec, kind };
}

export class Traffic {
  constructor(scene, count = 10) {
    this.scene = scene;
    this.time = 0;
    this.hits = []; // события ударов {x, z, strength} — забирает Game (звук, частицы)
    // Шаблон машины на каждую раскраску: геометрия склеена по материалам (5 мешей вместо ~25)
    // Шаблоны: бусики и киберпанк-машинки. Клонируются, геометрия общая.
    this.cars = [];
    this.carTemplates = PALETTES.map(([body, neon, accent]) =>
      bakeCarTemplate(createCyberpunkCar({ bodyColor: body, neonColor: neon, accentColor: accent }), 0.5, 1.3, CYBER_SNOW));
    this.busTemplates = BUS_PALETTES.map(([body, upper]) =>
      bakeCarTemplate(createChristmasVW({ bodyColor: body, upperColor: upper }), 0.55, 1.3, BUS_SNOW));
    this.miniTemplates = MINI_PALETTES.map(([body, roof]) =>
      bakeCarTemplate(createMiniCooper({ bodyColor: body, roofColor: roof }), 0.65, 1.3, MINI_SNOW));
    this.taxiTemplates = TAXI_COLORS.map((c) => bakeCarTemplate(createTaxi({ bodyColor: c }), 0.5, 1.3, SEDAN_SNOW, 'taxi'));
    this.policeTemplates = POLICE_COLORS.map(([c, d]) => bakeCarTemplate(createPolice({ bodyColor: c, doorColor: d }), 0.5, 1.3, SEDAN_SNOW, 'police'));
    this.plowTemplates = PLOW_COLORS.map((c) => bakeCarTemplate(createSnowplow({ bodyColor: c }), 0.5, 1.4, PLOW_SNOW, 'plow'));
    this.puffs = []; // снег из-под отвала снегоуборщиков {x, z, strength} — забирает Game
    this.chaseDist = Infinity; // расстояние до ближайшей полицейской в погоне (для сирены)
    this.players = []; // все игроки {x, z, speed} — за кем гонится полиция, кого пропускают пешеходы
    this.remote = false; // true — машины ведёт другой игрок комнаты (NpcSync)
    this.outbox = []; // удары игрока о чужие NPC {i, a, b} — для ведущего
    this.extra = []; // ещё препятствия {x, z}: машина игрока на стоянке, другие игроки

    for (let i = 0; i < count; i++) this.spawn(i);
  }

  spawn(index) {
    // Случайный участок дороги: от перекрёстка p в направлении d до перекрёстка n
    let p, d, n;
    for (let tries = 0; tries < 500; tries++) {
      p = [Math.floor(Math.random() * (GRID + 1)), Math.floor(Math.random() * (GRID + 1))];
      d = DIRS[Math.floor(Math.random() * 4)];
      n = [p[0] + d[0], p[1] + d[1]];
      if (!inGrid(n[0], n[1])) continue;
      const t = 0.25 + Math.random() * 0.45;
      const start = lanePoint(p[0], p[1], d, t * PITCH);
      // Не ставим рядом с другой машиной и со стартом игрока
      const crowded = this.cars.some((c) => Math.hypot(c.mesh.position.x - start.x, c.mesh.position.z - start.z) < 6);
      if (crowded || Math.hypot(start.x, start.z) < 8) continue;

      const mesh = new THREE.Group();
      // Киберпанк-машинки, бусики и Mini Cooper по очереди, раскраска разная
      const lists = [this.carTemplates, this.busTemplates, this.miniTemplates, this.taxiTemplates, this.policeTemplates, this.plowTemplates];
      const list = lists[index % lists.length];
      const tpl = list[Math.floor(index / lists.length) % list.length];
      const body = tpl.group.clone(true);
      body.scale.setScalar(tpl.scale);
      const suspNode = new THREE.Group();
      suspNode.add(body);
      mesh.add(suspNode);
      // Колёса: узлы руля и вращения, как у машины игрока
      const wheelRoot = new THREE.Group();
      wheelRoot.rotation.y = tpl.wheels.length ? tpl.wheels[0].frameRot : 0;
      body.add(wheelRoot);
      tpl.extras.forEach((e) => body.add(e.clone(true)));
      const wheels = tpl.wheels.map((w) => {
        const steer = new THREE.Group();
        steer.position.copy(w.pos);
        const roll = new THREE.Group();
        roll.add(w.mesh.clone(true));
        steer.add(roll);
        wheelRoot.add(steer);
        return { steer, roll, front: w.front, axis: w.axis, sign: w.sign, k: 1 / (w.radius * tpl.scale) };
      });
      const snow = 0.2 + Math.random() * 0.8;
      const cap = addRoofSnow(body, tpl.snowSpec, snow);
      // Светящиеся «фары» — ореолы спереди (видны ночью)
      const halos = [];
      for (const z of [-0.5, 0.5]) {
        const halo = new THREE.Sprite(haloMaterial);
        halos.push(halo);
        halo.visible = this.halosOn !== false;
        halo.scale.setScalar(1.3);
        halo.position.set(tpl.noseX, 0.35, z);
        mesh.add(halo);
      }
      mesh.position.set(start.x, 0.03, start.z);
      const car = {
        mesh,
        heading: Math.atan2(-d[1], d[0]),
        speed: 0,
        cruise: 3.2 + Math.random() * 2,
        node: n,
        dir: d,
        queue: [{ ...lanePoint(n[0], n[1], d, -APPROACH), turn: false }],
        stuck: 0,
        ignoreUntil: 0,
        knock: new THREE.Vector2(), // толчок от столкновения
        snow,
        cap,
        snowSpec: tpl.snowSpec,
        wheels,
        susp: new Suspension(suspNode, 1),
        prevSpeed: 0,
        halos,
        kind: tpl.kind,
        stopT: 6 + Math.random() * 12,
        stopping: 0,
        puffT: 0,
        steerAng: 0,
        prevHeading: Math.atan2(-d[1], d[0]),
      };
      mesh.rotation.y = car.heading;
      this.ensureRoute(car);
      this.scene.add(mesh);
      this.cars.push(car);
      return;
    }
  }

  // Достраивает маршрут: выбор поворота на следующем перекрёстке
  ensureRoute(car) {
    while (car.queue.length < 3) {
      const [i, j] = car.node;
      const d = car.dir;
      const options = DIRS.filter((o) => !(o[0] === -d[0] && o[1] === -d[1]) && inGrid(i + o[0], j + o[1]));
      const straight = options.find((o) => o[0] === d[0] && o[1] === d[1]);
      const d2 = straight && Math.random() < 0.5 ? straight : options[Math.floor(Math.random() * options.length)];
      car.queue.push({ ...lanePoint(i, j, d2, APPROACH), turn: !straight || d2 !== straight });
      const n2 = [i + d2[0], j + d2[1]];
      car.queue.push({ ...lanePoint(n2[0], n2[1], d2, -APPROACH), turn: false });
      car.node = n2;
      car.dir = d2;
    }
  }

  // Ореолы фар видны только ночью — днём не отправляем спрайты на отрисовку
  setHalos(on) {
    if (this.halosOn === on) return;
    this.halosOn = on;
    for (const c of this.cars) c.halos.forEach((h) => (h.visible = on));
  }

  update(dt, playerPos) {
    this.time += dt;
    this.chaseDist = Infinity;
    if (!this.remote) for (const car of this.cars) this.step(car, dt, playerPos);
    for (const car of this.cars) this.animate(car, dt, playerPos);
    if (!this.remote) this.collideCars();
  }

  // Гонится ли полиция: рядом кто-то из игроков едет слишком быстро
  chasing(car) {
    const m = car.mesh.position;
    return this.players.some((q) => q.speed > 10 && Math.hypot(q.x - m.x, q.z - m.z) < 26);
  }

  // Толчок от машины другого игрока
  bump(car, kx, kz) {
    car.knock.x += kx;
    car.knock.y += kz;
    car.speed *= 0.5;
    car.ignoreUntil = this.time + 0.5;
    car.stuck = 0;
  }

  // Машины вёл другой игрок: строим маршруты заново от их нынешних мест
  adopt() {
    for (const car of this.cars) {
      const p = car.mesh.position;
      const f = [Math.cos(car.heading), -Math.sin(car.heading)];
      const d = DIRS.reduce((a, b) => (b[0] * f[0] + b[1] * f[1] > a[0] * f[0] + a[1] * f[1] ? b : a));
      // Ближайший перекрёсток, до которого ещё ехать; у края карты — тот, где стоим
      const k = (v) => THREE.MathUtils.clamp(Math.round(v / PITCH + GRID / 2), 0, GRID);
      let n = [k(p.x), k(p.z)];
      const ahead = (nodeX(n[0]) - p.x) * d[0] + (nodeX(n[1]) - p.z) * d[1];
      if (ahead < APPROACH && inGrid(n[0] + d[0], n[1] + d[1])) n = [n[0] + d[0], n[1] + d[1]];
      car.node = n;
      car.dir = d;
      const left = (nodeX(n[0]) - p.x) * d[0] + (nodeX(n[1]) - p.z) * d[1];
      car.queue = left > APPROACH + 0.5 ? [{ ...lanePoint(n[0], n[1], d, -APPROACH), turn: false }] : [];
      car.stuck = 0;
      car.knock.set(0, 0);
      this.ensureRoute(car);
    }
  }

  // Столкновения NPC между собой: две окружности на машину, расталкивание и обмен импульсом
  collideCars() {
    const R = 0.55;
    const off = 0.55;
    const cars = this.cars;
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i];
        const b = cars[j];
        const ap = a.mesh.position;
        const bp = b.mesh.position;
        if (Math.abs(ap.x - bp.x) > 3.5 || Math.abs(ap.z - bp.z) > 3.5) continue;
        const af = [Math.cos(a.heading), -Math.sin(a.heading)];
        const bf = [Math.cos(b.heading), -Math.sin(b.heading)];
        for (const ao of [off, -off]) {
          for (const bo of [off, -off]) {
            let dx = ap.x + af[0] * ao - (bp.x + bf[0] * bo);
            let dz = ap.z + af[1] * ao - (bp.z + bf[1] * bo);
            const dist = Math.hypot(dx, dz);
            if (dist >= R * 2) continue;
            if (dist < 1e-4) { dx = 1; dz = 0; } else { dx /= dist; dz /= dist; }
            const push = (R * 2 - Math.max(dist, 1e-4)) * 0.5;
            // Расталкиваем только по дороге
            if (isPaved(ap.x + dx * push, ap.z + dz * push)) { ap.x += dx * push; ap.z += dz * push; }
            if (isPaved(bp.x - dx * push, bp.z - dz * push)) { bp.x -= dx * push; bp.z -= dz * push; }
            const rel = (af[0] * a.speed + a.knock.x - bf[0] * b.speed - b.knock.x) * dx + (af[1] * a.speed + a.knock.y - bf[1] * b.speed - b.knock.y) * dz;
            if (rel < 0) {
              const k = -0.6 * rel; // (1 + e) / 2 при равных массах, e = 0.2
              a.knock.x += dx * k; a.knock.y += dz * k;
              b.knock.x -= dx * k; b.knock.y -= dz * k;
              a.speed *= 0.6; b.speed *= 0.6;
              a.snow = Math.max(0, a.snow - -rel * 0.12);
              b.snow = Math.max(0, b.snow - -rel * 0.12);
              a.ignoreUntil = b.ignoreUntil = this.time + 0.6;
              if (-rel > 1) this.hits.push({ x: (ap.x + bp.x) / 2, z: (ap.z + bp.z) / 2, strength: -rel, npc: true });
            }
          }
        }
      }
    }
  }

  step(car, dt, playerPos) {
    const m = car.mesh;
    let wp = car.queue[0];
    if (Math.hypot(wp.x - m.position.x, wp.z - m.position.z) < 1.2) {
      car.queue.shift();
      this.ensureRoute(car);
      wp = car.queue[0];
    }

    // Руль: плавно поворачиваем к следующей точке маршрута
    const desired = Math.atan2(-(wp.z - m.position.z), wp.x - m.position.x);
    let diff = desired - car.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const maxTurn = TURN_RATE * dt;
    car.heading += THREE.MathUtils.clamp(diff, -maxTurn, maxTurn);

    // Скорость: в повороте медленнее, перед препятствием тормозим
    const fx = Math.cos(car.heading);
    const fz = -Math.sin(car.heading);
    let target = car.cruise * (wp.turn ? 0.6 : 1);
    // Характер машины: такси ловит пассажиров, полиция гонится за лихачом, снегоуборщик ползёт и швыряет снег
    if (car.kind === 'taxi') {
      car.stopT -= dt;
      if (car.stopT < 0 && car.stopping <= 0) car.stopping = 3 + Math.random() * 2;
      if (car.stopping > 0) {
        car.stopping -= dt;
        target = 0;
        if (car.stopping <= 0) car.stopT = 10 + Math.random() * 14;
      } else target *= 1.25;
    } else if (car.kind === 'police') {
      if (this.chasing(car)) target *= 1.6;
    } else if (car.kind === 'plow') {
      target = Math.min(target, 2.2);
    }
    if (this.time > car.ignoreUntil && this.blocked(car, fx, fz, playerPos)) target = 0;

    car.speed += (target - car.speed) * Math.min(1, dt * 4);
    car.stuck = car.speed < 0.15 ? car.stuck + dt : 0;
    if (car.stuck > 2.5) {
      car.ignoreUntil = this.time + 1.5; // разъезд на перекрёстке, чтобы не стоять вечно
      car.stuck = 0;
    }

    let nx = m.position.x + fx * car.speed * dt;
    let nz = m.position.z + fz * car.speed * dt;
    // Толчок от столкновения: быстро затухает, не выталкивает за пределы дорог
    if (car.knock.lengthSq() > 1e-4) {
      const kx = nx + car.knock.x * dt;
      const kz = nz + car.knock.y * dt;
      if (isPaved(kx, kz)) { nx = kx; nz = kz; }
      car.knock.multiplyScalar(Math.exp(-3 * dt));
    }
    m.position.x = nx;
    m.position.z = nz;
  }

  // Внешний вид по положению и скорости: одинаково для своих и полученных по сети машин
  animate(car, dt, playerPos) {
    const m = car.mesh;
    m.rotation.y = car.heading;
    if (car.kind === 'police' && this.chasing(car)) {
      this.chaseDist = Math.min(this.chaseDist, Math.hypot(playerPos.x - m.position.x, playerPos.z - m.position.z));
    } else if (car.kind === 'plow') {
      car.puffT -= dt;
      if (car.speed > 0.8 && car.puffT <= 0) {
        car.puffT = 0.45;
        this.puffs.push({ x: m.position.x + Math.cos(car.heading) * 1.5, z: m.position.z - Math.sin(car.heading) * 1.5, strength: 2 });
      }
    }

    // Подвеска: клевок при торможении/разгоне и крен в повороте (кузов качается на пружинах)
    if (dt > 0) {
      const acc = (car.speed - car.prevSpeed) / dt;
      car.prevSpeed = car.speed;
      const yaw = Math.atan2(Math.sin(car.heading - car.prevHeading), Math.cos(car.heading - car.prevHeading)) / dt;
      car.susp.update(dt, 0, 0, 0, THREE.MathUtils.clamp(acc * 0.012, -0.05, 0.05), THREE.MathUtils.clamp(yaw * car.speed * 0.006, -0.06, 0.06));
    }

    // Колёса: передние поворачиваются по скорости разворота корпуса, все катятся
    if (dt > 0) {
      const dh = Math.atan2(Math.sin(car.heading - car.prevHeading), Math.cos(car.heading - car.prevHeading));
      car.prevHeading = car.heading;
      const want = THREE.MathUtils.clamp(Math.atan((1.6 * (dh / dt)) / Math.max(car.speed, 0.8)), -0.5, 0.5);
      car.steerAng += (want - car.steerAng) * Math.min(1, dt * 8);
      for (const w of car.wheels) {
        if (w.front) w.steer.rotation.y = car.steerAng;
        w.roll.rotation[w.axis] += w.sign * car.speed * dt * w.k;
      }
    }
  }

  // Есть ли препятствие (другая машина или игрок) в узкой зоне впереди
  blocked(car, fx, fz, playerPos) {
    const px = car.mesh.position.x;
    const pz = car.mesh.position.z;
    const check = (ox, oz) => {
      const rx = ox - px;
      const rz = oz - pz;
      const f = rx * fx + rz * fz;
      if (f <= 0 || f > 4.5) return false;
      const lateral = Math.abs(rx * -fz + rz * fx);
      return lateral < 1.3;
    };
    if (check(playerPos.x, playerPos.z) || this.extra.some((e) => check(e.x, e.z))) return true;
    return this.cars.some((o) => o !== car && check(o.mesh.position.x, o.mesh.position.z));
  }

  // Столкновение игрока с NPC: каждая машина — две окружности (перед и зад).
  // Расталкиваем обоих и передаём импульс, NPC после удара притормаживает.
  collidePlayer(player) {
    const R = player.radius;
    const off = player.circleOffset;
    const pf = [Math.cos(player.heading), -Math.sin(player.heading)];
    const pp = player.mesh.position;
    const pvx = pf[0] * player.vF + Math.sin(player.heading) * player.vL;
    const pvz = pf[1] * player.vF + Math.cos(player.heading) * player.vL;
    const share = this.remote ? 1 : 0.55; // чужую NPC двигать нельзя — отходим сами на всё расстояние
    this.cars.forEach((car, index) => {
      const m = car.mesh.position;
      if (Math.abs(m.x - pp.x) > 4 || Math.abs(m.z - pp.z) > 4) return;
      const cf = [Math.cos(car.heading), -Math.sin(car.heading)];
      let hit = false;
      for (const po of [off, -off]) {
        for (const co of [off, -off]) {
          const ax = pp.x + pf[0] * po;
          const az = pp.z + pf[1] * po;
          const bx = m.x + cf[0] * co;
          const bz = m.z + cf[1] * co;
          let dx = ax - bx;
          let dz = az - bz;
          const dist = Math.hypot(dx, dz);
          const min = R * 2;
          if (dist >= min) continue;
          if (dist < 1e-4) { dx = 1; dz = 0; } else { dx /= dist; dz /= dist; }
          const push = min - Math.max(dist, 1e-4);
          pp.x += dx * push * share;
          pp.z += dz * push * share;
          m.x -= dx * push * (1 - share);
          m.z -= dz * push * (1 - share);
          // Относительная скорость вдоль нормали
          const rel = (pvx - cf[0] * car.speed) * dx + (pvz - cf[1] * car.speed) * dz;
          if (rel < 0) {
            const j = -(1 + 0.35) * rel / 2; // массы равны
            player.applyImpulse(dx * j, dz * j);
            if (!this.remote) this.bump(car, -dx * j * 1.2, -dz * j * 1.2);
            else if (j > 0.3 && this.time > car.ignoreUntil) {
              car.ignoreUntil = this.time + 0.15; // не чаще, чем раз в 0.15 с на машину
              this.outbox.push({ i: index, a: -dx * j * 1.2, b: -dz * j * 1.2 });
            }
            car.snow = Math.max(0, car.snow - -rel * 0.12);
            player.snow = Math.max(0, player.snow - -rel * 0.12);
            player.hitStrength = Math.max(player.hitStrength, -rel);
            if (-rel > 1) this.hits.push({ x: (pp.x + m.x) / 2, z: (pp.z + m.z) / 2, strength: -rel, npc: false });
            // Удар в нос/корму разворачивает NPC
            if (!this.remote) car.heading += (-(co) * (dx * -cf[1] + dz * cf[0])) * 0.15;
          }
          hit = true;
        }
      }
      if (hit) car.stuck = 0;
    });
  }
}
