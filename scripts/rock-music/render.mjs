// Render all 10 WAVs or choose IDs, e.g. node render.mjs frontier rock-blue
import process from 'node:process';
import { score } from './score.mjs';
import { Tape, rand, riff, solo, clean, bass, kick, snare, cymbal, fill } from './band.mjs';

// Each chart has four verse variants and two for the refrain. X/x = open/muted
// chord, p = low pedal, 5/8 = fifth/octave. Letters are moving power chords (f is F sharp).
// All three instruments read the same attacks and rests, including the stops.
const charts = {
  frontier: {
    rhythm: ['X--. ppX- p.pp F-G-', 'X-pp A--. X-pp X-..', 'X--X ..pp X--. 5-..', 'X-.. x.X- G--- C-..', 'X--. xxX- --X- 5-8-', 'X-xx X--. X-X- 8---'],
    snare: [4, 12],
    scale: 'd',
    pedal: 38,
  },
  'rock-blue': {
    rhythm: ['X-pp G-pp B-.A -.pp', 'X-pp p.X- 5-pp G-f-', 'X-pp 5-pp X--. p.pp', 'X.pp X.pp X-.A f-..', 'X-xx 5-X- --xx 5-8-', 'X--X -.pp X-xx 8-5-'],
    snare: [4, 12],
    scale: 'e',
    pedal: 40,
  },
  'rock-red': {
    rhythm: ['X-.p p.F- G-.. ppA-', 'X--. ppX. .ppG --F-', 'X-.p p.X- ..pp A-G-', 'X..X ..X. X-.. pppp', 'X--- ppX- --pp 5-X-', 'X-pp X-.p p.X- 8-5-'],
    snare: [8],
    scale: 'd',
    pedal: 38,
  },
  dawn: {
    rhythm: ['X--- --X. .x5- 8---', 'X--. xxX- ---- 5-X-', 'X-x. ..5- X--- 8---', 'X--- 5-X- ..xx X---', 'X--- X-X- --5- 8---', 'X--X -.xx X--- 5-8-'],
    snare: [4, 12],
    scale: 'D',
  },
  drive: {
    rhythm: ['X.xx X-xx 5.xx 8-X-', 'X-xx x.X. xxX- 5-x.', 'X.xx X.xx 5-X- x.xx', 'X-X. x.X- ..X. x.xx', 'X-xx X--X --xx 5-8-', 'X--X x.X- --X- X-xx'],
    snare: [4, 12],
    scale: 'a',
  },
  wasteland: {
    rhythm: ['X-.p p.G- --A. G-..', 'X..p p.X. .ppD --..', 'X--- .xX- 5-.x X-..', 'X-xx .X-. .x5- X-..', 'X--. xx5- X-.x 8-..', 'X--X --5- X-xx X-..'],
    snare: [8],
    scale: 'e',
    pedal: 40,
  },
  mist: {
    rhythm: ['X--- ---- .... ....', 'X--- .... X--- ....', 'X--- ..xx X--- ....', 'X--- ---- .x5- X-..', 'X--- ..X- xx5- X---', 'X.xx X--. 5-X- 8---'],
    snare: [8],
    scale: 'a',
  },
  'night-patrol': {
    rhythm: ['p..p p... X..p .p..', 'x..p .X-. p..x x...', 'X..p p.x. ..X. .pp.', 'x..p .X-. x..x p...', 'X-.p p.X- ..pp 5-X.', 'X..p .X-. p.X. x.X-'],
    snare: [8],
    scale: 'd',
    pedal: 38,
  },
  'wave-signal': {
    rhythm: ['X--.xx 5-X-.x', 'X-xx.X --5-X-', 'X--X.x x.X--.', 'X-.xx. 5-X-X-', 'X--xx5 --X-8-', 'X-xx.X --5-X-'],
    snare: [6],
    scale: 'G',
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

// Last beat belongs to the drum fill. Leave space in front of it and
// let the bass cut off at the same time as the guitars.
function barPattern(id, b, chart, slots) {
  if (b % 8 === 7) return slots === 12 ? 'X--X.X......' : b === 7 ? 'X..X..X.X-......' : 'X-xxX-xxX-......';
  if (id === 'drive' && b === 6) return 'X---....X---....';
  if (id === 'rock-red' && b === 4) return 'X.ppX.ppF-G-A-..';
  if (id === 'rock-blue' && b === 6) return 'X..X..X.X..X..X.';
  const pattern = chart.rhythm[b < 8 ? b % 4 : 4 + (b % 2)].replaceAll(' ', '');
  if (pattern.length !== slots) throw Error('Check rhythm ' + id);
  return pattern;
}

function powerChord(hit, root, pedal) {
  if (hit === 'X' || hit === 'x') return root;
  if (hit === 'p') return pedal;
  if (hit === '5') return root + 7;
  if (hit === '8') return root + 12;
  return hit === 'f' ? 42 : roots[hit];
}

// Keep even the lowest C and A voicings above the bass guitar.
function guitarRoot(note) {
  if (!Number.isFinite(note)) throw Error('Check riff note');
  return note < 38 ? note + 12 : note;
}

function strike(song, onset, step, count, note, muted, accent) {
  const guitar = guitarRoot(note);
  const low = guitar >= 50 ? guitar - 24 : guitar - 12;
  const gate = muted ? 0.58 : count === 1 ? 0.63 : count - 0.28;
  riff(song, onset, step * gate, guitar, muted, (muted ? 0.209 : 0.262) * accent);
  bass(song, onset, step * gate, low, (muted ? 0.287 : 0.345) * accent, accent > 1 ? -0.078 : 0);
}

function guitars(song, id, b, t, step, chart, chord, pattern) {
  const slow = id === 'mist' && b < 8;
  const high = guitarRoot(roots[chord]);
  if (!slow || b >= 4) {
    for (let i = 0; i < pattern.length; i++) {
      const hit = pattern[i];
      if (hit === '-' || hit === '.') continue;
      let n = 1;
      while (pattern[i + n] === '-') n++;
      const accent = slow ? 0.59 : i === 0 ? 1.13 : b >= 8 ? 1.04 : 1;
      strike(song, t + i * step, step, n, powerChord(hit, high, chart.pedal), hit === 'x' || hit === 'p', accent);
    }
  } else {
    for (const q of [0, 6, 11]) bass(song, t + q * step, (q === 0 ? 5.8 : 4.25) * step, high - 12 + (q === 11 ? 7 : 0), 0.27);
  }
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

function kit(song, id, b, t, step, chart, pattern) {
  const slots = pattern.length;
  const six = slots === 12;
  const soft = id === 'mist' && b < 8;
  const fillBar = b % 8 === 7;
  const open = b >= 8;
  const stop = fillBar ? slots - 4 : slots;
  let backbeats = chart.snare;
  if (open && ['night-patrol', 'wasteland', 'rock-red', 'mist'].includes(id)) backbeats = [4, 12];
  if (id === 'rock-red' && b >= 4 && b <= 5) backbeats = [2, 6, 10, 14];
  if ((id === 'drive' && b === 6) || (fillBar && !six)) backbeats = [8];

  // Chugs alternate feet. The hammering run leads back into the half-time
  // riff, then returns before the last fill of the faster songs.
  const run = (id === 'rock-red' && b === 3) || (['drive', 'rock-blue', 'rock-red'].includes(id) && b === 14);
  for (let k = 0; k < stop; k++) {
    const hit = pattern[k];
    const attack = hit !== '-' && hit !== '.';
    const followsRiff = (run && k >= 8) || attack;
    if (!(soft && b < 4 ? [0, 6, 11].includes(k) : followsRiff)) continue;
    const chug = !attack || hit === 'x' || hit === 'p';
    const level = k === 0 ? 0.97 : chug ? (k % 2 ? 0.64 : 0.73) : 0.86;
    kick(song, t + k * step, (level + rand() * 0.028) * (soft ? 0.69 : 1));
  }
  for (const k of backbeats) {
    if (k >= stop) continue;
    const onset = t + k * step + 0.003 + rand() * 0.0025;
    snare(song, onset, soft ? 0.3 : 0.61 + rand() * 0.023);
    if ((b % 4 === 0 && k === backbeats[0]) || id === 'frontier' || fillBar) snare(song, onset - 0.021, 0.177);
  }
  if (id === 'frontier' && !open && !fillBar) {
    for (const k of [2.5, 3, 10.5, 11]) snare(song, t + k * step, 0.148);
  }
  for (let i = 0; i < stop; i += 2) {
    if (i === 0 && b % 4 === 0) continue;
    if (soft && i % 4 === 0) continue;
    if (fillBar && pattern[i] === '.') continue;
    const off = i % 4 === 2;
    const type =
      open && ['dawn', 'mist', 'drive', 'wave-signal', 'rock-blue'].includes(id)
        ? 'ride'
        : i === slots - 2 || (open && i % 8 === 2) || (id === 'rock-red' && i % 4 === 0)
          ? 'open'
          : 'closed';
    const vol = (off ? 0.153 : 0.221) * (soft ? 0.71 : 1);
    cymbal(song, t + i * step + rand() * 0.002, type, vol, type === 'ride' ? -0.4 : 0.34);
  }
  if (b % 4 === 0) cymbal(song, t, 'crash', soft ? 0.195 : b === 8 ? 0.49 : 0.398, b % 8 === 0 ? -0.54 : 0.54);
  if (b === 8) cymbal(song, t + 0.019, 'crash', 0.27, 0.72);
  if (id === 'rock-red' && b % 4 === 0) cymbal(song, t + 8 * step, 'crash', 0.31, 0.57);
  if (open && b % 4 === 2 && ['rock-blue', 'drive', 'frontier'].includes(id)) cymbal(song, t + 6 * step, 'open', 0.33, -0.62);
  if (fillBar) {
    kick(song, t + stop * step, 0.81);
    kick(song, t + (stop + 2.5) * step, 0.69);
    fill(song, t + stop * step, step, 0.65, b === 15 || id === 'drive');
  } else if (b % 4 === 3) {
    snare(song, t + (slots - 2) * step, 0.315);
    snare(song, t + (slots - 1) * step, 0.442);
  } else if (b % 2 === 1 && id !== 'frontier' && !soft) {
    snare(song, t + (six ? 5 : 11) * step, 0.103);
  }
}

function melody(song, id, b, t, unit, chart, chord, phrase) {
  const open = b >= 8,
    night = id === 'night-patrol',
    wave = id === 'wave-signal';
  const airy = id === 'mist' && b < 8;
  // Let the rhythm guitars state the opening hook alone, then answer
  // one octave lower than the refrain. Keep the low-register themes low.
  const heavy = id === 'rock-red' || id === 'rock-blue';
  if (heavy && b === 0) return;
  const drop = id === 'drive' || id === 'frontier' || (!open && !night && !wave && !airy);
  const line = phrase.map(([q, d, m]) => [q, d, drop ? m - 12 : m]);
  for (const [j, [q, d, m]] of line.entries()) {
    let start = q,
      duration = d;
    if (heavy) {
      const beats = id === 'rock-blue' ? (b % 2 ? [0, 0.75, 1.75, 3] : [0, 1, 2, 2.75]) : b % 2 ? [0, 1, 1.5, 2.5] : [0, 0.75, 2, 3];
      start = beats[j];
      duration = (beats[j + 1] ?? 4) - start;
    }
    const onset = t + start * unit;
    const long = duration * unit > 0.46;
    if (heavy && b % 8 === 7 && j === 3) continue;
    const dur = duration * unit * (heavy && !open ? 0.68 : long ? 0.946 : 0.856);
    const bend = j === 0 && b % 2 === 0 ? 0.071 : long ? 0.035 : 0.012;
    const vol = night ? 0.273 : wave ? (j > 1 ? 0.249 : 0.217) : open ? 0.228 : 0.191;
    if (airy || (id === 'wasteland' && b < 4)) {
      clean(song, onset, dur, m, airy ? 0.224 : 0.254, 0.07, unit * 0.75);
      if (airy && b >= 4) solo(song, onset + 0.01, dur, m - 12, 0.08, -0.27, 0.03);
    } else {
      solo(song, onset, dur, m, vol * (j === 0 ? 1.05 : 1), wave && j > 1 ? 0.29 : -0.09, bend, unit * (wave ? 1.5 : 0.75));
    }
    // A second guitarist joins the chorus in diatonic thirds or octaves.
    if (open && (night || wave || drop || long || b % 4 === 2)) {
      const harmony = night ? m + 12 : wave ? (m < 62 ? m + 12 : m - 12) : id === 'rock-blue' ? m - 12 : thirdBelow(m, chart.scale, chord);
      solo(song, onset + 0.012, dur * 0.965, harmony, night ? 0.143 : 0.112, 0.51, 0.019);
    }
    // Octave accents on the low hooks leave space for the main solo.
    if (open && m <= 76 && ['rock-red', 'rock-blue', 'wasteland'].includes(id) && (j === 0 || long)) solo(song, onset + 0.007, dur * 0.87, m + 12, 0.075, -0.48, 0.024);
    if (drop && b >= 4 && (j === 0 || long)) solo(song, onset + 0.006, dur * 0.82, m + 12, 0.083, -0.46, 0.028);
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
  const step = beat / 4;
  for (const [q, d, n] of track.mel[0]) {
    const t = 0.003 + q * beat;
    // Short octave punches, then let the last bend ring out.
    const dur = q === 7 ? 0.59 : q === 3 ? 0.15 : d * beat * 0.77;
    solo(song, t, dur, n - 12, 0.207, -0.25, 0.038);
    solo(song, t + 0.007, dur, n, q >= 6 ? 0.202 : 0.134, 0.33, 0.023);
  }
  // Climb with the solo, choke the band, then drive two feet under
  // the tom roll and resolve on a wide D chord.
  const pattern = 'D-pp F-G- A-pp D... A-xx A.xx A-A-'.replaceAll(' ', '');
  for (let k = 0; k < pattern.length; k++) {
    const t = 0.003 + k * step;
    const hit = pattern[k];
    const muted = hit === 'x' || hit === 'p';
    const attack = hit !== '-' && hit !== '.';
    if (attack) {
      strike(song, t, step, pattern[k + 1] === '-' ? 2 : 1, powerChord(hit, roots.A, 38), muted, k === 0 ? 1.33 : 1);
      if (!muted) cymbal(song, t, 'open', 0.178, 0.32);
    }
    if (k >= 20 || attack) kick(song, t, k === 0 ? 1.16 : muted || hit === '-' ? 0.72 : 0.9);
  }
  for (const k of [0, 4, 8, 12, 16, 20]) snare(song, 0.006 + k * step, k % 8 ? 0.68 : 0.47);
  fill(song, 6 * beat, step, 0.71, true);
  for (const q of [0, 2, 4, 7]) cymbal(song, q * beat + 0.003, 'crash', q === 0 || q === 7 ? 0.437 : 0.25, q % 4 ? 0.64 : -0.64);
  const end = 7 * beat;
  riff(song, end, 0.69, 38, false, 0.338);
  bass(song, end, 0.7, 26, 0.414, -0.099);
  kick(song, end, 1.05);
  snare(song, end + 0.008, 0.71);
  solo(song, end, 0.59, 77, 0.154, 0.46, 0.027);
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
    const pattern = barPattern(id, b, chart, six ? 12 : 16);
    guitars(song, id, b, t, step, chart, chord, pattern);
    kit(song, id, b, t, step, chart, pattern);
    melody(song, id, b, t, unit, chart, chord, track.mel[b % track.mel.length]);
  }
  song.save(id);
}
const list = process.argv.slice(2);
for (const id of list.length ? list : Object.keys(score)) {
  if (!Object.hasOwn(score, id)) throw new Error('No track ' + id);
  render(id);
}
