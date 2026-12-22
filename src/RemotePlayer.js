import * as THREE from 'three';
import { Avatar, POSE } from './Characters.js';
import { PLAYER_CARS } from './Player.js';
import { addRoofSnow } from './CarSnow.js';

// Другой игрок комнаты: человечек, его машина и табличка с именем. Состояния приходят ~15 раз в
// секунду; рисуем с небольшой задержкой между двумя соседними, поэтому движение плавное.
const DELAY = 0.13; // с
const COLORS = ['#ff6b6b', '#4dd4ac', '#ffd166', '#6ea8ff', '#c792ea', '#ff9f43', '#7bed9f', '#f78fb3', '#70a1ff', '#eccc68', '#a29bfe', '#fd79a8'];

export const slotColor = (slot) => COLORS[slot % COLORS.length];

const lerp = (a, b, t) => a + (b - a) * t;
const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

function makeLabel(name, color) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 56;
  const ctx = c.getContext('2d');
  ctx.font = '600 30px system-ui, sans-serif';
  const w = Math.min(248, ctx.measureText(name).width + 28);
  ctx.fillStyle = 'rgba(10,16,30,0.65)';
  ctx.beginPath();
  ctx.roundRect((256 - w) / 2, 4, w, 48, 14);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 128, 29, 230);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
  sprite.scale.set(1.6, 0.35, 1);
  return sprite;
}

export class RemotePlayer {
  constructor(scene, info) {
    this.scene = scene;
    this.id = info.id;
    this.name = info.name;
    this.score = info.score;
    this.color = slotColor(info.slot);
    this.avatar = new Avatar(info.look);
    this.label = makeLabel(info.name, this.color);
    this.car = new THREE.Group();
    this.carKind = null;
    this.buffer = [];
    this.time = 0;
    this.ready = false; // состояние ещё не пришло — не показываем
    this.x = this.z = 0;
    this.avatar.group.visible = this.car.visible = this.label.visible = false;
    scene.add(this.avatar.group, this.car, this.label);
    if (info.s) this.push(info.s);
  }

  push(s) {
    // После тишины (игрок стоял) начинаем движение из последней точки, а не растягиваем его на всю паузу
    const last = this.buffer[this.buffer.length - 1];
    if (last && this.time - last.at > 0.3) this.buffer.push({ at: this.time - 0.07, s: last.s });
    this.buffer.push({ at: this.time, s });
    if (this.buffer.length > 40) this.buffer.shift();
  }

  setCar(kind) {
    this.dropCar();
    const def = PLAYER_CARS[kind];
    const model = def.create();
    model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.car.add(model);
    addRoofSnow(this.car, def.snow, 0.5);
    this.car.scale.setScalar(def.scale);
    this.model = model;
    this.carKind = kind;
  }

  // У снежной шапки геометрия общая для всех машин — освобождаем только модель
  dropCar() {
    if (this.model) this.model.traverse((o) => o.geometry && o.geometry.dispose());
    this.car.clear();
    this.model = null;
  }

  update(dt) {
    this.time += dt;
    const buf = this.buffer;
    if (!buf.length) return;
    const t = this.time - DELAY;
    while (buf.length > 1 && buf[1].at <= t) buf.shift();
    const a = buf[0];
    const b = buf[1] || a;
    const k = b === a ? 0 : THREE.MathUtils.clamp((t - a.at) / (b.at - a.at), 0, 1);
    const A = a.s;
    const B = b.s;
    // Телепорт (новый район, посадка) не растягиваем
    const at = (i) => {
      const far = Math.hypot(B[i] - A[i], B[i + 2] - A[i + 2]) > 6;
      const q = far ? 1 : k;
      return [lerp(A[i], B[i], q), lerp(A[i + 1], B[i + 1], q), lerp(A[i + 2], B[i + 2], q), lerpAngle(A[i + 3], B[i + 3], q), lerp(A[i + 4], B[i + 4], q)];
    };
    const driving = B[0] === 1;
    const [x, y, z, h, v] = at(2);
    const [cx, cy, cz, ch, cv] = at(8);

    if (B[1] !== this.carKind) this.setCar(B[1]);
    this.ready = true;
    this.driving = driving;
    this.car.visible = this.label.visible = true;
    this.car.position.set(cx, cy, cz);
    this.car.rotation.y = ch;
    this.carState = { x: cx, z: cz, heading: ch, vx: Math.cos(ch) * cv, vz: -Math.sin(ch) * cv };
    for (const r of this.model.userData.wheelRigs || []) {
      if (r.front) r.steer.rotation.y = B[13] * 0.5;
      r.roll.rotation[r.axis] += (r.sign * cv * dt) / (r.radius * this.car.scale.x);
    }

    this.avatar.group.visible = !driving;
    if (!driving) {
      this.avatar.group.position.set(x, y, z);
      this.avatar.group.rotation.y = h + Math.PI / 2;
      this.avatar.update(dt, v, [POSE.WALK, POSE.AIR, POSE.DOWN][B[7]] ?? POSE.WALK);
    }
    this.x = driving ? cx : x;
    this.z = driving ? cz : z;
    this.label.position.set(this.x, (driving ? cy + 1.75 : y + 1.4), this.z);
  }

  dispose() {
    this.avatar.dispose();
    this.dropCar();
    this.scene.remove(this.car, this.label);
    this.label.material.map.dispose();
    this.label.material.dispose();
  }
}
