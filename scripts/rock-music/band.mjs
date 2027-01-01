// Original, sample-free guitar and drum synthesis for MiniStr.
import { Buffer } from 'node:buffer';
import { writeFileSync } from 'node:fs';
export const SR = 44100;
const pi = Math.PI,
  tau = 2 * pi;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const length = (t) => Math.round(t * SR);

let seed;
export function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
}

export class Tape {
  constructor(seconds, loop, key) {
    seed = key;
    this.loop = loop;
    this.n = length(seconds);
    this.left = new Float32Array(this.n);
    this.right = new Float32Array(this.n);
  }
  play(a, t, gain, pan = 0) {
    const l = gain * Math.cos(((1 + pan) * pi) / 4),
      r = gain * Math.sin(((1 + pan) * pi) / 4);
    let pos = length(t);
    if (this.loop) pos = (pos + this.n) % this.n;
    for (let j = 0; j < a.length; j++, pos++) {
      if (pos >= this.n) {
        if (!this.loop) return;
        pos = 0;
      }
      if (pos < 0) continue;
      this.left[pos] += a[j] * l;
      this.right[pos] += a[j] * r;
    }
  }
  save(id) {
    const channels = [this.left, this.right];
    // Early reflections from the opposite wall. Send no sub-bass to the room.
    const dry = channels.map((c) => c.slice());
    for (let ch = 0; ch < 2; ch++) {
      for (const [ms, gain, side] of [
        [17, 0.072, 1],
        [29, -0.06, 0],
        [43, 0.049, 1],
        [58, 0.042, 0],
        [76, -0.036, 1],
        [98, 0.034, 0],
        [128, 0.022, 1],
        [172, 0.02, 0],
        [217, 0.011, 1],
      ]) {
        const d = length((ms + ch * 3) / 1000);
        const src = dry[ch ^ side];
        let lo = 0,
          top = 0;
        for (let i = this.loop ? -1000 : d; i < this.n; i++) {
          const x = src[(i + this.n - d) % this.n];
          lo += 0.034 * (x - lo);
          top += 0.43 * (x - top);
          if (i >= 0) channels[ch][i] += (top - lo) * gain * 0.47;
        }
      }
    }
    // Keep the low D usable without driving the mix with subsonic energy.
    // Warm up the filter with the end of the phrase for a continuous loop.
    for (const c of channels) {
      const copy = new Float32Array(this.n + SR);
      if (this.loop) copy.set(c.subarray(-SR));
      copy.set(c, SR);
      filter(copy, 'hp', 33, 0.69);
      // Leave space between bass and guitars without losing the low D.
      filter(copy, 'peak', 265, 0.85, -4.4);
      // Keep the pick clear above the extra low-string weight.
      filter(copy, 'peak', 2560, 0.92, 2.85);
      c.set(copy.subarray(SR));
    }
    // Gentle, stereo-linked bus compression. Pre-roll one second of the
    // preceding phrase so compression resets at exactly the same level.
    let envelope = 0,
      peak = 0;
    for (let i = this.loop ? -SR : 0; i < this.n; i++) {
      const k = (i + this.n) % this.n;
      const level = Math.max(Math.abs(this.left[k]), Math.abs(this.right[k]));
      envelope += (level - envelope) * (level > envelope ? 0.0024 : 0.00031);
      if (i < 0) continue;
      const gain = 1.4 / (1 + 1.7 * Math.max(0, envelope - 0.24));
      // The loop already wraps tails and filter state. A fade at each
      // boundary would swallow the first beater strike every 16 bars.
      const fade = this.loop ? 1 : Math.min(1, i / (0.001 * SR), (this.n - 1 - i) / (0.15 * SR));
      for (const c of channels) {
        c[i] = Math.tanh(c[i] * gain) * Math.sin((pi * fade) / 2) ** 2;
        peak = Math.max(peak, Math.abs(c[i]));
      }
    }
    if (!(peak > 0 && Number.isFinite(peak))) throw new Error('Invalid mix');
    const pcm = Buffer.alloc(44 + 4 * this.n);
    pcm.write('RIFF', 0);
    pcm.writeUInt32LE(pcm.length - 8, 4);
    pcm.write('WAVEfmt ', 8);
    pcm.writeUInt32LE(16, 16);
    pcm.writeUInt16LE(1, 20);
    pcm.writeUInt16LE(2, 22);
    pcm.writeUInt32LE(SR, 24);
    pcm.writeUInt32LE(4 * SR, 28);
    pcm.writeUInt16LE(4, 32);
    pcm.writeUInt16LE(16, 34);
    pcm.write('data', 36);
    pcm.writeUInt32LE(4 * this.n, 40);
    for (let i = 0; i < this.n; i++) for (let ch = 0; ch < 2; ch++) pcm.writeInt16LE(Math.round((channels[ch][i] * 28500) / peak), 44 + 4 * i + 2 * ch);
    writeFileSync(id + '.wav', pcm);
  }
}

// Biquads for shaping the direct signal and the amp cabinet.
function filter(a, kind, freq, q = 0.707, db = 0, rate = SR) {
  const omega = (tau * freq) / rate,
    alpha = Math.sin(omega) / (2 * q),
    c = Math.cos(omega),
    A = 10 ** (db / 40);
  const den = 1 + alpha / A,
    b1 = (-2 * c) / den,
    b2 = (1 - alpha / A) / den;
  const [p0, p1, p2] = kind === 'hp' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : kind === 'lp' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [1 + alpha * A, -2 * c, 1 - alpha * A];
  let z1 = 0,
    z2 = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i],
      y = (x * p0) / den + z1;
    z1 = (x * p1) / den - y * b1 + z2;
    z2 = (x * p2) / den - y * b2;
    a[i] = y;
  }
}

// Pluck a dispersive string. The delay line models one round trip along
// the string. A moving fractional read point gives bends and finger vibrato.
function string(buf, start, note, style, side, level, bend) {
  const rate = SR * 2,
    lead = style === 'lead',
    mute = style === 'mute',
    clean = style === 'clean';
  const freq = hz(note) * (1 + 0.0025 * side + 0.0007 * rand());
  const period = rate / freq;
  const ring = new Float32Array(Math.ceil(2.5 * period) + 1);
  const rhythm = mute || style === 'open';
  const pluck = (rhythm ? 0.13 : 0.19) + rand() * 0.045,
    panTilt = side * 0.016;
  const bright = clean ? 0.22 : mute ? 0.15 : 0.11;
  const decay = Math.exp(-(mute ? 17 : clean ? 3.7 : lead ? 0.99 : 1.72) / freq);
  // A triangular displacement with pick-position notches and a short scrape.
  const count = Math.round(period);
  let noise = 0;
  for (let k = 0; k < count; k++) {
    const x = k / count;
    noise += 0.56 * (rand() - noise);
    const shape = x < pluck ? x / pluck : (1 - x) / (1 - pluck);
    ring[k] = 1.53 * (shape - 0.5) + noise * (rhythm ? 0.115 : 0.25) + 0.17 * Math.sin(tau * x * 3 + panTilt);
  }
  let write = count,
    prev = ring[count - 1],
    last = prev;
  const vibRate = 5.35 + rand() * 0.36;
  for (let i = start; i < buf.length; i++) {
    const u = (i - start) / rate;
    const finger = lead ? 0.0085 * Math.min(1, Math.max(0, u - 0.095) * 5) * Math.sin(tau * vibRate * u) : 0.0009 * Math.sin(tau * 4.3 * u);
    const slide = bend ? bend * Math.exp(-u * 25) : -0.013 * Math.exp(-u * 44);
    const lag = period * (1 - finger + slide) - bright;
    let read = write - lag;
    if (read < 0) read += ring.length;
    const k = Math.floor(read);
    const x = ring[k] + (read - k) * (ring[(k + 1) % ring.length] - ring[k]);
    ring[write] = decay * ((1 - bright) * x + bright * prev);
    write = (write + 1) % ring.length;
    prev = x;
    last += 0.19 * (x - last);
    buf[i] += level * ((x - last) * 1.37 + 0.85 * x + (rhythm ? 0.31 : 0.2) * rand() * Math.exp(-u * 310));
  }
}

// A whole chord shares one preamp, creating intermodulation between strings.
// Drive and filter at 2x before downsampling. The two cabinets have different
// upper-mid resonances and are recorded as separate performances.
function amp(notes, dur, style, side = 0, bend = 0) {
  const mute = style === 'mute',
    clean = style === 'clean',
    lead = style === 'lead';
  const rhythm = mute || style === 'open';
  const release = clean ? 0.13 : lead ? 0.051 : mute ? 0.012 : 0.018;
  const n = length(dur + release);
  const a = new Float32Array(n * 2);
  for (const [p, m] of notes.entries()) {
    string(a, Math.round(2 * SR * p * (0.0027 + 0.00065 * rand())), m, style, side, [1, 0.82, 0.61][p], bend);
  }
  filter(a, 'hp', rhythm ? 102 : lead ? 168 : 108, 0.64, 0, 2 * SR);
  // Let the pick drive the preamp harder than the sustained string.
  filter(a, 'peak', clean ? 3650 : 2450, 0.84, lead ? 4.5 : 4.1, 2 * SR);
  const gain = clean ? 1.6 : lead ? 4.8 : mute ? 6.5 : 5.3;
  let bias = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] * gain;
    const y = Math.tanh(x + (rhythm ? 0.21 : 0.085));
    bias += 0.0055 * (y - bias);
    a[i] = Math.tanh(1.58 * (y - bias));
  }
  filter(a, 'lp', clean ? 8800 : 7800, 0.72, 0, 2 * SR);
  filter(a, 'lp', 8600, 0.65, 0, 2 * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (a[2 * i] + a[2 * i + 1]) * 0.5;
  filter(out, 'hp', rhythm ? 93 : lead ? 195 : 99, 0.77);
  // Leave the low-string thump to the bass and kick. The pick lives
  // above the cabinet midrange, including when summed to mono.
  if (rhythm) filter(out, 'peak', 192, 0.86, -2.4);
  filter(out, 'peak', lead ? 613 : 427, 1.05, lead ? -2.7 : -4.4);
  // Keep the pick audible on small speakers while the two cabinets
  // reinforce different harmonics of the low strings.
  if (rhythm) filter(out, 'peak', side > 0 ? 1120 : 830, 1.25, 2.7);
  filter(out, 'peak', side > 0 ? 2320 : 1770, 1.08, rhythm ? 5.25 : lead ? 3.1 : 4.2);
  filter(out, 'peak', side > 0 ? 3920 : 3530, 1.25, clean ? 3.5 : 4.8);
  filter(out, 'lp', clean ? 8300 : side > 0 ? 6650 : 7100, 0.75);
  for (let i = 0; i < n; i++) {
    const u = i / SR;
    out[i] *= (1 + (mute ? 0.57 : 0.25) * Math.exp(-u * 65)) * Math.min(1, u / 0.0011, (n - i) / (SR * release)) * Math.exp(-u * (mute ? 12 : lead ? 0.39 : clean ? 1.7 : 0.64));
  }
  return out;
}

export function riff(song, t, dur, root, muted, vol) {
  for (const side of [-1, 1]) {
    const chord = muted ? [root, root + 7] : [root, root + 7, root + 12];
    const wav = amp(chord, dur, muted ? 'mute' : 'open', side, muted ? -0.031 : -0.018);
    song.play(wav, t + (side > 0 ? 0.009 : 0) + rand() * 0.0016, vol * (1.1 + 0.03 * rand()), side * 0.91);
  }
}
export function solo(song, t, dur, note, vol, pan, bend, delay = 0) {
  const wav = amp([note], dur, 'lead', pan, bend);
  song.play(wav, t, vol, pan);
  if (delay) {
    song.play(wav, t + delay, vol * 0.155, pan > 0 ? -0.62 : 0.62);
    song.play(wav, t + delay * 2, vol * 0.052, pan > 0 ? 0.56 : -0.56);
  }
}
export function clean(song, t, dur, note, gain, pan, delay = 0) {
  const wav = amp([note], dur, 'clean', pan);
  song.play(wav, t, gain, pan);
  if (delay) song.play(wav, t + delay, gain * 0.265, -pan);
}

export function bass(song, t, dur, m, level, slide = 0) {
  const release = Math.min(0.034, dur / 4);
  const n = length(dur + release),
    f = hz(m);
  const a = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const u = i / SR,
      edge = Math.exp(-u * 19);
    phase += (tau * f * (1 + 0.021 * Math.exp(-u * 57) + slide * Math.exp(-u * 27))) / SR;
    const finger = Math.sin(phase) + 0.47 * Math.sin(2 * phase + 0.13) + (0.18 + 0.27 * edge) * Math.sin(phase * 3.001) + 0.25 * edge * Math.sin(phase * 5.006);
    // A clipped pick layer leaves the fundamental intact under the riff.
    const pick = Math.tanh(3.8 * (finger - Math.sin(phase) + 0.35 * edge * Math.sin(phase * 9)));
    a[i] =
      Math.min(1, u / 0.001, (n - i) / (release * SR)) *
      Math.exp(-u * 1.2) *
      (0.68 * Math.tanh(finger * 1.8) + 0.32 * Math.sin(phase) + 0.24 * pick + 0.22 * rand() * Math.exp(-u * 131));
  }
  filter(a, 'peak', 215, 0.94, -2.3);
  filter(a, 'peak', 1150, 0.9, 4.2);
  filter(a, 'lp', 3350, 0.76);
  song.play(a, t, level * 0.9);
}

// Drum shells ring in several non-harmonic modes. Snare wires and cymbals
// have their own filtered decay, independent of the pitch envelope.
function noise(len, lo, hi, decay) {
  const a = new Float32Array(length(len));
  for (let i = 0; i < a.length; i++) a[i] = rand();
  filter(a, 'hp', lo, 0.9);
  filter(a, 'lp', hi, 0.86);
  for (let i = 0; i < a.length; i++) {
    const u = i / SR;
    a[i] *= Math.min(1, u * 2700, (a.length - i) / 200) * Math.exp(-u * decay);
  }
  return a;
}
function skin(song, t, pitch, duration, vol, pan, drop) {
  const a = new Float32Array(length(duration));
  let phase = 0;
  for (let i = 0; i < a.length; i++) {
    const u = i / SR;
    phase += (tau * (pitch + drop * Math.exp(-u * 57))) / SR;
    const tone = Math.sin(phase) + (0.38 * Math.sin(phase * 1.59) + 0.205 * Math.sin(phase * 2.14)) * Math.exp(-u * 22);
    a[i] = Math.min(1, u / 0.0009, (a.length - i) / 120) * Math.tanh(tone * 1.46) * Math.exp((-6 * u) / duration);
  }
  song.play(a, t, vol, pan);
}
export function kick(song, t, v) {
  skin(song, t, 53, 0.305, v, 0, 143);
  skin(song, t, 108, 0.123, v * 0.44, 0, 156);
  const beater = noise(0.04, 1950, 6600, 145);
  filter(beater, 'peak', 3480, 1.2, 5);
  song.play(beater, t, v * 1.19);
}
export function snare(song, t, v) {
  skin(song, t, 181 + rand() * 3.2, 0.34, v * 1.16, -0.05, 138);
  skin(song, t + 0.0038, 356, 0.112, v * 0.49, 0.08, 42);
  const wires = noise(0.32, 1050, 10700, 17);
  filter(wires, 'peak', 2800, 1.1, 3);
  song.play(wires, t, v * 1.32, 0.02);
  song.play(wires, t + 0.017, v * 0.34, -0.39);
  song.play(noise(0.25, 690, 5700, 18), t + 0.009, v * 0.65, 0.36);
  // Short gated room, spread across the kit, clear of the next backbeat.
  for (const side of [-1, 1]) song.play(noise(0.15, 430, 6800, 11), t + 0.023 + side * 0.004, v * 0.43, side * 0.8);
}
export function cymbal(song, t, type, vol, pan) {
  const [dur, rate, lo] = { closed: [0.105, 57, 6300], open: [0.39, 14, 5200], crash: [1.92, 3.1, 3600], ride: [0.58, 10, 5100] }[type];
  const a = noise(dur, lo, 14500, rate);
  filter(a, 'peak', 8000, 1.3, 1.15);
  for (let i = 0; i < a.length; i++) {
    const u = i / SR;
    const metal = 0.14 * Math.sin(tau * 4561 * u) + 0.075 * Math.sin(tau * 6327 * u) + 0.085 * Math.sin(tau * 8372 * u);
    a[i] = a[i] * (0.65 + 0.44 * Math.exp(-u * 100)) + metal * Math.min(1, u * 1500) * Math.exp(-u * (rate + 27));
  }
  song.play(a, t, vol * 0.9, pan);
  if (type === 'crash') song.play(noise(1.6, 2920, 14200, 3.9), t + 0.008, vol * 0.51, -pan);
}
export function fill(song, t, unit, level, quick) {
  const notes = quick
    ? [
        [0, 182],
        [0.5, 162],
        [1, 141],
        [2, 119],
        [2.5, 116],
        [3, 89],
      ]
    : [
        [0, 177],
        [1, 154],
        [2, 125],
        [3, 93],
      ];
  for (const [step, f] of notes) {
    const pan = step * 0.31 - 0.45;
    const onset = t + unit * step + rand() * 0.0015;
    skin(song, onset, f, 0.48, level * (0.78 + step * 0.09), pan, 47);
    song.play(noise(0.056, 800, 6000, 73), onset, level * 0.69, pan);
  }
}
