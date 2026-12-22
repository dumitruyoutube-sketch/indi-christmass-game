import * as THREE from 'three';
import { toon } from './Toon.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Пешеходы: низкополигональные люди в зимней одежде гуляют по тротуарам кварталов и переходят
// дорогу на перекрёстках (ждут, если рядом едет машина). Все люди рисуются семью InstancedMesh
// (туловище, шарф/шапка, голова, ноги, руки) — несколько draw call'ов на всех сразу;
// походка — качание ног и рук через матрицы экземпляров. Машина игрока сбивает их с ног.
const BLOCK_PITCH = 20;
const GRID = 4;
const WALK_OFFSET = 6.2; // линия тротуара от центра квартала
const SCALE = 0.55; // человек ≈ 0.95 в мире (бусик ≈ 1.0)

const COATS = [0xc0392b, 0x2e6fb5, 0x2e8b57, 0x6a4c93, 0xe08a1e, 0x37474f, 0xd1478f, 0x8d6e4a, 0xeeeeee];
const HATS = [0xd62828, 0xf4c20d, 0x2b6fd6, 0x2e9b4f, 0x333333, 0x8d6e4a, 0xffffff, 0xff7f50];
const HAIR = [0x2b1d14, 0x5a3a22, 0xc9a063, 0x111111, 0xb5651d, 0x9e9e9e];
const HAT_KINDS = ['beanie', 'beanie', 'santa', 'top', 'fur', 'none', 'none'];
const ACCENT = [0xd62828, 0xf4c20d, 0xffffff, 0x2b6fd6, 0x2e9b4f, 0xff7f50];
const PANTS = [0x263238, 0x3e2f2a, 0x1f3a5f, 0x4a4a4a];
const SKIN = [0xf1c8a5, 0xd9a273, 0xa87450, 0x7a4f35, 0xffdbc4];

function boxAt(w, h, d, x, y, z) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}
const merge = (geos) => {
  const m = mergeGeometries(geos.map((g) => { g.deleteAttribute('uv'); return g; }));
  geos.forEach((g) => g.dispose());
  return m;
};

// Части тела в абсолютных координатах модели (лицом к +Z, рост ≈ 1.7); pivot — точка качания
const PARTS = [
  { key: 'torso', geo: () => merge([boxAt(0.46, 0.62, 0.26, 0, 1.03, 0), boxAt(0.5, 0.1, 0.3, 0, 0.74, 0)]) },
  // Длинное пальто: полы ниже пояса
  { key: 'skirt', geo: () => boxAt(0.52, 0.36, 0.3, 0, 0.56, 0), color: 'coat', show: (L) => L.coatLong },
  // Шарф с хвостом
  { key: 'scarf', geo: () => merge([boxAt(0.5, 0.1, 0.3, 0, 1.36, 0), boxAt(0.1, 0.3, 0.05, 0.1, 1.2, 0.16)]), show: (L) => L.scarf },
  // Шапки: вязаная с помпоном, колпак Санты, цилиндр, ушанка; без шапки — волосы
  { key: 'beanie', geo: () => merge([new THREE.SphereGeometry(0.155, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.57, 0), new THREE.CylinderGeometry(0.16, 0.16, 0.05, 8).translate(0, 1.57, 0)]), color: 'hat', show: (L) => L.hat === 'beanie' },
  { key: 'pom', geo: () => new THREE.SphereGeometry(0.05, 6, 5).translate(0, 1.74, 0), color: 'white', show: (L) => L.hat === 'beanie' },
  { key: 'santa', geo: () => new THREE.ConeGeometry(0.15, 0.32, 8).rotateX(-0.35).translate(0, 1.78, 0), color: 'santa', show: (L) => L.hat === 'santa' },
  { key: 'santaFur', geo: () => merge([new THREE.CylinderGeometry(0.16, 0.16, 0.06, 8).translate(0, 1.62, 0), new THREE.SphereGeometry(0.05, 6, 5).translate(0, 1.93, -0.06)]), color: 'white', show: (L) => L.hat === 'santa' },
  { key: 'top', geo: () => merge([new THREE.CylinderGeometry(0.21, 0.21, 0.03, 10).translate(0, 1.64, 0), new THREE.CylinderGeometry(0.13, 0.13, 0.24, 10).translate(0, 1.76, 0)]), color: 'hatDark', show: (L) => L.hat === 'top' },
  { key: 'fur', geo: () => new THREE.CylinderGeometry(0.2, 0.17, 0.17, 9).translate(0, 1.65, 0), color: 'hat', show: (L) => L.hat === 'fur' },
  { key: 'hair', geo: () => new THREE.SphereGeometry(0.15, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.62).translate(0, 1.56, -0.01), color: 'hair', show: (L) => L.hat === 'none' },
  { key: 'head', geo: () => new THREE.SphereGeometry(0.14, 8, 6).translate(0, 1.54, 0) },
  { key: 'legL', geo: () => merge([boxAt(0.16, 0.72, 0.16, -0.1, 0.36, 0), boxAt(0.18, 0.12, 0.26, -0.1, 0.06, 0.04)]), pivot: [-0.1, 0.72, 0], swing: 1, color: 'pants' },
  { key: 'legR', geo: () => merge([boxAt(0.16, 0.72, 0.16, 0.1, 0.36, 0), boxAt(0.18, 0.12, 0.26, 0.1, 0.06, 0.04)]), pivot: [0.1, 0.72, 0], swing: -1, color: 'pants' },
  { key: 'armL', geo: () => boxAt(0.12, 0.55, 0.14, -0.3, 1.04, 0), pivot: [-0.3, 1.3, 0], swing: -0.8, color: 'coat' },
  { key: 'armR', geo: () => boxAt(0.12, 0.55, 0.14, 0.3, 1.04, 0), pivot: [0.3, 1.3, 0], swing: 0.8, color: 'coat' },
];

PARTS.push(
  { key: 'shovelWood', geo: () => boxAt(0.04, 0.95, 0.04, 0, 1.1 - 0.15, 0.32), pivot: [0, 1.1, 0.32], color: 'wood', show: (L) => L.shovel },
  { key: 'shovelBlade', geo: () => merge([boxAt(0.3, 0.34, 0.03, 0, 1.1 - 0.78, 0.32), boxAt(0.06, 0.12, 0.05, 0, 1.1 - 0.56, 0.32)]), pivot: [0, 1.1, 0.32], color: 'metal', show: (L) => L.shovel },
  // Дед Мороз: борода с усами, пояс с пряжкой, меховая оторочка полы и мешок за спиной
  { key: 'beard', geo: () => merge([boxAt(0.2, 0.2, 0.1, 0, 1.43, 0.09), boxAt(0.26, 0.05, 0.06, 0, 1.51, 0.12)]), color: 'white', show: (L) => L.claus },
  { key: 'belt', geo: () => boxAt(0.5, 0.08, 0.3, 0, 0.88, 0), color: 'dark', show: (L) => L.claus },
  { key: 'buckle', geo: () => boxAt(0.1, 0.09, 0.03, 0, 0.88, 0.16), color: 'gold', show: (L) => L.claus },
  { key: 'trim', geo: () => merge([boxAt(0.54, 0.06, 0.32, 0, 0.39, 0), boxAt(0.05, 0.5, 0.31, 0, 1.0, 0)]), color: 'white', show: (L) => L.claus },
  { key: 'sack', geo: () => merge([boxAt(0.36, 0.42, 0.22, 0, 1.0, -0.26), boxAt(0.2, 0.1, 0.14, 0, 1.26, -0.26)]), color: 'wood', show: (L) => L.claus }
);

const colorOf = { torso: 'coat', scarf: 'scarf', head: 'skin' };
const node = (i, j, sx, sz) => ({ i, j, sx, sz });
const nodePos = (n) => [(n.i - (GRID - 1) / 2) * BLOCK_PITCH + n.sx * WALK_OFFSET, (n.j - (GRID - 1) / 2) * BLOCK_PITCH + n.sz * WALK_OFFSET];
const inGrid = (i, j) => i >= 0 && j >= 0 && i < GRID && j < GRID;

function neighbors(n) {
  const out = [
    { to: node(n.i, n.j, -n.sx, n.sz), cross: false },
    { to: node(n.i, n.j, n.sx, -n.sz), cross: false },
  ];
  if (inGrid(n.i + n.sx, n.j)) out.push({ to: node(n.i + n.sx, n.j, -n.sx, n.sz), cross: true });
  if (inGrid(n.i, n.j + n.sz)) out.push({ to: node(n.i, n.j + n.sz, n.sx, -n.sz), cross: true });
  return out;
}

const STATES = ['walk', 'wait', 'blocked', 'down'];
const packNode = (n) => n.i * 16 + n.j * 4 + (n.sx > 0 ? 2 : 0) + (n.sz > 0 ? 1 : 0);
const unpackNode = (v) => node(Math.min(GRID - 1, v >> 4), (v >> 2) & 3, v & 2 ? 1 : -1, v & 1 ? 1 : -1);
// Внешность и характер зависят только от номера: в мультиплеере у всех одни и те же люди
function indexRng(index) {
  let a = 7919 * (index + 1);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const _m = new THREE.Matrix4();
const _base = new THREE.Matrix4();
const _t = new THREE.Matrix4();
const _r = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qx = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(SCALE, SCALE, SCALE);
const _col = new THREE.Color();
const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);

export class Pedestrians {
  constructor(scene, count = 34) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.hits = [];
    this.time = 0;
    this.people = [];
    this.meshes = PARTS.map((p) => {
      const mesh = new THREE.InstancedMesh(p.geo(), toon(0xffffff), count);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    });
    this.active = count; // сколько людей участвует (настройки графики)
    this.puffs = []; // снег из-под лопаты {x, z, strength} — забирает Game
    this.remote = false; // true — людей ведёт другой игрок комнаты (NpcSync)
    this.shared = false; // в комнате считаем всех людей, даже если рисуем меньше
    this.outbox = []; // сбитые нами чужие пешеходы {i, a} — для ведущего
    this.extra = []; // чужие препятствия {x, z, r}: своя машина на стоянке, другие игроки
    this.drifts = null; // Game подставляет сугробы текущего района
    for (let i = 0; i < count; i++) this.people.push(this.spawn(i, i < 2, i === 2));
  }

  spawn(index, shoveler = false, claus = false) {
    const rng = indexRng(index);
    const pick = (arr) => arr[Math.floor(rng() * arr.length)];
    const from = node(Math.floor(Math.random() * GRID), Math.floor(Math.random() * GRID), Math.random() < 0.5 ? -1 : 1, Math.random() < 0.5 ? -1 : 1);
    const p = {
      colors: { coat: pick(COATS), scarf: pick(ACCENT), hat: pick(HATS), hatDark: pick([0x222222, 0x3b2f2f, 0x1f2a44]), hair: pick(HAIR), pants: pick(PANTS), skin: pick(SKIN), white: 0xffffff, santa: 0xc62828, wood: 0x8c5830, metal: 0xb7c0c9, dark: 0x2a1c14, gold: 0xe3b83a },
      look: { hat: pick(HAT_KINDS), coatLong: rng() < 0.4, scarf: rng() < 0.75, shovel: false },
      digT: 0, digCool: 6 + Math.random() * 20, lift: 0, snowH: 0, sinkInto: 0, depth: 0, depthT: Math.random() * 0.3, lastSgn: 1,
      from, to: null, prev: null, cross: false, t: 0, len: 1,
      speed: 0.8 + rng() * 0.5,
      lateral: (rng() - 0.5) * 0.7,
      heading: 0, phase: Math.random() * 6.28, state: 'walk', timer: 0, down: 0, cool: 0,
      blockT: 0, bypass: 0, bypassCur: 0, dx: 0, dz: 1, blocker: null,
      x: 0, z: 0, scale: 0.92 + rng() * 0.16,
    };
    // (цвета экземпляра выставляются ниже, после настройки роли)
    const setColors = () => PARTS.forEach((part, k) => {
      const c = part.color || colorOf[part.key];
      this.meshes[k].setColorAt(index, _col.setHex(p.colors[c]));
    });
    p.setColors = setColors;
    if (shoveler) {
      // Дворник: оранжевая куртка, ушанка, лопата; копает на тротуарах
      p.shoveler = true;
      p.colors.coat = 0xf07a1a;
      p.colors.hat = 0x5a4632;
      p.look = { hat: 'fur', coatLong: false, scarf: false, shovel: true };
      p.speed = 0.7;
    }
    if (claus) {
      // Дед Мороз: красная шуба до пят, колпак, борода и мешок; шагает неспешно и крупнее всех
      p.claus = true;
      p.colors.coat = 0xc62828;
      p.colors.pants = 0x8e1b1b;
      p.colors.skin = 0xf1c8a5;
      p.look = { hat: 'santa', coatLong: true, scarf: false, shovel: false, claus: true };
      p.speed = 0.75;
      p.scale = 1.12;
    }
    p.setColors();
    this.meshes.forEach((m) => { m.instanceColor.needsUpdate = true; });
    this.chooseNext(p);
    p.t = Math.random() * 0.9;
    this.place(p);
    return p;
  }

  chooseNext(p) {
    const opts = neighbors(p.from).filter((o) => !(p.prev && o.to.i === p.prev.i && o.to.j === p.prev.j && o.to.sx === p.prev.sx && o.to.sz === p.prev.sz));
    const weights = opts.map((o) => (o.cross ? 0.5 : 1));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    let chosen = opts[0];
    for (let i = 0; i < opts.length; i++) { r -= weights[i]; if (r <= 0) { chosen = opts[i]; break; } }
    p.to = chosen.to;
    this.measure(p);
    p.t = 0;
    p.blockT = 0;
    p.bypass = 0;
  }

  // Длина участка и пересекает ли он дорогу
  measure(p) {
    const a = nodePos(p.from);
    const b = nodePos(p.to);
    p.len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    p.cross = p.from.i !== p.to.i || p.from.j !== p.to.j;
  }

  // Положение и курс по текущему отрезку; боковое смещение, чтобы люди не шли строго по одной линии
  place(p, keepHeading = false) {
    const a = nodePos(p.from);
    const b = nodePos(p.to);
    const dx = (b[0] - a[0]) / p.len;
    const dz = (b[1] - a[1]) / p.len;
    p.dx = dx;
    p.dz = dz;
    const off = (p.cross ? 0 : p.lateral * 0.5) + p.bypassCur;
    p.x = a[0] + (b[0] - a[0]) * p.t - dz * off;
    p.z = a[1] + (b[1] - a[1]) * p.t + dx * off;
    if (keepHeading) return;
    const target = Math.atan2(dx, dz);
    let d = target - p.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    p.heading += d * 0.2;
  }

  // Едет ли рядом машина, которая помешает переходу
  crossingBlocked(p, player, traffic) {
    const a = nodePos(p.from);
    const b = nodePos(p.to);
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    const near = (x, z) => Math.hypot(x - mx, z - mz) < 8;
    if (traffic.players.some((q) => near(q.x, q.z) && q.speed > 1.5)) return true;
    return traffic.cars.some((c) => near(c.mesh.position.x, c.mesh.position.z) && c.speed > 0.5);
  }

  // Снимок для сети: участок пути, доля пути, состояние, обход, курс (у лежащего — куда упал), копает ли
  pack(p) {
    const h = p.state === 'down' ? p.fallYaw : p.heading;
    return [packNode(p.from), packNode(p.to), Math.round(p.t * 1000), STATES.indexOf(p.state), Math.round(p.bypassCur * 100),
      Math.round(Math.atan2(Math.sin(h), Math.cos(h)) * 100), p.digT > 0 ? 1 : 0];
  }

  // Принимает снимок; возвращает место и курс для сглаживания
  unpack(p, a, o) {
    p.from = unpackNode(a[o]);
    p.to = unpackNode(a[o + 1]);
    this.measure(p);
    p.t = a[o + 2] / 1000;
    const state = STATES[a[o + 3]] || 'walk';
    const h = a[o + 5] / 100;
    if (!(p.predict > 0)) { // только что сбили сами — ждём, пока об этом узнает ведущий
      if (state === 'down') {
        if (p.state !== 'down') p.down = 0;
        p.fallYaw = h;
      }
      p.state = state;
    }
    p.bypass = p.bypassCur = a[o + 4] / 100;
    p.digT = a[o + 6] ? 1 : 0;
    const keep = [p.x, p.z];
    this.place(p, true);
    const pos = { x: p.x, z: p.z, h: state === 'down' ? p.heading : h };
    [p.x, p.z] = keep;
    return pos;
  }

  // Людей вёл другой игрок: продолжаем их путь сами
  adopt() {
    for (const p of this.people) {
      p.prev = null;
      p.timer = 0.4;
      p.blockT = 0;
      p.predict = 0;
      p.digT = p.digT > 0 ? 4 : 0;
    }
  }

  knockDown(p, yaw) {
    p.state = 'down';
    p.down = 0;
    p.cool = 6;
    p.fallYaw = yaw;
  }

  // Число активных людей: остальные не обновляются и не рисуются
  setActive(n) {
    this.active = Math.max(2, Math.min(this.people.length, n));
    for (const m of this.meshes) m.count = this.active;
  }

  // Стоящие машины — круглые препятствия; едущие не учитываем (их сбивает ударом)
  obstacles(player, traffic) {
    const out = [];
    const add = (m, heading, moving) => {
      if (moving) return;
      const fx = Math.cos(heading);
      const fz = -Math.sin(heading);
      for (const off of [0.75, 0, -0.75]) out.push({ x: m.position.x + fx * off, z: m.position.z + fz * off, r: 0.8 });
    };
    if (player.onFoot) out.push({ x: player.mesh.position.x, z: player.mesh.position.z, r: 0.5 });
    else add(player.mesh, player.heading, Math.hypot(player.vF, player.vL) > 1.2);
    out.push(...this.extra);
    for (const c of traffic.cars) add(c.mesh, c.mesh.rotation.y, c.speed > 0.6);
    return out;
  }

  update(dt, player, traffic) {
    this.time += dt;
    this.hits.length = 0;
    const obstacles = this.obstacles(player, traffic);
    const pp = player.mesh.position;
    const fx = Math.cos(player.heading);
    const fz = -Math.sin(player.heading);
    const speed = player.onFoot ? 0 : Math.hypot(player.vF, player.vL); // пешком людей не сбиваем

    const count = this.shared && !this.remote ? this.people.length : this.active;
    for (let idx = 0; idx < count; idx++) {
      const p = this.people[idx];
      p.cool -= dt;
      if (this.remote) {
        // Место и состояние пришли по сети; здесь только снег под ногами и падение
        p.predict = Math.max(0, (p.predict || 0) - dt);
        if (p.state === 'down') p.down += dt;
        else if (p.state === 'walk') {
          this.snowUnder(p, dt);
          if (p.digT > 0) this.dig(p, dt);
        }
      } else if (p.state === 'down') {
        p.down += dt;
        if (p.down > 4) { p.state = 'walk'; p.down = 0; }
      } else {
        p.bypassCur += (p.bypass - p.bypassCur) * Math.min(1, dt * 2.5);
        const ax = p.x + p.dx * 0.95;
        const az = p.z + p.dz * 0.95;
        const hitObs = p.state === 'wait' ? null : obstacles.find((o) => Math.hypot(ax - o.x, az - o.z) < o.r);
        if (hitObs && p.state === 'walk') {
          p.state = 'blocked';
          p.blockT = 0;
        }
        if (p.state === 'blocked') {
          if (!hitObs) p.state = 'walk';
          else {
            p.blockT += dt;
            this.place(p, true); // боковой обход плавно сдвигает позицию и в ожидании
            const want = Math.atan2(hitObs.x - p.x, hitObs.z - p.z);
            p.heading += Math.atan2(Math.sin(want - p.heading), Math.cos(want - p.heading)) * Math.min(1, dt * 4);
            if (p.blockT > 5) {
              // Машина не уезжает: обходим сбоку, подальше от неё
              const lat = (hitObs.x - p.x) * -p.dz + (hitObs.z - p.z) * p.dx;
              const side = lat > 0 ? -1 : 1;
              p.bypass = THREE.MathUtils.clamp(p.bypassCur + side * (Math.abs(lat) + 1.1), -2.6, 2.6);
              p.state = 'walk';
              p.blockT = 0;
            }
          }
        } else if (p.state === 'wait') {
          p.timer -= dt;
          if (p.timer <= 0) {
            if (this.crossingBlocked(p, player, traffic)) p.timer = 0.4;
            else p.state = 'walk';
          }
        } else {
          // Снег под ногами: глубина обновляется раз в ~0.15 с; в сугробе идут медленнее и проваливаются
          this.snowUnder(p, dt);
          let mul = 1 - 0.55 * Math.min(1, p.sinkInto / 0.3) - 0.2 * Math.min(1, p.snowH / 0.5);
          // Дворник время от времени останавливается копать: идёт медленно и расчищает тротуар перед собой
          if (p.shoveler) {
            p.digCool -= dt;
            if (p.digT <= 0 && p.digCool <= 0 && !p.cross) {
              p.digT = 9 + Math.random() * 6;
              p.digCool = 25 + Math.random() * 20;
            }
            if (p.digT > 0) {
              p.digT -= dt;
              mul = 0.3;
              if (p.cross) p.digT = 0;
              this.dig(p, dt);
            }
          }
          p.t += (p.speed * mul * dt) / p.len;
          if (p.t >= 1) {
            p.prev = p.from;
            p.from = p.to;
            this.chooseNext(p);
            if (p.cross && this.crossingBlocked(p, player, traffic)) { p.state = 'wait'; p.timer = 0.4; }
          }
          this.place(p);
        }
      }
      if (p.state !== 'down') {
        // Удар машины игрока (две окружности)
        if (speed > 1.5 && p.cool <= 0 && idx < this.active) {
          for (const off of [0.55, -0.55]) {
            if (Math.hypot(p.x - (pp.x + fx * off), p.z - (pp.z + fz * off)) < 0.8) {
              this.knockDown(p, Math.atan2(p.x - pp.x, p.z - pp.z)); // падает по ходу удара
              if (this.remote) {
                p.predict = 0.8;
                this.outbox.push({ i: idx, a: p.fallYaw });
              }
              this.hits.push({ x: p.x, z: p.z, strength: speed });
              break;
            }
          }
        }
      }
      this.write(p, idx);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  // Снег под ногами: в рыхлом проваливаемся глубже (по колено), утоптанный держит
  snowUnder(p, dt) {
    if (this.drifts) {
      p.depthT -= dt;
      if (p.depthT <= 0) {
        p.depthT = 0.12;
        const hs = this.drifts.heightAt(p.x, p.z);
        p.snowH = hs.h;
        p.sinkInto = hs.soft * Math.min(hs.h, 0.6) * 0.6;
      }
    }
    p.depth = p.sinkInto;
  }

  // Дворник расчищает тротуар перед собой
  dig(p, dt) {
    if (!this.drifts) return;
    const sx = p.x + p.dx * 0.8;
    const sz = p.z + p.dz * 0.8;
    this.drifts.stamp(sx, sz, 1.0, dt * 5);
    if (Math.random() < Math.min(1, dt * 4)) this.puffs.push({ x: sx, z: sz, strength: 1.3 });
  }

  write(p, idx) {
    const down = p.state === 'down';
    const blocked = p.state === 'blocked';
    const walking = p.state === 'walk';
    if (walking) p.phase += 0.016 * p.speed * 9;
    const swing = walking ? Math.sin(p.phase) * 0.7 * (1 + p.sinkInto * 1.6) : 0;
    // Шаг: нога давит снег, каждый проход уплотняет его сильнее
    if (walking) {
      const sgn = Math.sin(p.phase) > 0 ? 1 : -1;
      if (sgn !== p.lastSgn) {
        p.lastSgn = sgn;
        if (this.drifts && p.snowH > 0.04) {
          const lat = 0.11 * sgn;
          this.drifts.stamp(p.x - p.dz * lat, p.z + p.dx * lat, 0.2, 0.04 + 0.5 * p.sinkInto);
        }
      }
    }
    // Высота ног: вылезаем на сугроб и проваливаемся по мягкости снега, плавно
    p.lift += (p.snowH - p.sinkInto - p.lift) * 0.18;
    const dig = p.digT > 0 && walking;
    const bob = (walking ? Math.abs(Math.sin(p.phase)) * 0.04 * (1 + p.sinkInto * 3) : 0) + p.lift;
    const fall = down ? -Math.min(1, p.down / 0.35) * (Math.PI / 2 - 0.1) : 0;
    const yaw = down ? p.fallYaw : p.heading;
    // Человек падает назад относительно направления удара: разворачиваем лицом к машине
    _q.setFromAxisAngle(AY, down ? yaw + Math.PI : yaw);
    _qx.setFromAxisAngle(AX, fall);
    _q.multiply(_qx);
    const s = SCALE * p.scale;
    _s.set(s, s, s);
    _base.compose(_v.set(p.x, bob, p.z), _q, _s);
    PARTS.forEach((part, k) => {
      if (part.show && !part.show(p.look)) {
        _m.makeScale(0, 0, 0);
        this.meshes[k].setMatrixAt(idx, _m);
        return;
      }
      if (part.pivot) {
        let wave = blocked && part.key.startsWith('arm') ? -2.5 + Math.sin(this.time * 10 + (part.swing > 0 ? 0 : 1.6)) * 0.4 : null;
        if (p.look.shovel && !down && !blocked) {
          // Лопата в руках: при копании взмахи вперёд-назад, иначе несёт наперевес
          const swingA = dig ? Math.sin(this.time * 4.5 + p.phase) * 0.5 : swing * 0.12;
          if (part.key.startsWith('shovel')) wave = -0.85 + swingA;
          else if (part.key.startsWith('arm')) wave = -1.0 + swingA * 0.5;
        }
        const a = wave !== null ? wave : down ? 0.3 * part.swing : swing * part.swing;
        _t.makeTranslation(part.pivot[0], part.pivot[1], part.pivot[2]);
        _r.makeRotationX(a);
        _m.copy(_base).multiply(_t).multiply(_r);
        _t.makeTranslation(-part.pivot[0], -part.pivot[1], -part.pivot[2]);
        _m.multiply(_t);
      } else {
        _m.copy(_base);
      }
      this.meshes[k].setMatrixAt(idx, _m);
    });
  }
}

// Одиночная модель человека (для каталога): те же части, что у пешеходов города.
// colors: {coat, scarf, hat, hair, pants, skin}; look: {hat: beanie|santa|top|fur|none, coatLong, scarf};
// stride — размах шага в радианах (0 — стоит)
export function createPedestrian(colors = {}, stride = 0.5, look = {}) {
  const c = { coat: COATS[0], scarf: ACCENT[0], hat: HATS[0], hatDark: 0x222222, hair: HAIR[0], pants: PANTS[0], skin: SKIN[0], white: 0xffffff, santa: 0xc62828, wood: 0x8c5830, metal: 0xb7c0c9, dark: 0x2a1c14, gold: 0xe3b83a, ...colors };
  const L = { hat: 'beanie', coatLong: false, scarf: true, ...look };
  const group = new THREE.Group();
  for (const part of PARTS) {
    if (part.show && !part.show(L)) continue;
    const mesh = new THREE.Mesh(part.geo(), toon(c[part.color || colorOf[part.key]]));
    if (part.pivot) {
      const [px, py, pz] = part.pivot;
      mesh.geometry.translate(-px, -py, -pz);
      mesh.position.set(px, py, pz);
      mesh.rotation.x = stride * (part.swing || 0);
      mesh.userData = { limb: true, key: part.key, swing: part.swing || 0 }; // для анимации (Avatar)
      // С лопатой: руки держат её перед собой, dig (-0.5..0.5) — фаза взмаха
      if (L.shovel) {
        const dig = L.dig || 0;
        if (part.key.startsWith('shovel')) mesh.rotation.x = -0.85 + dig;
        else if (part.key.startsWith('arm')) mesh.rotation.x = -1.0 + dig * 0.5;
      }
    }
    mesh.castShadow = true;
    group.add(mesh);
  }
  group.scale.setScalar(SCALE);
  const holder = new THREE.Group();
  holder.add(group);
  return holder;
}
