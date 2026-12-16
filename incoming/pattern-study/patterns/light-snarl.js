// ===== Patternflow pattern =====
// Title:   Light Snarl
// Family:  chaser
// Idea:    Fairy lights pulled out of their box in a snarl lie in a heap where no eye can follow the wire, but the controller lights the bulbs channel by channel along the wire, so the hidden path shows only while the light runs along it; a bulb that works loose blacks out its whole series section, and each filament that burns out makes the rest of its section glow brighter.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 558; the eight-function controller of mini-light strings, whose channels feed every second, third or fourth bulb in turn, and the series wiring that puts fifty bulbs on one loop of wire
// Round:   558
// ===============================
// @matrix 64x128
// @knobs Knot=-1..1, Channels=0..4, Tug=-1..1, Glass=-1..1
//
// Knob 1: Knot. How the string lies. At -1 it is laid out in long loose loops the eye can follow; at the opening it is dropped in a heap that crosses itself everywhere; at 1 it is balled up tight in the middle, a knot of bulbs.
// Knob 2: Channels. How many channels the controller feeds in turn along the wire: one, where the whole string pulses together and the wire never shows, two, where every other bulb alternates, and three, four or six, where the light runs along the wire in comets with longer gaps.
// Knob 3: Tug. How busy the hands at the heap are. At -1 nobody touches it and it lies still; at the opening a hand drags a loop somewhere every three seconds or so and about every minute and a half scoops the whole string up and lets it fall in a new heap; at 1 the pulls come faster and reach farther, bulbs work loose more often and the heap is scooped up about once a minute.
// Knob 4: Glass. The bulbs. At -1 clear rice bulbs in warm white; at the opening coloured glass, red, amber, green, blue and pink, with the filament showing white in each; at 1 big painted bulbs, softer, rounder and deeper in colour.
//
// The picture. Seen from above, two strings of 100 mini bulbs, plugged end to end, lie on a dark floor on their dark green wire. A lit bulb is a small hot core with the filament's white in it, a halo of its glass colour, and a wide faint pool of that colour on the floor; it also lights the wire for a bulb's length either side, so where the light runs the wire shows. The bulbs follow the wire's direction, so each core is drawn long along it. A filament takes a tenth of a second to heat and a little longer to cool, and a dim filament glows orange, so a blue bulb lights last and fades first.
//
// The motion. Each string has its own box, and each box runs its programs in turn, the way an eight-function box does on "combination": waves, steps in sequence, a slow glow, a chase with flashes, a slow crossfade, a twinkle and steady on, each for eight to fourteen seconds in a shuffled order, so the two halves of the wire are seldom on the same program. A hand drags a loop across the floor every few seconds and the loop stays where it is left; the floor runs on past the panel's edges, so wire dragged out of sight lies there until another pull brings it back. About every minute and a half a hand scoops the whole string up, it gathers in toward the hand, and it falls in a new heap. Now and then a bulb works loose in its socket and its whole section of fifty goes dark until a hand finds it and it flickers back. Now and then a filament burns out with a flash; the bulb's shunt keeps the section lit, and the other bulbs in it glow brighter for the voltage it leaves them, until after five burn-outs a hand changes a bulb. The first update runs twenty seconds, so the heap opens already pulled about.
//
// The device twin, light-snarl.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128;
const TICK = 33333; // 30 ticks a second
const WARM = 600; // ticks run before the first frame
const NB = 200; // bulbs
const NN = NB * 2 + 2; // wire nodes; bulb b sits on node 2b + 1
const STEP = 640; // wire between nodes, Q8 LEDs (2.5)
const SECT = 50; // bulbs on one series loop
const NS = NB / SECT;
const NB2 = NB / 2; // bulbs on one string
const NT = 64; // wander targets the wire is laid toward
const LIFT = 40; // ticks a scoop takes to gather the string
const CHN = [1, 2, 3, 4, 6]; // channels by the Channels knob
// glass colours along the string, Q8 transmission: red, amber, green, blue, pink
const GLASS = [[255, 22, 14], [255, 132, 8], [26, 236, 52], [34, 84, 255], [236, 36, 186]];
const CLEAR = [255, 200, 128];
// a section coming back from a loose bulb flickers to this mask, one bit a tick
const FLICK = 0x2d3593;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

// e^(-i/64) in Q16, by repeated multiplication
const EXPT = new Int32Array(1024);
EXPT[0] = 65536;
for (let i = 1; i < 1024; i++) EXPT[i] = Math.floor((EXPT[i - 1] * 64519) / 65536);
// the filament: by its level 0..320, the light it gives in each channel, Q8, redder when dim
const FR = new Int32Array(321), FG = new Int32Array(321), FBL = new Int32Array(321);
for (let f = 0; f <= 320; f++) {
  const f2 = (f * f) >> 8, f3 = (f2 * f) >> 8;
  FR[f] = f;
  FG[f] = (f + f2) >> 1;
  FBL[f] = (f2 + f3) >> 1;
}
// how much of a pulled loop moves with the hand, by distance along the wire over the pull's reach (Q8)
const FALL = new Int32Array(257);
for (let u = 0; u <= 256; u++) {
  const v = 256 - ((u * u) >> 8);
  FALL[u] = (v * v) >> 8;
}

function newState() {
  return {
    init: 0, acc: 0,
    k1: 0, k2: 512, k3: 0, k4: 15,
    lk: -999, gk: -999,
    TN: new Int8Array(NN), TX: new Uint8Array(NT), TY: new Uint8Array(NT), TC: new Uint8Array(NT), A0: 0,
    LX: new Int32Array(NN), LY: new Int32Array(NN), // the lay of the wire for this Knot, Q8
    DX: new Int32Array(NN), DY: new Int32Array(NN), // where hands have pulled it since, Q8
    PX: new Int32Array(NN), PY: new Int32Array(NN), // where it is, Q8
    lv: new Int32Array(NB), // filament level, Q4
    dead: new Uint8Array(NB), pop: new Uint8Array(NB),
    sst: new Uint8Array(NS), stt: new Int32Array(NS), ndead: new Int32Array(NS),
    // two strings plugged end to end, each with its own controller box: channel levels, twinkle timers, program order
    CL: new Int32Array(12), tw: new Int32Array(12), ts: new Uint8Array(12),
    order: new Uint8Array(14), oi: new Int32Array(2),
    prog: new Int32Array(2), progT: new Int32Array(2), ph: new Int32Array(2), step: new Int32Array(2),
    tugT: 120, tugN: 0, tugJ: 0, tugX: 0, tugY: 0, tugW: 1,
    looseT: 0, burnT: 0,
    dropT: 0, dropN: 0, gx: 0, gy: 0, // a scoop: ticks to the next, ticks of lifting left, where the hand holds it
    // sprites, rebuilt when Glass turns: four core directions 7x7 and the floor pool 11x11, Q8
    CORE: new Int32Array(4 * 49), POOL: new Int32Array(121),
    gr: new Int32Array(5), gg: new Int32Array(5), gb: new Int32Array(5), white: 0, pool: 0,
  };
}

// the lay of the wire for Knot k (-256..256): a walk with correlated turns, steered through a tour of
// the panel's 4 x 8 cells twice over, the second lap crossing the first
function lay(s, k) {
  const kp = k > 0 ? k : 0, kn = k < 0 ? -k : 0;
  const sp = 256 - ((kp * 150) >> 8); // how far the tour spreads from the middle, of 256
  const jit = 6 - ((kn * 5) >> 8); // how far a target strays in its cell, LEDs
  const gain = 8 + ((kp * 12) >> 8) - ((kn * 6) >> 8); // turn noise
  const reach = 5 + ((kn * 6) >> 8); // how near a target counts as reached, LEDs
  let t = 0;
  const tgx = (j) => {
    const c = s.TC[j];
    const x = 8 + ((c & 3) << 4) + (((s.TX[j] - 128) * jit) >> 7);
    return (32 << 8) + ((x - 32) * sp);
  };
  const tgy = (j) => {
    const c = s.TC[j];
    const y = 8 + ((c >> 2) << 4) + (((s.TY[j] - 128) * jit) >> 7);
    return (64 << 8) + ((y - 64) * sp);
  };
  let x = tgx(0), y = tgy(0), a = s.A0, w = 0, spent = 0;
  t = 1;
  for (let i = 0; i < NN; i++) {
    s.LX[i] = x; s.LY[i] = y;
    let tx = tgx(t), ty = tgy(t);
    // a target counts as reached when the wire comes near it, or after 24 steps, so the wire never circles one
    if (Math.abs(tx - x) + Math.abs(ty - y) < reach << 8 || ++spent > 24) {
      t = (t + 1) & (NT - 1);
      tx = tgx(t); ty = tgy(t);
      spent = 0;
    }
    const c = cosq(a >> 6), sn = sinq(a >> 6);
    // the target's side of the heading, scaled down to a turn
    let cross = ((c * ((ty - y) >> 4)) - (sn * ((tx - x) >> 4))) >> 14;
    if (cross > 160) cross = 160;
    if (cross < -160) cross = -160;
    w = ((w * 230) >> 8) + s.TN[i] * gain;
    a = (a + w + cross * 24) & 65535;
    x += (cosq(a >> 6) * STEP) >> 14;
    y += (sinq(a >> 6) * STEP) >> 14;
    // at the panel's edge the wire turns back in, the way it would off a wall, instead of running along it
    if (x < 512 || x > 15872) { x = x < 512 ? 512 : 15872; a = (32768 - a) & 65535; w = 0; }
    if (y < 512 || y > 32256) { y = y < 512 ? 512 : 32256; a = (65536 - a) & 65535; w = 0; }
  }
}

// the tour: two laps over the 32 cells, each a walk to a random unvisited neighbour that does not carry straight on
// when another is free, or the nearest unvisited
function tour(s) {
  const seen = new Uint8Array(32);
  let c = rndi(32), j = 0;
  for (let lap = 0; lap < 2; lap++) {
    seen.fill(0);
    for (let m = 0; m < 32; m++) {
      s.TC[j++] = c;
      seen[c] = 1;
      if (m === 31) break;
      const cx = c & 3, cy = c >> 2;
      const nb = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if ((dx || dy) && nx >= 0 && nx < 4 && ny >= 0 && ny < 8 && !seen[ny * 4 + nx]) nb.push(ny * 4 + nx);
      }
      // a neighbour straight on is passed over when another is free, so the wire does not run along a row of cells
      if (nb.length > 1 && m > 0) {
        const pc = s.TC[j - 2], sx = cx - (pc & 3), sy = cy - (pc >> 2);
        const k = nb.indexOf((cy + sy) * 4 + cx + sx);
        if (k >= 0) nb.splice(k, 1);
      }
      if (nb.length) c = nb[rndi(nb.length)];
      else {
        let best = 99, bc = 0;
        for (let q = 0; q < 32; q++) {
          if (seen[q]) continue;
          const d = Math.abs((q & 3) - cx) + Math.abs((q >> 2) - cy);
          if (d < best) { best = d; bc = q; }
        }
        c = bc;
      }
    }
  }
}

function sprites(s, g) {
  // g: Glass, -256..256. Below 0 the glass clears toward warm white and the filament shows whiter through it; above 0 it is painted, bigger and softer
  const gm = g < 0 ? g + 256 : 256;
  const gp = g > 0 ? g : 0;
  for (let i = 0; i < 5; i++) {
    const paint = 256 - ((gp * 60) >> 8);
    s.gr[i] = ((CLEAR[0] * (256 - gm) + GLASS[i][0] * gm) >> 8) * paint >> 8;
    s.gg[i] = ((CLEAR[1] * (256 - gm) + GLASS[i][1] * gm) >> 8) * paint >> 8;
    s.gb[i] = ((CLEAR[2] * (256 - gm) + GLASS[i][2] * gm) >> 8) * paint >> 8;
  }
  s.white = 120 - ((gp * 120) >> 8) + (g < 0 ? ((-g) * 100) >> 8 : 0); // the filament's white in the core, of 256
  s.pool = 40 + ((gp * 48) >> 8);
  const sl = 300 + ((gp * 140) >> 8), ss = 190 + ((gp * 200) >> 8); // core sigma along and across, Q8 LEDs
  const il = idiv(65536, sl), is = idiv(65536, ss);
  for (let o = 0; o < 4; o++) {
    for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) {
      // along and across the wire for direction o (0 across the panel, 1 down-right, 2 down, 3 down-left)
      let al, ac;
      if (o === 0) { al = u << 8; ac = v << 8; }
      else if (o === 2) { al = v << 8; ac = u << 8; }
      else if (o === 1) { al = (u + v) * 181; ac = (v - u) * 181; }
      else { al = (v - u) * 181; ac = (u + v) * 181; }
      const pa = (al * il) >> 8, pc = (ac * is) >> 8; // over sigma, Q8
      const q = (pa * pa + pc * pc) >> 11; // (d/sigma)^2 / 2 in 64ths, the index into EXPT
      s.CORE[o * 49 + (v + 3) * 7 + u + 3] = q < 1024 ? EXPT[q] >> 8 : 0;
    }
  }
  const sp = 520 + ((gp * 220) >> 8), ip = idiv(65536, sp);
  for (let v = -5; v <= 5; v++) for (let u = -5; u <= 5; u++) {
    const pu = ((u << 8) * ip) >> 8, pv = ((v << 8) * ip) >> 8;
    const q = (pu * pu + pv * pv) >> 11;
    s.POOL[(v + 5) * 11 + u + 5] = q < 1024 ? EXPT[q] >> 8 : 0;
  }
}

function shuffle(s, z) {
  const o = z * 7;
  for (let i = 0; i < 7; i++) s.order[o + i] = i;
  for (let i = 6; i > 0; i--) {
    const j = rndi(i + 1);
    const t = s.order[o + i]; s.order[o + i] = s.order[o + j]; s.order[o + j] = t;
  }
  s.oi[z] = 0;
}

function nextProgram(s, z) {
  if (s.oi[z] >= 7) shuffle(s, z);
  s.prog[z] = s.order[z * 7 + s.oi[z]++];
  s.progT[z] = 240 + rndi(180);
  s.ph[z] = 0; s.step[z] = 0;
}

// string z's controller: each channel's drive this tick, 0..256, into CL[z * 6 ..]
function controller(s, z, n) {
  const CL = s.CL, o = z * 6;
  if (--s.progT[z] <= 0) nextProgram(s, z);
  const p = s.prog[z];
  const ph = ++s.ph[z];
  if (p === 0) { for (let c = 0; c < n; c++) CL[o + c] = 256; }
  else if (p === 1) { // waves run along the channels
    for (let c = 0; c < n; c++) CL[o + c] = 24 + ((232 * (16384 + sinq(ph * 9 - idiv(c * 1024, n)))) >> 15);
  } else if (p === 2) { // in sequence, one channel at a time; a string on one channel blinks, three steps on and one off
    if (ph % 8 === 0) s.step[z]++;
    const st = s.step[z];
    for (let c = 0; c < n; c++) CL[o + c] = n === 1 ? ((st & 3) ? 256 : 40) : (st % n === c ? 256 : 0);
  } else if (p === 3) { // all glow up and down slowly together
    const v = 72 + ((184 * (16384 - cosq(ph * 6))) >> 15);
    for (let c = 0; c < n; c++) CL[o + c] = v;
  } else if (p === 4) { // a fast chase, then flashes
    const m = ph % 120;
    if (m < 90) {
      if (m % 3 === 0) s.step[z]++;
      const st = s.step[z];
      for (let c = 0; c < n; c++) CL[o + c] = n === 1 ? ((st & 1) ? 256 : 60) : (st % n === c ? 256 : 20);
    } else {
      const on = ((m - 90) >> 2) & 1 ? 60 : 256;
      for (let c = 0; c < n; c++) CL[o + c] = on;
    }
  } else if (p === 5) { // a slow crossfade round the channels
    for (let c = 0; c < n; c++) {
      const v = cosq(ph * 3 - idiv(c * 1024, n));
      CL[o + c] = 56 + (v > 0 ? (200 * v) >> 14 : 0);
    }
  } else { // twinkle: each channel flips at its own random times, though the last one lit waits for another
    for (let c = 0; c < n; c++) {
      if (--s.tw[o + c] <= 0) {
        let on = 0;
        for (let d = 0; d < n; d++) on += s.ts[o + d];
        if (!(s.ts[o + c] && on === 1 && n > 1)) s.ts[o + c] ^= 1;
        s.tw[o + c] = 3 + rndi(18);
      }
      CL[o + c] = s.ts[o + c] ? 256 : 36;
    }
  }
}

function tick(s) {
  const n = CHN[(s.k2 + 128) >> 8];
  controller(s, 0, n);
  controller(s, 1, n);

  // hands at the heap
  const r = s.k3 + 256;
  if (s.tugN > 0) {
    s.tugN--;
    const j = s.tugJ, wd = s.tugW, iw = idiv(65536, wd);
    const lo = j - wd < 0 ? 0 : j - wd, hi = j + wd >= NN ? NN - 1 : j + wd;
    for (let i = lo; i <= hi; i++) {
      const u = ((i < j ? j - i : i - j) * iw) >> 8;
      if (u > 256) continue;
      const f = FALL[u];
      const dx = s.DX[i] + ((s.tugX * f) >> 8), dy = s.DY[i] + ((s.tugY * f) >> 8);
      const x = s.LX[i] + dx, y = s.LY[i] + dy, ox = s.LX[i] + s.DX[i], oy = s.LY[i] + s.DY[i];
      // the floor runs on past the panel's edge, eight LEDs out of sight, and wire dragged further stays where it lies
      if ((x >= -2048 || x > ox) && (x <= 18432 || x < ox)) s.DX[i] = dx;
      if ((y >= -2048 || y > oy) && (y <= 34816 || y < oy)) s.DY[i] = dy;
    }
    if (s.tugN === 0 && rndi(512) < 6 + (r >> 4)) loosen(s, ((j >> 1) >= NB ? NB - 1 : j >> 1) / SECT | 0);
  } else if (r >= 16 && s.dropN === 0 && --s.tugT <= 0) {
    s.tugT = tugGap(r);
    const j = rndi(NN);
    s.tugJ = j;
    const amp = idiv((16 + rndi(24)) * (64 + r), 320) << 8; // how far the loop goes, Q8
    s.tugN = 30 + rndi(40);
    // the hand drags the loop amp in a random direction; a pull that would carry it off the panel goes back in
    const a = rndi(1024);
    let tx = s.PX[j] + ((cosq(a) * (amp >> 6)) >> 8), ty = s.PY[j] + ((sinq(a) * (amp >> 6)) >> 8);
    if (tx < 1024) tx = 2048 - tx;
    if (tx > 15360) tx = 30720 - tx;
    if (ty < 1024) ty = 2048 - ty;
    if (ty > 31744) ty = 63488 - ty;
    tx = tx < 1024 ? 1024 : tx > 15360 ? 15360 : tx;
    ty = ty < 1024 ? 1024 : ty > 31744 ? 31744 : ty;
    s.tugX = idiv(tx - s.PX[j], s.tugN);
    s.tugY = idiv(ty - s.PY[j], s.tugN);
    s.tugW = 30 + rndi(50);
  }
  // now and then a hand scoops the whole string up, so it gathers in toward the hand, two thirds of the way, and
  // drops it in a new heap
  if (s.dropN > 0) {
    for (let i = 0; i < NN; i++) {
      s.DX[i] += ((s.gx - s.LX[i] - s.DX[i]) * 7) >> 8;
      s.DY[i] += ((s.gy - s.LY[i] - s.DY[i]) * 7) >> 8;
    }
    if (--s.dropN === 0) {
      reseed(s);
      lay(s, s.k1);
      s.DX.fill(0); s.DY.fill(0);
    }
  } else if (r >= 16 && s.tugN === 0 && --s.dropT <= 0) {
    s.dropT = dropGap(r);
    const j = rndi(NN);
    s.gx = s.PX[j]; s.gy = s.PY[j];
    s.dropN = LIFT;
  }
  for (let i = 0; i < NN; i++) {
    s.PX[i] += (s.LX[i] + s.DX[i] - s.PX[i]) >> 3;
    s.PY[i] += (s.LY[i] + s.DY[i] - s.PY[i]) >> 3;
  }

  // a bulb works loose now and then; a section that was dark comes back flickering
  if (--s.looseT <= 0) { s.looseT = 1800 + rndi(2700); loosen(s, rndi(NS)); }
  for (let q = 0; q < NS; q++) {
    if (s.sst[q] === 1 && --s.stt[q] <= 0) { s.sst[q] = 2; s.stt[q] = 24; }
    else if (s.sst[q] === 2 && --s.stt[q] <= 0) s.sst[q] = 0;
  }
  // a filament burns out now and then, and after five in one section a hand changes a bulb
  if (--s.burnT <= 0) {
    s.burnT = 1500 + rndi(3000);
    const b = rndi(NB), q = (b / SECT) | 0;
    if (s.ndead[q] >= 5) {
      for (let i = 0; i < SECT; i++) {
        const d = q * SECT + ((b + i) % SECT);
        if (s.dead[d]) { s.dead[d] = 0; s.ndead[q]--; break; }
      }
    } else if (!s.dead[b]) { s.pop[b] = 4; }
  }

  // the filaments
  for (let b = 0; b < NB; b++) {
    const q = (b / SECT) | 0;
    let d;
    if (s.pop[b]) {
      d = 320;
      if (--s.pop[b] === 0) { s.dead[b] = 1; s.ndead[q]++; }
    } else if (s.dead[b] || s.sst[q] === 1 || (s.sst[q] === 2 && !((FLICK >> s.stt[q]) & 1))) d = 0;
    else {
      d = s.CL[(b < NB / 2 ? 0 : 6) + (b % NB2) % n];
      d = idiv(d * SECT, SECT - s.ndead[q]);
      if (d > 300) d = 300;
    }
    const t = d << 4, lv = s.lv[b];
    s.lv[b] = t > lv ? lv + (((t - lv) * 150) >> 8) : lv + (((t - lv) * 96) >> 8);
  }
}

// a new heap: the turns, the targets, the tour and the first heading drawn again
function reseed(s) {
  for (let i = 0; i < NN; i++) s.TN[i] = (rnd32() >>> 24) - 128;
  for (let i = 0; i < NT; i++) { s.TX[i] = rnd32() >>> 24; s.TY[i] = rnd32() >>> 24; }
  tour(s);
  s.A0 = rndi(65536);
}

// ticks to the next scoop, for r = Tug + 256
function dropGap(r) {
  return idiv((200 + idiv(307200, r)) * (128 + rndi(256)), 256);
}

// ticks to the next pull, for r = Tug + 256
function tugGap(r) {
  return idiv((10 + idiv(10240, r)) * (128 + rndi(256)), 256);
}

// a bulb works loose in section q, unless a section is dark already: a hand is looking for that one
function loosen(s, q) {
  for (let k = 0; k < NS; k++) if (s.sst[k] === 1) return;
  if (s.sst[q] !== 0) return;
  s.sst[q] = 1;
  s.stt[q] = 90 + rndi(150);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    reseed(s);
    for (let c = 0; c < 12; c++) s.tw[c] = 1 + rndi(12);
    s.oi[0] = 7; s.oi[1] = 7;
    s.tugT = s.k3 + 256 >= 16 ? tugGap(s.k3 + 256) >> 1 : 1;
    s.looseT = 1200 + rndi(3600);
    s.burnT = 600 + rndi(2400);
    s.dropT = s.k3 + 256 >= 16 ? 900 + (dropGap(s.k3 + 256) >> 1) : 1;
    lay(s, s.k1);
    s.lk = s.k1;
    for (let i = 0; i < NN; i++) { s.PX[i] = s.LX[i]; s.PY[i] = s.LY[i]; }
    for (let t = 0; t < WARM; t++) tick(s);
    // string A opens on its sequence, string B somewhere in its own cycle
    s.prog[0] = 2; s.progT[0] = 300; s.ph[0] = 0; s.step[0] = 0;
    nextProgram(s, 1);
    s.progT[1] = 60 + rndi(240);
  }
  if (s.k1 !== s.lk) { lay(s, s.k1); s.lk = s.k1; }
  if (s.k4 !== s.gk) { sprites(s, s.k4); s.gk = s.k4; }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

const FB = new Int32Array(W * H * 3);

export function draw(display, params) {
  const s = params.st;
  FB.fill(0);
  if (!s || !s.init) return;

  // the wire: dark green, lit for a bulb's length either side of a lit bulb
  for (let i = 0; i < NN - 1; i++) {
    const b = (i - 1) >> 1;
    const bb = b < 0 ? 0 : b >= NB ? NB - 1 : b;
    const f = s.lv[bb] >> 4;
    const ci = bb % 5;
    const lr = 3 + ((s.gr[ci] * f) >> 13), lg = 7 + ((s.gg[ci] * f) >> 13), lb = 3 + ((s.gb[ci] * f) >> 13);
    const x0 = s.PX[i], y0 = s.PY[i], x1 = s.PX[i + 1], y1 = s.PY[i + 1];
    for (let k = 0; k < 3; k++) {
      const x = (x0 + (((x1 - x0) * k) / 3 | 0) + 128) >> 8, y = (y0 + (((y1 - y0) * k) / 3 | 0) + 128) >> 8;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const q = (y * W + x) * 3;
      if (FB[q + 1] < lg) { FB[q] = lr; FB[q + 1] = lg; FB[q + 2] = lb; }
    }
  }

  for (let b = 0; b < NB; b++) {
    const f = s.lv[b] >> 4;
    if (f < 3) continue;
    const n = 2 * b + 1;
    const bx = (s.PX[n] + 128) >> 8, by = (s.PY[n] + 128) >> 8;
    const ci = b % 5;
    const er = (s.gr[ci] * FR[f]) >> 8, eg = (s.gg[ci] * FG[f]) >> 8, eb = (s.gb[ci] * FBL[f]) >> 8;
    // the pool on the floor
    const pk = s.pool;
    const pr = (er * pk) >> 8, pg = (eg * pk) >> 8, pb = (eb * pk) >> 8;
    for (let v = -5; v <= 5; v++) {
      const y = by + v;
      if (y < 0 || y >= H) continue;
      for (let u = -5; u <= 5; u++) {
        const x = bx + u;
        if (x < 0 || x >= W) continue;
        const k = s.POOL[(v + 5) * 11 + u + 5];
        const q = (y * W + x) * 3;
        FB[q] += (pr * k) >> 8; FB[q + 1] += (pg * k) >> 8; FB[q + 2] += (pb * k) >> 8;
      }
    }
    // the core, long along the wire, white where the filament shows
    let dx = s.PX[n + 1] - s.PX[n - 1], dy = s.PY[n + 1] - s.PY[n - 1];
    if (dx < 0) { dx = -dx; dy = -dy; }
    const ady = dy < 0 ? -dy : dy;
    const o = ady * 5 < dx * 2 ? 0 : dx * 5 < ady * 2 ? 2 : dy > 0 ? 1 : 3;
    const wk = s.white, fw = (FR[f] * wk) >> 8;
    const cr = er + fw, cg = eg + ((FG[f] * wk) >> 8), cb = eb + ((FBL[f] * wk) >> 8);
    for (let v = -3; v <= 3; v++) {
      const y = by + v;
      if (y < 0 || y >= H) continue;
      for (let u = -3; u <= 3; u++) {
        const x = bx + u;
        if (x < 0 || x >= W) continue;
        const k = s.CORE[o * 49 + (v + 3) * 7 + u + 3];
        if (!k) continue;
        const q = (y * W + x) * 3;
        FB[q] += (cr * k) >> 8; FB[q + 1] += (cg * k) >> 8; FB[q + 2] += (cb * k) >> 8;
      }
    }
  }

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    const r = FB[q], g = FB[q + 1], b = FB[q + 2];
    display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
  }
}
