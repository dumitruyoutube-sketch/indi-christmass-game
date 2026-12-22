import * as THREE from 'three';
import { createPedestrian } from './Pedestrians.js';

// Человечки, за которых можно играть: внешность из тех же частей, что у пешеходов города.
export const CHARACTERS = [
  { id: 'anya', name: 'Аня', colors: { coat: 0xd1478f, scarf: 0xffffff, hat: 0xff7f50, pants: 0x3e2f2a, skin: 0xffdbc4 }, look: { hat: 'beanie', coatLong: true, scarf: true } },
  { id: 'boris', name: 'Борис', colors: { coat: 0x2e6fb5, scarf: 0xf4c20d, hat: 0x8d6e4a, pants: 0x263238, skin: 0xf1c8a5 }, look: { hat: 'fur', scarf: true } },
  { id: 'max', name: 'Макс', colors: { coat: 0x2e8b57, scarf: 0xd62828, hat: 0xf4c20d, pants: 0x1f3a5f, skin: 0xa87450 }, look: { hat: 'beanie', scarf: true } },
  { id: 'mia', name: 'Мия', colors: { coat: 0xe08a1e, scarf: 0x2b6fd6, hair: 0x5a3a22, pants: 0x4a4a4a, skin: 0xd9a273 }, look: { hat: 'none', scarf: true } },
  { id: 'gent', name: 'Джентльмен', colors: { coat: 0x37474f, scarf: 0xffffff, hatDark: 0x222222, pants: 0x263238, skin: 0xf1c8a5 }, look: { hat: 'top', coatLong: true, scarf: true } },
  { id: 'elf', name: 'Эльф', colors: { coat: 0x2e9b4f, scarf: 0xd62828, santa: 0x2e9b4f, pants: 0xb3261e, skin: 0xffdbc4 }, look: { hat: 'santa', scarf: true }, scale: 0.88 },
  { id: 'snow', name: 'Снегурочка', colors: { coat: 0x7ec8f2, scarf: 0xffffff, hat: 0xffffff, pants: 0xeeeeee, skin: 0xffdbc4 }, look: { hat: 'fur', coatLong: true, scarf: true } },
  { id: 'claus', name: 'Дед Мороз', colors: { coat: 0xc62828, pants: 0x8e1b1b, skin: 0xf1c8a5 }, look: { hat: 'santa', coatLong: true, scarf: false, claus: true }, scale: 1.12 },
  { id: 'janitor', name: 'Дворник', colors: { coat: 0xf07a1a, hat: 0x5a4632, pants: 0x263238, skin: 0xf1c8a5 }, look: { hat: 'fur', scarf: false, shovel: true } },
];

export const characterOf = (id) => CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];

// Выбор игрока {id, coat} хранится в браузере
export function loadLook() {
  let v = null;
  try { v = JSON.parse(localStorage.getItem('playerLook')); } catch (e) { /* нет хранилища или мусор */ }
  const c = characterOf(v && v.id);
  return { id: c.id, coat: v && v.id === c.id && Number.isInteger(v.coat) ? v.coat : c.colors.coat };
}

export function saveLook(look) {
  try { localStorage.setItem('playerLook', JSON.stringify(look)); } catch (e) { /* нет хранилища */ }
}

function build(look) {
  const c = characterOf(look.id);
  const model = createPedestrian({ ...c.colors, coat: look.coat ?? c.colors.coat }, 0, c.look);
  model.scale.setScalar(c.scale || 1);
  return model;
}

const freeGeometry = (o) => o.traverse((m) => m.geometry && m.geometry.dispose());

export const POSE = { WALK: 0, AIR: 1, DOWN: 2 };

// Анимированный человечек: group ставится в точку на земле, rotation.y = курс + 90° (лицо у модели по +Z)
export class Avatar {
  constructor(look) {
    this.group = new THREE.Group();
    this.phase = 0;
    this.amp = 0; // размах шага, плавно следует за скоростью
    this.fall = 0; // 0 — стоит, 1 — лежит
    this.waveT = 0;
    this.time = 0;
    this.setLook(look);
  }

  setLook(look) {
    if (this.model) {
      this.group.remove(this.model);
      freeGeometry(this.model);
    }
    this.look = { ...look };
    this.shovel = !!characterOf(look.id).look.shovel;
    this.model = build(look);
    this.group.add(this.model);
    this.limbs = [];
    this.model.traverse((o) => { if (o.userData.limb) this.limbs.push(o); });
  }

  wave() {
    this.waveT = 1.6;
  }

  update(dt, speed, pose = POSE.WALK) {
    this.time += dt;
    this.waveT = Math.max(0, this.waveT - dt);
    const v = Math.abs(speed);
    this.phase += dt * (v < 0.1 ? 0 : 5 + v * 2.2) * Math.sign(speed);
    const want = pose === POSE.WALK ? Math.min(1, v * 0.28) : 0;
    this.amp += (want - this.amp) * Math.min(1, dt * 12);
    this.fall += ((pose === POSE.DOWN ? 1 : 0) - this.fall) * Math.min(1, dt * 9);
    const swing = Math.sin(this.phase) * this.amp;
    for (const m of this.limbs) {
      const { key, swing: k } = m.userData;
      let a = swing * k;
      if (pose === POSE.AIR) a = key.startsWith('leg') ? 0.5 * k : -1.1;
      if (this.shovel && key.startsWith('shovel')) a = -0.85 + swing * 0.12;
      else if (this.shovel && key.startsWith('arm')) a = -1 + swing * 0.12;
      if (this.waveT > 0 && key === 'armR') a = -2.7 + Math.sin(this.time * 12) * 0.35;
      m.rotation.x = a;
    }
    this.model.rotation.x = -this.fall * (Math.PI / 2 - 0.1);
    this.model.position.y = Math.abs(Math.sin(this.phase)) * 0.04 * this.amp + this.fall * 0.08;
  }

  dispose() {
    freeGeometry(this.model);
    this.group.removeFromParent();
  }
}

// Портреты для экрана выбора. Рисуем рендерером самой игры в угол её canvas и сразу копируем:
// второй рендерер брать нельзя — материалы и геометрия общие, и они привязаны к одному контексту WebGL
export function drawPortraits(r, canvases, coat = {}) {
  const w = canvases[0].width;
  const h = canvases[0].height;
  const src = r.domElement;
  const ratio = r.getPixelRatio();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x26324d);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.position.set(1, 2, 2);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8899bb, 1.4), sun);
  const cam = new THREE.PerspectiveCamera(22, w / h, 0.1, 20);
  cam.position.set(0, 0.75, 3);
  cam.lookAt(0, 0.55, 0);
  r.setViewport(0, 0, w / ratio, h / ratio);
  r.setScissor(0, 0, w / ratio, h / ratio);
  r.setScissorTest(true);
  CHARACTERS.forEach((c, i) => {
    const a = new Avatar({ id: c.id, coat: coat[c.id] ?? c.colors.coat });
    a.group.rotation.y = 0.45;
    scene.add(a.group);
    r.render(scene, cam);
    canvases[i].getContext('2d').drawImage(src, 0, src.height - h, w, h, 0, 0, w, h);
    a.dispose();
  });
  r.setScissorTest(false);
  r.setViewport(0, 0, src.width / ratio, src.height / ratio);
}
