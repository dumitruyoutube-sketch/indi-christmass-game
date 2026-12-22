import { GRID, PITCH, BLOCK } from './District.js';

// Мини-карта в углу: район сверху, машина игрока в центре, депо, золотые маяки заказов,
// NPC-машины (полиция мигает) и пешеходы. По умолчанию карта вращается по курсу машины, N — север сверху.
// Клавиша C — переключить «по курсу / север сверху».
const SIZE = 176; // CSS-пиксели
const VIEW = 38; // радиус обзора, м
const ROAD_EXTENT = 54;
const STATIC_HALF = 60; // половина стороны статического слоя, м
const STATIC_PX = 4; // пикселей на метр

const CSS = `
#minimap { position: fixed; top: 12px; right: 12px; z-index: 20; width: ${SIZE}px; height: ${SIZE}px; pointer-events: none; border-radius: 50%;
  box-shadow: 0 0 0 3px rgba(255,255,255,.85), 0 4px 18px rgba(0,0,0,.55); background: #15202e; overflow: hidden; }
#minimap canvas { width: 100%; height: 100%; display: block; }
@media (max-width: 600px) { #minimap { width: 120px; height: 120px; top: 8px; right: 8px; } }
`;

const nodeX = (i) => (i - GRID / 2) * PITCH;
const blockC = (i) => (i - (GRID - 1) / 2) * PITCH;

export class Minimap {
  constructor(game) {
    this.game = game;
    this.rotate = true;
    this.enabled = true;
    this.shown = true;
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    this.el = document.createElement('div');
    this.el.id = 'minimap';
    this.canvas = document.createElement('canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = this.canvas.height = Math.round(SIZE * dpr);
    this.el.appendChild(this.canvas);
    document.body.appendChild(this.el);
    this.ctx = this.canvas.getContext('2d');
    this.dpr = dpr;
    this.t = 0;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyC' && !e.repeat && !(game.menu && game.menu.open)) this.rotate = !this.rotate;
    });
  }

  // Рисует неподвижную часть карты один раз на район (мировые координаты → пиксели STATIC_PX на метр)
  buildStatic(g) {
    this.staticFor = g.district;
    if (!this.staticCanvas) {
      this.staticCanvas = document.createElement('canvas');
      this.staticCanvas.width = this.staticCanvas.height = STATIC_HALF * 2 * STATIC_PX;
    }
    const ctx = this.staticCanvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.staticCanvas.width, this.staticCanvas.height);
    ctx.scale(STATIC_PX, STATIC_PX);
    ctx.translate(STATIC_HALF, STATIC_HALF);
    // Дороги (тёмные), кварталы (снежные), разметка осевых
    const E = ROAD_EXTENT;
    ctx.fillStyle = '#3b4252';
    for (let i = 0; i <= GRID; i++) {
      const c = nodeX(i);
      ctx.fillRect(c - 3, -E, 6, E * 2);
      ctx.fillRect(-E, c - 3, E * 2, 6);
    }
    ctx.fillStyle = '#d7e2f0';
    for (let i = 0; i < GRID; i++) {
      for (let j = 0; j < GRID; j++) ctx.fillRect(blockC(i) - BLOCK / 2, blockC(j) - BLOCK / 2, BLOCK, BLOCK);
    }
    // Здания: тёмные пятна в кварталах
    ctx.fillStyle = 'rgba(120,98,92,0.75)';
    const cols = g.district && g.district.colliders;
    if (cols) {
      for (const c of cols) ctx.fillRect(c.minX, c.minZ, c.maxX - c.minX, c.maxZ - c.minZ);
    }
    ctx.strokeStyle = 'rgba(255,215,90,0.55)';
    ctx.lineWidth = 0.35;
    ctx.setLineDash([1.2, 1.2]);
    for (let i = 0; i <= GRID; i++) {
      const c = nodeX(i);
      ctx.beginPath(); ctx.moveTo(c, -E); ctx.lineTo(c, E); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-E, c); ctx.lineTo(E, c); ctx.stroke();
    }
    ctx.setLineDash([]);

  }

  // Рисует кадр; world->canvas: масштаб s px/м, центр на игроке
  update(dt) {
    this.t += dt;
    if (!this.enabled || !this.shown) return;
    this.frame = (this.frame || 0) + 1;
    if (this.frame & 1) return; // 30 кадров/с достаточно для карты
    const g = this.game;
    const pl = g.player;
    const ctx = this.ctx;
    const S = SIZE * this.dpr;
    const s = S / 2 / VIEW;
    const px = pl.mesh.position.x;
    const pz = pl.mesh.position.z;
    const rot = this.rotate ? pl.heading - Math.PI / 2 : 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1b2433';
    ctx.fillRect(0, 0, S, S);
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.rotate(rot);
    ctx.scale(s, s);
    ctx.translate(-px, -pz);

    // Статический слой (дороги, кварталы, здания) нарисован заранее и только вставляется
    if (this.staticFor !== g.district) this.buildStatic(g);
    ctx.drawImage(this.staticCanvas, -STATIC_HALF, -STATIC_HALF, STATIC_HALF * 2, STATIC_HALF * 2);

    const dot = (x, z, r, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, z, r, 0, Math.PI * 2);
      ctx.fill();
    };
    // Санта: красная звёздочка с золотым кольцом, пока он в небе
    if (g.santa && g.santa.active) {
      const sp = g.santa.pos;
      ctx.fillStyle = '#ff3b3b';
      ctx.strokeStyle = '#ffd24a';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(sp.x, sp.z, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // Пешеходы
    for (let i = 0; i < g.pedestrians.active; i++) {
      const pe = g.pedestrians.people[i];
      if (pe.claus) dot(pe.x, pe.z, 1.1, '#ff3b3b'); // Дед Мороз — красная точка покрупнее
      else dot(pe.x, pe.z, 0.55, 'rgba(255,255,255,0.75)');
    }
    // NPC-машины: полиция мигает, такси жёлтые, снегоуборщики оранжевые
    const flash = Math.floor(this.t * 6) % 2 === 0;
    for (const c of g.traffic.cars) {
      const m = c.mesh.position;
      const color = c.kind === 'police' ? (flash ? '#ff3030' : '#3a7bff') : c.kind === 'taxi' ? '#f5c518' : c.kind === 'plow' ? '#ff8a1a' : '#8e97a8';
      dot(m.x, m.z, 1.5, color);
    }
    ctx.restore();

    // Цели заказов: поверх карты, по краю если вне обзора (рисуем в экранных координатах)
    const mis = g.missions;
    if (mis) {
      const toScreen = (x, z) => {
        const dx = (x - px) * s;
        const dz = (z - pz) * s;
        const c = Math.cos(rot);
        const sn = Math.sin(rot);
        return [S / 2 + dx * c - dz * sn, S / 2 + dx * sn + dz * c];
      };
      const mark = (x, z, color, pulse) => {
        let [sx, sy] = toScreen(x, z);
        const dx = sx - S / 2;
        const dy = sy - S / 2;
        const lim = S / 2 - 9 * this.dpr;
        const d = Math.hypot(dx, dy);
        const out = d > lim;
        if (out) { sx = S / 2 + (dx / d) * lim; sy = S / 2 + (dy / d) * lim; }
        const r = (out ? 4.2 : 5.2) * this.dpr * (pulse ? 1 + 0.18 * Math.sin(this.t * 6) : 1);
        ctx.fillStyle = color;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.6 * this.dpr;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      };
      if (g.player.onFoot) mark(g.car.mesh.position.x, g.car.mesh.position.z, '#1d6bff', false); // своя машина
      if (g.net) for (const r of g.net.remotes.values()) if (r.ready) mark(r.x, r.z, r.color, false);
      if (mis.state === 'return' || mis.state === 'pickup') mark(mis.depot.x, mis.depot.z, '#37d06a', true);
      for (const t of mis.targets) mark(t.door.zx, t.door.zz, '#ffc623', true);
    }

    // Машина игрока: стрелка в центре (при вращении — всегда вверх)
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.rotate(this.rotate ? 0 : Math.PI / 2 - pl.heading);
    ctx.scale(this.dpr, this.dpr);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1d6bff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Север: буква N по краю
    // направление на север в экранных координатах: мир -Z
    const nv = [Math.sin(rot) * 1, -Math.cos(rot) * 1];
    ctx.fillStyle = '#ff6a5a';
    ctx.font = `700 ${12 * this.dpr}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const R = S / 2 - 11 * this.dpr;
    ctx.fillText('N', S / 2 + nv[0] * R, S / 2 + nv[1] * R);
  }

  // Меню прячет карту (setVisible), настройки графики включают/выключают совсем (setEnabled)
  setVisible(v) {
    this.shown = v;
    this.el.style.display = v && this.enabled ? '' : 'none';
  }

  setEnabled(v) {
    this.enabled = v;
    this.el.style.display = v && this.shown ? '' : 'none';
  }
}
