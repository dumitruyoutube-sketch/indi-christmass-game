import * as THREE from 'three';

import { createWheelRig } from './Wheels.js';

export function createCyberpunkCar({
  bodyColor = 0x1a1a2e,
  neonColor = 0x00f3ff,
  accentColor = 0xff0055
} = {}) {
  const car = new THREE.Group();

  // Материалы
  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.3,
    metalness: 0.7,
    flatShading: true
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x050510,
    roughness: 0.1,
    metalness: 0.9,
    flatShading: true
  });

  const neonBlueMat = new THREE.MeshBasicMaterial({ color: neonColor });
  const neonRedMat = new THREE.MeshBasicMaterial({ color: accentColor });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x111111,
    roughness: 0.8,
    flatShading: true
  });

  // 1. Основной клиновидный корпус (ExtrudeGeometry)
  const shape = new THREE.Shape();
  shape.moveTo(-2.2, 0.3);  // Задний низ
  shape.lineTo(2.2, 0.3);   // Передний низ
  shape.lineTo(2.3, 0.55);  // Передний бампер
  shape.lineTo(1.1, 0.85);  // Капот
  shape.lineTo(0.2, 1.35);  // Лобовое стекло (верх)
  shape.lineTo(-1.3, 1.35); // Крыша
  shape.lineTo(-2.1, 0.95); // Заднее стекло
  shape.lineTo(-2.2, 0.3);  // Замыкаем контур

  const extrudeSettings = {
    steps: 1,
    depth: 1.8,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.1,
    bevelSegments: 1
  };

  const chassisGeo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  chassisGeo.center(); // Центрируем геометрию
  const chassis = new THREE.Mesh(chassisGeo, bodyMat);
  chassis.position.y = 0.75;
  chassis.castShadow = true;
  car.add(chassis);

  // 2. Кабина / Стекла (чуть шире центра, чтобы выступать из корпуса)
  const cabinGeo = new THREE.BoxGeometry(1.7, 0.45, 1.85);
  const cabin = new THREE.Mesh(cabinGeo, glassMat);
  cabin.position.set(-0.35, 1.05, 0);
  car.add(cabin);

  // 3. Спойлер в стиле киберпанк
  const wingGeo = new THREE.BoxGeometry(0.4, 0.08, 2.1);
  const wing = new THREE.Mesh(wingGeo, darkMetalMat);
  wing.position.set(-2.05, 1.45, 0);
  car.add(wing);

  // Стойки спойлера
  const strutGeo = new THREE.BoxGeometry(0.25, 0.4, 0.08);
  [-0.7, 0.7].forEach((zPos) => {
    const strut = new THREE.Mesh(strutGeo, darkMetalMat);
    strut.position.set(-2.0, 1.25, zPos);
    car.add(strut);
  });

  // 4. Неоновые элементы (фары, стоп-сигналы, днище)
  // Передняя LED-полоса
  const frontLightGeo = new THREE.BoxGeometry(0.1, 0.08, 1.7);
  const frontLight = new THREE.Mesh(frontLightGeo, neonBlueMat);
  frontLight.position.set(2.26, 0.55, 0);
  car.add(frontLight);

  // Задняя LED-полоса
  const rearLightGeo = new THREE.BoxGeometry(0.1, 0.1, 1.75);
  const rearLight = new THREE.Mesh(rearLightGeo, neonRedMat);
  rearLight.position.set(-2.22, 0.85, 0);
  car.add(rearLight);

  // Неоновая подсветка днища (боковые трубки)
  const underglowGeo = new THREE.BoxGeometry(3.2, 0.05, 0.05);
  [-0.95, 0.95].forEach((zPos) => {
    const underglow = new THREE.Mesh(underglowGeo, neonBlueMat);
    underglow.position.set(0, 0.25, zPos);
    car.add(underglow);
  });

  // 5. Колеса (низкополигональные цилиндры с неоновыми дисками)
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.35, 10);
  wheelGeo.rotateX(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.37, 6);
  rimGeo.rotateX(Math.PI / 2);

  const wheelPositions = [
    [1.35, 0.42, 0.95],   // Переднее правое
    [1.35, 0.42, -0.95],  // Переднее левое
    [-1.35, 0.42, 0.95],  // Заднее правое
    [-1.35, 0.42, -0.95]  // Заднее левое
  ];

  const rigs = [];
  wheelPositions.forEach(([x, y, z]) => {
    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, darkMetalMat);
    const rim = new THREE.Mesh(rimGeo, neonBlueMat);
    wheelGroup.add(tire, rim);
    const rig = createWheelRig(wheelGroup, 0.42, x > 0, 'z');
    rig.steer.position.set(x, y, z);
    car.add(rig.steer);
    rigs.push(rig);
  });
  car.userData.wheelRigs = rigs;

  return car;
}
