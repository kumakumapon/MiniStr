// Run in an output directory: node /path/to/scripts/generate-music-arrange1.mjs [battle frontier ...].
// Each arrangement uses an independent seed. Running without arguments
// renders all ten WAVs. See public/assets/arrange1/*-theme.md for Vorbis export levels.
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
    scoop = 0,
    damp = 0,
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
  const increments = ph.map((_, v) => {
    const cents = voices === 1 ? 0 : (v / (voices - 1) - 0.5) * 2 * detune;
    return (freq / SR) * 2 ** (cents / 1200);
  });
  let lo = 0,
    bp = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / SR;
    const vf = 1 - (scoop ? scoop * Math.exp(-tt * 55) : 0) + (vib ? vib * Math.sin(2 * Math.PI * vibRate * tt) * Math.min(1, tt / 0.4) : 0);
    let x = 0;
    for (let v = 0; v < voices; v++) {
      const dt = vf * increments[v];
      ph[v] = (ph[v] + dt) % 1;
      if (wave === 'tri') x += 4 * Math.abs(ph[v] - 0.5) - 1;
      else if (wave === 'sin') x += Math.sin(2 * Math.PI * ph[v]);
      else {
        const saw = 2 * ph[v] - 1 - blep(ph[v], dt);
        // Anchor the brass on the centre voice. Quieter detuned players
        // can swell around it without cancelling the short pickup notes.
        if (wave !== 'horn') x += saw;
        else if (v === 1) x += 0.84 * saw - 0.17 * Math.sin(2 * Math.PI * ph[v]);
        else x += 0.31 * saw;
      }
    }
    if (wave !== 'horn') x /= Math.sqrt(voices);
    const fc = Math.min(SR / 6, cutoff + peak * Math.exp(-tt / decay));
    const g = 2 * Math.sin((Math.PI * fc) / SR);
    lo += g * bp;
    const hi = x - lo - (1 - res) * 1.6 * bp;
    bp += g * hi;
    let env = Math.min(1, tt / attack) * (damp ? Math.exp(-tt * damp) : 1);
    if (tt > dur) env *= Math.max(0, 1 - (tt - dur) / release);
    s.put(start + i, lo * env * vol, pan);
  }
}
// A short pick transient, then a stable fundamental with enough octave
// content to carry the bass line on small speakers.
function bassNote(s, t, dur, note, vol) {
  const step = (2 * Math.PI * mtof(note)) / SR;
  const start = Math.round(t * SR);
  const release = 0.036;
  for (let i = 0; i < (dur + release) * SR; i++) {
    const u = i / SR;
    const phase = step * (i + 17 * (1 - Math.exp(-u * 40)));
    const edge = Math.exp(-u * 14);
    const string = Math.sin(phase) + 0.43 * Math.sin(2 * phase) + (0.13 + 0.32 * edge) * Math.sin(3 * phase) + 0.12 * edge * Math.sin(5 * phase);
    const env = Math.min(1, u / 0.004, (dur + release - u) / release) * Math.exp(-u * 1.6);
    s.put(start + i, Math.tanh(1.3 * string) * env * vol, 0);
  }
}

// Damped membrane with a fast pitch drop and a quieter, inharmonic rim.
function drum(s, t, vol, pitch, decay, drop, pan = 0) {
  const start = Math.round(t * SR);
  let phase = 0;
  for (let i = 0; i < decay * SR; i++) {
    const u = i / SR;
    phase += (2 * Math.PI * (pitch + drop * Math.exp(-u * 42))) / SR;
    const head = Math.sin(phase) + 0.24 * Math.sin(1.58 * phase) * Math.exp(-u * 16) + 0.16 * Math.sin(2 * phase);
    const env = Math.min(1, u * 1000) * Math.exp((-6 * u) / decay);
    s.put(start + i, vol * env * (head + 0.19 * rnd() * Math.exp(-u * 185)), pan);
  }
}

// Difference of two low-pass filters. A second, slower decay gives
// the cymbals some wash without a constant layer of white noise.
function shimmer(s, t, vol, dur, pan, low, high) {
  const start = Math.round(t * SR);
  const a = 1 - Math.exp((-2 * Math.PI * low) / SR);
  const b = 1 - Math.exp((-2 * Math.PI * high) / SR);
  let dark = 0,
    bright = 0;
  for (let i = 0; i < dur * SR; i++) {
    const u = i / SR;
    const x = rnd();
    dark += a * (x - dark);
    bright += b * (x - bright);
    const env = Math.min(1, u * 1200) * (0.65 * Math.exp((-10 * u) / dur) + 0.35 * Math.exp((-4 * u) / dur));
    s.put(start + i, (bright - dark) * env * vol, pan);
  }
}

function kick(s, t, v = 0.85) {
  drum(s, t, v, 50, 0.44, 142);
  shimmer(s, t, 0.52 * v, 0.04, 0, 1500, 6500);
}
function taiko(s, t, v = 0.8, f = 70, pan = 0) {
  drum(s, t, v, f, 0.79, f * 0.65, pan);
  drum(s, t + 0.009, v * 0.26, f * 1.47, 0.56, f * 0.4, -pan);
  shimmer(s, t, 0.47 * v, 0.12, pan, 380, 3400);
}
function snare(s, t, v = 0.48) {
  drum(s, t, v * 0.83, 184, 0.25, 95, -0.045);
  shimmer(s, t, 1.48 * v, 0.31, 0.07, 1000, 11000);
  shimmer(s, t + 0.012, 0.65 * v, 0.19, -0.17, 680, 5200);
}
function hat(s, t, v = 0.1, pan = 0.3, open = false) {
  shimmer(s, t, v * 2.5, open ? 0.39 : 0.094, pan, 5100, 15000);
}
function crash(s, t, v = 0.25) {
  shimmer(s, t, 1.25 * v, 2.15, -0.55, 3400, 13500);
  shimmer(s, t + 0.013, 0.95 * v, 1.88, 0.48, 4100, 14600);
}

// Descending toms, played across the kit into the next downbeat.
function fill(s, t, beat, v) {
  for (const [step, pitch, pan] of [
    [0, 165, -0.38],
    [0.25, 138, -0.14],
    [0.5, 116, 0.23],
    [0.75, 87, 0.5],
  ]) {
    drum(s, t + step * beat, v * (0.78 + step * 0.4), pitch, 0.41, 54, pan);
  }
}

function reverb(s, wet, size = 1) {
  // Process the loop twice and keep the second pass so the tail wraps seamlessly.
  const N = s.N;
  const out = [new Float32Array(N), new Float32Array(N)];
  [s.L, s.R].forEach((src, ch) => {
    const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((d) => Math.round((d + ch * 23) * size));
    const aps = [225, 556, 441].map((d) => d + ch * 11);
    const fb = 0.86,
      damp = 0.35;
    const cbuf = combs.map((d) => new Float32Array(d)),
      cpos = combs.map(() => 0),
      clp = combs.map(() => 0);
    const abuf = aps.map((d) => new Float32Array(d)),
      apos = aps.map(() => 0);
    // Keep sub-bass and kick fundamentals out of the room.
    let bass = 0;
    for (let pass = 0; pass < (s.loop ? 2 : 1); pass++)
      for (let i = 0; i < N; i++) {
        const x = src[i];
        bass += 0.024 * (x - bass);
        let y = 0;
        for (let c = 0; c < combs.length; c++) {
          const b = cbuf[c],
            p = cpos[c],
            v = b[p];
          clp[c] = v * (1 - damp) + clp[c] * damp;
          b[p] = (x - bass) * 0.3 + clp[c] * fb;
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
        if (!s.loop || pass === 1) out[ch][i] = x * (1 - wet) + y * wet * 0.35;
      }
  });
  s.L = out[0];
  s.R = out[1];
}
function finish(s, name, drive = 1.6) {
  if (s.loop) fadeLoopEdge(s);
  let peak = 0;
  for (let i = 0; i < s.N; i++) {
    s.L[i] = Math.tanh(s.L[i] * drive);
    s.R[i] = Math.tanh(s.R[i] * drive);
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
  // Sustained strings bridge all four visual phases, with overlapping 280ms
  // releases rather than dropping out between the short brass/percussion hits.
  for (const [t, dur, chord] of [
    [0, 1.4, [50, 53, 57]],
    [1.3, 1.3, [49, 52, 57]],
    [2.5, 0.7, [50, 53, 57]],
  ]) {
    for (const pan of [-0.55, 0.55])
      for (const note of chord)
        tone(s, {
          t,
          dur,
          freq: mtof(note + 12),
          vol: 0.055,
          pan,
          wave: 'tri',
          voices: 3,
          detune: 6,
          attack: 0.12,
          release: 0.28,
          cutoff: 2100,
          res: 0.08,
        });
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
    for (const [octave, pan, vol] of [
      [0, 0.18, 0.15],
      [-12, -0.22, 0.11],
    ])
      tone(s, {
        t: start * beat,
        dur: length * beat * 0.98,
        freq: mtof(note + octave),
        vol,
        pan,
        scoop: 0.025,
        vib: 0.003,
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
  kick(s, 0, 0.64);
  for (const q of [2, 3, 5, 6]) taiko(s, q * beat, 0.34, q === 3 || q === 6 ? 66 : 90);
  for (const q of [1, 4]) snare(s, q * beat, 0.29);
  // A low octave reply under the ascending brass, then the whole section in unison.
  for (const [q, note] of [
    [0, 38],
    [1.5, 45],
    [3, 41],
    [4, 33],
    [5.5, 40],
    [6, 37],
    [7, 38],
  ]) {
    bassNote(s, q * beat, q === 7 ? 0.5 : 0.15, note, 0.18);
    tone(s, {
      t: q * beat,
      dur: q === 7 ? 0.48 : 0.13,
      freq: mtof(note + 12),
      vol: 0.08,
      pan: 0.28,
      attack: 0.015,
      release: 0.1,
      cutoff: 820,
      peak: 1900,
      decay: 0.08,
      scoop: 0.025,
    });
  }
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
  kick(s, 7 * beat, 0.52);
  crash(s, 7 * beat, 0.17);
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
  seed = 144;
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
  // A brass answer in the gaps between the long notes.
  const answers = [
    [],
    [57, 60, 62],
    [],
    [55, 60, 64],
    [],
    [58, 62, 65],
    [62, 65, 70],
    [64, 61, 57],
    [69, 65, 62],
    [65, 62, 58],
    [],
    [60, 64, 67],
    [70, 74, 77],
    [],
    [67, 72, 76],
    [76, 73, 69],
  ];
  for (let b = 0; b < bars; b++) {
    const T = b * bar,
      ch = prog[b],
      root = ROOT[ch],
      late = b >= 8,
      swell = late ? 1.2 : 1;
    const tri = TRI[ch];
    const cadence = b % 8 === 7;
    // A single horn section carries the dotted theme. Let the upper parts
    // breathe between phrases, especially before the return to D minor.
    for (const [bt, d, m] of mel[b]) {
      const t = T + bt * beat;
      const accent = bt === 0 ? 1.08 : d <= 0.5 ? 0.86 : 1;
      horn(s, t, d * beat * 0.87, m - 12, 0.174 * accent, -0.18);
      horn(s, t + 0.008, d * beat * 0.86, m, 0.118 * accent, 0.17);
    }
    for (const [i, note] of answers[b].entries()) {
      const t = T + (cadence ? 0.5 + i * 0.5 : 2.5 + i * 0.5) * beat;
      horn(s, t, beat * (i === 2 ? 0.42 : 0.28), note, late ? 0.115 : 0.096, 0.48);
    }
    for (const [i, m] of tri.entries()) {
      tone(s, {
        t: T,
        dur: bar * 0.96,
        freq: mtof(m + (i === 0 ? 12 : 0)),
        vol: 0.042 * swell,
        pan: i === 1 ? -0.68 : 0.62,
        detune: 8,
        attack: 0.17,
        release: 0.22,
        cutoff: 1350,
        res: 0.1,
        vib: 0.002,
      });
    }
    for (const q of late ? [0, 1.5, 2.5] : [0, 2]) {
      for (const m of tri) horn(s, T + q * beat, beat * 0.28, m, 0.064, -0.34);
    }
    // Low strings bow a 3+3+2 figure. The third follows the chord quality.
    const third = tri[1] - tri[0];
    const pat = [0, 7, 12, 0, 7, 12, third + 12, 7];
    for (let k = 0; k < (cadence ? 12 : 16); k++) {
      const strong = [0, 3, 6].includes(k % 8);
      const t = T + (k * beat) / 4;
      tone(s, {
        t,
        dur: beat * (strong ? 0.19 : 0.13),
        freq: mtof(root + 12 + pat[k % 8]),
        vol: strong ? 0.112 : 0.069,
        pan: k % 2 ? 0.42 : -0.42,
        attack: 0.007,
        release: 0.046,
        cutoff: 680,
        peak: 2500,
        decay: 0.052,
        res: 0.13,
        damp: 3,
      });
      if (late && strong) pluck(s, t, root + 24 + pat[k % 8], 0.053, 0.6);
    }
    for (const q of [0, 1, 1.5, 2, 2.75, 3.5]) {
      if (cadence && q > 2) break;
      bassNote(s, T + q * beat, (q === 0 ? 0.84 : 0.39) * beat, root + (q === 1 || q === 2.75 ? 7 : q === 3.5 ? 12 : 0), q % 2 === 0 ? 0.33 : 0.23);
    }
    taiko(s, T, 0.72, 61);
    kick(s, T + beat * 2, 0.58);
    kick(s, T + beat * 1.5, 0.36);
    if (late && !cadence) kick(s, T + beat * 2.75, 0.44);
    for (const q of [1, 3]) {
      snare(s, T + beat * q - 0.017, 0.13);
      snare(s, T + beat * q, 0.42);
    }
    for (const q of [0.75, 0.875, 2.75, 2.875]) snare(s, T + beat * q, 0.09);
    for (let h = 0; h < 8; h++) hat(s, T + (h * beat) / 2, h % 2 ? 0.084 : 0.055, 0.35, late && h === 3);
    if (b % 4 === 0) crash(s, T, b === 8 ? 0.23 : 0.145);
    if (cadence) {
      fill(s, T + beat * 3, beat, 0.48);
      for (let r = 1; r < 8; r++) snare(s, T + beat * (3 + r / 8), 0.095 + r * 0.027);
    }
  }
  reverb(s, 0.23);
  finish(s, 'frontier.wav', 1.46);
}

function horn(s, t, dur, note, vol, pan) {
  // Slight lip scoop and a bright attack that settles into a round vowel.
  tone(s, {
    t,
    dur,
    freq: mtof(note),
    vol,
    pan,
    voices: 3,
    detune: 6,
    wave: 'horn',
    attack: 0.018,
    release: 0.094,
    cutoff: note >= 76 ? 1520 : 1000,
    peak: 2420,
    decay: 0.13,
    res: 0.105,
    vib: 0.004,
    vibRate: 5.2 + 0.32 * rnd(),
    scoop: 0.024,
  });
}

// A picked string with a short upper partial and a longer, softer body.
function pluck(s, t, note, vol, pan) {
  tone(s, { t, dur: 0.32, freq: mtof(note), vol, pan, wave: 'tri', voices: 1, attack: 0.003, release: 0.32, damp: 4.9, cutoff: 2400, peak: 2400, decay: 0.1 });
  tone(s, { t, dur: 0.12, freq: mtof(note + 12), vol: vol * 0.39, pan, voices: 2, attack: 0.002, release: 0.16, damp: 13, cutoff: 1000, peak: 3700, decay: 0.043 });
}

const riser = (s, t, dur, vol) => {
  const n = Math.floor(dur * SR),
    start = Math.round(t * SR);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const x = rnd();
    const h = x - prev * 0.85;
    prev = x;
    s.put(start + i, h * vol * Math.pow(i / n, 2.2) * Math.min(1, (n - i) / (0.012 * SR)), (i / n - 0.5) * 0.6);
  }
};

// Strings spread across the stage. Keep the middle clear for the melody.
function strings(s, t, dur, tri, vol) {
  for (const [i, note] of tri.entries()) {
    for (const side of [-1, 1]) {
      tone(s, {
        t: t + 0.016 * i,
        dur: dur * 0.93,
        freq: mtof(note + (side > 0 ? 12 : 0)),
        vol,
        pan: side * (0.72 - i * 0.09),
        detune: 9 + side * 2,
        voices: 3,
        attack: 0.16,
        release: 0.23,
        cutoff: 1360,
        res: 0.09,
        vib: 0.0023,
        vibRate: 4.8 + 0.3 * rnd(),
      });
    }
  }
}

// The two lines can trade the foreground without transposing the theme.
function brassOctaves(s, T, beat, melody, vol) {
  for (const [bt, d, m] of melody) {
    const t = T + bt * beat;
    horn(s, t, d * beat * 0.88, m - 12, vol, -0.19);
    horn(s, t + 0.009, d * beat * 0.85, m, vol * 0.69, 0.18);
  }
}

// ---------------- Dawn: 136 BPM, D major, 16 bars, triumphant brass and strings ----------------
function dawn() {
  seed = 136;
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
  // A rising inner line moves against the sustained top note.
  const answer = [
    [],
    [57, 61, 64],
    [],
    [55, 59, 62],
    [],
    [61, 64, 69],
    [],
    [64, 66, 69],
    [57, 62, 66],
    [57, 61, 64],
    [59, 62, 66],
    [55, 59, 62],
    [55, 59, 64],
    [59, 62, 67],
    [57, 61, 64],
    [64, 69, 73],
  ];
  for (let b = 0; b < bars; b++) {
    const T = b * bar,
      { tri, root } = C[prog[b]],
      late = b >= 8,
      swell = late ? 1.2 : 1;
    strings(s, T, bar, tri, 0.051 * swell);
    brassOctaves(s, T, beat, mel[b], 0.169);
    for (const [i, note] of answer[b].entries()) {
      horn(s, T + beat * (1.5 + i * 0.75), beat * (i === 2 ? 0.85 : 0.47), note, 0.103, 0.49);
    }
    const order = [0, 1, 2, 3, 4, 3, 2, 1];
    for (let k = 0; k < 16; k++) {
      const index = order[k % 8];
      const note = tri[index % 3] + 12 * (1 + Math.floor(index / 3));
      pluck(s, T + (k * beat) / 4, note, (k % 4 === 0 ? 0.126 : 0.084) * swell, k % 2 ? 0.56 : -0.56);
    }
    for (const q of [0, 1.5, 2, 3, 3.5]) {
      bassNote(s, T + q * beat, (q === 0 ? 1.3 : q === 2 ? 0.83 : 0.36) * beat, root + (q === 1.5 || q === 3.5 ? 7 : 0), q % 2 === 0 ? 0.34 : 0.24);
    }
    taiko(s, T, 0.65, 64);
    taiko(s, T + beat * 2, 0.49, 81, 0.2);
    if (late) kick(s, T + beat * 1.5, 0.44);
    for (const q of [1, 3]) {
      snare(s, T + beat * q - 0.021, 0.116);
      snare(s, T + beat * q, 0.37);
      if (late || q === 3) snare(s, T + beat * (q + 0.75), 0.118);
    }
    if (b % 4 === 0) crash(s, T, 0.17);
    if (b % 8 === 7) {
      for (let k = 1; k < 8; k++) snare(s, T + beat * (3 + k / 8), 0.11 + k * 0.029);
      taiko(s, T + beat * 3.5, 0.44, 72);
    }
  }
  reverb(s, 0.245, 1.07);
  finish(s, 'dawn.wav', 1.39);
}

// ---------------- Drive: 156 BPM, A minor, 16 bars, charging synth and brass ----------------
function drive() {
  seed = 156;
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
      late = b >= 8;
    // Break the four-on-the-floor pattern for two bars before the reprise.
    const breakbeat = b === 6 || b === 7;
    for (const q of breakbeat ? [0, 2.5] : [0, 1, 2, 3]) kick(s, T + q * beat, 0.77);
    for (const q of [1, 3]) {
      snare(s, T + q * beat, 0.38);
      shimmer(s, T + q * beat + 0.019, 0.31, 0.21, -0.45, 840, 6300);
    }
    for (let k = 0; k < 16; k++) {
      const t = T + (k * beat) / 4;
      if (breakbeat && k % 2) continue;
      const off = k % 4 === 2;
      hat(s, t, off ? 0.1 : 0.046, k % 2 ? -0.3 : 0.38, off);
      const offset = k % 8 === 6 ? 12 : k % 4 === 3 ? 7 : 0;
      const note = root + offset;
      // Leave the first sixteenth to the kick. Push the octave on the offbeat.
      if (k % 4) {
        bassNote(s, t, beat * 0.185, note, off ? 0.29 : 0.24);
        tone(s, { t, dur: beat * 0.15, freq: mtof(note + 12), vol: 0.12, voices: 1, attack: 0.003, release: 0.027, cutoff: 280, peak: 1450, decay: 0.055, res: 0.33 });
      }
      if (off && !breakbeat)
        for (const m of tri) {
          tone(s, {
            t,
            dur: beat * 0.28,
            freq: mtof(m + 12),
            vol: 0.072,
            pan: k % 8 === 2 ? 0.43 : -0.43,
            voices: 5,
            detune: 15,
            attack: 0.006,
            release: 0.075,
            cutoff: 880,
            peak: 3300,
            decay: 0.093,
          });
        }
      const arp = [0, 1, 2, 1, 2, 1, 0, 1];
      pluck(s, t, tri[arp[k % 8]] + 24, late ? 0.082 : 0.062, k % 2 ? 0.56 : -0.56);
    }
    brassOctaves(s, T, beat, lead[b], 0.136);
    // Dotted-eighth echo crosses the lead on the way into the last phrase.
    for (const [bt, d, m] of lead[b]) {
      const t = T + bt * beat;
      tone(s, {
        t,
        dur: d * beat * 0.87,
        freq: mtof(m - 12),
        vol: 0.11,
        pan: 0.12,
        voices: 5,
        detune: 12,
        attack: 0.01,
        release: 0.12,
        cutoff: 1540,
        peak: 3600,
        decay: 0.23,
        vib: 0.003,
      });
      if (late || breakbeat) pluck(s, t + beat * 0.75, m, 0.096, -0.44);
    }
    if (b % 4 === 0) crash(s, T, 0.18);
    if (b % 8 === 7) {
      riser(s, T + beat * 2, beat * 2, 0.079);
      for (let r = 1; r < 8; r++) snare(s, T + beat * (3 + r / 8), 0.107 + r * 0.029);
    }
  }
  reverb(s, 0.17, 0.83);
  finish(s, 'drive.wav', 1.4);
}

// ---------------- Wasteland: 144 BPM, E minor, 16 bars, galloping frontier cavalry ----------------
function wasteland() {
  seed = 1440;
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
    strings(s, T, bar, tri, 0.031);
    // Alternate bass strings under the thumb, with a delayed high answer.
    const pick = [0, 2, 1, 2, 0, 2, 1, 2];
    for (let e = 0; e < 8; e++) {
      const t = T + (e * beat) / 2;
      const note = tri[pick[e]] + (e % 4 === 0 ? 0 : 12);
      pluck(s, t, note, 0.19, -0.4);
      if (e % 2) pluck(s, t + beat * 0.75, note + 12, 0.063, 0.55);
    }
    // Whistle carries the opening. On the high reprise a muted horn
    // doubles it an octave below and the whistle takes a step back.
    for (const [bt, d, m] of mel[b]) {
      const t = T + bt * beat;
      tone(s, {
        t,
        dur: d * beat * 0.92,
        freq: mtof(m),
        vol: late ? 0.115 : 0.153,
        pan: 0.16,
        voices: 1,
        wave: 'sin',
        attack: 0.034,
        release: 0.13,
        cutoff: 3300,
        vib: 0.007,
        vibRate: 5.2,
        scoop: 0.049,
      });
      tone(s, { t, dur: d * beat * 0.91, freq: mtof(m + 12), vol: 0.029, pan: 0.22, voices: 1, wave: 'tri', attack: 0.036, release: 0.14, vib: 0.007, vibRate: 5.2, scoop: 0.049 });
      horn(s, t + 0.012, d * beat * 0.85, m - 12, late ? 0.148 : 0.076, -0.14);
    }
    for (let q = 0; q < 4; q++) {
      const t = T + q * beat;
      bassNote(s, t, beat * 0.4, root + (q % 2 ? 7 : 0), 0.29);
      bassNote(s, t + beat * 0.5, beat * 0.165, root + 12, 0.2);
      bassNote(s, t + beat * 0.75, beat * 0.145, root + 7, 0.146);
      hat(s, t + beat * 0.5, 0.1, 0.38);
      hat(s, t + beat * 0.75, 0.064, -0.27);
      if (q % 2 === 0) taiko(s, t, 0.57, q === 0 ? 62 : 81);
      else snare(s, t, late ? 0.39 : 0.255);
    }
    if (b % 2) taiko(s, T + beat * 3.5, 0.39, 96, 0.25);
    if (b % 8 === 7) fill(s, T + beat * 3, beat, 0.42);
    if (b === 8) crash(s, T, 0.19);
  }
  reverb(s, 0.225, 1.12);
  finish(s, 'wasteland.wav', 1.36);
}

// ---------------- Mist: 132 BPM, F major, 16 bars, a resolute advance through the mist ----------------
function mist() {
  seed = 132;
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
    strings(s, T, bar, tri, late ? 0.045 : 0.034);
    // A glass bell with a slowly fading, inharmonic partial. Alternate the
    // echoes across the field before the brass enters in the second half.
    for (const [bt, d, m] of mel[b]) {
      const t = T + bt * beat;
      for (const [delay, gain, pan] of [
        [0, 1, -0.14],
        [0.75, 0.31, 0.59],
        [1.5, 0.15, -0.63],
      ]) {
        const onset = t + delay * beat;
        tone(s, { t: onset, dur: d * beat * 0.78, freq: mtof(m), vol: 0.172 * gain, pan, wave: 'tri', voices: 1, attack: 0.009, release: 0.64, cutoff: 3000, damp: 1.74 });
        tone(s, { t: onset, dur: 0.16, freq: mtof(m) * 2.012, vol: 0.043 * gain, pan, wave: 'sin', voices: 1, attack: 0.004, release: 0.41, damp: 5.8, cutoff: 4100 });
      }
      horn(s, t + 0.01, d * beat * 0.9, m - 12, late ? 0.147 : 0.065, 0.24);
    }
    for (const q of [0, 1.5, 2.75, 3.5]) {
      const low = root < 29 ? root + 12 : root;
      bassNote(s, T + beat * q, beat * (q === 0 ? 1.25 : q === 1.5 ? 0.98 : 0.4), low + (q === 2.75 ? 7 : 0), q === 0 ? 0.31 : 0.239);
    }
    const order = [0, 2, 1, 3, 2, 3, 1, 2];
    for (let k = 0; k < 16; k++) {
      if (!late && k % 2) continue;
      pluck(s, T + (k * beat) / 4, tri[order[k % 8]] + 12, k % 4 ? 0.077 : 0.108, k % 2 ? 0.46 : -0.48);
    }
    taiko(s, T, 0.54, 67);
    kick(s, T + beat * 2.75, 0.47);
    if (late) kick(s, T + beat * 1.5, 0.39);
    for (const q of late ? [1, 3] : [2]) snare(s, T + beat * q, 0.32);
    for (let k = 0; k < 8; k++) hat(s, T + (k * beat) / 2, k % 2 ? 0.076 : 0.044, 0.29);
    if (b === 7) fill(s, T + beat * 3, beat, 0.38);
    if (b === 8) crash(s, T, 0.16);
  }
  reverb(s, 0.27, 1.19);
  finish(s, 'mist.wav', 1.35);
}

// Distorted strings. Keep the dry pick and the two takes slightly different,
// then roll off the amp's high end and the low rumble after saturation.
function guitar(s, t, dur, midi, vol, pan, palm = false, lead = false) {
  const frequency = mtof(midi) * (1 + pan * 0.003);
  const start = Math.round(t * SR);
  const release = palm ? 0.022 : 0.058;
  const bend = lead ? 0.036 : -0.012;
  const vibrato = lead ? 0.009 : 0.0015;
  const cutoff = palm ? 0.28 : 0.41;
  let phase = 0,
    cone = 0,
    smooth = 0,
    low = 0;
  for (let i = 0; i < (dur + release) * SR; i++) {
    const time = i / SR;
    const drift = vibrato * Math.min(1, time * 3.8) * Math.sin(2 * Math.PI * 5.6 * time);
    phase += (2 * Math.PI * frequency * (1 + drift - bend * Math.exp(-time * 52))) / SR;
    const edge = Math.exp(-time * 9);
    const string = Math.sin(phase) + 0.52 * Math.sin(phase * 2.0003) + (0.25 + 0.19 * edge) * Math.sin(phase * 3.001) + 0.27 * edge * Math.sin(phase * 5.004);
    const pick = rnd() * 0.18 * Math.exp(-time * 116);
    const amp = Math.tanh((string + pick) * (2.1 + 1.75 * edge));
    cone += cutoff * (amp - cone);
    smooth += cutoff * (cone - smooth);
    low += 0.013 * (smooth - low);
    const decay = Math.exp(-time * (palm ? 13 : lead ? 0.95 : 1.7));
    const env = Math.min(1, time / 0.0025, (dur + release - time) / release);
    s.put(start + i, (smooth - low) * decay * env * vol, pan);
  }
}

function powerChord(song, t, dur, note, vol, palm) {
  for (const pan of [-0.76, 0.76]) {
    const time = t + (pan > 0 ? 0.009 : 0) + 0.0015 * rnd();
    guitar(song, time, dur, note, vol, pan, palm);
    guitar(song, time + 0.003, dur, note + 7, vol * 0.72, pan, palm);
    if (!palm) guitar(song, time + 0.006, dur, note + 12, vol * 0.46, pan);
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
  const melody = blue ? [76, 79, 83, 81, 79, 76, 74, 71] : [74, 77, 79, 81, 84, 81, 79, 77];
  // Sixteenth positions. Blue leaves holes for the offbeat kick and
  // answer, red pushes into each downbeat with a pair of muted strokes.
  const riff = blue ? [0, 2, 3, 6, 8, 10, 12, 15] : [0, 2, 4, 6, 7, 8, 10, 11, 12, 14];
  const chorus = blue ? [0, 3, 6, 8, 10, 14] : [0, 3, 4, 7, 8, 11, 12];
  for (let b = 0; b < 16; b++) {
    const time = b * bar,
      bass = root + progression[b % progression.length];
    const open = b >= 8;
    const turn = b % 8 === 7;
    const steps = turn ? [0, 2, 3, 6, 8] : open ? chorus : riff;
    for (const [i, step] of steps.entries()) {
      const t = time + (step * beat) / 4;
      const space = (steps[i + 1] ?? (turn ? 12 : 16)) - step;
      const palm = open ? space === 1 : step !== 0 && step !== 12 && !(blue && step === 6);
      const length = ((space - 0.22) * beat) / 4;
      // A low pedal under the riff, then move the voicing up as the hook returns.
      const note = bass + (open || step === 12 ? 12 : 0);
      powerChord(song, t, Math.min(length, palm ? 0.12 : beat), note, palm ? 0.145 : 0.114, palm);
      bassNote(song, t, length, bass + (step === 10 ? 7 : step === 15 ? 12 : 0), step % 4 === 0 ? 0.32 : 0.25);
    }
    for (const q of blue ? [0, 1.5, 2.5] : [0, 1.75, 2, 3.5]) {
      if (!turn || q < 3) kick(song, time + q * beat, 0.68);
    }
    if (open) kick(song, time + (blue ? 0.75 : 2.75) * beat, 0.43);
    for (const q of [1, 3]) snare(song, time + q * beat + 0.004, 0.45);
    for (let k = 0; k < (turn ? 6 : 8); k++) hat(song, time + (k * beat) / 2, k % 2 ? 0.105 : 0.065, 0.34, open && k % 4 === 3);
    if (b % 4 === 0) crash(song, time, 0.21);
    if (turn) fill(song, time + 3 * beat, beat, 0.45);
    else if (b % 4 === 3) for (const q of [3.5, 3.75]) snare(song, time + q * beat, 0.23);
    else snare(song, time + 2.75 * beat, 0.095);

    const offset = open ? 4 : 0;
    const onsets = open && b % 2 ? [0, 0.75, 2, 2.5] : blue && b % 2 ? [0, 1, 1.75, 3] : [0, 1, 2, 3];
    for (const [n, q] of onsets.entries()) {
      const note = melody[(offset + b * 2 + n) % melody.length] + (b === 15 && n > 1 ? -12 : 0);
      const t = time + q * beat;
      const dur = ((onsets[n + 1] ?? 4) - q - 0.105) * beat;
      const pan = blue ? -0.12 : 0.12;
      guitar(song, t, dur, note, 0.163, pan, false, true);
      guitar(song, t + beat * 0.75, dur * 0.76, note, 0.041, pan * -4, false, true);
      if (open) guitar(song, t + 0.011, dur, note - 12, 0.084, -pan * 2, false, true);
      if (n === 3 && b % 4 === 2) {
        const pickup = blue ? [74, 76] : [79, 81];
        for (const [k, m] of pickup.entries()) guitar(song, t + beat * (0.5 + k * 0.25), beat * 0.17, m, 0.094, -0.44, false, true);
      }
    }
  }
  reverb(song, 0.15, 0.58);
  finish(song, blue ? 'rock-blue.wav' : 'rock-red.wav', 1.36);
}

// Taper only the very edge after wrapping the room tail. No silent padding.
function fadeLoopEdge(song) {
  const length = Math.round(0.004 * SR);
  for (let i = 0; i < length; i++) {
    const gain = Math.sin((i * Math.PI) / (2 * length)) ** 2;
    for (const channel of [song.L, song.R]) {
      channel[i] *= gain;
      channel[song.N - 1 - i] *= gain;
    }
  }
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
    for (const [step, note, duration] of phrases[index]) {
      const t = time + step * beat;
      guitar(song, t, duration * beat, note, 0.29, -0.12, false, true);
      guitar(song, t + 0.75 * beat, duration * beat * 0.65, note, 0.065, 0.55, false, true);
      if (open) guitar(song, t + 0.012, duration * beat, note + 12, 0.145, 0.22, false, true);
    }
    // The bass leaves room for a pair of distant bell-like harmonics.
    for (const step of [0, 0.75, 1.5, 1.75, 2, 2.5, 3.25, 3.5]) {
      bassNote(song, time + step * beat, (Number.isInteger(step) ? 0.45 : 0.19) * beat, step === 2.5 ? root + 7 : root, Number.isInteger(step) ? 0.34 : 0.24);
    }
    if (index % 2)
      for (const [q, interval] of [
        [2.25, 31],
        [3.5, 24],
      ]) {
        tone(song, { t: time + q * beat, dur: 0.18, freq: mtof(root + interval), wave: 'tri', vol: 0.072, pan: q > 3 ? -0.45 : 0.45, attack: 0.006, release: 0.65, damp: 2.4 });
      }
    for (const step of open ? [0, 2] : [0, 0.75, 2, 3.25]) {
      powerChord(song, time + step * beat, beat * (open ? 1.65 : 0.23), root + 12, open ? 0.095 : 0.13, !open);
    }
    for (let k = 0; k < 8; k++) hat(song, time + (k * beat) / 2, k % 2 ? 0.094 : 0.05, 0.32, open && k === 7);
    for (const step of [0, 1.75, 2.5]) kick(song, time + step * beat, 0.56);
    // Half-time first pass, full backbeat when the octave opens.
    for (const step of open ? [1, 3] : [2]) snare(song, time + step * beat, 0.4);
    if (bar === 8) crash(song, time, 0.19);
    if (index === 7) fill(song, time + 3 * beat, beat, 0.34);
  }
  reverb(song, 0.18, 0.72);
  finish(song, 'night-patrol.wav', 1.28);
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
    const full = bar >= 8;
    // Horns to port, a lower reply to starboard. In the second half
    // the glockenspiel picks out the top of each call across the stereo field.
    for (const [step, note] of phrase.entries()) {
      const t = time + step * eighth;
      horn(song, t, 0.86 * eighth, note, step === 0 ? 0.22 : 0.17, -0.26);
      horn(song, t + 0.009, 0.8 * eighth, note - 12, 0.126, -0.12);
      if (full) pluck(song, t, note + 12, 0.14, 0.48);
    }
    for (const [step, dur, note] of [
      [3, 1.75, phrase.at(-1) - 12],
      [5, 0.75, phrase[0] - 12],
    ]) {
      horn(song, time + step * eighth, eighth * dur, note, 0.18, 0.35);
      if (full) horn(song, time + step * eighth, eighth * dur, note + 12, 0.088, 0.52);
    }
    const low = root === 38 ? root : root - 12;
    for (const step of [0, 2, 3, 5]) {
      bassNote(song, time + step * eighth, eighth * (step % 3 === 0 ? 1.6 : 0.68), low + (step < 3 ? 0 : 7), step % 3 === 0 ? 0.32 : 0.24);
    }
    for (const step of [1, 4]) pluck(song, time + step * eighth, root + 19, 0.094, -0.56);
    kick(song, time, 0.49);
    if (full) taiko(song, time + 3 * eighth, 0.33, 89);
    snare(song, time + 2 * eighth, 0.12);
    snare(song, time + 3 * eighth, 0.34);
    snare(song, time + 5 * eighth, 0.15);
    if (bar % 4 === 3) snare(song, time + 5.5 * eighth, 0.23);
    if (bar % 8 === 0) crash(song, time, 0.14);
    for (let k = 0; k < 6; k++) hat(song, time + k * eighth, k % 3 ? 0.048 : 0.082, 0.26);
  }
  reverb(song, 0.2, 0.81);
  finish(song, 'wave-signal.wav', 1.35);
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
