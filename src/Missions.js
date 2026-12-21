import * as THREE from 'three';

// Задания: развозите подарки по домам. В «Мастерской Деда Мороза» (зелёный маяк на центральном
// перекрёстке) берёте заказ: несколько адресов с золотыми маяками. Подъезжайте к тротуару у дома
// на небольшой скорости — подарок сам перелетает к двери. Успейте до конца таймера; за каждый
// заказ уровень растёт: больше адресов, меньше времени. Сильные удары отнимают секунды.
const ZONE_R = 3.4; // радиус зоны доставки у двери
const DEPOT_R = 4.2;
const MAX_DELIVERY_SPEED = 10;

const beamGeo = new THREE.CylinderGeometry(0.7, 0.7, 34, 16, 1, true).translate(0, 17, 0);
const beamMat = (color, opacity = 0.32) => new THREE.MeshBasicMaterial({
  color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
});
const MAT_GOLD = beamMat(0xffc94a);
const MAT_GREEN = beamMat(0x4dff8a);
const ringGold = new THREE.MeshBasicMaterial({ color: 0xffc94a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const ringGreen = new THREE.MeshBasicMaterial({ color: 0x4dff8a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });

const giftBoxGeo = new THREE.BoxGeometry(0.7, 0.55, 0.7);
const ribbonGeoA = new THREE.BoxGeometry(0.76, 0.6, 0.14);
const ribbonGeoB = new THREE.BoxGeometry(0.14, 0.6, 0.76);
const GIFT_COLORS = [0xd62839, 0x2e9b4f, 0x2b6fd6, 0xf4c20d, 0x9b4fc9];

function makeGift(scale = 1) {
  const g = new THREE.Group();
  const body = new THREE.MeshToonMaterial({ color: GIFT_COLORS[Math.floor(Math.random() * GIFT_COLORS.length)] });
  const rib = new THREE.MeshToonMaterial({ color: 0xffe066 });
  g.add(new THREE.Mesh(giftBoxGeo, body), new THREE.Mesh(ribbonGeoA, rib), new THREE.Mesh(ribbonGeoB, rib));
  g.scale.setScalar(scale);
  return g;
}

function makeMarker(kind) {
  const m = new THREE.Group();
  const gold = kind === 'target';
  const beam = new THREE.Mesh(beamGeo, gold ? MAT_GOLD : MAT_GREEN);
  beam.frustumCulled = false;
  const r = gold ? ZONE_R : DEPOT_R;
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.3, r, 40).rotateX(-Math.PI / 2), gold ? ringGold : ringGreen);
  ring.position.y = 0.2;
  const icon = makeGift(gold ? 1.4 : 2);
  icon.position.y = 3.6;
  m.add(beam, ring, icon);
  m.userData.icon = icon;
  return m;
}

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;

export class Missions {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.state = 'pickup'; // pickup | active | return
    this.level = 1;
    this.score = 0;
    this.best = Number(localStorage.getItem('giftBest') || 0);
    this.delivered = 0;
    this.targets = [];
    this.total = 0;
    this.timeLeft = 0;
    this.flying = [];
    this.placed = [];
    this.doors = [];
    this.depot = { x: 0, z: 0, marker: null };
    this.toastTimer = 0;
    this.time = 0;
    this.buildHud();
  }

  buildHud() {
    const css = document.createElement('style');
    css.textContent = `
#mis { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); z-index: 20; pointer-events: none; text-align: center; font: 600 15px/1.3 system-ui, sans-serif; color: #fff; text-shadow: 0 1px 4px rgba(0,0,0,.7); }
#mis .bar { display: inline-flex; gap: 16px; padding: 7px 16px; border-radius: 12px; background: rgba(10,16,30,.62); border: 1px solid rgba(255,255,255,.18); backdrop-filter: blur(3px); }
#mis .bar b { color: #ffd76a; }
#mis .bar .warn { color: #ff7a7a; }
#mis .msg { margin-top: 6px; font-size: 14px; color: #dfe8ff; min-height: 18px; }
#mis .toast { position: absolute; left: 50%; top: 64px; transform: translateX(-50%); white-space: nowrap; font-size: 22px; font-weight: 700; color: #ffe066; opacity: 0; transition: opacity .25s; }
#mis .toast.on { opacity: 1; }
#mis .arrow { margin: 8px auto 0; width: 46px; height: 46px; }
#mis .arrow svg { width: 46px; height: 46px; filter: drop-shadow(0 2px 4px rgba(0,0,0,.6)); }
#mis .dist { font-size: 13px; color: #cfe0ff; }
@media (max-width: 760px) { #mis { font-size: 13px; } #mis .bar { gap: 8px; padding: 5px 9px; } }`;
    document.head.appendChild(css);
    const el = document.createElement('div');
    el.id = 'mis';
    el.innerHTML = `
      <div class="bar"><span>🎁 <b class="gifts">0/0</b></span><span>⏱ <b class="time">--</b></span><span>★ <b class="score">0</b></span><span>Ур. <b class="level">1</b></span></div>
      <div class="msg"></div>
      <div class="arrow"><svg viewBox="0 0 46 46"><path d="M23 3 L40 40 L23 32 L6 40 Z" fill="#ffd76a" stroke="#7a4b00" stroke-width="2.5" stroke-linejoin="round"/></svg></div>
      <div class="dist"></div>
      <div class="toast"></div>`;
    document.body.appendChild(el);
    this.el = el;
    this.$ = (s) => el.querySelector(s);
    this.arrowSvg = this.$('.arrow svg');
  }

  toast(text) {
    const t = this.$('.toast');
    t.textContent = text;
    t.classList.add('on');
    this.toastTimer = 2.6;
  }

  // Новый район: сбрасываем задание, ставим мастерскую на центральный перекрёсток
  setDistrict(district) {
    for (const c of [...this.group.children]) this.group.remove(c);
    for (const p of this.placed) this.game.scene.remove(p);
    for (const f of this.flying) this.game.scene.remove(f.mesh);
    this.placed = [];
    this.flying = [];
    // Адреса: двери, чьи зоны доставки не заходят внутрь зданий
    const R = ZONE_R + 0.3;
    this.doors = district.doors
      .map((d) => ({ ...d, zx: d.x + d.nx * 2.3, zz: d.z + d.nz * 2.3 }))
      .filter((d) => !district.colliders.some((c) => d.zx > c.minX - 0.2 && d.zx < c.maxX + 0.2 && d.zz > c.minZ - 0.2 && d.zz < c.maxZ + 0.2) && Math.abs(d.zx) < 60 && Math.abs(d.zz) < 60);
    this.depot.marker = makeMarker('depot');
    this.depot.marker.position.set(this.depot.x, 0, this.depot.z);
    this.group.add(this.depot.marker);
    this.targets = [];
    this.state = 'pickup';
    this.delivered = 0;
    this.total = 0;
    this.level = 1;
    void R;
  }

  startOrder() {
    const n = Math.min(2 + this.level, 8);
    const minD = 14;
    const maxD = 26 + this.level * 9;
    const pool = this.doors.filter((d) => {
      const dd = Math.hypot(d.zx - this.depot.x, d.zz - this.depot.z);
      return dd > minD && dd < maxD;
    });
    const chosen = [];
    while (chosen.length < n && pool.length) {
      const i = Math.floor(Math.random() * pool.length);
      const c = pool.splice(i, 1)[0];
      if (chosen.every((o) => Math.hypot(o.zx - c.zx, o.zz - c.zz) > 9)) chosen.push(c);
    }
    if (!chosen.length) { this.toast('Нет адресов поблизости'); return; }
    // Время: длина маршрута «ближайший следующий» с запасом
    let px = this.depot.x;
    let pz = this.depot.z;
    let len = 0;
    const left = [...chosen];
    while (left.length) {
      left.sort((a, b) => Math.hypot(a.zx - px, a.zz - pz) - Math.hypot(b.zx - px, b.zz - pz));
      const c = left.shift();
      len += Math.hypot(c.zx - px, c.zz - pz);
      px = c.zx; pz = c.zz;
    }
    this.timeLeft = 20 + (len * (1.5 - Math.min(0.3, this.level * 0.04))) / 5.2;
    this.targets = chosen.map((d) => {
      const marker = makeMarker('target');
      marker.position.set(d.zx, 0, d.zz);
      this.group.add(marker);
      return { door: d, marker };
    });
    this.total = this.targets.length;
    this.delivered = 0;
    this.state = 'active';
    this.depot.marker.visible = false;
    this.toast(`Заказ: ${this.total} ${this.total < 5 ? 'подарка' : 'подарков'}!`);
  }

  endOrder(ok, bonus = 0) {
    for (const t of this.targets) this.group.remove(t.marker);
    this.targets = [];
    this.state = 'return';
    this.depot.marker.visible = true;
    if (ok) {
      this.score += bonus;
      this.level++;
      this.toast(`Заказ выполнен! Бонус +${bonus}`);
    } else {
      this.toast('Время вышло!');
    }
    if (this.score > this.best) {
      this.best = this.score;
      try { localStorage.setItem('giftBest', String(this.best)); } catch (e) { /* без хранилища */ }
    }
  }

  // Подарок от Санты: +очки, а подарок с голубым свечением добавляет секунды к активному заказу
  bonusGift(kind) {
    if (kind === 'time' && this.state === 'active') {
      this.timeLeft += 6;
      this.toast('🎁 Подарок от Санты: +6 с');
    } else {
      this.score += 75;
      this.toast('🎁 Подарок от Санты: +75');
    }
    if (this.score > this.best) {
      this.best = this.score;
      try { localStorage.setItem('giftBest', String(this.best)); } catch (e) { /* без хранилища */ }
    }
  }

  deliver(t) {
    const g = this.game;
    const pl = g.player.mesh.position;
    const door = t.door;
    this.group.remove(t.marker);
    this.targets.splice(this.targets.indexOf(t), 1);
    this.delivered++;
    this.score += 100;
    const mesh = makeGift(0.8);
    mesh.position.set(pl.x, 1.4, pl.z);
    g.scene.add(mesh);
    this.flying.push({
      mesh, t: 0,
      sx: pl.x, sz: pl.z, sy: 1.4,
      ex: door.x + door.nx * 0.55 + (Math.random() - 0.5) * 0.6 * door.nz,
      ez: door.z + door.nz * 0.55 - (Math.random() - 0.5) * 0.6 * door.nx,
    });
    g.audio.chime();
    this.toast('Доставлено! +100');
  }

  update(dt) {
    this.time += dt;
    const g = this.game;
    const p = g.player;
    const pos = p.mesh.position;
    const speed = Math.hypot(p.vF, p.vL);

    // Полёт подарков
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      f.t = Math.min(1, f.t + dt / 0.8);
      const k = f.t;
      f.mesh.position.set(f.sx + (f.ex - f.sx) * k, f.sy + (0.3 - f.sy) * k + Math.sin(Math.PI * k) * 2.6, f.sz + (f.ez - f.sz) * k);
      f.mesh.rotation.y += dt * 8;
      if (k >= 1) {
        f.mesh.position.y = 0.3;
        this.flying.splice(i, 1);
        this.placed.push(f.mesh);
        if (this.placed.length > 40) g.scene.remove(this.placed.shift());
        g.splash.impactPuff(f.ex, f.ez, 3, 0.2);
      }
    }

    // Мигающие иконки на маяках
    for (const m of this.group.children) {
      const icon = m.userData.icon;
      if (icon) { icon.rotation.y += dt * 1.6; icon.position.y = 3.6 + Math.sin(this.time * 2) * 0.25; }
    }

    if (this.state === 'active') {
      this.timeLeft -= dt;
      if (p.hitStrength > 5) { this.timeLeft -= 3; this.toast('Авария! −3 с'); }
      for (const t of [...this.targets]) {
        if (Math.hypot(pos.x - t.door.zx, pos.z - t.door.zz) < ZONE_R && speed < MAX_DELIVERY_SPEED) this.deliver(t);
      }
      if (!this.targets.length) this.endOrder(true, Math.ceil(this.timeLeft) * 3);
      else if (this.timeLeft <= 0) this.endOrder(false);
    } else if (Math.hypot(pos.x - this.depot.x, pos.z - this.depot.z) < DEPOT_R) {
      this.startOrder();
    }

    this.updateHud(dt);
  }

  updateHud(dt) {
    const active = this.state === 'active';
    this.$('.gifts').textContent = active ? `${this.delivered}/${this.total}` : '—';
    const tm = this.$('.time');
    tm.textContent = active ? fmtTime(this.timeLeft) : '--';
    tm.className = 'time' + (active && this.timeLeft < 15 ? ' warn' : '');
    this.$('.score').textContent = `${this.score}${this.best > this.score ? ` (рекорд ${this.best})` : ''}`;
    this.$('.level').textContent = this.level;
    this.$('.msg').textContent = active
      ? 'Подъезжайте к золотым маякам у домов — подарок доставится сам'
      : this.state === 'return' ? 'Вернитесь в мастерскую Деда Мороза (зелёный маяк) за новым заказом' : 'Заезжайте в зелёный маяк — мастерская Деда Мороза';

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.$('.toast').classList.remove('on');
    }

    // Стрелка к ближайшей цели
    const pos = this.game.player.mesh.position;
    let tx = this.depot.x;
    let tz = this.depot.z;
    if (active && this.targets.length) {
      let best = Infinity;
      for (const t of this.targets) {
        const d = Math.hypot(t.door.zx - pos.x, t.door.zz - pos.z);
        if (d < best) { best = d; tx = t.door.zx; tz = t.door.zz; }
      }
    }
    const dx = tx - pos.x;
    const dz = tz - pos.z;
    const dir = this._dir || (this._dir = new THREE.Vector3());
    this.game.camera.getWorldDirection(dir);
    const len = Math.hypot(dir.x, dir.z) || 1;
    const fx = dir.x / len;
    const fz = dir.z / len;
    const ang = Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz);
    this.arrowSvg.style.transform = `rotate(${ang}rad)`;
    this.$('.dist').textContent = `${Math.round(Math.hypot(dx, dz))} м`;
  }
}
