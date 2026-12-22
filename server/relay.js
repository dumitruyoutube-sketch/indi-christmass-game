import { WebSocketServer } from 'ws';

// Сервер мультиплеера: комнаты по коду, до MAX_PLAYERS человек. Сам игру не считает — проверяет
// сообщения и пересылает их остальным в комнате. Мир комнаты (район, время суток, погода) задаёт
// хозяин: первый вошедший; когда он уходит, хозяином становится следующий.
export const MP_PATH = '/mp';
const MAX_PLAYERS = 12;
const MAX_ROOMS = 200;
const MAX_MSG_PER_SEC = 60;
const CARS = ['bus', 'mini', 'taxi', 'police', 'plow'];

const num = (v, lo, hi, def = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max) : '');
const r2 = (v) => Math.round(v * 100) / 100;

export const cleanRoom = (v) => text(v, 16).toUpperCase().replace(/[^A-ZА-ЯЁ0-9_-]/g, '') || 'MAIN';

function cleanLook(l) {
  const o = l && typeof l === 'object' ? l : {};
  return { id: text(o.id, 16), coat: Math.round(num(o.coat, 0, 0xffffff, 0xc0392b)) };
}

function cleanWorld(w, prev) {
  const o = w && typeof w === 'object' ? w : {};
  return {
    seed: Math.floor(num(o.seed, 0, 1e9, prev.seed)),
    night: num(o.night, 0, 1, prev.night) > 0.5 ? 1 : 0,
    snow: r2(num(o.snow, 0, 1, prev.snow)),
    wind: r2(num(o.wind, 0, 1, prev.wind)),
    preset: Math.round(num(o.preset, -1, 3, prev.preset)),
  };
}

// Состояние игрока: [пешком 0 / в машине 1, вид машины, человечек x y z курс скорость поза, машина x y z курс скорость руль]
function cleanState(s) {
  if (!Array.isArray(s) || s.length !== 14) return null;
  const pos = (v) => r2(num(v, -100, 100));
  const ang = (v) => r2(num(v, -1e4, 1e4));
  return [
    s[0] ? 1 : 0, CARS.includes(s[1]) ? s[1] : 'bus',
    pos(s[2]), pos(s[3]), pos(s[4]), ang(s[5]), r2(num(s[6], -20, 20)), Math.round(num(s[7], 0, 3)),
    pos(s[8]), pos(s[9]), pos(s[10]), ang(s[11]), r2(num(s[12], -30, 30)), r2(num(s[13], -1, 1)),
  ];
}

export function attachRelay(httpServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  const rooms = new Map(); // код → {code, world, host, players: Map(id → player)}
  let nextId = 1;

  // Только свой путь: остальные upgrade-запросы (HMR у Vite) не трогаем
  httpServer.on('upgrade', (req, socket, head) => {
    if ((req.url || '').split('?')[0] !== MP_PATH) return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
  const cast = (room, msg, except) => {
    const data = JSON.stringify(msg);
    for (const p of room.players.values()) if (p.id !== except && p.ws.readyState === 1) p.ws.send(data);
  };
  const pub = (p) => ({ id: p.id, slot: p.slot, name: p.name, look: p.look, score: p.score, s: p.s });

  function join(ws, m) {
    const code = cleanRoom(m.room);
    let room = rooms.get(code);
    if (!room) {
      if (rooms.size >= MAX_ROOMS) { send(ws, { t: 'error', text: 'Сервер переполнен' }); return null; }
      room = { code, world: cleanWorld(m.world, { seed: 1, night: 0, snow: 0.3, wind: 0.15, preset: 1 }), host: 0, players: new Map() };
      rooms.set(code, room);
    }
    if (room.players.size >= MAX_PLAYERS) { send(ws, { t: 'error', text: 'В комнате нет мест' }); return null; }
    const taken = new Set([...room.players.values()].map((p) => p.slot));
    let slot = 0;
    while (taken.has(slot)) slot++;
    const p = { ws, room, id: nextId++, slot, name: text(m.name, 16) || 'Игрок', look: cleanLook(m.look), score: 0, s: null };
    if (!room.host) room.host = p.id;
    send(ws, { t: 'welcome', id: p.id, slot, room: code, host: room.host, world: room.world, players: [...room.players.values()].map(pub) });
    room.players.set(p.id, p);
    cast(room, { t: 'join', p: pub(p) }, p.id);
    return p;
  }

  function leave(p) {
    const room = p.room;
    room.players.delete(p.id);
    if (!room.players.size) { rooms.delete(room.code); return; }
    if (room.host === p.id) room.host = room.players.keys().next().value;
    cast(room, { t: 'leave', id: p.id, host: room.host });
  }

  wss.on('connection', (ws) => {
    let me = null;
    let budget = MAX_MSG_PER_SEC;
    ws.alive = true;
    const refill = setInterval(() => { budget = MAX_MSG_PER_SEC; }, 1000);
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('close', () => { clearInterval(refill); if (me) leave(me); me = null; });
    ws.on('message', (raw) => {
      if (budget-- <= 0) return;
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (!me) { if (m.t === 'join') me = join(ws, m); return; }
      const room = me.room;
      if (m.t === 's') {
        const s = cleanState(m.s);
        if (s) { me.s = s; cast(room, { t: 's', id: me.id, s }, me.id); }
      } else if (m.t === 'look') {
        me.look = cleanLook(m.look);
        cast(room, { t: 'look', id: me.id, look: me.look }, me.id);
      } else if (m.t === 'score') {
        me.score = Math.floor(num(m.v, 0, 1e7));
        cast(room, { t: 'score', id: me.id, v: me.score }, me.id);
      } else if (m.t === 'ev' && (m.k === 'horn' || m.k === 'wave')) {
        cast(room, { t: 'ev', id: me.id, k: m.k }, me.id);
      } else if (m.t === 'world' && room.host === me.id) {
        room.world = cleanWorld(m.world, room.world);
        cast(room, { t: 'world', world: room.world }, me.id);
      }
    });
  });

  // Оборванные соединения (уснувший ноутбук, пропавшая сеть) отключаем
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 15000);
  httpServer.on('close', () => { clearInterval(beat); for (const ws of wss.clients) ws.terminate(); });
  return { wss, rooms };
}
