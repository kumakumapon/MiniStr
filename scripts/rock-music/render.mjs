// Render all 10 WAVs or choose IDs, e.g. node render.mjs frontier rock-blue
import process from 'node:process';
import { score } from './score.mjs';
import { Tape, rand, riff, solo, clean, bass, kick, snare, cymbal, fill } from './band.mjs';

// Each character is a sixteenth. X = chord, x = palm mute, - = sustain,
// . = rest, o = high chord, f = pedal fifth. Four-bar phrasing is applied below.
const charts = {
  frontier: {
    rhythm: ['X-xx X-xx X-xX --xx', 'X-x. xxX- X-xx X-x.', 'X--X --X- X--X --X-', 'X--. xxX- X--- o--.'],
    kicks: [
      [0, 2, 3, 6, 8, 10, 11, 14],
      [0, 3, 6, 8, 11, 14, 15],
    ],
    snare: [4, 12],
    scale: 'd',
    gain: 0.153,
  },
  'rock-blue': {
    rhythm: ['X-.x x.X- .xx. X-.x', 'X-.x .xX- x.X- ..xx', 'X--X --X- o-.x x.X-', 'X-.x .xX- X--- X.x.'],
    kicks: [
      [0, 3, 4, 6, 9, 10, 15],
      [0, 3, 6, 8, 10, 14, 15],
    ],
    snare: [8],
    scale: 'e',
    gain: 0.17,
  },
  'rock-red': {
    rhythm: ['X-xX x-x- X-xx X-x-', 'X-xx X-x- X-xX --x-', 'X-X- X-X- o-X- X-X-', 'X-xX --X- X-X- o-X-'],
    kicks: [
      [0, 3, 6, 8, 10, 14],
      [0, 2, 6, 7, 8, 11, 14],
    ],
    snare: [4, 12],
    scale: 'd',
    gain: 0.157,
  },
  dawn: {
    rhythm: ['X--- --X- X--- --o-', 'X--- .xX- X--- o---', 'X--X --X- X--X --o-', 'X--- X-X- X--- o-X-'],
    kicks: [
      [0, 6, 8, 11, 14],
      [0, 3, 6, 8, 14],
    ],
    snare: [4, 12],
    scale: 'D',
    gain: 0.148,
  },
  drive: {
    rhythm: ['X-xx x-X- X-xx x-X-', 'X-x- x-Xx X-xx X-xx', 'X-xX --X- X-xX --X-', 'X-xx X-xx X-X- o-X-'],
    kicks: [
      [0, 2, 3, 6, 8, 10, 11, 14],
      [0, 2, 5, 6, 8, 10, 12, 14, 15],
    ],
    snare: [4, 12],
    scale: 'a',
    gain: 0.155,
  },
  wasteland: {
    rhythm: ['X-.x f-.x X-.x f-.x', 'X-.x f-.x X-.x o-x.', 'X-.X --X- X-.X --o-', 'X-.x X-.x f-.x X-X-'],
    kicks: [
      [0, 3, 6, 8, 11, 14],
      [0, 3, 6, 8, 10, 11, 14],
    ],
    snare: [4, 12],
    scale: 'e',
    gain: 0.141,
  },
  mist: {
    rhythm: ['X--- ---- .... ....', 'X--- .... X--- ....', 'X--- --X- X--- --o-', 'X--- X-X- X--- o---'],
    kicks: [
      [0, 6, 11],
      [0, 6, 8, 14],
    ],
    snare: [8],
    scale: 'a',
    gain: 0.144,
  },
  'night-patrol': {
    rhythm: ['X..x ..xX ..x. .x..', 'X..x .X-. x..x ..x.', 'X-.x ..X- X..x .X-.', 'X-.x .X-. x-X- .xX-'],
    kicks: [
      [0, 3, 7, 10, 13],
      [0, 3, 5, 8, 11, 14],
    ],
    snare: [8],
    scale: 'd',
    gain: 0.166,
  },
  'wave-signal': {
    rhythm: ['X--xx- X--xx-', 'X-x-x- X--xX-', 'X--X-- X--X--', 'X--xx- o-X-X-'],
    kicks: [
      [0, 4, 7, 10],
      [0, 3, 5, 8, 10],
    ],
    snare: [6],
    scale: 'G',
    gain: 0.154,
  },
};
const roots = { D: 38, Dm: 38, Em: 40, F: 29, G: 31, Gm: 31, A: 33, Am: 33, A5: 33, Bb: 34, B: 35, Bm: 35, B5: 35, C: 36 };
const scales = {
  d: [0, 2, 4, 5, 7, 9, 10],
  e: [0, 2, 4, 6, 7, 9, 11],
  D: [1, 2, 4, 6, 7, 9, 11],
  a: [0, 2, 4, 5, 7, 9, 11],
  G: [0, 2, 4, 6, 7, 9, 11],
};
function thirdBelow(note, scale, chord) {
  const tones = scales[scale];
  let found = 0;
  for (let i = note - 1; i >= note - 6; i--) {
    const pc = i % 12;
    const inScale = chord === 'A' && scale === 'd' && (pc === 0 || pc === 1) ? pc === 1 : chord === 'B' && scale === 'e' && (pc === 2 || pc === 3) ? pc === 3 : tones.includes(pc);
    if (inScale && ++found === 2) return i;
  }
  return note - 3;
}

function guitars(song, id, b, t, step, chart, chord, root) {
  const open = b >= 8,
    slow = id === 'mist' && b < 8;
  const last = b % 8 === 7;
  const variant = (open ? 2 : 0) + (b % 2);
  let pattern = chart.rhythm[variant].replaceAll(' ', '');
  // Phrase breaks and turnarounds unique to each band arrangement.
  if (id === 'frontier' && b === 7) pattern = 'X---....X---....';
  if (id === 'frontier' && b === 15) pattern = 'X-xxX-xxX---....';
  if (id === 'drive' && b === 6) pattern = 'X---....X---....';
  if (id === 'drive' && b === 7) pattern = 'X---....X-xx....';
  if (id === 'rock-blue' && b === 6) pattern = 'X..X..X.X..X..X.';
  if (id === 'rock-blue' && b === 7) pattern = 'X---....X---....';
  if (id === 'rock-red' && b === 7) pattern = 'X-X-X-X-X---....';
  if (id === 'night-patrol' && b === 7) pattern = 'X..x..X.........';
  if (id === 'dawn' && b === 15) pattern = 'X-------X---....';
  const slots = id === 'wave-signal' ? 12 : 16;
  if (pattern.length !== slots) throw Error('Check rhythm ' + id);
  // Carry the bass below the guitars. The two tunings keep the lowest power
  // chords above the fundamental of the kick.
  const low = root >= 38 ? root - 12 : root;
  const high = root < 36 ? root + 12 : root;
  for (let i = 0; i < slots; i++) {
    const hit = pattern[i];
    if (hit === '-' || hit === '.' || (last && i >= slots - 4)) continue;
    let n = 1;
    while (pattern[i + n] === '-') n++;
    const muted = hit === 'x';
    const alt = hit === 'f' ? 7 : hit === 'o' ? 12 : 0;
    const onset = t + i * step;
    const power = high + alt;
    if (!slow || b >= 4) {
      const force = (hit === 'X' ? 1.04 : muted ? 1.02 : 0.88) * (slow ? 0.44 : 1);
      riff(song, onset, step * (muted ? 0.69 : n - 0.11), power, muted, force * chart.gain);
    }
    if (!slow) {
      const slide = i === 0 && b % 4 === 0 ? -0.084 : 0;
      bass(song, onset, step * (n - 0.09), low + (alt === 7 ? 7 : 0), muted ? 0.209 : 0.265, slide);
    }
  }
  if (slow) for (const q of [0, 6, 11]) bass(song, t + q * step, (q === 0 ? 5.8 : 4.25) * step, low + (q === 11 ? 7 : 0), 0.24);
  if (last) bass(song, t + (slots - 4) * step, step * 3.6, low, 0.227);
  if (id === 'dawn' || id === 'mist' || id === 'wasteland' || (id === 'night-patrol' && b % 2 === 1)) {
    const third = chord.endsWith('m') ? 3 : 4;
    const base = high + 12;
    const arp = id === 'night-patrol' ? [12, 7, third, 7] : id === 'wasteland' ? [0, 7, 12, third] : [0, 7, third + 12, 7, 12, third + 12, 7, 12];
    for (let i = 0; i < 8; i++) {
      if (id === 'night-patrol' && i < 4) continue;
      if (id === 'wasteland' && i % 2 === 0) continue;
      const m = base + arp[i % arp.length];
      clean(song, t + i * step * 2, step * (slow ? 3.4 : 1.72), m, slow ? 0.105 : 0.063, i % 2 ? 0.57 : -0.57, step * 3);
    }
  }
}

function kit(song, id, b, t, step, chart) {
  const six = id === 'wave-signal',
    slots = six ? 12 : 16;
  const soft = id === 'mist' && b < 8;
  const fillBar = b % 8 === 7;
  const open = b >= 8;
  const stop = fillBar ? slots - 4 : slots;
  let backbeats = chart.snare;
  if (open && ['night-patrol', 'rock-blue', 'mist'].includes(id)) backbeats = [4, 12];
  if (id === 'rock-red' && b >= 4 && b <= 5) backbeats = [2, 6, 10, 14];
  if (id === 'drive' && (b === 6 || b === 7)) backbeats = [8];
  const breakDown = (id === 'drive' && (b === 6 || b === 7)) || (id === 'rock-blue' && b === 7);
  const kicks = breakDown ? [0, 8] : chart.kicks[b % 2];
  for (const k of kicks) {
    if (k < stop) kick(song, t + k * step, (k === 0 ? 0.74 : 0.58 + rand() * 0.044) * (soft ? 0.74 : 1));
  }
  for (const k of backbeats) {
    if (k >= stop) continue;
    const onset = t + k * step + 0.003 + rand() * 0.0025;
    snare(song, onset, soft ? 0.26 : 0.43 + rand() * 0.024);
    if ((b % 4 === 0 && k === backbeats[0]) || id === 'frontier') snare(song, onset - 0.021, 0.122);
  }
  // March snare pickups and a rapid two-foot kick run into the final refrain.
  if (id === 'frontier' && !open && !fillBar) {
    for (const k of [2.5, 3, 10.5, 11]) snare(song, t + k * step, 0.085);
  }
  if (id === 'drive' && b === 14) for (const k of [9, 12, 13, 15]) kick(song, t + k * step, 0.44);
  for (let i = 0; i < stop; i += 2) {
    if (i === 0 && b % 4 === 0) continue;
    if (soft && i % 4 === 0) continue;
    const off = i % 4 === 2;
    const type =
      open && ['dawn', 'mist', 'drive', 'wave-signal'].includes(id) ? 'ride' : i === slots - 2 || (open && i % 8 === 2) || (id === 'rock-red' && i % 4 === 0) ? 'open' : 'closed';
    const vol = (off ? 0.124 : 0.177) * (soft ? 0.71 : 1);
    cymbal(song, t + i * step + rand() * 0.002, type, vol, type === 'ride' ? -0.4 : 0.34);
  }
  if (b % 4 === 0) cymbal(song, t, 'crash', soft ? 0.154 : b === 8 ? 0.34 : 0.257, b % 8 === 0 ? -0.54 : 0.54);
  if (fillBar) fill(song, t + (slots - 4) * step, step, 0.48, b === 15 || id === 'drive');
  else if (b % 4 === 3) {
    snare(song, t + (slots - 2) * step, 0.266);
    snare(song, t + (slots - 1) * step, 0.347);
  } else if (b % 2 === 1 && id !== 'frontier' && !soft) {
    snare(song, t + (six ? 5 : 11) * step, 0.091);
  }
}

function melody(song, id, b, t, unit, chart, chord, phrase) {
  const open = b >= 8,
    night = id === 'night-patrol',
    wave = id === 'wave-signal';
  const airy = id === 'mist' && b < 8;
  const drop = id === 'drive' || (id === 'frontier' && open);
  const line = phrase.map(([q, d, m]) => [q, d, drop ? m - 12 : m]);
  for (const [j, [q, d, m]] of line.entries()) {
    let start = q,
      duration = d;
    if (id === 'rock-blue' || id === 'rock-red') {
      const beats = id === 'rock-blue' ? (b % 2 ? [0, 0.75, 1.75, 3] : [0, 1, 2, 2.75]) : b % 2 ? [0, 1, 1.5, 2.5] : [0, 0.75, 2, 3];
      start = beats[j];
      duration = (beats[j + 1] ?? 4) - start;
    }
    const onset = t + start * unit;
    const long = duration * unit > 0.46;
    const dur = duration * unit * (long ? 0.946 : 0.856);
    const bend = j === 0 && b % 2 === 0 ? 0.071 : long ? 0.035 : 0.012;
    const vol = night ? 0.249 : wave ? (j > 1 ? 0.229 : 0.197) : 0.172;
    if (airy || (id === 'wasteland' && b < 4)) {
      clean(song, onset, dur, m, airy ? 0.224 : 0.254, 0.07, unit * 0.75);
      if (airy && b >= 4) solo(song, onset + 0.01, dur, m - 12, 0.08, -0.27, 0.03);
    } else {
      solo(song, onset, dur, m, vol * (j === 0 ? 1.05 : 1), wave && j > 1 ? 0.29 : -0.09, bend, unit * (wave ? 1.5 : 0.75));
    }
    // A second guitarist joins the chorus in diatonic thirds or octaves.
    if (open && (night || wave || drop || long || b % 4 === 2)) {
      const harmony = night ? m + 12 : wave ? (m < 62 ? m + 12 : m - 12) : id === 'rock-blue' ? m - 12 : thirdBelow(m, chart.scale, chord);
      solo(song, onset + 0.012, dur * 0.965, harmony, night ? 0.143 : 0.094, 0.42, 0.019);
    }
    if (drop && (j === 0 || long)) solo(song, onset + 0.006, dur * 0.82, m + 12, 0.061, -0.41, 0.028);
  }
  // Short answers in the gaps, leaving the head of every theme intact.
  if (id === 'frontier' && [1, 3, 8, 9, 12].includes(b)) {
    const reply = { 1: [57, 60, 62], 3: [55, 60, 64], 8: [69, 65, 62], 9: [65, 62, 58], 12: [70, 67, 62] };
    for (const [k, n] of reply[b].entries()) solo(song, t + (2.5 + k * 0.5) * unit, unit * 0.33, n, 0.107, 0.5, 0.011);
  }
  if (id === 'rock-blue' && b % 8 === 7) {
    for (const [k, n] of [59, 62, 64, 66].entries()) solo(song, t + (3 + k * 0.25) * unit, unit * 0.194, n, 0.117, 0.45, 0.023);
  }
  if (id === 'wasteland' && [1, 5, 7, 13].includes(b)) {
    const answer = b === 7 ? [63, 66, 71] : b === 13 ? [60, 64, 69] : [59, 62, 64];
    for (const [k, n] of answer.entries()) solo(song, t + (1 + k * 0.33) * unit, unit * 0.27, n, 0.11, 0.45, 0.056);
  }
  if (night && b % 4 === 3) {
    for (const [k, n] of [57, 61, 64, 69].entries()) solo(song, t + (3 + k / 4) * unit, unit * 0.194, n, 0.132, 0.33, 0.031);
  }
  if (id === 'dawn' && b % 4 === 3) {
    for (const [k, n] of (b === 3 ? [59, 62, 67] : [61, 64, 69]).entries()) clean(song, t + (2.5 + k * 0.5) * unit, unit * 0.37, n, 0.121, -0.51);
  }
}
function battle(track) {
  const song = new Tape(3.5, false, 160081);
  const beat = 60 / 160;
  for (const [q, d, n] of track.mel[0]) {
    solo(song, q * beat, d * beat * 0.96, n, 0.182, -0.13, 0.021);
    solo(song, q * beat + 0.006, d * beat * 0.93, n - 12, 0.126, 0.26, 0.018);
  }
  for (let k = 0; k < 28; k++) {
    const t = (k * beat) / 4,
      m = k < 16 ? 38 : 33;
    const strong = [0, 8, 12, 16, 20, 24].includes(k);
    if (strong || k % 4 >= 2) {
      riff(song, t, beat * (strong ? 0.42 : 0.16), m, !strong, 0.156);
      bass(song, t, beat * (strong ? 0.415 : 0.185), m >= 38 ? m - 12 : m, 0.263);
    }
    if (k % 2 === 0) cymbal(song, t, 'closed', 0.14, 0.31);
    if (strong) kick(song, t, 0.65);
  }
  for (const q of [1, 3, 4, 6]) snare(song, q * beat, 0.38);
  fill(song, 6 * beat, beat / 4, 0.385, true);
  for (const q of [0, 3, 6, 7]) cymbal(song, q * beat, 'crash', q === 7 ? 0.27 : 0.159, q % 2 ? 0.53 : -0.53);
  riff(song, 7 * beat, 0.52, 38, false, 0.179);
  bass(song, 7 * beat, 0.55, 26, 0.294);
  kick(song, 7 * beat, 0.74);
  solo(song, 7 * beat, 0.48, 77, 0.111, 0.46, 0.027);
  song.save('battle');
}
function render(id) {
  const track = score[id];
  if (id === 'battle') return battle(track);
  const chart = charts[id];
  const six = id === 'wave-signal';
  const unit = 60 / track.bpm / (six ? 3 : 1);
  const step = unit / (six ? 2 : 4),
    bar = unit * (six ? 6 : 4);
  const song = new Tape(16 * bar, true, track.bpm * 1987 + id.charCodeAt(0));
  for (let b = 0; b < 16; b++) {
    const t = b * bar;
    const chord = track.chords[b % track.chords.length];
    guitars(song, id, b, t, step, chart, chord, roots[chord]);
    kit(song, id, b, t, step, chart);
    melody(song, id, b, t, unit, chart, chord, track.mel[b % track.mel.length]);
  }
  song.save(id);
}
const list = process.argv.slice(2);
for (const id of list.length ? list : Object.keys(score)) {
  if (!Object.hasOwn(score, id)) throw new Error('No track ' + id);
  render(id);
}
