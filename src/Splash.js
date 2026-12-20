import * as THREE from 'three';

// Брызги из-под колёс: пул капель с гравитацией; капля светлеет-тает к концу жизни
const MAX = 220;

export class Splash {
  constructor() {
    this.pos = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX); // осталось секунд
    this.maxLife = new Float32Array(MAX).fill(1);
    this.size = new Float32Array(MAX);
    this.alpha = new Float32Array(MAX);
    this.next = 0;
    for (let i = 0; i < MAX; i++) this.pos[i * 3 + 1] = -100;

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uScale: { value: 600 } },
        vertexShader: /* glsl */ `
          attribute float aSize;
          attribute float aAlpha;
          uniform float uScale;
          varying float vAlpha;
          void main() {
            vAlpha = aAlpha;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = aSize * uScale / -mv.z;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            if (d > 1.0) discard;
            float a = smoothstep(1.0, 0.3, d) * vAlpha;
            gl_FragColor = vec4(0.78, 0.88, 0.97, a);
          }`,
      })
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  // Одна капля из точки (x,y,z) со скоростью (vx,vy,vz)
  emit(x, y, z, vx, vy, vz, size = 0.2) {
    const i = this.next;
    this.next = (i + 1) % MAX;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.maxLife[i] = this.life[i] = 0.5 + Math.random() * 0.4;
    this.size[i] = size * (0.6 + Math.random() * 0.8);
  }

  // Веер брызг от колеса: heading — курс машины, speed — скорость, k — сила
  wheelSpray(x, z, heading, speed, side) {
    const fx = Math.cos(heading);
    const fz = -Math.sin(heading);
    const rx = Math.sin(heading);
    const rz = Math.cos(heading);
    const n = 1 + Math.floor(Math.min(speed, 12) / 4);
    for (let k = 0; k < n; k++) {
      const back = -(0.3 + Math.random() * 0.5) * speed * 0.35;
      const out = side * (0.8 + Math.random() * 1.6);
      const up = 1.2 + Math.random() * 1.8 + speed * 0.12;
      this.emit(
        x, 0.08, z,
        fx * back + rx * out + (Math.random() - 0.5) * 0.6,
        up,
        fz * back + rz * out + (Math.random() - 0.5) * 0.6,
        0.16 + Math.random() * 0.12
      );
    }
  }

  // Вспышка при ударе: облачко снега/брызг во все стороны; strength — скорость удара
  impactPuff(x, z, strength, y0 = 0) {
    const n = Math.min(26, 6 + Math.floor(strength * 2.2));
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * (1.5 + strength * 0.35);
      this.emit(x, y0 + 0.3 + Math.random() * 0.4, z, Math.cos(a) * sp, 1.5 + Math.random() * 2.5, Math.sin(a) * sp, 0.28 + Math.random() * 0.2);
    }
  }

  update(dt) {
    let alive = false;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      alive = true;
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 9 * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.04) { this.life[i] = 0; this.alpha[i] = 0; continue; } // упала в лужу
      this.alpha[i] = Math.min(1, this.life[i] / this.maxLife[i] * 1.6) * 0.8;
    }
    if (alive || this.wasAlive) {
      const a = this.points.geometry.attributes;
      a.position.needsUpdate = true;
      a.aAlpha.needsUpdate = true;
      a.aSize.needsUpdate = true;
    }
    this.wasAlive = alive;
  }

  setScale(h) {
    this.points.material.uniforms.uScale.value = h;
  }
}
