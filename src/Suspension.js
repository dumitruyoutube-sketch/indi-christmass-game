// Подвеска кузова: пружина с демпфером по высоте, клевку и крену.
// Физика машины ставит её прямо на землю; подвеска добавляет «запаздывание» кузова —
// на бордюре и кочках кузов проседает/подпрыгивает и покачивается, а не дёргается рывком.
// Применяется к узлу-обёртке (node) над моделью: visual = мгновенная земля + остаток пружины.
const K = 150; // жёсткость пружины
const C = 11; // демпфирование (~0.45 от критического — пара колебаний)
const MAX_Y = 0.22;
const MAX_A = 0.18;

export class Suspension {
  constructor(node, scale = 1) {
    this.node = node;
    this.scale = scale;
    this.reset();
  }

  reset() {
    this.y = 0; this.vy = 0;
    this.p = 0; this.vp = 0; // клевок (вокруг Z)
    this.r = 0; this.vr = 0; // крен (вокруг X)
    this.prev = null;
    this.apply();
  }

  // Толчок вниз/вверх (приземление, наезд): скорость пружины, м/с
  kick(vy) {
    this.vy += vy;
  }

  // ground — высота земли под кузовом, gp/gr — наклон земли (клевок/крен);
  // tp/tr — целевые наклоны от разгона и поворота (для NPC; у игрока они заданы снаружи)
  update(dt, ground, gp, gr, tp = 0, tr = 0) {
    dt = Math.min(dt, 0.05);
    if (this.prev) {
      // Земля сменилась мгновенно — кузов остаётся на месте и догоняет пружиной
      this.y -= ground - this.prev.y;
      this.p -= gp - this.prev.p;
      this.r -= gr - this.prev.r;
    }
    this.prev = { y: ground, p: gp, r: gr };
    this.vy += (-K * this.y - C * this.vy) * dt;
    this.vp += (-K * (this.p - tp) - C * this.vp) * dt;
    this.vr += (-K * (this.r - tr) - C * this.vr) * dt;
    this.y += this.vy * dt;
    this.p += this.vp * dt;
    this.r += this.vr * dt;
    this.y = Math.max(-MAX_Y, Math.min(MAX_Y, this.y));
    this.p = Math.max(-MAX_A, Math.min(MAX_A, this.p));
    this.r = Math.max(-MAX_A, Math.min(MAX_A, this.r));
    this.apply();
  }

  apply() {
    this.node.position.y = this.y / this.scale;
    this.node.rotation.set(this.r, 0, this.p);
  }
}
