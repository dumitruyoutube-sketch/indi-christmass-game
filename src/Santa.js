import * as THREE from 'three';
import { toon } from './Toon.js';
import { mergeByMaterial } from './Fachwerk.js';
import { headlightMaterial, taillightMaterial } from './Bus.js';
import { Snow } from './Snow.js';

// Санта на санях: красные сани, мешок подарков и упряжка оленей (первый — с красным носом).
// Нос вдоль +X. Модель собирается целиком, оленьи ноги качаются в userData.animate(t).
export function createSantaSleigh(options = {}) {
  const o = { pairs: 3, sleighColor: 0xc62828, sack: true, ...options };
  const mats = {
    red: toon(o.sleighColor),
    gold: toon(0xe3b83a),
    dark: toon(0x2a1c14),
    brown: toon(0x8a5a35),
    fur: toon(0xc9a27a),
    white: toon(0xffffff),
    skin: toon(0xf1c8a5),
    suit: toon(0xd62828),
    sack: toon(0x7a5230),
    rope: toon(0x3a2a1c),
    antler: toon(0xd9c9a0),
    giftA: toon(0x2b8a3e),
    giftB: toon(0x1971c2),
    giftC: toon(0xfcc419),
  };
  const root = new THREE.Group();
  const box = (w, h, d, x, y, z, mat, rz = 0, ry = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.set(0, ry, rz);
    root.add(m);
    return m;
  };

  // Сани: днище, борта, высокая спинка, загнутый нос, полозья
  box(1.9, 0.12, 0.95, 0, 0.42, 0, mats.red);
  for (const z of [-0.5, 0.5]) {
    box(1.9, 0.42, 0.08, 0, 0.66, z, mats.red);
    box(2.0, 0.06, 0.1, 0, 0.88, z, mats.gold); // золотая кромка
    box(2.4, 0.07, 0.07, 0.05, 0.12, z * 0.8, mats.gold); // полоз
    box(0.55, 0.07, 0.07, 1.3, 0.24, z * 0.8, mats.gold, 0.7); // загнутый нос полоза
    for (const x of [-0.6, 0.6]) box(0.06, 0.3, 0.06, x, 0.26, z * 0.8, mats.gold);
  }
  box(0.1, 0.85, 1.0, -0.95, 0.86, 0, mats.red);
  box(0.1, 0.12, 1.1, -0.95, 1.3, 0, mats.gold);
  box(0.1, 0.55, 1.0, 0.98, 0.7, 0, mats.red, -0.35);

  // Санта: костюм, голова, борода, шапка с помпоном, руки с вожжами
  box(0.5, 0.62, 0.5, -0.1, 0.88, 0, mats.suit);
  box(0.52, 0.08, 0.52, -0.1, 0.6, 0, mats.dark); // пояс
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), mats.skin);
  head.position.set(-0.05, 1.38, 0);
  root.add(head);
  box(0.12, 0.28, 0.34, 0.1, 1.22, 0, mats.white); // борода
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.46, 8), mats.suit);
  hat.position.set(-0.12, 1.72, 0);
  hat.rotation.z = 0.4;
  root.add(hat);
  const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.09, 8), mats.white);
  trim.position.set(-0.05, 1.54, 0);
  root.add(trim);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), mats.white);
  pom.position.set(-0.33, 1.9, 0);
  root.add(pom);
  for (const z of [-0.3, 0.3]) box(0.5, 0.12, 0.12, 0.22, 0.98, z, mats.suit, -0.2);

  // Мешок с подарками позади
  if (o.sack) {
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), mats.sack);
    sack.scale.set(1, 1.1, 1.2);
    sack.position.set(-0.55, 0.85, 0);
    root.add(sack);
    box(0.3, 0.3, 0.3, -0.5, 1.28, 0.2, mats.giftA, 0, 0.3);
    box(0.26, 0.26, 0.26, -0.7, 1.22, -0.2, mats.giftB, 0, -0.4);
    box(0.22, 0.22, 0.22, -0.42, 1.4, -0.12, mats.giftC, 0, 0.8);
  }

  // Упряжка: пары оленей, вожжи тянутся к саням
  const legPairs = [];
  const bobbers = [];
  const startX = 2.5;
  const step = 1.6;
  for (let i = 0; i < o.pairs; i++) {
    const x = startX + i * step;
    for (const z of [-0.4, 0.4]) {
      const deer = new THREE.Group();
      deer.position.set(x, 0, z);
      const part = (w, h, d, px, py, pz, mat, rz = 0) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        m.position.set(px, py, pz);
        m.rotation.z = rz;
        deer.add(m);
      };
      part(1.0, 0.45, 0.4, 0, 0.95, 0, mats.brown); // туловище
      part(0.25, 0.5, 0.25, 0.55, 1.2, 0, mats.brown, -0.5); // шея
      part(0.38, 0.26, 0.24, 0.85, 1.42, 0, mats.fur); // морда
      part(0.12, 0.12, 0.4, -0.55, 1.05, 0, mats.white); // хвост
      for (const az of [-0.08, 0.08]) {
        part(0.05, 0.4, 0.05, 0.72, 1.7, az * 2, mats.antler, 0.3);
        part(0.05, 0.25, 0.05, 0.8, 1.9, az * 3, mats.antler, -0.4);
      }
      // нос: у вожака красный и светится
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), i === o.pairs - 1 && z < 0 ? taillightMaterial : mats.dark);
      nose.position.set(1.06, 1.42, 0);
      deer.add(nose);
      root.add(deer);
      bobbers.push(deer);
      // ноги отдельными парами (качаются в противофазе)
      for (const [lx, phase] of [[0.38, 0], [-0.38, Math.PI]]) {
        const g = new THREE.Group();
        g.position.set(x + lx, 0.75, z);
        for (const dz of [-0.1, 0.1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.75, 0.1), mats.brown);
          leg.position.set(0, -0.375, dz);
          g.add(leg);
        }
        legPairs.push({ group: g, phase: phase + i * 0.7 + (z > 0 ? 0.35 : 0) });
      }
    }
    // Постромки между парами и к саням
    const prev = i === 0 ? 1.0 : startX + (i - 1) * step + 0.5;
    const len = x - 0.3 - prev;
    for (const z of [-0.4, 0.4]) box(len, 0.04, 0.04, (prev + x - 0.3) / 2, 0.92, z, mats.rope);
  }

  // Статика склеена по материалам; ноги и олени — отдельно (анимация)
  const legs = legPairs.map((l) => l.group);
  const merged = mergeByMaterial(root);
  const out = new THREE.Group();
  out.add(merged);
  legs.forEach((g) => out.add(g));
  // олени (группы) уже склеены в merged — анимируем покачиванием всей упряжки + ногами
  out.userData.animate = (t) => {
    legPairs.forEach((l) => { l.group.rotation.z = Math.sin(t * 9 + l.phase) * 0.7; });
    merged.position.y = Math.sin(t * 4.5) * 0.06;
    legs.forEach((g) => { g.position.y = 0.75 + Math.sin(t * 4.5) * 0.06; });
  };
  out.userData.animate(0);
  return out;
}

// Пролёты Санты над районом: раз в 40–70 с сани со звоном бубенцов пересекают небо,
// за ними тянется золотая пыльца, по дороге падают подарки.
const ALTITUDE = 30;
const SPEED = 15;
const RANGE = 120; // начальное расстояние от центра, м
const TRAIL = 140;
const SCALE = 1.5;

export class Santa {
  constructor(scene, game) {
    this.game = game;
    this.group = new THREE.Group();
    this.sleigh = createSantaSleigh({ pairs: 3 });
    this.sleigh.scale.setScalar(SCALE);
    this.group.add(this.sleigh);
    // Золотое свечение вокруг упряжки (ночью ярче)
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: Snow.flakeTexture(), color: 0xffd36a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.glow.scale.setScalar(9);
    this.glow.position.set(3 * SCALE, 1.2, 0);
    this.group.add(this.glow);
    this.group.visible = false;
    scene.add(this.group);

    // Шлейф пыльцы: кольцевой буфер частиц
    this.tpos = new Float32Array(TRAIL * 3);
    this.tlife = new Float32Array(TRAIL);
    this.tvel = new Float32Array(TRAIL * 3);
    for (let i = 0; i < TRAIL; i++) this.tpos[i * 3 + 1] = -100;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.tpos, 3));
    this.trail = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffd866, size: 0.9, map: Snow.flakeTexture(), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.trail.frustumCulled = false;
    scene.add(this.trail);
    this.tnext = 0;

    this.gifts = []; // падающие и лежащие подарки
    this.remote = false; // true — Санту ведёт другой игрок комнаты (NpcSync)
    this.taken = new Set(); // номера уже подобранных подарков: запоздалый снимок не должен их вернуть
    this.giftGeo = new THREE.BoxGeometry(0.5, 0.4, 0.5);
    this.giftMats = [0x2b8a3e, 0x1971c2, 0xfcc419, 0xd62839, 0x8a4fc9].map((c) => toon(c));
    this.ribbon = toon(0xffffff);

    this.active = false;
    this.timer = 7 + Math.random() * 5; // первый пролёт скоро после старта
    this.time = 0;
    this.pos = new THREE.Vector3();
    this.dir = new THREE.Vector3(1, 0, 0);
    this.s = 0;
    this.len = 1;
    this.giftTimer = 0;
  }

  // Запуск нового пролёта: случайное направление через район со смещением от центра
  launch(center) {
    if (this.game.net.online) center = { x: 0, z: 0 }; // в комнате — над центром района, а не над одним игроком
    const a = Math.random() * Math.PI * 2;
    const off = (Math.random() - 0.5) * 60;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    this.fly(center.x - dx * RANGE - dz * off, center.z - dz * RANGE + dx * off, a, 0);
  }

  fly(x, z, angle, s) {
    this.start = new THREE.Vector3(x, 0, z);
    this.angle = angle;
    this.dir.set(Math.cos(angle), 0, Math.sin(angle));
    this.len = RANGE * 2;
    this.s = s;
    this.active = true;
    this.group.visible = true;
    this.giftTimer = 1.5;
    this.game.missions && this.game.missions.toast('🎅 Санта летит над районом!');
  }

  // Снимок для сети: пролёт [x, z, угол, путь] (пусто — не летит) и подарки по 6 чисел
  pack() {
    const s = this.active ? [this.start.x * 10, this.start.z * 10, this.angle * 1000, this.s * 10].map(Math.round) : [];
    const g = [];
    for (const f of this.gifts) {
      if (g.length < 6 * 40) g.push(f.id, ...[f.x * 100, f.z * 100, f.y0 * 100, f.look, f.age * 10].map(Math.round));
    }
    return { s, g };
  }

  unpack({ s, g }) {
    if (!s.length) {
      this.active = false;
      this.group.visible = false;
    } else {
      const [x, z, a, way] = [s[0] / 10, s[1] / 10, s[2] / 1000, s[3] / 10];
      const same = this.active && Math.hypot(this.start.x - x, this.start.z - z) < 1;
      if (!same && way < RANGE * 2 - 10) this.fly(x, z, a, way);
      else if (same) this.s += (way - this.s) * (Math.abs(way - this.s) > 15 ? 1 : 0.1);
    }
    const seen = new Set();
    for (let i = 0; i < g.length; i += 6) {
      const id = g[i];
      seen.add(id);
      if (this.taken.has(id) || this.gifts.some((f) => f.id === id)) continue;
      this.addGift({ id, x: g[i + 1] / 100, z: g[i + 2] / 100, y0: g[i + 3] / 100, look: g[i + 4], age: g[i + 5] / 10 });
    }
    for (let i = this.gifts.length - 1; i >= 0; i--) if (!seen.has(this.gifts[i].id)) this.removeGift(i);
  }

  // Ведущий сменился: летим дальше сами
  adopt() {
    this.timer = 10 + Math.random() * 30;
    this.giftTimer = 1;
  }

  // Подарок достался игроку (в комнате это решает сервер: кто первый)
  giveGift(id, mine) {
    this.taken.add(id);
    const i = this.gifts.findIndex((f) => f.id === id);
    if (i < 0) return;
    const p = this.gifts[i].mesh.position;
    if (mine) {
      this.game.missions.bonusGift(this.gifts[i].look & 1 ? 'time' : 'score');
      this.game.audio.chime();
    }
    this.game.splash.impactPuff(p.x, p.z, 2);
    this.removeGift(i);
  }

  removeGift(i) {
    this.game.scene.remove(this.gifts[i].mesh);
    this.gifts[i].glow.material.dispose();
    this.gifts.splice(i, 1);
  }

  update(dt, playerPos) {
    this.time += dt;
    this.updateGifts(dt);
    this.updateTrail(dt);
    if (!this.active) {
      if (this.remote) return;
      this.timer -= dt;
      if (this.timer <= 0) this.launch(playerPos);
      return;
    }
    this.s += SPEED * dt;
    if (this.s >= this.len) {
      this.active = false;
      this.group.visible = false;
      this.timer = 40 + Math.random() * 30;
      return;
    }
    // Позиция: по прямой, высота и боковое покачивание волной
    const wob = Math.sin(this.s * 0.06);
    const vy = Math.cos(this.s * 0.09) * 2.6 * 0.09 * SPEED;
    this.pos.set(
      this.start.x + this.dir.x * this.s - this.dir.z * wob * 6,
      ALTITUDE + Math.sin(this.s * 0.09) * 2.6,
      this.start.z + this.dir.z * this.s + this.dir.x * wob * 6
    );
    this.group.position.copy(this.pos);
    this.group.rotation.y = Math.atan2(-this.dir.z, this.dir.x);
    this.group.rotation.z = THREE.MathUtils.clamp(vy / SPEED, -0.3, 0.3);
    this.group.rotation.x = Math.cos(this.s * 0.06) * 0.12; // крен на поворотах волны
    this.sleigh.userData.animate(this.time);
    this.glow.material.opacity = 0.35 + 0.35 * this.game.dayNight.night;

    // Звон бубенцов: громче, когда Санта рядом
    const d = Math.hypot(this.pos.x - playerPos.x, this.pos.z - playerPos.z);
    this.jingle = (this.jingle || 0) - dt;
    if (this.jingle <= 0 && d < 110) {
      this.jingle = 0.16 + Math.random() * 0.14;
      this.game.audio.jingle(Math.max(0.02, 0.1 * (1 - d / 110)));
    }

    // Пыльца за санями
    this.tnext -= dt;
    while (this.tnext <= 0) {
      this.tnext += 0.02;
      this.emit();
    }

    // Подарки сыплются, пока Санта над районом
    if (this.remote) return;
    this.giftTimer -= dt;
    if (this.giftTimer <= 0 && (this.game.net.online ? Math.hypot(this.pos.x, this.pos.z) < 50 : d < 90)) {
      this.giftTimer = 1.8 + Math.random() * 2.2;
      this.dropGift();
    }
  }

  emit() {
    const i = (this.ti = ((this.ti || 0) + 1) % TRAIL);
    const back = new THREE.Vector3(-1, 0, 0).applyEuler(this.group.rotation).multiplyScalar(2.2);
    this.tpos[i * 3] = this.pos.x + back.x + (Math.random() - 0.5) * 1.2;
    this.tpos[i * 3 + 1] = this.pos.y + 1.2 + (Math.random() - 0.5) * 1.2;
    this.tpos[i * 3 + 2] = this.pos.z + back.z + (Math.random() - 0.5) * 1.2;
    this.tvel[i * 3] = (Math.random() - 0.5) * 0.8;
    this.tvel[i * 3 + 1] = -0.8 - Math.random() * 1.2;
    this.tvel[i * 3 + 2] = (Math.random() - 0.5) * 0.8;
    this.tlife[i] = 2.2 + Math.random();
  }

  updateTrail(dt) {
    let any = false;
    for (let i = 0; i < TRAIL; i++) {
      if (this.tlife[i] <= 0) continue;
      this.tlife[i] -= dt;
      any = true;
      if (this.tlife[i] <= 0) { this.tpos[i * 3 + 1] = -100; continue; }
      this.tpos[i * 3] += this.tvel[i * 3] * dt;
      this.tpos[i * 3 + 1] += this.tvel[i * 3 + 1] * dt;
      this.tpos[i * 3 + 2] += this.tvel[i * 3 + 2] * dt;
    }
    if (any || this.trailDirty) this.trail.geometry.attributes.position.needsUpdate = true;
    this.trailDirty = any;
  }

  dropGift() {
    this.addGift({
      id: Math.floor(Math.random() * 1e9),
      x: this.pos.x + (Math.random() - 0.5) * 3,
      z: this.pos.z + (Math.random() - 0.5) * 3,
      y0: this.pos.y - 1,
      look: Math.floor(Math.random() * this.giftMats.length) * 2 + (Math.random() < 0.3 ? 1 : 0), // цвет × 2 + «время»
      age: 0,
    });
  }

  // age — сколько секунд назад сброшен: вошедший в комнату видит подарок там, где он уже есть
  addGift({ id, x, z, y0, look, age }) {
    const mesh = new THREE.Mesh(this.giftGeo, this.giftMats[(look >> 1) % this.giftMats.length]);
    const fall = Math.sqrt(Math.max(0, y0 - 0.35) / 4.9); // время падения
    const landed = age >= fall;
    mesh.position.set(x, landed ? 0.3 : y0 - 4.9 * age * age, z);
    mesh.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    mesh.castShadow = true;
    this.game.scene.add(mesh);
    // Свечение: золотое — очки, голубое — секунды к таймеру заказа
    const kind = look & 1 ? 'time' : 'score';
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: Snow.flakeTexture(), color: kind === 'time' ? 0x6fd0ff : 0xffd24a, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(2.4);
    glow.position.y = 0.4;
    mesh.add(glow);
    this.gifts.push({ id, x, z, y0, look, age, mesh, glow, vy: -9.8 * Math.min(age, fall), spin: new THREE.Vector3(Math.random() * 3, Math.random() * 3, Math.random() * 3), landed, life: landed ? age - fall : 0 });
    if (landed) mesh.rotation.x = mesh.rotation.z = 0;
  }

  updateGifts(dt) {
    for (let i = this.gifts.length - 1; i >= 0; i--) {
      const g = this.gifts[i];
      g.age += dt;
      if (!g.landed) {
        g.vy -= 9.8 * dt;
        g.mesh.position.y += g.vy * dt;
        g.mesh.rotation.x += g.spin.x * dt;
        g.mesh.rotation.y += g.spin.y * dt;
        if (g.mesh.position.y <= 0.35) {
          g.landed = true;
          g.mesh.position.y = 0.3;
          g.mesh.rotation.set(0, g.mesh.rotation.y, 0);
          this.game.splash.impactPuff(g.mesh.position.x, g.mesh.position.z, 3);
          const d = Math.hypot(g.mesh.position.x - this.game.player.mesh.position.x, g.mesh.position.z - this.game.player.mesh.position.z);
          if (d < 40) this.game.audio.splash(0.5 * (1 - d / 40));
        }
      } else {
        g.life += dt;
        // подарок покачивается и светится ~30 с (последние 6 с мигает), потом заметается
        g.mesh.position.y = 0.3 + Math.sin(g.life * 3) * 0.08 - Math.max(0, g.life - 30) * 0.15;
        g.mesh.rotation.y += dt * 1.2;
        g.glow.material.opacity = g.life > 24 ? (Math.floor(g.life * 5) % 2 ? 0.15 : 0.8) : 0.8;
        // подбор: подъехать к подарку почти вплотную
        const pp = this.game.player.mesh.position;
        if (g.life < 30 && Math.hypot(g.mesh.position.x - pp.x, g.mesh.position.z - pp.z) < 2.6 && pp.y < 1.5) {
          if (!this.game.net.online) { this.giveGift(g.id, true); continue; }
          // В комнате спрашиваем сервер, он отдаёт подарок первому
          if (!(g.asked > this.time)) {
            g.asked = this.time + 1.5;
            this.game.net.send({ t: 'gift', i: g.id });
          }
        }
        if (g.life > 33) this.removeGift(i);
      }
    }
  }
}

// Олень Рудольф: отдельная модель для каталога. Нос вдоль +X, красный светящийся нос.
export function createRudolph(options = {}) {
  const o = { fur: 0x8a5a35, antlers: true, nose: true, scarf: true, ...options };
  const mats = {
    fur: toon(o.fur),
    light: toon(0xc9a27a),
    white: toon(0xffffff),
    dark: toon(0x2a1c14),
    antler: toon(0xd9c9a0),
    scarf: toon(0xd62828),
    eye: toon(0x111111),
  };
  const g = new THREE.Group();
  const part = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    g.add(m);
    return m;
  };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  part(B(1.0, 0.45, 0.4), mats.fur, 0, 0.95, 0); // туловище
  part(B(0.4, 0.22, 0.3), mats.light, -0.05, 0.8, 0); // светлое брюшко
  part(B(0.25, 0.5, 0.25), mats.fur, 0.55, 1.2, 0, 0, 0, -0.5); // шея
  part(B(0.38, 0.26, 0.24), mats.light, 0.85, 1.42, 0); // морда
  part(B(0.2, 0.24, 0.26), mats.fur, 0.68, 1.52, 0); // лоб
  part(B(0.12, 0.12, 0.4), mats.white, -0.55, 1.05, 0); // хвост
  for (const z of [-0.12, 0.12]) {
    part(B(0.07, 0.07, 0.03), mats.eye, 0.94, 1.5, z * 1.45); // глаза
    part(B(0.12, 0.2, 0.06), mats.fur, 0.62, 1.66, z * 1.6, 0.5 * Math.sign(z), 0, 0.2); // уши
    if (o.antlers) {
      part(B(0.05, 0.4, 0.05), mats.antler, 0.7, 1.82, z * 1.2, 0, 0, 0.3);
      part(B(0.05, 0.25, 0.05), mats.antler, 0.8, 2.02, z * 1.9, 0, 0, -0.4);
      part(B(0.05, 0.2, 0.05), mats.antler, 0.58, 1.95, z * 1.6, 0, 0, 0.5);
    }
  }
  if (o.scarf) part(B(0.22, 0.14, 0.34), mats.scarf, 0.42, 1.2, 0);
  // ноги
  for (const x of [-0.38, 0.38]) {
    for (const z of [-0.14, 0.14]) {
      part(B(0.1, 0.75, 0.1), mats.fur, x, 0.375, z);
      part(B(0.12, 0.08, 0.12), mats.dark, x, 0.04, z); // копыто
    }
  }
  if (o.nose) {
    part(new THREE.SphereGeometry(0.09, 8, 6), taillightMaterial, 1.06, 1.42, 0);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: Snow.flakeTexture(), color: 0xff3030, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(0.9);
    halo.position.set(1.06, 1.42, 0);
    g.add(halo);
  }
  return g;
}
