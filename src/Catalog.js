import * as THREE from 'three';
import { toon } from './Toon.js';
import { createChristmasVW } from './Bus.js';
import { createCyberpunkCar } from './Car.js';
import { createPedestrian } from './Pedestrians.js';
import { createMiniCooper, MINI_SNOW } from './Mini.js';
import { createSantaSleigh, createRudolph } from './Santa.js';
import { createTaxi, createPolice, createSnowplow, SEDAN_SNOW, PLOW_SNOW } from './Cars80.js';
import { createFachwerkHouse, mergeSettings } from './Fachwerk.js';
import { createStreetLamp } from './Lamp.js';
import { CITY_STYLES, SHOPS } from './City.js';
import { createBuilding, createChurch, createTree, createSnowman } from './District.js';
import { roadMaterial, junctionMaterial } from './Road.js';
import { cobbleMaterial } from './Cobble.js';
import { setNightUniform, haloMaterial } from './Lights.js';
import { addRoofSnow, BUS_SNOW, CYBER_SNOW } from './CarSnow.js';

// Каталог всех 3D-объектов игры по категориям. Каждый объект создаётся тем же кодом,
// что и в игре, поэтому каталог всегда соответствует реальным моделям.
function rngOf(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function plane(w, h, material, x = 0, y = 0, z = 0, ry = 0, uvScaleX = 1) {
  const g = new THREE.PlaneGeometry(w, h);
  if (uvScaleX !== 1) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * uvScaleX);
  }
  const m = new THREE.Mesh(g, material);
  m.rotation.set(-Math.PI / 2, 0, ry);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return m;
}

function giftBox(w, h, d, color, ribbon) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(color));
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h + 0.02, d * 0.18), toon(ribbon));
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.18, h + 0.02, d + 0.02), toon(ribbon));
  const bow = new THREE.Mesh(new THREE.OctahedronGeometry(Math.min(w, d) * 0.18, 0), toon(ribbon));
  bow.position.y = h / 2 + 0.05;
  g.add(box, r1, r2, bow);
  g.children.forEach((c) => { c.castShadow = true; });
  g.position.y = h / 2;
  const wrap = new THREE.Group();
  wrap.add(g);
  return wrap;
}

function shadowAll(root) {
  root.traverse((o) => {
    if (o.isMesh && !o.material.transparent) o.castShadow = true;
  });
  return root;
}

export const CATEGORIES = [
  { id: 'transport', title: 'Транспорт', icon: '🚐' },
  { id: 'houses', title: 'Дома и здания', icon: '🏠' },
  { id: 'lights', title: 'Освещение', icon: '🏮' },
  { id: 'nature', title: 'Природа и декор', icon: '🎄' },
  { id: 'people', title: 'Люди', icon: '🚶' },
  { id: 'streets', title: 'Дороги и тротуары', icon: '🛣' },
];

// Описание параметров: color / range / check / select / seed.
// Значения цвета хранятся строкой '#rrggbb', в генераторы уходят числом.
const color = (key, label, value) => ({ key, label, type: 'color', value });
const range = (key, label, min, max, step, value) => ({ key, label, type: 'range', min, max, step, value });
const check = (key, label, value) => ({ key, label, type: 'check', value });
const select = (key, label, options, value) => ({ key, label, type: 'select', options, value });
const seed = (key, label, value) => ({ key, label, type: 'seed', value });
const hex = (s) => parseInt(s.slice(1), 16);

// Масштаб модели целиком — у каждого объекта
const scaleParam = () => range('scale', 'Масштаб', 0.5, 2, 0.05, 1);

function finish(model, v) {
  if (v.scale && v.scale !== 1) {
    const holder = new THREE.Group();
    holder.add(model);
    holder.scale.setScalar(v.scale);
    return holder;
  }
  return model;
}

export const ENTRIES = [
  // ---- Транспорт
  {
    cat: 'transport',
    name: 'Рождественский бусик',
    desc: 'VW Transporter T1 с венком, багажником с ёлками и подарками и мигающими гирляндами. Красный — машина игрока; у NPC другие цвета.',
    params: [
      color('body', 'Цвет низа', '#c92a2a'),
      color('upper', 'Цвет верха', '#f8f0df'),
      check('wreath', 'Венок на носу', true),
      check('cargo', 'Ёлки и подарки на крыше', true),
      check('garlands', 'Гирлянды', true),
      check('hasSnow', 'Снег на бамперах и ёлках', true),
      range('snow', 'Снег на крыше', 0, 1, 0.05, 0.8),
      scaleParam(),
    ],
    create: (v) => {
      const bus = createChristmasVW({
        bodyColor: hex(v.body), upperColor: hex(v.upper),
        hasWreath: v.wreath, roofCargo: v.cargo, garlands: v.garlands, hasSnow: v.hasSnow,
      });
      addRoofSnow(bus, BUS_SNOW, v.snow);
      return finish(bus, v);
    },
  },
  {
    cat: 'transport',
    name: 'Mini Cooper',
    desc: 'Компактный рождественский Mini: белая крыша и полосы на капоте, хромированные бампер и решётка, круглые фары, багажник с ёлкой и подарками, гирлянда. Машина игрока (выбор в меню) и часть NPC-трафика.',
    params: [
      color('body', 'Цвет кузова', '#d62828'),
      color('roof', 'Цвет крыши', '#f8f9fa'),
      check('stripes', 'Полосы на капоте', true),
      check('cargo', 'Ёлка и подарки на крыше', true),
      check('garlands', 'Гирлянда', true),
      check('hasSnow', 'Снег на ёлке и бампере', true),
      range('snow', 'Снег на крыше', 0, 1, 0.05, 0.6),
      scaleParam(),
    ],
    create: (v) => {
      const mini = createMiniCooper({
        bodyColor: hex(v.body), roofColor: hex(v.roof), hasStripes: v.stripes,
        roofCargo: v.cargo, garlands: v.garlands, hasSnow: v.hasSnow,
      });
      addRoofSnow(mini, MINI_SNOW, v.snow);
      return finish(mini, v);
    },
  },
  {
    cat: 'transport',
    name: 'Санта на санях',
    desc: 'Красные сани Санты с мешком подарков и упряжкой оленей; у вожака красный нос. В игре раз в минуту-другую пролетают над районом со звоном бубенцов, оставляют золотой шлейф и сбрасывают подарки.',
    params: [
      range('pairs', 'Пар оленей', 1, 4, 1, 3),
      color('sleigh', 'Цвет саней', '#c62828'),
      check('sack', 'Мешок с подарками', true),
      range('scale', 'Масштаб', 0.5, 2, 0.05, 1),
    ],
    create: (v) => finish(createSantaSleigh({ pairs: v.pairs, sleighColor: hex(v.sleigh), sack: v.sack }), v),
  },
  {
    cat: 'transport',
    name: 'Олень Рудольф',
    desc: 'Северный олень с красным светящимся носом: рога, шарф, светлое брюшко.',
    params: [
      color('fur', 'Цвет шерсти', '#8a5a35'),
      check('antlers', 'Рога', true),
      check('nose', 'Красный нос', true),
      check('scarf', 'Шарф', true),
      range('scale', 'Масштаб', 0.5, 2, 0.05, 1),
    ],
    create: (v) => finish(createRudolph({ fur: hex(v.fur), antlers: v.antlers, nose: v.nose, scarf: v.scarf }), v),
  },
  {
    cat: 'transport',
    name: 'Такси 80-х',
    desc: 'Жёлтый американский седан 80-х с шашечками и фонарём на крыше. Машина игрока (выбор в меню); NPC-такси ездят быстрее остальных и периодически останавливаются за пассажирами.',
    params: [
      color('body', 'Цвет кузова', '#f5c518'),
      check('hasSnow', 'Снег на бампере', true),
      range('snow', 'Снег на крыше', 0, 1, 0.05, 0.5),
      scaleParam(),
    ],
    create: (v) => {
      const car = createTaxi({ bodyColor: hex(v.body), hasSnow: v.hasSnow });
      addRoofSnow(car, SEDAN_SNOW, v.snow);
      return finish(car, v);
    },
  },
  {
    cat: 'transport',
    name: 'Полицейская 80-х',
    desc: 'Чёрно-белый седан с красно-синей мигалкой. За рулём игрока включается сиреной на H; NPC-полиция бросается в погоню, если вы носитесь слишком быстро.',
    params: [
      color('body', 'Цвет кузова', '#15171c'),
      color('door', 'Цвет дверей', '#f4f4f2'),
      check('hasSnow', 'Снег на бампере', true),
      range('snow', 'Снег на крыше', 0, 1, 0.05, 0.5),
      scaleParam(),
    ],
    create: (v) => {
      const car = createPolice({ bodyColor: hex(v.body), doorColor: hex(v.door), hasSnow: v.hasSnow });
      addRoofSnow(car, SEDAN_SNOW, v.snow);
      return finish(car, v);
    },
  },
  {
    cat: 'transport',
    name: 'Снегоуборщик',
    desc: 'Оранжевый пикап с косым отвалом и янтарным маяком. Сугробы почти не тормозят его, а отвал сгребает снег с тротуаров. NPC-снегоуборщики ползут по улицам и швыряют снег из-под ножа.',
    params: [
      color('body', 'Цвет кабины', '#e8741a'),
      color('blade', 'Цвет отвала', '#f2c200'),
      check('hasSnow', 'Снег на крыше кабины', true),
      range('snow', 'Снег на крыше', 0, 1, 0.05, 0.4),
      scaleParam(),
    ],
    create: (v) => {
      const car = createSnowplow({ bodyColor: hex(v.body), bladeColor: hex(v.blade), hasSnow: v.hasSnow });
      addRoofSnow(car, PLOW_SNOW, v.snow);
      return finish(car, v);
    },
  },
  {
    cat: 'transport',
    name: 'Киберпанк-машинка',
    desc: 'Низкий спорткар с неоновой подсветкой и спойлером. Ездит по дорогам как NPC.',
    params: [
      color('body', 'Цвет кузова', '#1a1a2e'),
      color('neon', 'Неон спереди', '#00f3ff'),
      color('accent', 'Неон сзади', '#ff0055'),
      range('snow', 'Снег на крыше', 0, 1, 0.05, 0.5),
      scaleParam(),
    ],
    create: (v) => {
      const car = createCyberpunkCar({ bodyColor: hex(v.body), neonColor: hex(v.neon), accentColor: hex(v.accent) });
      addRoofSnow(car, CYBER_SNOW, v.snow);
      return finish(car, v);
    },
  },

  // ---- Дома
  {
    cat: 'houses',
    name: 'Фахверковый дом',
    desc: 'Жилой дом с каменным цоколем и фахверковыми стенами. Включите «Магазин» — на первом этаже появится торговый зал с прозрачными витринами, вывеской, навесом, стеллажами и ёлкой.',
    params: [
      seed('seed', 'Вариант (зерно)', 11),
      check('shop', 'Магазин на первом этаже', false),
      range('floors', 'Этажей', 1, 4, 1, 2),
      range('width', 'Ширина', 3, 8, 0.1, 3.6),
      range('depth', 'Глубина', 3, 8, 0.1, 3.8),
      range('roofHeight', 'Высота крыши', 1, 4, 0.1, 2.2),
      range('overhang', 'Свес этажей', 0, 0.5, 0.01, 0.2),
      range('snow', 'Снег на крыше', 0, 0.8, 0.05, 0.35),
      color('wall', 'Цвет стен', '#e4d9a8'),
      color('wood', 'Цвет балок', '#5b3a22'),
      color('roof', 'Цвет крыши', '#2f6e5a'),
      color('stone', 'Цвет цоколя', '#7d848c'),
      scaleParam(),
    ],
    create: (v) => finish(createFachwerkHouse(rngOf(v.seed), {
      shop: v.shop, floors: v.floors, width: v.width, depth: v.depth, roofHeight: v.roofHeight,
      overhang: v.overhang, snow: v.snow,
      wallColor: hex(v.wall), woodColor: hex(v.wood), roofColor: hex(v.roof), stoneColor: hex(v.stone),
    }).group, v),
  },
  {
    cat: 'houses',
    name: 'Городской дом',
    desc: 'Многоэтажка в духе Нью-Йорка: кирпич, брауншторн или известняк, окна с наличниками, перемычками и подоконниками, карниз, плоская крыша с парапетом и снегом, водонапорная башня, надстройка над лестницей, кондиционеры и пожарная лестница на задней стене. Минимум 5 этажей. На первом этаже — магазин с витринами, вывеской и консольной вывеской.',
    params: [
      seed('seed', 'Вариант (зерно)', 3),
      range('floors', 'Этажность', 5, 20, 1, 7),
      range('w', 'Ширина', 3, 10, 0.5, 5),
      range('d', 'Глубина', 3, 10, 0.5, 5),
      select('style', 'Облицовка', [['auto', 'По зерну'], ...CITY_STYLES.map((s) => [s.id, s.name])], 'brick'),
      select('shop', 'Магазин на 1-м этаже', [['auto', 'По зерну'], ['none', 'Без магазина'], ...SHOPS.map((s) => [s.name, s.name])], 'DELI'),
      check('fire', 'Пожарная лестница', true),
      check('props', 'Башня и кондиционеры на крыше', true),
      range('snow', 'Снег на крыше', 0, 0.6, 0.05, 0.3),
      scaleParam(),
    ],
    create: (v) => finish(createBuilding(rngOf(v.seed), v.w, v.d, {
      floors: v.floors, style: v.style, shop: v.shop, fireEscape: v.fire, roofProps: v.props, snow: v.snow,
    }), v),
  },
  {
    cat: 'houses',
    name: 'Церковь',
    desc: 'Церковь в духе нью-йоркской неоготики: песчаник на цоколе, стрельчатые окна и портал, розетка, часы, контрфорсы, колокольня с зубчатым парапетом, пинаклями и шпилем с крестом.',
    params: [
      seed('seed', 'Вариант (зерно)', 2),
      color('wall', 'Цвет стен', '#d9cfc1'),
      color('roof', 'Цвет крыши', '#3e4a63'),
      scaleParam(),
    ],
    create: (v) => finish(createChurch(rngOf(v.seed), { wallColor: hex(v.wall), roofColor: hex(v.roof) }).group, v),
  },

  // ---- Освещение
  {
    cat: 'lights',
    name: 'Рождественский фонарь',
    desc: 'Фонарь с венком и гирляндой, светится ночью. Стоит на углах перекрёстков («столб») или висит на стенах домов («на стене»).',
    params: [
      select('mount', 'Тип', [['standing', 'Столб'], ['wall', 'На стене']], 'standing'),
      range('pole', 'Высота столба', 2, 6, 0.1, 3.4),
      range('lantern', 'Размер плафона', 0.6, 1.8, 0.05, 1),
      color('iron', 'Цвет металла', '#23282e'),
      check('wreath', 'Венок', true),
      check('hasSnow', 'Снег', true),
      check('mound', 'Сугроб у основания', false),
      check('halo', 'Ореол ночью', true),
      scaleParam(),
    ],
    create: (v) => {
      const lamp = createStreetLamp({
        mountType: v.mount, poleHeight: v.pole, lanternScale: v.lantern, ironColor: hex(v.iron),
        hasWreath: v.wreath, hasSnow: v.hasSnow, mound: v.mound, halo: v.halo,
      });
      if (v.mount !== 'wall') return finish(lamp, v);
      const g = new THREE.Group();
      const wall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3, 0.3), toon(0xe9d8b4));
      wall.position.set(0, 1.5, -0.15);
      lamp.position.set(0, 1.9, 0);
      g.add(wall, lamp);
      return finish(g, v);
    },
  },

  // ---- Природа и декор
  {
    cat: 'nature',
    name: 'Ёлка',
    desc: 'Ярусная ёлка со снегом и звездой. Включите огоньки — появятся разноцветные мигающие лампочки.',
    params: [
      seed('seed', 'Вариант (зерно)', 4),
      range('layers', 'Ярусов', 2, 6, 1, 3),
      check('lit', 'Гирлянда', true),
      color('color', 'Цвет хвои', '#2f7d4f'),
      range('scale', 'Размер', 0.5, 2.5, 0.05, 1),
    ],
    create: (v) => createTree(rngOf(v.seed), v.scale, v.lit, { color: hex(v.color), layers: v.layers }),
  },
  {
    cat: 'nature',
    name: 'Снеговик',
    desc: 'Три снежных кома, шляпа, шарф и морковный нос. Машина может его сбить: он развалится на куски и вырастет заново.',
    params: [
      color('hat', 'Шляпа', '#222222'),
      color('scarf', 'Шарф', '#d8283c'),
      color('nose', 'Нос', '#ff8c1a'),
      color('snow', 'Снег', '#ffffff'),
      range('scale', 'Размер', 0.5, 2, 0.05, 1),
    ],
    create: (v) => createSnowman({ hatColor: hex(v.hat), scarfColor: hex(v.scarf), noseColor: hex(v.nose), snowColor: hex(v.snow), scale: v.scale }),
  },
  {
    cat: 'people',
    name: 'Пешеход',
    desc: 'Горожанин в зимней одежде: пальто, шарф, шапка. Гуляет по тротуарам, ждёт машины на переходах; если его сбить, падает и встаёт.',
    params: [
      color('coat', 'Пальто', '#c0392b'),
      select('hat', 'Головной убор', [['beanie', 'Вязаная шапка'], ['santa', 'Колпак Санты'], ['top', 'Цилиндр'], ['fur', 'Ушанка'], ['none', 'Без шапки']], 'beanie'),
      color('hatColor', 'Цвет шапки', '#d62828'),
      color('hair', 'Волосы', '#2b1d14'),
      check('longCoat', 'Длинное пальто', false),
      check('scarfOn', 'Шарф', true),
      color('scarf', 'Цвет шарфа', '#f4c20d'),
      color('pants', 'Штаны', '#263238'),
      color('skin', 'Кожа', '#f1c8a5'),
      range('stride', 'Шаг', 0, 0.9, 0.05, 0.5),
      range('scale', 'Рост', 0.6, 1.6, 0.05, 1),
    ],
    create: (v) => finish(createPedestrian({ coat: hex(v.coat), scarf: hex(v.scarf), hat: hex(v.hatColor), hair: hex(v.hair), pants: hex(v.pants), skin: hex(v.skin) }, v.stride, { hat: v.hat, coatLong: v.longCoat, scarf: v.scarfOn }), v),
  },
  {
    cat: 'people',
    name: 'Дворник',
    desc: 'Дворник в оранжевой куртке и ушанке с лопатой. Время от времени останавливается и расчищает тротуар: идёт медленно, копает, снег летит из-под лопаты, а сугроб перед ним исчезает.',
    params: [
      color('coat', 'Куртка', '#f07a1a'),
      color('hat', 'Шапка', '#5a4632'),
      color('pants', 'Штаны', '#263238'),
      color('skin', 'Кожа', '#f1c8a5'),
      range('dig', 'Взмах лопаты', -0.5, 0.5, 0.05, 0),
      range('scale', 'Рост', 0.6, 1.6, 0.05, 1),
    ],
    create: (v) => finish(createPedestrian({ coat: hex(v.coat), hat: hex(v.hat), pants: hex(v.pants), skin: hex(v.skin) }, 0.2, { hat: 'fur', coatLong: false, scarf: false, shovel: true, dig: v.dig }), v),
  },
  {
    cat: 'people',
    name: 'Дед Мороз',
    desc: 'Пешеход-Дед Мороз: длинная красная шуба с меховой оторочкой, колпак, борода с усами, пояс с пряжкой и мешок подарков за спиной.',
    params: [
      color('coat', 'Шуба', '#c62828'),
      color('pants', 'Штаны', '#8e1b1b'),
      color('skin', 'Кожа', '#f1c8a5'),
      range('stride', 'Шаг', 0, 0.8, 0.05, 0.4),
      range('scale', 'Рост', 0.6, 1.6, 0.05, 1.1),
    ],
    create: (v) => finish(createPedestrian({ coat: hex(v.coat), pants: hex(v.pants), skin: hex(v.skin), santa: hex(v.coat) }, v.stride, { hat: 'santa', coatLong: true, scarf: false, claus: true }), v),
  },
  {
    cat: 'nature',
    name: 'Подарки',
    desc: 'Коробки с лентами и бантами; лежат под ёлками.',
    params: [
      seed('seed', 'Вариант (зерно)', 5),
      range('count', 'Количество', 1, 12, 1, 4),
      range('size', 'Размер коробок', 0.5, 2, 0.05, 1),
    ],
    create: (v) => {
      const rng = rngOf(v.seed);
      const cols = [0xd62839, 0x2e9b4f, 0x2b6fd6, 0xf4c20d, 0x8a4fc9, 0xffffff];
      const g = new THREE.Group();
      for (let i = 0; i < v.count; i++) {
        const s = (0.28 + rng() * 0.3) * v.size;
        const h = s * (0.7 + rng() * 0.5);
        const body = cols[Math.floor(rng() * cols.length)];
        let rib = cols[Math.floor(rng() * cols.length)];
        if (rib === body) rib = 0xf4c20d;
        const b = giftBox(s, h, s, body, rib);
        const a = (i / v.count) * Math.PI * 2 + rng();
        const r = i === 0 ? 0 : (0.3 + rng() * 0.4) * v.size * Math.sqrt(v.count);
        b.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        b.rotation.y = rng() * 6;
        g.add(b);
      }
      return g;
    },
  },
  {
    cat: 'nature',
    name: 'Сугроб',
    desc: 'Куча из «клякс» снега. В игре замедляет машину, продавливается колёсами и со временем заметается снегопадом.',
    params: [
      seed('seed', 'Вариант (зерно)', 7),
      range('blobs', 'Кучек', 1, 8, 1, 3),
      range('height', 'Высота', 0.15, 1.2, 0.05, 0.45),
      range('length', 'Длина', 0.5, 2.5, 0.05, 1.1),
      color('color', 'Цвет снега', '#ffffff'),
    ],
    create: (v) => {
      const rng = rngOf(v.seed);
      const g = new THREE.Group();
      const mat = toon(hex(v.color));
      for (let i = 0; i < v.blobs; i++) {
        const sx = v.length * (0.7 + rng() * 0.5);
        const sy = v.height * (0.7 + rng() * 0.5);
        const sz = v.length * (0.4 + rng() * 0.3);
        const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), mat);
        m.scale.set(sx, sy, sz);
        m.position.set((i - (v.blobs - 1) / 2) * v.length * 0.8, sy * 0.35, (rng() - 0.5) * 0.4);
        m.rotation.y = (rng() - 0.5) * 0.6;
        g.add(m);
      }
      return g;
    },
  },

  // ---- Дороги и тротуары
  {
    cat: 'streets',
    name: 'Участок дороги',
    desc: 'Асфальт с зерном, трещинами и снежным налётом, слегка глянцевый. Разметку и размеры можно менять.',
    params: [
      range('length', 'Длина', 4, 24, 1, 12),
      range('width', 'Ширина', 3, 10, 0.5, 6),
      check('marking', 'Осевая разметка', true),
      color('markColor', 'Цвет разметки', '#e8d98a'),
    ],
    create: (v) => {
      const g = new THREE.Group();
      g.add(plane(v.length, v.width, roadMaterial(), 0, 0, 0, 0, v.length / 12));
      if (v.marking) {
        for (let x = -v.length / 2 + 1; x <= v.length / 2 - 1; x += 4) g.add(plane(2, 0.25, toon(hex(v.markColor)), x, 0.01, 0));
      }
      return g;
    },
  },
  {
    cat: 'streets',
    name: 'Перекрёсток',
    desc: 'Квадрат с собственной текстурой, снег к краям подогнан под дорогу; на въездах пешеходные переходы.',
    params: [
      check('zebra', 'Пешеходные переходы', true),
      range('stripes', 'Полос в переходе', 3, 9, 1, 7),
      color('zebraColor', 'Цвет разметки', '#dfe6ee'),
      range('arm', 'Длина дорог', 3, 14, 1, 7),
    ],
    create: (v) => {
      const g = new THREE.Group();
      g.add(plane(6, 6, junctionMaterial(), 0, 0, 0));
      const zm = toon(hex(v.zebraColor));
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        g.add(plane(v.arm, 6, roadMaterial(), dx * (3 + v.arm / 2), 0, dz * (3 + v.arm / 2), dx ? 0 : Math.PI / 2, v.arm / 12));
        if (!v.zebra) continue;
        for (let k = 0; k < v.stripes; k++) {
          const off = (k - (v.stripes - 1) / 2) * 0.9;
          if (dx) g.add(plane(2.2, 0.45, zm, dx * 4.5, 0.01, off));
          else g.add(plane(2.2, 0.45, zm, off, 0.01, dz * 4.5, Math.PI / 2));
        }
      }
      return g;
    },
  },
  {
    cat: 'streets',
    name: 'Тротуар с бордюром',
    desc: 'Старинная брусчатка: камни разных оттенков, снег в швах, ледяные наледи. Бордюр отделяет тротуар от дороги.',
    params: [
      range('length', 'Длина', 3, 16, 1, 6),
      range('width', 'Ширина', 1, 5, 0.1, 2.4),
      check('curb', 'Бордюр', true),
      color('curbColor', 'Цвет бордюра', '#b9c3d1'),
      check('road', 'Показать дорогу рядом', true),
    ],
    create: (v) => {
      const g = new THREE.Group();
      const geo = new THREE.PlaneGeometry(v.length, v.width);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * v.length) / 4, (uv.getY(i) * v.width) / 4);
      const sw = new THREE.Mesh(geo, cobbleMaterial());
      sw.rotation.x = -Math.PI / 2;
      sw.position.set(0, 0.12, 0);
      sw.receiveShadow = true;
      g.add(sw);
      const edge = v.width / 2 + 0.2;
      if (v.curb) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(v.length, 0.14, 0.35), toon(hex(v.curbColor)));
        curb.position.set(0, 0.07, v.width / 2 + 0.17);
        curb.castShadow = true;
        curb.receiveShadow = true;
        g.add(curb);
      }
      if (v.road) g.add(plane(v.length, 3, roadMaterial(), 0, 0, edge + 1.5 + 0.1, 0, v.length / 12));
      return g;
    },
  },
];

ENTRIES.forEach((e) => { e.params = e.params || []; });

// ---------------------------------------------------------------------------------
// Просмотр модели: используем основной renderer игры и рисуем в прямоугольник на экране
// ---------------------------------------------------------------------------------
export class CatalogView {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1a2438);
    this.scene.environment = game.scene.environment;
    this.scene.environmentIntensity = 0.45;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 500);
    this.hemi = new THREE.HemisphereLight(0xe6f1ff, 0x8090a8, 1.0);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(1, 40), toon(0xeaf1ff));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    this.holder = new THREE.Group();
    this.scene.add(this.holder);
    this.model = null;
    this.yaw = 0.6;
    this.pitch = 0.3;
    this.dist = 6;
    this.radius = 3;
    this.center = new THREE.Vector3();
    this.idle = 99; // секунд с последнего ручного вращения
    this.night = false;
    this.stats = { meshes: 0, triangles: 0 };
    this.raycaster = new THREE.Raycaster();
    this.selected = null;
    this.undoStack = [];
    this.outline = new THREE.Box3Helper(new THREE.Box3(), 0xffd23b);
    this.outline.material.depthTest = false;
    this.outline.renderOrder = 999;
    this.outline.visible = false;
    this.scene.add(this.outline);
  }

  // ---- Редактирование: выбор элемента кликом, удаление по Del
  // Элемент — ближайший к модели узел иерархии (колесо, багажник, окно...), у которого есть соседи;
  // повторный клик по выбранному спускается на уровень ниже, вплоть до отдельного меша.
  pick(ndcX, ndcY) {
    if (!this.model) return null;
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    this.raycaster.camera = this.camera;
    const hit = this.raycaster.intersectObject(this.model, true).find((h) => h.object.isMesh && h.object.visible);
    if (!hit) { this.select(null); return null; }
    // путь от модели к мешу; обёртки с единственным ребёнком пропускаем
    const path = [];
    for (let o = hit.object; o && o !== this.model; o = o.parent) path.unshift(o);
    const levels = path.filter((o, i) => i === path.length - 1 || o.parent.children.length > 1);
    if (!levels.length) levels.push(hit.object);
    const cur = this.selected ? levels.indexOf(this.selected) : -2;
    let next = cur === -2 || cur === -1 ? levels[0] : levels[cur + 1] || levels[0];
    this.select(next);
    return next;
  }

  select(obj) {
    this.selected = obj;
    this.updateOutline();
  }

  updateOutline() {
    if (!this.selected) { this.outline.visible = false; return; }
    this.selected.updateWorldMatrix(true, true);
    this.outline.box.setFromObject(this.selected);
    this.outline.visible = !this.outline.box.isEmpty();
  }

  deleteSelected() {
    const el = this.selected;
    if (!el || !el.parent) return false;
    const parent = el.parent;
    this.undoStack.push({ el, parent, index: parent.children.indexOf(el) });
    parent.remove(el);
    this.select(null);
    this.stats = this.computeStats();
    return true;
  }

  undo() {
    const last = this.undoStack.pop();
    if (!last) return false;
    last.parent.add(last.el);
    last.parent.children.splice(last.parent.children.indexOf(last.el), 1);
    last.parent.children.splice(last.index, 0, last.el);
    this.select(last.el);
    this.stats = this.computeStats();
    return true;
  }

  // Число мешей и треугольников в выбранном элементе
  countOf(root) {
    let meshes = 0;
    let tris = 0;
    root.traverse((o) => {
      if (!o.isMesh) return;
      meshes++;
      const g = o.geometry;
      tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    });
    return { meshes, triangles: Math.round(tris) };
  }

  computeStats() {
    return this.model ? this.countOf(this.model) : { meshes: 0, triangles: 0 };
  }

  setNight(n) {
    this.night = n;
    setNightUniform(n ? 1 : 0);
    haloMaterial.opacity = 0.9 * (n ? 1 : 0);
    this.hemi.intensity = n ? 0.25 : 1.0;
    this.sun.intensity = n ? 0.15 : 2.4;
    this.scene.background.set(n ? 0x070b16 : 0x1a2438);
    this.scene.environmentIntensity = n ? 0.05 : 0.45;
  }

  // Возвращает состояние освещения игры
  restoreGame() {
    const night = this.game.dayNight.night;
    setNightUniform(night);
    haloMaterial.opacity = 0.9 * night;
  }

  // values — значения параметров; keepCamera — не сбрасывать ракурс при перестройке по параметру
  show(entry, values = {}, keepCamera = false) {
    this.clear();
    mergeSettings.skip = true;
    let model;
    try {
      model = entry.create(values);
    } finally {
      mergeSettings.skip = false;
    }
    shadowAll(model);
    this.holder.add(model);
    this.model = model;

    // Центрируем по XZ, ставим на землю
    const box = new THREE.Box3().setFromObject(model);
    const c = box.getCenter(new THREE.Vector3());
    model.position.set(-c.x, -box.min.y, -c.z);
    box.setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    this.center.set(0, size.y / 2, 0);
    this.radius = Math.max(0.6, size.length() / 2);
    if (!keepCamera) this.dist = this.radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.05;
    this.ground.scale.setScalar(Math.max(size.x, size.z) * 0.9 + 1.5);
    this.ground.position.y = 0.0;
    const sc = this.sun.shadow.camera;
    const s = this.radius * 1.6;
    sc.left = -s; sc.right = s; sc.top = s; sc.bottom = -s; sc.near = 0.1; sc.far = this.radius * 8;
    sc.updateProjectionMatrix();
    this.sun.position.set(this.radius * 2.2, this.radius * 3.2, this.radius * 1.6);
    this.sun.target.position.copy(this.center);

    this.stats = this.computeStats();
    this.size = size;
    if (!keepCamera) this.idle = 99;
    return this.stats;
  }

  clear() {
    this.select(null);
    this.undoStack.length = 0;
    if (!this.model) return;
    this.holder.remove(this.model);
    this.model.traverse((o) => {
      if (o.geometry) o.geometry.dispose(); // материалы общие с игрой — не трогаем
    });
    this.model = null;
  }

  orbit(dx, dy) {
    this.yaw -= dx * 0.008;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.006, -0.15, 1.45);
    this.idle = 0;
  }

  zoom(delta) {
    this.dist = THREE.MathUtils.clamp(this.dist * (1 + delta * 0.0012), this.radius * 0.6, this.radius * 8);
    this.idle = Math.min(this.idle, 0);
  }

  // rect — прямоугольник области просмотра на экране (CSS-пиксели)
  render(dt, rect) {
    this.idle += dt;
    if (this.idle > 2) this.yaw += dt * 0.35; // авто-вращение
    const r = this.game.renderer;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const w = Math.max(10, Math.floor(rect.width));
    const h = Math.max(10, Math.floor(rect.height));
    const x = Math.floor(rect.left);
    const y = Math.floor(H - rect.bottom);

    const cp = Math.cos(this.pitch);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(
      this.center.x + Math.sin(this.yaw) * cp * this.dist,
      this.center.y + Math.sin(this.pitch) * this.dist,
      this.center.z + Math.cos(this.yaw) * cp * this.dist
    );
    this.camera.lookAt(this.center);

    r.setScissorTest(false);
    r.setViewport(0, 0, W, H);
    r.setClearColor(0x0b1020, 1);
    r.clear();
    r.setScissorTest(true);
    r.setScissor(x, y, w, h);
    r.setViewport(x, y, w, h);
    r.render(this.scene, this.camera);
    r.setScissorTest(false);
    r.setViewport(0, 0, W, H);
  }
}
