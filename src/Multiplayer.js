import { RemotePlayer, slotColor } from './RemotePlayer.js';
import { saveLook } from './Characters.js';
import { NpcSync } from './NpcSync.js';

// Мультиплеер: подключение к комнате, отправка своего состояния и другие игроки.
// Общие для всех: район, время суток, погода (их задаёт хозяин комнаты), сами игроки и NPC (NpcSync).
// Сугробы и задания у каждого свои.
const SEND_EVERY = 1 / 15;
const RETRIES = 5;

const CSS = `
#mp { position: fixed; left: 12px; top: 84px; z-index: 20; display: none; pointer-events: none; min-width: 130px; padding: 8px 12px; border-radius: 10px;
  font: 13px/1.5 system-ui, sans-serif; color: #fff; background: rgba(10,16,30,.62); border: 1px solid rgba(255,255,255,.18); }
#mp .room { color: #ffd76a; font-weight: 600; }
#mp .row { display: flex; justify-content: space-between; gap: 14px; }
@media (max-width: 760px) { #mp { font-size: 11px; top: 150px; padding: 5px 8px; } }`;

export class Multiplayer {
  constructor(game) {
    this.game = game;
    this.remotes = new Map();
    this.ws = null;
    this.online = false;
    this.id = this.host = 0;
    this.slot = 0;
    this.status = '';
    this.onStatus = () => {}; // экран подключения подписывается на изменения
    this.sendT = 0;
    this.worldT = 0;
    this.lastState = '';
    this.lastScore = 0;
    this.shown = true;
    this.npc = new NpcSync(game);
    this.busy = false; // вкладка свёрнута или открыт каталог: вести NPC не можем
    document.addEventListener('visibilitychange', () => this.syncBusy());
    const css = document.createElement('style');
    css.textContent = CSS;
    document.head.appendChild(css);
    this.el = document.createElement('div');
    this.el.id = 'mp';
    document.body.appendChild(this.el);
  }

  syncBusy() {
    const busy = document.hidden || (!!this.game.menu?.open && this.game.menu.view === 'catalog');
    if (busy === this.busy || !this.online) return;
    this.busy = busy;
    this.send({ t: 'busy', v: busy });
  }

  setSim(id) {
    this.game.pedestrians.shared = this.online;
    this.npc.setRemote(this.online && id !== this.id);
  }

  get isHost() { return this.id === this.host; }

  setStatus(text) {
    this.status = text;
    this.onStatus();
  }

  connect({ name, room, look }) {
    this.disconnect();
    this.want = { name, room, look };
    this.tries = 0;
    this.open();
  }

  open() {
    this.setStatus('Подключаемся…');
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/mp`;
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => this.send({ t: 'join', ...this.want, world: this.localWorld() });
    ws.onmessage = (e) => { if (this.ws === ws) this.receive(JSON.parse(e.data)); };
    ws.onclose = () => { if (this.ws === ws) this.lost(); };
  }

  // Связь пропала не по нашей воле: пробуем вернуться в ту же комнату
  lost() {
    const was = this.online;
    this.clear();
    if ((was || this.tries > 0) && this.tries < RETRIES) {
      this.tries++;
      this.setStatus(`Связь потеряна, попытка ${this.tries} из ${RETRIES}…`);
      if (was) this.game.missions.toast('Связь с комнатой потеряна');
      this.retry = setTimeout(() => this.open(), 2000);
    } else this.setStatus('Сервер мультиплеера недоступен');
  }

  disconnect() {
    clearTimeout(this.retry);
    const ws = this.ws;
    this.clear();
    if (ws) ws.close();
    this.setStatus('');
  }

  clear() {
    this.ws = null;
    this.online = false;
    for (const r of this.remotes.values()) r.dispose();
    this.remotes.clear();
    this.renderList();
    this.setSim(0);
  }

  send(msg) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  event(k) {
    if (this.online) this.send({ t: 'ev', k });
  }

  setLook(look) {
    saveLook(look);
    this.game.walker.avatar.setLook(look);
    if (this.want) this.want.look = look;
    if (this.online) this.send({ t: 'look', look });
  }

  receive(m) {
    const g = this.game;
    const r = this.remotes.get(m.id);
    if (m.t === 'error') {
      const ws = this.ws;
      this.clear();
      ws.close();
      this.setStatus(m.text);
    } else if (m.t === 'welcome') {
      this.online = true;
      this.tries = 0;
      Object.assign(this, { id: m.id, slot: m.slot, host: m.host, room: m.room });
      this.lastState = '';
      this.lastScore = 0;
      for (const p of m.players) this.remotes.set(p.id, new RemotePlayer(g.scene, p));
      // Становимся своим человечком рядом со своей машиной
      g.setOnFoot(true);
      if (!this.applyWorld(m.world)) g.placePlayer();
      this.busy = false;
      this.setSim(m.sim);
      if (m.npc) this.npc.receive(m.npc);
      this.setStatus(`Вы в комнате ${m.room}`);
      this.renderList();
      if (g.menu.open && g.menu.view === 'mp') g.menu.close();
      g.missions.toast(`Комната ${m.room}: игроков ${m.players.length + 1}`);
    } else if (m.t === 'join') {
      this.remotes.set(m.p.id, new RemotePlayer(g.scene, m.p));
      this.renderList();
      g.missions.toast(`${m.p.name} в игре`);
    } else if (m.t === 'leave') {
      if (r) { r.dispose(); this.remotes.delete(m.id); g.missions.toast(`${r.name} вышел(а) из игры`); }
      this.host = m.host;
      this.renderList();
    } else if (m.t === 'world') this.applyWorld(m.world);
    else if (m.t === 'npc') this.npc.receive(m);
    else if (m.t === 'sim') this.setSim(m.id);
    else if (m.t === 'hit') this.npc.hit(m);
    else if (m.t === 'snow') g.snowmen.smashRemote(m.i, m.a, m.b);
    else if (m.t === 'gift') g.santa.giveGift(m.i, m.id === this.id);
    else if (!r) return;
    else if (m.t === 's') r.push(m.s);
    else if (m.t === 'look') r.avatar.setLook(m.look);
    else if (m.t === 'score') { r.score = m.v; this.renderList(); }
    else if (m.t === 'ev') {
      if (m.k === 'wave') r.avatar.wave();
      else if (Math.hypot(r.x - g.player.mesh.position.x, r.z - g.player.mesh.position.z) < 30) g.audio.horn();
    }
  }

  localWorld() {
    const g = this.game;
    const w = g.weather;
    const r = (v) => Math.round(v * 100) / 100;
    return { seed: g.seed, night: g.dayNight.target ? 1 : 0, snow: r(w.targetSnow), wind: r(w.targetWind), preset: w.preset };
  }

  // Приводит мир к состоянию комнаты; true — район перестроен (и игрок уже расставлен)
  applyWorld(world) {
    const g = this.game;
    this.world = world;
    g.dayNight.target = world.night;
    Object.assign(g.weather, { targetSnow: world.snow, targetWind: world.wind, preset: world.preset });
    if (world.seed === g.seed) return false;
    g.buildDistrict(world.seed);
    return true;
  }

  // Хозяин рассылает свои изменения мира, у остальных они откатываются к состоянию комнаты
  syncWorld() {
    const local = this.localWorld();
    if (JSON.stringify(local) === JSON.stringify(this.world)) return;
    if (this.isHost) {
      this.world = local;
      this.send({ t: 'world', world: local });
    } else {
      this.applyWorld(this.world);
      if (this.game.menu.open) this.game.menu.syncWeather();
      this.game.missions.toast('Погоду и время меняет хозяин комнаты');
    }
  }

  state() {
    const g = this.game;
    const w = g.walker;
    const c = g.car;
    const wp = w.mesh.position;
    const cp = c.mesh.position;
    const r = (v) => Math.round(v * 100) / 100;
    return [
      g.player.onFoot ? 0 : 1, c.carKind,
      r(wp.x), r(wp.y), r(wp.z), r(w.heading), r(w.vF), w.pose,
      r(cp.x), r(cp.y), r(cp.z), r(c.heading), r(c.vF), r(c.steer),
    ];
  }

  update(dt) {
    if (!this.online) return;
    this.syncBusy();
    for (const p of this.remotes.values()) p.update(dt);
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = SEND_EVERY;
      const s = this.state();
      const key = s.join();
      if (key !== this.lastState) { this.lastState = key; this.send({ t: 's', s }); }
    }
    this.worldT -= dt;
    if (this.worldT <= 0) {
      this.worldT = 0.25;
      this.syncWorld();
      const score = this.game.missions.score;
      if (score !== this.lastScore) { this.lastScore = score; this.send({ t: 'score', v: score }); this.renderList(); }
    }
  }

  // Машины и пешие игроки комнаты — для столкновений и NPC
  cars() {
    return [...this.remotes.values()].filter((r) => r.ready).map((r) => r.carState);
  }

  walkers() {
    return [...this.remotes.values()].filter((r) => r.ready && !r.driving).map((r) => ({ x: r.x, z: r.z }));
  }

  setHud(on) {
    this.shown = on;
    this.el.style.display = on && this.online ? 'block' : 'none';
  }

  renderList() {
    this.setHud(this.shown);
    this.el.textContent = '';
    if (!this.online) return;
    const line = (cls, left, right, color) => {
      const row = document.createElement('div');
      row.className = cls;
      const a = document.createElement('span');
      a.textContent = left;
      if (color) a.style.color = color;
      const b = document.createElement('span');
      b.textContent = right;
      row.append(a, b);
      this.el.appendChild(row);
    };
    line('row room', `Комната ${this.room}`, '');
    const all = [
      { id: this.id, name: `${this.want.name || 'Игрок'} (вы)`, score: this.game.missions.score, color: slotColor(this.slot) },
      ...this.remotes.values(),
    ].sort((a, b) => b.score - a.score);
    for (const p of all) line('row', `${p.id === this.host ? '♛ ' : ''}${p.name}`, `★ ${p.score}`, p.color);
  }
}
