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
    this.churches = list.map((c, i) => ({ ...c, pitch: [174.6, 196, 220, 233.1][i % 4], ang: 0, vel: 0, dir: 1 }));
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
      church.vel += 0.6 * church.dir; // удар раскачивает колокол в очередную сторону
      church.dir = -church.dir;
      const d = Math.hypot(church.x - pos.x, church.z - pos.z);
      this.game.audio.bell(0.2 / (1 + (d / 35) ** 2), church.pitch);
    }
    // Колокол — маятник с небольшим затуханием
    for (const c of this.churches) {
      if (!c.bell || (c.ang === 0 && c.vel === 0)) continue;
      c.vel += (-2.4 * c.ang - 0.3 * c.vel) * dt;
      c.ang += c.vel * dt;
      if (Math.abs(c.ang) < 0.002 && Math.abs(c.vel) < 0.01) c.ang = c.vel = 0;
      c.bell.swing.rotation.z = c.ang;
    }
    this.ringing = this.queue.length;
  }
}
