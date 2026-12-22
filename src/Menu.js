import { CATEGORIES, ENTRIES, CatalogView } from './Catalog.js';
import { PRESETS } from './Weather.js';
import { PLAYER_CARS } from './Player.js';
import { createGraphicsPanel } from './Graphics.js';
import { MultiplayerPanel, MP_CSS } from './MultiplayerPanel.js';

// Меню по Esc: пауза, каталог объектов, быстрые настройки.
// Пока меню открыто, игра стоит; в каталоге модели рисуются тем же renderer'ом в область просмотра.
const CSS = `
#menu { position: fixed; inset: 0; z-index: 1000; display: none; font: 14px/1.4 system-ui, sans-serif; color: #e8eefc; }
#menu.open { display: block; }
#menu * { box-sizing: border-box; }
#menu .scrim { position: absolute; inset: 0; background: rgba(8,12,24,0.72); backdrop-filter: blur(3px); }
#menu.catalog-open .scrim { background: transparent; backdrop-filter: none; }
#menu .gfx { position: absolute; inset: 0; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 16px; overflow-y: auto; }
#menu.gfx-open .gfx { display: flex; }
#menu.gfx-open .main { display: none; }
#menu .gfx button { width: min(320px, 90vw); font-size: 14px; }
#menu .gfx .wrow button { width: auto; font-size: 13px; padding: 7px 4px; }
#menu .gfx .wrow { grid-template-columns: repeat(4, 1fr); }
#menu .gfx .weather button.on { background: rgba(255,214,120,0.22); border-color: rgba(255,214,120,0.7); }
#menu .gfx label span { width: 140px; }
#menu .gfx label b { width: 48px; text-align: right; font-weight: 600; color: #ffe6a3; }
#menu .gfx select { background: #1c2740; color: #e8eefc; border: 1px solid rgba(255,255,255,0.2); border-radius: 6px; padding: 3px 6px; }
#menu .gfx input[type=checkbox] { accent-color: #ffcf6e; width: 18px; height: 18px; }
#menu .gfx .note { font-size: 11.5px; color: #93a2c4; margin-top: 4px; }
#menu .main { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 16px; }
#menu h1 { margin: 0 0 8px; font-size: 30px; letter-spacing: 1px; color: #ffe6a3; text-shadow: 0 2px 10px rgba(0,0,0,0.5); }
#menu button { font: inherit; color: inherit; cursor: pointer; border: 1px solid rgba(255,255,255,0.18); background: rgba(255,255,255,0.07); border-radius: 10px; padding: 10px 16px; transition: background .15s, border-color .15s; }
#menu button:hover { background: rgba(255,214,120,0.18); border-color: rgba(255,214,120,0.6); }
#menu .main button { width: min(320px, 90vw); font-size: 16px; }
#menu .weather { width: min(320px, 90vw); border: 1px solid rgba(255,255,255,0.14); border-radius: 10px; padding: 10px 12px; background: rgba(255,255,255,0.04); }
#menu .weather .wtitle { font-size: 12px; text-transform: uppercase; letter-spacing: 1.2px; color: #ffcf6e; margin-bottom: 8px; }
#menu .weather .wrow { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 8px; }
#menu .main .weather button { width: auto; font-size: 13px; padding: 7px 6px; }
#menu .main .weather button.on { background: rgba(255,214,120,0.22); border-color: rgba(255,214,120,0.7); }
#menu .weather label { display: flex; align-items: center; gap: 8px; margin: 5px 0; font-size: 13px; color: #cdd7ee; }
#menu .weather label span { width: 80px; flex: none; }
#menu .weather input[type=range] { flex: 1; accent-color: #ffcf6e; min-width: 0; }
#menu .main button.primary { background: #c92a2a; border-color: #ff8a8a; }
#menu .main button.primary:hover { background: #e03a3a; }
#menu .help { margin-top: 10px; max-width: 420px; text-align: center; color: #aebbd8; font-size: 12.5px; }
#menu .catalog { position: absolute; inset: 0; display: none; flex-direction: column; }
#menu.catalog-open .catalog { display: flex; }
#menu.catalog-open .main { display: none; }
#menu header { display: flex; align-items: center; gap: 14px; padding: 10px 16px; background: #131b30; border-bottom: 1px solid rgba(255,255,255,0.1); }
#menu header h2 { margin: 0; font-size: 18px; color: #ffe6a3; flex: 1; }
#menu header .count { color: #8e9cbd; font-size: 12px; }
#menu .body { flex: 1; display: flex; min-height: 0; }
#menu nav { width: 290px; overflow-y: auto; background: #101729; border-right: 1px solid rgba(255,255,255,0.08); padding: 8px; flex: none; }
#menu nav h3 { margin: 12px 6px 4px; font-size: 12px; text-transform: uppercase; letter-spacing: 1.2px; color: #ffcf6e; }
#menu nav h3 small { color: #7d8aa8; font-weight: normal; }
#menu nav button { display: block; width: 100%; text-align: left; margin: 2px 0; padding: 7px 10px; font-size: 13px; background: transparent; border-color: transparent; }
#menu nav button.active { background: rgba(255,214,120,0.18); border-color: rgba(255,214,120,0.55); }
#menu .stage { flex: 1; min-width: 0; display: flex; flex-direction: column; }
#menu .view { flex: 1; min-height: 120px; cursor: grab; touch-action: none; position: relative; }
#menu .view.drag { cursor: grabbing; }
#menu .view .hint { position: absolute; left: 12px; bottom: 10px; font-size: 12px; color: rgba(255,255,255,0.55); pointer-events: none; text-shadow: 0 1px 4px #000; }
#menu .info { background: #131b30; border-top: 1px solid rgba(255,255,255,0.1); padding: 12px 16px; display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
#menu .info .text { flex: 1; min-width: 220px; }
#menu .info h4 { margin: 0 0 4px; font-size: 17px; color: #fff; }
#menu .info p { margin: 0; color: #b9c5e0; }
#menu .info .stats { color: #8e9cbd; font-size: 12px; margin-top: 6px; }
#menu .info .tools { display: flex; gap: 8px; flex: none; }
#menu aside { width: 270px; flex: none; overflow-y: auto; background: #101729; border-left: 1px solid rgba(255,255,255,0.08); padding: 10px 14px 16px; }
#menu aside h3 { margin: 4px 0 10px; font-size: 12px; text-transform: uppercase; letter-spacing: 1.2px; color: #ffcf6e; display: flex; justify-content: space-between; align-items: center; }
#menu aside h3 button { padding: 3px 9px; font-size: 12px; }
#menu .ctl { display: flex; align-items: center; gap: 8px; margin: 7px 0; font-size: 13px; color: #cdd7ee; }
#menu .ctl > span { flex: 1; min-width: 0; }
#menu .ctl input[type=range] { width: 120px; accent-color: #ffcf6e; }
#menu .ctl output { width: 38px; text-align: right; color: #8e9cbd; font-size: 12px; font-variant-numeric: tabular-nums; }
#menu .ctl input[type=color] { width: 46px; height: 26px; padding: 0; border: 1px solid rgba(255,255,255,0.25); border-radius: 6px; background: none; cursor: pointer; }
#menu .ctl input[type=checkbox] { width: 18px; height: 18px; accent-color: #ffcf6e; }
#menu .ctl select, #menu .ctl input[type=number] { background: #1b2540; color: #e8eefc; border: 1px solid rgba(255,255,255,0.2); border-radius: 6px; padding: 4px 6px; font: inherit; width: 120px; }
#menu .ctl input[type=number] { width: 70px; }
#menu .ctl .dice { padding: 3px 8px; }
#menu .noparams { color: #7d8aa8; font-size: 13px; }
@media (max-width: 760px) {
  #menu aside { width: 100%; max-height: 30vh; border-left: 0; border-top: 1px solid rgba(255,255,255,0.08); }
  #menu .body { flex-direction: column; }
  #menu nav { width: 100%; max-height: 32vh; border-right: 0; border-bottom: 1px solid rgba(255,255,255,0.08); }
  #menu .view { min-height: 36vh; }
}
`;

export class Menu {
  constructor(game) {
    this.game = game;
    this.open = false;
    this.view = 'main';
    this.catalog = null; // создаётся при первом открытии
    this.current = null;

    const style = document.createElement('style');
    style.textContent = CSS + MP_CSS;
    document.head.appendChild(style);

    const root = document.createElement('div');
    root.id = 'menu';
    root.innerHTML = `
      <div class="scrim"></div>
      <div class="main">
        <h1>Пауза</h1>
        <button class="primary" data-act="resume">Продолжить (Esc)</button>
        <button data-act="mp">Мультиплеер и человечек</button>
        <button data-act="catalog">Каталог объектов</button>
        <button data-act="newdistrict">Новый район (R)</button>
        <div class="weather">
          <div class="wtitle">Погода (B)</div>
          <div class="wrow">${PRESETS.map((p, i) => `<button data-weather="${i}">${p.name}</button>`).join('')}</div>
          <label><span>Снегопад</span><input type="range" id="w-snow" min="0" max="1" step="0.01"></label>
          <label><span>Ветер</span><input type="range" id="w-wind" min="0" max="1" step="0.01"></label>
        </div>
        <button data-act="graphics">Настройки графики</button>
        <button data-act="car">Машина: —</button>
        <button data-act="sound">Звук: вкл (M)</button>
        <button data-act="daynight">Ночь / день (N)</button>
        <div class="help">W/S — газ и тормоз · A/D — руль · Shift — ручник, пешком бег · Пробел — прыжок · E — выйти из машины / сесть<br>Мышь (зажать) — вращать камеру, колесо — дистанция · H — гудок, пешком помахать</div>
      </div>
      <div class="catalog">
        <header>
          <button data-act="back">← Назад</button>
          <h2>Каталог объектов</h2>
          <span class="count"></span>
        </header>
        <div class="body">
          <nav></nav>
          <section class="stage">
            <div class="view"><div class="hint">Мышь — вращать · колесо — приблизить · клик — выбрать элемент (ещё клик — глубже) · Del — удалить · Ctrl+Z — вернуть</div></div>
            <div class="info">
              <div class="text"><h4></h4><p></p><div class="stats"></div></div>
              <div class="tools"><button data-act="night">☾ Ночью</button></div>
            </div>
          </section>
          <aside><h3>Параметры <button data-act="reset">Сбросить</button></h3><div class="ctls"></div></aside>
        </div>
      </div>`;
    document.body.appendChild(root);
    this.root = root;
    this.gfxPanel = createGraphicsPanel(game, () => this.showMain());
    root.appendChild(this.gfxPanel);
    this.mpPanel = new MultiplayerPanel(game, this);
    root.appendChild(this.mpPanel.el);
    this.viewEl = root.querySelector('.view');
    this.nameEl = root.querySelector('.info h4');
    this.descEl = root.querySelector('.info p');
    this.statsEl = root.querySelector('.info .stats');
    this.navEl = root.querySelector('nav');
    this.ctlsEl = root.querySelector('.ctls');
    this.values = {}; // значения параметров по индексу объекта
    this.snowSlider = root.querySelector('#w-snow');
    this.windSlider = root.querySelector('#w-wind');
    this.snowSlider.addEventListener('input', () => { this.game.weather.setSnow(Number(this.snowSlider.value)); this.syncWeather(true); });
    this.windSlider.addEventListener('input', () => { this.game.weather.setWind(Number(this.windSlider.value)); this.syncWeather(true); });
    this.soundBtn = root.querySelector('[data-act="sound"]');
    root.querySelector('.count').textContent = `${ENTRIES.length} объектов`;

    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.weather !== undefined) { this.game.weather.setPreset(Number(b.dataset.weather)); this.syncWeather(); return; }
      if (b.dataset.item !== undefined) return this.select(Number(b.dataset.item));
      const act = b.dataset.act;
      if (act === 'resume') this.close();
      else if (act === 'catalog') this.openCatalog();
      else if (act === 'back') this.showMain();
      else if (act === 'graphics') { this.view = 'gfx'; this.gfxPanel.sync(); this.root.classList.add('gfx-open'); }
      else if (act === 'mp') this.openMultiplayer();
      else if (act === 'newdistrict') { this.game.newDistrict(); this.close(); }
      else if (act === 'car') {
        const keys = Object.keys(PLAYER_CARS);
        const p = this.game.car;
        p.setCar(keys[(keys.indexOf(p.carKind) + 1) % keys.length]);
        this.refresh();
      } else if (act === 'sound') { this.game.hudMute(this.game.audio.toggleMute()); this.refresh(); }
      else if (act === 'daynight') { this.game.dayNight.toggle(); this.game.hudMute(this.game.audio.muted); }
      else if (act === 'night') this.toggleNight();
      else if (act === 'reset') { delete this.values[this.current]; this.select(this.current, true); }
    });

    // Вращение модели мышью/пальцем и зум колесом
    let drag = null;
    this.viewEl.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
      this.viewEl.setPointerCapture(e.pointerId);
      this.viewEl.classList.add('drag');
    });
    this.viewEl.addEventListener('pointermove', (e) => {
      if (!drag || !this.catalog) return;
      this.catalog.orbit(e.clientX - drag.x, e.clientY - drag.y);
      drag.x = e.clientX;
      drag.y = e.clientY;
    });
    const end = () => { drag = null; this.viewEl.classList.remove('drag'); };
    // Клик без движения — выбор элемента модели
    this.viewEl.addEventListener('pointerup', (e) => {
      if (drag && this.catalog && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) {
        const r = this.viewEl.getBoundingClientRect();
        this.catalog.pick(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
        this.updateStats();
      }
      end();
    });
    this.viewEl.addEventListener('pointercancel', end);
    this.viewEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.catalog) this.catalog.zoom(e.deltaY);
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (this.open && this.view === 'catalog' && this.catalog && !(e.target instanceof HTMLInputElement && ['text', 'number'].includes(e.target.type))) {
        if (e.code === 'Delete' || e.code === 'Backspace') {
          e.preventDefault();
          if (this.catalog.deleteSelected()) this.updateStats();
          return;
        }
        if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          if (this.catalog.undo()) this.updateStats();
          return;
        }
      }
      if (e.code !== 'Escape' || e.repeat) return;
      if (!this.open) this.openMenu();
      else if (this.view !== 'main') this.showMain();
      else this.close();
    });
  }

  // Показывает текущую погоду в кнопках и ползунках
  syncWeather(fromSlider = false) {
    const w = this.game.weather;
    if (!fromSlider) {
      this.snowSlider.value = w.targetSnow;
      this.windSlider.value = w.targetWind;
    }
    this.root.querySelectorAll('[data-weather]').forEach((b) => b.classList.toggle('on', Number(b.dataset.weather) === w.preset));
  }

  // Панель заданий прячем, пока открыто меню
  setHud(on) {
    const el = document.getElementById('mis');
    if (el) el.style.display = on ? '' : 'none';
    if (this.game.minimap) this.game.minimap.setVisible(on);
    this.game.net.setHud(on);
  }

  refresh() {
    this.syncWeather();
    this.root.querySelector('[data-act="car"]').textContent = `Машина: ${PLAYER_CARS[this.game.car.carKind].name}`;
    this.soundBtn.textContent = `Звук: ${this.game.audio.muted ? 'выкл' : 'вкл'} (M)`;
  }

  openMenu() {
    this.open = true;
    const g = this.game;
    g.input.enabled = false;
    g.input.keys.clear(); // отпущенные при паузе клавиши не должны «залипнуть»
    g.camDrag = false;
    this.refresh();
    this.showMain();
    this.root.classList.add('open');
    this.setHud(false);
  }

  close() {
    if (this.view === 'catalog') this.leaveCatalog();
    this.open = false;
    this.root.classList.remove('open', 'catalog-open', 'gfx-open', 'mp-open');
    if (this.root.contains(document.activeElement)) document.activeElement.blur(); // пробел в игре не должен жать кнопку меню
    this.setHud(true);
    this.game.input.enabled = true;
    this.game.input.keys.clear();
  }

  showMain() {
    if (this.view === 'catalog') this.leaveCatalog();
    this.view = 'main';
    this.root.classList.remove('catalog-open', 'gfx-open', 'mp-open');
  }

  openMultiplayer() {
    if (!this.open) this.openMenu();
    this.view = 'mp';
    this.root.classList.add('mp-open');
    this.mpPanel.sync();
  }

  openCatalog() {
    if (!this.catalog) {
      this.catalog = new CatalogView(this.game);
      this.buildNav();
    }
    this.view = 'catalog';
    this.root.classList.add('catalog-open');
    if (this.current === null) this.select(0);
    else this.select(this.current);
  }

  leaveCatalog() {
    // Возвращаем игре её освещение (в каталоге можно включать «ночь» только для просмотра)
    if (this.catalog) {
      this.catalog.setNight(false);
      this.catalog.restoreGame();
    }
    this.view = 'main';
    this.nightBtnState(false);
  }

  buildNav() {
    const frag = document.createDocumentFragment();
    for (const cat of CATEGORIES) {
      const items = ENTRIES.map((e, i) => [e, i]).filter(([e]) => e.cat === cat.id);
      const h = document.createElement('h3');
      h.innerHTML = `${cat.icon} ${cat.title} <small>(${items.length})</small>`;
      frag.appendChild(h);
      for (const [e, i] of items) {
        const b = document.createElement('button');
        b.dataset.item = String(i);
        b.textContent = e.name;
        frag.appendChild(b);
      }
    }
    this.navEl.appendChild(frag);
  }

  defaults(entry) {
    const v = {};
    for (const p of entry.params) v[p.key] = p.value;
    return v;
  }

  select(i, keepCamera = false) {
    this.current = i;
    const entry = ENTRIES[i];
    if (!this.values[i]) this.values[i] = this.defaults(entry);
    this.buildControls(entry, this.values[i]);
    this.navEl.querySelectorAll('button').forEach((b) => b.classList.toggle('active', Number(b.dataset.item) === i));
    this.rebuild(keepCamera);
  }

  // Перестраивает модель по текущим значениям параметров
  rebuild(keepCamera) {
    const entry = ENTRIES[this.current];
    const stats = this.catalog.show(entry, this.values[this.current], keepCamera);
    this.nameEl.textContent = entry.name;
    this.descEl.textContent = entry.desc;
    this.updateStats();
    const active = this.navEl.querySelector('button.active');
    if (active) active.scrollIntoView({ block: 'nearest' });
  }

  // Строка статистики: вся модель и выбранный элемент
  updateStats() {
    const c = this.catalog;
    const s = c.size;
    const st = c.stats;
    let text = `Мешей: ${st.meshes} · Треугольников: ${st.triangles.toLocaleString('ru-RU')} · Размер: ${s.x.toFixed(1)} × ${s.y.toFixed(1)} × ${s.z.toFixed(1)}`;
    if (c.selected) {
      const sel = c.countOf(c.selected);
      text += ` · Выбрано: ${c.selected.name || c.selected.type} (мешей ${sel.meshes}) — Del удалить`;
    }
    this.statsEl.textContent = text;
  }

  buildControls(entry, vals) {
    const box = this.ctlsEl;
    box.textContent = '';
    if (!entry.params.length) {
      box.innerHTML = '<div class="noparams">У этого объекта нет настраиваемых параметров.</div>';
      return;
    }
    const changed = () => {
      if (this.pending) return;
      this.pending = requestAnimationFrame(() => { this.pending = 0; this.rebuild(true); });
    };
    for (const p of entry.params) {
      const row = document.createElement('label');
      row.className = 'ctl';
      const name = document.createElement('span');
      name.textContent = p.label;
      row.appendChild(name);
      let input;
      if (p.type === 'range') {
        input = document.createElement('input');
        input.type = 'range';
        input.min = p.min; input.max = p.max; input.step = p.step; input.value = vals[p.key];
        const out = document.createElement('output');
        const fmt = () => { out.textContent = Number(input.value).toFixed(p.step < 0.1 ? 2 : p.step < 1 ? 1 : 0); };
        fmt();
        input.addEventListener('input', () => { vals[p.key] = Number(input.value); fmt(); changed(); });
        row.append(input, out);
      } else if (p.type === 'color') {
        input = document.createElement('input');
        input.type = 'color';
        input.value = vals[p.key];
        input.addEventListener('input', () => { vals[p.key] = input.value; changed(); });
        row.appendChild(input);
      } else if (p.type === 'check') {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = vals[p.key];
        input.addEventListener('change', () => { vals[p.key] = input.checked; changed(); });
        row.appendChild(input);
      } else if (p.type === 'select') {
        input = document.createElement('select');
        for (const [val, label] of p.options) input.add(new Option(label, val));
        input.value = vals[p.key];
        input.addEventListener('change', () => { vals[p.key] = input.value; changed(); });
        row.appendChild(input);
      } else if (p.type === 'seed') {
        input = document.createElement('input');
        input.type = 'number';
        input.min = 1; input.max = 9999; input.value = vals[p.key];
        input.addEventListener('input', () => { vals[p.key] = Math.max(1, Math.floor(Number(input.value) || 1)); changed(); });
        const dice = document.createElement('button');
        dice.type = 'button';
        dice.className = 'dice';
        dice.textContent = '🎲';
        dice.addEventListener('click', (e) => {
          e.preventDefault();
          vals[p.key] = 1 + Math.floor(Math.random() * 999);
          input.value = vals[p.key];
          changed();
        });
        row.append(input, dice);
      }
      box.appendChild(row);
    }
  }

  toggleNight() {
    const n = !this.catalog.night;
    this.catalog.setNight(n);
    this.nightBtnState(n);
  }

  nightBtnState(n) {
    const b = this.root.querySelector('[data-act="night"]');
    if (b) b.textContent = n ? '☀ Днём' : '☾ Ночью';
  }

  // Кадр на паузе: каталог рисует модель, иначе — замороженная сцена игры
  frame(dt) {
    const g = this.game;
    g.audio.update(dt, 0, false); // мотор на холостых
    if (this.view === 'catalog' && this.catalog) this.catalog.render(dt, this.viewEl.getBoundingClientRect());
    else g.render();
  }
}
