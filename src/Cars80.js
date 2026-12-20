import * as THREE from 'three';
import { toon, glossy } from './Toon.js';
import { headlightMaterial, taillightMaterial } from './Bus.js';
import { createWheelRig } from './Wheels.js';

// Машины из 80-х: угловатые американские седаны и пикап. Нос вдоль +X, ось колёс — Z (как у киберпанк-машинки).
//  • такси: жёлтый седан с шашечками и фонарём на крыше
//  • полиция: чёрно-белый седан с мигалкой
//  • снегоуборщик: оранжевый пикап с отвалом спереди и проблесковым маяком
// Мигающие огни — отдельные узлы group.userData.extras с общими материалами (их переключает updateCarLights).
export const SEDAN_SNOW = { x: -0.35, y: 1.59, hx: 1.05, hz: 0.78, h: 0.08 };
export const PLOW_SNOW = { x: 0.35, y: 1.97, hx: 0.7, hz: 0.88, h: 0.08 };

export const lightRed = new THREE.MeshBasicMaterial({ color: 0xff2020 });
export const lightBlue = new THREE.MeshBasicMaterial({ color: 0x2a6bff });
export const lightAmber = new THREE.MeshBasicMaterial({ color: 0xffa000 });

// Мигалки: красно-синяя вспышка полиции (~4 Гц) и янтарный маяк снегоуборщика (~2 Гц)
export function updateCarLights(time) {
  const flip = Math.floor(time * 8) % 2 === 0;
  lightRed.color.setHex(flip ? 0xff2020 : 0x330808);
  lightBlue.color.setHex(flip ? 0x0a1840 : 0x2f78ff);
  lightAmber.color.setHex(Math.floor(time * 4) % 2 === 0 ? 0xffb020 : 0x4a3000);
}

function parts() {
  return {
    chrome: toon(0xdce4ec),
    glass: toon(0x22313f),
    tire: toon(0x1b1e22),
    black: toon(0x15171c),
    white: toon(0xf4f4f2),
    grey: toon(0x4a4f57),
    snow: toon(0xeef4fa),
    gold: toon(0xe3b83a),
  };
}

// Помощник: добавляет бокс в группу
function adder(group) {
  return (w, h, d, x, y, z, mat, rotY = 0, rotZ = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rotY) m.rotation.y = rotY;
    if (rotZ) m.rotation.z = rotZ;
    group.add(m);
    return m;
  };
}

function addWheels(car, mats, radius, positions, hubColor = 0xc8ccd2) {
  const rigs = [];
  const hub = toon(hubColor);
  for (const [x, z] of positions) {
    const g = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.26, 12).rotateX(Math.PI / 2), mats.tire);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, 0.28, 10).rotateX(Math.PI / 2), hub);
    g.add(tire, cap);
    const rig = createWheelRig(g, radius, x > 0, 'z');
    rig.steer.position.set(x, radius, z);
    car.add(rig.steer);
    rigs.push(rig);
  }
  car.userData.wheelRigs = rigs;
}

// Общий кузов 80-х: низкий длинный седан с прямоугольной кабиной
function buildSedan(bodyMat, roofMat, mats, withBumperSnow) {
  const car = new THREE.Group();
  const box = adder(car);
  // Нижний кузов и капот/багажник
  box(4.6, 0.62, 1.86, 0, 0.67, 0, bodyMat);
  box(1.3, 0.1, 1.8, 1.55, 1.03, 0, bodyMat);
  box(1.0, 0.1, 1.8, -1.8, 1.03, 0, bodyMat);
  // Кабина: стёкла со стойками и крыша
  box(2.2, 0.5, 1.6, -0.35, 1.3, 0, mats.glass);
  for (const x of [0.74, -0.35, -1.44]) box(0.12, 0.54, 1.68, x, 1.3, 0, bodyMat);
  for (const z of [-0.82, 0.82]) box(2.3, 0.54, 0.06, -0.35, 1.3, z, bodyMat);
  box(2.34, 0.08, 1.7, -0.35, 1.58, 0, roofMat);
  // Бамперы, решётка, фары, фонари
  for (const x of [2.34, -2.34]) box(0.16, 0.2, 1.98, x, 0.42, 0, mats.chrome);
  box(0.06, 0.2, 0.72, 2.31, 0.8, 0, mats.black);
  box(0.07, 0.04, 0.74, 2.32, 0.8, 0, mats.chrome);
  for (const z of [-0.66, 0.66]) {
    box(0.06, 0.2, 0.38, 2.31, 0.8, z, headlightMaterial);
    box(0.06, 0.18, 0.5, -2.31, 0.82, z * 0.95, taillightMaterial);
  }
  // Боковые зеркала
  for (const z of [-1.0, 1.0]) box(0.12, 0.1, 0.16, 0.55, 1.18, z, mats.black);
  if (withBumperSnow) box(0.18, 0.04, 1.96, 2.34, 0.53, 0, mats.snow);
  addWheels(car, mats, 0.34, [[1.45, -0.92], [1.45, 0.92], [-1.45, -0.92], [-1.45, 0.92]]);
  return car;
}

export function createTaxi(options = {}) {
  const o = { bodyColor: 0xf5c518, hasSnow: true, ...options };
  const mats = parts();
  const body = glossy(o.bodyColor);
  const car = buildSedan(body, body, mats, o.hasSnow);
  const box = adder(car);
  // Шашечки по бортам
  for (const z of [-0.94, 0.94]) {
    for (let i = 0; i < 11; i++) {
      if (i % 2 === 0) box(0.2, 0.1, 0.02, -2.0 + i * 0.4, 0.78, z, mats.black);
    }
  }
  // Фонарь «TAXI» на крыше
  box(0.5, 0.2, 0.9, -0.35, 1.74, 0, mats.white);
  box(0.52, 0.05, 0.92, -0.35, 1.67, 0, mats.black);
  box(0.4, 0.06, 0.6, -0.35, 1.76, 0, mats.black);
  return car;
}

export function createPolice(options = {}) {
  const o = { bodyColor: 0x15171c, doorColor: 0xf4f4f2, hasSnow: true, ...options };
  const mats = parts();
  const body = glossy(o.bodyColor);
  const car = buildSedan(body, body, mats, o.hasSnow);
  const box = adder(car);
  // Белые двери и значок
  const door = glossy(o.doorColor);
  for (const z of [-0.94, 0.94]) {
    box(1.7, 0.5, 0.03, -0.1, 0.7, z, door);
    box(0.22, 0.22, 0.04, 0.35, 0.72, z * 1.012, mats.gold);
  }
  box(0.9, 0.04, 1.7, -1.8, 1.09, 0, door); // крышка багажника
  // Мигалка на крыше (отдельные узлы: цвета переключаются)
  const bar = new THREE.Group();
  const bb = adder(bar);
  bb(0.34, 0.08, 1.2, -0.35, 1.67, 0, mats.black);
  bb(0.28, 0.16, 0.5, -0.35, 1.77, -0.3, lightRed);
  bb(0.28, 0.16, 0.5, -0.35, 1.77, 0.3, lightBlue);
  car.add(bar);
  car.userData.extras = [bar];
  return car;
}

export function createSnowplow(options = {}) {
  const o = { bodyColor: 0xe8741a, bladeColor: 0xf2c200, hasSnow: true, ...options };
  const mats = parts();
  const body = glossy(o.bodyColor);
  const car = new THREE.Group();
  const box = adder(car);
  // Рама, капот, кабина
  box(4.6, 0.4, 1.9, 0, 0.72, 0, mats.grey);
  box(1.3, 0.55, 1.86, 1.5, 1.2, 0, body);
  box(1.4, 0.95, 1.86, 0.2, 1.5, 0, body);
  box(1.42, 0.45, 1.9, 0.2, 1.7, 0, mats.glass);
  for (const z of [-0.94, 0.94]) box(1.46, 0.5, 0.04, 0.2, 1.7, z, mats.glass);
  box(1.5, 0.08, 1.9, 0.2, 2.0, 0, body);
  if (o.hasSnow) box(1.4, 0.05, 1.8, 0.2, 2.05, 0, mats.snow);
  // Кузов-самосвал: пол, борта, груз песка и соли
  box(1.9, 0.1, 1.86, -1.55, 1.0, 0, body);
  for (const z of [-0.9, 0.9]) box(1.9, 0.5, 0.08, -1.55, 1.3, z, body);
  box(0.08, 0.5, 1.86, -2.5, 1.3, 0, body);
  box(1.7, 0.26, 1.7, -1.55, 1.2, 0, toon(0xc9c0a8));
  // Фары и бампер
  box(0.2, 0.2, 1.98, 2.26, 0.6, 0, mats.chrome);
  for (const z of [-0.66, 0.66]) {
    box(0.06, 0.2, 0.3, 2.17, 1.2, z, headlightMaterial);
    box(0.06, 0.18, 0.3, -2.51, 1.05, z * 0.9, taillightMaterial);
  }
  // Отвал: косой щит на двух стойках
  const blade = glossy(o.bladeColor);
  for (const z of [-0.5, 0.5]) box(0.9, 0.1, 0.1, 2.5, 0.55, z, mats.grey);
  const bl = new THREE.Group();
  const bb = adder(bl);
  bb(0.14, 0.95, 2.7, 0, 0, 0, blade);
  for (let i = 0; i < 5; i++) bb(0.16, 0.2, 0.26, 0.01, -0.1, -1.0 + i * 0.5, mats.black);
  bb(0.2, 0.08, 2.7, 0, -0.5, 0, mats.chrome);
  bl.rotation.y = 0.28;
  bl.position.set(3.0, 0.65, 0);
  car.add(bl);
  addWheels(car, mats, 0.45, [[1.5, -1.0], [1.5, 1.0], [-1.55, -1.0], [-1.55, 1.0]], 0xe0a020);
  // Проблесковый маяк на кабине
  const beacon = new THREE.Group();
  const bc = adder(beacon);
  bc(0.3, 0.1, 0.3, 0.2, 2.1, 0, mats.black);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.22, 8), lightAmber);
  lens.position.set(0.2, 2.26, 0);
  beacon.add(lens);
  car.add(beacon);
  car.userData.extras = [beacon];
  return car;
}
