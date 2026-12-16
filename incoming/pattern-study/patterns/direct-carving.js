// ===== Patternflow pattern =====
// Title:   Direct Carving
// Family:  directcarving
// Idea:    A block of stone is cut away straight from the block toward a form hidden inside it: the point chisel knocks off flakes from the outside in until the waste is gone, the tooth chisel rakes the surface in two crossing passes, the flat chisel takes off the ridges and the rubbing stone brings out the veins, and the finished piece is lifted off the banker and a new block of another stone is lowered on.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 542; in direct carving there is no model to copy, so the carver reads the form out of the block as the waste comes off, and each tool leaves its own surface until the next one takes it away
// Round:   544
// ===============================
// @matrix 64x128
// @knobs Form=-1..1, Blocks=0..4, Bite=-1..1, Polish=-1..1
//
// Knob 1: Form. What the hidden forms are. At -1 they are cut in flat steps like a stepped pyramid, at 0 they are smooth rounded masses, and towards 1 a hole opens through each one until the stone is pierced right through.
// Knob 2: Blocks. How many blocks stand on bankers at once: one, two, three, four or six. Turning it clears the yard and new blocks are lowered on.
// Knob 3: Bite. How big a piece each blow takes. At -1 the chisels take small chips and leave fine marks and a thin skin of stone over the form; at 1 every blow knocks off a big flake, the chips fly further, the marks are coarse and the air fills with stone dust, so the sunbeams stand out. With small chips the air stays clear.
// Knob 4: Polish. How far the finishing goes. At -1 the carver stops after the tooth chisel and the piece keeps its hatched marks; around 0 it is rubbed smooth and has a soft sheen; at 1 it is polished until the veins go deep and the light shines on it.
//
// The picture. A workshop wall of grey-blue limewash lit from the upper left, with a board floor; each block stands on a wooden banker. A block arrives on two ropes, and while the point chisel works it goes white with stone dust at every bruise and its outline is eaten away, flake by flake, from the edges in, so the form comes out of the block as a silhouette first. Then the tooth chisel combs the form in diagonal hatches, one way and then across, and the flat chisel planes them off. The rubbing stone goes over it row by row, and where it has been the dust is gone, the stone darkens and saturates, its veins show and the window catches it. The veins are planes through the block, so they slide over the form as it goes deeper. Chips spring off each blow and lie on the banker and the floor, dust puffs drift up, and the steel of the chisel flashes where the mallet lands.
//
// Time. A blow lands every fifth of a second or so on each block. A block of the default size takes about a minute and a half from rough to polished, rests on show for some seconds and is lifted away, and the blocks are at different stages so one is always being started. The picture opens with the three blocks part-way through.
//
// The device twin, direct-carving.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 33333; // the carvers move 30 times a second
const BD = 255; // the depth where the stone is gone, a quarter LED a step
const MAXB = 6, MAXP = 160;
const TQ = 16; // the height of a step when the forms are cut in steps
// the yards: one cell per block, x, y, w, h
const LAYS = [
  [[0, 0, 64, 128]],
  [[0, 0, 64, 64], [0, 64, 64, 64]],
  [[0, 0, 64, 64], [0, 64, 32, 64], [32, 64, 32, 64]],
  [[0, 0, 32, 64], [32, 0, 32, 64], [0, 64, 32, 64], [32, 64, 32, 64]],
  [[0, 0, 32, 43], [32, 0, 32, 43], [0, 43, 32, 42], [32, 43, 32, 42], [0, 85, 32, 43], [32, 85, 32, 43]],
];
// the stones: body, vein, how strong the veins are, how far they slide with depth, banded
const STONE = [
  [222, 218, 208, 104, 112, 128, 190, 9, 0], // statuary marble, grey veins
  [204, 124, 106, 242, 214, 196, 170, 7, 0], // rose marble, pale veins
  [54, 110, 82, 170, 210, 178, 190, 11, 0], // green serpentine, pale veins
  [216, 186, 134, 150, 108, 66, 150, 5, 1], // travertine, banded
  [190, 132, 78, 228, 178, 118, 140, 4, 1], // sandstone, layered
  [50, 50, 58, 226, 224, 228, 220, 8, 0], // black marble, white veins
];
const NS = STONE.length;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
// a lattice hash, 0..255
const hsh = (i, j, sd) => {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(sd, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) & 255;
};
// value noise on a lattice of 2^sh LEDs, 0..255
const vnoise = (x, y, sh, sd) => {
  const ix = x >> sh, iy = y >> sh, m = (1 << sh) - 1;
  const wx = ((x & m) << 8) >> sh, wy = ((y & m) << 8) >> sh;
  const a = hsh(ix, iy, sd), b = hsh(ix + 1, iy, sd), c = hsh(ix, iy + 1, sd), d = hsh(ix + 1, iy + 1, sd);
  const top = a * 256 + (b - a) * wx, bot = c * 256 + (d - c) * wx;
  return (top * 256 + (bot - top) * wy) >> 16;
};
// sqrt(1 - n^2) in Q8 for n^2 in 1024ths
const SQ1 = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) SQ1[i] = isqrt((1024 - i) * 64);
// the veins: thin lines across a marble, soft layers across a sandstone
const VT = [new Int32Array(256), new Int32Array(256)];
for (let i = 0; i < 256; i++) {
  let v = 0;
  const pk = [[30, 9], [118, 16], [176, 6], [214, 11]];
  for (const [c, w] of pk) {
    let d = i - c; if (d < 0) d = -d;
    const e = 256 - ((d * 256) / w | 0);
    if (e > v) v = e;
  }
  VT[0][i] = v;
  const sv = (SIN[(i * 8) & 1023] + 16384) >> 7;
  VT[1][i] = ((sv * sv) >> 8) + (v >> 2) > 256 ? 256 : ((sv * sv) >> 8) + (v >> 2);
}
// light by the slope towards the window, Q8, and the window's sheen on a polished face
const SHADE = new Int32Array(256), SPEC = new Int32Array(256), BEAM = new Int32Array(64);
for (let k = 0; k < 64; k++) BEAM[k] = SIN[k * 8] >> 6;
const SUNT = 9000; // the sun's beams cross the yard in 300 seconds
for (let i = 0; i < 256; i++) {
  let l = 196 + (((i - 128) * 300) >> 8);
  if (l < 60) l = 60 + ((l - 60) >> 2);
  if (l > 330) l = 330 + ((l - 330) >> 2);
  SHADE[i] = l < 30 ? 30 : l;
  let d = i - 176; if (d < 0) d = -d;
  SPEC[i] = d < 40 ? ((40 - d) * (40 - d) * 150) / 1600 | 0 : 0;
}

function newState() {
  return {
    init: 0, acc: 0, k1: 0, k2: 512, k3: 0, k4: 15, lay: -1, nb: 0, sunt: 1500, clk: 0, dust: 0,
    // the yard, one entry a block
    cx: new Int32Array(MAXB), cy: new Int32Array(MAXB), cw: new Int32Array(MAXB), ch: new Int32Array(MAXB),
    bx: new Int32Array(MAXB), by: new Int32Array(MAXB), bw: new Int32Array(MAXB), bh: new Int32Array(MAXB),
    fy: new Int32Array(MAXB), sy: new Int32Array(MAXB), kx0: new Int32Array(MAXB), kx1: new Int32Array(MAXB),
    stg: new Int32Array(MAXB), tm: new Int32Array(MAXB), cd: new Int32Array(MAXB), miss: new Int32Array(MAXB),
    gy: new Int32Array(MAXB), stone: new Int32Array(MAXB), seed: new Int32Array(MAXB), kind: new Int32Array(MAXB),
    // up to three masses a form, Q4 LEDs from the block's corner
    mx: new Int32Array(MAXB * 3), my: new Int32Array(MAXB * 3), rx: new Int32Array(MAXB * 3), ry: new Int32Array(MAXB * 3),
    lean: new Int32Array(MAXB * 3), tp: new Int32Array(MAXB * 3), dc: new Int32Array(MAXB * 3), nm: new Int32Array(MAXB),
    hx: new Int32Array(MAXB), hy: new Int32Array(MAXB), hrx: new Int32Array(MAXB), hry: new Int32Array(MAXB),
    ph: new Int32Array(MAXB), pin: new Int32Array(MAXB),
    vx: new Int32Array(MAXB), vy: new Int32Array(MAXB), vamp: new Int32Array(MAXB),
    // the tool: where it last struck, how long ago, which way the stroke ran
    tx: new Int32Array(MAXB), ty: new Int32Array(MAXB), tage: new Int32Array(MAXB),
    rux: new Int32Array(MAXB), ruy: new Int32Array(MAXB), rud: new Int32Array(MAXB),
    // chips and dust
    ps: new Int8Array(MAXP), px: new Int32Array(MAXP), py: new Int32Array(MAXP), pvx: new Int32Array(MAXP), pvy: new Int32Array(MAXP),
    pl: new Int32Array(MAXP), pland: new Int32Array(MAXP), pr: new Uint8Array(MAXP), pg: new Uint8Array(MAXP), pb: new Uint8Array(MAXP),
    psz: new Int8Array(MAXP), pn: 0,
    // per LED: what has been cut away, the form's surface, the hole's field, the veins' phase, the polish
    RM: new Uint8Array(NPX), TM: new Uint8Array(NPX), HM: new Uint8Array(NPX), PM: new Uint8Array(NPX), FM: new Uint8Array(NPX), GM: new Uint8Array(NPX), TB: new Uint8Array(NPX),
    BG: new Uint8Array(NPX * 3), FB: new Uint8Array(NPX * 3), SB: new Uint8Array(NPX), SR: new Int16Array(NPX),
    CELL: new Int8Array(NPX),
  };
}

// the surface the carver is cutting towards at one LED, with the Form knob on it
function tgt(s, p) {
  let t = s.TM[p];
  if (t >= BD) return BD;
  if (s.k1 < 0) {
    t -= ((t % TQ) * -s.k1) >> 8;
  } else if (s.k1 > 0) {
    const hr = (s.k1 * 120) >> 8;
    const h = s.HM[p];
    if (h < hr) return BD;
    const e = hr + 28 - h;
    if (e > 0) { t += (e * e * hr) >> 11; if (t > BD - 1) t = BD - 1; }
  }
  return t;
}

// the wall, the floor and the bankers
function background(s) {
  const BG = s.BG;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    const n = vnoise(x, y, 3, 7) + (vnoise(x, y, 1, 9) >> 2) - 160;
    const l = 256 - x - (y >> 1);
    BG[q] = ((92 * l) >> 8) + (n >> 4); BG[q + 1] = ((106 * l) >> 8) + (n >> 4); BG[q + 2] = ((118 * l) >> 8) + (n >> 4);
    s.CELL[y * W + x] = -1;
  }
  for (let b = 0; b < s.nb; b++) {
    const cx = s.cx[b], cy = s.cy[b], cw = s.cw[b], ch = s.ch[b];
    const fl = ch >> 4, sh = ch >> 3;
    const fy = cy + ch - fl, sy = fy - sh;
    s.fy[b] = fy; s.sy[b] = sy;
    for (let y = cy; y < cy + ch; y++) for (let x = cx; x < cx + cw; x++) s.CELL[y * W + x] = b;
    // the floor boards
    for (let y = fy; y < cy + ch; y++) for (let x = cx; x < cx + cw; x++) {
      const q = (y * W + x) * 3;
      const g = ((hsh(x >> 3, y, 3) & 15) - 8) + (y === fy ? 22 : 0) - ((y - fy) * 6);
      BG[q] = 84 + g; BG[q + 1] = 66 + g; BG[q + 2] = 50 + g;
    }
    // the banker: a slab on two legs, and its shadow on the wall
    const bw0 = (((cw * 170) >> 8) & ~1) + 6;
    const x0 = cx + ((cw - bw0) >> 1), x1 = x0 + bw0 - 1;
    s.kx0[b] = x0; s.kx1[b] = x1;
    const sd = cw >> 4, lw = 1 + (cw >> 5), th = 2 + (ch >> 6);
    const bank = (x, y) => y >= sy && y < fy && x >= x0 && x <= x1 && (y < sy + th || x < x0 + lw || x > x1 - lw - 2 && x <= x1 - 2);
    for (let y = sy; y < fy; y++) for (let x = x0; x <= x1 + sd; x++) {
      if (x >= cx + cw) continue;
      const q = (y * W + x) * 3;
      if (bank(x, y)) {
        const g = y === sy ? 34 : y < sy + th ? 8 : (x === x0 || x === x1 - lw - 1 ? 10 : -10);
        BG[q] = 116 + g; BG[q + 1] = 78 + g; BG[q + 2] = 46 + g;
      } else if (bank(x - sd, y - sd)) {
        BG[q] = (BG[q] * 9) >> 4; BG[q + 1] = (BG[q + 1] * 9) >> 4; BG[q + 2] = (BG[q + 2] * 9) >> 4;
      }
    }
  }
}

function setLayout(s, lay) {
  s.lay = lay;
  const L = LAYS[lay];
  s.nb = L.length;
  for (let b = 0; b < s.nb; b++) { s.cx[b] = L[b][0]; s.cy[b] = L[b][1]; s.cw[b] = L[b][2]; s.ch[b] = L[b][3]; s.stone[b] = -1; }
  background(s);
}

// a new block for cell b: its size, stone and the form inside it
function newBlock(s, b) {
  const cw = s.cw[b], ch = s.ch[b];
  const bw = (((cw * 168) >> 8) & ~1) - (rndi(3) << 1);
  const top = ch / 10 | 0;
  const bh = s.sy[b] - s.cy[b] - top - rndi(1 + (ch >> 4));
  s.bw[b] = bw; s.bh[b] = bh;
  s.bx[b] = s.cx[b] + ((cw - bw) >> 1) + rndi(3) - 1;
  s.by[b] = s.sy[b] - bh;
  // a stone not standing in the yard already, and not the one just finished here
  let st = rndi(NS);
  for (let k = 0; k < NS; k++) {
    let used = st === s.stone[b];
    for (let o = 0; o < s.nb; o++) if (o !== b && s.stone[o] === st) used = true;
    if (!used) break;
    st = (st + 1) % NS;
  }
  s.stone[b] = st;
  s.seed[b] = rnd32() & 65535;
  // the veins: marbles at any angle and swirled, the layered stones nearly level
  const banded = STONE[st][8];
  const a = banded ? 256 + rndi(60) - 30 : rndi(1024);
  const f = banded ? 6 : 2 + rndi(3);
  s.vx[b] = (SIN[(a + 256) & 1023] * f) >> 12; s.vy[b] = (SIN[a & 1023] * f) >> 12;
  s.vamp[b] = banded ? 20 + rndi(24) : 40 + rndi(50);
  // the form: a plinth and up to three masses
  let ph = (bh / 7) | 0;
  if (ph < 3) ph = 3;
  s.ph[b] = ph;
  s.pin[b] = (bw >> 3) + rndi(2);
  const fh = (bh - ph) * 16, w16 = bw * 16;
  const kind = rndi(4);
  s.kind[b] = kind;
  const flip = rndi(2) ? -1 : 1;
  const m = b * 3;
  const set = (i, mx, my, rx, ry, lean, tp, dc) => {
    s.mx[m + i] = flip > 0 ? mx : w16 - mx; s.my[m + i] = my; s.rx[m + i] = rx; s.ry[m + i] = ry;
    s.lean[m + i] = lean * flip; s.tp[m + i] = tp; s.dc[m + i] = dc;
  };
  const j = () => rndi(33) - 16; // a little play, 256ths
  if (kind === 0) {
    // a head: one egg on a short neck
    set(0, (w16 >> 1) + ((w16 * j()) >> 9), (fh * (140 + j())) >> 8, (w16 * (100 + j())) >> 8, (fh * (112 + j())) >> 8, rndi(41) - 20, (w16 * (20 + rndi(20))) >> 8, 2);
    set(1, w16 >> 1, (fh * 240) >> 8, (w16 * 44) >> 8, (fh * 34) >> 8, 0, 0, 10);
    s.nm[b] = 2;
    s.hx[b] = s.mx[m]; s.hy[b] = s.my[m] + (s.ry[m] >> 3); s.hrx[b] = (s.rx[m] * 115) >> 8; s.hry[b] = (s.ry[m] * 90) >> 8;
  } else if (kind === 1) {
    // a bird: a tall leaning taper with a small head
    const rx = (w16 * (52 + j())) >> 8, ry = (fh * 120) >> 8;
    const lean = 40 + rndi(50);
    const mx0 = (w16 >> 1) - ((lean * ry) >> 10), my0 = (fh * 134) >> 8;
    set(0, mx0, my0, rx, ry, lean, (rx * 150) >> 8, 2);
    // the head sits on the top of the body, a little forward along the lean
    const hdy = -((ry * 220) >> 8);
    set(1, mx0 + ((lean * hdy) >> 8) - ((w16 * 14) >> 8), my0 + hdy, (w16 * 40) >> 8, (w16 * 28) >> 8, 0, 0, 4);
    s.nm[b] = 2;
    s.hx[b] = s.mx[m] + ((s.lean[m] * ((ry * 96) >> 8)) >> 8); s.hy[b] = s.my[m] + ((ry * 96) >> 8); s.hrx[b] = (rx * 110) >> 8; s.hry[b] = (ry * 90) >> 8;
  } else if (kind === 2) {
    // two masses, the small one leaning on the big one
    set(0, (w16 >> 1) + ((w16 * j()) >> 9), (fh * 178) >> 8, (w16 * (106 + j())) >> 8, (fh * (78 + j())) >> 8, 0, (w16 * 16) >> 8, 6);
    set(1, (w16 >> 1) + ((w16 * (30 + j())) >> 8), (fh * 78) >> 8, (w16 * (64 + j())) >> 8, (fh * (62 + j())) >> 8, rndi(41) - 20, 0, 2);
    s.nm[b] = 2;
    s.hx[b] = s.mx[m] - ((w16 * 30) >> 8) * flip; s.hy[b] = s.my[m]; s.hrx[b] = (s.rx[m] * 90) >> 8; s.hry[b] = (s.ry[m] * 110) >> 8;
  } else {
    // a reclining form: hips, a raised knee and a small head
    set(0, (w16 * 82) >> 8, (fh * 184) >> 8, (w16 * (76 + j())) >> 8, (fh * (66 + j())) >> 8, 0, 0, 4);
    set(1, (w16 * 180) >> 8, (fh * 150) >> 8, (w16 * (62 + j())) >> 8, (fh * (100 + j())) >> 8, -(20 + rndi(30)), (w16 * 10) >> 8, 2);
    set(2, (w16 * 66) >> 8, (fh * 92) >> 8, (w16 * 34) >> 8, (w16 * 34) >> 8, 0, 0, 8);
    s.nm[b] = 3;
    s.hx[b] = flip > 0 ? (w16 * 132) >> 8 : w16 - ((w16 * 132) >> 8); s.hy[b] = (fh * 190) >> 8; s.hrx[b] = (w16 * 34) >> 8; s.hry[b] = (fh * 40) >> 8;
  }
  s.gy[b] = 0;
}

// one row of a new block's maps: the form, the hole and the veins
function genRow(s, b, y) {
  const bw = s.bw[b], bh = s.bh[b], m = b * 3, ph = s.ph[b], pin = s.pin[b], sd = s.seed[b];
  const Y = y * 16 + 8;
  for (let x = 0; x < bw; x++) {
    const p = (s.by[b] + y) * W + s.bx[b] + x;
    const X = x * 16 + 8;
    let t = BD;
    if (y >= bh - ph && x >= pin && x < bw - pin) t = 8;
    for (let i = 0; i < s.nm[b]; i++) {
      const dy = Y - s.my[m + i], ry = s.ry[m + i];
      const xc = s.mx[m + i] + ((s.lean[m + i] * dy) >> 8);
      let rx = s.rx[m + i] + ((s.tp[m + i] * dy) / ry | 0);
      if (rx < 16) rx = 16;
      const du = ((X - xc) << 8) / rx | 0, dv = (dy << 8) / ry | 0;
      if (du <= -256 || du >= 256 || dv <= -256 || dv >= 256) continue;
      const n2 = du * du + dv * dv;
      if (n2 >= 65536) continue;
      const mr = rx < ry ? rx : ry;
      const z = s.dc[m + i] + ((((mr * 58) >> 8) * (256 - SQ1[n2 >> 6])) >> 8);
      if (z < t) t = z;
    }
    if (t > BD - 1 && t !== BD) t = BD - 1;
    s.TM[p] = t;
    let h = 255;
    if (t < BD) {
      const du = ((X - s.hx[b]) << 7) / s.hrx[b] | 0, dv = ((Y - s.hy[b]) << 7) / s.hry[b] | 0;
      const n2 = du * du + dv * dv;
      h = n2 >= 65025 ? 255 : isqrt(n2);
    }
    s.HM[p] = h;
    const turb = vnoise(x, y, 4, sd) + (vnoise(x, y, 3, sd + 1) >> 1);
    s.PM[p] = (((x * s.vx[b] + y * s.vy[b]) >> 2) + ((turb * s.vamp[b]) >> 8)) & 255;
    s.GM[p] = hsh(x, y, sd + 3) & 31;
    s.RM[p] = 0;
    s.FM[p] = 0;
  }
}

// chips and dust
function spawn(s, kind, x, y, vx, vy, life, land, r, g, b, sz) {
  let i = s.pn;
  for (let k = 0; k < MAXP; k++) { const c = (s.pn + k) % MAXP; if (!s.ps[c]) { i = c; break; } }
  s.pn = (i + 1) % MAXP;
  s.ps[i] = kind; s.px[i] = x; s.py[i] = y; s.pvx[i] = vx; s.pvy[i] = vy; s.pl[i] = life; s.pland[i] = land;
  s.pr[i] = r; s.pg[i] = g; s.pb[i] = b; s.psz[i] = sz;
}

// how deep the carver means to go at this stage
const STG_PITCH = 2, STG_CLAWA = 3, STG_CLAWB = 4, STG_FLAT = 5, STG_RUB = 6, STG_SHOW = 7, STG_LIFT = 8, STG_FETCH = 0, STG_LOWER = 1;
function goal(s, p, stg) {
  const t = tgt(s, p);
  if (t >= BD) return BD;
  let g = t;
  if (stg === STG_PITCH) g = t - 10 - ((s.k3 + 256) * 10 >> 9);
  else if (stg === STG_CLAWA) g = t - 3;
  else if (stg === STG_CLAWB) g = t - 2;
  return g < 0 ? 0 : g;
}

// look along one row or column from a side for the first LED with work left; -1 if none
function scan(s, b, stg) {
  const bw = s.bw[b], bh = s.bh[b], bx = s.bx[b], by = s.by[b];
  const mode = rndi(4);
  if (mode < 2) {
    const y = rndi(bh);
    for (let k = 0; k < bw; k++) {
      const x = mode ? bw - 1 - k : k;
      const p = (by + y) * W + bx + x;
      if (s.RM[p] < goal(s, p, stg)) return (mode << 16) | (y << 8) | x;
    }
  } else {
    const x = rndi(bw);
    for (let k = 0; k < bh; k++) {
      const y = mode === 2 ? k : bh - 1 - k;
      const p = (by + y) * W + bx + x;
      if (s.RM[p] < goal(s, p, stg)) return (mode << 16) | (y << 8) | x;
    }
  }
  return -1;
}

// every LED of the block, for the last of the work
function sweep(s, b, stg) {
  const bw = s.bw[b], bh = s.bh[b], bx = s.bx[b], by = s.by[b];
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const p = (by + y) * W + bx + x;
    if (s.RM[p] < goal(s, p, stg)) return (4 << 16) | (y << 8) | x;
  }
  return -1;
}

// a point chisel's blow: a flake, deepest in the middle, comes off
function flake(s, b, x, y, mode) {
  const bw = s.bw[b], bh = s.bh[b], bx = s.bx[b], by = s.by[b];
  const r = 2 + ((s.k3 + 256) * 3 >> 9) + rndi(2);
  // the blow lands a little inside the edge it found
  const sh = (r * 2) / 3 | 0;
  if (mode === 0) x += sh; else if (mode === 1) x -= sh; else if (mode === 2) y += sh; else if (mode === 3) y -= sh;
  const r2 = r * r * 256;
  const sd = rnd32() & 1023;
  const amp = 120 + ((s.k3 + 256) * 100 >> 9);
  let cut = 0;
  for (let yy = y - r - 1; yy <= y + r + 1; yy++) {
    if (yy < 0 || yy >= bh) continue;
    for (let xx = x - r - 1; xx <= x + r + 1; xx++) {
      if (xx < 0 || xx >= bw) continue;
      const dx = xx - x, dy = yy - y;
      const rr = (r2 * (176 + (hsh(xx >> 1, yy >> 1, sd) >> 1))) >> 8;
      const d2 = (dx * dx + dy * dy) * 256;
      if (d2 >= rr) continue;
      const p = (by + yy) * W + bx + xx;
      const g = goal(s, p, STG_PITCH);
      const r0 = s.RM[p];
      if (r0 >= g) continue;
      let nr = r0 + ((amp * (rr - d2)) / rr | 0) + 2;
      // the waste comes off whole: what is left behind a deep cut breaks away with it
      if (g >= BD) { nr += nr - r0; if (nr > 150) nr = BD; }
      if (nr > g) nr = g;
      s.RM[p] = nr;
      cut++;
    }
  }
  s.tx[b] = bx + x; s.ty[b] = by + y; s.tage[b] = 0;
  if (cut) {
    // a big flake raises a cloud, a small chip hardly any
    s.dust += 3 + (((s.k3 + 256) * 14) >> 9);
    if (s.dust > 400) s.dust = 400;
    const st = STONE[s.stone[b]];
    const wr = (st[0] + 236) >> 1, wg = (st[1] + 232) >> 1, wb = (st[2] + 224) >> 1;
    const n = 1 + rndi(2 + ((s.k3 + 256) >> 7));
    const out = mode === 0 ? -1 : mode === 1 ? 1 : rndi(2) ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const sp = 60 + rndi(80 + ((s.k3 + 256) >> 1));
      spawn(s, 1, (bx + x) * 256 + 128, (by + y) * 256 + 128, out * sp + rndi(41) - 20, -(80 + rndi(160)), 0, rndi(4), wr, wg, wb, s.k3 > 64 && rndi(2) ? 2 : 1);
    }
    const dn = 1 + rndi(2);
    for (let i = 0; i < dn; i++) spawn(s, 3, (bx + x) * 256 + rndi(512) - 128, (by + y) * 256 + rndi(512) - 128, rndi(41) - 20, -(10 + rndi(20)), 40 + rndi(30), 0, wr, wg, wb, 1);
  }
}

// a tooth or flat chisel's stroke: it planes a short band, the tooth chisel leaving grooves
function stroke(s, b, x, y, stg) {
  const bw = s.bw[b], bh = s.bh[b], bx = s.bx[b], by = s.by[b];
  const flat = stg === STG_FLAT;
  // the tooth chisel runs down-right on its first pass and up-right across it; the flat one level
  const dx = 1, dy = flat ? 0 : stg === STG_CLAWA ? 1 : -1;
  const len = 3 + ((s.k3 + 256) >> 8) + rndi(2), wid = flat ? 2 : 1 + ((s.k3 + 256) >> 8);
  const ox = x + (flat ? 0 : 1), oy = y + (flat ? 0 : dy);
  for (let yy = oy - len - wid; yy <= oy + len + wid; yy++) {
    if (yy < 0 || yy >= bh) continue;
    for (let xx = ox - len - wid; xx <= ox + len + wid; xx++) {
      if (xx < 0 || xx >= bw) continue;
      const ex = xx - ox, ey = yy - oy;
      let a, c;
      if (flat) { a = ex; c = ey; }
      else { a = ex + ey * dy; c = ey - ex * dy; }
      if (a < 0) a = -a; if (c < 0) c = -c;
      if (a > len * (flat ? 1 : 2) || c > wid * (flat ? 1 : 2)) continue;
      const p = (by + yy) * W + bx + xx;
      const t = tgt(s, p);
      let g = goal(s, p, stg);
      if (t >= BD) continue;
      // the teeth: every third diagonal is cut a step deeper
      if (!flat) {
        const gv = dy > 0 ? (xx + bx) - (yy + by) : (xx + bx) + (yy + by);
        const sp = 3 + ((s.k3 + 256) >> 8);
        if (((gv % sp) + sp) % sp === 0) g += 2;
        if (g > t) g = t;
      }
      if (s.RM[p] < g) s.RM[p] = g;
    }
  }
  s.tx[b] = bx + x; s.ty[b] = by + y; s.tage[b] = 0;
  const st = STONE[s.stone[b]];
  if (rndi(3) === 0) spawn(s, 3, (bx + x) * 256 + 128, (by + y) * 256 + 128, rndi(31) - 15, -(8 + rndi(16)), 30 + rndi(20), 0, (st[0] + 236) >> 1, (st[1] + 232) >> 1, (st[2] + 224) >> 1, 1);
  if (!flat && rndi(2) === 0) spawn(s, 1, (bx + x) * 256 + 128, (by + y) * 256 + 128, rndi(121) - 60, -(40 + rndi(80)), 0, rndi(4), (st[0] + 236) >> 1, (st[1] + 232) >> 1, (st[2] + 224) >> 1, 1);
}

// the end of the finishing, by the Polish knob
const lastStage = (s) => (s.k4 < -128 ? STG_CLAWB : s.k4 < -32 ? STG_FLAT : STG_RUB);

function blockTick(s, b) {
  const stg = s.stg[b];
  s.tage[b]++;
  if (stg === STG_FETCH) {
    const rows = 2 + (s.bh[b] >> 4);
    for (let k = 0; k < rows && s.gy[b] < s.bh[b]; k++) genRow(s, b, s.gy[b]++);
    if (s.gy[b] >= s.bh[b]) { s.stg[b] = STG_LOWER; s.tm[b] = 30; }
    return;
  }
  if (stg === STG_LOWER) {
    if (--s.tm[b] <= 0) { s.stg[b] = STG_PITCH; s.cd[b] = 6; s.miss[b] = 0; }
    return;
  }
  if (stg === STG_SHOW) {
    if (--s.tm[b] <= 0) { s.stg[b] = STG_LIFT; s.tm[b] = 30; }
    return;
  }
  if (stg === STG_LIFT) {
    if (--s.tm[b] <= 0) { newBlock(s, b); s.stg[b] = STG_FETCH; }
    return;
  }
  if (stg === STG_RUB) {
    // the rubbing stone goes along the rows of the form, two LEDs a tick
    const bw = s.bw[b], bh = s.bh[b], bx = s.bx[b], by = s.by[b];
    for (let k = 0; k < 2; k++) {
      // skip ahead over what is not stone
      let guard = bw * 2;
      while (guard-- > 0) {
        const p = (by + s.ruy[b]) * W + bx + s.rux[b];
        if (tgt(s, p) < BD) break;
        s.rux[b] += s.rud[b];
        if (s.rux[b] < 0 || s.rux[b] >= bw) { s.rud[b] = -s.rud[b]; s.rux[b] += s.rud[b]; s.ruy[b] += 3; if (s.ruy[b] >= bh) break; }
      }
      if (s.ruy[b] >= bh) { s.stg[b] = STG_SHOW; s.tm[b] = 150 + rndi(150); return; }
      const rx = s.rux[b], ry = s.ruy[b];
      for (let yy = ry - 2; yy <= ry + 2; yy++) {
        if (yy < 0 || yy >= bh) continue;
        for (let xx = rx - 2; xx <= rx + 2; xx++) {
          if (xx < 0 || xx >= bw) continue;
          const dx = xx - rx, dy = yy - ry;
          if (dx * dx + dy * dy > 6) continue;
          const p = (by + yy) * W + bx + xx;
          const t = tgt(s, p);
          if (t >= BD) continue;
          if (s.RM[p] < t) s.RM[p] = t;
          const f = s.FM[p] + 48;
          s.FM[p] = f > 255 ? 255 : f;
        }
      }
      s.rux[b] += s.rud[b];
      if (s.rux[b] < 0 || s.rux[b] >= bw) { s.rud[b] = -s.rud[b]; s.rux[b] += s.rud[b]; s.ruy[b] += 3; }
    }
    s.tx[b] = bx + s.rux[b]; s.ty[b] = by + (s.ruy[b] < bh ? s.ruy[b] : bh - 1);
    return;
  }
  // the chisels
  if (s.cd[b] > 0) { s.cd[b]--; return; }
  let hit = -1;
  for (let k = 0; k < 3 && hit < 0; k++) hit = scan(s, b, stg);
  if (hit < 0) {
    s.miss[b]++;
    if (s.miss[b] < 8) return;
    hit = sweep(s, b, stg);
    if (hit < 0) {
      // this stage is done
      const last = lastStage(s);
      if (stg >= last) { s.stg[b] = STG_SHOW; s.tm[b] = 150 + rndi(150); return; }
      s.stg[b] = stg + 1; s.miss[b] = 0; s.cd[b] = 8;
      if (stg + 1 === STG_RUB) { s.rux[b] = 0; s.ruy[b] = 1; s.rud[b] = 1; }
      return;
    }
    s.miss[b] = 4;
  } else s.miss[b] = 0;
  const mode = hit >> 16, y = (hit >> 8) & 255, x = hit & 255;
  // where a lot is left the point chisel comes back, whatever the stage
  const p = (s.by[b] + y) * W + s.bx[b] + x;
  if (stg === STG_PITCH || goal(s, p, STG_PITCH) - s.RM[p] > 6) {
    flake(s, b, x, y, mode);
    s.cd[b] = 4 + rndi(4);
  } else {
    stroke(s, b, x, y, stg);
    s.cd[b] = 2 + rndi(3);
  }
}

function partTick(s) {
  for (let i = 0; i < MAXP; i++) {
    const k = s.ps[i];
    if (!k) continue;
    if (k === 1) {
      const oy = s.py[i] >> 8;
      s.px[i] += s.pvx[i]; s.py[i] += s.pvy[i]; s.pvy[i] += 26;
      const x = s.px[i] >> 8, y = s.py[i] >> 8;
      if (x < 0 || x >= W || y >= H) { s.ps[i] = 0; continue; }
      // it lands on the banker or on the floor of its cell
      const c = y >= 0 ? s.CELL[y * W + x] : -1;
      if (c >= 0 && s.pvy[i] > 0) {
        const sy = s.sy[c], fy = s.fy[c];
        const onBank = x >= s.kx0[c] && x <= s.kx1[c] && oy < sy && y >= sy - 1;
        const fl = fy + (s.pland[i] & 3);
        if (onBank || y >= fl) {
          s.ps[i] = 2; s.pl[i] = 400 + rndi(500);
          s.py[i] = (onBank ? sy - 1 : fl < H ? fl : H - 1) * 256;
        }
      }
    } else if (k === 2) {
      if (--s.pl[i] <= 0) s.ps[i] = 0;
    } else {
      s.px[i] += s.pvx[i]; s.py[i] += s.pvy[i];
      if (--s.pl[i] <= 0) s.ps[i] = 0;
    }
  }
}

function tick(s) {
  for (let b = 0; b < s.nb; b++) blockTick(s, b);
  partTick(s);
  s.dust -= s.dust >> 6;
  s.sunt = (s.sunt + 1) % SUNT;
  s.clk = (s.clk + 1) & 1048575;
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
  const lay = (s.k2 + 128) >> 8;
  if (!s.init) {
    s.init = 1;
    setLayout(s, lay);
    for (let b = 0; b < s.nb; b++) {
      newBlock(s, b);
      for (let y = 0; y < s.bh[b]; y++) genRow(s, b, y);
      s.stg[b] = STG_PITCH; s.cd[b] = 0;
    }
    // the yard has been at work a while: each block part-way through
    const pre = new Int32Array(MAXB);
    for (let b = 0; b < s.nb; b++) pre[b] = b === 0 ? 900 : 200 + rndi(1600);
    let most = 0;
    for (let b = 0; b < s.nb; b++) if (pre[b] > most) most = pre[b];
    for (let t = 0; t < most; t++) {
      for (let b = 0; b < s.nb; b++) if (t >= most - pre[b]) blockTick(s, b);
      s.dust -= s.dust >> 6;
      if (t === most - 60) s.ps.fill(0);
      if (t >= most - 60) partTick(s);
    }
  }
  if (lay !== s.lay) {
    // another yard: the pieces are cleared and new blocks come in
    setLayout(s, lay);
    s.ps.fill(0);
    for (let b = 0; b < s.nb; b++) { newBlock(s, b); s.stg[b] = STG_FETCH; s.gy[b] = 0; }
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// how far a block hangs above its banker, in LEDs, as it is lowered or lifted
function lift(s, b) {
  const stg = s.stg[b];
  if (stg === STG_LOWER) { const t = s.tm[b]; return ((t * t) * (s.bh[b] + 8)) / 900 | 0; }
  if (stg === STG_LIFT) { const t = 30 - s.tm[b]; return ((t * t) * (s.bh[b] + 8)) / 900 | 0; }
  return 0;
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const FB = s.FB, SB = s.SB, SR = s.SR, TB = s.TB, BG = s.BG;
  FB.set(BG);
  SB.fill(BD);
  // where the stone is: the surface depth seen at each LED
  for (let b = 0; b < s.nb; b++) {
    if (s.stg[b] === STG_FETCH) continue;
    const up = lift(s, b);
    const bx = s.bx[b], by = s.by[b], bw = s.bw[b], bh = s.bh[b], top = s.cy[b];
    // the shadow falls down and to the right, on the wall and the banker of the cell
    const o = s.cw[b] >> 4, xr = s.cx[b] + s.cw[b], fyb = s.fy[b];
    for (let y = 0; y < bh; y++) {
      const yy = by + y - up;
      if (yy < top) continue;
      for (let x = 0; x < bw; x++) {
        const p = (by + y) * W + bx + x;
        const t = tgt(s, p), r = s.RM[p];
        const d = r < t ? r : t;
        if (d >= BD) continue;
        const q = yy * W + bx + x;
        SB[q] = d; SR[q] = p; TB[q] = t;
        if (bx + x + o < xr && yy + o < fyb) {
          const k = (q + o * W + o) * 3;
          FB[k] = (FB[k] * 9) >> 4; FB[k + 1] = (FB[k + 1] * 9) >> 4; FB[k + 2] = (FB[k + 2] * 9) >> 4;
        }
      }
    }
    // the ropes while it hangs
    if (up > 0) {
      for (let y = top; y < by - up; y++) for (const x of [bx + 2, bx + bw - 3]) {
        const q = (y * W + x) * 3;
        FB[q] = 168; FB[q + 1] = 146; FB[q + 2] = 104;
      }
    }
  }
  // the stone, lit from the window at the upper left
  const gloss = (s.k4 + 256) >> 1;
  for (let b = 0; b < s.nb; b++) {
    if (s.stg[b] === STG_FETCH) continue;
    const up = lift(s, b), bx = s.bx[b], bw = s.bw[b];
    let y0 = s.by[b] - up;
    if (y0 < s.cy[b]) y0 = s.cy[b];
    const y1 = s.by[b] + s.bh[b] - up;
    const st = STONE[s.stone[b]], vt = VT[st[8]];
    for (let y = y0; y < y1; y++) for (let x = bx; x < bx + bw; x++) {
      const q = y * W + x;
      const d = SB[q];
      if (d >= BD) continue;
      const e = d + 12;
      const l = x > 0 && SB[q - 1] < BD ? SB[q - 1] : e;
      const r = x < W - 1 && SB[q + 1] < BD ? SB[q + 1] : e;
      const u = y > 0 && SB[q - W] < BD ? SB[q - W] : e;
      const dn = y < H - 1 && SB[q + W] < BD ? SB[q + W] : e;
      let idx = 128 - (((r - l) + (dn - u)) * 5);
      idx = idx < 0 ? 0 : idx > 255 ? 255 : idx;
      const p = SR[q], t = TB[q];
      // the body and the veins, sliding as the surface goes deeper
      const v = (vt[(s.PM[p] + ((d * st[7]) >> 3)) & 255] * st[6]) >> 8;
      let cr = st[0] + (((st[3] - st[0]) * v) >> 8), cg = st[1] + (((st[4] - st[1]) * v) >> 8), cb = st[2] + (((st[5] - st[2]) * v) >> 8);
      const fm = s.FM[p];
      const f = (fm * gloss) >> 8;
      // grain, which the rubbing takes down
      const gr = ((s.GM[p] - 16) * (300 - f)) >> 8;
      cr += gr; cg += gr; cb += gr;
      // stone dust and bruising where the tool has been and the surface is not yet down
      let rough = s.RM[p] > 0 && d < t ? 60 + (t - d) * 8 : 0;
      if (rough > 150) rough = 150;
      const dust = rough + ((256 - fm) >> 3);
      cr += ((236 - cr) * dust) >> 8; cg += ((232 - cg) * dust) >> 8; cb += ((226 - cb) * dust) >> 8;
      // polish deepens the colour
      const m = ((cr + cg + cb) * 85) >> 8;
      cr += ((cr - m) * f) >> 8; cg += ((cg - m) * f) >> 8; cb += ((cb - m) * f) >> 8;
      const lt = (SHADE[idx] * (256 - (d >> 2))) >> 8;
      const sp = (SPEC[idx] * f) >> 8;
      const R = ((cr * lt) >> 8) + sp, G = ((cg * lt) >> 8) + sp, B = ((cb * lt) >> 8) + sp;
      const k = q * 3;
      FB[k] = R < 0 ? 0 : R > 255 ? 255 : R; FB[k + 1] = G < 0 ? 0 : G > 255 ? 255 : G; FB[k + 2] = B < 0 ? 0 : B > 255 ? 255 : B;
    }
  }
  // the sun's beams from two high windows, brighter for the stone dust in the air
  {
    let cloud = 200 + (SIN[((s.clk * 3) >> 2) & 1023] >> 8) + (SIN[((s.clk * 5) >> 3) & 1023] >> 9);
    if (cloud > 256) cloud = 256;
    const A = (cloud * (64 + s.dust)) >> 8;
    const o0 = -364 + ((s.sunt * 584) / SUNT | 0);
    // the second window is narrower and further along, so the two beams never trade places
    for (let j = 0; j < 2; j++) {
      let o4 = o0 - j * 250;
      if (o4 < -364) o4 += 584;
      const wb = j ? 40 : 64, Aj = j ? (A * 180) >> 8 : A;
      for (let y = 0; y < H; y++) {
        let xa = (((o4 << 6) + 147 * y) / 210 | 0) - 1, xb = ((((o4 + wb) << 6) + 147 * y) / 210 | 0) + 1;
        if (xa < 0) xa = 0;
        if (xb > W - 1) xb = W - 1;
        for (let x = xa; x <= xb; x++) {
          const k = ((210 * x - 147 * y) >> 6) - o4;
          if (k < 0 || k >= wb) continue;
          const add = (Aj * BEAM[j ? (k * 205) >> 7 : k]) >> 10;
          const q = (y * W + x) * 3;
          const r = FB[q] + add, g = FB[q + 1] + ((add * 200) >> 8), bl = FB[q + 2] + ((add * 110) >> 8);
          FB[q] = r > 255 ? 255 : r; FB[q + 1] = g > 255 ? 255 : g; FB[q + 2] = bl > 255 ? 255 : bl;
        }
      }
    }
  }
  // chips lying, chips flying, dust
  for (let i = 0; i < MAXP; i++) {
    const k = s.ps[i];
    if (!k) continue;
    const x = s.px[i] >> 8, y = s.py[i] >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const q = (y * W + x) * 3;
    if (k === 1 || k === 2) {
      const lit = k === 2 ? 170 : 256;
      FB[q] = (s.pr[i] * lit) >> 8; FB[q + 1] = (s.pg[i] * lit) >> 8; FB[q + 2] = (s.pb[i] * lit) >> 8;
      if (s.psz[i] > 1 && x + 1 < W) { FB[q + 3] = (s.pr[i] * lit) >> 9; FB[q + 4] = (s.pg[i] * lit) >> 9; FB[q + 5] = (s.pb[i] * lit) >> 9; }
    } else {
      const a = s.pl[i] > 20 ? 70 : s.pl[i] * 3;
      FB[q] += ((s.pr[i] - FB[q]) * a) >> 8; FB[q + 1] += ((s.pg[i] - FB[q + 1]) * a) >> 8; FB[q + 2] += ((s.pb[i] - FB[q + 2]) * a) >> 8;
    }
  }
  // the chisels and the rubbing stone
  for (let b = 0; b < s.nb; b++) {
    const stg = s.stg[b];
    if (stg < STG_PITCH || stg > STG_RUB) continue;
    const tx = s.tx[b], ty = s.ty[b];
    if (stg === STG_RUB) {
      for (let dy = -1; dy <= 0; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = tx + dx + 1, y = ty + dy + 1;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const q = (y * W + x) * 3;
        FB[q] = 96 + dx * 10; FB[q + 1] = 104 + dx * 10; FB[q + 2] = 98 + dx * 10;
      }
      continue;
    }
    // the chisel comes in from the lower right, pulled back for a tick after each blow
    const back = s.tage[b] < 2 ? 0 : 1;
    for (let i = 1; i <= 7; i++) {
      const x = tx + ((i + back) * 9 >> 4) + 1, y = ty + ((i + back) * 13 >> 4) + 1;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const q = (y * W + x) * 3;
      if (i <= 4) { const g = i === 1 ? 210 : 150 + (i & 1) * 30; FB[q] = g; FB[q + 1] = g + 6; FB[q + 2] = g + 16; }
      else { FB[q] = 120; FB[q + 1] = 84; FB[q + 2] = 52; }
    }
    if (s.tage[b] < 3) {
      const a = (3 - s.tage[b]) * 70;
      const q = (ty * W + tx) * 3;
      if (tx >= 0 && tx < W && ty >= 0 && ty < H) {
        FB[q] += ((255 - FB[q]) * a) >> 8; FB[q + 1] += ((244 - FB[q + 1]) * a) >> 8; FB[q + 2] += ((210 - FB[q + 2]) * a) >> 8;
      }
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
  }
}
