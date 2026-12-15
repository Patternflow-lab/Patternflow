// ===== Patternflow pattern =====
// Title:   Boulle Marquetry
// Family:  marquetry
// Idea:    A packet of brass over tortoiseshell is sawn along one slowly drifting arabesque and the pieces swapped, so the top square shows brass figures on a tortoiseshell ground and the bottom square the same cuts with tortoiseshell figures on brass, each piece parted from the next by the dark kerf of the saw.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Boulle marquetry, premiere partie and contre-partie (Andre-Charles Boulle, about 1700, year from memory); the sawing line as level lines of a field of drifting blobs and sines, and the drawing, original, pattern round 333
// Round:   333
// ===============================
// @matrix 64x128
// @knobs Veneers=2..4, Sawn=1..6, Curl=0..1, Kerf=0..1
//
// Knob 1: Veneers. How many materials are in the packet: 2 at the opening, brass and tortoiseshell, so the two squares are exact negatives of each other; 3 adds ebony and 4 adds mother-of-pearl, and the pieces then take the materials in turn, so the bottom square is no longer the top one turned inside out but shows every piece in the next material along.
// Knob 2: Sawn. How many cuts the saw makes through the height of the field, which is how many nested outlines each figure gets: 1 draws one outline round each scroll, 2 at the opening draws two, 6 packs six rings into every figure and fills the ground with long waves of cut.
// Knob 3: Curl. How many figures the field holds and how tightly they curl: 0, the opening, is four plump scrolls drifting through long slow waves; 1 is eight smaller curls with shorter waves, so the arabesque becomes a lace of loops that pinch off and merge.
// Knob 4: Kerf. The width of the saw cut, from a hairline at 0 (the opening is 0.06, a line about one LED wide) to a gap about five LEDs across at 1 that shows the dark ground between the pieces and eats the thin ones away.
//
// The picture. The field is eight blobs, some raised and some sunk, of which Curl lets in four to eight, over two travelling sine waves bent by each other. Its level lines are the saw's path, so the figures open, pinch off, merge and flow as the blobs wander on clocks of their own (periods from 33 s to 2 min). The piece between two level lines takes its material from how many levels the field has passed there, one step along the packet for the top square and two for the bottom. Every start sets the clocks to new random phases.
//
// Materials. Brass is warm gold with a faint line engraved parallel to the cut inside each piece and a broad gloss that drifts across it. Tortoiseshell is translucent amber with dark red-brown mottling, four slow sine waves bent by one another. Ebony is near black with a hint of blue. Mother-of-pearl is pale and shimmers faintly between aqua, rose and cream. The sheets stay put and the saw moves over them, so the mottle is the same in both squares. Each square has a dark frame one LED wide.
//
// The device twin, boulle-marquetry.h, draws the same frames: the field is built once a frame on a 64 by 64 grid from separable blob profiles and shared by both squares, and everything is integer arithmetic on tables built at load.

const P = 64; // each square is 64 by 64 LEDs, the top one from y 0 and the bottom one from y 64
const NB = 8; // blobs in the field
const NCLK = NB * 5 + 9;
const SINEA = 1300, SINEB = 1000, WARP = 14000;
const MWARP = 12000;
const GMIN = 56; // the flattest slope the kerf is drawn for, field units across two LEDs
const STEPK = 4200; // field units across the packet at one cut
const KGROUND = [3, 2, 6];
const KFRAME = [12, 12, 28];

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
// a blob's profile exp(-r*r), Q12, r in eightieths of a width
const GAUSS = new Int16Array(256);
for (let i = 0; i < 256; i++) GAUSS[i] = Math.round(Math.exp(-((i / 80) * (i / 80))) * 4096);
// 2^20 over a slope: turns a distance in field units into LEDs in Q5 with one multiply
const RECIP = new Uint16Array(2048);
for (let g = 1; g < 2048; g++) RECIP[g] = Math.floor(1048576 / g);

// a ramp through stops [position, r, g, b, ...], positions in 0..n-1
function ramp4(out, n, stops) {
  const m = stops.length / 4;
  let s = 0;
  for (let i = 0; i < n; i++) {
    while (s < m - 2 && i > stops[(s + 1) * 4]) s++;
    const p0 = stops[s * 4], p1 = stops[s * 4 + 4];
    let f = Math.floor(((i - p0) * 256) / (p1 - p0));
    f = f < 0 ? 0 : f > 256 ? 256 : f;
    for (let c = 0; c < 3; c++) {
      const a = stops[s * 4 + 1 + c];
      const b = stops[s * 4 + 5 + c];
      out[i * 3 + c] = a + (((b - a) * f) >> 8);
    }
  }
}
// the four materials in one table, 0 brass, 1 tortoiseshell, 2 ebony, 3 mother-of-pearl: 32 colours each,
// the ramp's two ends carried 16 entries further each way so a colour index never needs clamping
const PAL = new Uint8Array(4 * 64 * 3);
{
  const part = (m, stops) => {
    const t = new Uint8Array(32 * 3);
    ramp4(t, 32, stops);
    for (let i = 0; i < 64; i++) {
      const j = Math.min(31, Math.max(0, i - 16));
      for (let c = 0; c < 3; c++) PAL[(m * 64 + i) * 3 + c] = t[j * 3 + c];
    }
  };
  part(0, [0, 120, 66, 6, 8, 192, 120, 16, 16, 240, 168, 34, 24, 254, 204, 70, 31, 255, 232, 132]);
  // tortoiseshell: amber that holds from the middle up and drops quickly into dark red-brown blotches
  part(1, [0, 28, 5, 6, 5, 62, 12, 8, 9, 124, 34, 10, 12, 180, 76, 12, 22, 218, 116, 22, 31, 244, 160, 50]);
  part(2, [0, 8, 8, 18, 16, 12, 13, 28, 31, 18, 19, 42]);
  part(3, [0, 196, 210, 218, 8, 218, 216, 230, 16, 228, 206, 218, 24, 230, 220, 198, 31, 206, 220, 208]);
}
// how each material picks its colour: a middle entry, then the gloss, the mottle and the engraving move it
const BASE = [37, 33, 28, 32]; // plus 16 for the padding
const KGL = [2, 1, 4, 16]; // gloss, in 1/8192 of a step per unit of sine
const KMOT = [2, 26, 4, 8]; // mottle, in 1/65536
const KENG = [-1, 0, 0, 0]; // all bits set on brass: the engraved line darkens only brass

// the order the packet's materials run in for 2, 3 and 4 veneers: 0 brass, 1 tortoiseshell, 2 ebony, 3 pearl
const SEQ = [[0, 1, 0, 1], [0, 1, 2, 0], [0, 1, 2, 3]];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the constants of the field, from a small generator so the twin has the same
const C = {
  sgn: new Int32Array(NB), amp: new Int32Array(NB), baseX: new Int32Array(NB), baseY: new Int32Array(NB),
  homeX: new Int32Array(NB), homeY: new Int32Array(NB),
  mov: new Int32Array(NB * 4), rate: new Uint32Array(NCLK),
};
let lcg = 0x2545f491;
const nextL = () => {
  lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0;
  return lcg >>> 8;
};
// where each blob lives, the first three spread wide so the opening is never lopsided
const HOME = [20, 18, 46, 28, 28, 48, 52, 54, 10, 40, 34, 8, 56, 8, 34, 34];
for (let k = 0; k < NB; k++) {
  C.homeX[k] = HOME[k * 2];
  C.homeY[k] = HOME[k * 2 + 1];
  C.sgn[k] = nextL() % 3 === 0 ? -1 : 1;
  C.amp[k] = 2200 + (nextL() % 2200);
  C.baseX[k] = 10 + (nextL() % 10);
  C.baseY[k] = 10 + (nextL() % 10);
  C.mov[k * 4] = 6 + (nextL() % 9);
  C.mov[k * 4 + 1] = 2 + (nextL() % 6);
  C.mov[k * 4 + 2] = 6 + (nextL() % 9);
  C.mov[k * 4 + 3] = 2 + (nextL() % 6);
  for (let j = 0; j < 4; j++) C.rate[k * 5 + j] = 34 + (nextL() % 96);
  C.rate[k * 5 + 4] = 28 + (nextL() % 56);
}
// the clocks after the blobs: two travelling sines (direction, phase) each, three mottle phases, the gloss
{
  const r = [43, 108, 62, 97, 13, 17, 11, 70, 23];
  for (let i = 0; i < 9; i++) C.rate[NB * 5 + i] = r[i];
}
// mottle sines: direction in Q14 (cos, sin) and turns a LED in Q16
const MOT = new Int32Array(12);
{
  const wave = [26, 33, 45, 11];
  const ang = [20, 100, 62, 145];
  for (let i = 0; i < 4; i++) {
    const a = (ang[i] * Math.PI) / 180;
    const f = 65536 / wave[i];
    MOT[i * 3] = Math.round(Math.cos(a) * f);
    MOT[i * 3 + 1] = Math.round(Math.sin(a) * f);
  }
}

function newState() {
  return {
    inited: false, ph: new Uint32Array(NCLK),
    V: 0, step: 750, curl8: 0, kerf32: 23,
    F: new Int16Array(P * P), gx: new Int16Array(NB * P), gy: new Int16Array(NB * P),
    row: new Int32Array(P), top: new Uint8Array(144), bot: new Uint8Array(144),
  };
}

function init(st) {
  if (st.inited) return;
  for (let i = 0; i < NCLK; i++) st.ph[i] = rnd32();
  st.inited = true;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  init(st);
  const kv = (input && input.knobValues) || [2, 2, 0, 0.06];
  const veneers = kv[0] < 2 ? 2 : kv[0] > 4 ? 4 : kv[0];
  const sawn = kv[1] < 1 ? 1 : kv[1] > 6 ? 6 : kv[1];
  const curl = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const kerf = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const V = Math.floor(veneers + 0.5);
  if (V !== st.V) {
    // the packet's order, as the material of each count of levels passed
    const s = SEQ[V - 2];
    for (let i = 0; i < 144; i++) {
      const n = i - 72;
      st.top[i] = s[(((n + 1) % V) + V) % V];
      st.bot[i] = s[(((n + 2) % V) + V) % V];
    }
    st.V = V;
  }
  st.step = Math.floor((STEPK * 256) / (256 + Math.floor((sawn - 1) * 141)));
  st.curl8 = Math.floor(curl * 256);
  st.kerf32 = 18 + Math.floor(kerf * 60);

  const us = Math.round(dt * 1e6);
  for (let i = 0; i < NCLK; i++) st.ph[i] += Math.imul(us, C.rate[i]);
}

export function draw(display, params) {
  if (!params.st || !params.st.inited) update(0, null, params);
  const st = params.st;
  const ph = st.ph, F = st.F, gx = st.gx, gy = st.gy, row = st.row;
  const curl8 = st.curl8, step = st.step, half = step >> 1;
  const invStep = Math.floor(16777216 / step);
  const w32 = st.kerf32;

  // the blobs: each one's profile across the columns and down the rows, the rows already carrying its height
  const t8 = 1024 + 4 * curl8;
  const sc = 332 - ((100 * curl8) >> 8);
  for (let k = 0; k < NB; k++) {
    let wt = t8 - k * 256;
    wt = wt < 0 ? 0 : wt > 256 ? 256 : wt;
    const p = k * 5;
    const cx8 = (C.homeX[k] << 8) + C.mov[k * 4] * (SIN[ph[p] >>> 22] >> 6) + C.mov[k * 4 + 1] * (SIN[ph[p + 1] >>> 22] >> 6);
    const cy8 = (C.homeY[k] << 8) + C.mov[k * 4 + 2] * (SIN[ph[p + 2] >>> 22] >> 6) + C.mov[k * 4 + 3] * (SIN[ph[p + 3] >>> 22] >> 6);
    const br = 256 + ((46 * SIN[ph[p + 4] >>> 22]) >> 14);
    const sx = (((C.baseX[k] * sc) >> 0) * br) >> 8;
    const sy = (((C.baseY[k] * sc) >> 0) * br) >> 8;
    const invX = Math.floor(5242880 / sx), invY = Math.floor(5242880 / sy);
    const amp = (C.sgn[k] * C.amp[k] * wt) >> 8;
    const o = k * P;
    for (let i = 0; i < P; i++) {
      let d = (i << 8) - cx8;
      d = d < 0 ? -d : d;
      const ix = (d * invX) >> 16;
      gx[o + i] = ix < 256 ? GAUSS[ix] : 0;
      d = (i << 8) - cy8;
      d = d < 0 ? -d : d;
      const iy = (d * invY) >> 16;
      gy[o + i] = iy < 256 ? (amp * GAUSS[iy]) >> 12 : 0;
    }
  }

  // two travelling sines under the blobs
  const aA = (100 + ((90 * SIN[ph[NB * 5] >>> 22]) >> 14)) & 1023;
  const aB = (700 + ((90 * SIN[ph[NB * 5 + 2] >>> 22]) >> 14)) & 1023;
  const lamA = 3840 - ((960 * curl8) >> 8), lamB = 3072 - ((768 * curl8) >> 8); // LED in Q6
  const frA = Math.floor(4194304 / lamA), frB = Math.floor(4194304 / lamB); // turns a LED, Q16
  const kxA = (SIN[(aA + 256) & 1023] * frA) >> 14, kyA = (SIN[aA] * frA) >> 14;
  const kxB = (SIN[(aB + 256) & 1023] * frB) >> 14, kyB = (SIN[aB] * frB) >> 14;
  const pA = ph[NB * 5 + 1] >>> 16, pB = ph[NB * 5 + 3] >>> 16;

  for (let y = 0; y < P; y++) {
    const bA = pA + y * kyA, bB = pB + y * kyB;
    for (let x = 0; x < P; x++) {
      const la = bA + x * kxA, lb = bB + x * kxB;
      const sa = SIN[(la >> 6) & 1023], sb = SIN[(lb >> 6) & 1023];
      row[x] = ((SINEA * SIN[((la + ((WARP * sb) >> 14)) >> 6) & 1023]) >> 14) + ((SINEB * SIN[((lb + ((WARP * sa) >> 14)) >> 6) & 1023]) >> 14);
    }
    for (let k = 0; k < NB; k++) {
      const g = gy[k * P + y];
      if (g === 0) continue;
      const o = k * P;
      for (let x = 0; x < P; x++) row[x] += (gx[o + x] * g) >> 12;
    }
    for (let x = 0; x < P; x++) F[y * P + x] = row[x] < -30000 ? -30000 : row[x] > 30000 ? 30000 : row[x];
  }

  // the sheets: mottle and gloss, each sampled in LED pairs along a row
  const m1 = ph[NB * 5 + 4] >>> 16, m2 = ph[NB * 5 + 5] >>> 16, m3 = ph[NB * 5 + 6] >>> 16, gp = ph[NB * 5 + 7] >>> 16, m4 = ph[NB * 5 + 8] >>> 16;
  const top = st.top, bot = st.bot;

  for (let y = 0; y < P; y++) {
    const r1 = m1 + y * MOT[1], r2 = m2 + y * MOT[4], r3 = m3 + y * MOT[7], r4 = m4 + y * MOT[10], rg = gp + y * 420;
    let mm = 0;
    for (let x = 0; x < P; x++) {
      if ((x & 1) === 0) {
        const l1 = r1 + x * MOT[0], l2 = r2 + x * MOT[3], l3 = r3 + x * MOT[6], l4 = r4 + x * MOT[9];
        mm = (SIN[(l4 >> 6) & 1023] >> 1) + SIN[((l1 + ((MWARP * SIN[(l2 >> 6) & 1023]) >> 14)) >> 6) & 1023] + SIN[((l2 + ((MWARP * SIN[(l3 >> 6) & 1023]) >> 14)) >> 6) & 1023] + SIN[((l3 + ((MWARP * SIN[(l1 >> 6) & 1023]) >> 14)) >> 6) & 1023];
      }
      let rt, gt, bt, rb, gb, bb;
      if (x === 0 || y === 0 || x === P - 1 || y === P - 1) {
        rt = rb = KFRAME[0]; gt = gb = KFRAME[1]; bt = bb = KFRAME[2];
      } else {
        const i = y * P + x;
        const f = F[i];
        const fx = F[i + 1] - F[i - 1], fy = F[i + P] - F[i - P];
        const ax = fx < 0 ? -fx : fx, ay = fy < 0 ? -fy : fy;
        let g = ax > ay ? ax + ((ay * 3) >> 3) : ay + ((ax * 3) >> 3);
        g = g < GMIN ? GMIN : g > 2047 ? 2047 : g;
        const m = f + half;
        const idx = (m * invStep) >> 24;
        const r = m - idx * step;
        const dist = r < step - r ? r : step - r;
        // distance to the nearest cut in LEDs, Q5
        const d32 = (dist * RECIP[g]) >> 14;
        let cov = 0;
        if (d32 < w32 + 16) {
          cov = (w32 + 16 - d32) >> 1;
          cov = cov > 16 ? 16 : cov;
        }
        // the engraved line, a LED wide, 2.8 LEDs inside the edge of the kerf
        let eng = 32 - (d32 > w32 + 90 ? d32 - w32 - 90 : w32 + 90 - d32);
        eng = eng < 0 ? 0 : eng >> 1;
        const engq = (eng * 9) >> 4;
        const gl = SIN[((rg + x * 520) >> 6) & 1023];
        const ia = idx + 72;
        for (let s = 0; s < 2; s++) {
          const mat = s === 0 ? top[ia] : bot[ia];
          const o = (mat * 64 + BASE[mat] + ((gl * KGL[mat]) >> 13) + ((mm * KMOT[mat]) >> 16) - (engq & KENG[mat])) * 3;
          let cr = PAL[o], cg = PAL[o + 1], cbl = PAL[o + 2];
          if (cov) {
            cr = (cr * (16 - cov) + KGROUND[0] * cov) >> 4;
            cg = (cg * (16 - cov) + KGROUND[1] * cov) >> 4;
            cbl = (cbl * (16 - cov) + KGROUND[2] * cov) >> 4;
          }
          if (s === 0) { rt = cr; gt = cg; bt = cbl; } else { rb = cr; gb = cg; bb = cbl; }
        }
      }
      display.setPixel(x, y, rt, gt, bt);
      display.setPixel(x, y + P, rb, gb, bb);
    }
  }
}
