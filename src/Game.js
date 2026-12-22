import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Input } from './Input.js';
import { Player } from './Player.js';
import { Enemy } from './Enemy.js';
import { Snow } from './Snow.js';
import { Stars } from './Stars.js';
import { updatePonds } from './Pond.js';
import { Splash } from './Splash.js';
import { Snowmen } from './Snowmen.js';
import { Drifts } from './Drifts.js';
import { Missions } from './Missions.js';
import { Weather } from './Weather.js';
import { RoofSnow } from './RoofSnow.js';
import { Menu } from './Menu.js';
import { createRoadPuddles, updateRoadPuddles, inPuddle } from './Puddles.js';
import { updateLights } from './Lights.js';
import { GameAudio } from './GameAudio.js';
import { toon } from './Toon.js';
import { generateDistrict, disposeDistrict, isPaved, terrainHeight, createSnowman } from './District.js';
import { haloMaterial } from './Lights.js';
import { Tracks } from './Tracks.js';
import { SkyDome } from './Sky.js';
import { DayNight } from './DayNight.js';
import { Traffic } from './Traffic.js';
import { Pedestrians } from './Pedestrians.js';
import { Minimap } from './Minimap.js';
import { Santa } from './Santa.js';
import { Bells } from './Bells.js';
import { loadSettings, saveSettings, applyGraphics, FpsCounter } from './Graphics.js';
import { effectMethods } from './GameEffects.js';
import { cameraMethods } from './CameraRig.js';
import { onFootMethods } from './OnFoot.js';
import { Walker } from './Walker.js';
import { loadLook } from './Characters.js';
import { Multiplayer } from './Multiplayer.js';

const GROUND_SIZE = 140;

// Враги временно отключены: поставьте true, чтобы вернуть
const ENEMIES_ENABLED = false;
const ENEMY_COUNT = ENEMIES_ENABLED ? 5 : 0;

export class Game {
  constructor() {
    this.gfx = loadSettings(); // настройки графики (меню → Графика), хранятся в localStorage
    this.renderer = new THREE.WebGLRenderer({ antialias: this.gfx.aa });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.gfx.pixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    document.body.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // Цвета фона и тумана задаёт DayNight
    this.scene.background = new THREE.Color(0x000000);
    this.scene.fog = new THREE.FogExp2(0x000000, 0.01);

    this.camera = new THREE.PerspectiveCamera(
      70,
      window.innerWidth / window.innerHeight,
      0.3,
      600
    );
    this.camera.position.set(0, 2, 5);
    this.camera.lookAt(0, 0, 0);

    this.clock = new THREE.Clock();
    this.time = 0;
    this.audio = new GameAudio();
    this.lastPos = new THREE.Vector3();
    this.input = new Input();
    // Камера от третьего лица: за спиной и чуть сверху, мышью можно вращать
    this.camYaw = 0; // курс, за которым следует камера (с запаздыванием)
    this.camUser = 0; // добавка от мыши, рад
    this.camPitch = 0.34;
    this.camDist = 7.5;
    this.camIdle = 99; // секунд с последнего движения мышью
    this.cameraT = 1; // доля пути от игрока до идеальной позиции камеры (меньше 1 — камера подтянута)
    this.cameraOrigin = new THREE.Vector3();
    this.cameraDir = new THREE.Vector3();

    this.init();
    window.addEventListener('resize', () => this.onResize());
    // Мышь: зажать любую кнопку и двигать — вращение камеры; колесо — дистанция
    const el = this.renderer.domElement;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('mousedown', () => { this.camDrag = true; el.style.cursor = 'grabbing'; });
    window.addEventListener('mouseup', () => { this.camDrag = false; el.style.cursor = ''; this.camIdle = 0; });
    window.addEventListener('mousemove', (e) => {
      if (!this.camDrag) return;
      this.camUser -= e.movementX * 0.006;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.004, 0.06, 1.25);
      this.camIdle = 0;
    });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.005, 3.5, 14);
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      this.audio.start(); // звук можно включить только после действия пользователя
      if (e.repeat || this.menu?.open) return;
      if (e.code === 'KeyR') this.newDistrict();
      else if (e.code === 'KeyE') this.toggleCar();
      else if (e.code === 'KeyM') this.hudMute(this.audio.toggleMute());
      else if (e.code === 'KeyH') this.greet();
      else if (e.code === 'KeyB') this.weather.cycle();
      else if (e.code === 'KeyF') {
        this.gfx.fps = !this.gfx.fps;
        saveSettings(this.gfx);
        applyGraphics(this);
      }
      else if (e.code === 'KeyN') {
        this.dayNight.toggle();
        this.hudMute(this.audio.muted);
      }
    });
    window.addEventListener('pointerdown', () => this.audio.start());
  }

  // Создание объектов сцены
  init() {
    // Окружение для бликов на металле машинки
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.3;

    // Свет: цвета и яркость задаёт DayNight. Тени следуют за игроком.
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
    this.scene.add(this.hemi);

    this.sunDir = new THREE.Vector3(-0.5, 1, 0.6).normalize();
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, {
      left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 150,
    });
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);

    // Снежная земля
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
      toon(0xeaf1ff)
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);


    // car — машина игрока, walker — он сам; player указывает на того, кем управляем сейчас
    this.car = new Player(this.input, GROUND_SIZE);
    this.walker = new Walker(this.input, GROUND_SIZE, loadLook());
    this.player = this.car;
    this.scene.add(this.car.mesh, this.walker.mesh);
    this.net = new Multiplayer(this);

    this.sky = new SkyDome();
    this.scene.add(this.sky.mesh);
    this.stars = new Stars();
    this.scene.add(this.stars.group);

    this.dayNight = new DayNight({
      scene: this.scene, sun: this.sun, hemi: this.hemi, stars: this.stars,
      sky: this.sky, car: this.player.mesh, halo: haloMaterial,
    });

    this.splash = new Splash();
    this.scene.add(this.splash.points);
    this.splashTimer = 0;
    this.crashCooldown = 0;
    this.shake = 0;
    this.tracks = new Tracks(this.scene);
    this.traffic = new Traffic(this.scene, 14);
    this.pedestrians = new Pedestrians(this.scene, 36);
    this.santa = new Santa(this.scene, this);
    this.bells = new Bells(this);

    this.snow = new Snow({ count: 9000 });
    this.scene.add(this.snow.points);
    this.weather = new Weather({ scene: this.scene, dayNight: this.dayNight, snow: this.snow, audio: this.audio });

    this.enemies = [];
    for (let i = 0; i < ENEMY_COUNT; i++) this.spawnEnemy();

    // Seed района можно задать в адресе: ?seed=123. Клавиша B — погода, R — новый район.
    const param = new URLSearchParams(location.search).get('seed');
    this.buildDistrict(param !== null ? Number(param) || 0 : Math.floor(Math.random() * 1e9));

    // Прогрев шейдеров обоих режимов, чтобы первое переключение не подвисало
    this.dayNight.setNight(1);
    this.renderer.compile(this.scene, this.camera);
    this.dayNight.setNight(0);
    this.renderer.compile(this.scene, this.camera);
  }

  // Случайно сгенерированный район: дороги, дома, ёлки
  buildDistrict(seed) {
    if (this.district) {
      this.scene.remove(this.district.group);
      disposeDistrict(this.district.group);
    }
    this.district = generateDistrict(seed);
    this.ponds = [...this.district.ponds];
    // Лужи на дорогах — по seed района
    if (this.roadPuddles) {
      this.scene.remove(this.roadPuddles.mesh);
      this.roadPuddles.mesh.dispose?.();
      this.roadPuddles.mask.dispose();
    }
    this.roadPuddles = createRoadPuddles(seed);
    this.roadPuddles.mesh.visible = this.gfx.reflections;
    this.scene.add(this.roadPuddles.mesh);
    this.roadPuddles.hide.push(this.snow.points, this.splash.points, this.tracks.mesh, this.stars.group);
    this.scene.add(this.district.group);
    this.bells.setChurches(this.district.churches);
    this.car.colliders = this.walker.colliders = this.district.colliders;
    if (this.snowmen) this.snowmen.dispose();
    this.snowmen = new Snowmen(this.scene, this.district.snowmen, createSnowman);
    if (this.drifts) this.drifts.dispose();
    this.drifts = new Drifts(this.scene, this.district.drifts);
    if (this.roofSnow) this.roofSnow.dispose();
    this.roofSnow = new RoofSnow(this.scene, this.district.houses, this.splash);
    this.placePlayer();
    if (!this.missions) this.missions = new Missions(this);
    this.missions.setDistrict(this.district);
    this.roadPuddles.hide.push(this.missions.group);
    this.tracks.clear();

    if (!this.hud) {
      this.hud = document.createElement('div');
      Object.assign(this.hud.style, {
        position: 'fixed', left: '12px', bottom: '10px', color: '#cfe0ff',
        font: '13px sans-serif', opacity: '0.8', pointerEvents: 'none',
      });
      document.body.appendChild(this.hud);
    }
    this.seed = seed;
    this.hudMute(this.audio.muted);
  }

  hudMute(muted) {
    this.hud.textContent = `Esc — меню · цель: развозить подарки · W/S — газ/тормоз, A/D — руль, Shift — ручник/бег, Пробел — прыжок, мышь (зажать) — камера, E — выйти/сесть, H — гудок/привет, M — звук ${muted ? 'выкл' : 'вкл'}, N — ${this.dayNight && this.dayNight.target ? 'день' : 'ночь'}, R — новый район (seed ${this.seed})`;
  }

  // Враг появляется на случайной позиции не ближе 10 единиц от игрока
  spawnEnemy() {
    const half = GROUND_SIZE / 2 - 1;
    const pos = new THREE.Vector3();
    do {
      pos.set((Math.random() * 2 - 1) * half, 0, (Math.random() * 2 - 1) * half);
    } while (pos.distanceTo(this.player.mesh.position) < 10);

    const enemy = new Enemy(pos, 2 + Math.random() * 1.5);
    enemy.mesh.castShadow = true;
    this.enemies.push(enemy);
    this.scene.add(enemy.mesh);
  }

  // Игрок пойман — возвращаем в центр, врагов расставляем заново
  restart() {
    this.player.reset();
    for (const e of this.enemies) this.scene.remove(e.mesh);
    this.enemies.length = 0;
    for (let i = 0; i < ENEMY_COUNT; i++) this.spawnEnemy();
  }

  // Логика игры, dt — секунды с прошлого кадра
  update(dt) {
    this.lastPos.copy(this.player.mesh.position);
    const pp = this.player.mesh.position;
    this.player.hitStrength = 0;
    // Глубина сугроба под машиной: по центру и двум окружностям
    const pcos = Math.cos(this.player.heading);
    const psin = -Math.sin(this.player.heading);
    const drift = Math.max(
      this.drifts.depthAt(pp.x, pp.z),
      this.drifts.depthAt(pp.x + pcos * 0.6, pp.z + psin * 0.6),
      this.drifts.depthAt(pp.x - pcos * 0.6, pp.z - psin * 0.6)
    );
    const isPlow = this.player.carKind === 'plow';
    this.net.update(dt);
    this.updateObstacles();
    if (this.player.onFoot) this.updateOnFoot(dt);
    else this.player.update(dt, { heightAt: terrainHeight, paved: isPaved(pp.x, pp.z), wet: inPuddle(this.roadPuddles.list, pp.x, pp.z), drift: isPlow ? drift * 0.3 : drift });
    this.updateSpecialCars(dt, isPlow);
    const moved = Math.hypot(this.player.mesh.position.x - this.lastPos.x, this.player.mesh.position.z - this.lastPos.z);
    this.net.npc.before(dt);
    this.traffic.update(dt, this.player.mesh.position);
    this.traffic.collidePlayer(this.car);
    this.collideRemoteCars();
    this.snowmen.remote = this.net.npc.remote;
    this.snowmen.update(dt, this.player, this.district.colliders);
    this.santa.update(dt, this.player.mesh.position);
    this.bells.update(dt, this.player.mesh.position);
    this.traffic.setHalos(this.dayNight.night > 0.02);
    this.pedestrians.drifts = this.drifts;
    this.pedestrians.update(dt, this.player, this.traffic);
    this.net.npc.after(dt, this.net);
    for (const p of this.pedestrians.puffs) this.splash.impactPuff(p.x, p.z, p.strength);
    this.pedestrians.puffs.length = 0;
    this.updateEffects(dt);
    this.tracks.update(dt, this.car.mesh, this.car.mesh.position.y <= this.car.groundY + 0.02, isPaved);
    this.audio.update(dt, this.player.speedRatio, this.player.mesh.position.y > this.player.groundY + 0.05);

    for (const enemy of this.enemies) {
      enemy.update(dt, this.player.mesh.position);
      if (enemy.touches(this.player.mesh)) {
        this.restart();
        break;
      }
    }

    // Камера следует за игроком
    const target = this.player.mesh.position;
    this.updateCamera(target, dt);

    // Тени и снег — вокруг игрока
    this.sun.target.position.copy(target);
    this.sun.position.copy(target).addScaledVector(this.sunDir, 60);
    // Отражение лужи рендерит сцену ещё раз — включаем только вблизи
    for (const p of this.ponds) p.visible = p.position.distanceToSquared(target) < 55 * 55;
    this.time += dt;
    updatePonds(this.ponds, this.time);
    updateRoadPuddles(this.roadPuddles, this.time);
    // Отражение ллуж — дополнительный рендер всей сцены: включаем, только если лужа рядом
    this.puddleCheck = (this.puddleCheck || 0) - dt;
    if (this.puddleCheck <= 0) {
      this.puddleCheck = 0.25;
      this.roadPuddles.mesh.visible = this.roadPuddles.list.some((p) => (p.x - target.x) ** 2 + (p.z - target.z) ** 2 < 36 * 36);
    }
    updateLights(dt);

    this.dayNight.update(dt, target, this.district.sources);
    this.sky.follow(this.camera.position);
    this.weather.follow(this.camera.position);
    this.weather.update(dt);
    this.drifts.refillRate = 0.25 + 3 * this.weather.snowLevel;
    this.snow.update(dt, target);
    this.stars.update(dt, this.camera.position);
  }

  render() {
    // Тени «через кадр»: карта теней обновляется каждый второй кадр
    if (!this.renderer.shadowMap.autoUpdate) this.renderer.shadowMap.needsUpdate = (this.frameNo++ & 1) === 0;
    this.renderer.render(this.scene, this.camera);
  }

  start() {
    this.menu = new Menu(this);
    this.minimap = new Minimap(this);
    this.frameNo = 0;
    this.fpsCounter = new FpsCounter(this);
    this.maxRatio = Math.min(window.devicePixelRatio, this.gfx.pixelRatio);
    this.ratio = this.maxRatio;
    applyGraphics(this);
    this.frameEma = 1 / 60;
    this.adaptTimer = 0;
    this.renderer.setAnimationLoop(() => {
      const raw = this.clock.getDelta();
      // На паузе мир стоит, но в мультиплеере жизнь идёт и за открытым меню
      if (this.menu.open && !(this.net.online && this.menu.view !== 'catalog')) {
        this.net.update(Math.min(raw, 0.1));
        this.menu.frame(Math.min(raw, 0.1));
        return;
      }
      this.update(Math.min(raw, 0.1));
      this.minimap.update(Math.min(raw, 0.1));
      this.render();
      this.adaptResolution(raw);
      this.fpsCounter.tick(raw);
    });
  }

  // Динамическое разрешение: если кадр дольше ~21 мс — снижаем pixelRatio, если запас — возвращаем
  adaptResolution(raw) {
    if (raw > 0.25 || !this.gfx.adaptive) return; // пауза/вкладка в фоне или авто-разрешение выключено
    this.frameEma += (raw - this.frameEma) * 0.08;
    this.adaptTimer -= raw;
    if (this.adaptTimer > 0) return;
    let ratio = this.ratio;
    if (this.frameEma > 0.021) ratio = Math.max(0.6, ratio - 0.1);
    else if (this.frameEma < 0.0175) ratio = Math.min(this.maxRatio, ratio + 0.05);
    if (Math.abs(ratio - this.ratio) > 1e-3) {
      const down = ratio < this.ratio;
      this.ratio = ratio;
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.adaptTimer = down ? 1.2 : 0.6; // после снижения даём время стабилизироваться
    } else this.adaptTimer = 0.5;
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

Object.assign(Game.prototype, effectMethods, cameraMethods, onFootMethods);
