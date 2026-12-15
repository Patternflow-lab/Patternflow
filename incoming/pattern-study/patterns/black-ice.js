// ===== Patternflow pattern =====
// Title:   Black Ice
// Family:  lakecrack
// Idea:    Clear lake ice, black because the eye goes straight through it to the deep water, shrinks as the night gets colder and splits: a crack runs across the sheet in a fraction of a second, flashes white, then freezes shut over minutes into a pale seam, so the net of cracks is always being redrawn while dry snow blows across in streamers and catches in the old seams.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 512; floating lake ice contracts as it cools (about 5e-5 per kelvin) and cracks run from the weakest places at a large fraction of the speed of sound in ice, the open water in a crack freezes again within minutes, and a hole in the sheet gathers the stress so cracks start at its rim
// Round:   512
// ===============================
// @matrix 64x128
// @knobs Snap=-1..1, Holes=0..4, Strain=-1..1, Powder=-1..1
//
// Knob 1: Snap. How the ice breaks. At -1 it is warm and soft and crazes into short wavering cracks that fork again and again; at the opening a crack runs a hand or two and forks now and then; at 1 it is cold and brittle and each crack shoots straight across the whole sheet, all of them leaning the same way.
// Knob 2: Holes. How many holes are open in the sheet, none to four. Each is black water with a rim of slush, and the stress gathers there, so cracks start at its rim and run out like spokes.
// Knob 3: Strain. How hard the cold pulls. At -1 the night is mild, a crack comes every few seconds and the old seams heal between them; at 1 the ice crackles all the time and a long crack booms across the panel every few seconds.
// Knob 4: Powder. How much dry snow lies on the ice. At -1 the ice is bare and black; at the opening a few streamers blow across and snow catches in the old seams; at 1 the ice is under a drifting white cover and every new crack shows as a dark line of water wicking up into the snow.

const W = 64;
const H = 128;
const STEP = 16; // ms a step
const GW = 16; // stress grid, 4 by 4 LEDs a cell
const GH = 32;
const MT = 40; // crack tips running at once
const NH = 4; // holes
const MAXAGE = 7400; // steps a seam stays before it has healed away, about two minutes
const OPEN = 1600; // steps a crack stays open water that stops the next crack, about 25 s
const PREFILL = 3750; // steps run before the first frame, 60 s

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// a crack's cross-section: weight by squared distance from its line in 1/64 LED^2, out to 1.5 LED
const WT = new Uint8Array(160);
for (let i = 0; i < 160; i++) {
  const u = i < 144 ? 144 - i : 0;
  WT[i] = Math.floor((255 * u * u) / 20736);
}

// how bright a crack is by its age in steps: a flash, a fresh white seam, then healing
const TA = new Uint8Array(256); // ages 0..255
const TB = new Uint8Array(64); // ages 256.. in steps of 128
for (let a = 0; a < 256; a++) {
  if (a < 8) TA[a] = 255;
  else if (a < 40) TA[a] = 255 - (((a - 8) * 85) >> 5); // 255 -> 170 in 0.6 s
  else TA[a] = 170 - ((((a - 40) * 50) / 216) | 0); // 170 -> 120 by 4 s
}
for (let i = 0; i < 64; i++) {
  // 120 at 4 s, 50 by 20 s, 22 by a minute, gone by two
  let v;
  if (i < 8) v = 120 - ((i * 70) >> 3);
  else if (i < 28) v = 50 - ((((i - 8) * 28) / 20) | 0);
  else if (i < 57) v = 22 - ((((i - 28) * 22) / 29) | 0);
  else v = 0;
  TB[i] = v < 0 ? 0 : v;
}

// crack light: bluish where faint, white where bright
const CR = new Uint8Array(256);
const CG = new Uint8Array(256);
const CB = new Uint8Array(256);
for (let c = 0; c < 256; c++) {
  CR[c] = (c * (120 + ((c * 135) >> 8))) >> 8;
  CG[c] = (c * (180 + ((c * 75) >> 8))) >> 8;
  CB[c] = (c * (232 + ((c * 23) >> 8))) >> 8;
}

// the glint of the low moon on the ice, by squared distance in steps of 8 LED^2
const GL = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) {
  const d = 900 + i * 8;
  const g = Math.floor((255 * 810000) / (d * d));
  GL[i] = g > 255 ? 255 : g;
}

// how hard the cold pulls, Q8, at Strain -1, -0.75, ... 1: two to the power 2k
const PULL = new Int32Array([64, 91, 128, 181, 256, 362, 512, 724, 1024, 1024]);

let rs = 1;
const rnd = () => {
  let x = rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  rs = x >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Newton from a power of two at or above the root
function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x < n) x <<= 1;
  let y = (x + ((n / x) | 0)) >> 1;
  while (y < x) {
    x = y;
    y = (x + ((n / x) | 0)) >> 1;
  }
  return x;
}

function newState() {
  return {
    built: false,
    first: true,
    filled: false,
    tr: 0,
    acc: 0,
    now: 0, // steps since the start
    k1s: 0,
    k2s: 2048,
    k3s: 0,
    k4s: 0,
    REL: new Int32Array(GW * GH), // the step a crack last ran through each cell
    na: 0, // the next crack's clock, Q16
    nth: 65536,
    BIRTH: new Uint16Array(W * H), // the step a crack passed each LED
    WGT: new Uint8Array(W * H), // how much of that crack lies on the LED
    IDM: new Uint8Array(W * H), // which crack it was
    BASE: new Uint8Array(W * H * 3), // the ice itself, worked out once
    FB: new Uint8Array(W * H * 3),
    NZ: new Uint8Array(64 * 64), // smooth noise that tiles
    // crack tips
    nt: 0,
    TX: new Int32Array(MT), // Q8 LED
    TY: new Int32Array(MT),
    TAN: new Int32Array(MT), // heading, 16384 a turn
    TL: new Int32Array(MT), // LEDs left to run
    TWD: new Int32Array(MT), // width 0..255
    TID: new Int32Array(MT),
    TT: new Int32Array(MT), // how far the heading wanders a LED
    TBR: new Int32Array(MT), // chance of a fork a LED, of 65536
    cid: 1,
    sweep: 0,
    // holes
    HX: new Int32Array(NH), // Q8
    HY: new Int32Array(NH),
    HR: new Int32Array(NH), // radius Q8
    HS: new Int32Array(NH), // each rim's clock, Q16
    HT: new Int32Array(NH),
    // the long boom, its clock Q16
    br: 0,
    bth: 65536,
    // slow rhythms, 65536 a turn
    pc1: 0,
    pc2: 0,
    pg1: 0,
    pg2: 0,
    pw1: 0,
    pw2: 0,
    axis: 0, // the way long cracks lean, 16384 a turn
    offU: 0, // how far the snow has blown, Q8 LED
    DX2: new Int32Array(W),
    DY2: new Int32Array(H),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  // noise: an 8 by 8 lattice of random heights, smoothed, tiling at 64
  const L = new Uint8Array(64);
  for (let i = 0; i < 64; i++) L[i] = rnd() & 255;
  for (let y = 0; y < 64; y++) {
    const gy = y >> 3;
    const fy = y & 7;
    const sy = (fy * fy * (24 - 2 * fy)) >> 3; // smoothstep 3f^2 - 2f^3 over eighths, 0..64
    for (let x = 0; x < 64; x++) {
      const gx = x >> 3;
      const fx = x & 7;
      const sx = (fx * fx * (24 - 2 * fx)) >> 3;
      const a = L[gy * 8 + gx];
      const b = L[gy * 8 + ((gx + 1) & 7)];
      const c = L[((gy + 1) & 7) * 8 + gx];
      const d = L[((gy + 1) & 7) * 8 + ((gx + 1) & 7)];
      const top = a * 64 + (b - a) * sx;
      const bot = c * 64 + (d - c) * sx;
      st.NZ[y * 64 + x] = (top * 64 + (bot - top) * sy) >> 12;
    }
  }
  // the ice: dark water seen through it, a few milky patches of refrozen slush, some frozen bubbles
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const n1 = st.NZ[((y >> 1) & 63) * 64 + ((x >> 1) & 63)];
      const n2 = st.NZ[((y + 17) & 63) * 64 + ((x + 29) & 63)];
      const d = (n1 * 3 + n2) >> 2;
      let r = 3 + ((d * 8) >> 8);
      let g = 15 + ((d * 15) >> 8);
      let b = 28 + ((d * 22) >> 8);
      const n3 = st.NZ[(((y >> 2) + 40) & 63) * 64 + (((x >> 2) + 11) & 63)];
      if (n3 > 196) {
        const m = (n3 - 196) * 4 > 200 ? 200 : (n3 - 196) * 4;
        r += (m * 30) >> 8;
        g += (m * 36) >> 8;
        b += (m * 40) >> 8;
      }
      const o = (y * W + x) * 3;
      st.BASE[o] = r;
      st.BASE[o + 1] = g;
      st.BASE[o + 2] = b;
    }
  }
  for (let k = 0; k < 11; k++) {
    let bx = 4 + (rnd() % 56);
    let by = 4 + (rnd() % 120);
    const n = 2 + (rnd() % 3);
    for (let j = 0; j < n; j++) {
      const rr = 6 + (rnd() % 5); // radius in quarters of a LED
      const lift = 56 - j * 12;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const px = bx + dx;
          const py = by + dy;
          if (px < 0 || py < 0 || px >= W || py >= H) continue;
          const q = dx * dx * 16 + dy * dy * 16;
          if (q >= rr * rr) continue;
          const o = (py * W + px) * 3;
          const e = ((lift * (rr * rr - q)) / (rr * rr)) | 0;
          st.BASE[o] = st.BASE[o] + e > 255 ? 255 : st.BASE[o] + e;
          st.BASE[o + 1] = st.BASE[o + 1] + e + 6 > 255 ? 255 : st.BASE[o + 1] + e + 6;
          st.BASE[o + 2] = st.BASE[o + 2] + e + 12 > 255 ? 255 : st.BASE[o + 2] + e + 12;
        }
      bx += (rnd() % 3) - 1;
      by += 1 + (rnd() % 2);
    }
  }
  for (let i = 0; i < GW * GH; i++) st.REL[i] = -(rnd() % 4000);
  for (let i = 0; i < NH; i++) {
    st.HX[i] = (10 + (rnd() % 44)) << 8;
    st.HY[i] = (14 + i * 28 + (rnd() % 16)) << 8;
    st.HR[i] = 640 + (rnd() % 320);
    st.HT[i] = 32768 + (rnd() & 65535);
    st.HS[i] = rnd() & 32767;
  }
  st.pc1 = rnd() & 65535;
  st.pc2 = rnd() & 65535;
  st.pg1 = rnd() & 65535;
  st.pg2 = rnd() & 65535;
  st.pw1 = rnd() & 65535;
  st.pw2 = rnd() & 65535;
  st.axis = rnd() & 16383;
  st.bth = 32768 + (rnd() & 65535);
  st.nth = 32768 + (rnd() & 65535);
  st.built = true;
}

function stamp(st, tx, ty, w, id) {
  const cx = tx >> 8;
  const cy = ty >> 8;
  const now16 = st.now & 0xffff;
  for (let dy = -1; dy <= 1; dy++) {
    const py = cy + dy;
    if (py < 0 || py >= H) continue;
    const fy = (py << 8) + 128 - ty;
    for (let dx = -1; dx <= 1; dx++) {
      const px = cx + dx;
      if (px < 0 || px >= W) continue;
      const fx = (px << 8) + 128 - tx;
      const q = (fx * fx + fy * fy) >> 10;
      if (q >= 144) continue;
      const n = (WT[q] * w) >> 8;
      if (n === 0) continue;
      const o = py * W + px;
      const ow = st.WGT[o];
      if (ow) {
        const age = (now16 - st.BIRTH[o]) & 0xffff;
        const I = age < 256 ? TA[age] : age < MAXAGE ? TB[(age - 256) >> 7] : 0;
        if (n <= (I * ow) >> 8) continue;
      }
      st.BIRTH[o] = now16;
      st.WGT[o] = n;
      st.IDM[o] = id;
    }
  }
}

function addTip(st, x, y, a, len, w, id, tt, tb) {
  if (st.nt >= MT) return;
  const i = st.nt++;
  st.TX[i] = x;
  st.TY[i] = y;
  st.TAN[i] = a & 16383;
  st.TL[i] = len;
  st.TWD[i] = w;
  st.TID[i] = id;
  st.TT[i] = tt;
  st.TBR[i] = tb;
}

function nextId(st) {
  st.cid = (st.cid + 1) & 255;
  if (st.cid === 0) st.cid = 1;
  return st.cid;
}

// what Snap asks of a new crack: wander, fork chance, length, width, spread about the lean
function habit(st, out) {
  const k = st.k1s;
  if (k < 0) {
    const m = -k;
    out[0] = 300 + ((m * 600) >> 12);
    out[1] = 700 + ((m * 1900) >> 12);
    out[2] = 40 - ((m * 28) >> 12);
    out[3] = 70 - ((m * 46) >> 12);
    out[4] = 220 - ((m * 50) >> 12);
    out[5] = 2276 + ((m * 5916) >> 12);
  } else {
    out[0] = 300 - ((k * 240) >> 12);
    out[1] = 700 - ((k * 550) >> 12);
    out[2] = 40 + ((k * 70) >> 12);
    out[3] = 70 + ((k * 60) >> 12);
    out[4] = 220 + ((k * 35) >> 12);
    out[5] = 2276 - ((k * 1593) >> 12);
  }
}
const HAB = new Int32Array(6);

function holeAt(st, x, y, nh) {
  for (let i = 0; i < nh; i++) {
    const dx = (x - st.HX[i]) >> 4;
    const dy = (y - st.HY[i]) >> 4;
    const r = st.HR[i] >> 4;
    if (dx * dx + dy * dy < r * r) return true;
  }
  return false;
}

function runTips(st, nh) {
  const now16 = st.now & 0xffff;
  let i = 0;
  while (i < st.nt) {
    let alive = true;
    for (let s = 0; s < 6 && alive; s++) {
      const turn = ((((rnd() & 255) - 128) * st.TT[i]) >> 7);
      st.TAN[i] = (st.TAN[i] + turn) & 16383;
      const ai = st.TAN[i] >> 4;
      const nx = st.TX[i] + (SIN[(ai + 256) & 1023] >> 6);
      const ny = st.TY[i] + (SIN[ai] >> 6);
      if (nx < -512 || ny < -512 || nx >= (W + 2) << 8 || ny >= (H + 2) << 8 || st.TL[i] <= 0) {
        alive = false;
        break;
      }
      const cx = nx >> 8;
      const cy = ny >> 8;
      if (cx >= 0 && cy >= 0 && cx < W && cy < H) {
        const o = cy * W + cx;
        if (st.IDM[o] !== st.TID[i] && st.WGT[o] >= 120) {
          const age = (now16 - st.BIRTH[o]) & 0xffff;
          if (age < OPEN || (rnd() & 255) < 24) {
            stamp(st, nx, ny, st.TWD[i], st.TID[i]);
            alive = false;
            break;
          }
        }
        if (nh > 0 && holeAt(st, nx, ny, nh)) {
          alive = false;
          break;
        }
        st.REL[(cy >> 2) * GW + (cx >> 2)] = st.now;
      }
      st.TX[i] = nx;
      st.TY[i] = ny;
      st.TL[i]--;
      stamp(st, nx, ny, st.TWD[i], st.TID[i]);
      if ((rnd() & 65535) < st.TBR[i] && st.TL[i] > 6 && st.nt < MT) {
        const side = rnd() & 1 ? 1 : -1;
        const da = 900 + (rnd() % 1100);
        const len = (st.TL[i] * (96 + (rnd() & 127))) >> 8;
        addTip(st, nx, ny, st.TAN[i] + side * da, len, (st.TWD[i] * 3) >> 2, st.TID[i], st.TT[i], st.TBR[i]);
      }
    }
    if (!alive) {
      st.nt--;
      st.TX[i] = st.TX[st.nt];
      st.TY[i] = st.TY[st.nt];
      st.TAN[i] = st.TAN[st.nt];
      st.TL[i] = st.TL[st.nt];
      st.TWD[i] = st.TWD[st.nt];
      st.TID[i] = st.TID[st.nt];
      st.TT[i] = st.TT[st.nt];
      st.TBR[i] = st.TBR[st.nt];
    } else i++;
  }
}

function step(st) {
  st.now++;
  const nh = (st.k2s + 512) >> 10 > NH ? NH : (st.k2s + 512) >> 10;
  // the cold comes and goes on two slow swells, with mild spells between
  st.pc1 = (st.pc1 + 31) & 65535;
  st.pc2 = (st.pc2 + 13) & 65535;
  let cold = 4096 + ((SIN[st.pc1 >> 6] * 5) >> 4) + ((SIN[st.pc2 >> 6] * 3) >> 4);
  if (cold < 300) cold = 300;
  // Strain sets the pull
  const kq = st.k3s + 4096;
  const pi = kq >> 10;
  const pf = kq & 1023;
  const pull = PULL[pi] + (((PULL[pi + 1] - PULL[pi]) * pf) >> 10);
  const lam = (((472 * pull) >> 8) * cold) >> 12; // cracks a step, Q16: about one in two seconds at the opening
  habit(st, HAB);
  // a crack starts where none has run for longest, two tips running opposite ways
  st.na += lam;
  if (st.na > 262144) st.na = 262144;
  if (st.na >= st.nth && st.nt < MT - 4) {
    st.na -= st.nth;
    st.nth = 32768 + (rnd() & 65535);
    let best = 0;
    let bc = 0;
    for (let k = 0; k < 16; k++) {
      const c = rnd() & (GW * GH - 1);
      const age = st.now - st.REL[c];
      if (age > best) {
        best = age;
        bc = c;
      }
    }
    st.REL[bc] = st.now;
    const x = (((bc & 15) << 2) << 8) + (rnd() & 1023);
    const y = (((bc >> 4) << 2) << 8) + (rnd() & 1023);
    if (!(nh > 0 && holeAt(st, x, y, nh))) {
      const a = st.axis + (((rnd() & 65535) * HAB[5] * 2) >> 16) - HAB[5] + 4096;
      const id = nextId(st);
      const len = HAB[2] + (rnd() % HAB[3]);
      addTip(st, x, y, a, len, HAB[4], id, HAB[0], HAB[1]);
      addTip(st, x, y, a + 8192, len, HAB[4], id, HAB[0], HAB[1]);
    }
  }
  // the holes gather stress at their rims and crack out like spokes
  for (let h = 0; h < nh; h++) {
    st.HS[h] += (lam * 3) >> 3;
    if (st.HS[h] > 262144) st.HS[h] = 262144;
    if (st.HS[h] < st.HT[h] || st.nt >= MT - 2) continue;
    st.HS[h] -= st.HT[h];
    st.HT[h] = 32768 + (rnd() & 65535);
    const a = rnd() & 16383;
    const ai = a >> 4;
    const r = st.HR[h] + 160;
    const x = st.HX[h] + ((SIN[(ai + 256) & 1023] * (r >> 4)) >> 10);
    const y = st.HY[h] + ((SIN[ai] * (r >> 4)) >> 10);
    addTip(st, x, y, a, HAB[2] + (rnd() % HAB[3]), HAB[4], nextId(st), HAB[0], HAB[1]);
  }
  // now and then the long boom: one crack the length of the panel
  st.br += lam >> 5;
  if (st.br > 262144) st.br = 262144;
  if (st.br >= st.bth && st.nt < MT - 2) {
    st.br -= st.bth;
    st.bth = 32768 + (rnd() & 65535);
    const top = rnd() & 1;
    const x = (8 + (rnd() % 48)) << 8;
    const lean = (rnd() & 2047) - 1024 + (((st.axis & 4095) - 2048) >> 2);
    const a = (top ? 4096 : 12288) + lean;
    addTip(st, x, top ? -256 : (H << 8) + 255, a, 220, 255, nextId(st), 50 + (HAB[0] >> 2), 500);
  }
  runTips(st, nh);
  // the lean of the long cracks swings slowly
  st.axis = (st.axis + 1 + (st.now & 1)) & 16383;
  // healed seams fade out of the record, two rows a step
  const now16 = st.now & 0xffff;
  for (let r = 0; r < 2; r++) {
    const row = st.sweep;
    st.sweep = (st.sweep + 1) & (H - 1);
    for (let x = 0; x < W; x++) {
      const o = row * W + x;
      if (st.WGT[o] && ((now16 - st.BIRTH[o]) & 0xffff) >= MAXAGE) {
        st.WGT[o] = 0;
        st.IDM[o] = 0;
      }
    }
  }
  // glint and wind drift
  st.pg1 = (st.pg1 + 7) & 65535;
  st.pg2 = (st.pg2 + 5) & 65535;
  st.pw1 = (st.pw1 + 11) & 65535;
  st.pw2 = (st.pw2 + 4) & 65535;
  const gust = 40 + ((SIN[st.pw1 >> 6] + 16384) >> 9); // Q8 LED a step: 0.16..0.41
  st.offU = (st.offU + gust) & 65535; // the noise tiles every 4096 in Q4, so the wrap does not show
}

function prefill(st) {
  for (let i = 0; i < PREFILL; i++) step(st);
  // the first frame has a crack about to run
  st.na = st.nth;
  st.filled = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const now16 = st.now & 0xffff;
  const nh = (st.k2s + 512) >> 10 > NH ? NH : (st.k2s + 512) >> 10;
  // the moon's glint wanders slowly over the sheet
  const gx = 32 + ((SIN[st.pg1 >> 6] * 26) >> 14);
  const gy = 60 + ((SIN[st.pg2 >> 6] * 52) >> 14);
  for (let x = 0; x < W; x++) st.DX2[x] = (x - gx) * (x - gx);
  for (let y = 0; y < H; y++) st.DY2[y] = (y - gy) * (y - gy);
  // the wind sets the streamers' direction
  const wa = (128 + ((SIN[st.pw2 >> 6] * 90) >> 14)) & 1023;
  const cw = SIN[(wa + 256) & 1023];
  const sw = SIN[wa];
  const offU = st.offU >> 4; // Q4 LED
  // Powder: where the snow starts, how quickly it thickens, how much catches in seams
  const k4 = st.k4s;
  const thr = 176 - ((k4 * 140) >> 12);
  const catchG = (k4 + 4096) >> 5; // 0..256
  for (let y = 0; y < H; y++) {
    let u = y * sw; // Q14 LED along the wind
    let v = y * cw; // across it
    const dy2 = st.DY2[y];
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      const o3 = o * 3;
      let r = st.BASE[o3];
      let g = st.BASE[o3 + 1];
      let b = st.BASE[o3 + 2];
      let gi = (st.DX2[x] + dy2) >> 3;
      if (gi > 1023) gi = 1023;
      const gl = GL[gi];
      r += (gl * 14) >> 8;
      g += (gl * 30) >> 8;
      b += (gl * 44) >> 8;
      // the crack record
      let c = 0;
      let seam = 0;
      const w = st.WGT[o];
      if (w) {
        const age = (now16 - st.BIRTH[o]) & 0xffff;
        const I = age < 256 ? TA[age] : age < MAXAGE ? TB[(age - 256) >> 7] : 0;
        c = (I * w) >> 8;
        if (age >= 256) seam = c;
        c = (c * (300 + gl)) >> 8;
        if (c > 255) c = 255;
      }
      // the snow blown over it, in streamers along the wind, read between noise cells
      const uu = (u >> 10) - offU; // Q4 LED
      const vv = v >> 10;
      const iu = (uu >> 6) & 63;
      const fu = uu & 63;
      const iv = (vv >> 4) & 63;
      const fv = (vv & 15) << 2;
      const iu1 = (iu + 1) & 63;
      const rv0 = iv * 64;
      const rv1 = ((iv + 1) & 63) * 64;
      const a0 = st.NZ[rv0 + iu] * 64 + (st.NZ[rv0 + iu1] - st.NZ[rv0 + iu]) * fu;
      const a1 = st.NZ[rv1 + iu] * 64 + (st.NZ[rv1 + iu1] - st.NZ[rv1 + iu]) * fu;
      const n1 = (a0 * 64 + (a1 - a0) * fv) >> 12;
      const u2 = uu - offU + 832;
      const v2 = vv + 496;
      const ju = (u2 >> 5) & 63;
      const gu = (u2 & 31) << 1;
      const jv = (v2 >> 3) & 63;
      const gv = (v2 & 7) << 3;
      const ju1 = (ju + 1) & 63;
      const sv0 = jv * 64;
      const sv1 = ((jv + 1) & 63) * 64;
      const b0 = st.NZ[sv0 + ju] * 64 + (st.NZ[sv0 + ju1] - st.NZ[sv0 + ju]) * gu;
      const b1 = st.NZ[sv1 + ju] * 64 + (st.NZ[sv1 + ju1] - st.NZ[sv1 + ju]) * gu;
      const n2 = (b0 * 64 + (b1 - b0) * gv) >> 12;
      const sn = (n1 * 3 + n2) >> 2;
      let a = ((sn - thr) * 3) | 0;
      a += (seam * catchG) >> 8;
      if (a < 0) a = 0;
      if (a > 255) a = 255;
      if (a === 0) {
        r += CR[c];
        g += CG[c];
        b += CB[c];
      } else {
        const ia = 255 - a;
        const lift = 64 + ((sn * 56) >> 8) + (gl >> 2);
        // a fresh crack under the snow is water wicking up, a dark line
        let wet = 0;
        if (c > seam) wet = (c - seam) > 255 ? 255 : c - seam;
        const sr = lift - ((wet * 150) >> 8);
        const sg = lift + 10 - ((wet * 140) >> 8);
        const sb = lift + 24 - ((wet * 110) >> 8);
        r = ((r + CR[c]) * ia + sr * a) >> 8;
        g = ((g + CG[c]) * ia + sg * a) >> 8;
        b = ((b + CB[c]) * ia + sb * a) >> 8;
      }
      st.FB[o3] = r > 255 ? 255 : r < 0 ? 0 : r;
      st.FB[o3 + 1] = g > 255 ? 255 : g < 0 ? 0 : g;
      st.FB[o3 + 2] = b > 255 ? 255 : b < 0 ? 0 : b;
      u += cw;
      v -= sw;
    }
  }
  // the holes: black water with a rim of slush, edges by distance so they stay round
  const t = st.now;
  for (let h = 0; h < nh; h++) {
    const hx = st.HX[h];
    const hy = st.HY[h];
    const r4 = st.HR[h] >> 4; // Q4 LED
    const ext = (r4 >> 4) + 3;
    const x0 = (hx >> 8) - ext;
    const y0 = (hy >> 8) - ext;
    for (let y = y0; y <= y0 + 2 * ext; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = x0; x <= x0 + 2 * ext; x++) {
        if (x < 0 || x >= W) continue;
        const dx = ((x << 8) + 128 - hx) >> 4;
        const dy = ((y << 8) + 128 - hy) >> 4;
        const d = isqrt(dx * dx + dy * dy); // Q4 LED
        const e = d - r4;
        if (e > 24) continue;
        const o3 = (y * W + x) * 3;
        let wc = (8 - e) * 16; // open water, soft over a LED
        if (wc < 0) wc = 0;
        if (wc > 256) wc = 256;
        let rk = 256 - (e - 4 < 0 ? 4 - e : e - 4) * 14; // the slush rim, just outside the water
        if (rk < 0) rk = 0;
        rk = (rk * 200) >> 8;
        let R = st.FB[o3];
        let G = st.FB[o3 + 1];
        let B = st.FB[o3 + 2];
        if (wc > 0) {
          const ph = (((d * d) >> 6) * 3 - t * 5) >> 2;
          const rip = (SIN[ph & 1023] + 16384) >> 11; // 0..16
          const iw = 256 - wc;
          R = (R * iw) >> 8;
          G = (G * iw + (4 + (rip >> 1)) * wc) >> 8;
          B = (B * iw + (10 + rip) * wc) >> 8;
        }
        if (rk > 0) {
          const nn = st.NZ[((y + h * 9) & 63) * 64 + ((x * 3) & 63)];
          const sl = 64 + (nn >> 2);
          const ir = 256 - rk;
          R = (R * ir + sl * rk) >> 8;
          G = (G * ir + (sl + 10) * rk) >> 8;
          B = (B * ir + (sl + 22) * rk) >> 8;
        }
        st.FB[o3] = R;
        st.FB[o3 + 1] = G;
        st.FB[o3 + 2] = B;
      }
    }
  }
  for (let o = 0, y = 0; y < H; y++) for (let x = 0; x < W; x++, o += 3) display.setPixel(x, y, st.FB[o], st.FB[o + 1], st.FB[o + 2]);
}
