import * as THREE from 'three';

// Общие NPC в комнате: машины, пешеходы, Санта с подарками, снеговики. Их считает один игрок — ведущий (его назначает сервер),
// остальные получают снимки ~10 раз в секунду и рисуют их плавно. Удары своей машины о NPC
// гость отправляет ведущему. Если ведущий вышел или свернул вкладку, счёт подхватывает другой.
const SEND_EVERY = 0.1; // с
const DELAY = 0.2; // задержка показа, чтобы всегда было между чем сглаживать
const CAR = 4; // чисел на машину: x, z, курс, скорость (×100)
const PED = 7; // чисел на пешехода — см. Pedestrians.pack

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const i100 = (v) => Math.round(v * 100);

export class NpcSync {
  constructor(game) {
    this.game = game;
    this.time = 0;
    this.sendT = 0;
    this.buffer = [];
    this.remote = false; // true — NPC ведёт другой игрок
  }

  setRemote(on) {
    if (this.remote === on) return;
    const { traffic, pedestrians, santa } = this.game;
    this.remote = traffic.remote = pedestrians.remote = santa.remote = on;
    this.buffer.length = 0;
    traffic.outbox.length = pedestrians.outbox.length = 0;
    if (!on) {
      // Перехватываем управление: продолжаем с тех мест, где NPC сейчас видны
      traffic.adopt();
      pedestrians.adopt();
      santa.adopt();
    }
  }

  snapshot() {
    const { traffic, pedestrians } = this.game;
    const c = [];
    for (const car of traffic.cars) c.push(i100(car.mesh.position.x), i100(car.mesh.position.z), i100(wrap(car.heading)), i100(car.speed));
    const p = [];
    for (const pe of pedestrians.people) p.push(...pedestrians.pack(pe));
    return { t: 'npc', c, p, z: { ...this.game.santa.pack(), w: this.game.snowmen.pack() } };
  }

  receive(m) {
    if (!this.remote) return;
    const { pedestrians, santa, snowmen } = this.game;
    santa.unpack(m.z);
    snowmen.unpack(m.z.w);
    const people = pedestrians.people.slice(0, Math.floor(m.p.length / PED));
    const pos = people.map((pe, i) => pedestrians.unpack(pe, m.p, i * PED));
    // Снимки уходят ровно раз в SEND_EVERY, а приходят с разбросом: держим ровный шаг, медленно подстраиваясь
    const last = this.buffer[this.buffer.length - 1];
    const due = last ? last.at + SEND_EVERY : this.time;
    const at = Math.abs(this.time - due) > 0.2 ? this.time : due + (this.time - due) * 0.3;
    this.buffer.push({ at, c: m.c, pos });
    if (this.buffer.length > 12) this.buffer.shift();
  }

  // Удар гостя, пришедший ведущему
  hit(m) {
    if (this.remote) return;
    const { traffic, pedestrians } = this.game;
    if (m.k === 'car' && traffic.cars[m.i]) traffic.bump(traffic.cars[m.i], m.a, m.b);
    else if (m.k === 'ped' && pedestrians.people[m.i]) pedestrians.knockDown(pedestrians.people[m.i], m.a);
  }

  // Перед обновлением NPC: гость расставляет их по снимкам
  before(dt) {
    this.time += dt;
    const buf = this.buffer;
    if (!this.remote || !buf.length) return;
    const t = this.time - DELAY;
    while (buf.length > 1 && buf[1].at <= t) buf.shift();
    const a = buf[0];
    const b = buf[1] || a;
    const k = b === a ? 0 : THREE.MathUtils.clamp((t - a.at) / (b.at - a.at), 0, 1);
    const mix = (x0, z0, h0, x1, z1, h1) => {
      const q = Math.hypot(x1 - x0, z1 - z0) > 5 ? 1 : k; // прыжок не растягиваем
      return [x0 + (x1 - x0) * q, z0 + (z1 - z0) * q, h0 + wrap(h1 - h0) * q];
    };
    this.game.traffic.cars.forEach((car, i) => {
      const o = i * CAR;
      if (o + CAR > a.c.length || o + CAR > b.c.length) return;
      const [x, z, h] = mix(a.c[o] / 100, a.c[o + 1] / 100, a.c[o + 2] / 100, b.c[o] / 100, b.c[o + 1] / 100, b.c[o + 2] / 100);
      car.mesh.position.x = x;
      car.mesh.position.z = z;
      car.heading = h;
      car.speed = (a.c[o + 3] + (b.c[o + 3] - a.c[o + 3]) * k) / 100;
    });
    this.game.pedestrians.people.forEach((pe, i) => {
      const p0 = a.pos[i];
      const p1 = b.pos[i];
      if (p0 && p1) [pe.x, pe.z, pe.heading] = mix(p0.x, p0.z, p0.h, p1.x, p1.z, p1.h);
    });
  }

  // После обновления NPC: ведущий шлёт снимок, гость — свои удары
  after(dt, net) {
    const { traffic, pedestrians, snowmen } = this.game;
    // Сбитый снеговик разлетается у всех сразу, без посредника
    if (net.online) for (const h of snowmen.outbox) net.send({ t: 'snow', ...h });
    snowmen.outbox.length = 0;
    if (this.remote) {
      for (const h of traffic.outbox) net.send({ t: 'hit', k: 'car', ...h });
      for (const h of pedestrians.outbox) net.send({ t: 'hit', k: 'ped', ...h, b: 0 });
      traffic.outbox.length = pedestrians.outbox.length = 0;
      return;
    }
    this.sendT -= dt;
    if (!net.online || !net.remotes.size || this.sendT > 0) return;
    this.sendT = Math.max(0, this.sendT + SEND_EVERY);
    net.send(this.snapshot());
  }
}
