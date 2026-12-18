/* micro synth — dependency-free Web Audio instrument.
   AudioContext is created only by START AUDIO. Input ownership, arpeggiator
   voices and recorder capture are kept separate so every lifecycle exit can
   release sound deterministically. */

(() => {
  'use strict';

  const STORAGE_KEY = 'micro-synth:v1';
  const MAX_RECORD_SECONDS = 600;
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const GRID_CODES = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyZ', 'KeyX', 'KeyC', 'KeyV'];
  const PIANO_CODES = ['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM', 'KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU'];
  const PIANO_GLYPHS = ['Z', 'S', 'X', 'D', 'C', 'V', 'G', 'B', 'H', 'N', 'J', 'M', 'Q', '2', 'W', '3', 'E', 'R', '5', 'T', '6', 'Y', '7', 'U'];
  const PIANO_WHITE_OFFSETS = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23];
  const PIANO_BLACK_OFFSETS = [1, 3, 6, 8, 10, 13, 15, 18, 20, 22];
  const PIANO_BLACK_POSITIONS = [1, 2, 4, 5, 6, 8, 9, 11, 12, 13];
  const PAGE_TITLES = { OSC: 'OSCILLATORS', FILTER: 'FILTER', ENV: 'ENVELOPES', LFO: 'LFO', FX: 'EFFECTS', ARP: 'ARPEGGIATOR', REC: 'RECORDER' };
  const PHONE_ONLY_PAGES = new Set(['ARP', 'REC']);
  const DESKTOP_QUERY = '(min-width: 860px)';
  const RATE_BEATS = { '1/4': 1, '1/8': 0.5, '1/16': 0.25, '1/32': 0.125 };

  const DEFAULT_PATCH = {
    osc: { saw: 0.9, pulse: 0.55, pulseWidth: 0.42, detune: 7, sub: 0.66, noise: 0.03 },
    filter: { cutoff: 0.24, resonance: 0.22, highpass: 0.03, envAmount: 0.5 },
    amp: { attack: 0.015, decay: 0.22, sustain: 0.22, release: 0.42 },
    filterEnv: { attack: 0.012, decay: 0.35, sustain: 0.28, release: 0.42 },
    lfo: { rate: 5.2, pitch: 0.05, filter: 0.18 },
    fx: { chorus: 0.26, drive: 0.16, delayTime: 0.28, delayFeedback: 0.28, delayMix: 0.18, reverbSize: 1.8, reverbMix: 0.12, master: 0.78, polyphony: 8, muted: false }
  };

  const PRESETS = {
    INIT: {
      osc: { saw: 0.76, pulse: 0.32, pulseWidth: 0.5, detune: 3, sub: 0.14, noise: 0 },
      filter: { cutoff: 0.6, resonance: 0.08, highpass: 0.02, envAmount: 0.2 },
      amp: { attack: 0.01, decay: 0.3, sustain: 0.52, release: 0.3 },
      filterEnv: { attack: 0.01, decay: 0.28, sustain: 0.35, release: 0.3 },
      lfo: { rate: 4.5, pitch: 0.01, filter: 0.04 },
      fx: { chorus: 0.08, drive: 0.03, delayTime: 0.24, delayFeedback: 0.18, delayMix: 0.06, reverbSize: 1.2, reverbMix: 0.06, master: 0.76, polyphony: 8, muted: false }
    },
    'FAT BASS': DEFAULT_PATCH,
    'JUNO PAD': {
      osc: { saw: 0.67, pulse: 0.58, pulseWidth: 0.47, detune: 11, sub: 0.14, noise: 0.01 },
      filter: { cutoff: 0.36, resonance: 0.13, highpass: 0.025, envAmount: 0.34 },
      amp: { attack: 0.44, decay: 0.7, sustain: 0.7, release: 1.25 },
      filterEnv: { attack: 0.38, decay: 0.72, sustain: 0.58, release: 1.1 },
      lfo: { rate: 0.55, pitch: 0.012, filter: 0.08 },
      fx: { chorus: 0.68, drive: 0.04, delayTime: 0.42, delayFeedback: 0.22, delayMix: 0.14, reverbSize: 2.8, reverbMix: 0.27, master: 0.65, polyphony: 10, muted: false }
    },
    'RESO LEAD': {
      osc: { saw: 0.82, pulse: 0.38, pulseWidth: 0.31, detune: 8, sub: 0.06, noise: 0.012 },
      filter: { cutoff: 0.3, resonance: 0.67, highpass: 0.04, envAmount: 0.58 },
      amp: { attack: 0.006, decay: 0.3, sustain: 0.62, release: 0.28 },
      filterEnv: { attack: 0.006, decay: 0.24, sustain: 0.22, release: 0.25 },
      lfo: { rate: 5.7, pitch: 0.04, filter: 0.1 },
      fx: { chorus: 0.2, drive: 0.16, delayTime: 0.32, delayFeedback: 0.32, delayMix: 0.2, reverbSize: 1.4, reverbMix: 0.1, master: 0.68, polyphony: 8, muted: false }
    },
    'DARK PLUCK': {
      osc: { saw: 0.7, pulse: 0.28, pulseWidth: 0.57, detune: 5, sub: 0.28, noise: 0.025 },
      filter: { cutoff: 0.19, resonance: 0.24, highpass: 0.025, envAmount: 0.72 },
      amp: { attack: 0.004, decay: 0.19, sustain: 0.08, release: 0.24 },
      filterEnv: { attack: 0.003, decay: 0.18, sustain: 0.04, release: 0.18 },
      lfo: { rate: 6.4, pitch: 0.008, filter: 0.025 },
      fx: { chorus: 0.12, drive: 0.1, delayTime: 0.22, delayFeedback: 0.3, delayMix: 0.22, reverbSize: 1.6, reverbMix: 0.12, master: 0.72, polyphony: 8, muted: false }
    },
    'ROUND BASS': {
      osc: { saw: 0.24, pulse: 0.72, pulseWidth: 0.49, detune: 2, sub: 0.78, noise: 0 },
      filter: { cutoff: 0.29, resonance: 0.1, highpass: 0.015, envAmount: 0.4 },
      amp: { attack: 0.012, decay: 0.34, sustain: 0.48, release: 0.24 },
      filterEnv: { attack: 0.008, decay: 0.32, sustain: 0.2, release: 0.22 },
      lfo: { rate: 1.1, pitch: 0.006, filter: 0.03 },
      fx: { chorus: 0.06, drive: 0.12, delayTime: 0.18, delayFeedback: 0.12, delayMix: 0.03, reverbSize: 0.7, reverbMix: 0.025, master: 0.72, polyphony: 8, muted: false }
    },
    'CLOUD PAD': {
      osc: { saw: 0.54, pulse: 0.54, pulseWidth: 0.64, detune: 18, sub: 0.08, noise: 0.035 },
      filter: { cutoff: 0.42, resonance: 0.2, highpass: 0.08, envAmount: 0.24 },
      amp: { attack: 0.72, decay: 1.1, sustain: 0.8, release: 1.8 },
      filterEnv: { attack: 0.8, decay: 1.2, sustain: 0.72, release: 1.7 },
      lfo: { rate: 0.22, pitch: 0.025, filter: 0.16 },
      fx: { chorus: 0.62, drive: 0.025, delayTime: 0.56, delayFeedback: 0.42, delayMix: 0.28, reverbSize: 4.1, reverbMix: 0.42, master: 0.56, polyphony: 10, muted: false }
    },
    'BRIGHT LEAD': {
      osc: { saw: 0.72, pulse: 0.52, pulseWidth: 0.24, detune: 12, sub: 0.04, noise: 0.008 },
      filter: { cutoff: 0.55, resonance: 0.38, highpass: 0.07, envAmount: 0.38 },
      amp: { attack: 0.008, decay: 0.22, sustain: 0.7, release: 0.2 },
      filterEnv: { attack: 0.006, decay: 0.3, sustain: 0.42, release: 0.2 },
      lfo: { rate: 6.2, pitch: 0.07, filter: 0.04 },
      fx: { chorus: 0.28, drive: 0.11, delayTime: 0.27, delayFeedback: 0.38, delayMix: 0.24, reverbSize: 1.5, reverbMix: 0.13, master: 0.64, polyphony: 8, muted: false }
    },
    'TAPE KEYS': {
      osc: { saw: 0.46, pulse: 0.48, pulseWidth: 0.53, detune: 6, sub: 0.18, noise: 0.018 },
      filter: { cutoff: 0.46, resonance: 0.1, highpass: 0.045, envAmount: 0.3 },
      amp: { attack: 0.018, decay: 0.48, sustain: 0.42, release: 0.54 },
      filterEnv: { attack: 0.012, decay: 0.4, sustain: 0.32, release: 0.5 },
      lfo: { rate: 0.38, pitch: 0.045, filter: 0.04 },
      fx: { chorus: 0.34, drive: 0.09, delayTime: 0.34, delayFeedback: 0.22, delayMix: 0.14, reverbSize: 1.9, reverbMix: 0.18, master: 0.68, polyphony: 10, muted: false }
    },
    'SOFT BRASS': {
      osc: { saw: 0.64, pulse: 0.46, pulseWidth: 0.39, detune: 9, sub: 0.1, noise: 0.006 },
      filter: { cutoff: 0.32, resonance: 0.08, highpass: 0.035, envAmount: 0.58 },
      amp: { attack: 0.16, decay: 0.48, sustain: 0.7, release: 0.62 },
      filterEnv: { attack: 0.12, decay: 0.5, sustain: 0.44, release: 0.58 },
      lfo: { rate: 4.8, pitch: 0.018, filter: 0.025 },
      fx: { chorus: 0.3, drive: 0.06, delayTime: 0.3, delayFeedback: 0.16, delayMix: 0.08, reverbSize: 2.1, reverbMix: 0.2, master: 0.64, polyphony: 10, muted: false }
    },
    'AIR AMBIENT': {
      osc: { saw: 0.4, pulse: 0.36, pulseWidth: 0.71, detune: 21, sub: 0.03, noise: 0.09 },
      filter: { cutoff: 0.48, resonance: 0.3, highpass: 0.16, envAmount: 0.2 },
      amp: { attack: 0.92, decay: 1.3, sustain: 0.76, release: 2 },
      filterEnv: { attack: 0.7, decay: 1.4, sustain: 0.62, release: 1.9 },
      lfo: { rate: 0.16, pitch: 0.035, filter: 0.22 },
      fx: { chorus: 0.54, drive: 0.018, delayTime: 0.68, delayFeedback: 0.52, delayMix: 0.36, reverbSize: 4.5, reverbMix: 0.5, master: 0.5, polyphony: 10, muted: false }
    },
    'ACID STEP': {
      osc: { saw: 0.7, pulse: 0.25, pulseWidth: 0.3, detune: 2, sub: 0.18, noise: 0.008 },
      filter: { cutoff: 0.16, resonance: 0.82, highpass: 0.03, envAmount: 0.9 },
      amp: { attack: 0.003, decay: 0.16, sustain: 0.16, release: 0.09 },
      filterEnv: { attack: 0.003, decay: 0.21, sustain: 0.03, release: 0.11 },
      lfo: { rate: 3.2, pitch: 0.004, filter: 0.018 },
      fx: { chorus: 0.04, drive: 0.24, delayTime: 0.19, delayFeedback: 0.44, delayMix: 0.22, reverbSize: 0.8, reverbMix: 0.06, master: 0.62, polyphony: 8, muted: false }
    },
    'GLASS PLUCK': {
      osc: { saw: 0.24, pulse: 0.62, pulseWidth: 0.18, detune: 15, sub: 0.02, noise: 0.012 },
      filter: { cutoff: 0.66, resonance: 0.44, highpass: 0.12, envAmount: 0.52 },
      amp: { attack: 0.003, decay: 0.36, sustain: 0.03, release: 0.48 },
      filterEnv: { attack: 0.003, decay: 0.29, sustain: 0.02, release: 0.42 },
      lfo: { rate: 7.4, pitch: 0.012, filter: 0.04 },
      fx: { chorus: 0.24, drive: 0.035, delayTime: 0.41, delayFeedback: 0.46, delayMix: 0.3, reverbSize: 2.6, reverbMix: 0.3, master: 0.59, polyphony: 10, muted: false }
    }
  };

  const DEFAULT_ARP = { enabled: false, bpm: 120, rate: '1/16', pattern: 'UP', octaves: 1, gate: 0.55 };
  const $ = id => document.getElementById(id);

  function clonePatch(value) { return JSON.parse(JSON.stringify(value)); }
  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
  function getPath(root, path) { return path.split('.').reduce((value, key) => value && value[key], root); }
  function setPath(root, path, value) {
    const parts = path.split('.');
    const leaf = parts.pop();
    const parent = parts.reduce((value, key) => value[key], root);
    parent[leaf] = value;
  }
  function mergePatch(base, incoming) {
    const result = clonePatch(base);
    if (!incoming || typeof incoming !== 'object') return result;
    for (const [key, value] of Object.entries(incoming)) {
      if (value && typeof value === 'object' && !Array.isArray(value) && result[key]) result[key] = mergePatch(result[key], value);
      else if (Object.prototype.hasOwnProperty.call(result, key)) result[key] = value;
    }
    return result;
  }
  function storedData() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return value && typeof value === 'object' ? value : null;
    } catch (error) { return null; }
  }
  function cutoffHz(value, sampleRate = 48000) {
    const max = Math.max(1200, Math.min(18000, sampleRate * 0.44));
    return 70 * Math.pow(max / 70, clamp(value, 0, 1));
  }
  function highpassHz(value) { return 18 * Math.pow(1200 / 18, clamp(value, 0, 1)); }
  function midiName(midi) {
    if (midi === null || midi === undefined) return '—';
    return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
  }
  function formatClock(seconds) {
    const safe = Math.max(0, seconds || 0);
    const minutes = Math.floor(safe / 60);
    const rest = safe - minutes * 60;
    return `${String(minutes).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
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
  function target(param, value, time, timeConstant = 0.015) {
    if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(value, time, timeConstant);
    else param.setValueAtTime(value, time);
  }
  function makeDriveCurve(amount) {
    const curve = new Float32Array(2048);
    const intensity = 1 + clamp(amount, 0, 1) * 10;
    const normalizer = Math.tanh(intensity);
    for (let i = 0; i < curve.length; i += 1) {
      const x = (i * 2) / (curve.length - 1) - 1;
      curve[i] = Math.tanh(intensity * x) / normalizer;
    }
    return curve;
  }
  function makeLimiterCurve() {
    const curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i += 1) {
      const x = (i * 2) / (curve.length - 1) - 1;
      curve[i] = Math.tanh(1.16 * x) / Math.tanh(1.16);
    }
    return curve;
  }
  function encodeWav(channels, sampleRate) {
    const channelCount = Math.max(1, Math.min(2, channels.length));
    const frameCount = channels[0]?.length || 0;
    const bytesPerSample = 2;
    const dataSize = frameCount * channelCount * bytesPerSample;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);
    const writeText = (offset, value) => { for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i)); };
    writeText(0, 'RIFF'); view.setUint32(4, 36 + dataSize, true); writeText(8, 'WAVE'); writeText(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channelCount, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * channelCount * bytesPerSample, true);
    view.setUint16(32, channelCount * bytesPerSample, true); view.setUint16(34, 16, true); writeText(36, 'data'); view.setUint32(40, dataSize, true);
    let offset = 44;
    for (let frame = 0; frame < frameCount; frame += 1) {
      for (let channel = 0; channel < channelCount; channel += 1) {
        const sample = clamp(channels[channel][frame] || 0, -1, 1);
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }
    return new Blob([buffer], { type: 'audio/wav' });
  }

  function buildPiano() {
    const keyboard = $('pianoKeyboard');
    const createKey = (offset, color, position) => {
      const key = document.createElement('button');
      key.type = 'button'; key.className = `piano-key ${color}`; key.dataset.noteOffset = String(offset); key.dataset.code = PIANO_CODES[offset];
      if (position !== undefined) key.style.left = `${position / 14 * 100}%`;
      const glyph = document.createElement('span'); glyph.className = 'piano-glyph'; glyph.textContent = PIANO_GLYPHS[offset];
      const note = document.createElement('span'); note.className = 'piano-note';
      key.append(glyph, note); keyboard.append(key);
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
  const SCOPE_COLORS = { grid: 'rgba(10,10,10,.12)', bar: '#0a0a0a' };
  function readScopeColors() { const styles = getComputedStyle(document.documentElement); SCOPE_COLORS.grid = styles.getPropertyValue('--lcd-off').trim() || SCOPE_COLORS.grid; SCOPE_COLORS.bar = styles.getPropertyValue('--lcd-on').trim() || SCOPE_COLORS.bar; }
  // The track fill follows the thumb through --p (0…1), see .range styles.
  function paintRange(input) { const min = Number(input.min || 0); const max = Number(input.max || 1); const span = max - min || 1; input.style.setProperty('--p', String(clamp((Number(input.value) - min) / span, 0, 1))); }
  const scopeCtx = scope.getContext('2d');

  let octave = 3;
  let lastMidi = null;
  let currentPreset = 'FAT BASS';
  let keyboardView = 'pads';
  let currentPage = 'OSC';
  let customPatch = null;
  let patch = clonePatch(DEFAULT_PATCH);
  let arpSettings = clonePatch(DEFAULT_ARP);
  const activeNotes = new Map();
  const elementTokens = new Map(playableEls.map(key => [key, new Set()]));
  const pressedCodes = new Set();
  const pointerNotes = new Map();

  const stored = storedData();
  if (stored) {
    patch = mergePatch(DEFAULT_PATCH, stored.patch || stored);
    customPatch = stored.customPatch ? mergePatch(DEFAULT_PATCH, stored.customPatch) : null;
    octave = clamp(Number(stored.octave) || 3, 1, 7);
    keyboardView = stored.keyboardView === 'piano' ? 'piano' : 'pads';
    currentPreset = PRESETS[stored.currentPreset] ? stored.currentPreset : (customPatch ? 'CUSTOM' : 'FAT BASS');
    arpSettings = mergePatch(DEFAULT_ARP, stored.arp);
    arpSettings.enabled = Boolean(arpSettings.enabled);
    arpSettings.bpm = Math.round(clamp(Number(arpSettings.bpm) || 120, 50, 220));
    arpSettings.rate = RATE_BEATS[arpSettings.rate] ? arpSettings.rate : '1/16';
    arpSettings.pattern = ['UP', 'DOWN', 'UP/DOWN', 'PLAYED', 'RANDOM'].includes(arpSettings.pattern) ? arpSettings.pattern : 'UP';
    arpSettings.octaves = Math.round(clamp(Number(arpSettings.octaves) || 1, 1, 3));
    arpSettings.gate = clamp(Number(arpSettings.gate) || 0.55, 0.1, 0.95);
  }

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ patch, customPatch, currentPreset, octave, keyboardView, arp: arpSettings })); }
    catch (error) { setStatus('Local storage unavailable', 'warn'); }
  }
  function setStatus(message, tone = '') {
    $('statusText').textContent = message;
    const indicator = document.querySelector('.audio-indicator');
    indicator.classList.toggle('warn', tone === 'warn');
  }
  function setAudioState(kind, message) {
    const indicator = document.querySelector('.audio-indicator');
    indicator.classList.toggle('ready', kind === 'ready'); indicator.classList.toggle('warn', kind === 'warn');
    $('audioState').textContent = message; $('audioStart').classList.toggle('is-ready', kind === 'ready');
    $('audioStart').textContent = kind === 'ready' ? 'AUDIO READY' : 'START AUDIO';
  }

  class SynthVoice {
    constructor(engine, midi, token, velocity) {
      this.engine = engine; this.midi = midi; this.token = token; this.velocity = velocity;
      this.startedAt = engine.ctx.currentTime; this.released = false; this.forceEnding = false; this.disposed = false; this.nodes = []; this.oscillators = []; this.stopTimer = null;
      this.build();
    }
    remember(node) { this.nodes.push(node); return node; }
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

      this.mix = this.remember(ctx.createGain()); this.mix.gain.value = 0.58;
      this.highpass = this.remember(ctx.createBiquadFilter()); this.highpass.type = 'highpass'; this.highpass.frequency.value = highpassHz(p.filter.highpass); this.highpass.Q.value = 0.55;
      this.lowpassA = this.remember(ctx.createBiquadFilter()); this.lowpassA.type = 'lowpass'; this.lowpassA.Q.value = 0.72 + p.filter.resonance * 10;
      this.lowpassB = this.remember(ctx.createBiquadFilter()); this.lowpassB.type = 'lowpass'; this.lowpassB.Q.value = 0.66 + p.filter.resonance * 7;
      this.amp = this.remember(ctx.createGain());
      this.mix.connect(this.highpass); this.highpass.connect(this.lowpassA); this.lowpassA.connect(this.lowpassB); this.lowpassB.connect(this.amp); this.amp.connect(this.engine.voiceBus);

      this.saw = this.remember(ctx.createOscillator()); this.saw.type = 'sawtooth'; this.saw.frequency.setValueAtTime(frequency, now); this.saw.detune.value = -p.osc.detune * 0.5;
      this.sawGain = this.remember(ctx.createGain()); this.sawGain.gain.value = p.osc.saw; this.saw.connect(this.sawGain); this.sawGain.connect(this.mix); this.oscillators.push(this.saw);
      this.pulse = this.remember(ctx.createOscillator());
      try { this.pulse.setPeriodicWave(pulseWave); } catch (error) { this.pulse.type = 'square'; }
      this.pulse.frequency.setValueAtTime(frequency, now); this.pulse.detune.value = p.osc.detune * 0.5;
      this.pulseGain = this.remember(ctx.createGain()); this.pulseGain.gain.value = p.osc.pulse; this.pulse.connect(this.pulseGain); this.pulseGain.connect(this.mix); this.oscillators.push(this.pulse);
      this.sub = this.remember(ctx.createOscillator());
      try { this.sub.setPeriodicWave(this.engine.pulseWave(0.5)); } catch (error) { this.sub.type = 'square'; }
      this.sub.frequency.setValueAtTime(frequency * 0.5, now); this.sub.detune.value = -p.osc.detune * 0.15;
      this.subGain = this.remember(ctx.createGain()); this.subGain.gain.value = p.osc.sub; this.sub.connect(this.subGain); this.subGain.connect(this.mix); this.oscillators.push(this.sub);
      this.noiseGain = this.remember(ctx.createGain()); this.noiseGain.gain.value = p.osc.noise;
      this.noise = this.remember(ctx.createBufferSource()); this.noise.buffer = this.engine.noiseBuffer; this.noise.loop = true; this.noise.connect(this.noiseGain); this.noiseGain.connect(this.mix);

      this.lfo = this.remember(ctx.createOscillator()); this.lfo.type = 'sine'; this.lfo.frequency.value = p.lfo.rate;
      this.pitchLfoGain = this.remember(ctx.createGain()); this.pitchLfoGain.gain.value = p.lfo.pitch * 35; this.lfo.connect(this.pitchLfoGain);
      this.pitchLfoGain.connect(this.saw.detune); this.pitchLfoGain.connect(this.pulse.detune); this.pitchLfoGain.connect(this.sub.detune);
      this.filterLfoGain = this.remember(ctx.createGain()); this.filterLfoGain.gain.value = p.lfo.filter * Math.max(18, baseCutoff * 0.6); this.lfo.connect(this.filterLfoGain);
      this.filterLfoGain.connect(this.lowpassA.frequency); this.filterLfoGain.connect(this.lowpassB.frequency);

      const peak = Math.max(0.0002, 0.42 * this.velocity);
      const attackEnd = now + Math.max(0.003, p.amp.attack); const decayEnd = attackEnd + Math.max(0.02, p.amp.decay);
      this.amp.gain.setValueAtTime(0.0001, now); this.amp.gain.linearRampToValueAtTime(peak, attackEnd); this.amp.gain.exponentialRampToValueAtTime(Math.max(0.00012, peak * p.amp.sustain), decayEnd);
      const fAttackEnd = now + Math.max(0.003, p.filterEnv.attack); const fDecayEnd = fAttackEnd + Math.max(0.02, p.filterEnv.decay);
      for (const filter of [this.lowpassA, this.lowpassB]) {
        filter.frequency.setValueAtTime(baseCutoff, now); filter.frequency.linearRampToValueAtTime(peakCutoff, fAttackEnd); filter.frequency.exponentialRampToValueAtTime(sustainCutoff, fDecayEnd);
      }
      for (const oscillator of this.oscillators) oscillator.start(now);
      this.noise.start(now); this.lfo.start(now);
    }
    update(nextPatch) {
      if (this.disposed) return;
      const now = this.engine.ctx.currentTime;
      target(this.sawGain.gain, nextPatch.osc.saw, now); target(this.pulseGain.gain, nextPatch.osc.pulse, now); target(this.subGain.gain, nextPatch.osc.sub, now); target(this.noiseGain.gain, nextPatch.osc.noise, now);
      target(this.saw.detune, -nextPatch.osc.detune * 0.5, now); target(this.pulse.detune, nextPatch.osc.detune * 0.5, now); target(this.sub.detune, -nextPatch.osc.detune * 0.15, now);
      try { this.pulse.setPeriodicWave(this.engine.pulseWave(nextPatch.osc.pulseWidth)); } catch (error) { /* old Safari keeps the current wave */ }
      target(this.highpass.frequency, highpassHz(nextPatch.filter.highpass), now); target(this.lowpassA.Q, 0.72 + nextPatch.filter.resonance * 10, now); target(this.lowpassB.Q, 0.66 + nextPatch.filter.resonance * 7, now);
      target(this.lfo.frequency, nextPatch.lfo.rate, now); target(this.pitchLfoGain.gain, nextPatch.lfo.pitch * 35, now);
      target(this.filterLfoGain.gain, nextPatch.lfo.filter * Math.max(18, cutoffHz(nextPatch.filter.cutoff, this.engine.ctx.sampleRate) * 0.6), now);
    }
    release(force = false) {
      if (this.disposed || (this.released && !force) || (force && this.forceEnding)) return;
      if (force) this.forceEnding = true;
      if (this.stopTimer) window.clearTimeout(this.stopTimer);
      this.released = true;
      const now = this.engine.ctx.currentTime + 0.002;
      const duration = force ? 0.025 : Math.max(0.03, patch.amp.release);
      try {
        if (typeof this.amp.gain.cancelAndHoldAtTime === 'function') this.amp.gain.cancelAndHoldAtTime(now);
        else { this.amp.gain.cancelScheduledValues(now); this.amp.gain.setValueAtTime(Math.max(0.0001, this.amp.gain.value), now); }
        this.amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      } catch (error) { this.amp.gain.setValueAtTime(0.0001, now + duration); }
      const stopTime = now + duration + (force ? 0.045 : 0.08);
      for (const oscillator of this.oscillators) { try { oscillator.stop(stopTime); } catch (error) { /* already stopping */ } }
      try { this.noise.stop(stopTime); } catch (error) { /* already stopping */ }
      try { this.lfo.stop(stopTime); } catch (error) { /* already stopping */ }
      this.stopTimer = window.setTimeout(() => this.dispose(), (duration + (force ? 0.085 : 0.18)) * 1000);
    }
    dispose() {
      if (this.disposed) return;
      this.disposed = true; if (this.stopTimer) window.clearTimeout(this.stopTimer);
      for (const node of this.nodes) { try { node.disconnect(); } catch (error) { /* context may be closed */ } }
      this.engine.removeVoice(this);
    }
  }

  class SynthEngine {
    constructor() {
      this.ctx = null; this.voiceBus = null; this.masterGain = null; this.analyser = null; this.drive = null; this.compressor = null; this.limiter = null;
      this.chorusMix = null; this.delayNode = null; this.delayFeedback = null; this.delayWet = null; this.reverb = null; this.reverbWet = null; this.reverbSize = 0;
      this.noiseBuffer = null; this.voices = []; this.byToken = new Map(); this.pulseWaves = new Map(); this.frequencyData = null; this.resumePromise = null;
      this.captureNode = null; this.captureHandler = null; this.captureMode = 'pending'; this.mediaDestination = null; this.reverbUpdateTimer = null;
    }
    async start() {
      if (!this.ctx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) throw new Error('Web Audio API is unavailable');
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (error) { /* optional */ }
        this.ctx = new AudioContextClass({ latencyHint: 'interactive' });
        this.buildGraph(); await this.setupCapture(); this.watchContext(); this.unlockIOS();
      }
      return this.resume();
    }
    async resume() {
      if (!this.ctx || this.ctx.state === 'closed') return false;
      if (this.ctx.state === 'running') return true;
      if (this.resumePromise) return this.resumePromise;
      this.resumePromise = Promise.resolve().then(() => this.ctx.resume()).then(() => this.ctx.state === 'running').catch(() => false).finally(() => { this.resumePromise = null; });
      return this.resumePromise;
    }
    createImpulse(seconds) {
      const duration = clamp(Number(seconds) || 1.8, 0.4, 4.5);
      const length = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
      const buffer = this.ctx.createBuffer(2, length, this.ctx.sampleRate);
      for (let channel = 0; channel < 2; channel += 1) {
        const data = buffer.getChannelData(channel);
        for (let i = 0; i < length; i += 1) {
          const progress = i / length;
          const envelope = Math.pow(1 - progress, 2.4) * Math.exp(-progress * 2.2);
          const early = i < this.ctx.sampleRate * 0.035 ? (1 - i / (this.ctx.sampleRate * 0.035)) * 0.24 : 0;
          data[i] = (Math.random() * 2 - 1) * (envelope * 0.74 + early);
        }
      }
      return buffer;
    }
    async setupCapture() {
      const { ctx } = this;
      if (ctx.audioWorklet && typeof window.AudioWorkletNode === 'function') {
        const processorSource = `
          class MicroSynthCapture extends AudioWorkletProcessor {
            constructor() {
              super();
              this.size = 2048;
              this.offset = 0;
              this.left = new Float32Array(this.size);
              this.right = new Float32Array(this.size);
            }
            process(inputs) {
              const input = inputs[0];
              if (!input || !input[0]) return true;
              const left = input[0];
              const right = input[1] || left;
              let read = 0;
              while (read < left.length) {
                const amount = Math.min(this.size - this.offset, left.length - read);
                this.left.set(left.subarray(read, read + amount), this.offset);
                this.right.set(right.subarray(read, read + amount), this.offset);
                this.offset += amount;
                read += amount;
                if (this.offset === this.size) {
                  const pair = [this.left, this.right];
                  this.port.postMessage(pair, [this.left.buffer, this.right.buffer]);
                  this.left = new Float32Array(this.size);
                  this.right = new Float32Array(this.size);
                  this.offset = 0;
                }
              }
              return true;
            }
          }
          registerProcessor('micro-synth-capture', MicroSynthCapture);
        `;
        const moduleUrl = URL.createObjectURL(new Blob([processorSource], { type: 'text/javascript' }));
        try {
          await ctx.audioWorklet.addModule(moduleUrl);
          this.captureNode = new AudioWorkletNode(ctx, 'micro-synth-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
          const silent = ctx.createGain(); silent.gain.value = 0;
          this.masterGain.connect(this.captureNode); this.captureNode.connect(silent); silent.connect(ctx.destination);
          this.captureNode.port.onmessage = event => { if (this.captureHandler) this.captureHandler(event.data); };
          this.captureMode = 'pcm-worklet';
          return;
        } catch (error) { /* fall through to broadly supported local capture */ }
        finally { URL.revokeObjectURL(moduleUrl); }
      }
      if (typeof ctx.createScriptProcessor === 'function') {
        this.captureNode = ctx.createScriptProcessor(2048, 2, 2);
        const silent = ctx.createGain(); silent.gain.value = 0;
        this.masterGain.connect(this.captureNode); this.captureNode.connect(silent); silent.connect(ctx.destination);
        this.captureNode.onaudioprocess = event => {
          if (!this.captureHandler) return;
          const channels = [];
          for (let channel = 0; channel < Math.min(2, event.inputBuffer.numberOfChannels); channel += 1) channels.push(new Float32Array(event.inputBuffer.getChannelData(channel)));
          if (channels.length === 1) channels.push(new Float32Array(channels[0]));
          this.captureHandler(channels);
        };
        this.captureMode = 'pcm-script';
      } else if (typeof ctx.createMediaStreamDestination === 'function' && typeof window.MediaRecorder === 'function') {
        this.mediaDestination = ctx.createMediaStreamDestination(); this.masterGain.connect(this.mediaDestination); this.captureMode = 'media';
      } else this.captureMode = 'unavailable';
    }
    buildGraph() {
      const { ctx } = this;
      this.voiceBus = ctx.createGain(); this.voiceBus.gain.value = 0.78;
      const dry = ctx.createGain(); dry.gain.value = 0.72; this.voiceBus.connect(dry);
      const mix = ctx.createGain(); dry.connect(mix);

      const chorusSend = ctx.createGain(); chorusSend.gain.value = 0.36; this.voiceBus.connect(chorusSend);
      const delayL = ctx.createDelay(0.1); const delayR = ctx.createDelay(0.1); delayL.delayTime.value = 0.018; delayR.delayTime.value = 0.026;
      const chorusLeft = ctx.createStereoPanner(); const chorusRight = ctx.createStereoPanner(); chorusLeft.pan.value = -0.78; chorusRight.pan.value = 0.78;
      const chorusBus = ctx.createGain(); this.chorusMix = ctx.createGain(); this.chorusMix.gain.value = patch.fx.chorus * 0.52;
      chorusSend.connect(delayL); chorusSend.connect(delayR); delayL.connect(chorusLeft); delayR.connect(chorusRight); chorusLeft.connect(chorusBus); chorusRight.connect(chorusBus); chorusBus.connect(this.chorusMix); this.chorusMix.connect(mix);
      const chorusLfoA = ctx.createOscillator(); const chorusLfoB = ctx.createOscillator(); const chorusDepthA = ctx.createGain(); const chorusDepthB = ctx.createGain();
      chorusLfoA.frequency.value = 0.19; chorusLfoB.frequency.value = 0.27; chorusDepthA.gain.value = 0.0038; chorusDepthB.gain.value = 0.0046;
      chorusLfoA.connect(chorusDepthA); chorusLfoB.connect(chorusDepthB); chorusDepthA.connect(delayL.delayTime); chorusDepthB.connect(delayR.delayTime); chorusLfoA.start(); chorusLfoB.start();

      this.delayNode = ctx.createDelay(1); this.delayNode.delayTime.value = clamp(patch.fx.delayTime, 0.04, 0.75);
      this.delayFeedback = ctx.createGain(); this.delayFeedback.gain.value = clamp(patch.fx.delayFeedback, 0, 0.72);
      this.delayWet = ctx.createGain(); this.delayWet.gain.value = patch.fx.delayMix * 0.7;
      this.voiceBus.connect(this.delayNode); this.delayNode.connect(this.delayFeedback); this.delayFeedback.connect(this.delayNode); this.delayNode.connect(this.delayWet); this.delayWet.connect(mix);

      this.reverb = ctx.createConvolver(); this.reverbSize = patch.fx.reverbSize; this.reverb.buffer = this.createImpulse(this.reverbSize);
      this.reverbWet = ctx.createGain(); this.reverbWet.gain.value = patch.fx.reverbMix * 0.66;
      this.voiceBus.connect(this.reverb); this.reverb.connect(this.reverbWet); this.reverbWet.connect(mix);

      this.drive = ctx.createWaveShaper(); this.drive.oversample = '2x'; this.drive.curve = makeDriveCurve(patch.fx.drive);
      this.compressor = ctx.createDynamicsCompressor(); this.compressor.threshold.value = -18; this.compressor.knee.value = 24; this.compressor.ratio.value = 5; this.compressor.attack.value = 0.003; this.compressor.release.value = 0.18;
      this.limiter = ctx.createWaveShaper(); this.limiter.oversample = '2x'; this.limiter.curve = makeLimiterCurve();
      this.masterGain = ctx.createGain(); this.masterGain.gain.value = patch.fx.muted ? 0 : patch.fx.master;
      this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 512; this.analyser.smoothingTimeConstant = 0.78; this.frequencyData = new Uint8Array(this.analyser.frequencyBinCount);
      mix.connect(this.drive); this.drive.connect(this.compressor); this.compressor.connect(this.limiter); this.limiter.connect(this.masterGain); this.masterGain.connect(this.analyser); this.analyser.connect(ctx.destination);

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
        } else if (this.ctx.state === 'interrupted' || this.ctx.state === 'suspended') {
          releaseAllInputNotes();
          setAudioState('warn', this.ctx.state === 'interrupted' ? 'interrupted' : 'audio suspended');
          setStatus(`Audio ${this.ctx.state} — tap START AUDIO to resume`, 'warn');
        }
      };
    }
    unlockIOS() {
      try {
        const buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate); const source = this.ctx.createBufferSource(); source.buffer = buffer; source.connect(this.ctx.destination); source.start(0); source.stop(this.ctx.currentTime + 0.05);
      } catch (error) { /* compatibility hint */ }
    }
    pulseWave(width) {
      const key = Number(width).toFixed(3);
      if (this.pulseWaves.has(key)) return this.pulseWaves.get(key);
      const real = new Float32Array(49); const imag = new Float32Array(49);
      for (let n = 1; n <= 48; n += 1) imag[n] = (2 / (Math.PI * n)) * Math.sin(Math.PI * n * clamp(width, 0.03, 0.97));
      const wave = this.ctx.createPeriodicWave(real, imag, { disableNormalization: false }); this.pulseWaves.set(key, wave); return wave;
    }
    setCaptureHandler(handler) { this.captureHandler = handler; }
    updatePatch(nextPatch) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      target(this.masterGain.gain, nextPatch.fx.muted ? 0 : nextPatch.fx.master, now, 0.025); target(this.chorusMix.gain, nextPatch.fx.chorus * 0.52, now, 0.03);
      target(this.delayNode.delayTime, clamp(nextPatch.fx.delayTime, 0.04, 0.75), now, 0.035); target(this.delayFeedback.gain, clamp(nextPatch.fx.delayFeedback, 0, 0.72), now, 0.04); target(this.delayWet.gain, nextPatch.fx.delayMix * 0.7, now, 0.035);
      target(this.reverbWet.gain, nextPatch.fx.reverbMix * 0.66, now, 0.04); this.drive.curve = makeDriveCurve(nextPatch.fx.drive);
      if (Math.abs(nextPatch.fx.reverbSize - this.reverbSize) > 0.045) {
        this.reverbSize = nextPatch.fx.reverbSize; if (this.reverbUpdateTimer) window.clearTimeout(this.reverbUpdateTimer);
        target(this.reverbWet.gain, 0, now, 0.025);
        this.reverbUpdateTimer = window.setTimeout(() => {
          if (!this.ctx || this.ctx.state === 'closed') return;
          this.reverb.buffer = this.createImpulse(this.reverbSize); target(this.reverbWet.gain, patch.fx.reverbMix * 0.66, this.ctx.currentTime, 0.045);
        }, 70);
      }
      for (const voice of this.voices) voice.update(nextPatch);
    }
    noteOn(midi, token, velocity = 1) {
      if (!this.ctx || this.ctx.state === 'closed' || this.byToken.has(token)) return false;
      const maxVoices = Math.round(clamp(patch.fx.polyphony, 6, 12));
      const liveVoices = this.voices.filter(voice => !voice.disposed);
      if (liveVoices.length >= maxVoices) {
        const candidate = liveVoices.filter(voice => voice.released && !voice.forceEnding).sort((a, b) => a.startedAt - b.startedAt)[0]
          || liveVoices.filter(voice => !voice.released).sort((a, b) => a.startedAt - b.startedAt)[0];
        if (candidate) candidate.release(true);
        else return false;
      }
      const voice = new SynthVoice(this, midi, token, velocity); this.voices.push(voice); this.byToken.set(token, voice); return true;
    }
    noteOff(token) { const voice = this.byToken.get(token); if (!voice) return; this.byToken.delete(token); voice.release(false); }
    removeVoice(voice) { if (this.byToken.get(voice.token) === voice) this.byToken.delete(voice.token); this.voices = this.voices.filter(candidate => candidate !== voice); }
    releaseAll() { this.byToken.clear(); for (const voice of [...this.voices]) voice.release(true); }
    visibleAgain() { if (this.ctx && this.ctx.state !== 'running') { setAudioState('warn', 'tap to resume'); setStatus('Tap START AUDIO to resume', 'warn'); } }
    voiceCount() { return this.voices.filter(voice => !voice.disposed && !voice.released).length; }
    meter() {
      if (!this.analyser || !this.frequencyData) return 0;
      this.analyser.getByteFrequencyData(this.frequencyData); let peak = 0;
      for (const value of this.frequencyData) peak = Math.max(peak, value / 255);
      return peak;
    }
    drawSpectrum(context, width, height, colors = SCOPE_COLORS) {
      context.clearRect(0, 0, width, height); context.strokeStyle = colors.grid; context.lineWidth = 1;
      for (let y = 12; y < height; y += 15) { context.beginPath(); context.moveTo(0, y + 0.5); context.lineTo(width, y + 0.5); context.stroke(); }
      if (!this.analyser || !this.frequencyData) return;
      const bars = Math.min(72, this.frequencyData.length); const barWidth = width / bars; context.fillStyle = colors.bar;
      for (let i = 0; i < bars; i += 1) {
        const value = this.frequencyData[Math.floor(i * this.frequencyData.length / bars)] / 255; const barHeight = Math.max(1, value * (height - 6));
        context.fillRect(i * barWidth, height - barHeight, Math.max(1, barWidth - 1), barHeight);
      }
    }
  }

  const engine = new SynthEngine();

  class Arpeggiator {
    constructor() { this.stepTimer = null; this.gateTimers = new Map(); this.voiceTokens = new Set(); this.generation = 0; this.stepIndex = 0; this.counter = 0; }
    stepMs() { return (60000 / arpSettings.bpm) * RATE_BEATS[arpSettings.rate]; }
    sequence() {
      const played = []; const seen = new Set();
      for (const note of activeNotes.values()) { if (!seen.has(note.midi)) { seen.add(note.midi); played.push(note.midi); } }
      const expanded = [];
      for (let oct = 0; oct < arpSettings.octaves; oct += 1) for (const midi of played) if (midi + oct * 12 <= 127) expanded.push(midi + oct * 12);
      if (arpSettings.pattern === 'PLAYED' || arpSettings.pattern === 'RANDOM') return expanded;
      const sorted = [...expanded].sort((a, b) => a - b);
      if (arpSettings.pattern === 'DOWN') return sorted.reverse();
      if (arpSettings.pattern === 'UP/DOWN' && sorted.length > 1) return [...sorted, ...sorted.slice(1, -1).reverse()];
      return sorted;
    }
    releaseVoice(token) {
      const timer = this.gateTimers.get(token); if (timer) window.clearTimeout(timer);
      this.gateTimers.delete(token); this.voiceTokens.delete(token); engine.noteOff(token);
    }
    panic() {
      this.generation += 1; this.stepIndex = 0;
      if (this.stepTimer) window.clearTimeout(this.stepTimer); this.stepTimer = null;
      for (const timer of this.gateTimers.values()) window.clearTimeout(timer); this.gateTimers.clear();
      for (const token of this.voiceTokens) engine.noteOff(token); this.voiceTokens.clear();
    }
    restart() {
      this.panic();
      if (arpSettings.enabled && activeNotes.size && engine.ctx && engine.ctx.state === 'running') this.stepTimer = window.setTimeout(() => this.tick(this.generation), 0);
    }
    tick(generation) {
      if (generation !== this.generation || !arpSettings.enabled || !activeNotes.size || !engine.ctx || engine.ctx.state !== 'running') { this.panic(); return; }
      const sequence = this.sequence();
      if (!sequence.length) { this.panic(); return; }
      const midi = arpSettings.pattern === 'RANDOM' ? sequence[Math.floor(Math.random() * sequence.length)] : sequence[this.stepIndex % sequence.length];
      this.stepIndex += 1;
      const token = `arp:${generation}:${this.counter++}`;
      if (engine.noteOn(midi, token, 0.92)) {
        this.voiceTokens.add(token); lastMidi = midi; $('noteReadout').textContent = midiName(midi);
        const gateTimer = window.setTimeout(() => this.releaseVoice(token), Math.max(12, this.stepMs() * arpSettings.gate)); this.gateTimers.set(token, gateTimer);
      }
      this.stepTimer = window.setTimeout(() => this.tick(generation), Math.max(24, this.stepMs()));
    }
    setEnabled(enabled) {
      const next = Boolean(enabled);
      if (next === arpSettings.enabled) return;
      if (next) for (const token of activeNotes.keys()) engine.noteOff(token);
      else this.panic();
      arpSettings.enabled = next;
      if (next) this.restart();
      else if (engine.ctx && engine.ctx.state === 'running') for (const [token, note] of activeNotes) engine.noteOn(note.midi, token, note.velocity);
      renderArp(); persist(); setStatus(next ? 'Arpeggiator armed — hold notes' : 'Arpeggiator off');
    }
  }

  const arpeggiator = new Arpeggiator();

  class MasterRecorder {
    constructor() {
      this.isRecording = false; this.isPlaying = false; this.chunks = [[], []]; this.frames = 0; this.channels = null; this.sampleRate = 0; this.duration = 0; this.wavBlob = null;
      this.startedAt = 0; this.playbackStartedAt = 0; this.timer = null; this.source = null; this.mediaRecorder = null; this.mediaChunks = [];
    }
    setState(state, label) {
      $('recordStatus').dataset.state = state; $('recordStatus').querySelector('span').textContent = label;
      $('recordButton').disabled = state === 'recording' || state === 'playing'; $('stopButton').disabled = state !== 'recording' && state !== 'playing';
      const ready = Boolean(this.channels && this.frames); $('playButton').disabled = !ready || state === 'recording' || state === 'playing'; $('clearButton').disabled = !ready || state === 'recording'; $('exportButton').disabled = !ready || state === 'recording';
    }
    refreshTimer() {
      if (this.isRecording) $('recordTime').textContent = formatClock((performance.now() - this.startedAt) / 1000);
      else if (this.isPlaying) $('recordTime').textContent = formatClock(Math.min(this.duration, (engine.ctx.currentTime - this.playbackStartedAt)));
    }
    beginTimer() { this.endTimer(); this.refreshTimer(); this.timer = window.setInterval(() => this.refreshTimer(), 50); }
    endTimer() { if (this.timer) window.clearInterval(this.timer); this.timer = null; }
    receive(channels) {
      if (!this.isRecording || !channels.length) return;
      const length = channels[0].length;
      if (this.frames + length > engine.ctx.sampleRate * MAX_RECORD_SECONDS) { window.setTimeout(() => this.stop(), 0); return; }
      this.chunks[0].push(channels[0]); this.chunks[1].push(channels[1] || new Float32Array(channels[0])); this.frames += length;
    }
    mergeChunks() {
      const result = [new Float32Array(this.frames), new Float32Array(this.frames)];
      for (let channel = 0; channel < 2; channel += 1) { let offset = 0; for (const chunk of this.chunks[channel]) { result[channel].set(chunk, offset); offset += chunk.length; } }
      return result;
    }
    async start() {
      if (!engine.ctx) { setStatus('Tap START AUDIO before recording', 'warn'); return; }
      if (!(await engine.resume())) { setStatus('Audio must be running to record', 'warn'); return; }
      this.stopPlayback(); this.chunks = [[], []]; this.frames = 0; this.channels = null; this.wavBlob = null; this.duration = 0; this.sampleRate = engine.ctx.sampleRate; this.startedAt = performance.now();
      if (engine.captureMode.startsWith('pcm-')) engine.setCaptureHandler(channels => this.receive(channels));
      else if (engine.captureMode === 'media') {
        try {
          const candidates = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'];
          const mimeType = candidates.find(type => !MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(type));
          this.mediaChunks = []; this.mediaRecorder = new MediaRecorder(engine.mediaDestination.stream, mimeType ? { mimeType } : undefined);
          this.mediaRecorder.ondataavailable = event => { if (event.data.size) this.mediaChunks.push(event.data); };
          this.mediaRecorder.start(250); $('recorderNote').textContent = 'Compatibility capture · exports decoded PCM WAV';
        } catch (error) { setStatus(`Recorder unavailable: ${error.message}`, 'warn'); this.setState('idle', 'UNAVAILABLE'); return; }
      } else { setStatus('Recorder unavailable in this browser', 'warn'); this.setState('idle', 'UNAVAILABLE'); return; }
      this.isRecording = true; this.setState('recording', 'RECORDING'); this.beginTimer(); setStatus('Recording post-FX master output');
    }
    async stopMediaRecorder() {
      const recorder = this.mediaRecorder;
      if (!recorder || recorder.state === 'inactive') return;
      await new Promise(resolve => { recorder.addEventListener('stop', resolve, { once: true }); recorder.stop(); });
      const blob = new Blob(this.mediaChunks, { type: recorder.mimeType || 'audio/webm' });
      const audioBuffer = await engine.ctx.decodeAudioData((await blob.arrayBuffer()).slice(0));
      this.sampleRate = audioBuffer.sampleRate; this.frames = audioBuffer.length; this.channels = [];
      for (let channel = 0; channel < Math.min(2, audioBuffer.numberOfChannels); channel += 1) this.channels.push(new Float32Array(audioBuffer.getChannelData(channel)));
      if (this.channels.length === 1) this.channels.push(new Float32Array(this.channels[0]));
    }
    async stop() {
      if (this.isPlaying) { this.stopPlayback(); return; }
      if (!this.isRecording) return;
      this.isRecording = false; engine.setCaptureHandler(null); this.endTimer();
      try {
        if (engine.captureMode === 'media') await this.stopMediaRecorder(); else this.channels = this.mergeChunks();
        if (!this.frames) { this.clear(); setStatus('Recording was empty', 'warn'); return; }
        this.duration = this.frames / this.sampleRate; this.wavBlob = encodeWav(this.channels, this.sampleRate); $('recordTime').textContent = formatClock(this.duration); this.setState('ready', 'READY'); setStatus(`Recorded ${formatClock(this.duration)} · WAV ready`);
      } catch (error) { this.clear(); setStatus(`Recording could not be decoded: ${error.message}`, 'warn'); }
    }
    async play() {
      if (!this.channels || !this.frames || !engine.ctx || !(await engine.resume())) return;
      this.stopPlayback();
      const buffer = engine.ctx.createBuffer(2, this.frames, this.sampleRate);
      buffer.copyToChannel(this.channels[0], 0); buffer.copyToChannel(this.channels[1], 1);
      this.source = engine.ctx.createBufferSource(); this.source.buffer = buffer; this.source.connect(engine.ctx.destination);
      this.isPlaying = true; this.playbackStartedAt = engine.ctx.currentTime; this.setState('playing', 'PLAYING'); this.beginTimer();
      this.source.onended = () => { if (!this.isPlaying) return; this.isPlaying = false; this.source = null; this.endTimer(); $('recordTime').textContent = formatClock(this.duration); this.setState('ready', 'READY'); };
      this.source.start(); setStatus('Playing captured master output');
    }
    stopPlayback() {
      if (!this.isPlaying) return;
      this.isPlaying = false; if (this.source) { try { this.source.stop(); } catch (error) { /* already ended */ } try { this.source.disconnect(); } catch (error) { /* already disconnected */ } }
      this.source = null; this.endTimer(); $('recordTime').textContent = formatClock(this.duration); this.setState(this.channels ? 'ready' : 'idle', this.channels ? 'READY' : 'IDLE');
    }
    clear() {
      this.stopPlayback(); this.isRecording = false; engine.setCaptureHandler(null); this.endTimer(); this.chunks = [[], []]; this.frames = 0; this.channels = null; this.wavBlob = null; this.duration = 0;
      $('recordTime').textContent = '00:00.0'; $('recorderNote').textContent = engine.captureMode === 'media' ? 'Compatibility capture · exports decoded PCM WAV' : engine.captureMode === 'pcm-script' ? 'Compatibility PCM capture · local WAV' : 'Post-FX master · AudioWorklet PCM'; this.setState('idle', 'IDLE');
    }
    export() {
      if (!this.wavBlob) return;
      const url = URL.createObjectURL(this.wavBlob); const anchor = document.createElement('a'); const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
      anchor.href = url; anchor.download = `micro-synth-${stamp}.wav`; document.body.append(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1500); setStatus('WAV exported locally');
    }
  }

  const recorder = new MasterRecorder();

  function updateKeyLabels() {
    padEls.forEach((key, index) => { const name = midiName((octave + 1) * 12 + index); key.querySelector('.key-note').textContent = name; key.setAttribute('aria-label', `${name}, keyboard ${key.querySelector('.key-glyph').textContent}`); });
    pianoEls.forEach(key => { const offset = Number(key.dataset.noteOffset); const name = midiName((octave + 1) * 12 + offset); key.querySelector('.piano-note').textContent = name; key.setAttribute('aria-label', `${name}, keyboard ${PIANO_GLYPHS[offset]}`); });
    $('octaveReadout').textContent = `OCT ${octave}`; $('octaveControlLabel').textContent = `OCT ${octave}`;
  }
  function renderControls() {
    controlInputs.forEach(input => { const value = getPath(patch, input.dataset.param); input.value = String(value); paintRange(input); const output = $(`${input.id}Value`); if (output) output.textContent = formatValue(input, Number(value)); });
    $('presetSelect').value = currentPreset; $('presetReadout').textContent = currentPreset;
    $('muteButton').classList.toggle('is-muted', Boolean(patch.fx.muted)); $('muteButton').setAttribute('aria-pressed', String(Boolean(patch.fx.muted))); $('muteButton').textContent = patch.fx.muted ? 'UNMUTE' : 'MUTE'; updateKeyLabels();
  }
  function renderArp() {
    $('arpToggle').classList.toggle('is-active', arpSettings.enabled); $('arpToggle').setAttribute('aria-pressed', String(arpSettings.enabled)); $('arpToggle').textContent = arpSettings.enabled ? 'ON' : 'OFF';
    $('arpBpm').value = String(arpSettings.bpm); $('arpBpmValue').textContent = String(arpSettings.bpm); $('arpRate').value = arpSettings.rate; $('arpPattern').value = arpSettings.pattern; $('arpOctaves').value = String(arpSettings.octaves); $('arpGate').value = String(arpSettings.gate); $('arpGateValue').textContent = `${Math.round(arpSettings.gate * 100)}%`;
    paintRange($('arpBpm')); paintRange($('arpGate'));
  }
  function markCustom() { currentPreset = 'CUSTOM'; $('presetSelect').value = currentPreset; $('presetReadout').textContent = currentPreset; }
  function applyPatch(nextPatch, name, message) {
    const muted = patch.fx.muted; patch = mergePatch(DEFAULT_PATCH, nextPatch); patch.fx.muted = muted; currentPreset = name; engine.updatePatch(patch); renderControls(); persist(); if (message) setStatus(message);
  }
  function randomPatch() {
    const next = clonePatch(PRESETS['FAT BASS']); const random = (min, max) => min + Math.random() * (max - min);
    next.osc.saw = random(0.34, 0.88); next.osc.pulse = random(0.18, 0.7); next.osc.pulseWidth = random(0.22, 0.72); next.osc.detune = Math.round(random(2, 14)); next.osc.sub = random(0.08, 0.6); next.osc.noise = random(0, 0.065);
    next.filter.cutoff = random(0.16, 0.6); next.filter.resonance = random(0.08, 0.54); next.filter.highpass = random(0.015, 0.12); next.filter.envAmount = random(0.2, 0.78);
    next.amp.attack = random(0.004, 0.3); next.amp.decay = random(0.14, 0.72); next.amp.sustain = random(0.12, 0.68); next.amp.release = random(0.18, 1.1);
    next.filterEnv.attack = random(0.004, 0.28); next.filterEnv.decay = random(0.12, 0.7); next.filterEnv.sustain = random(0.08, 0.58); next.filterEnv.release = random(0.18, 1);
    next.lfo.rate = random(0.25, 7.5); next.lfo.pitch = random(0, 0.08); next.lfo.filter = random(0.02, 0.22);
    next.fx.chorus = random(0.04, 0.5); next.fx.drive = random(0.02, 0.22); next.fx.delayTime = random(0.15, 0.55); next.fx.delayFeedback = random(0.08, 0.46); next.fx.delayMix = random(0.04, 0.3); next.fx.reverbSize = random(0.8, 3.4); next.fx.reverbMix = random(0.04, 0.32); next.fx.master = random(0.56, 0.7); next.fx.polyphony = Math.round(random(6, 10));
    return next;
  }
  function startNote(index, token, key, velocity = 1) {
    if (!engine.ctx) { setStatus('Tap START AUDIO before playing', 'warn'); return false; }
    if (activeNotes.has(token)) return false;
    const midi = (octave + 1) * 12 + index;
    activeNotes.set(token, { index, key, midi, velocity }); elementTokens.get(key).add(token); key.classList.add('is-active'); lastMidi = midi; $('noteReadout').textContent = midiName(midi);
    if (arpSettings.enabled) arpeggiator.restart();
    else if (!engine.noteOn(midi, token, velocity)) { activeNotes.delete(token); elementTokens.get(key).delete(token); key.classList.remove('is-active'); return false; }
    return true;
  }
  function releaseToken(token) {
    const note = activeNotes.get(token); if (!note) return;
    if (!arpSettings.enabled) engine.noteOff(token);
    activeNotes.delete(token); const tokens = elementTokens.get(note.key); if (tokens) { tokens.delete(token); if (!tokens.size) note.key.classList.remove('is-active'); }
    if (arpSettings.enabled) arpeggiator.restart();
  }
  function releaseAllInputNotes() {
    arpeggiator.panic();
    for (const token of activeNotes.keys()) engine.noteOff(token);
    activeNotes.clear(); pointerNotes.clear(); pressedCodes.clear(); elementTokens.forEach(tokens => tokens.clear()); playableEls.forEach(key => key.classList.remove('is-active')); engine.releaseAll();
  }
  function setKeyboardView(view, shouldPersist = true) {
    const nextView = view === 'piano' ? 'piano' : 'pads'; if (nextView !== keyboardView) releaseAllInputNotes(); keyboardView = nextView; const pianoActive = keyboardView === 'piano';
    $('keyboardGrid').hidden = pianoActive; $('pianoKeyboard').hidden = !pianoActive; $('padsViewButton').classList.toggle('is-active', !pianoActive); $('pianoViewButton').classList.toggle('is-active', pianoActive);
    $('padsViewButton').setAttribute('aria-pressed', String(!pianoActive)); $('pianoViewButton').setAttribute('aria-pressed', String(pianoActive)); $('keyboardEyebrow').textContent = pianoActive ? 'two octaves' : '16 chromatic pads';
    $('keyMapHint').innerHTML = pianoActive ? '<kbd>Z S X D C V G B H N J M</kbd> <kbd>Q 2 W 3 E R 5 T 6 Y 7 U</kbd>' : '<kbd>1 2 3 4</kbd> <kbd>Q W E R</kbd> <kbd>A S D F</kbd> <kbd>Z X C V</kbd>';
    if (shouldPersist) persist(); setStatus(pianoActive ? 'Two octave piano ready' : 'Chromatic pads ready');
  }
  function changeOctave(delta) { releaseAllInputNotes(); octave = clamp(octave + delta, 1, 7); updateKeyLabels(); persist(); setStatus(`Octave ${octave}`); }
  function setPage(page) {
    // ARP and REC are pages only on the phone layout; on desktop they are always on screen.
    if (PHONE_ONLY_PAGES.has(page) && window.matchMedia(DESKTOP_QUERY).matches) page = 'OSC';
    if (!PAGE_TITLES[page]) page = 'OSC';
    currentPage = page; $('instrument').dataset.page = page;
    pageTabs.forEach(tab => { const active = tab.dataset.page === page; tab.classList.toggle('is-active', active); tab.setAttribute('aria-selected', String(active)); });
    document.querySelectorAll('[data-page-panel]').forEach(panel => { panel.hidden = panel.dataset.pagePanel !== page; panel.classList.toggle('is-active', panel.dataset.pagePanel === page); }); $('pageTitle').textContent = PAGE_TITLES[page] || page;
  }
  function updateThemeButton() {
    const name = window.microTheme ? window.microTheme.name(window.microTheme.current()) : 'sticker';
    $('themeName').textContent = name; $('themeButton').setAttribute('aria-label', `Colour theme: ${name}. Change theme`);
  }
  function editableTarget(targetElement) { if (!targetElement) return false; const tag = targetElement.tagName; return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || targetElement.isContentEditable; }

  function bindPointerKeys() {
    playableEls.forEach(key => {
      const index = Number(key.dataset.noteOffset ?? key.dataset.index);
      const finish = event => { const note = pointerNotes.get(event.pointerId); if (!note) return; pointerNotes.delete(event.pointerId); releaseToken(note.token); try { key.releasePointerCapture(event.pointerId); } catch (error) { /* already gone */ } };
      key.addEventListener('pointerdown', event => { if (event.pointerType === 'mouse' && event.button !== 0) return; event.preventDefault(); const token = `pointer:${event.pointerId}`; pointerNotes.set(event.pointerId, { token }); try { key.setPointerCapture(event.pointerId); } catch (error) { /* old browser */ } startNote(index, token, key); });
      key.addEventListener('pointerup', finish); key.addEventListener('pointercancel', finish); key.addEventListener('lostpointercapture', finish); key.addEventListener('contextmenu', event => event.preventDefault());
    });
  }
  function bindKeyboard() {
    // KeyboardEvent.code keeps physical key positions stable across layouts.
    const padCodeToIndex = new Map(GRID_CODES.map((code, index) => [code, index])); const pianoCodeToIndex = new Map(PIANO_CODES.map((code, index) => [code, index]));
    window.addEventListener('keydown', event => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === 'Escape') { event.preventDefault(); releaseAllInputNotes(); setStatus('All notes released'); return; }
      if (editableTarget(document.activeElement)) return;
      if (event.code === 'Minus' || event.code === 'NumpadSubtract') { event.preventDefault(); changeOctave(-1); return; }
      if (event.code === 'Equal' || event.code === 'NumpadAdd') { event.preventDefault(); changeOctave(1); return; }
      const codeToIndex = keyboardView === 'piano' ? pianoCodeToIndex : padCodeToIndex; const index = codeToIndex.get(event.code);
      if (index === undefined || pressedCodes.has(event.code)) return; event.preventDefault(); pressedCodes.add(event.code);
      startNote(index, `keyboard:${event.code}`, keyboardView === 'piano' ? pianoElsByOffset[index] : padEls[index]);
    });
    window.addEventListener('keyup', event => { if (!pressedCodes.delete(event.code)) return; releaseToken(`keyboard:${event.code}`); });
  }
  function bindControls() {
    pageTabs.forEach(tab => tab.addEventListener('click', () => setPage(tab.dataset.page)));
    const desktopQuery = window.matchMedia(DESKTOP_QUERY); const leavePhonePage = () => { if (desktopQuery.matches && PHONE_ONLY_PAGES.has(currentPage)) setPage('OSC'); };
    if (desktopQuery.addEventListener) desktopQuery.addEventListener('change', leavePhonePage); else desktopQuery.addListener(leavePhonePage);
    $('themeButton').addEventListener('click', () => { if (!window.microTheme) return; const next = window.microTheme.set(window.microTheme.next()); setStatus(`Theme: ${window.microTheme.name(next)}`); });
    window.addEventListener('themechange', () => { readScopeColors(); updateThemeButton(); });
    controlInputs.forEach(input => input.addEventListener('input', () => { setPath(patch, input.dataset.param, Number(input.value)); paintRange(input); markCustom(); const output = $(`${input.id}Value`); if (output) output.textContent = formatValue(input, Number(input.value)); engine.updatePatch(patch); persist(); }));
    $('presetSelect').addEventListener('change', event => { const name = event.target.value; if (name === 'CUSTOM' && customPatch) applyPatch(customPatch, 'CUSTOM', 'Custom patch loaded'); else if (PRESETS[name]) applyPatch(PRESETS[name], name, `${name} loaded`); else { event.target.value = currentPreset; setStatus('Save a custom patch first', 'warn'); } });
    $('saveButton').addEventListener('click', () => { customPatch = clonePatch(patch); currentPreset = 'CUSTOM'; persist(); renderControls(); setStatus('Custom patch saved locally with delay and reverb'); });
    $('resetButton').addEventListener('click', () => applyPatch(PRESETS['FAT BASS'], 'FAT BASS', 'FAT BASS restored'));
    $('randomButton').addEventListener('click', () => applyPatch(randomPatch(), 'CUSTOM', 'Musical random patch generated'));
    $('muteButton').addEventListener('click', () => { patch.fx.muted = !patch.fx.muted; engine.updatePatch(patch); persist(); renderControls(); setStatus(patch.fx.muted ? 'Master muted' : 'Master unmuted'); });
    $('octaveDown').addEventListener('click', () => changeOctave(-1)); $('octaveUp').addEventListener('click', () => changeOctave(1)); $('padsViewButton').addEventListener('click', () => setKeyboardView('pads')); $('pianoViewButton').addEventListener('click', () => setKeyboardView('piano'));
    $('arpToggle').addEventListener('click', () => arpeggiator.setEnabled(!arpSettings.enabled));
    $('arpBpm').addEventListener('input', event => { arpSettings.bpm = Number(event.target.value); paintRange(event.target); $('arpBpmValue').textContent = String(arpSettings.bpm); arpeggiator.restart(); persist(); });
    $('arpRate').addEventListener('change', event => { arpSettings.rate = event.target.value; arpeggiator.restart(); persist(); });
    $('arpPattern').addEventListener('change', event => { arpSettings.pattern = event.target.value; arpeggiator.restart(); persist(); });
    $('arpOctaves').addEventListener('change', event => { arpSettings.octaves = Number(event.target.value); arpeggiator.restart(); persist(); });
    $('arpGate').addEventListener('input', event => { arpSettings.gate = Number(event.target.value); paintRange(event.target); $('arpGateValue').textContent = `${Math.round(arpSettings.gate * 100)}%`; persist(); });
    $('recordButton').addEventListener('click', () => recorder.start()); $('stopButton').addEventListener('click', () => recorder.stop()); $('playButton').addEventListener('click', () => recorder.play()); $('clearButton').addEventListener('click', () => { recorder.clear(); setStatus('Recording cleared'); }); $('exportButton').addEventListener('click', () => recorder.export());
    $('audioStart').addEventListener('click', async () => {
      $('audioStart').disabled = true; setStatus('Starting audio…');
      try {
        const ready = await engine.start();
        if (ready) { setAudioState('ready', 'audio ready'); setStatus('Ready to play'); $('recorderNote').textContent = engine.captureMode === 'pcm-worklet' ? 'Post-FX master · AudioWorklet PCM' : engine.captureMode === 'pcm-script' ? 'Compatibility PCM capture · local WAV' : engine.captureMode === 'media' ? 'Compatibility capture · decoded WAV' : 'Recorder unavailable in this browser'; arpeggiator.restart(); }
        else { setAudioState('warn', 'tap to retry'); setStatus('Audio did not resume — tap START AUDIO again', 'warn'); }
      } catch (error) { setAudioState('warn', 'unavailable'); setStatus(`Web Audio unavailable: ${error.message}`, 'warn'); }
      finally { $('audioStart').disabled = false; }
    });
  }
  function drawFrame() {
    engine.drawSpectrum(scopeCtx, scope.width, scope.height, SCOPE_COLORS); const level = engine.meter(); $('meterFill').style.width = `${Math.round(level * 100)}%`; $('voiceReadout').textContent = `${engine.voiceCount()} / ${Math.round(patch.fx.polyphony)}`; window.requestAnimationFrame(drawFrame);
  }

  bindPointerKeys(); bindKeyboard(); bindControls();
  window.addEventListener('blur', releaseAllInputNotes);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { releaseAllInputNotes(); if (recorder.isPlaying) recorder.stopPlayback(); } else { engine.visibleAgain(); if (engine.ctx && engine.ctx.state !== 'running') setStatus('Tap START AUDIO to resume', 'warn'); } });
  readScopeColors(); updateThemeButton(); renderControls(); renderArp(); setPage('OSC'); setKeyboardView(keyboardView, false); recorder.setState('idle', 'IDLE'); drawFrame();

  window.microSynth = {
    engine, recorder, arpeggiator,
    noteOn: (index, token = `test:${index}`) => startNote(index, token, padEls[index]),
    noteOff: token => releaseToken(token),
    releaseAll: releaseAllInputNotes,
    setKeyboardView,
    setArpEnabled: enabled => arpeggiator.setEnabled(enabled),
    setPage,
    getState: () => ({ page: currentPage, patch: clonePatch(patch), arp: clonePatch(arpSettings), octave, keyboardView, currentPreset, lastNote: midiName(lastMidi), heldNotes: activeNotes.size, voices: engine.voiceCount(), recorder: { recording: recorder.isRecording, playing: recorder.isPlaying, duration: recorder.duration, frames: recorder.frames } })
  };
})();
