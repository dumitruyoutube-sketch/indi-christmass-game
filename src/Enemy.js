import * as THREE from 'three';

export class Enemy {
  constructor(position, speed = 3) {
    this.speed = speed;
    this.direction = new THREE.Vector3();

    this.mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0xe74c3c })
    );
    this.mesh.position.copy(position);
    this.mesh.position.y = 0.5;
  }

  // Идёт к цели по плоскости XZ
  update(dt, targetPosition) {
    const pos = this.mesh.position;
    const d = this.direction.set(targetPosition.x - pos.x, 0, targetPosition.z - pos.z);
    if (d.lengthSq() < 1e-4) return;

    d.normalize();
    pos.addScaledVector(d, this.speed * dt);
    this.mesh.rotation.y = Math.atan2(d.x, d.z);
  }

  // Касается ли игрока (по плоскости XZ, кубы 1x1; прыжок над врагом спасает)
  touches(playerMesh) {
    const a = this.mesh.position;
    const b = playerMesh.position;
    const by = b.y + 0.5; // центр машины (origin у земли)
    return (
      Math.abs(a.x - b.x) < 1 &&
      Math.abs(a.z - b.z) < 1 &&
      Math.abs(a.y - by) < 1
    );
  }
}
