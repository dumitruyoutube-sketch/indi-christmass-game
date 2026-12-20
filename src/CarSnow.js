import * as THREE from 'three';
import { toon } from './Toon.js';

// Снежная шапка на крыше машины. Одна «подушка» (сплюснутая сфера), толщина и размер зависят
// от количества снега 0..1: копится, когда машина стоит; сдувается ветром при езде; слетает при ударах.
export const BUS_SNOW = { x: -0.04, y: 1.8, hx: 1.8, hz: 0.76, h: 0.1 };
export const CYBER_SNOW = { x: -0.35, y: 1.27, hx: 0.8, hz: 0.84, h: 0.09 };

const geometry = new THREE.SphereGeometry(1, 10, 6);
const material = toon(0xffffff);

// Добавляет шапку к parent (координаты — в системе модели, нос вдоль +X)
export function addRoofSnow(parent, spec, amount) {
  const cap = new THREE.Mesh(geometry, material);
  cap.position.set(spec.x, spec.y, spec.z ?? 0);
  cap.castShadow = false;
  cap.receiveShadow = true;
  parent.add(cap);
  setRoofSnow(cap, spec, amount);
  return cap;
}

export function setRoofSnow(cap, spec, amount) {
  cap.visible = amount > 0.03;
  if (!cap.visible) return;
  const k = 0.55 + 0.45 * Math.sqrt(amount);
  cap.scale.set(spec.hx * k, spec.h * amount + 0.01, spec.hz * k);
}

// Новое количество снега: копится на стоянке (полностью за ~30 с), сдувается при езде
export function stepSnow(amount, dt, speed, rate = 1) {
  if (speed < 0.6) amount += (dt / 30) * rate; // rate — интенсивность снегопада
  amount -= speed * dt * 0.035;
  return Math.min(1, Math.max(0, amount));
}
