import * as THREE from 'three';

// Колесо на подвеске: steer — поворот руля (вокруг вертикали), roll — вращение вокруг оси.
// Внутренняя система машины: нос в +Z, ось колёс вдоль X (до разворота модели носом в +X).
// axis: ось качения (x — модели с носом в +Z, z — с носом в +X); frameRot — поворот системы колёс относительно модели
export function createWheelRig(wheel, radius, front, axis = 'x') {
  const steer = new THREE.Group();
  const roll = new THREE.Group();
  roll.add(wheel);
  steer.add(roll);
  return { steer, roll, radius, front, axis, sign: axis === 'x' ? 1 : -1, frameRot: axis === 'x' ? Math.PI / 2 : 0 };
}
