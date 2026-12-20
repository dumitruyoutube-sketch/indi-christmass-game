// Настройки графики: пресеты качества, отдельные параметры, сохранение в localStorage,
// счётчик FPS и панель настроек для меню.
const KEY = 'gfxSettings';

export const PRESETS = {
  low: { name: 'Низкое', shadows: false, shadowSize: 512, shadowHalfRate: false, reflections: false, pixelRatio: 1, adaptive: true, snow: 0.3, pedestrians: 14, far: 220 },
  medium: { name: 'Среднее', shadows: true, shadowSize: 1024, shadowHalfRate: true, reflections: true, pixelRatio: 1, adaptive: true, snow: 0.55, pedestrians: 24, far: 350 },
  high: { name: 'Высокое', shadows: true, shadowSize: 1024, shadowHalfRate: false, reflections: true, pixelRatio: 1.5, adaptive: true, snow: 0.7, pedestrians: 36, far: 600 },
  ultra: { name: 'Ультра', shadows: true, shadowSize: 2048, shadowHalfRate: false, reflections: true, pixelRatio: 2, adaptive: false, snow: 1, pedestrians: 36, far: 700 },
};

const DEFAULTS = { quality: 'high', ...PRESETS.high, fps: false, minimap: true, aa: true };

// Параметры, из которых состоит пресет (остальные — «чистые» настройки интерфейса)
const PRESET_KEYS = ['shadows', 'shadowSize', 'shadowHalfRate', 'reflections', 'pixelRatio', 'adaptive', 'snow', 'pedestrians', 'far'];

export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULTS, ...raw };
  } catch (e) {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* нет хранилища */ }
}

// Применяет настройки к игре. Вызывается при старте и при каждом изменении в меню.
export function applyGraphics(game) {
  const s = game.gfx;
  const r = game.renderer;
  game.maxRatio = Math.min(window.devicePixelRatio, s.pixelRatio);
  game.ratio = Math.min(game.ratio ?? game.maxRatio, game.maxRatio);
  if (!s.adaptive) game.ratio = game.maxRatio;
  r.setPixelRatio(game.ratio);
  r.setSize(window.innerWidth, window.innerHeight);

  if (game.sun) {
    game.sun.castShadow = s.shadows;
    if (game.sun.shadow.mapSize.x !== s.shadowSize) {
      game.sun.shadow.mapSize.set(s.shadowSize, s.shadowSize);
      if (game.sun.shadow.map) { game.sun.shadow.map.dispose(); game.sun.shadow.map = null; }
    }
  }
  r.shadowMap.autoUpdate = !(s.shadows && s.shadowHalfRate);
  game.camera.far = s.far;
  game.camera.updateProjectionMatrix();
  if (game.roadPuddles) game.roadPuddles.mesh.visible = s.reflections;
  if (game.snow) game.snow.setDensity(s.snow);
  if (game.pedestrians) game.pedestrians.setActive(s.pedestrians);
  if (game.minimap) game.minimap.setEnabled(s.minimap);
  if (game.fpsCounter) game.fpsCounter.setVisible(s.fps);
}

// Счётчик кадров в углу: FPS, время кадра, число draw call и треугольников
export class FpsCounter {
  constructor(game) {
    this.game = game;
    const style = document.createElement('style');
    style.textContent = '#fps { position: fixed; top: 10px; left: 10px; z-index: 20; display: none; pointer-events: none; font: 600 12px/1.35 ui-monospace, Consolas, monospace; color: #b9ffb9; background: rgba(0,0,0,.55); padding: 5px 8px; border-radius: 6px; white-space: pre; }';
    document.head.appendChild(style);
    this.el = document.createElement('div');
    this.el.id = 'fps';
    document.body.appendChild(this.el);
    this.frames = 0;
    this.time = 0;
    this.worst = 0;
    this.visible = false;
  }

  setVisible(v) {
    this.visible = v;
    this.el.style.display = v ? 'block' : 'none';
  }

  // raw — реальное время кадра (сек)
  tick(raw) {
    if (!this.visible || raw > 0.5) return;
    this.frames++;
    this.time += raw;
    this.worst = Math.max(this.worst, raw);
    if (this.time < 0.5) return;
    const g = this.game;
    const fps = this.frames / this.time;
    const info = g.renderer.info;
    this.el.style.color = fps >= 50 ? '#b9ffb9' : fps >= 30 ? '#ffe58a' : '#ff9a9a';
    this.el.textContent =
      `${fps.toFixed(0)} FPS · ${((this.time / this.frames) * 1000).toFixed(1)} мс (макс ${(this.worst * 1000).toFixed(0)})\n` +
      `${info.render.calls} вызовов · ${(info.render.triangles / 1000).toFixed(0)}k △\n` +
      `разрешение ×${g.ratio.toFixed(2)}`;
    this.frames = 0;
    this.time = 0;
    this.worst = 0;
  }
}

// Панель настроек для меню: возвращает DOM-элемент (в стиле блока погоды)
export function createGraphicsPanel(game, onBack) {
  const root = document.createElement('div');
  root.className = 'gfx';
  const s = () => game.gfx;
  const change = (patch, custom = true) => {
    Object.assign(game.gfx, patch);
    if (custom) game.gfx.quality = 'custom';
    saveSettings(game.gfx);
    applyGraphics(game);
    sync();
  };

  root.innerHTML = `
    <h1>Графика</h1>
    <div class="weather">
      <div class="wtitle">Качество</div>
      <div class="wrow">${Object.entries(PRESETS).map(([k, p]) => `<button data-q="${k}">${p.name}</button>`).join('')}</div>
    </div>
    <div class="weather">
      <div class="wtitle">Параметры</div>
      <label><span>Тени</span><input type="checkbox" data-k="shadows"></label>
      <label><span>Тени через кадр</span><input type="checkbox" data-k="shadowHalfRate"></label>
      <label><span>Качество теней</span><select data-k="shadowSize"><option value="512">512</option><option value="1024">1024</option><option value="2048">2048</option></select></label>
      <label><span>Отражения в лужах</span><input type="checkbox" data-k="reflections"></label>
      <label><span>Макс. разрешение</span><input type="range" data-k="pixelRatio" min="0.5" max="2" step="0.25"><b data-v="pixelRatio"></b></label>
      <label><span>Авто-разрешение</span><input type="checkbox" data-k="adaptive"></label>
      <label><span>Дальность</span><input type="range" data-k="far" min="150" max="700" step="50"><b data-v="far"></b></label>
      <label><span>Снегопад (частицы)</span><input type="range" data-k="snow" min="0" max="1" step="0.05"><b data-v="snow"></b></label>
      <label><span>Пешеходы</span><input type="range" data-k="pedestrians" min="2" max="36" step="2"><b data-v="pedestrians"></b></label>
      <label><span>Сглаживание (MSAA)</span><input type="checkbox" data-k="aa"></label>
      <div class="note">Сглаживание применяется после перезагрузки страницы.</div>
    </div>
    <div class="weather">
      <div class="wtitle">Интерфейс</div>
      <label><span>Счётчик FPS (F)</span><input type="checkbox" data-k="fps"></label>
      <label><span>Мини-карта</span><input type="checkbox" data-k="minimap"></label>
    </div>
    <button data-act="gfxback">← Назад</button>`;

  const controls = [...root.querySelectorAll('[data-k]')];
  const values = [...root.querySelectorAll('[data-v]')];
  const fmt = { pixelRatio: (v) => `×${v}`, far: (v) => `${v} м`, snow: (v) => `${Math.round(v * 100)}%`, pedestrians: (v) => `${v}` };

  function sync() {
    for (const c of controls) {
      const v = s()[c.dataset.k];
      if (c.type === 'checkbox') c.checked = !!v;
      else c.value = v;
    }
    for (const b of values) b.textContent = fmt[b.dataset.v](s()[b.dataset.v]);
    root.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', b.dataset.q === s().quality));
  }

  root.addEventListener('input', (e) => {
    const c = e.target.closest('[data-k]');
    if (!c) return;
    const k = c.dataset.k;
    const v = c.type === 'checkbox' ? c.checked : Number(c.value);
    if (k === 'aa') {
      change({ aa: v }, false);
      if (window.confirm('Сглаживание применится после перезагрузки страницы. Перезагрузить сейчас?')) location.reload();
      return;
    }
    change({ [k]: v }, PRESET_KEYS.includes(k));
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.q) {
      const p = PRESETS[b.dataset.q];
      const patch = { quality: b.dataset.q };
      for (const k of PRESET_KEYS) patch[k] = p[k];
      Object.assign(game.gfx, patch);
      saveSettings(game.gfx);
      applyGraphics(game);
      sync();
    } else if (b.dataset.act === 'gfxback') onBack();
  });
  root.sync = sync;
  sync();
  return root;
}
