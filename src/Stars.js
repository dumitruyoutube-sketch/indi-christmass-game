import * as THREE from 'three';
import { Snow } from './Snow.js';

// Звёзды на небе: две сферы точек вокруг камеры; крупные слегка мерцают
export class Stars {
  constructor({ small = 900, big = 120, radius = 450 } = {}) {
    this.group = new THREE.Group();
    this.time = 0;
    this.fade = 1; // 0..1, множитель яркости (днём звёзд нет)

    this.small = this.makeLayer(small, radius, 3.2, 1);
    this.big = this.makeLayer(big, radius, 9, 1);
    this.group.add(this.small, this.big);
  }

  makeLayer(count, radius, size, opacity) {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const tints = [new THREE.Color(0xffffff), new THREE.Color(0xfff0c8), new THREE.Color(0xbfd8ff)];
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      // Только верхняя полусфера; больше звёзд у горизонта, где их видно из-за наклона камеры
      const elevation = Math.pow(Math.random(), 1.6) * (Math.PI / 2) + 0.03;
      const azimuth = Math.random() * Math.PI * 2;
      v.setFromSphericalCoords(radius, Math.PI / 2 - elevation, azimuth);
      positions.set([v.x, v.y, v.z], i * 3);
      const c = tints[Math.floor(Math.random() * tints.length)];
      colors.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const points = new THREE.Points(
      g,
      new THREE.PointsMaterial({
        size,
        sizeAttenuation: false, // размер в пикселях
        map: Snow.flakeTexture(),
        vertexColors: true,
        transparent: true,
        opacity,
        depthWrite: false,
        fog: false,
      })
    );
    points.frustumCulled = false;
    points.renderOrder = -1;
    return points;
  }

  update(dt, cameraPosition) {
    this.time += dt;
    this.group.position.copy(cameraPosition); // небо «бесконечно далеко»
    this.big.material.opacity = (0.75 + Math.sin(this.time * 2.2) * 0.25) * this.fade;
    this.small.material.opacity = (0.85 + Math.sin(this.time * 1.3 + 1) * 0.1) * this.fade;
  }
}
