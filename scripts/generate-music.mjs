// Run in an output directory: node /path/to/scripts/generate-music.mjs [battle frontier ...].
// With no arguments all ten WAV themes are written. Battle is a 3.5-second
// one-shot cue; the field themes loop. See public/assets/*-theme.md for
// individual gain trims for the Vorbis masters.
import fs from 'node:fs';
import { Buffer } from 'node:buffer';
import process from 'node:process';
const SR = 44100;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
let seed = 12345;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 4294967296) * 2 - 1;
};

class Song {
  constructor(sec, loop = true) {
    this.loop = loop;
    this.N = Math.round(sec * SR);
    this.L = new Float32Array(this.N);
    this.R = new Float32Array(this.N);
  }
  put(i, v, pan) {
    if (!this.loop && (i < 0 || i >= this.N)) return;
    const k = ((i % this.N) + this.N) % this.N;
    const a = (pan + 1) / 2;
    this.L[k] += v * Math.cos((a * Math.PI) / 2);
    this.R[k] += v * Math.sin((a * Math.PI) / 2);
  }
}
const blep = (t, dt) => (t < dt ? ((t /= dt), t + t - t * t - 1) : t > 1 - dt ? ((t = (t - 1) / dt), t * t + t + t + 1) : 0);

/** Detuned saw stack through a resonant lowpass with a cutoff envelope. */
function tone(s, o) {
  const {
    t,
    dur,
    freq,
    vol = 0.2,
    pan = 0,
    voices = 3,
    detune = 8,
    attack = 0.02,
    release = 0.15,
    cutoff = 1500,
    peak = 0,
    decay = 0.3,
    res = 0.2,
    vib = 0,
    vibRate = 5.5,
    wave = 'saw',
  } = o;
  const n = Math.floor((dur + release) * SR),
    start = Math.round(t * SR);
  const ph = Array.from({ length: voices }, () => Math.abs(rnd()));
  const steps = ph.map((_, v) => (freq / SR) * (voices === 1 ? 1 : 2 ** (((v / (voices - 1) - 0.5) * 2 * detune) / 1200)));
  let lo = 0,
    bp = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / SR;
    const vf = 1 + (vib ? vib * Math.sin(2 * Math.PI * vibRate * tt) * Math.min(1, tt / 0.4) : 0);
    let x = 0;
    for (let v = 0; v < voices; v++) {
      const dt = steps[v] * vf;
      ph[v] = (ph[v] + dt) % 1;
      x += wave === 'saw' ? 2 * ph[v] - 1 - blep(ph[v], dt) : wave === 'tri' ? 4 * Math.abs(ph[v] - 0.5) - 1 : Math.sin(2 * Math.PI * ph[v]);
    }
    x /= Math.sqrt(voices);
    const fc = Math.min(SR / 6, cutoff + peak * Math.exp(-tt / decay));
    const g = 2 * Math.sin((Math.PI * fc) / SR);
    lo += g * bp;
    const hi = x - lo - (1 - res) * 1.6 * bp;
    bp += g * hi;
    let env = Math.min(1, tt / attack);
    if (tt > dur) env *= Math.max(0, 1 - (tt - dur) / release);
    s.put(start + i, lo * env * vol, pan);
  }
}

// A rounded horn with a small breath scoop. Lip pressure opens the upper
// partials; the bell is brightest in the middle of a sustained note.
function horn(s, t, dur, midi, vol, pan) {
  const start = Math.round(t * SR);
  const step = (2 * Math.PI * mtof(midi)) / SR;
  const vibrato = 5 + 0.35 * rnd();
  const tail = Math.min(0.14, dur * 0.45);
  let phase = 0;
  for (let i = 0; i < (dur + tail) * SR; i++) {
    const sec = i / SR;
    const pressure = Math.sin(Math.PI * Math.min(1, sec / dur));
    const flutter = 0.004 * Math.sin(2 * Math.PI * sec * vibrato) * Math.min(1, sec / 0.27);
    phase += step * (1 - 0.025 * Math.exp(-sec * 72) + flutter);
    const envelope = Math.min(1, sec / 0.026) * Math.min(1, (dur + tail - sec) / tail) ** 2;
    const bright = 0.32 + 0.68 * pressure;
    const bell = Math.sin(phase) + 0.58 * Math.sin(phase * 2) + bright * (0.42 * Math.sin(phase * 3) + 0.22 * Math.sin(phase * 4) + 0.14 * Math.sin(phase * 5));
    s.put(start + i, vol * envelope * (0.7 + 0.3 * pressure) * bell, pan);
  }
}

// Divisi violins and violas. Bow changes are staggered across the stereo
// field. The inner voices enter after the downbeat, swelling into the answer.
function strings(s, t, dur, notes, vol) {
  for (const [index, midi] of notes.entries()) {
    for (const side of [-1, 1]) {
      const start = 0.012 * index + 0.01 * side;
      tone(s, {
        t: t + start,
        dur: dur - start,
        freq: mtof(midi + side * 0.035),
        vol: vol * (index === 0 ? 1 : 0.75),
        pan: side * 0.72,
        voices: 3,
        detune: 7,
        vib: 0.004,
        vibRate: 5.3 + 0.65 * rnd(),
        attack: dur * (0.14 + 0.1 * index),
        release: Math.min(0.28, dur * 0.4),
        cutoff: 2450,
        res: 0.08,
      });
    }
  }
}

// A concert harp near the neck or steel strings near the bridge. Higher
// modes are slightly sharp, and lose energy much faster than the fundamental.
function pluck(s, t, dur, midi, vol, pan, steel = false) {
  const start = Math.round((t + 0.002 * rnd()) * SR);
  const freq = mtof(midi);
  const pick = (steel ? 0.16 : 0.3) + rnd() * 0.025;
  const length = Math.round(dur * SR);
  for (let n = 1; n <= 8; n++) {
    const partial = freq * n * Math.sqrt(1 + (steel ? 0.0001 : 0.00004) * n * n);
    if (partial > 13000) break;
    const step = (2 * Math.PI * partial) / SR;
    const decay = Math.exp(-(2.8 + n * n * (steel ? 0.31 : 0.55)) / SR);
    let amp = (vol * Math.sin(Math.PI * pick * n)) / (Math.sin(Math.PI * pick) * n ** 1.55);
    for (let i = 0; i < length; i++) {
      const env = Math.min(1, i / (0.002 * SR), (length - i) / (0.11 * SR));
      s.put(start + i, env * amp * Math.sin(i * step), pan);
      amp *= decay;
    }
  }
  if (steel) noiseHit(s, { t, dur: 0.035, vol: vol * 0.36, lpHz: 5500, pan });
}

// A breathy flute with a little pitch scoop and delayed vibrato. The upper
// partials brighten on the attack and retreat as the player releases the note.
function flute(s, t, dur, midi, vol, pan) {
  const start = Math.round(t * SR);
  const step = (2 * Math.PI * mtof(midi)) / SR;
  const rate = 5.3 + rnd() * 0.45;
  let phase = 0;
  for (let i = 0; i < dur * SR; i++) {
    const sec = i / SR;
    const breath = Math.min(1, sec / 0.035, (dur - sec) / 0.075);
    const vibrato = Math.sin(2 * Math.PI * sec * rate) * Math.min(1, sec / 0.33);
    phase += step * (1 - 0.024 * Math.exp(-70 * sec) + 0.005 * vibrato);
    const air = 0.16 * Math.sin(2 * phase) + 0.085 * Math.sin(3 * phase) + (0.013 + 0.08 * Math.exp(-48 * sec)) * rnd();
    s.put(start + i, vol * breath * (1 + 0.06 * vibrato) * (Math.sin(phase) + breath * air), pan);
  }
}

// Two sections singing a wordless "oh" to "ah" crescendo. Build their
// vowel formants in Hz so that each chord tone colours the sound differently.
function choir(s, t, dur, chord, vol) {
  for (const note of chord) {
    for (const side of [-1, 1]) {
      const start = Math.round((t + 0.018 * rnd()) * SR);
      const f = mtof(note + side * 0.05);
      const rate = 5.4 + 0.6 * rnd();
      const resonance = (freq, centre, width) => Math.exp(-(((freq - centre) / width) ** 2));
      const harmonics = Array.from({ length: Math.min(13, Math.floor(3100 / f)) }, (_, index) => {
        const freq = f * (index + 1);
        const body = (index === 0 ? 0.4 : 0) + 0.1 * resonance(freq, 2540, 330);
        const oh = body + 0.72 * resonance(freq, 470, 150) + 0.28 * resonance(freq, 865, 190);
        const ah = body + 0.82 * resonance(freq, 715, 195) + 0.46 * resonance(freq, 1210, 235);
        return { oh, ah };
      });
      let phase = rnd() * Math.PI;
      for (let i = 0; i < dur * SR; i++) {
        const sec = i / SR;
        const vowel = Math.sin((Math.PI * sec) / dur) ** 2;
        phase += ((2 * Math.PI * f) / SR) * (1 + 0.006 * Math.sin(2 * Math.PI * rate * sec));
        let sample = 0;
        for (let k = 0; k < harmonics.length; k++) {
          const { oh, ah } = harmonics[k];
          sample += (oh + (ah - oh) * vowel) * Math.sin((k + 1) * phase);
        }
        const envelope = Math.min(1, sec / (dur * 0.34), (dur - sec) / (dur * 0.28));
        s.put(start + i, sample * vol * envelope, side * 0.62);
      }
    }
  }
}

// A struck electric piano with a metallic attack and alternating tremolo.
function keys(s, t, dur, midi, vol, pan) {
  const start = Math.round(t * SR);
  const step = (2 * Math.PI * mtof(midi)) / SR;
  for (let i = 0; i < dur * SR; i++) {
    const sec = i / SR;
    const phase = step * i;
    const attack = Math.exp(-7 * sec) * Math.sin(2.01 * phase);
    const ring = Math.sin(phase + 0.88 * attack) + 0.2 * Math.sin(phase * 1.004);
    const envelope = Math.min(1, sec / 0.004, (dur - sec) / 0.12) * Math.exp(-2.1 * sec);
    s.put(start + i, ring * vol * envelope, pan + 0.18 * Math.sin(2 * Math.PI * 4.2 * sec));
  }
}

// A struck tine with independently decaying, slightly inharmonic overtones.
function chime(s, t, midi, vol, pan) {
  const start = Math.round(t * SR);
  const step = (2 * Math.PI * mtof(midi)) / SR;
  for (let i = 0; i < SR * 1.4; i++) {
    const sec = i / SR;
    const phase = i * step;
    const ring = Math.sin(phase) + Math.exp(-5 * sec) * (0.33 * Math.sin(2.01 * phase) + 0.24 * Math.sin(4.15 * phase) + 0.14 * Math.sin(6.73 * phase));
    s.put(start + i, vol * Math.min(1, sec / 0.002, (1.4 - sec) / 0.15) * Math.exp(-3.2 * sec) * ring, pan);
  }
}

function noiseHit(s, { t, dur, vol, pan = 0, hp = 0, lpHz = 0, shape = 3 }) {
  const n = Math.floor(dur * SR),
    start = Math.round(t * SR);
  let prev = 0,
    lp = 0;
  const a = lpHz ? 1 - Math.exp((-2 * Math.PI * lpHz) / SR) : 1;
  for (let i = 0; i < n; i++) {
    const x = rnd();
    const h = hp ? x - prev * hp : x;
    prev = x;
    lp += a * (h - lp);
    s.put(start + i, lp * vol * Math.pow(1 - i / n, shape), pan);
  }
}
function boom(s, { t, f0, f1, dur, vol, pan = 0, click = 0.3 }) {
  const n = Math.floor(dur * SR),
    start = Math.round(t * SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-tt * 18);
    ph += f / SR;
    const e = Math.exp(-tt * (4.5 / dur));
    s.put(start + i, (Math.sin(2 * Math.PI * ph) + 0.42 * Math.sin(4 * Math.PI * ph)) * e * vol + rnd() * click * vol * Math.exp(-tt * 170), pan);
  }
}
const kick = (s, t, v = 0.9) => boom(s, { t, f0: 132, f1: 47, dur: 0.38, vol: v, click: 0.15 });
const taiko = (s, t, v = 0.9, f = 70) => {
  boom(s, { t, f0: f * 1.7, f1: f, dur: 0.75, vol: v * 0.82, click: 0.14 });
  boom(s, { t: t + 0.012, f0: f * 2.65, f1: f * 2.08, dur: 0.46, vol: v * 0.36, pan: -0.36, click: 0 });
  noiseHit(s, { t, dur: 0.08, vol: v * 0.35, lpHz: 2900 });
};
const snare = (s, t, v = 0.5) => {
  noiseHit(s, { t, dur: 0.21, vol: v * 0.9, hp: 0.23, lpHz: 7500, shape: 2.2 });
  for (const pan of [-0.6, 0.6]) noiseHit(s, { t: t + 0.023 + pan * 0.007, dur: 0.34, vol: v * 0.29, pan, hp: 0.35, lpHz: 5800 });
  boom(s, { t, f0: 260, f1: 185, dur: 0.2, vol: v * 0.72, click: 0 });
  boom(s, { t, f0: 410, f1: 335, dur: 0.1, vol: v * 0.36, click: 0 });
};
const hat = (s, t, v = 0.12, pan = 0.3) => {
  // Open the cymbal on the stronger upbeats. Keep a little metallic ring
  // behind the attack while varying the stick timing by up to 3 ms.
  const onset = t + 0.003 * rnd();
  const dur = v >= 0.075 ? 0.115 : 0.052;
  noiseHit(s, { t: onset, dur, vol: v * 0.74, pan, hp: 0.94, lpHz: 15000, shape: 2.5 });
  const start = Math.round(onset * SR);
  for (let i = 0; i < dur * SR; i++) {
    const phase = (2 * Math.PI * i) / SR;
    const ring = Math.sin(4723 * phase) + Math.sin(6811 * phase) + Math.sin(9157 * phase);
    s.put(start + i, ring * v * 0.135 * (1 - i / (dur * SR)) ** 2, pan);
  }
};
const crash = (s, t, v = 0.35) => {
  const start = Math.round(t * SR);
  for (const pan of [-0.72, 0.72]) {
    noiseHit(s, { t, dur: 2.6, vol: v * 0.48, pan, hp: 0.85, lpHz: 10400, shape: 2.5 });
    // Stagger the decays of inharmonic cymbal resonances behind the wash.
    for (const freq of [1883, 2617, 3276, 4812, 5770, 8325]) {
      const step = ((freq + 9 * rnd()) * 2 * Math.PI) / SR;
      const decay = Math.exp(-(3.6 + freq / 3600) / SR);
      let amp = v * 0.12;
      for (let i = 0; i < SR; i++) {
        s.put(start + i, amp * Math.min(1, i / 260, (SR - i) / 2200) * Math.sin(i * step), pan);
        amp *= decay;
      }
    }
  }
};

function reverb(s, wet, size = 1) {
  // Process the loop twice and keep the second pass so the tail wraps seamlessly.
  const N = s.N;
  const out = [new Float32Array(N), new Float32Array(N)];
  [s.L, s.R].forEach((src, ch) => {
    // Keep the low end and attacks centred. Let the room pick up the
    // other side of the stage a little later than the nearest performers.
    const opposite = ch === 0 ? s.R : s.L;
    const preDelay = Math.round(SR * size * 0.014);
    const farWall = Math.round(SR * size * (ch === 0 ? 0.031 : 0.037));
    const delayed = (input, index) => (index < 0 && !s.loop ? 0 : input.at(index));
    const bassFilter = 1 - Math.exp((-2 * Math.PI * 190) / SR);
    let bass = 0;
    const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((d) => Math.round((d + ch * 23) * size));
    const aps = [225, 556, 441].map((d) => d + ch * 11);
    const fb = 0.86,
      damp = 0.35;
    const cbuf = combs.map((d) => new Float32Array(d)),
      cpos = combs.map(() => 0),
      clp = combs.map(() => 0);
    const abuf = aps.map((d) => new Float32Array(d)),
      apos = aps.map(() => 0);
    for (let pass = 0; pass < (s.loop ? 2 : 1); pass++)
      for (let i = 0; i < N; i++) {
        const reflection = delayed(src, i - preDelay) * 0.86 + delayed(opposite, i - farWall) * 0.42;
        bass += bassFilter * (reflection - bass);
        const x = reflection - bass * 0.88;
        let y = 0;
        for (let c = 0; c < combs.length; c++) {
          const b = cbuf[c],
            p = cpos[c],
            v = b[p];
          clp[c] = v * (1 - damp) + clp[c] * damp;
          b[p] = x * 0.3 + clp[c] * fb;
          cpos[c] = (p + 1) % b.length;
          y += v;
        }
        for (let a = 0; a < aps.length; a++) {
          const b = abuf[a],
            p = apos[a],
            v = b[p];
          const inp = y;
          y = -inp + v;
          b[p] = inp + v * 0.5;
          apos[a] = (p + 1) % b.length;
        }
        if (!s.loop || pass === 1) out[ch][i] = src[i] * (1 - wet) + (y * 0.37 + x * 0.33) * wet;
      }
  });
  s.L = out[0];
  s.R = out[1];
}
function finish(s, name, drive = 1.6) {
  // Leave room for the effects and keep middle voices present on small
  // speakers. Warm up the bass shelf with the loop tail before shaping peaks.
  const shelf = 1 - Math.exp((-2 * Math.PI * 108) / SR);
  let bass = 0,
    sideBass = 0;
  for (let i = s.loop ? -Math.round(0.04 * SR) : 0; i < s.N; i++) {
    const left = s.L.at(i),
      right = s.R.at(i);
    const mid = (left + right) / 2;
    const side = (left - right) / 2;
    bass += shelf * (mid - bass);
    sideBass += shelf * (side - sideBass);
    if (i < 0) continue;
    const centre = mid - 0.46 * bass;
    const width = (side - sideBass) * 1.18;
    s.L[i] = Math.tanh((centre + width) * drive * 0.8);
    s.R[i] = Math.tanh((centre - width) * drive * 0.8);
  }
  // A 3 ms raised cosine at each cut prevents codec edge clicks. Keep the
  // wrapped reverb, including the pickup immediately before the downbeat.
  if (s.loop) {
    const edge = Math.round(0.003 * SR);
    for (let i = 0; i < edge; i++) {
      const gain = (1 - Math.cos((Math.PI * i) / edge)) / 2;
      for (const channel of [s.L, s.R]) {
        channel[i] *= gain;
        channel[s.N - 1 - i] *= gain;
      }
    }
  }
  let peak = 0;
  for (let i = 0; i < s.N; i++) {
    peak = Math.max(peak, Math.abs(s.L[i]), Math.abs(s.R[i]));
  }
  const g = 0.89 / peak;
  const buf = Buffer.alloc(44 + s.N * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + s.N * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(s.N * 4, 40);
  for (let i = 0; i < s.N; i++) {
    buf.writeInt16LE(Math.round(s.L[i] * g * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(s.R[i] * g * 32767), 46 + i * 4);
  }
  fs.writeFileSync(name, buf);
}
const TRI = { Dm: [50, 53, 57], Gm: [43, 46, 50], Bb: [46, 50, 53], C: [48, 52, 55], F: [53, 57, 60], A: [45, 49, 52] };
const ROOT = { Dm: 38, Gm: 31, Bb: 34, C: 36, F: 41, A: 33 };

// ---------------- Battle: 160 BPM, D minor, 3.5s continuous cinematic phrase ----------------
function battle() {
  // Independent seed: rendering other themes cannot change this cue.
  seed = 20261017;
  const beat = 60 / 160;
  const s = new Song(3.5, false);
  // The low horns descend against the ascending call, then the choir
  // carries the cadence from A major back to D minor across the last hit.
  for (const [start, note] of [
    [0, 62],
    [1, 57],
    [2, 53],
    [3, 50],
    [4, 52],
    [5, 49],
    [6, 45],
    [7, 50],
  ]) {
    horn(s, start * beat + 0.008, beat * (start === 7 ? 1.4 : 0.72), note, 0.13, -0.42);
  }
  choir(s, beat * 3.85, beat * 3.3, [57, 61, 64], 0.061);
  choir(s, beat * 6.88, beat * 2.34, [57, 62, 65, 69], 0.098);
  for (const [i, note] of [57, 61, 64, 69, 73, 76, 81, 86].entries()) {
    pluck(s, (6.125 + i / 8) * beat, 0.63, note, 0.105, -0.65 + i * 0.19);
  }
  // Sustained strings bridge all four visual phases, with overlapping 280ms
  // releases rather than dropping out between the short brass/percussion hits.
  for (const [t, dur, chord] of [
    [0, 1.4, [50, 53, 57]],
    [1.3, 1.3, [49, 52, 57]],
    [2.5, 0.7, [50, 53, 57]],
  ]) {
    strings(
      s,
      t,
      dur,
      chord.map((note) => note + 12),
      0.075,
    );
  }
  // Call, strike, dominant answer, then a resolved octave fanfare.
  // Beats 2 / 3 / 5 / 6 match firing and impact in BATTLE_SCENE_TIMING.
  const melody = [
    [0, 0.5, 74],
    [0.5, 0.5, 77],
    [1, 0.5, 81],
    [1.5, 0.5, 84],
    [2, 0.5, 86],
    [2.5, 0.5, 81],
    [3, 1, 77],
    [4, 0.5, 76],
    [4.5, 0.5, 73],
    [5, 0.5, 76],
    [5.5, 0.5, 81],
    [6, 0.5, 85],
    [6.5, 0.5, 88],
    [7, 0.9, 86],
  ];
  for (const [start, length, note] of melody) {
    horn(s, start * beat, length * beat, note - 12, 0.145, 0.19);
    for (const [octave, pan, vol] of [
      [0, 0.18, 0.115],
      [-12, -0.22, 0.075],
    ])
      tone(s, {
        t: start * beat,
        dur: length * beat * 0.98,
        freq: mtof(note + octave),
        vol,
        pan,
        voices: 4,
        detune: 8,
        attack: 0.025,
        release: 0.16,
        cutoff: 1000,
        peak: 2800,
        decay: 0.2,
        res: 0.12,
      });
  }
  // Overlapping releases retain propulsion without gating the whole mix.
  for (let step = 0; step < 28; step++) {
    const dominant = step >= 16;
    const root = dominant ? 33 : 38;
    const pattern = dominant ? [0, 7, 12, 16] : [0, 7, 12, 15];
    tone(s, {
      t: (step * beat) / 4,
      dur: 0.08,
      freq: mtof(root + 24 + pattern[step % 4]),
      vol: step % 4 ? 0.035 : 0.055,
      pan: step % 2 ? 0.45 : -0.45,
      voices: 2,
      detune: 7,
      attack: 0.012,
      release: 0.08,
      cutoff: 650,
      peak: 1600,
      decay: 0.08,
    });
    if (step % 2 === 0)
      tone(s, { t: (step * beat) / 4, dur: 0.17, freq: mtof(root), vol: 0.14, voices: 2, detune: 4, attack: 0.012, release: 0.1, cutoff: 280, peak: 700, decay: 0.1 });
    if (step % 2 === 0) hat(s, (step * beat) / 4, 0.045, step % 4 ? 0.35 : -0.35);
  }
  // Low brass moves from D minor to A major before the final D-minor resolution.
  for (const [start, chord] of [
    [0, [50, 53, 57]],
    [4, [45, 49, 52]],
  ]) {
    for (const note of chord)
      tone(s, { t: start * beat, dur: beat * 1.4, freq: mtof(note), vol: 0.065, pan: -0.15, voices: 3, attack: 0.03, release: 0.28, cutoff: 800, peak: 1600, decay: 0.25 });
  }
  boom(s, { t: 0, f0: 110, f1: 45, dur: 0.28, vol: 0.65, click: 0.15 });
  for (const q of [2, 3, 5, 6]) boom(s, { t: q * beat, f0: 125, f1: 48, dur: 0.28, vol: 0.38, click: 0.05 });
  for (const q of [1, 4]) snare(s, q * beat, 0.26);
  // Timpani replies and a shimmer behind the final chord, clear of the hits.
  for (const q of [1.5, 4.5, 6.5]) taiko(s, q * beat, 0.26, mtof(q < 4 ? 38 : 33));
  riser(s, beat * 5.5, beat * 1.5, 0.065);
  chime(s, beat * 7, 86, 0.095, 0.42);
  // Rising roll hands off to the decisive chord just before the result appears.
  for (let step = 0; step < 4; step++) snare(s, (6 + step / 4) * beat, 0.1 + step * 0.035);
  for (const note of [38, 50, 57, 62, 65, 74, 81])
    tone(s, {
      t: 7 * beat,
      dur: 0.42,
      freq: mtof(note),
      vol: 0.085,
      pan: note % 2 ? 0.4 : -0.4,
      voices: 3,
      detune: 8,
      attack: 0.008,
      release: 0.32,
      cutoff: 950,
      peak: 2600,
      decay: 0.25,
    });
  boom(s, { t: 7 * beat, f0: 105, f1: 43, dur: 0.55, vol: 0.55, click: 0.06 });
  crash(s, 7 * beat, 0.13);
  reverb(s, 0.22, 0.8);
  // No tail wrapping. Fade the final 220ms before the 3.6s scene ends.
  for (let i = 0; i < s.N; i++) {
    const gain = Math.min(1, i / (SR * 0.006), (s.N - 1 - i) / (SR * 0.22));
    s.L[i] *= gain;
    s.R[i] *= gain;
  }
  finish(s, 'battle.wav', 1.4);
}

// ---------------- Frontier: 144 BPM, D minor, 16 bars, brisk heroic march ----------------
function frontier() {
  seed = 14401;
  const bpm = 144,
    beat = 60 / bpm,
    bar = beat * 4,
    bars = 16;
  const s = new Song(bar * bars);
  const prog = ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Gm', 'Bb', 'A', 'Dm', 'Bb', 'F', 'C', 'Gm', 'Bb', 'C', 'A'];
  const mel = [
    [
      [0, 1.5, 74],
      [1.5, 0.5, 77],
      [2, 1, 81],
      [3, 1, 79],
    ],
    [
      [0, 1.5, 77],
      [1.5, 0.5, 76],
      [2, 2, 74],
    ],
    [
      [0, 1.5, 74],
      [1.5, 0.5, 77],
      [2, 1, 82],
      [3, 1, 81],
    ],
    [
      [0, 1.5, 79],
      [1.5, 0.5, 76],
      [2, 2, 72],
    ],
    [
      [0, 1.5, 74],
      [1.5, 0.5, 77],
      [2, 1, 81],
      [3, 1, 86],
    ],
    [
      [0, 1.5, 82],
      [1.5, 0.5, 79],
      [2, 1, 77],
      [3, 1, 74],
    ],
    [
      [0, 1.5, 77],
      [1.5, 0.5, 79],
      [2, 1, 82],
      [3, 1, 79],
    ],
    [
      [0, 2, 73],
      [2, 0.5, 76],
      [2.5, 0.5, 79],
      [3, 1, 81],
    ],
    [
      [0, 1, 86],
      [1, 0.5, 84],
      [1.5, 0.5, 86],
      [2, 2, 89],
    ],
    [
      [0, 1.5, 86],
      [1.5, 0.5, 82],
      [2, 2, 86],
    ],
    [
      [0, 1, 84],
      [1, 1, 81],
      [2, 1, 77],
      [3, 1, 81],
    ],
    [
      [0, 1.5, 84],
      [1.5, 0.5, 79],
      [2, 2, 76],
    ],
    [
      [0, 1, 82],
      [1, 0.5, 84],
      [1.5, 0.5, 82],
      [2, 2, 86],
    ],
    [
      [0, 1.5, 89],
      [1.5, 0.5, 86],
      [2, 1, 82],
      [3, 1, 86],
    ],
    [
      [0, 1.5, 88],
      [1.5, 0.5, 84],
      [2, 1, 79],
      [3, 1, 84],
    ],
    [
      [0, 2, 85],
      [2, 0.5, 88],
      [2.5, 0.5, 85],
      [3, 1, 81],
    ],
  ];
  for (let b = 0; b < bars; b++) {
    const T = b * bar,
      ch = prog[b],
      root = ROOT[ch],
      late = b >= 8,
      swell = late ? 1.2 : 1;
    // The horn replies in the gaps above the sustained strings.
    const [first, third, fifth] = TRI[ch];
    const woodwind = b >= 4 && b < 8;
    strings(s, T, bar, [fifth, first + 12, third + 12], (woodwind ? 0.032 : 0.046) * swell);
    // The fife takes the second call. In the reprise the voices answer
    // the high horns for two bars in every four.
    if (late && b % 4 < 2) choir(s, T, bar, [fifth, third + 12], 0.08);
    if (b === 0 || b === 8 || b === 12) {
      for (const [i, note] of [first, third, fifth, first + 12].entries()) {
        horn(s, T + (i * beat) / 2, beat * 0.37, note, 0.128, -0.5);
      }
    }
    if (b % 2 || late) {
      const answer = b % 2 ? [fifth, third, first] : [first, third, fifth];
      answer.forEach((note, i) => horn(s, T + (2 + i * 0.5) * beat, (i === 2 ? 0.9 : 0.42) * beat, note + 12, 0.115, -0.37));
    }
    // sub bass + pulsing 8ths
    tone(s, { t: T, dur: bar, freq: mtof(root), vol: 0.2, voices: 1, wave: 'sin', attack: 0.01, release: 0.1 });
    for (let e = 0; e < 8; e++)
      tone(s, {
        t: T + (e * beat) / 2,
        dur: (beat / 2) * 0.8,
        freq: mtof(root + 12),
        vol: 0.12,
        voices: 2,
        detune: 6,
        attack: 0.005,
        release: 0.05,
        cutoff: 240,
        peak: 800,
        decay: 0.09,
        res: 0.3,
      });
    // Short sixteenth-note strings keep forward motion underneath the brass from the opening.
    const pat = [0, 7, 12, 7, 0, 7, 12 + third - first, 7],
      steps = 16,
      sd = bar / steps;
    for (let k = 0; k < steps; k++)
      tone(s, {
        t: T + k * sd,
        dur: sd * 0.78,
        freq: mtof(root + 24 + pat[k % 8]),
        vol: k % (steps / 4) === 0 ? 0.07 : 0.045,
        pan: k % 2 ? 0.4 : -0.4,
        voices: 3,
        detune: 10,
        attack: 0.004,
        release: 0.04,
        cutoff: 650,
        peak: 2000,
        decay: 0.07,
        res: 0.15,
      });
    // Horn melody with octave doubling; widen the upper line in the reprise.
    for (const [bt, d, m] of mel[b]) {
      if (woodwind) flute(s, T + bt * beat, d * beat, m, 0.162, 0.39);
      horn(s, T + bt * beat, d * beat * 0.9, m - 12, 0.125 * swell, 0.17);
      tone(s, {
        t: T + bt * beat,
        dur: d * beat * 0.85,
        freq: mtof(m),
        vol: woodwind ? 0.044 : 0.132 * swell,
        pan: 0.1,
        voices: 4,
        detune: 10,
        attack: 0.014,
        release: 0.08,
        cutoff: 1150,
        peak: 3800,
        decay: 0.18,
        res: 0.12,
        vib: 0.004,
      });
      tone(s, {
        t: T + bt * beat,
        dur: d * beat * 0.85,
        freq: mtof(m - 12),
        vol: 0.085 * swell,
        pan: -0.15,
        voices: 4,
        detune: 10,
        attack: 0.022,
        release: 0.1,
        cutoff: 800,
        peak: 2600,
        decay: 0.2,
        res: 0.12,
        vib: 0.004,
      });
      if (late)
        tone(s, {
          t: T + bt * beat,
          dur: d * beat * 0.85,
          freq: mtof(m),
          vol: 0.04,
          pan: 0.45,
          voices: 3,
          detune: 8,
          attack: 0.025,
          release: 0.1,
          cutoff: 1200,
          peak: 3000,
          decay: 0.2,
        });
    }
    // Brass chord answers accent the two strong marching beats.
    for (const q of [0, 2])
      for (const m of TRI[ch])
        tone(s, {
          t: T + q * beat,
          dur: beat * 0.35,
          freq: mtof(m + 12),
          vol: 0.04,
          pan: -0.25,
          voices: 3,
          detune: 8,
          attack: 0.008,
          release: 0.07,
          cutoff: 1100,
          peak: 3000,
          decay: 0.12,
        });
    const arp = [first, fifth, third + 12, fifth + 12, first + 24, fifth + 12, third + 12, fifth];
    for (const [i, note] of arp.entries()) {
      pluck(s, T + (i / 2 + 0.25) * beat, 0.55, note + 12, woodwind ? 0.074 : 0.054, i % 2 ? 0.47 : -0.52);
    }
    // march percussion
    taiko(s, T, woodwind ? 0.52 : 0.8, 58);
    kick(s, T + beat * 2, woodwind ? 0.38 : 0.65);
    kick(s, T + beat * 1.5, 0.32);
    kick(s, T + beat * 3.5, 0.35);
    snare(s, T + beat, 0.38);
    snare(s, T + beat * 3, 0.42);
    for (const q of [0.75, 0.875, 2.75, 2.875]) snare(s, T + beat * q, 0.1);
    for (let h = 0; h < 8; h++) hat(s, T + (h * beat) / 2, h % 2 ? 0.075 : 0.04, h % 2 ? 0.4 : -0.4);
    if (b % 4 === 0 && b > 0) crash(s, T, 0.2);
    if (b === 7 || b === 15) {
      riser(s, T + beat * 2, beat * 2, 0.068);
      for (let r = 0; r < 8; r++) snare(s, T + beat * 3 + (r * beat) / 8, 0.12 + r * 0.04);
      taiko(s, T + beat * 3.5, 0.8, 55);
    }
  }
  reverb(s, 0.24);
  finish(s, 'frontier.wav', 1.5);
}
const riser = (s, t, dur, vol) => {
  const n = Math.floor(dur * SR),
    start = Math.round(t * SR);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const x = rnd();
    const h = x - prev * 0.85;
    prev = x;
    s.put(start + i, h * vol * Math.pow(i / n, 2.2), (i / n - 0.5) * 0.6);
  }
};

// A shared martial rhythm; melodies, harmony and instrumentation remain specific to each theme.
function campaignPulse(s, T, beat, root, tri, barIndex, gallop = false) {
  for (let k = 0; k < 8; k++) {
    const t = T + (k * beat) / 2;
    tone(s, {
      t,
      dur: beat * 0.32,
      freq: mtof(root + (k % 4 === 3 ? 7 : 12)),
      vol: k % 2 ? 0.1 : 0.14,
      voices: 2,
      detune: 6,
      attack: 0.005,
      release: 0.045,
      cutoff: 350,
      peak: 1200,
      decay: 0.08,
    });
    hat(s, t, k % 2 ? 0.065 : 0.04, k % 2 ? 0.4 : -0.4);
    if (gallop && k % 2 === 0)
      tone(s, { t: t + beat * 0.375, dur: beat * 0.09, freq: mtof(root + 12), vol: 0.09, attack: 0.004, release: 0.025, cutoff: 700, peak: 1500, decay: 0.06 });
  }
  for (const q of [0, 2]) {
    taiko(s, T + q * beat, 0.62, 58);
    for (const m of tri.slice(0, 3))
      tone(s, {
        t: T + q * beat,
        dur: beat * 0.32,
        freq: mtof(m + 12),
        vol: 0.045,
        pan: -0.2,
        voices: 3,
        detune: 8,
        attack: 0.01,
        release: 0.075,
        cutoff: 1000,
        peak: 3000,
        decay: 0.12,
      });
  }
  for (const q of [1, 3]) snare(s, T + q * beat, 0.38);
  for (const q of [0.875, 2.875, 3.75]) snare(s, T + q * beat, 0.1);
  if (barIndex % 8 === 7) for (let r = 0; r < 8; r++) snare(s, T + beat * 3 + (r * beat) / 8, 0.1 + r * 0.035);
}

function campaignBrass(s, T, beat, melody, vol = 0.11) {
  for (const [bt, d, m] of melody) {
    horn(s, T + bt * beat, d * beat * 0.9, m - 12, vol * 1.3, -0.2);
    tone(s, {
      t: T + bt * beat,
      dur: d * beat * 0.76,
      freq: mtof(m),
      vol: vol * 0.9,
      pan: 0.18,
      voices: 3,
      detune: 9,
      attack: 0.014,
      release: 0.08,
      cutoff: 1000,
      peak: 3400,
      decay: 0.17,
      vib: 0.003,
    });
  }
}

// ---------------- Dawn: 136 BPM, D major, 16 bars, triumphant brass and strings ----------------
function dawn() {
  seed = 13602;
  const bpm = 136,
    beat = 60 / bpm,
    bar = beat * 4,
    bars = 16;
  const s = new Song(bar * bars);
  const C = {
    D: { tri: [50, 54, 57], root: 38 },
    A: { tri: [45, 49, 52], root: 33 },
    Bm: { tri: [47, 50, 54], root: 35 },
    G: { tri: [43, 47, 50], root: 31 },
    Em: { tri: [52, 55, 59], root: 40 },
  };
  const prog = ['D', 'A', 'Bm', 'G', 'D', 'A', 'G', 'A', 'D', 'A', 'Bm', 'G', 'Em', 'G', 'A', 'A'];
  const descant = [69, 73, 71, 74, 69, 76, 74, 76, 78, 76, 74, 71, 67, 71, 73, 76];
  const mel = [
    [
      [0, 2, 78],
      [2, 1, 81],
      [3, 1, 78],
    ],
    [
      [0, 2, 76],
      [2, 2, 73],
    ],
    [
      [0, 2, 74],
      [2, 1, 78],
      [3, 1, 83],
    ],
    [
      [0, 3, 81],
      [3, 1, 79],
    ],
    [
      [0, 2, 78],
      [2, 1, 81],
      [3, 1, 86],
    ],
    [
      [0, 2, 85],
      [2, 2, 81],
    ],
    [
      [0, 2, 83],
      [2, 1, 79],
      [3, 1, 83],
    ],
    [
      [0, 3, 85],
      [3, 1, 81],
    ],
    [
      [0, 1, 86],
      [1, 1, 83],
      [2, 2, 81],
    ],
    [
      [0, 2, 85],
      [2, 1, 81],
      [3, 1, 85],
    ],
    [
      [0, 2, 86],
      [2, 1, 83],
      [3, 1, 78],
    ],
    [
      [0, 2, 83],
      [2, 2, 79],
    ],
    [
      [0, 2, 83],
      [2, 1, 79],
      [3, 1, 76],
    ],
    [
      [0, 2, 86],
      [2, 2, 83],
    ],
    [
      [0, 2, 85],
      [2, 1, 88],
      [3, 1, 85],
    ],
    [[0, 4, 81]],
  ];
  for (let b = 0; b < bars; b++) {
    const T = b * bar,
      { tri, root } = C[prog[b]],
      late = b >= 8,
      swell = late ? 1.2 : 1;
    strings(s, T, bar, [tri[0], tri[2], tri[1] + 12], 0.06 * swell);
    // High strings enter under the long trumpet notes.
    const reply = descant[b];
    strings(s, T + (late ? 0 : beat), beat * (late ? 3.8 : 2.8), [reply], late ? 0.105 : 0.065);
    // Thin out the opening to make room for a solo. Let the last
    // suspended fourth fall to the leading note before returning to D.
    if (b < 4) {
      flute(s, T + 0.25 * beat, 2.7 * beat, reply + 12, 0.097, -0.48);
      horn(s, T + 3 * beat, 0.83 * beat, tri[1] + 12, 0.136, 0.43);
    } else if (b === 15) {
      choir(s, T, beat * 2.2, [57, 62, 64], 0.098);
      choir(s, T + beat * 1.85, beat * 2.2, [57, 61, 64], 0.102);
    } else if (late) {
      choir(s, T - 0.07, bar + 0.14, [tri[2], tri[0] + 12, tri[1] + 12], b < 12 ? 0.068 : 0.085);
    }
    if (b % 4 === 0 || late) {
      chime(s, T, mel[b][0][2], 0.096, -0.5);
      chime(s, T + beat * 1.5, reply + 12, 0.062, 0.55);
    }
    tone(s, { t: T, dur: bar, freq: mtof(root), vol: 0.22, voices: 1, wave: 'sin', attack: 0.1, release: 0.4 });
    tone(s, { t: T + beat * 2, dur: beat * 2, freq: mtof(root + 7), vol: 0.1, voices: 1, wave: 'sin', attack: 0.05, release: 0.4 });
    for (const [bt, d, m] of mel[b]) {
      tone(s, {
        t: T + bt * beat,
        dur: d * beat * 0.97,
        freq: mtof(m - 12),
        vol: 0.14 * swell,
        pan: -0.15,
        voices: 4,
        detune: 9,
        attack: 0.02,
        release: 0.09,
        cutoff: 700,
        peak: 1800,
        decay: 0.6,
        res: 0.12,
        vib: 0.005,
        vibRate: 5,
      });
      tone(s, {
        t: T + bt * beat,
        dur: d * beat * 0.97,
        freq: mtof(m),
        vol: 0.07 * swell,
        pan: 0.2,
        voices: 3,
        detune: 7,
        attack: 0.02,
        release: 0.1,
        wave: 'tri',
        cutoff: 3500,
        vib: 0.006,
        vibRate: 5.4,
      });
    }
    if (b >= 4) campaignPulse(s, T, beat, root, tri, b);
    else snare(s, T + beat * 3, 0.14);
    campaignBrass(s, T, beat, mel[b], late ? 0.12 : 0.092);
    // Two octaves across the stereo stage. Roll upwards on the cadence.
    const [first, third, fifth] = tri;
    const harp = [first + 12, fifth + 12, third + 24, fifth + 24, first + 36, fifth + 24, third + 24, fifth + 12];
    for (let k = 0; k < 16; k++) {
      const note = b % 4 === 3 && k >= 8 ? tri[(k - 8) % 3] + 12 * (1 + Math.floor((k - 8) / 3)) : harp[k % 8];
      pluck(s, T + (k / 4) * beat, 0.66, note, late ? 0.059 : 0.082, (note - 73) / 33);
    }
    taiko(s, T, 0.5, 54);
    if (late) {
      taiko(s, T + beat * 2, 0.35, 60);
      hat(s, T + beat * 3, 0.05, 0.3);
    }
    if (b % 4 === 0 && b > 0) crash(s, T, 0.14);
    if (b === 15) for (let r = 0; r < 6; r++) taiko(s, T + beat * 3 + (r * beat) / 6, 0.15 + r * 0.05, 58);
  }
  reverb(s, 0.24, 1.0);
  finish(s, 'dawn.wav', 1.4);
}

// ---------------- Drive: 156 BPM, A minor, 16 bars, charging synth and brass ----------------
function drive() {
  seed = 15603;
  const bpm = 156,
    beat = 60 / bpm,
    bar = beat * 4,
    bars = 16;
  const s = new Song(bar * bars);
  const C = { Am: { tri: [57, 60, 64], root: 33 }, F: { tri: [53, 57, 60], root: 29 }, C: { tri: [48, 52, 55], root: 36 }, G: { tri: [55, 59, 62], root: 31 } };
  const prog = ['Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'Am', 'Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'Am'];
  const lead = [
    [
      [0, 1.5, 81],
      [1.5, 0.5, 84],
      [2, 1, 88],
      [3, 1, 84],
    ],
    [
      [0, 1, 84],
      [1, 1, 81],
      [2, 2, 77],
    ],
    [
      [0, 1.5, 84],
      [1.5, 0.5, 88],
      [2, 1, 91],
      [3, 1, 88],
    ],
    [
      [0, 1, 86],
      [1, 1, 83],
      [2, 2, 79],
    ],
    [
      [0, 2, 81],
      [2, 2, 84],
    ],
    [
      [0, 2, 84],
      [2, 2, 81],
    ],
    [
      [0, 2, 83],
      [2, 2, 79],
    ],
    [
      [0, 2, 81],
      [2, 1, 84],
      [3, 1, 88],
    ],
    [
      [0, 1.5, 88],
      [1.5, 0.5, 84],
      [2, 1, 81],
      [3, 1, 84],
    ],
    [
      [0, 1.5, 84],
      [1.5, 0.5, 81],
      [2, 2, 77],
    ],
    [
      [0, 1, 84],
      [1, 1, 88],
      [2, 2, 91],
    ],
    [
      [0, 1.5, 86],
      [1.5, 0.5, 83],
      [2, 2, 79],
    ],
    [
      [0, 1.5, 88],
      [1.5, 0.5, 84],
      [2, 1, 81],
      [3, 1, 84],
    ],
    [
      [0, 1, 89],
      [1, 1, 88],
      [2, 2, 84],
    ],
    [
      [0, 1, 86],
      [1, 1, 83],
      [2, 1, 86],
      [3, 1, 91],
    ],
    [
      [0, 2, 88],
      [2, 2, 81],
    ],
  ];
  for (let b = 0; b < bars; b++) {
    const T = b * bar,
      { tri, root } = C[prog[b]],
      late = b >= 8,
      build = b === 6 || b === 7;
    // Drop to half-time for two bars before the lead reprises over strings.
    for (const q of build ? [0, 2] : [0, 1, 2, 3]) boom(s, { t: T + q * beat, f0: 170, f1: 46, dur: 0.32, vol: 0.71, click: 0.18 });
    for (let h = 0; h < 16; h += build ? 2 : 1) hat(s, T + (h * beat) / 4, h % 4 === 2 ? 0.08 : 0.03, h % 2 ? 0.45 : -0.45);
    for (const q of build ? [2] : [1, 3]) snare(s, T + q * beat, 0.36);
    if (late || build) strings(s, T, bar, [tri[1], tri[2], tri[0] + 12], build ? 0.033 : 0.066);
    for (const [step, duration, midi] of lead[b]) {
      // A dotted-eighth echo of the hook, tucked behind the brass.
      tone(s, {
        t: T + (step + 0.75) * beat,
        dur: duration * beat * 0.42,
        freq: mtof(midi - 12),
        vol: 0.072,
        pan: b % 2 ? -0.62 : 0.62,
        detune: 9,
        cutoff: 1700,
        peak: 2300,
        attack: 0.009,
        release: 0.22,
      });
    }
    // rolling 16th bass, ducked on the kick by a short gate
    for (let k = 0; k < 16; k++)
      tone(s, {
        t: T + (k * beat) / 4,
        dur: (beat / 4) * 0.75,
        freq: mtof(root + (k % 8 === 6 ? 12 : k % 4 === 3 ? 7 : 0)),
        vol: k % 4 === 0 ? 0.05 : build ? 0.12 : 0.2,
        voices: 2,
        detune: 5,
        attack: 0.003,
        release: 0.03,
        cutoff: 200,
        peak: 1100,
        decay: 0.1,
        res: 0.35,
      });
    // offbeat supersaw chord stabs
    if (!build)
      for (let q = 0; q < 4; q++)
        for (const m of tri)
          tone(s, {
            t: T + q * beat + beat / 2,
            dur: beat * 0.35,
            freq: mtof(m + 12),
            vol: 0.045,
            pan: q % 2 ? 0.35 : -0.35,
            voices: 5,
            detune: 22,
            attack: 0.004,
            release: 0.08,
            cutoff: 700,
            peak: 3200,
            decay: 0.12,
          });
    // Move from clipped sixteenths into a syncopated electric piano
    // break, then keep that rhythm on muted guitar below the reprise.
    const answer = [tri[0], tri[2], tri[1], tri[0], tri[2]];
    for (const [index, step] of [0, 0.75, 1.5, 2.5, 3.25].entries()) {
      const note = answer[index];
      if (build) keys(s, T + step * beat, beat * 1.6, note + 12, 0.185, index % 2 ? -0.44 : 0.48);
      if (late) guitar(s, T + step * beat, beat * 0.43, note, 0.137, index % 2 ? 0.6 : -0.6, true);
    }
    const arp = [0, 1, 2, 1, 2, 1, 0, 1];
    for (let k = 0; k < 16; k += build ? 2 : 1)
      tone(s, {
        t: T + (k * beat) / 4,
        dur: (beat / 4) * 0.7,
        freq: mtof(tri[arp[k % 8] ?? 0] + 24),
        vol: build ? 0.018 : 0.037,
        pan: k % 2 ? 0.55 : -0.55,
        voices: 2,
        detune: 8,
        attack: 0.003,
        release: 0.05,
        cutoff: 900,
        peak: 3600,
        decay: 0.08,
        res: 0.25,
      });
    // Brass octaves make the charging lead audible from the first bar.
    campaignBrass(s, T, beat, lead[b], build ? 0.044 : late ? 0.1 : 0.085);
    for (const q of [0.875, 2.875, 3.75]) snare(s, T + q * beat, 0.12);
    // lead
    for (const [bt, d, m] of lead[b])
      tone(s, {
        t: T + bt * beat,
        dur: d * beat * 0.92,
        freq: mtof(m),
        vol: build ? 0.046 : 0.1,
        pan: 0.05,
        voices: 5,
        detune: 16,
        attack: 0.01,
        release: 0.18,
        cutoff: 1200,
        peak: 4200,
        decay: 0.3,
        res: 0.2,
        vib: 0.003,
      });
    if (late) tone(s, { t: T, dur: bar, freq: mtof(root + 24), vol: 0.03, voices: 3, detune: 14, attack: 0.4, release: 0.6, cutoff: 1300 });
    if (b % 4 === 0 && b > 0) crash(s, T, 0.2);
    if (b === 7 || b === 15) {
      riser(s, T + beat * 2, beat * 2, 0.13);
      for (let r = 0; r < 8; r++) snare(s, T + beat * 3 + (r * beat) / 8, 0.15 + r * 0.04);
    }
  }
  reverb(s, 0.22, 0.9);
  finish(s, 'drive.wav', 1.5);
}
// ---------------- Wasteland: 144 BPM, E minor, 16 bars, galloping frontier cavalry ----------------
function wasteland() {
  seed = 14404;
  const bpm = 144,
    beat = 60 / bpm,
    bar = beat * 4,
    bars = 16;
  const s = new Song(bar * bars);
  const C = {
    Em: { tri: [52, 55, 59], root: 40 },
    C: { tri: [48, 52, 55], root: 36 },
    D: { tri: [50, 54, 57], root: 38 },
    G: { tri: [55, 59, 62], root: 31 },
    Am: { tri: [45, 48, 52], root: 33 },
    B: { tri: [47, 51, 54], root: 35 },
  };
  const prog = ['Em', 'Em', 'C', 'D', 'Em', 'G', 'Am', 'B', 'Em', 'C', 'G', 'D', 'Em', 'Am', 'B', 'Em'];
  const mel = [
    [
      [0, 2, 71],
      [2, 1, 74],
      [3, 1, 76],
    ],
    [
      [0, 3, 79],
      [3, 1, 76],
    ],
    [
      [0, 2, 76],
      [2, 2, 72],
    ],
    [
      [0, 2, 74],
      [2, 1, 78],
      [3, 1, 74],
    ],
    [
      [0, 1.5, 71],
      [1.5, 0.5, 74],
      [2, 2, 76],
    ],
    [
      [0, 2, 79],
      [2, 1, 83],
      [3, 1, 79],
    ],
    [
      [0, 2, 81],
      [2, 2, 76],
    ],
    [
      [0, 3, 75],
      [3, 1, 78],
    ],
    [
      [0, 2, 83],
      [2, 1, 79],
      [3, 1, 76],
    ],
    [
      [0, 2, 79],
      [2, 2, 76],
    ],
    [
      [0, 1, 74],
      [1, 1, 79],
      [2, 2, 83],
    ],
    [
      [0, 2, 81],
      [2, 1, 78],
      [3, 1, 74],
    ],
    [
      [0, 2, 76],
      [2, 1, 79],
      [3, 1, 83],
    ],
    [
      [0, 3, 81],
      [3, 1, 79],
    ],
    [
      [0, 2, 78],
      [2, 1, 75],
      [3, 1, 78],
    ],
    [[0, 4, 76]],
  ];
  for (let b = 0; b < bars; b++) {
    const T = b * bar,
      { tri, root } = C[prog[b]],
      late = b >= 8;
    // Whistle over cello and guitar; an answering horn joins for the second pass.
    tone(s, { t: T, dur: bar, freq: mtof(root), vol: 0.18, voices: 1, wave: 'sin', attack: 0.2, release: 0.36 });
    strings(s, T, bar, [tri[0], tri[2], tri[1] + 12], late ? 0.064 : 0.039);
    const response = [0, 2, 1, 0];
    if (b % 2 || late)
      response.forEach((index, step) => {
        const offset = 1.5 + step * 0.5;
        horn(s, T + beat * offset, beat * (step === 3 ? 0.8 : 0.36), tri[index] + 12, 0.099, 0.39);
      });
    // Alternate thumb and treble strings. A second player strums the
    // upbeats from the right, reversing the stroke on the fourth beat.
    const [first, third, fifth] = tri;
    const pick = [first, fifth + 12, third + 12, fifth + 12, fifth, third + 12, first + 12, fifth + 12];
    for (const [i, note] of pick.entries()) pluck(s, T + (i * beat) / 2, 0.63, note, i % 2 ? 0.124 : 0.16, -0.46, true);
    if (b >= 2) {
      for (const offset of [1.5, 3.5]) {
        const voicing = offset < 2 ? tri : tri.toReversed();
        for (const [i, note] of voicing.entries()) pluck(s, T + offset * beat + 0.013 * i, 0.3, note + 12, late ? 0.106 : 0.079, 0.58, true);
      }
    }
    // Let a lower solo string pick up the whistle's final phrase.
    for (const [bt, d, m] of mel[b]) {
      flute(s, T + bt * beat, d * beat * 0.98, m, late ? 0.129 : 0.192, 0.2);
      if (b >= 12) strings(s, T + bt * beat, d * beat, [m - 12], 0.109);
    }
    if (b >= 2) campaignPulse(s, T, beat, root, tri, b, true);
    if (b >= 4) campaignBrass(s, T, beat, mel[b], late ? 0.118 : 0.082);
    // percussion: deep toms and brush
    taiko(s, T, 0.45, 48);
    if (b % 2) taiko(s, T + beat * 2, 0.4, 56);
    if (late) {
      noiseHit(s, { t: T + beat, dur: 0.22, vol: 0.12, hp: 0.4, lpHz: 6000, shape: 1.6 });
      noiseHit(s, { t: T + beat * 3, dur: 0.22, vol: 0.12, hp: 0.4, lpHz: 6000, shape: 1.6 });
    } else for (const q of [1, 3]) hat(s, T + q * beat, 0.07, q === 1 ? -0.3 : 0.3);
    if (b === 7 || b === 15) for (let r = 0; r < 4; r++) taiko(s, T + beat * 3 + (r * beat) / 4, 0.25 + r * 0.1, 50 + r * 3);
  }
  reverb(s, 0.23, 1.0);
  finish(s, 'wasteland.wav', 1.4);
}

// ---------------- Mist: 132 BPM, F major, 16 bars, a resolute advance through the mist ----------------
function mist() {
  seed = 13205;
  const bpm = 132,
    beat = 60 / bpm,
    bar = beat * 4,
    bars = 16;
  const s = new Song(bar * bars);
  const C = {
    F: { tri: [53, 57, 60, 64], root: 29 },
    Am: { tri: [57, 60, 64, 67], root: 33 },
    Dm: { tri: [50, 53, 57, 60], root: 26 },
    G: { tri: [55, 59, 62, 69], root: 31 },
    Em: { tri: [52, 55, 59, 62], root: 40 },
  };
  const prog = ['F', 'Am', 'Dm', 'G', 'F', 'Am', 'Dm', 'Em', 'F', 'Am', 'Dm', 'G', 'Dm', 'Em', 'F', 'F'];
  const mel = [
    [
      [0.5, 1, 77],
      [2, 2, 81],
    ],
    [
      [0.5, 1, 76],
      [2, 2, 72],
    ],
    [
      [0.5, 1, 74],
      [2, 2, 77],
    ],
    [
      [0.5, 1, 79],
      [2, 2, 83],
    ],
    [
      [0.5, 1, 84],
      [2, 2, 81],
    ],
    [
      [0.5, 1, 81],
      [2, 2, 76],
    ],
    [
      [0.5, 1, 77],
      [2, 1, 74],
      [3, 1, 69],
    ],
    [
      [0.5, 1, 79],
      [2, 2, 76],
    ],
    [
      [0, 1, 81],
      [1, 1, 84],
      [2, 2, 88],
    ],
    [
      [0, 1, 83],
      [1, 1, 81],
      [2, 2, 76],
    ],
    [
      [0, 1, 77],
      [1, 1, 81],
      [2, 2, 86],
    ],
    [
      [0, 2, 83],
      [2, 2, 79],
    ],
    [
      [0.5, 1, 81],
      [2, 2, 77],
    ],
    [
      [0.5, 1, 79],
      [2, 2, 83],
    ],
    [
      [0, 2, 84],
      [2, 2, 81],
    ],
    [[0, 4, 77]],
  ];
  for (let b = 0; b < bars; b++) {
    const T = b * bar,
      { tri, root } = C[prog[b]],
      late = b >= 8;
    const quiet = b < 4 || b >= 14;
    strings(s, T, bar, [tri[0], tri[2], tri[1] + 12, tri[3] + 12], quiet ? 0.081 : 0.066);
    // Let the seventh hang over a broken electric-piano chord; distant
    // voices bloom only on the climb and recede before the bell returns.
    for (const [i, note] of [tri[0], tri[2], tri[3] + 12, tri[1] + 12].entries()) {
      keys(s, T + i * beat * 0.5, beat * 3.1, note, quiet ? 0.154 : 0.093, i % 2 ? 0.41 : -0.38);
    }
    if (late && !quiet) choir(s, T - 0.06, bar + 0.12, [tri[1], tri[3]], 0.087);
    // Celesta pickup, then a counter-figure in the second eight.
    chime(s, T - beat / 4, tri[3] + 12, 0.058, 0.46);
    if (late) {
      for (const [k, n] of [2, 1, 0, 1].entries()) {
        horn(s, T + (k + 0.5) * beat, beat * 0.4, tri[n] + 12, 0.086, 0.4);
      }
    }
    tone(s, { t: T, dur: bar, freq: mtof(root), vol: 0.2, voices: 1, wave: 'sin', attack: 0.025, release: 0.16 });
    // Bell melody with an eighth-note echo on the opposite side
    for (const [bt, d, m] of mel[b]) {
      chime(s, T + bt * beat, m, 0.17, -0.27);
      chime(s, T + (bt + 0.5) * beat, m, 0.053, 0.66);
      tone(s, { t: T + bt * beat, dur: d * beat * 0.75, freq: mtof(m), vol: 0.075, pan: -0.2, voices: 2, wave: 'tri', vib: 0.006 });
    }
    if (quiet) {
      kick(s, T, 0.3);
      noiseHit(s, { t: T + beat * 2, dur: 0.39, vol: 0.12, hp: 0.64, lpHz: 5500, shape: 1.3 });
      flute(s, T + beat, beat * 2.8, tri[2] + 12, 0.089, 0.38);
    } else {
      campaignPulse(s, T, beat, root, tri, b);
      campaignBrass(s, T, beat, mel[b], late ? 0.13 : 0.095);
    }
    const order = [0, 2, 1, 2];
    for (let k = 0; k < 16; k += quiet ? 2 : 1)
      tone(s, {
        t: T + (k * beat) / 4,
        dur: beat * 0.16,
        freq: mtof(tri[order[k % 4]] + 12),
        vol: k % 4 ? 0.035 : 0.055,
        pan: k % 2 ? 0.35 : -0.35,
        voices: 2,
        detune: 6,
        attack: 0.005,
        release: 0.045,
        cutoff: 900,
        peak: 1800,
        decay: 0.07,
      });
    if (b % 2 === 0 && !quiet) taiko(s, T, 0.22, 46);
    if (late && b % 2 === 1) taiko(s, T + beat * 2, 0.14, 52);
  }
  reverb(s, 0.26, 1.1);
  finish(s, 'mist.wav', 1.4);
}

// Original rock pair: synthesized distorted power chords and backbeat.
function guitar(s, t, dur, midi, vol, pan, palm = false, bend = 0) {
  const frequency = mtof(midi + 0.04 * rnd()),
    start = Math.round(t * SR);
  const length = Math.floor((dur + 0.045) * SR);
  let phase = 0,
    smooth = 0,
    low = 0;
  for (let i = 0; i < length; i++) {
    const time = i / SR;
    const vibrato = palm ? 0 : 0.006 * Math.sin(2 * Math.PI * 5.75 * time) * Math.min(1, time * 4);
    // Bend up to the written pitch in the first third of a long note.
    const rise = bend ? 2 ** ((-bend * Math.max(0, 1 - (time * 3) / dur) ** 2) / 12) : 1;
    phase += (2 * Math.PI * frequency * rise * (1 + 0.018 * Math.exp(-time * 35) + vibrato)) / SR;
    // Pick attack, gently stretched string partials and a driven cabinet
    // with a low-mid cut to leave space for the bass guitar.
    const string = Math.sin(phase) + 0.54 * Math.sin(phase * 2.001) + 0.37 * Math.sin(phase * 3.003) + 0.32 * Math.sin(phase * 5.012);
    const pick = rnd() * 0.17 * Math.exp(-time * 85);
    const distorted = Math.tanh((string + pick) * (palm ? 2.5 : 3.6));
    smooth += 0.36 * (distorted - smooth);
    low += 0.048 * (smooth - low);
    const decay = palm ? Math.exp(-time * 12) : Math.exp(-time * 1.55);
    const envelope = Math.min(1, time / 0.004) * Math.max(0, Math.min(1, (dur + 0.045 - time) / 0.045));
    s.put(start + i, (smooth - 0.42 * low) * decay * envelope * vol, pan);
  }
}

function tomFill(s, time, beat) {
  for (const [index, f] of [182, 158, 124, 94].entries()) {
    const t = time + (beat * index) / 4;
    const pan = -0.45 + 0.3 * index;
    boom(s, { t, f0: f * 1.38, f1: f, dur: 0.42, vol: 0.36, click: 0.14, pan });
    noiseHit(s, { t, dur: 0.12, vol: 0.22, lpHz: 5200, pan });
  }
}

function rock(blue = false) {
  seed = blue ? 202610242 : 202610241;
  const bpm = blue ? 148 : 160,
    beat = 60 / bpm,
    bar = beat * 4;
  const song = new Song(bar * 16);
  const root = blue ? 40 : 38;
  const progression = blue ? [0, 3, -2, -5, 0, -2, 3, -5] : [0, -2, -4, -5, 0, -4, -2, -5];
  // Blaze: two guitarists. The lower part holds back on the long note,
  // then follows the lead in thirds, resolving to octaves on the dominant.
  const harmony = [
    [69, 74, 76, 77],
    [76, 77, 76, 74],
    [70, 76, 79, 77],
    [73, 76, 77, 81],
    [81, 77, 74, 69],
    [74, 79, 77, 74],
    [72, 76, 79, 76],
    [76, 76, 73, 61],
  ];
  // Keep the opening hooks. Carry the second phrase into the dominant,
  // then open the register in the reprise over ringing chords.
  const melody = blue
    ? [
        [76, 79, 83, 81],
        [79, 76, 74, 71],
        [74, 78, 81, 78],
        [75, 78, 83, 81],
        [79, 76, 79, 83],
        [81, 78, 74, 78],
        [79, 83, 86, 83],
        [78, 75, 71, 75],
      ]
    : [
        [74, 77, 79, 81],
        [84, 81, 79, 77],
        [77, 79, 82, 81],
        [76, 79, 81, 85],
        [86, 81, 77, 74],
        [77, 82, 81, 77],
        [76, 79, 84, 79],
        [81, 79, 76, 73],
      ];
  for (let b = 0; b < 16; b++) {
    const time = b * bar,
      bass = root + progression[b % progression.length],
      chorus = b >= 8;
    const phrase = melody[b % melody.length];
    const third = bass === root ? 3 : 4;
    const bridge = b === 6 || b === 7;
    // Blue Thunder: a mid-register piano answers the syncopated hook. Expose
    // the keys in half-time and keep them underneath the returning riff.
    if (blue) {
      for (const [i, interval] of [7, 12, 12 + third, 19].entries()) {
        const delay = [0.5, 1.25, 2.25, 2.75][i];
        keys(song, time + delay * beat, 1.5 * beat, bass + 12 + interval, bridge ? 0.201 : 0.113, i % 2 ? 0.45 : -0.42);
      }
    } else if (bridge) {
      horn(song, time, beat * 2.8, bass + 19, 0.168, 0.47);
      horn(song, time + beat * 2.5, beat * 1.35, bass + 24 + third, 0.138, -0.44);
    }
    if (chorus) {
      strings(song, time, bar, [bass + 19, bass + 24, bass + 24 + third], 0.075);
      for (const step of [0, 2]) horn(song, time + beat * step, beat * 1.5, phrase[step] - 12, 0.108, blue ? 0.25 : -0.25);
    }
    // Two takes at the stereo edges, with a tiny offset and different tuning.
    const strums = bridge ? [0, 6] : chorus ? [0, 3, 4, 6] : [0, 1, 2, 3, 4, 5, 6, 7];
    for (let step = 0; step < 8; step++) {
      const open = chorus && (step === 0 || step === 4);
      const length = open ? 1.36 * beat : step === 6 ? beat * 0.8 : beat * 0.31;
      const palm = !open && step !== 0 && step !== 6;
      if (strums.includes(step))
        for (const [pan, delay] of [
          [-0.7, 0],
          [0.7, 0.007],
        ]) {
          for (const [i, note] of [bass + 12, bass + 19, bass + 24].entries()) guitar(song, time + (step * beat) / 2 + delay + i * 0.003, length, note, 0.15, pan, palm);
        }
      const pulse = step === 5 ? bass + 7 : step === 7 && b % 2 === 1 ? bass + 12 : bass;
      tone(song, { t: time + (step * beat) / 2, dur: beat * 0.4, freq: mtof(pulse), vol: 0.26, voices: 1, wave: 'tri', attack: 0.006, release: 0.035, cutoff: 900 });
      hat(song, time + (step * beat) / 2, step % 2 ? 0.085 : 0.055, step % 2 ? 0.25 : -0.25);
    }
    for (const q of bridge ? [0, 2.75] : blue ? [0, 1.5, 2.5] : [0, 1.75, 2, 3.5]) kick(song, time + q * beat, 0.57);
    for (const q of bridge ? [2] : [1, 3]) snare(song, time + q * beat, 0.46);
    if (b % 4 === 0) crash(song, time, 0.17);
    const steps = blue ? [0, 0.75, 1.5, 3] : chorus ? [0, 1.5, 2, 2.75] : [0, 1, 2, 3];
    for (const [n, pitch] of phrase.entries()) {
      const drop = b === 15 && n > 1 ? 12 : 0;
      const note = pitch - drop;
      const t = time + steps[n] * beat;
      const length = (steps[n + 1] ?? 4) - steps[n];
      const bend = length >= 1.5 || (b % 4 === 3 && n === 3) ? 2 : 0;
      guitar(song, t, beat * length * 0.92, note, chorus ? 0.2 : 0.18, blue ? -0.21 : 0.28, false, bend);
      if (chorus && !blue) {
        guitar(song, t + 0.017, beat * length * 0.81, harmony[b % 8][n] - drop, 0.133, -0.38);
      } else {
        guitar(song, t + beat * 0.75, beat * 0.4, note, blue ? 0.065 : 0.043, blue ? 0.55 : -0.55);
      }
    }
    if (b % 4 === 3) tomFill(song, time + 3 * beat, beat);
  }
  reverb(song, 0.16, 0.68);
  finish(song, blue ? 'rock-blue.wav' : 'rock-red.wav', 1.45);
}

// Night Patrol: 132 BPM rock, with the original D-minor motif on low guitar.
function nightPatrol() {
  seed = 37184;
  const beat = 60 / 132;
  const phrases = [
    [
      [0.5, 50, 0.65],
      [2, 53, 0.8],
    ],
    [
      [1, 48, 1],
      [3, 45, 0.45],
    ],
    [
      [0, 46, 0.55],
      [2.5, 50, 0.8],
    ],
    [[0.5, 49, 1.15]],
    [
      [0.5, 50, 0.65],
      [2, 57, 0.8],
    ],
    [
      [1, 55, 0.95],
      [3, 52, 0.45],
    ],
    [
      [0, 53, 0.55],
      [2.5, 46, 0.8],
    ],
    [
      [0.5, 45, 1.15],
      [2.5, 49, 0.5],
    ],
  ];
  const roots = [38, 36, 34, 33, 38, 36, 34, 33];
  const song = new Song(phrases.length * 8 * beat);
  for (let bar = 0; bar < phrases.length * 2; bar++) {
    const time = bar * 4 * beat;
    const index = bar % phrases.length;
    const root = roots[index];
    const open = bar >= phrases.length;
    const breakBar = bar === 6 || bar === 7;
    const third = root === 38 ? 3 : 4;
    // Glassy offbeat arpeggio with a slow panning answer over the riff.
    const voicing = [root + 24, root + 31, root + 24 + third];
    for (const [step, note] of [0, 1, 2, 1].entries()) {
      chime(song, time + (step + 0.75) * beat, voicing[note] + 12, open ? 0.066 : 0.102, step < 2 ? -0.52 : 0.52);
    }
    if (bar >= 4) strings(song, time, 4 * beat, voicing, open ? 0.069 : 0.045);
    // Electric piano moves inward from both sides, answering the low
    // motif. For two bars the riff passes entirely to the keyboard.
    for (const [i, interval] of [12 + third, 7, 12].entries()) {
      keys(song, time + (2.25 + i * 0.5) * beat, 1.85 * beat, root + 24 + interval, open ? 0.095 : 0.15, 0.55 - i * 0.48);
    }
    for (const [step, note, duration] of phrases[index]) {
      if (breakBar) keys(song, time + step * beat, (duration + 1) * beat, note + 12, 0.31, 0.08);
      else guitar(song, time + step * beat, duration * beat, note, 0.34, -0.12);
      if (open) guitar(song, time + step * beat + 0.012, duration * beat, note + 12, 0.16, 0.22, false, duration >= 0.8 ? 1 : 0);
    }
    for (let step = 0; step < 8; step++) {
      const t = time + (step * beat) / 2;
      const bass = step === 5 ? root + 7 : root;
      tone(song, { t, dur: 0.37 * beat, freq: mtof(bass), wave: 'tri', voices: 1, vol: 0.29, attack: 0.006, release: 0.06, cutoff: 750 });
      hat(song, t, step % 2 ? 0.09 : 0.055, 0.24);
    }
    for (const step of breakBar ? [] : open ? [0, 2] : [0, 0.75, 2, 3.25]) {
      for (const interval of [0, 7, 12]) {
        guitar(song, time + step * beat, beat * (open ? 1.65 : 0.23), root + 12 + interval, 0.14, -0.68, !open);
        guitar(song, time + step * beat + 0.009, beat * (open ? 1.6 : 0.22), root + 12 + interval, 0.14, 0.68, !open);
      }
    }
    for (const step of breakBar ? [0] : [0, 1.75, 2.5]) kick(song, time + step * beat, 0.55);
    for (const step of breakBar ? [2] : [1, 3]) snare(song, time + step * beat, breakBar ? 0.23 : 0.42);
    if (bar === 8) crash(song, time, 0.18);
    if (index === phrases.length - 1) {
      riser(song, time + 2 * beat, beat * 2, 0.09);
      tomFill(song, time + 3 * beat, beat);
    }
  }
  reverb(song, 0.18, 0.76);
  finish(song, 'night-patrol.wav', 1.6);
}

// Wave Signal: a 6/8 brass march at 108 dotted-quarter notes per minute.
function waveSignal() {
  seed = 371108;
  const eighth = 60 / 108 / 3;
  const phrases = [
    [67, 71, 74],
    [69, 71],
    [67, 64, 67],
    [66, 62],
    [67, 71, 76],
    [74, 71],
    [72, 69, 67],
    [66, 69],
    [71, 74, 79],
    [76, 74],
    [71, 67, 69],
    [66, 62],
    [67, 71, 74],
    [76, 74],
    [72, 69, 67],
    [66, 62],
  ];
  const roots = [43, 47, 48, 38, 43, 52, 48, 38];
  const song = new Song(phrases.length * 6 * eighth);
  for (const [bar, phrase] of phrases.entries()) {
    const time = bar * 6 * eighth;
    const root = roots[bar % roots.length];
    const third = root === 47 || root === 52 ? 3 : 4;
    strings(song, time, 6 * eighth, [root + 7, root + 12, root + 12 + third], bar >= 8 ? 0.073 : 0.041);
    // A three-against-two harp at each turnaround, then ringing voices
    // and chimes over the return of the six-eighth-note figure.
    const turnaround = bar % 4 === 3;
    const harp = turnaround ? [0, third, 7] : [0, 7, 12, third, 7, 12];
    for (const [i, interval] of harp.entries()) {
      pluck(song, time + (turnaround ? 2 : 1) * i * eighth, 0.5, root + 24 + interval, turnaround ? 0.155 : 0.094, i % 2 ? 0.52 : -0.47);
    }
    if (bar >= 8) {
      for (const [step, note] of phrase.entries()) chime(song, time + step * eighth, note + 12, 0.089, 0.42);
      if (bar >= 12) choir(song, time, 6 * eighth, [root + 12, root + 12 + third, root + 19], 0.073);
    }
    // Brass upbeats answer from the right, with the woodwind-like upper line
    // travelling in the opposite direction in the second half of the bar.
    for (const step of [1, 4]) horn(song, time + eighth * step, eighth * 0.68, root + 12 + third, 0.088, 0.55);
    for (const [index, note] of phrase.toReversed().entries()) {
      flute(song, time + (index + 3) * eighth, (index === phrase.length - 1 ? 3 - index : 1) * eighth, note + 12, 0.134, -0.43);
    }
    if (bar % 4 === 0) crash(song, time, 0.094);
    const call = phrase.map((note, step) => [step, 0.86, note]);
    campaignBrass(song, time, eighth, call, bar >= 8 ? 0.16 : 0.13);
    const response = [
      [3, 1.75, phrase.at(-1) - 12],
      [5, 0.75, phrase[0] - 12],
    ];
    campaignBrass(song, time, eighth, response, 0.095);
    for (const step of [0, 2, 3, 5]) {
      const midi = step < 3 ? root - 12 : root - 5;
      tone(song, {
        t: time + step * eighth,
        dur: eighth * (step % 3 === 0 ? 1.5 : 0.62),
        freq: mtof(midi),
        wave: 'tri',
        voices: 2,
        vol: 0.23,
        attack: 0.012,
        release: 0.045,
        cutoff: 850,
        peak: 1000,
      });
    }
    kick(song, time, 0.33);
    snare(song, time + 2 * eighth, 0.12);
    snare(song, time + 3 * eighth, 0.31);
    snare(song, time + 5 * eighth, 0.16);
    if (bar % 4 === 3) snare(song, time + 5.5 * eighth, 0.19);
  }
  reverb(song, 0.21, 0.84);
  finish(song, 'wave-signal.wav', 1.12);
}

const renderers = {
  battle,
  frontier,
  dawn,
  drive,
  wasteland,
  mist,
  'rock-red': () => rock(false),
  'rock-blue': () => rock(true),
  'night-patrol': nightPatrol,
  'wave-signal': waveSignal,
};
const requested = new Set(process.argv.slice(2));
for (const name of requested) if (!Object.hasOwn(renderers, name)) throw new Error(`Unknown theme: ${name}`);
for (const [name, render] of Object.entries(renderers)) if (requested.size === 0 || requested.has(name)) render();
