import * as THREE from 'three';

// Небо: большая инвертированная сфера с вертикальным градиентом, следует за камерой
export class SkyDome {
  constructor() {
    this.top = { value: new THREE.Color(0x4a90d9) };
    this.horizon = { value: new THREE.Color(0xbcdcf5) };
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(400, 24, 12),
      new THREE.ShaderMaterial({
        uniforms: { top: this.top, horizon: this.horizon },
        vertexShader: `
          varying float vH;
          void main() {
            vH = normalize(position).y;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          uniform vec3 top;
          uniform vec3 horizon;
          varying float vH;
          void main() {
            gl_FragColor = vec4(mix(horizon, top, smoothstep(0.0, 0.6, vH)), 1.0);
            #include <colorspace_fragment>
          }`,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      })
    );
    this.mesh.renderOrder = -2;
    this.mesh.frustumCulled = false;
  }

  setColors(top, horizon) {
    this.top.value.copy(top);
    this.horizon.value.copy(horizon);
  }

  follow(position) {
    this.mesh.position.copy(position);
  }
}
