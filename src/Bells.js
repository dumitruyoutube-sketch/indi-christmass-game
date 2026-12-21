// Звон церковных колоколов: время от времени церкви бьют несколько ударов.
// Громкость зависит от расстояния до игрока, у каждой церкви свой тон колокола.
export class Bells {
  constructor(game) {
    this.game = game;
    this.churches = [];
    this.wait = 14 + Math.random() * 10; // первый звон скоро после старта
    this.queue = []; // {t, church}
    this.clock = 0;
    this.ringing = 0; // для HUD/отладки
  }

  setChurches(list) {
    this.churches = list.map((c, i) => ({ ...c, pitch: [174.6, 196, 220, 233.1][i % 4] }));
    this.queue.length = 0;
  }

  // Запустить звон: n ударов, interval секунд между ударами
  toll(n = 5, interval = 2.1) {
    for (const c of this.churches) {
      const shift = Math.random() * 0.5;
      for (let i = 0; i < n; i++) this.queue.push({ t: this.clock + shift + i * interval, church: c });
    }
    this.queue.sort((a, b) => a.t - b.t);
  }

  update(dt, pos) {
    this.clock += dt;
    this.wait -= dt;
    if (this.wait <= 0 && this.churches.length) {
      this.toll(3 + Math.floor(Math.random() * 4));
      this.wait = 50 + Math.random() * 40;
    }
    while (this.queue.length && this.queue[0].t <= this.clock) {
      const { church } = this.queue.shift();
      const d = Math.hypot(church.x - pos.x, church.z - pos.z);
      this.game.audio.bell(0.2 / (1 + (d / 35) ** 2), church.pitch);
    }
    this.ringing = this.queue.length;
  }
}
