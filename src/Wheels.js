import * as THREE from 'three';

// Колесо на подвеске: steer — поворот руля (вокруг вертикали), roll — вращение вокруг оси.
// Внутренняя система машины: нос в +Z, ось колёс вдоль X (до разворота модели носом в +X).
export function createWheelRig(wheel, radius, front) {
  const steer = new THREE.Group();
  const roll = new THREE.Group();
  roll.add(wheel);
  steer.add(roll);
  return { steer, roll, radius, front };
}
