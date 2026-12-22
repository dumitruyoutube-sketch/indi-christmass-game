import { CHARACTERS, characterOf, loadLook, drawPortraits } from './Characters.js';

// Экран меню «Мультиплеер»: имя, комната, выбор человечка и цвета одежды.
export const MP_CSS = `
#menu .mp { position: absolute; inset: 0; display: none; overflow-y: auto; padding: 16px; }
#menu.mp-open .mp { display: flex; }
#menu.mp-open .main { display: none; }
#menu .mp .box { margin: auto; width: min(620px, 100%); display: flex; flex-direction: column; gap: 12px; }
#menu .mp h1 { text-align: center; margin: 0; }
#menu .mp .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
#menu .mp .fields label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: #cdd7ee; }
#menu .mp input[type=text] { font: inherit; font-size: 16px; color: #e8eefc; background: #1b2540; border: 1px solid rgba(255,255,255,0.2); border-radius: 8px; padding: 9px 12px; width: 100%; }
#menu .mp .people { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 8px; }
#menu .mp .people button { padding: 6px 4px 8px; font-size: 13px; display: flex; flex-direction: column; align-items: center; gap: 4px; }
#menu .mp .people canvas { width: 72px; height: 90px; border-radius: 6px; }
#menu .mp .people button[aria-pressed=true] { background: rgba(255,214,120,0.22); border-color: #ffd678; }
#menu .mp .coat { display: flex; align-items: center; gap: 10px; font-size: 14px; color: #cdd7ee; }
#menu .mp .coat input { width: 52px; height: 30px; padding: 0; border: 1px solid rgba(255,255,255,0.25); border-radius: 6px; background: none; cursor: pointer; }
#menu .mp .status { min-height: 20px; text-align: center; color: #ffe6a3; }
#menu .mp .acts { display: flex; flex-wrap: wrap; gap: 8px; }
#menu .mp .acts button { flex: 1 1 150px; }
#menu .mp .acts .primary { background: #c92a2a; border-color: #ff8a8a; }
#menu .mp .note { font-size: 12.5px; color: #aebbd8; text-align: center; }
#menu .mp [hidden] { display: none; }
`;

const toHex = (n) => '#' + n.toString(16).padStart(6, '0');
const randomRoom = () => Array.from({ length: 4 }, () => 'ABCDEFGHKMNPRSTUVWXYZ'[Math.floor(Math.random() * 21)]).join('');

export class MultiplayerPanel {
  constructor(game, menu) {
    this.game = game;
    this.menu = menu;
    this.look = loadLook();
    const el = document.createElement('div');
    el.className = 'mp';
    el.innerHTML = `
      <div class="box">
        <h1>Мультиплеер</h1>
        <div class="fields">
          <label>Ваше имя<input type="text" name="nick" maxlength="16" autocomplete="off" spellcheck="false"></label>
          <label>Комната<input type="text" name="room" maxlength="16" autocomplete="off" spellcheck="false"></label>
        </div>
        <div class="people"></div>
        <label class="coat"><input type="color"> Цвет одежды</label>
        <div class="status" role="status"></div>
        <div class="acts">
          <button class="primary" data-mp="join">Подключиться</button>
          <button data-mp="link">Скопировать ссылку</button>
          <button data-mp="leave">Выйти из комнаты</button>
          <button data-act="back">← Назад</button>
        </div>
        <div class="note">Друзья попадут к вам, если введут то же название комнаты или откроют вашу ссылку. Первый вошедший — хозяин: он меняет район, погоду и время суток.</div>
      </div>`;
    this.el = el;
    const $ = (s) => el.querySelector(s);
    this.nick = $('[name=nick]');
    this.room = $('[name=room]');
    this.coat = $('.coat input');
    this.statusEl = $('.status');
    this.btn = { join: $('[data-mp=join]'), link: $('[data-mp=link]'), leave: $('[data-mp=leave]') };
    try { this.nick.value = localStorage.getItem('playerName') || ''; } catch (e) { /* нет хранилища */ }
    const invited = new URLSearchParams(location.search).get('room');
    this.room.value = invited || randomRoom();

    const people = $('.people');
    this.cards = CHARACTERS.map((c) => {
      const b = document.createElement('button');
      const cv = document.createElement('canvas');
      cv.width = 144;
      cv.height = 180;
      b.append(cv, c.name);
      b.addEventListener('click', () => this.pick({ id: c.id, coat: c.colors.coat }));
      people.appendChild(b);
      return b;
    });
    this.coat.addEventListener('input', () => this.pick({ id: this.look.id, coat: parseInt(this.coat.value.slice(1), 16) }));
    this.coat.addEventListener('change', () => this.portraits());
    this.btn.join.addEventListener('click', () => this.join());
    this.btn.leave.addEventListener('click', () => { game.net.disconnect(); this.sync(); });
    this.btn.link.addEventListener('click', () => this.copyLink());
    for (const i of [this.nick, this.room]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.join(); });
    game.net.onStatus = () => this.sync();
    // Пришли по приглашению: сразу показываем выбор человечка
    if (invited) setTimeout(() => menu.openMultiplayer());
  }

  pick(look) {
    this.look = look;
    this.game.net.setLook(look);
    this.sync();
  }

  join() {
    const name = this.nick.value.trim() || characterOf(this.look.id).name;
    try { localStorage.setItem('playerName', this.nick.value.trim()); } catch (e) { /* нет хранилища */ }
    this.game.net.connect({ name, room: this.room.value, look: this.look });
  }

  async copyLink() {
    const url = new URL(location.href);
    url.search = new URLSearchParams({ room: this.game.net.room });
    try {
      await navigator.clipboard.writeText(url.href);
      this.statusEl.textContent = 'Ссылка скопирована';
    } catch (e) {
      this.statusEl.textContent = url.href; // буфер недоступен (http по сети) — показываем ссылку
    }
  }

  portraits() {
    drawPortraits(this.game.renderer, this.cards.map((b) => b.firstChild), { [this.look.id]: this.look.coat });
    this.drawn = true;
  }

  sync() {
    const net = this.game.net;
    this.cards.forEach((b, i) => b.setAttribute('aria-pressed', String(CHARACTERS[i].id === this.look.id)));
    this.coat.value = toHex(this.look.coat);
    this.nick.disabled = this.room.disabled = net.online;
    if (net.online) this.room.value = net.room;
    this.btn.join.hidden = net.online;
    this.btn.link.hidden = this.btn.leave.hidden = !net.online;
    this.statusEl.textContent = net.status;
    if (!this.drawn && this.menu.view === 'mp') this.portraits();
  }
}
