// Весь звук синтезируется на лету (Web Audio API), внешних файлов нет:
//  - музыка: «Jingle Bells» и «We Wish You a Merry Christmas» (народные, общественное достояние)
//    в виде музыкальной шкатулки с басом и бубенцами;
//  - мотор: две пилообразные волны через фильтр, высота зависит от скорости;
//  - гудок на H.

const NOTE = {
  C3: 130.81, D3: 146.83, F3: 174.61, G3: 196.0,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0,
  A4: 440.0, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46,
};

// [нота, длительность в долях]; null — пауза
const JINGLE = [
  ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2],
  ['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5], ['E4', 4],
  ['F4', 1], ['F4', 1], ['F4', 1], ['F4', 1], ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5],
  ['E4', 1], ['D4', 1], ['D4', 1], ['E4', 1], ['D4', 2], ['G4', 2],
];
const JINGLE_BASS = ['C3', 'C3', 'C3', 'C3', 'F3', 'C3', 'G3', 'G3']; // по такту (4 доли)

const WISH = [
  [null, 1], ['G4', 1],
  ['C5', 1], ['C5', 0.5], ['D5', 0.5], ['C5', 0.5], ['B4', 0.5],
  ['A4', 1], ['A4', 1], ['A4', 1],
  ['D5', 1], ['D5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 0.5],
  ['B4', 1], ['G4', 1], ['G4', 1],
  ['E5', 1], ['E5', 0.5], ['F5', 0.5], ['E5', 0.5], ['D5', 0.5],
  ['C5', 1], ['A4', 1], ['G4', 0.5], ['G4', 0.5],
  ['A4', 1], ['D5', 1], ['B4', 1],
  ['C5', 3],
];
// Бас в размере 3/4: первая доля паузы (затакт), затем по такту
const WISH_BASS = ['C3', 'F3', 'G3', 'G3', 'C3', 'F3', 'G3', 'C3'];

const BEAT = 60 / 112; // длительность доли, сек

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.rpm = 0; // 0..1 сглаженные «обороты»
    this.events = [];
    this.nextEventIndex = 0;
    this.partStart = 0;
    this.partIndex = 0;
  }

  // Браузеры разрешают звук только после действия пользователя — вызываем из обработчика клавиши/клика
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();

    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    // Музыка идёт через короткое эхо — «зимняя» гулкость
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.32;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.28;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.32;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    this.musicBus.connect(this.master);
    this.musicBus.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(this.master);

    this.noiseBuffer = this.makeNoise();
    this.buildEngine();
    this.startMusic();
  }

  makeNoise() {
    const ctx = this.ctx;
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  // ---------- Музыка ----------
  startMusic() {
    this.parts = [this.buildPart(JINGLE, JINGLE_BASS, 4), this.buildPart(WISH, WISH_BASS, 3, 1)];
    this.partIndex = 0;
    this.loadPart(this.ctx.currentTime + 0.3);
    this.timer = setInterval(() => this.schedule(), 100);
  }

  // Превращает ноты в события со временем в долях
  buildPart(melody, bass, beatsPerBar, pickup = 0) {
    const events = [];
    let t = 0;
    for (const [note, dur] of melody) {
      if (note) events.push({ t, kind: 'bell', freq: NOTE[note], dur });
      t += dur;
    }
    const total = t;
    // Бас: на первую долю каждого такта, плюс мягкий «ум-па» на остальных
    bass.forEach((root, bar) => {
      const start = pickup + bar * beatsPerBar;
      events.push({ t: start, kind: 'bass', freq: NOTE[root], dur: 1.6 });
      for (let b = 1; b < beatsPerBar; b++) {
        events.push({ t: start + b, kind: 'bass', freq: NOTE[root] * 2, dur: 0.5, soft: true });
      }
    });
    // Бубенцы на каждую восьмую
    for (let b = 0; b < total; b += 0.5) events.push({ t: b, kind: 'jingle', accent: b % 1 === 0 });
    events.sort((a, b) => a.t - b.t);
    return { events, length: Math.ceil(total / beatsPerBar) * beatsPerBar + (pickup ? 0 : 0) };
  }

  loadPart(startTime) {
    const part = this.parts[this.partIndex];
    this.events = part.events;
    this.partLength = part.length;
    this.nextEventIndex = 0;
    this.partStart = startTime;
  }

  schedule() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const horizon = this.ctx.currentTime + 0.35;
    for (;;) {
      if (this.nextEventIndex >= this.events.length) {
        // Часть закончилась — после короткой паузы следующая
        const endTime = this.partStart + this.partLength * BEAT + BEAT;
        if (endTime > horizon) return;
        this.partIndex = (this.partIndex + 1) % this.parts.length;
        this.loadPart(endTime);
        continue;
      }
      const ev = this.events[this.nextEventIndex];
      const time = this.partStart + ev.t * BEAT;
      if (time > horizon) return;
      this.nextEventIndex++;
      if (time < this.ctx.currentTime - 0.05) continue; // вкладка спала — пропускаем старое
      if (ev.kind === 'bell') this.bell(ev.freq, time, ev.dur * BEAT);
      else if (ev.kind === 'bass') this.bass(ev.freq, time, ev.dur * BEAT, ev.soft);
      else this.jingle(time, ev.accent);
    }
  }

  // Звук музыкальной шкатулки: основной тон + негармоничная верхняя частота с быстрым затуханием
  bell(freq, time, dur) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, time);
    out.gain.exponentialRampToValueAtTime(0.5, time + 0.005);
    out.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.6, dur * 1.6));
    out.connect(this.musicBus);

    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2.76;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.25, time);
    g2.gain.exponentialRampToValueAtTime(0.0001, time + 0.25);
    o1.connect(out);
    o2.connect(g2);
    g2.connect(out);
    o1.start(time);
    o2.start(time);
    o1.stop(time + 2);
    o2.stop(time + 2);
  }

  bass(freq, time, dur, soft = false) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 700;
    const g = ctx.createGain();
    const peak = soft ? 0.12 : 0.28;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(peak, time + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    o.connect(f);
    f.connect(g);
    g.connect(this.musicBus);
    o.start(time);
    o.stop(time + dur + 0.1);
  }

  // Бубенцы саней: короткий всплеск высокочастотного шума
  jingle(time, accent) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 6500 + Math.random() * 1500;
    f.Q.value = 6;
    const g = ctx.createGain();
    const peak = accent ? 0.09 : 0.045;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(peak, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
    src.connect(f);
    f.connect(g);
    g.connect(this.musicBus);
    src.start(time, Math.random() * 0.5, 0.12);
  }

  // ---------- Мотор ----------
  buildEngine() {
    const ctx = this.ctx;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 300;
    this.engineFilter.Q.value = 2;

    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const g2 = ctx.createGain();
    g2.gain.value = 0.35;
    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(g2);
    g2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);

    // Дрожание на холостых — «тарахтение»
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 11;
    this.lfoDepth = ctx.createGain();
    this.lfoDepth.gain.value = 0.02;
    this.lfo.connect(this.lfoDepth);
    this.lfoDepth.connect(this.engineGain.gain);

    this.engineGain.connect(this.master);
    this.engineOsc1.start();
    this.engineOsc2.start();
    this.lfo.start();

    // Шорох шин по снегу
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;
    const nf = ctx.createBiquadFilter();
    nf.type = 'lowpass';
    nf.frequency.value = 900;
    this.roadGain = ctx.createGain();
    this.roadGain.gain.value = 0;
    noise.connect(nf);
    nf.connect(this.roadGain);
    this.roadGain.connect(this.master);
    noise.start();
  }

  // Ветер: шум через полосовой фильтр; level 0..1 — сила, gust — порывистость (~1)
  setWind(level, gust = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    if (!this.windGain) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.Q.value = 0.7;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0;
      src.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.master);
      src.start();
    }
    const t = ctx.currentTime;
    this.windGain.gain.setTargetAtTime(level * level * 0.3 * Math.max(0.3, gust), t, 0.2);
    this.windFilter.frequency.setTargetAtTime(260 + level * 520 * gust, t, 0.2);
  }

  // speed: 0..1 доля от максимальной скорости, airborne — в прыжке
  update(dt, speed, airborne) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const target = Math.min(1, speed + (airborne ? 0.15 : 0));
    this.rpm += (target - this.rpm) * Math.min(1, dt * 4);

    const f = 38 + this.rpm * 95; // 38 Гц на холостых → ~133 Гц
    this.engineOsc1.frequency.setTargetAtTime(f, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(f * 1.01, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(280 + this.rpm * 900, t, 0.05);
    this.engineGain.gain.setTargetAtTime(this.engineOff ? 0 : 0.06 + this.rpm * 0.1, t, 0.08);
    this.lfo.frequency.setTargetAtTime(9 + this.rpm * 14, t, 0.1);
    this.roadGain.gain.setTargetAtTime(airborne ? 0 : speed * 0.05, t, 0.08);
  }

  // Удар машины: глухой «бум» + хруст металла; strength 0..1
  crash(strength = 0.5) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const vol = 0.25 + strength * 0.75;
    // Низкий удар: синус падает по частоте
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
    const og = ctx.createGain();
    og.gain.setValueAtTime(vol * 0.9, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(og);
    og.connect(this.master);
    o.start(t);
    o.stop(t + 0.35);
    // Хруст: шум через полосовой фильтр
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900 + Math.random() * 700;
    f.Q.value = 0.8;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.55, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.18 + strength * 0.15);
    n.connect(f);
    f.connect(ng);
    ng.connect(this.master);
    n.start(t, Math.random() * 0.4, 0.4);
    // Металлический звон при сильном ударе
    if (strength > 0.45) {
      for (const fr of [420, 1130]) {
        const m = ctx.createOscillator();
        m.type = 'triangle';
        m.frequency.value = fr * (0.95 + Math.random() * 0.1);
        const mg = ctx.createGain();
        mg.gain.setValueAtTime(0.06 * strength, t);
        mg.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        m.connect(mg);
        mg.connect(this.master);
        m.start(t);
        m.stop(t + 0.4);
      }
    }
  }

  // Плеск колёс по луже; strength 0..1 по скорости
  splash(strength = 0.5) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(2200 + Math.random() * 1200, t);
    f.frequency.exponentialRampToValueAtTime(900, t + 0.22);
    f.Q.value = 0.9;
    const g = ctx.createGain();
    const peak = 0.05 + strength * 0.16;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    n.connect(f);
    f.connect(g);
    g.connect(this.master);
    n.start(t, Math.random() * 0.4, 0.3);
  }

  // Звон колокольчиков при доставке подарка
  chime() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    [784, 988, 1175, 1568].forEach((freq, i) => {
      const t = t0 + i * 0.09;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + 0.55);
    });
  }

  // Удар церковного колокола: негармоничные обертоны с долгим затуханием
  bell(level = 0.1, pitch = 196) {
    if (!this.ctx || this.ctx.state !== 'running' || level < 0.004) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // (кратность частоты, громкость, затухание): минорная терция в обертонах — «колокольный» тембр
    const partials = [[0.5, 0.5, 5.5], [1, 1, 4.5], [1.2, 0.55, 3.6], [1.5, 0.4, 3], [2, 0.5, 2.4], [2.51, 0.25, 1.8], [3.0, 0.2, 1.4], [4.1, 0.12, 0.9]];
    const bus = ctx.createGain();
    bus.gain.value = level;
    bus.connect(this.master);
    for (const [k, v, dec] of partials) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = pitch * k * (1 + (Math.random() - 0.5) * 0.002);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g);
      g.connect(bus);
      o.start(t);
      o.stop(t + dec + 0.05);
    }
  }

  // Звон бубенцов саней: короткая россыпь высоких «динь»
  jingle(level = 0.05) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * (0.03 + Math.random() * 0.04);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = 2200 + Math.random() * 1800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(level, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + 0.4);
    }
  }

  // Сирена: непрерывный «вой»; level — громкость, on=false — выключить
  siren(on, level = 0.06) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    if (on) {
      if (!this.sirenNode) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = 900;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.6;
        const lg = ctx.createGain();
        lg.gain.value = 340;
        lfo.connect(lg);
        lg.connect(o.frequency);
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 1700;
        const g = ctx.createGain();
        g.gain.value = 0;
        o.connect(f);
        f.connect(g);
        g.connect(this.master);
        o.start();
        lfo.start();
        this.sirenNode = { o, lfo, g };
      }
      this.sirenNode.g.gain.setTargetAtTime(level, ctx.currentTime, 0.12);
    } else if (this.sirenNode) {
      const s = this.sirenNode;
      this.sirenNode = null;
      s.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      s.o.stop(ctx.currentTime + 0.6);
      s.lfo.stop(ctx.currentTime + 0.6);
    }
  }

  horn() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.03);
    g.gain.setValueAtTime(0.12, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    g.connect(this.master);
    for (const freq of [392, 494]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = freq;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1800;
      o.connect(f);
      f.connect(g);
      o.start(t);
      o.stop(t + 0.55);
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.05);
    return this.muted;
  }
}
