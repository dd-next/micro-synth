/* micro synth — one-file static instrument
   The app deliberately keeps its runtime dependency-free. AudioContext is
   constructed only by the START AUDIO user gesture; every voice owns its
   nodes and is released explicitly so a lost pointer cannot leave sound on. */

(() => {
  'use strict';

  const STORAGE_KEY = 'micro-synth:v1';
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const GRID_CODES = [
    'Digit1', 'Digit2', 'Digit3', 'Digit4',
    'KeyQ', 'KeyW', 'KeyE', 'KeyR',
    'KeyA', 'KeyS', 'KeyD', 'KeyF',
    'KeyZ', 'KeyX', 'KeyC', 'KeyV'
  ];
  const PIANO_CODES = [
    'KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV',
    'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM',
    'KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR',
    'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU'
  ];
  const PIANO_GLYPHS = ['Z', 'S', 'X', 'D', 'C', 'V', 'G', 'B', 'H', 'N', 'J', 'M', 'Q', '2', 'W', '3', 'E', 'R', '5', 'T', '6', 'Y', '7', 'U'];
  const PIANO_WHITE_OFFSETS = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23];
  const PIANO_BLACK_OFFSETS = [1, 3, 6, 8, 10, 13, 15, 18, 20, 22];
  const PIANO_BLACK_POSITIONS = [1, 2, 4, 5, 6, 8, 9, 11, 12, 13];
  const PAGE_TITLES = {
    OSC: 'OSCILLATORS', FILTER: 'FILTER', ENV: 'ENVELOPES', LFO: 'MODULATION', FX: 'EFFECTS'
  };

  const DEFAULT_PATCH = {
    osc: { saw: 0.9, pulse: 0.55, pulseWidth: 0.42, detune: 7, sub: 0.66, noise: 0.03 },
    filter: { cutoff: 0.24, resonance: 0.22, highpass: 0.03, envAmount: 0.5 },
    amp: { attack: 0.015, decay: 0.22, sustain: 0.22, release: 0.42 },
    filterEnv: { attack: 0.012, decay: 0.35, sustain: 0.28, release: 0.42 },
    lfo: { rate: 5.2, pitch: 0.05, filter: 0.18 },
    fx: { chorus: 0.26, drive: 0.16, master: 0.82, polyphony: 8, muted: false }
  };

  const PRESETS = {
    INIT: {
      osc: { saw: 0.8, pulse: 0.35, pulseWidth: 0.5, detune: 3, sub: 0.18, noise: 0 },
      filter: { cutoff: 0.58, resonance: 0.08, highpass: 0.02, envAmount: 0.2 },
      amp: { attack: 0.01, decay: 0.3, sustain: 0.52, release: 0.3 },
      filterEnv: { attack: 0.01, decay: 0.28, sustain: 0.35, release: 0.3 },
      lfo: { rate: 4.5, pitch: 0.01, filter: 0.04 },
      fx: { chorus: 0.08, drive: 0.04, master: 0.78, polyphony: 8, muted: false }
    },
    'FAT BASS': DEFAULT_PATCH,
    'JUNO PAD': {
      osc: { saw: 0.72, pulse: 0.66, pulseWidth: 0.47, detune: 11, sub: 0.16, noise: 0.01 },
      filter: { cutoff: 0.36, resonance: 0.13, highpass: 0.02, envAmount: 0.34 },
      amp: { attack: 0.44, decay: 0.7, sustain: 0.7, release: 1.25 },
      filterEnv: { attack: 0.38, decay: 0.72, sustain: 0.58, release: 1.1 },
      lfo: { rate: 0.55, pitch: 0.012, filter: 0.08 },
      fx: { chorus: 0.72, drive: 0.05, master: 0.72, polyphony: 10, muted: false }
    },
    'RESO LEAD': {
      osc: { saw: 0.88, pulse: 0.42, pulseWidth: 0.31, detune: 8, sub: 0.08, noise: 0.015 },
      filter: { cutoff: 0.3, resonance: 0.67, highpass: 0.04, envAmount: 0.58 },
      amp: { attack: 0.006, decay: 0.3, sustain: 0.62, release: 0.28 },
      filterEnv: { attack: 0.006, decay: 0.24, sustain: 0.22, release: 0.25 },
      lfo: { rate: 5.7, pitch: 0.04, filter: 0.1 },
      fx: { chorus: 0.21, drive: 0.19, master: 0.74, polyphony: 8, muted: false }
    },
    'DARK PLUCK': {
      osc: { saw: 0.76, pulse: 0.3, pulseWidth: 0.57, detune: 5, sub: 0.32, noise: 0.035 },
      filter: { cutoff: 0.19, resonance: 0.24, highpass: 0.025, envAmount: 0.72 },
      amp: { attack: 0.004, decay: 0.19, sustain: 0.08, release: 0.24 },
      filterEnv: { attack: 0.003, decay: 0.18, sustain: 0.04, release: 0.18 },
      lfo: { rate: 6.4, pitch: 0.008, filter: 0.025 },
      fx: { chorus: 0.13, drive: 0.12, master: 0.79, polyphony: 8, muted: false }
    }
  };

  const $ = id => document.getElementById(id);

  function buildPiano() {
    const keyboard = $('pianoKeyboard');
    const createKey = (offset, color, position) => {
      const key = document.createElement('button');
      key.type = 'button';
      key.className = `piano-key ${color}`;
      key.dataset.noteOffset = String(offset);
      key.dataset.code = PIANO_CODES[offset];
      if (position !== undefined) key.style.left = `${position / 14 * 100}%`;
      const glyph = document.createElement('span');
      glyph.className = 'piano-glyph';
      glyph.textContent = PIANO_GLYPHS[offset];
      const note = document.createElement('span');
      note.className = 'piano-note';
      key.append(glyph, note);
      keyboard.append(key);
    };
    PIANO_WHITE_OFFSETS.forEach(offset => createKey(offset, 'white'));
    PIANO_BLACK_OFFSETS.forEach((offset, index) => createKey(offset, 'black', PIANO_BLACK_POSITIONS[index]));
  }

  buildPiano();
  const padEls = [...document.querySelectorAll('.key')];
  const pianoEls = [...document.querySelectorAll('.piano-key')];
  const playableEls = [...padEls, ...pianoEls];
  const pianoElsByOffset = Array.from({ length: PIANO_CODES.length });
  pianoEls.forEach(key => { pianoElsByOffset[Number(key.dataset.noteOffset)] = key; });
  const pageTabs = [...document.querySelectorAll('.page-tab')];
  const controlInputs = [...document.querySelectorAll('[data-param]')];
  const scope = $('scope');
  const scopeCtx = scope.getContext('2d');

  let octave = 3;
  let lastMidi = null;
  let currentPreset = 'FAT BASS';
  let keyboardView = 'pads';
  let customPatch = null;
  let patch = clonePatch(DEFAULT_PATCH);
  const activeNotes = new Map();
  const elementTokens = new Map(playableEls.map(key => [key, new Set()]));
  const pressedCodes = new Set();
  const pointerNotes = new Map();

  function clonePatch(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function mergePatch(base, incoming) {
    const result = clonePatch(base);
    if (!incoming || typeof incoming !== 'object') return result;
    for (const [key, value] of Object.entries(incoming)) {
      if (value && typeof value === 'object' && !Array.isArray(value) && result[key]) {
        result[key] = mergePatch(result[key], value);
      } else if (Object.prototype.hasOwnProperty.call(result, key)) {
        result[key] = value;
      }
    }
    return result;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function getPath(root, path) {
    return path.split('.').reduce((value, key) => value && value[key], root);
  }

  function setPath(root, path, value) {
    const parts = path.split('.');
    const leaf = parts.pop();
    const parent = parts.reduce((value, key) => value[key], root);
    parent[leaf] = value;
  }

  function storedData() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return value && typeof value === 'object' ? value : null;
    } catch (error) {
      return null;
    }
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        patch,
        customPatch,
        currentPreset,
        octave,
        keyboardView
      }));
    } catch (error) {
      setStatus('Local storage unavailable', 'warn');
    }
  }

  const stored = storedData();
  if (stored) {
    patch = mergePatch(DEFAULT_PATCH, stored.patch || stored);
    customPatch = stored.customPatch ? mergePatch(DEFAULT_PATCH, stored.customPatch) : null;
    octave = clamp(Number(stored.octave) || 3, 1, 7);
    keyboardView = stored.keyboardView === 'piano' ? 'piano' : 'pads';
    currentPreset = PRESETS[stored.currentPreset] ? stored.currentPreset : 'CUSTOM';
  }

  function cutoffHz(value, sampleRate = 48000) {
    const max = Math.max(1200, Math.min(18000, sampleRate * 0.44));
    return 70 * Math.pow(max / 70, clamp(value, 0, 1));
  }

  function highpassHz(value) {
    return 18 * Math.pow(1200 / 18, clamp(value, 0, 1));
  }

  function formatValue(input, value) {
    const format = input.dataset.format;
    if (format === 'percent') return `${Math.round(value * 100)}%`;
    if (format === 'cents') return `${Math.round(value)}¢`;
    if (format === 'cutoff') return `${Math.round(cutoffHz(value))} Hz`;
    if (format === 'highpass') return `${Math.round(highpassHz(value))} Hz`;
    if (format === 'seconds') return value < 0.1 ? `${Math.round(value * 1000)} ms` : `${value.toFixed(2)} s`;
    if (format === 'hz') return `${Number(value).toFixed(1)} Hz`;
    if (format === 'lfoPitch') return `${Math.round(value * 35)}¢`;
    if (format === 'voices') return `${Math.round(value)}`;
    return String(value);
  }

  function midiName(midi) {
    if (midi === null || midi === undefined) return '—';
    const note = NOTE_NAMES[((midi % 12) + 12) % 12];
    return `${note}${Math.floor(midi / 12) - 1}`;
  }

  function updateKeyLabels() {
    padEls.forEach((key, index) => {
      const name = midiName((octave + 1) * 12 + index);
      key.querySelector('.key-note').textContent = name;
      key.setAttribute('aria-label', `${name}, keyboard ${key.querySelector('.key-glyph').textContent}`);
    });
    pianoEls.forEach(key => {
      const offset = Number(key.dataset.noteOffset);
      const name = midiName((octave + 1) * 12 + offset);
      key.querySelector('.piano-note').textContent = name;
      key.setAttribute('aria-label', `${name}, keyboard ${PIANO_GLYPHS[offset]}`);
    });
    $('octaveReadout').textContent = `OCT ${octave}`;
    $('octaveControlLabel').textContent = `OCT ${octave}`;
  }

  function renderControls() {
    controlInputs.forEach(input => {
      const value = getPath(patch, input.dataset.param);
      input.value = String(value);
      const output = $(`${input.id}Value`);
      if (output) output.textContent = formatValue(input, Number(value));
    });
    $('presetSelect').value = currentPreset;
    $('presetReadout').textContent = currentPreset;
    $('muteButton').classList.toggle('is-muted', Boolean(patch.fx.muted));
    $('muteButton').setAttribute('aria-pressed', String(Boolean(patch.fx.muted)));
    $('muteButton').textContent = patch.fx.muted ? 'UNMUTE' : 'MUTE';
    updateKeyLabels();
  }

  function setStatus(message, tone = '') {
    $('statusText').textContent = message;
    const indicator = document.querySelector('.audio-indicator');
    indicator.classList.toggle('warn', tone === 'warn');
  }

  function setAudioState(kind, message) {
    const indicator = document.querySelector('.audio-indicator');
    indicator.classList.toggle('ready', kind === 'ready');
    indicator.classList.toggle('warn', kind === 'warn');
    $('audioState').textContent = message;
    $('audioStart').classList.toggle('is-ready', kind === 'ready');
    $('audioStart').textContent = kind === 'ready' ? 'AUDIO READY' : 'START AUDIO';
  }

  function target(param, value, time, timeConstant = 0.015) {
    if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(value, time, timeConstant);
    else param.setValueAtTime(value, time);
  }

  function makeDriveCurve(amount) {
    const size = 2048;
    const curve = new Float32Array(size);
    const intensity = 1 + clamp(amount, 0, 1) * 10;
    const normalizer = Math.tanh(intensity);
    for (let i = 0; i < size; i += 1) {
      const x = (i * 2) / (size - 1) - 1;
      curve[i] = Math.tanh(intensity * x) / normalizer;
    }
    return curve;
  }

  function makeLimiterCurve() {
    const size = 2048;
    const curve = new Float32Array(size);
    for (let i = 0; i < size; i += 1) {
      const x = (i * 2) / (size - 1) - 1;
      curve[i] = Math.tanh(1.16 * x) / Math.tanh(1.16);
    }
    return curve;
  }

  class SynthVoice {
    constructor(engine, midi, token, velocity) {
      this.engine = engine;
      this.midi = midi;
      this.token = token;
      this.velocity = velocity;
      this.startedAt = engine.ctx.currentTime;
      this.released = false;
      this.disposed = false;
      this.nodes = [];
      this.oscillators = [];
      this.stopTimer = null;
      this.stopTime = 0;
      this.build();
    }

    remember(node) {
      this.nodes.push(node);
      return node;
    }

    build() {
      const { ctx } = this.engine;
      const p = patch;
      const now = ctx.currentTime + 0.006;
      const frequency = 440 * Math.pow(2, (this.midi - 69) / 12);
      const nyquist = ctx.sampleRate * 0.47;
      const baseCutoff = cutoffHz(p.filter.cutoff, ctx.sampleRate);
      const peakCutoff = clamp(baseCutoff * Math.pow(2, (p.filter.envAmount * 48) / 12), 35, nyquist);
      const sustainCutoff = clamp(baseCutoff + (peakCutoff - baseCutoff) * p.filterEnv.sustain, 25, nyquist);
      const pulseWave = this.engine.pulseWave(p.osc.pulseWidth);

      this.mix = this.remember(ctx.createGain());
      this.mix.gain.value = 0.62;
      this.highpass = this.remember(ctx.createBiquadFilter());
      this.highpass.type = 'highpass';
      this.highpass.frequency.value = highpassHz(p.filter.highpass);
      this.highpass.Q.value = 0.55;
      this.lowpassA = this.remember(ctx.createBiquadFilter());
      this.lowpassA.type = 'lowpass';
      this.lowpassA.Q.value = 0.72 + p.filter.resonance * 10;
      this.lowpassB = this.remember(ctx.createBiquadFilter());
      this.lowpassB.type = 'lowpass';
      this.lowpassB.Q.value = 0.66 + p.filter.resonance * 7;
      this.amp = this.remember(ctx.createGain());

      this.mix.connect(this.highpass);
      this.highpass.connect(this.lowpassA);
      this.lowpassA.connect(this.lowpassB);
      this.lowpassB.connect(this.amp);
      this.amp.connect(this.engine.voiceBus);

      this.saw = this.remember(ctx.createOscillator());
      this.saw.type = 'sawtooth';
      this.saw.frequency.setValueAtTime(frequency, now);
      this.saw.detune.value = -p.osc.detune * 0.5;
      this.sawGain = this.remember(ctx.createGain());
      this.sawGain.gain.value = p.osc.saw;
      this.saw.connect(this.sawGain);
      this.sawGain.connect(this.mix);
      this.oscillators.push(this.saw);

      this.pulse = this.remember(ctx.createOscillator());
      try { this.pulse.setPeriodicWave(pulseWave); } catch (error) { this.pulse.type = 'square'; }
      this.pulse.frequency.setValueAtTime(frequency, now);
      this.pulse.detune.value = p.osc.detune * 0.5;
      this.pulseGain = this.remember(ctx.createGain());
      this.pulseGain.gain.value = p.osc.pulse;
      this.pulse.connect(this.pulseGain);
      this.pulseGain.connect(this.mix);
      this.oscillators.push(this.pulse);

      this.sub = this.remember(ctx.createOscillator());
      try { this.sub.setPeriodicWave(this.engine.pulseWave(0.5)); } catch (error) { this.sub.type = 'square'; }
      this.sub.frequency.setValueAtTime(frequency * 0.5, now);
      this.sub.detune.value = -p.osc.detune * 0.15;
      this.subGain = this.remember(ctx.createGain());
      this.subGain.gain.value = p.osc.sub;
      this.sub.connect(this.subGain);
      this.subGain.connect(this.mix);
      this.oscillators.push(this.sub);

      this.noiseGain = this.remember(ctx.createGain());
      this.noiseGain.gain.value = p.osc.noise;
      this.noise = this.remember(ctx.createBufferSource());
      this.noise.buffer = this.engine.noiseBuffer;
      this.noise.loop = true;
      this.noise.connect(this.noiseGain);
      this.noiseGain.connect(this.mix);

      this.lfo = this.remember(ctx.createOscillator());
      this.lfo.type = 'sine';
      this.lfo.frequency.value = p.lfo.rate;
      this.pitchLfoGain = this.remember(ctx.createGain());
      this.pitchLfoGain.gain.value = p.lfo.pitch * 35;
      this.lfo.connect(this.pitchLfoGain);
      this.pitchLfoGain.connect(this.saw.detune);
      this.pitchLfoGain.connect(this.pulse.detune);
      this.pitchLfoGain.connect(this.sub.detune);
      this.filterLfoGain = this.remember(ctx.createGain());
      this.filterLfoGain.gain.value = p.lfo.filter * Math.max(18, baseCutoff * 0.6);
      this.lfo.connect(this.filterLfoGain);
      this.filterLfoGain.connect(this.lowpassA.frequency);
      this.filterLfoGain.connect(this.lowpassB.frequency);

      const peak = Math.max(0.0002, 0.44 * this.velocity);
      const attackEnd = now + Math.max(0.003, p.amp.attack);
      const decayEnd = attackEnd + Math.max(0.02, p.amp.decay);
      this.amp.gain.setValueAtTime(0.0001, now);
      this.amp.gain.linearRampToValueAtTime(peak, attackEnd);
      this.amp.gain.exponentialRampToValueAtTime(Math.max(0.00012, peak * p.amp.sustain), decayEnd);

      const fAttackEnd = now + Math.max(0.003, p.filterEnv.attack);
      const fDecayEnd = fAttackEnd + Math.max(0.02, p.filterEnv.decay);
      for (const filter of [this.lowpassA, this.lowpassB]) {
        filter.frequency.setValueAtTime(baseCutoff, now);
        filter.frequency.linearRampToValueAtTime(peakCutoff, fAttackEnd);
        filter.frequency.exponentialRampToValueAtTime(sustainCutoff, fDecayEnd);
      }

      for (const oscillator of this.oscillators) oscillator.start(now);
      this.noise.start(now);
      this.lfo.start(now);
    }

    update(nextPatch) {
      if (this.disposed) return;
      const now = this.engine.ctx.currentTime;
      target(this.sawGain.gain, nextPatch.osc.saw, now);
      target(this.pulseGain.gain, nextPatch.osc.pulse, now);
      target(this.subGain.gain, nextPatch.osc.sub, now);
      target(this.noiseGain.gain, nextPatch.osc.noise, now);
      target(this.saw.detune, -nextPatch.osc.detune * 0.5, now);
      target(this.pulse.detune, nextPatch.osc.detune * 0.5, now);
      target(this.sub.detune, -nextPatch.osc.detune * 0.15, now);
      try { this.pulse.setPeriodicWave(this.engine.pulseWave(nextPatch.osc.pulseWidth)); } catch (error) { /* old Safari keeps the current wave */ }
      target(this.highpass.frequency, highpassHz(nextPatch.filter.highpass), now);
      target(this.lowpassA.Q, 0.72 + nextPatch.filter.resonance * 10, now);
      target(this.lowpassB.Q, 0.66 + nextPatch.filter.resonance * 7, now);
      target(this.lfo.frequency, nextPatch.lfo.rate, now);
      target(this.pitchLfoGain.gain, nextPatch.lfo.pitch * 35, now);
      target(this.filterLfoGain.gain, nextPatch.lfo.filter * Math.max(18, cutoffHz(nextPatch.filter.cutoff, this.engine.ctx.sampleRate) * 0.6), now);
    }

    release(force = false) {
      if (this.released || this.disposed) return;
      this.released = true;
      const now = this.engine.ctx.currentTime + 0.002;
      const duration = force ? 0.025 : Math.max(0.03, patch.amp.release);
      try {
        if (typeof this.amp.gain.cancelAndHoldAtTime === 'function') this.amp.gain.cancelAndHoldAtTime(now);
        else {
          this.amp.gain.cancelScheduledValues(now);
          this.amp.gain.setValueAtTime(Math.max(0.0001, this.amp.gain.value), now);
        }
        this.amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      } catch (error) {
        this.amp.gain.setValueAtTime(0.0001, now + duration);
      }
      this.stopTime = now + duration + 0.08;
      for (const oscillator of this.oscillators) {
        try { oscillator.stop(this.stopTime); } catch (error) { /* already stopping */ }
      }
      try { this.noise.stop(this.stopTime); } catch (error) { /* already stopping */ }
      try { this.lfo.stop(this.stopTime); } catch (error) { /* already stopping */ }
      this.stopTimer = window.setTimeout(() => this.dispose(), (duration + 0.18) * 1000);
    }

    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      if (this.stopTimer) window.clearTimeout(this.stopTimer);
      for (const node of this.nodes) {
        try { node.disconnect(); } catch (error) { /* disconnected by context */ }
      }
      this.engine.removeVoice(this);
    }
  }

  class SynthEngine {
    constructor() {
      this.ctx = null;
      this.voiceBus = null;
      this.masterGain = null;
      this.analyser = null;
      this.drive = null;
      this.compressor = null;
      this.limiter = null;
      this.chorusMix = null;
      this.noiseBuffer = null;
      this.voices = [];
      this.byToken = new Map();
      this.pulseWaves = new Map();
      this.frequencyData = null;
      this.resumePromise = null;
    }

    async start() {
      if (!this.ctx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) throw new Error('Web Audio API is unavailable');
        try {
          if (navigator.audioSession) navigator.audioSession.type = 'playback';
        } catch (error) { /* audioSession is optional */ }
        this.ctx = new AudioContextClass({ latencyHint: 'interactive' });
        this.buildGraph();
        this.watchContext();
        this.unlockIOS();
      }
      return this.resume();
    }

    async resume() {
      if (!this.ctx || this.ctx.state === 'closed') return false;
      if (this.ctx.state === 'running') return true;
      if (this.resumePromise) return this.resumePromise;
      this.resumePromise = Promise.resolve()
        .then(() => this.ctx.resume())
        .then(() => this.ctx.state === 'running')
        .catch(() => false)
        .finally(() => { this.resumePromise = null; });
      return this.resumePromise;
    }

    buildGraph() {
      const { ctx } = this;
      this.voiceBus = ctx.createGain();
      this.voiceBus.gain.value = 0.92;

      const dry = ctx.createGain();
      dry.gain.value = 0.86;
      this.voiceBus.connect(dry);

      const chorusSend = ctx.createGain();
      chorusSend.gain.value = 0.45;
      this.voiceBus.connect(chorusSend);

      const delayL = ctx.createDelay(0.1);
      const delayR = ctx.createDelay(0.1);
      delayL.delayTime.value = 0.018;
      delayR.delayTime.value = 0.026;
      const chorusLeft = ctx.createStereoPanner();
      const chorusRight = ctx.createStereoPanner();
      chorusLeft.pan.value = -0.78;
      chorusRight.pan.value = 0.78;
      const chorusBus = ctx.createGain();
      this.chorusMix = ctx.createGain();
      this.chorusMix.gain.value = patch.fx.chorus * 0.58;
      chorusSend.connect(delayL);
      chorusSend.connect(delayR);
      delayL.connect(chorusLeft);
      delayR.connect(chorusRight);
      chorusLeft.connect(chorusBus);
      chorusRight.connect(chorusBus);
      chorusBus.connect(this.chorusMix);

      const chorusLfoA = ctx.createOscillator();
      const chorusLfoB = ctx.createOscillator();
      const chorusDepthA = ctx.createGain();
      const chorusDepthB = ctx.createGain();
      chorusLfoA.frequency.value = 0.19;
      chorusLfoB.frequency.value = 0.27;
      chorusDepthA.gain.value = 0.0038;
      chorusDepthB.gain.value = 0.0046;
      chorusLfoA.connect(chorusDepthA);
      chorusLfoB.connect(chorusDepthB);
      chorusDepthA.connect(delayL.delayTime);
      chorusDepthB.connect(delayR.delayTime);
      chorusLfoA.start();
      chorusLfoB.start();

      const mix = ctx.createGain();
      dry.connect(mix);
      this.chorusMix.connect(mix);

      this.drive = ctx.createWaveShaper();
      this.drive.oversample = '2x';
      this.drive.curve = makeDriveCurve(patch.fx.drive);
      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -18;
      this.compressor.knee.value = 24;
      this.compressor.ratio.value = 5;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.18;
      this.limiter = ctx.createWaveShaper();
      this.limiter.oversample = '2x';
      this.limiter.curve = makeLimiterCurve();
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = patch.fx.muted ? 0 : patch.fx.master;
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.78;
      this.frequencyData = new Uint8Array(this.analyser.frequencyBinCount);

      mix.connect(this.drive);
      this.drive.connect(this.compressor);
      this.compressor.connect(this.limiter);
      this.limiter.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(ctx.destination);

      const noiseLength = Math.max(1, Math.floor(ctx.sampleRate * 2));
      this.noiseBuffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
      const noiseData = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < noiseData.length; i += 1) noiseData[i] = Math.random() * 2 - 1;
    }

    watchContext() {
      this.ctx.onstatechange = () => {
        if (!this.ctx) return;
        if (this.ctx.state === 'running') {
          setAudioState('ready', 'audio ready');
          if ($('statusText').textContent.includes('suspended') || $('statusText').textContent.includes('interrupted')) setStatus('Ready to play');
        } else if (this.ctx.state === 'interrupted') {
          this.releaseAll();
          setAudioState('warn', 'interrupted');
          setStatus('Audio interrupted — tap START AUDIO to resume', 'warn');
        } else if (this.ctx.state === 'suspended') {
          setAudioState('warn', 'audio suspended');
          setStatus('Audio suspended — tap START AUDIO to resume', 'warn');
        }
      };
    }

    unlockIOS() {
      try {
        const buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(this.ctx.destination);
        source.start(0);
        source.stop(this.ctx.currentTime + 0.05);
      } catch (error) { /* an unlock sample is a compatibility hint, not a failure */ }
    }

    pulseWave(width) {
      const key = Number(width).toFixed(3);
      if (this.pulseWaves.has(key)) return this.pulseWaves.get(key);
      const harmonics = 48;
      const real = new Float32Array(harmonics + 1);
      const imag = new Float32Array(harmonics + 1);
      for (let n = 1; n <= harmonics; n += 1) {
        imag[n] = (2 / (Math.PI * n)) * Math.sin(Math.PI * n * clamp(width, 0.03, 0.97));
      }
      const wave = this.ctx.createPeriodicWave(real, imag, { disableNormalization: false });
      this.pulseWaves.set(key, wave);
      return wave;
    }

    updatePatch(nextPatch) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      target(this.masterGain.gain, nextPatch.fx.muted ? 0 : nextPatch.fx.master, now, 0.025);
      target(this.chorusMix.gain, nextPatch.fx.chorus * 0.58, now, 0.03);
      this.drive.curve = makeDriveCurve(nextPatch.fx.drive);
      for (const voice of this.voices) voice.update(nextPatch);
    }

    noteOn(midi, token, velocity = 1) {
      if (!this.ctx || this.ctx.state === 'closed') return false;
      if (this.byToken.has(token)) return false;
      const maxVoices = Math.round(clamp(patch.fx.polyphony, 6, 12));
      const liveVoices = this.voices.filter(voice => !voice.disposed);
      if (liveVoices.length >= maxVoices) {
        const candidate = liveVoices.filter(voice => !voice.released).sort((a, b) => a.startedAt - b.startedAt)[0] || liveVoices[0];
        if (candidate) candidate.release(true);
      }
      const voice = new SynthVoice(this, midi, token, velocity);
      this.voices.push(voice);
      this.byToken.set(token, voice);
      return true;
    }

    noteOff(token) {
      const voice = this.byToken.get(token);
      if (!voice) return;
      this.byToken.delete(token);
      voice.release(false);
    }

    removeVoice(voice) {
      if (this.byToken.get(voice.token) === voice) this.byToken.delete(voice.token);
      this.voices = this.voices.filter(candidate => candidate !== voice);
    }

    releaseAll() {
      this.byToken.clear();
      for (const voice of [...this.voices]) voice.release(true);
    }

    visibleAgain() {
      if (!this.ctx) return;
      if (this.ctx.state !== 'running') {
        setAudioState('warn', 'tap to resume');
        setStatus('Tap START AUDIO to resume', 'warn');
      }
    }

    voiceCount() {
      return this.voices.filter(voice => !voice.disposed).length;
    }

    meter() {
      if (!this.analyser || !this.frequencyData) return 0;
      this.analyser.getByteFrequencyData(this.frequencyData);
      let peak = 0;
      for (const value of this.frequencyData) peak = Math.max(peak, value / 255);
      return peak;
    }

    drawSpectrum(context, width, height) {
      context.clearRect(0, 0, width, height);
      context.strokeStyle = 'rgba(169,243,211,.08)';
      context.lineWidth = 1;
      for (let y = 16; y < height; y += 17) {
        context.beginPath();
        context.moveTo(0, y + 0.5);
        context.lineTo(width, y + 0.5);
        context.stroke();
      }
      if (!this.analyser || !this.frequencyData) return;
      const bars = Math.min(96, this.frequencyData.length);
      const barWidth = width / bars;
      context.fillStyle = 'rgba(169,243,211,.78)';
      for (let i = 0; i < bars; i += 1) {
        const value = this.frequencyData[Math.floor(i * this.frequencyData.length / bars)] / 255;
        const barHeight = Math.max(1, value * (height - 8));
        context.fillRect(i * barWidth, height - barHeight, Math.max(1, barWidth - 1), barHeight);
      }
    }
  }

  const engine = new SynthEngine();

  function markCustom() {
    currentPreset = 'CUSTOM';
    $('presetSelect').value = currentPreset;
    $('presetReadout').textContent = currentPreset;
  }

  function applyPatch(nextPatch, name, message) {
    const muted = patch.fx.muted;
    patch = mergePatch(DEFAULT_PATCH, nextPatch);
    patch.fx.muted = muted;
    currentPreset = name;
    if (name !== 'CUSTOM') customPatch = customPatch || null;
    engine.updatePatch(patch);
    renderControls();
    persist();
    if (message) setStatus(message);
  }

  function randomPatch() {
    const next = clonePatch(PRESETS['FAT BASS']);
    const random = (min, max) => min + Math.random() * (max - min);
    next.osc.saw = random(0.62, 0.98);
    next.osc.pulse = random(0.2, 0.78);
    next.osc.pulseWidth = random(0.22, 0.72);
    next.osc.detune = Math.round(random(2, 14));
    next.osc.sub = random(0.2, 0.72);
    next.osc.noise = random(0, 0.075);
    next.filter.cutoff = random(0.16, 0.52);
    next.filter.resonance = random(0.08, 0.46);
    next.filter.highpass = random(0.015, 0.08);
    next.filter.envAmount = random(0.2, 0.78);
    next.amp.attack = random(0.004, 0.16);
    next.amp.decay = random(0.14, 0.62);
    next.amp.sustain = random(0.12, 0.62);
    next.amp.release = random(0.18, 0.86);
    next.filterEnv.attack = random(0.004, 0.16);
    next.filterEnv.decay = random(0.12, 0.6);
    next.filterEnv.sustain = random(0.08, 0.58);
    next.filterEnv.release = random(0.18, 0.82);
    next.lfo.rate = random(0.25, 7.5);
    next.lfo.pitch = random(0, 0.08);
    next.lfo.filter = random(0.02, 0.22);
    next.fx.chorus = random(0.08, 0.56);
    next.fx.drive = random(0.02, 0.3);
    next.fx.polyphony = Math.round(random(6, 10));
    return next;
  }

  function releaseToken(token) {
    const note = activeNotes.get(token);
    if (!note) return;
    engine.noteOff(token);
    activeNotes.delete(token);
    const tokens = elementTokens.get(note.key);
    if (tokens) {
      tokens.delete(token);
      if (!tokens.size) note.key.classList.remove('is-active');
    }
  }

  function startNote(index, token, key, velocity = 1) {
    if (!engine.ctx) {
      setStatus('Tap START AUDIO before playing', 'warn');
      return false;
    }
    const midi = (octave + 1) * 12 + index;
    if (!engine.noteOn(midi, token, velocity)) return false;
    activeNotes.set(token, { index, key, midi });
    elementTokens.get(key).add(token);
    key.classList.add('is-active');
    lastMidi = midi;
    $('noteReadout').textContent = midiName(midi);
    return true;
  }

  function releaseAllInputNotes() {
    for (const token of [...activeNotes.keys()]) releaseToken(token);
    pointerNotes.clear();
    pressedCodes.clear();
    elementTokens.forEach(tokens => tokens.clear());
    playableEls.forEach(key => key.classList.remove('is-active'));
    engine.releaseAll();
  }

  function setKeyboardView(view, shouldPersist = true) {
    const nextView = view === 'piano' ? 'piano' : 'pads';
    if (nextView !== keyboardView) releaseAllInputNotes();
    keyboardView = nextView;
    const pianoActive = keyboardView === 'piano';
    $('keyboardGrid').hidden = pianoActive;
    $('pianoKeyboard').hidden = !pianoActive;
    $('padsViewButton').classList.toggle('is-active', !pianoActive);
    $('pianoViewButton').classList.toggle('is-active', pianoActive);
    $('padsViewButton').setAttribute('aria-pressed', String(!pianoActive));
    $('pianoViewButton').setAttribute('aria-pressed', String(pianoActive));
    $('keyboardEyebrow').textContent = pianoActive ? '2 octave piano' : '16 chromatic pads';
    $('keyMapHint').innerHTML = pianoActive
      ? '<kbd>Z S X D C V G B H N J M</kbd> <kbd>Q 2 W 3 E R 5 T 6 Y 7 U</kbd>'
      : '<kbd>1 2 3 4</kbd> <kbd>Q W E R</kbd> <kbd>A S D F</kbd> <kbd>Z X C V</kbd>';
    if (shouldPersist) persist();
    setStatus(pianoActive ? 'Two octave piano ready' : 'Chromatic pads ready');
  }

  function changeOctave(delta) {
    octave = clamp(octave + delta, 1, 7);
    updateKeyLabels();
    persist();
    setStatus(`Octave ${octave}`);
  }

  function setPage(page) {
    pageTabs.forEach(tab => {
      const active = tab.dataset.page === page;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('[data-page-panel]').forEach(panel => {
      panel.hidden = panel.dataset.pagePanel !== page;
      panel.classList.toggle('is-active', panel.dataset.pagePanel === page);
    });
    $('pageTitle').textContent = PAGE_TITLES[page] || page;
  }

  function editableTarget(targetElement) {
    if (!targetElement) return false;
    const tag = targetElement.tagName;
    return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || targetElement.isContentEditable;
  }

  function bindPointerKeys() {
    playableEls.forEach(key => {
      const index = Number(key.dataset.noteOffset ?? key.dataset.index);
      const finish = event => {
        const note = pointerNotes.get(event.pointerId);
        if (!note) return;
        pointerNotes.delete(event.pointerId);
        releaseToken(note.token);
        try { key.releasePointerCapture(event.pointerId); } catch (error) { /* capture may already be gone */ }
      };
      key.addEventListener('pointerdown', event => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        const token = `pointer:${event.pointerId}`;
        pointerNotes.set(event.pointerId, { token });
        try { key.setPointerCapture(event.pointerId); } catch (error) { /* not supported in an old browser */ }
        startNote(index, token, key);
      });
      key.addEventListener('pointerup', finish);
      key.addEventListener('pointercancel', finish);
      key.addEventListener('lostpointercapture', finish);
      key.addEventListener('contextmenu', event => event.preventDefault());
    });
  }

  function bindKeyboard() {
    // Physical positions come from KeyboardEvent.code, not the translated key label.
    const padCodeToIndex = new Map(GRID_CODES.map((code, index) => [code, index]));
    const pianoCodeToIndex = new Map(PIANO_CODES.map((code, index) => [code, index]));
    window.addEventListener('keydown', event => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === 'Escape') {
        event.preventDefault();
        releaseAllInputNotes();
        setStatus('All notes released');
        return;
      }
      if (editableTarget(document.activeElement)) return;
      if (event.code === 'Minus' || event.code === 'NumpadSubtract') {
        event.preventDefault();
        changeOctave(-1);
        return;
      }
      if (event.code === 'Equal' || event.code === 'NumpadAdd') {
        event.preventDefault();
        changeOctave(1);
        return;
      }
      const codeToIndex = keyboardView === 'piano' ? pianoCodeToIndex : padCodeToIndex;
      const index = codeToIndex.get(event.code);
      if (index === undefined || pressedCodes.has(event.code)) return;
      event.preventDefault();
      pressedCodes.add(event.code);
      const key = keyboardView === 'piano' ? pianoElsByOffset[index] : padEls[index];
      startNote(index, `keyboard:${event.code}`, key);
    });
    window.addEventListener('keyup', event => {
      if (!pressedCodes.delete(event.code)) return;
      releaseToken(`keyboard:${event.code}`);
    });
  }

  function bindControls() {
    pageTabs.forEach(tab => tab.addEventListener('click', () => setPage(tab.dataset.page)));
    controlInputs.forEach(input => {
      input.addEventListener('input', () => {
        setPath(patch, input.dataset.param, Number(input.value));
        markCustom();
        const output = $(`${input.id}Value`);
        if (output) output.textContent = formatValue(input, Number(input.value));
        engine.updatePatch(patch);
        persist();
      });
    });
    $('presetSelect').addEventListener('change', event => {
      const name = event.target.value;
      if (name === 'CUSTOM' && customPatch) applyPatch(customPatch, 'CUSTOM', 'Custom patch loaded');
      else if (PRESETS[name]) applyPatch(PRESETS[name], name, `${name} loaded`);
    });
    $('saveButton').addEventListener('click', () => {
      customPatch = clonePatch(patch);
      currentPreset = 'CUSTOM';
      persist();
      renderControls();
      setStatus('Custom patch saved locally');
    });
    $('resetButton').addEventListener('click', () => applyPatch(PRESETS['FAT BASS'], 'FAT BASS', 'FAT BASS restored'));
    $('randomButton').addEventListener('click', () => applyPatch(randomPatch(), 'CUSTOM', 'Musical random patch generated'));
    $('muteButton').addEventListener('click', () => {
      patch.fx.muted = !patch.fx.muted;
      engine.updatePatch(patch);
      persist();
      renderControls();
      setStatus(patch.fx.muted ? 'Master muted' : 'Master unmuted');
    });
    $('octaveDown').addEventListener('click', () => changeOctave(-1));
    $('octaveUp').addEventListener('click', () => changeOctave(1));
    $('padsViewButton').addEventListener('click', () => setKeyboardView('pads'));
    $('pianoViewButton').addEventListener('click', () => setKeyboardView('piano'));
    $('audioStart').addEventListener('click', async () => {
      $('audioStart').disabled = true;
      setStatus('Starting audio…');
      try {
        const ready = await engine.start();
        if (ready) {
          setAudioState('ready', 'audio ready');
          setStatus('Ready to play');
        } else {
          setAudioState('warn', 'tap to retry');
          setStatus('Audio did not resume — tap START AUDIO again', 'warn');
        }
      } catch (error) {
        setAudioState('warn', 'unavailable');
        setStatus(`Web Audio unavailable: ${error.message}`, 'warn');
      } finally {
        $('audioStart').disabled = false;
      }
    });
  }

  function drawFrame() {
    const width = scope.width;
    const height = scope.height;
    engine.drawSpectrum(scopeCtx, width, height);
    const level = engine.meter();
    $('meterFill').style.width = `${Math.round(level * 100)}%`;
    $('voiceReadout').textContent = `${engine.voiceCount()} / ${Math.round(patch.fx.polyphony)}`;
    window.requestAnimationFrame(drawFrame);
  }

  bindPointerKeys();
  bindKeyboard();
  bindControls();
  window.addEventListener('blur', releaseAllInputNotes);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') releaseAllInputNotes();
    else {
      engine.visibleAgain();
      if (engine.ctx && engine.ctx.state !== 'running') setStatus('Tap START AUDIO to resume', 'warn');
    }
  });
  renderControls();
  setPage('OSC');
  setKeyboardView(keyboardView, false);
  drawFrame();

  window.microSynth = {
    engine,
    noteOn: (index, token = `test:${index}`) => startNote(index, token, padEls[index]),
    noteOff: token => releaseToken(token),
    releaseAll: releaseAllInputNotes,
    setKeyboardView,
    getState: () => ({ patch: clonePatch(patch), octave, keyboardView, currentPreset, lastNote: midiName(lastMidi) })
  };
})();
