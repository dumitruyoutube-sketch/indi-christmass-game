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
import { setRoofSnow, stepSnow, BUS_SNOW } from './CarSnow.js';
import { createRoadPuddles, updateRoadPuddles, inPuddle } from './Puddles.js';
import { updateLights } from './Lights.js';
import { GameAudio } from './GameAudio.js';
import { toon } from './Toon.js';
import { generateDistrict, disposeDistrict, isPaved, createSnowman } from './District.js';
import { haloMaterial } from './Lights.js';
import { Tracks } from './Tracks.js';
import { SkyDome } from './Sky.js';
import { DayNight } from './DayNight.js';
import { Traffic } from './Traffic.js';
import { Pedestrians } from './Pedestrians.js';
import { Minimap } from './Minimap.js';
import { updateCarLights } from './Cars80.js';

const GROUND_SIZE = 140;

// Враги временно отключены: поставьте true, чтобы вернуть
const ENEMIES_ENABLED = false;
const ENEMY_COUNT = ENEMIES_ENABLED ? 5 : 0;

export class Game {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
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
      if (e.code === 'KeyR') this.buildDistrict(Math.floor(Math.random() * 1e9));
      else if (e.code === 'KeyM') this.hudMute(this.audio.toggleMute());
      else if (e.code === 'KeyH' && this.player.carKind !== 'police') this.audio.horn();
      else if (e.code === 'KeyB') this.weather.cycle();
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


    this.player = new Player(this.input, GROUND_SIZE);
    this.scene.add(this.player.mesh);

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

    this.snow = new Snow({ count: 6000 });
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
    this.scene.add(this.roadPuddles.mesh);
    this.roadPuddles.hide.push(this.snow.points, this.splash.points, this.tracks.mesh, this.stars.group);
    this.scene.add(this.district.group);
    this.player.colliders = this.district.colliders;
    if (this.snowmen) this.snowmen.dispose();
    this.snowmen = new Snowmen(this.scene, this.district.snowmen, createSnowman);
    if (this.drifts) this.drifts.dispose();
    this.drifts = new Drifts(this.scene, this.district.drifts);
    if (this.roofSnow) this.roofSnow.dispose();
    this.roofSnow = new RoofSnow(this.scene, this.district.houses, this.splash);
    this.player.reset();
    if (!this.missions) this.missions = new Missions(this);
    this.missions.setDistrict(this.district);
    this.roadPuddles.hide.push(this.missions.group);
    this.camYaw = 0;
    this.camUser = 0;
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
    this.hud.textContent = `Esc — меню · цель: развозить подарки · W/S — газ/тормоз, A/D — руль, Shift — ручник, Пробел — прыжок, мышь (зажать) — камера, H — гудок, M — звук ${muted ? 'выкл' : 'вкл'}, N — ${this.dayNight && this.dayNight.target ? 'день' : 'ночь'}, R — новый район (seed ${this.seed})`;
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
  // Спецмашины: мигалки, сирена, отвал снегоуборщика, снег из-под отвала NPC
  updateSpecialCars(dt, isPlow) {
    updateCarLights(performance.now() / 1000);
    const pl = this.player;
    // Сирена: у полицейской игрока по H, у NPC — когда гонятся за лихачом
    let level = this.player.carKind === 'police' && this.input.isDown('KeyH') ? 0.07 : 0;
    const cd = this.traffic.chaseDist;
    if (cd < 30) level = Math.max(level, 0.05 * (1 - cd / 30));
    this.audio.siren(level > 0, Math.max(level, 0.01));
    // Отвал игрока: сгребает сугробы перед капотом
    if (isPlow && Math.hypot(pl.vF, pl.vL) > 0.8 && pl.mesh.position.y <= pl.groundY + 0.05) {
      const bx = pl.mesh.position.x + Math.cos(pl.heading) * 1.7;
      const bz = pl.mesh.position.z - Math.sin(pl.heading) * 1.7;
      const hit = this.drifts.stamp(bx, bz, 1.3, dt * 9);
      if (hit && Math.random() < Math.min(1, dt * 8)) this.splash.impactPuff(bx, bz, 2.2);
    }
    for (const p of this.traffic.puffs) this.splash.impactPuff(p.x, p.z, p.strength);
    this.traffic.puffs.length = 0;
  }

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
    this.player.update(dt, { paved: isPaved(pp.x, pp.z), wet: inPuddle(this.roadPuddles.list, pp.x, pp.z), drift: isPlow ? drift * 0.3 : drift });
    this.updateSpecialCars(dt, isPlow);
    const moved = Math.hypot(this.player.mesh.position.x - this.lastPos.x, this.player.mesh.position.z - this.lastPos.z);
    this.traffic.playerSpeed = Math.hypot(this.player.vF, this.player.vL);
    this.traffic.update(dt, this.player.mesh.position);
    this.traffic.collidePlayer(this.player);
    this.snowmen.update(dt, this.player, this.district.colliders);
    this.pedestrians.drifts = this.drifts;
    this.pedestrians.update(dt, this.player, this.traffic);
    for (const p of this.pedestrians.puffs) this.splash.impactPuff(p.x, p.z, p.strength);
    this.pedestrians.puffs.length = 0;
    this.updateEffects(dt);
    this.tracks.update(dt, this.player.mesh, this.player.mesh.position.y <= this.player.groundY + 0.02, isPaved);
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

  // Удар о дом со стороны ската: снег съезжает, падает и засыпает всё внизу, на земле остаётся новый сугроб
  updateAvalanches() {
    const pl = this.player;
    const hits = pl.wallHits;
    for (const h of hits) {
      const info = this.roofSnow.trigger(h.house, h.nx, h.nz);
      if (!info) continue;
      const blobs = RoofSnow.pileBlobs(info);
      this.drifts.addPile(blobs);
      this.shake = Math.max(this.shake, 0.25);
      this.audio.splash(0.9); // глухой «бух» упавшего снега
      // Что оказалось под сугробом
      const buried = (x, z) => this.drifts.depthAt(x, z) > 0.3;
      const pp = pl.mesh.position;
      if (buried(pp.x, pp.z)) {
        pl.snow = 1;
        pl.vF *= 0.3;
        pl.vL *= 0.3;
        this.splash.impactPuff(pp.x, pp.z, 6, 0.9);
      }
      for (const car of this.traffic.cars) {
        const p = car.mesh.position;
        if (buried(p.x, p.z)) {
          car.snow = 1;
          car.speed *= 0.2;
          this.splash.impactPuff(p.x, p.z, 5, 0.9);
        }
      }
    }
    hits.length = 0;
  }

  // Снег на крышах: копится на стоянке, сдувается ветром при езде, слетает при ударах
  updateCarSnow(dt) {
    const pl = this.player;
    const ppos = pl.mesh.position;
    const blow = (mesh, speed, heading, amount, hy) => {
      // Ветер срывает снежную пыль с крыши назад
      if (speed < 3 || amount < 0.08) return;
      if (Math.random() > Math.min(1, dt * 30 * amount * (speed / 12))) return;
      const fx = Math.cos(heading);
      const fz = -Math.sin(heading);
      const p = mesh.position;
      this.splash.emit(
        p.x + (Math.random() - 0.5) * 1.0, hy, p.z + (Math.random() - 0.5) * 0.6,
        -fx * speed * 0.55 + (Math.random() - 0.5), 0.5 + Math.random() * 1.2, -fz * speed * 0.55 + (Math.random() - 0.5),
        0.14 + Math.random() * 0.14
      );
    };
    // Игрок
    const ps = Math.hypot(pl.vF, pl.vL);
    const snowRate = 0.15 + 2.4 * this.weather.snowLevel;
    pl.snow = stepSnow(pl.snow, dt, ps, snowRate);
    setRoofSnow(pl.snowCap, pl.snowSpec, pl.snow);
    blow(pl.mesh, ps, pl.heading, pl.snow, 1.25);
    // NPC: тот же расчёт, только рядом с игроком тратим частицы
    for (const car of this.traffic.cars) {
      car.snow = stepSnow(car.snow, dt, car.speed, snowRate);
      setRoofSnow(car.cap, car.snowSpec, car.snow);
      const dx = car.mesh.position.x - ppos.x;
      const dz = car.mesh.position.z - ppos.z;
      if (dx * dx + dz * dz < 40 * 40) blow(car.mesh, car.speed, car.heading, car.snow, 1.1);
    }
  }

  // Звук удара, тряска камеры, брызги и плеск в лужах
  updateEffects(dt) {
    const pl = this.player;
    this.crashCooldown -= dt;
    if (pl.hitStrength > 1.5 && this.crashCooldown <= 0) {
      const s = Math.min(1, pl.hitStrength / 10);
      this.audio.crash(s);
      this.shake = Math.max(this.shake, s * 0.35);
      this.crashCooldown = 0.25;
      if (pl.snow > 0.05) {
        this.splash.impactPuff(pl.mesh.position.x, pl.mesh.position.z, 3 + s * 8, 0.8);
        pl.snow = Math.max(0, pl.snow - s * 0.9);
      }
    }
    // Удары: здания (игрок) → облачко снега у носа; машины (игрок/NPC) — из очереди Traffic
    if (pl.hitStrength > 1.5) {
      const px = pl.mesh.position.x + Math.cos(pl.heading) * 1.0 * Math.sign(pl.vF || 1);
      const pz = pl.mesh.position.z - Math.sin(pl.heading) * 1.0 * Math.sign(pl.vF || 1);
      if (this.crashCooldown > 0.2) this.splash.impactPuff(px, pz, pl.hitStrength);
    }
    for (const h of this.traffic.hits) {
      this.splash.impactPuff(h.x, h.z, h.strength);
      if (h.npc) {
        // Столкновение NPC слышно, пока они недалеко
        const d = Math.hypot(h.x - pl.mesh.position.x, h.z - pl.mesh.position.z);
        if (d < 30) this.audio.crash(Math.min(1, h.strength / 8) * (1 - d / 30));
      }
    }
    this.traffic.hits.length = 0;
    // Сбитые снеговики: облако снега и глухой шлепок
    for (const h of this.snowmen.events) {
      this.splash.impactPuff(h.x, h.z, h.strength + 3);
      this.audio.splash(0.8);
      this.shake = Math.max(this.shake, 0.05);
    }
    this.snowmen.events.length = 0;
    // Сбитые пешеходы: облачко снега и шлепок
    for (const h of this.pedestrians.hits) {
      this.splash.impactPuff(h.x, h.z, h.strength);
      this.audio.splash(0.5);
      this.shake = Math.max(this.shake, 0.04);
    }
    this.shake *= Math.exp(-dt * 7);

    const speed = Math.hypot(pl.vF, pl.vL);
    const pos = pl.mesh.position;
    this.splashTimer -= dt;
    if (speed > 1.5 && pos.y <= pl.groundY + 0.05) {
      const c = Math.cos(pl.heading), s = -Math.sin(pl.heading);
      const rx = Math.sin(pl.heading), rz = Math.cos(pl.heading);
      let wet = false;
      // Колёса: [вдоль корпуса, поперёк]; задние бросают брызги сильнее
      for (const [lx, lz, mul] of [[0.69, 0.48, 0.6], [0.69, -0.48, 0.6], [-0.69, 0.48, 1], [-0.69, -0.48, 1]]) {
        const wx = pos.x + c * lx + rx * lz;
        const wz = pos.z + s * lx + rz * lz;
        if (this.drifts.stamp(wx, wz, 0.36, dt * 2.6) && Math.random() < Math.min(1, dt * 25)) {
          this.splash.wheelSpray(wx, wz, pl.heading, speed * 0.7, Math.sign(lz));
        }
        if (!inPuddle(this.roadPuddles.list, wx, wz)) continue;
        wet = true;
        if (Math.random() < Math.min(1, dt * 30 * mul)) this.splash.wheelSpray(wx, wz, pl.heading, speed, Math.sign(lz));
      }
      if (wet && this.splashTimer <= 0) {
        this.audio.splash(Math.min(1, speed / 12));
        this.splashTimer = 0.12 + Math.random() * 0.1;
      }
    }
    this.updateCarSnow(dt);
    this.roofSnow.update(dt);
    this.updateAvalanches();
    this.missions.update(dt);
    this.drifts.update(dt);
    this.splash.update(dt);
    this.splash.setScale((window.innerHeight * this.renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)));
  }

  // Камера как в GTA: сзади-сверху, плавно догоняет курс машины; мышь (зажать кнопку) вращает,
  // колесо — приближает. Если мышь отпущена — через ~1.5 с камера возвращается за спину.
  updateCamera(target, dt) {
    const pl = this.player;
    // Курс камеры догоняет курс машины по кратчайшей дуге
    const diff = Math.atan2(Math.sin(pl.heading - this.camYaw), Math.cos(pl.heading - this.camYaw));
    this.camYaw += diff * Math.min(1, dt * (this.camIdle < 1.5 ? 0.8 : 3.2)); // во время ручного вращения догоняет медленнее
    this.camIdle += dt;
    if (this.camIdle > 1.5 && !this.camDrag) {
      this.camUser *= Math.exp(-dt * 2.2);
      this.camPitch += (0.34 - this.camPitch) * Math.min(1, dt * 1.5);
    }

    const a = this.camYaw + this.camUser;
    const cp = Math.cos(this.camPitch);
    const dist = this.camDist + Math.min(2, Math.abs(pl.vF) * 0.08); // на скорости камера отъезжает
    const origin = this.cameraOrigin.copy(target);
    origin.y += 1.0;
    const dir = this.cameraDir.set(-Math.cos(a) * cp * dist, Math.sin(this.camPitch) * dist, Math.sin(a) * cp * dist);

    // Здание между машиной и камерой — подтягиваем камеру к машине
    let hit = 1;
    for (const c of this.district.colliders) {
      if (c.height > 0) hit = Math.min(hit, this.rayBoxEntry(origin, dir, c));
    }
    hit = Math.max(hit, 0.2);
    if (hit < this.cameraT) this.cameraT = hit;
    else this.cameraT += (hit - this.cameraT) * Math.min(1, dt * 4);

    this.camera.position.copy(origin).addScaledVector(dir, this.cameraT);
    this.camera.position.y = Math.max(this.camera.position.y, 0.5); // не под землёй
    if (this.shake > 0.003) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.camera.position.z += (Math.random() - 0.5) * this.shake;
    }
    // Смотрим чуть впереди машины, чтобы видеть дорогу
    this.camera.lookAt(target.x + Math.cos(pl.heading) * 1.5, target.y + 0.9, target.z - Math.sin(pl.heading) * 1.5);
    const fov = 58 + Math.min(10, Math.abs(pl.vF) * 0.7);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 4);
      this.camera.updateProjectionMatrix();
    }
  }

  // Параметр t (0..1) входа луча origin + dir*t в бокс здания (с запасом); 1 — если не пересекает
  rayBoxEntry(o, d, c) {
    const m = 0.4;
    const min = [c.minX - m, 0, c.minZ - m];
    const max = [c.maxX + m, c.height, c.maxZ + m];
    const oo = [o.x, o.y, o.z];
    const dd = [d.x, d.y, d.z];
    let tMin = 0;
    let tMax = 1;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(dd[i]) < 1e-8) {
        if (oo[i] < min[i] || oo[i] > max[i]) return 1;
      } else {
        let t1 = (min[i] - oo[i]) / dd[i];
        let t2 = (max[i] - oo[i]) / dd[i];
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) return 1;
      }
    }
    return tMin;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  start() {
    this.menu = new Menu(this);
    this.minimap = new Minimap(this);
    this.maxRatio = Math.min(window.devicePixelRatio, 1.5);
    this.ratio = this.maxRatio;
    this.frameEma = 1 / 60;
    this.adaptTimer = 0;
    this.renderer.setAnimationLoop(() => {
      const raw = this.clock.getDelta();
      if (this.menu.open) { this.menu.frame(Math.min(raw, 0.1)); return; }
      this.update(Math.min(raw, 0.1));
      this.minimap.update(Math.min(raw, 0.1));
      this.render();
      this.adaptResolution(raw);
    });
  }

  // Динамическое разрешение: если кадр дольше ~21 мс — снижаем pixelRatio, если запас — возвращаем
  adaptResolution(raw) {
    if (raw > 0.25) return; // пауза/вкладка в фоне — не считаем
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
