// ===== Patternflow pattern =====
// Title:   Silver Ball
// Family:  pinball
// Idea:    A pinball table seen from above, outlined in neon, plays itself: a silver ball shot up the right-hand lane rolls down through pop bumpers and slingshots, two flippers swing at it a little late or not at all, every hit sends a flash and a ripple round the neon, and when the ball drains the next one comes up the lane, so no game runs the same way twice.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Pinball, whose parts the table borrows (pop bumpers, slingshots, flippers, rollover lights, the plunger lane; the first flippers were Gottlieb's Humpty Dumpty, 1947, year from memory); the collisions are the textbook circle-against-segment and circle-against-circle impulse with a restitution, in integers; the table, the autopilot and the drawing original, pattern round 342
// Round:   342
// ===============================
// @matrix 64x128
// @knobs Layout=1..5, Tilt=0..4, Kick=-1..1, Balls=1..4
//
// Knob 1: Layout. Which table is played. 1, the opening, is three pop bumpers in a triangle; 2 is five bumpers set like the five on a die; 3 is one big bumper between two guide walls that cut the middle of the table into lanes, with two small bumpers above; 4 is a field of eleven small pins, quiet and glancing, that the ball ricochets through like a Galton board; 5 is a single bumper alone. Changing it rebuilds the walls and bumpers and sends every ball back to the lane.
// Knob 2: Tilt. How the table leans. At 2, the opening, it stands level and the ball falls straight down; toward 0 the left side sinks and the ball drifts left, toward 4 the right side sinks and it drifts right, with a sideways pull at the ends a little over half of gravity. The light on the board leans with it, brighter on the low side.
// Knob 3: Kick. How hard the bumpers and slingshots hit back. At -1 a bumper is a dead cushion that returns 45% of the ball's speed and a slingshot only nudges; at 0, the opening, a bumper adds 75 LED/s along the line of the hit and returns 65%; at 1 it adds 150 LED/s and returns 85%, so the ball is fired about and the flashes grow. Pins never kick, so in layout 4 only the slingshots and the size of the flashes answer to it.
// Knob 4: Balls. How many balls are on the table, 1 to 4. They go up the right-hand lane one at a time, about 0.3 s apart, and each drains and comes back on its own. Balls collide and bounce apart, and with 3 or 4 the table fills with crossing tails.
//
// The table. A 64 by 128 board seen from above: side walls, a round ceiling, a launch lane on the right closed at the top by a one-way gate, two aprons and two slingshots above two flippers. The walls are neon running from magenta through violet to cyan, the bumpers are amber caps with a ring that spreads when they are hit, and the rollover lights come on when a ball passes and fade out slowly. There is no score and nothing is written.
//
// The ground. A dim indigo lit by a lamp over the board. The lamp's place and the ground's colour drift on five clocks of 97, 131, 112.5, 179 and 157 s that do not come round together, so no two minutes look alike. Where a ball has been the ground glows a little, in 8 LED cells that fill as the ball passes and empty over about eight seconds.
//
// The game. Positions and velocities are integers in Q16 LED units and the physics takes a fixed 4 ms step, as many steps to a frame as the microseconds it was given add up to (at most twelve), so 30 and 60 frames a second play the same ball. A ball is a disk of 2.5 LED radius that bounces off segments, circles, flippers (with the flipper's own speed added) and other balls. The flippers are an autopilot: when a ball comes down into a flipper's zone it swings after a random delay of up to 60 ms, and one time in four it lets the ball by and looks again 0.28 s later. A ball that falls past the flippers drains with a glow along the bottom and goes back to the lane after a random wait of 0.4 to 1.9 s. A ball that stays slower than 6 LED/s for 1.5 s is nudged.
//
// The device twin, silver-ball.h, draws the same frames: the physics and the drawing are integer arithmetic throughout (the one square root is a bit-by-bit integer root run only when a ball touches something), every random number is one 32-bit draw, and the drawing reads tables built at load, so a .h that draws esp_random() where this draws Math.random() through rnd32 plays the same game LED for LED.

const W = 64;
const H = 128;
const NPX = W * H;
const STEP_US = 4000;
const MAX_STEPS = 12;
const RB = 163840; // the ball's radius, 2.5 LED, Q16
const GRAV = 76; // Q16 LED per step per step, about 72 LED/s/s
const VMAX = 49000; // each velocity component, Q16 LED per step, about 187 LED/s
const TN = 20; // tail samples
const MAXBUM = 12;
const MAXINS = 8;
const MAXSEG = 48;
const MAXLP = 3200;
const NF = 20; // flipper angle steps from rest to raised
const FR = 104858; // flipper half-thickness, 1.6 LED
const FLEN = 851968; // flipper length, 13 LED
const SLOW2 = 1500 * 1500;
const SLOW_STEPS = 375;
const KTHR = 700;
const DEP = 240; // what a ball leaves in the afterglow cell it is in, Q8 per step
const GLK = 12; // the afterglow's weight in the ground light, eighths
const ENTRY_X = 3833856; // 58.5 LED, the middle of the launch lane
const ENTRY_Y = 7962624; // 121.5 LED, the ball resting on the lane floor
const SSCALE = 30;

// a quarter of a sine, Q14, 256 steps; the rest is mirrored from it
const QS = [
  0, 101, 201, 302, 402, 503, 603, 704, 804, 904, 1005, 1105, 1205, 1306, 1406, 1506,
  1606, 1706, 1806, 1906, 2006, 2105, 2205, 2305, 2404, 2503, 2603, 2702, 2801, 2900, 2999, 3098,
  3196, 3295, 3393, 3492, 3590, 3688, 3786, 3883, 3981, 4078, 4176, 4273, 4370, 4467, 4563, 4660,
  4756, 4852, 4948, 5044, 5139, 5235, 5330, 5425, 5520, 5614, 5708, 5803, 5897, 5990, 6084, 6177,
  6270, 6363, 6455, 6547, 6639, 6731, 6823, 6914, 7005, 7096, 7186, 7276, 7366, 7456, 7545, 7635,
  7723, 7812, 7900, 7988, 8076, 8163, 8250, 8337, 8423, 8509, 8595, 8680, 8765, 8850, 8935, 9019,
  9102, 9186, 9269, 9352, 9434, 9516, 9598, 9679, 9760, 9841, 9921, 10001, 10080, 10159, 10238, 10316,
  10394, 10471, 10549, 10625, 10702, 10778, 10853, 10928, 11003, 11077, 11151, 11224, 11297, 11370, 11442, 11514,
  11585, 11656, 11727, 11797, 11866, 11935, 12004, 12072, 12140, 12207, 12274, 12340, 12406, 12472, 12537, 12601,
  12665, 12729, 12792, 12854, 12916, 12978, 13039, 13100, 13160, 13219, 13279, 13337, 13395, 13453, 13510, 13567,
  13623, 13678, 13733, 13788, 13842, 13896, 13949, 14001, 14053, 14104, 14155, 14206, 14256, 14305, 14354, 14402,
  14449, 14497, 14543, 14589, 14635, 14680, 14724, 14768, 14811, 14854, 14896, 14937, 14978, 15019, 15059, 15098,
  15137, 15175, 15213, 15250, 15286, 15322, 15357, 15392, 15426, 15460, 15493, 15525, 15557, 15588, 15619, 15649,
  15679, 15707, 15736, 15763, 15791, 15817, 15843, 15868, 15893, 15917, 15941, 15964, 15986, 16008, 16029, 16049,
  16069, 16088, 16107, 16125, 16143, 16160, 16176, 16192, 16207, 16221, 16235, 16248, 16261, 16273, 16284, 16295,
  16305, 16315, 16324, 16332, 16340, 16347, 16353, 16359, 16364, 16369, 16373, 16376, 16379, 16381, 16383, 16384,
  16384,
];
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = i < 256 ? QS[i] : i < 512 ? QS[512 - i] : i < 768 ? -QS[i - 512] : -QS[1024 - i];

const fl16 = (v) => Math.floor(v / 65536);
const fl14 = (v) => Math.floor(v / 16384);

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// integer square root, bit by bit
function isqrt(n) {
  let r = 0;
  let bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit !== 0) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}

// 255 up to lo, 0 from hi, a smooth step between
function sstep(lo, hi, x) {
  if (x <= lo) return 255;
  if (x >= hi) return 0;
  const t = Math.floor(((hi - x) * 255) / (hi - lo));
  return Math.floor((t * t * (765 - 2 * t)) / 65025);
}

// ---- tables -------------------------------------------------------------
// half-LED distance squared to eighths of an LED
const ISQ = new Uint8Array(2917);
for (let n = 0; n < 2917; n++) ISQ[n] = isqrt(16 * n);
const RINGP = new Uint8Array(24); // a ring's cross-section, by eighths of an LED from its radius
for (let d = 0; d < 24; d++) RINGP[d] = sstep(8, 22, d);
const FILLIN = new Uint8Array(41); // a disk's soft edge, by eighths of an LED inside the rim
for (let u = 0; u < 41; u++) FILLIN[u] = 255 - sstep(0, 16, u);
const AURAP = new Uint8Array(96); // the glow outside a rim
for (let u = 0; u < 96; u++) AURAP[u] = sstep(0, 96, u);
const INSP = new Uint8Array(24); // a rollover light's disk
for (let d = 0; d < 24; d++) INSP[d] = sstep(14, 22, d);
// by squared distance in sixteenths of an LED
const BALLP = new Uint8Array(530); // the ball's coverage, by d2 / 4
const BALLS = new Uint8Array(530); // and its shading, bright in the middle
const HLP = new Uint8Array(230); // the highlight
const TAILP = new Uint8Array(450);
const CAPP = new Uint8Array(370); // a flipper's cross-section
const GLOWB = new Uint8Array(202); // the soft glow round a ball, by d2 / 128
for (let n = 0; n < 530; n++) {
  const d = isqrt(4 * n);
  BALLP[n] = sstep(36, 46, d);
  BALLS[n] = d >= 40 ? 0 : 255 - Math.floor((d * 255) / 40);
}
for (let n = 0; n < 230; n++) HLP[n] = sstep(0, 30, isqrt(4 * n));
for (let n = 0; n < 450; n++) TAILP[n] = sstep(14, 42, isqrt(4 * n));
for (let n = 0; n < 370; n++) CAPP[n] = sstep(17, 38, isqrt(4 * n));
for (let n = 0; n < 202; n++) GLOWB[n] = sstep(0, 160, isqrt(128 * n));
// neon colours: magenta to violet to cyan across 32 steps, then amber
const PALR = new Uint8Array(33);
const PALG = new Uint8Array(33);
const PALB = new Uint8Array(33);
{
  const M = [255, 36, 170], V = [150, 70, 255], C = [24, 206, 255], A = [255, 150, 18];
  for (let c = 0; c < 32; c++) {
    const from = c < 16 ? M : V;
    const to = c < 16 ? V : C;
    const t = (c & 15) * 17;
    PALR[c] = from[0] + (((to[0] - from[0]) * t) >> 8);
    PALG[c] = from[1] + (((to[1] - from[1]) * t) >> 8);
    PALB[c] = from[2] + (((to[2] - from[2]) * t) >> 8);
  }
  PALR[32] = A[0];
  PALG[32] = A[1];
  PALB[32] = A[2];
}
// the rows' and columns' share of the ground light
// the room light drifts on five clocks of 97, 131, 112.5, 179 and 157 s, as 32-bit phase steps per physics step;
// the blue clock turns twice in a quarter of 900 s, so the mean brightness of a quarter does not lean on its phase
const PHI = [177112, 131144, 152716, 95977, 109426];
const AMB = 190; // how far a colour channel of the ground swings, Q8

// each ball's glow has a tint of its own: ice, gold, teal, rose
const HALO = [190, 215, 255, 255, 190, 90, 90, 225, 215, 255, 120, 170];

// the flippers: angle in 1024ths of a turn at each step, 71 (25 degrees below level) to -91
const AN = new Int16Array(NF + 1);
for (let f = 0; f <= NF; f++) AN[f] = 71 - Math.floor((162 * f) / NF);
// pivots, Q16
const FPX = [11 * 65536, 47 * 65536];
const FPY = [114 * 65536, 114 * 65536];
// by flipper and step: direction (Q14) and tip (Q16)
const FUX = [new Int16Array(NF + 1), new Int16Array(NF + 1)];
const FUY = [new Int16Array(NF + 1), new Int16Array(NF + 1)];
const FTX = [new Int32Array(NF + 1), new Int32Array(NF + 1)];
const FTY = [new Int32Array(NF + 1), new Int32Array(NF + 1)];
for (let f = 0; f < 2; f++)
  for (let a = 0; a <= NF; a++) {
    const c = SIN[(AN[a] + 256) & 1023];
    const s = SIN[AN[a] & 1023];
    const ux = f === 0 ? c : -c;
    FUX[f][a] = ux;
    FUY[f][a] = s;
    FTX[f][a] = FPX[f] + fl14(FLEN * ux);
    FTY[f][a] = FPY[f] + fl14(FLEN * s);
  }

// ---- layouts --------------------------------------------------------------
// bumpers [x2, y2, r2, pin] in half LEDs (r2 is the cap radius), rollover lights [x2, y2],
// and guide walls [x1, y1, x2, y2] in LEDs
const TOP = [[40, 26], [58, 20], [76, 26]];
const FOOT = [[46, 186], [70, 186]];
const LAYOUTS = [
  { bum: [[36, 92, 9, 0], [80, 92, 9, 0], [58, 124, 9, 0]], ins: [...TOP, [18, 128], [98, 128], ...FOOT], guides: [] },
  { bum: [[30, 80, 9, 0], [86, 80, 9, 0], [58, 104, 9, 0], [30, 128, 9, 0], [86, 128, 9, 0]], ins: [...TOP, [18, 104], [98, 104], ...FOOT], guides: [] },
  { bum: [[58, 112, 13, 0], [44, 60, 6, 0], [72, 60, 6, 0]], ins: [...TOP, [17, 104], [99, 104], [58, 156], ...FOOT], guides: [[14, 36, 14, 70], [44, 36, 44, 70]] },
  {
    bum: [[28, 76, 4, 1], [58, 76, 4, 1], [88, 76, 4, 1], [43, 96, 4, 1], [73, 96, 4, 1], [28, 116, 4, 1], [58, 116, 4, 1], [88, 116, 4, 1], [43, 136, 4, 1], [73, 136, 4, 1], [58, 156, 4, 1]],
    ins: [...TOP, [16, 96], [100, 96], ...FOOT],
    guides: [],
  },
  { bum: [[58, 120, 7, 0]], ins: [...TOP, [18, 120], [98, 120], [58, 156], ...FOOT], guides: [] },
];

// ---- state ----------------------------------------------------------------
function newState() {
  const st = {
    layout: 0, nb: 0, tq: 0, kq: 32768, bumpAdd: 0, slingAdd: 0, ebump: 0, flashMax: 0,
    acc: 0, tick: 0, hh: 0,
    bx: new Int32Array(4), by: new Int32Array(4), vx: new Int32Array(4), vy: new Int32Array(4),
    bs: new Uint8Array(4), bw: new Int32Array(4), slow: new Int32Array(4),
    hist: new Int32Array(4 * TN * 2),
    bf: new Uint8Array(MAXBUM), ba: new Uint8Array(MAXBUM).fill(255),
    il: new Int32Array(MAXINS), sf: new Uint8Array(2), drain: 0,
    fa: new Int32Array(2), fp: new Int32Array(2), fs: new Int32Array(2), fw: new Int32Array(2), fc: new Int32Array(2),
    rip: 0, rclk: 0, ph: new Uint32Array(5),
    nSeg: 0, nStatic: 0, cum: 0, cumStatic: 0,
    sAx: new Int32Array(MAXSEG), sAy: new Int32Array(MAXSEG), sBx: new Int32Array(MAXSEG), sBy: new Int32Array(MAXSEG),
    sUx: new Int32Array(MAXSEG), sUy: new Int32Array(MAXSEG), sLen: new Int32Array(MAXSEG),
    sKind: new Uint8Array(MAXSEG), sGrp: new Uint8Array(MAXSEG), sWt: new Uint8Array(MAXSEG), sS0: new Int32Array(MAXSEG),
    sMinX: new Int32Array(MAXSEG), sMaxX: new Int32Array(MAXSEG), sMinY: new Int32Array(MAXSEG), sMaxY: new Int32Array(MAXSEG),
    fb: new Uint8Array(NPX * 3),
    nLP: 0, lpPos: new Uint16Array(MAXLP), lpW: new Uint8Array(MAXLP), lpS: new Uint8Array(MAXLP), lpC: new Uint8Array(MAXLP), lpG: new Uint8Array(MAXLP),
    colG: new Int32Array(W), tg: new Int32Array(W),
    gl: new Int32Array(128), rv: new Int32Array(8), gxa: new Int32Array(W), gxb: new Int32Array(W), gxf: new Int32Array(W),
  };
  addStatic(st);
  return st;
}

// a wall: endpoints in Q16, kind 0 wall, 1 sling rubber, 2 one-way gate
function addSeg(st, ax, ay, bx, by, kind, grp, wt) {
  const k = st.nSeg++;
  const dx = bx - ax;
  const dy = by - ay;
  const lq = isqrt(Math.floor((dx * dx + dy * dy) / 1048576)); // the length in Q6
  st.sAx[k] = ax;
  st.sAy[k] = ay;
  st.sBx[k] = bx;
  st.sBy[k] = by;
  st.sLen[k] = lq * 1024;
  st.sUx[k] = Math.trunc((dx * 16) / lq);
  st.sUy[k] = Math.trunc((dy * 16) / lq);
  st.sKind[k] = kind;
  st.sGrp[k] = grp;
  st.sWt[k] = wt;
  st.sS0[k] = st.cum;
  st.cum += lq >> 2; // the length in Q4
  st.sMinX[k] = Math.min(ax, bx) - RB;
  st.sMaxX[k] = Math.max(ax, bx) + RB;
  st.sMinY[k] = Math.min(ay, by) - RB;
  st.sMaxY[k] = Math.max(ay, by) + RB;
}

function addStatic(st) {
  const P = (v) => v * 65536;
  st.nSeg = 0;
  st.cum = 0;
  addSeg(st, P(11), P(114), P(3), P(104), 0, 0, 255); // left apron
  addSeg(st, P(3), P(104), P(3), P(34), 0, 0, 255); // left wall
  for (let i = 0; i < 16; i++) {
    const t0 = 512 + 32 * i;
    const t1 = t0 + 32;
    const x0 = P(32.5) + fl14(P(29.5) * SIN[(t0 + 256) & 1023]);
    const y0 = P(34) + fl14(P(29.5) * SIN[t0 & 1023]);
    const x1 = P(32.5) + fl14(P(29.5) * SIN[(t1 + 256) & 1023]);
    const y1 = P(34) + fl14(P(29.5) * SIN[t1 & 1023]);
    addSeg(st, x0, y0, x1, y1, 0, 0, 255); // the ceiling
  }
  addSeg(st, P(62), P(34), P(62), P(124), 0, 0, 255); // right wall
  addSeg(st, P(62), P(124), P(55), P(124), 0, 0, 255); // lane floor
  addSeg(st, P(55), P(124), P(55), P(50), 0, 0, 255); // lane inner wall
  addSeg(st, P(55), P(50), P(62), P(44), 2, 0, 110); // the one-way gate at the lane top
  addSeg(st, P(55), P(104), P(47), P(114), 0, 0, 255); // right apron
  addSeg(st, P(3), P(84), P(16), P(102), 1, 1, 255); // left sling, rubber
  addSeg(st, P(3), P(102), P(16), P(102), 0, 1, 255); // and its base
  addSeg(st, P(55), P(84), P(42), P(102), 1, 2, 255); // right sling
  addSeg(st, P(55), P(102), P(42), P(102), 0, 2, 255);
  st.nStatic = st.nSeg;
  st.cumStatic = st.cum;
}

// the rollover lights' trigger distance, 3.6 LED
const INS_R = 235930;
const INS_R2 = INS_R * INS_R;

// ---- the table: layouts, balls, drawing the still lines ------------------
// every still line of the table is rasterised once into a list of lit LEDs
function bake(st) {
  const fb = st.fb;
  fb.fill(0, 0, NPX * 3);
  const Wp = 0;
  const Sp = NPX;
  const Gp = NPX * 2;
  for (let k = 0; k < st.nSeg; k++) {
    const ax = st.sAx[k] >> 12;
    const ay = st.sAy[k] >> 12;
    const bx = st.sBx[k] >> 12;
    const by = st.sBy[k] >> 12;
    const ex = bx - ax;
    const ey = by - ay;
    const len2 = ex * ex + ey * ey;
    const lenQ4 = isqrt(len2);
    const wt = st.sWt[k];
    const s0 = st.sS0[k];
    let x0 = (Math.min(ax, bx) >> 4) - 4;
    let x1 = (Math.max(ax, bx) >> 4) + 4;
    let y0 = (Math.min(ay, by) >> 4) - 4;
    let y1 = (Math.max(ay, by) >> 4) + 4;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = 16 * x + 8;
        const py = 16 * y + 8;
        const rx = px - ax;
        const ry = py - ay;
        const dot = rx * ex + ry * ey;
        let d2;
        let a;
        if (dot <= 0) {
          d2 = rx * rx + ry * ry;
          a = 0;
        } else if (dot >= len2) {
          d2 = (px - bx) * (px - bx) + (py - by) * (py - by);
          a = lenQ4;
        } else {
          const cr = rx * ey - ry * ex;
          d2 = Math.floor((cr * cr) / len2);
          a = Math.floor(dot / lenQ4);
        }
        if (d2 >= 2704) continue;
        const d4 = isqrt(d2);
        const core = sstep(12, 28, d4);
        const halo = (sstep(28, 52, d4) * 70) >> 8;
        let w = core > halo ? core : halo;
        w = (w * wt) >> 8;
        if (w < 10) continue;
        const i = y * W + x;
        if (w > fb[Wp + i]) {
          fb[Wp + i] = w;
          let s = Math.floor((s0 + a) / SSCALE);
          if (s > 255) s = 255;
          fb[Sp + i] = s;
          fb[Gp + i] = st.sGrp[k];
        }
      }
  }
  let n = 0;
  for (let i = 0; i < NPX; i++) {
    const w = fb[Wp + i];
    if (w === 0 || n >= MAXLP) continue;
    const g = fb[Gp + i];
    st.lpPos[n] = i;
    st.lpW[n] = w;
    st.lpS[n] = fb[Sp + i];
    st.lpC[n] = g ? 32 : (i & 63) >> 1;
    st.lpG[n] = g;
    n++;
  }
  st.nLP = n;
}

function queueBall(st, i, wait) {
  st.bs[i] = 0;
  st.bw[i] = wait;
  st.slow[i] = 0;
}

function setLayout(st, lay) {
  st.layout = lay;
  const L = LAYOUTS[lay - 1];
  st.nSeg = st.nStatic;
  st.cum = st.cumStatic;
  for (let g = 0; g < L.guides.length; g++) {
    const q = L.guides[g];
    addSeg(st, q[0] * 65536, q[1] * 65536, q[2] * 65536, q[3] * 65536, 0, 0, 255);
  }
  bake(st);
  st.bf.fill(0);
  st.ba.fill(255);
  st.il.fill(0);
  st.sf.fill(0);
  st.drain = 0;
  st.rip = 0;
  st.gl.fill(0);
  for (let i = 0; i < 4; i++) {
    if (i < st.nb) queueBall(st, i, 60 + 70 * i);
    else st.bs[i] = 2;
  }
}

function launch(st, i) {
  const r1 = rnd32();
  const r2 = rnd32();
  st.bx[i] = ENTRY_X;
  st.by[i] = ENTRY_Y;
  st.vx[i] = ((r2 >>> 20) - 2048) * 3;
  st.vy[i] = -(39000 + Math.floor(((r1 >>> 20) * 10000) / 4096));
  st.bs[i] = 1;
  st.slow[i] = 0;
  for (let j = 0; j < TN; j++) {
    st.hist[(i * TN + j) * 2] = ENTRY_X;
    st.hist[(i * TN + j) * 2 + 1] = ENTRY_Y;
  }
}

function laneClear(st) {
  for (let i = 0; i < st.nb; i++) if (st.bs[i] === 1 && st.bx[i] > 3640000 && st.by[i] > 3670000) return false;
  return true;
}

// ---- collisions -------------------------------------------------------------
let gnx = 0;
let gny = 0;

// the ball i against a point at distance (dx, dy) from it, with the wall or bumper's radius `rad`;
// returns 0 for no contact, else 1 plus the speed of the impact along the normal
function contact(st, i, dx, dy, rad, e16, vsx, vsy, fnx, fny) {
  const d2 = dx * dx + dy * dy;
  if (d2 >= rad * rad) return 0;
  const dq = isqrt(Math.floor(d2 / 4096));
  let nx;
  let ny;
  if (dq === 0) {
    nx = fnx;
    ny = fny;
  } else {
    nx = Math.trunc((dx * 1024) / dq);
    ny = Math.trunc((dy * 1024) / dq);
  }
  const pen = rad - dq * 64;
  st.bx[i] += fl16(nx * pen);
  st.by[i] += fl16(ny * pen);
  gnx = nx;
  gny = ny;
  const vn = fl16((st.vx[i] - vsx) * nx + (st.vy[i] - vsy) * ny);
  if (vn < 0) {
    const j = fl16(vn * (65536 + e16));
    st.vx[i] -= fl16(j * nx);
    st.vy[i] -= fl16(j * ny);
    return 1 - vn;
  }
  return 1;
}

// the ball i against a segment from (ax, ay) along (ux, uy) Q14 for len, thickened by rad;
// dth is the segment's turn this step (Q16 radians) about its start, sg the turn's sign
function segContact(st, i, ax, ay, ux, uy, len, bx, by, rad, e16, dth, sg) {
  const px = st.bx[i];
  const py = st.by[i];
  const rx = px - ax;
  const ry = py - ay;
  let t = fl14(rx * ux + ry * uy);
  let cx;
  let cy;
  if (t <= 0) {
    t = 0;
    cx = ax;
    cy = ay;
  } else if (t >= len) {
    t = len;
    cx = bx;
    cy = by;
  } else {
    cx = ax + fl14(t * ux);
    cy = ay + fl14(t * uy);
  }
  let vsx = 0;
  let vsy = 0;
  if (dth !== 0) {
    const m = fl16(dth * t);
    vsx = fl14(m * -uy * sg);
    vsy = fl14(m * ux * sg);
  }
  return contact(st, i, px - cx, py - cy, rad, e16, vsx, vsy, uy * 4, -ux * 4);
}

const E_WALL = 45875;
const E_RUBBER = 39322;
const E_GATE = 32768;
const E_FLIP = 29491;
const E_PIN = 39322;
const E_BALL = 55000;

function bumpHit(st, k, pin) {
  st.bf[k] = pin ? st.flashMax >> 1 : st.flashMax;
  st.ba[k] = 0;
  st.rip += pin ? 22 : 70;
  if (st.rip > 255) st.rip = 255;
}

function ballInZone(st, f) {
  const sg = f === 0 ? 1 : -1;
  for (let i = 0; i < st.nb; i++) {
    if (st.bs[i] !== 1) continue;
    const a = (st.bx[i] - FPX[f]) * sg;
    const h = FPY[f] - st.by[i];
    if (a > -65536 && a < 17 * 65536 && h > -131072 && h < 9 * 65536 && st.vy[i] > -6000) return true;
  }
  return false;
}

// the autopilot: when a ball comes down to a flipper it swings, a little late or not at all
function pilot(st, f) {
  st.fp[f] = st.fa[f];
  switch (st.fs[f]) {
    case 0:
      if (st.fc[f] > 0) st.fc[f]--;
      else if (ballInZone(st, f)) {
        const r = rnd32();
        if ((r & 3) === 0) st.fc[f] = 70;
        else {
          st.fs[f] = 1;
          st.fw[f] = (r >>> 8) & 15;
        }
      }
      break;
    case 1:
      if (--st.fw[f] <= 0) st.fs[f] = 2;
      break;
    case 2:
      st.fa[f]++;
      if (st.fa[f] >= NF) {
        st.fa[f] = NF;
        st.fs[f] = 3;
        st.fw[f] = 14;
      }
      break;
    case 3:
      if (--st.fw[f] <= 0) st.fs[f] = 4;
      break;
    default:
      st.fa[f] -= 2;
      if (st.fa[f] <= 0) {
        st.fa[f] = 0;
        st.fs[f] = 0;
        st.fc[f] = 14;
      }
  }
}

function step(st) {
  const L = LAYOUTS[st.layout - 1];
  const nb = st.nb;
  st.tick++;
  for (let f = 0; f < 2; f++) pilot(st, f);
  for (let i = 0; i < nb; i++)
    if (st.bs[i] === 0) {
      if (st.bw[i] > 0) st.bw[i]--;
      else if (laneClear(st)) launch(st, i);
    }
  const gx = (st.tq * 40) >> 16;
  for (let i = 0; i < nb; i++) {
    if (st.bs[i] !== 1) continue;
    let vx = st.vx[i] + gx;
    let vy = st.vy[i] + GRAV;
    vx -= vx >> 11;
    vy -= vy >> 11;
    vx = vx < -VMAX ? -VMAX : vx > VMAX ? VMAX : vx;
    vy = vy < -VMAX ? -VMAX : vy > VMAX ? VMAX : vy;
    st.vx[i] = vx;
    st.vy[i] = vy;
    st.bx[i] += vx;
    st.by[i] += vy;
  }
  // ball against ball
  for (let i = 0; i < nb; i++) {
    if (st.bs[i] !== 1) continue;
    for (let j = i + 1; j < nb; j++) {
      if (st.bs[j] !== 1) continue;
      const dx = st.bx[j] - st.bx[i];
      const dy = st.by[j] - st.by[i];
      if (dx >= 2 * RB || dx <= -2 * RB || dy >= 2 * RB || dy <= -2 * RB) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 4 * RB * RB) continue;
      const dq = isqrt(Math.floor(d2 / 4096));
      let nx = 65536;
      let ny = 0;
      if (dq !== 0) {
        nx = Math.trunc((dx * 1024) / dq);
        ny = Math.trunc((dy * 1024) / dq);
      }
      const half = (2 * RB - dq * 64) >> 1;
      const sx = fl16(nx * half);
      const sy = fl16(ny * half);
      st.bx[i] -= sx;
      st.by[i] -= sy;
      st.bx[j] += sx;
      st.by[j] += sy;
      const rv = fl16((st.vx[j] - st.vx[i]) * nx + (st.vy[j] - st.vy[i]) * ny);
      if (rv < 0) {
        const jn = Math.floor(fl16(rv * (65536 + E_BALL)) / 2);
        const ix = fl16(jn * nx);
        const iy = fl16(jn * ny);
        st.vx[j] -= ix;
        st.vy[j] -= iy;
        st.vx[i] += ix;
        st.vy[i] += iy;
      }
    }
  }
  // each ball against the table
  for (let i = 0; i < nb; i++) {
    if (st.bs[i] !== 1) continue;
    for (let k = 0; k < st.nSeg; k++) {
      const px = st.bx[i];
      const py = st.by[i];
      if (px < st.sMinX[k] || px > st.sMaxX[k] || py < st.sMinY[k] || py > st.sMaxY[k]) continue;
      const kind = st.sKind[k];
      if (kind === 2 && st.vy[i] <= 0) continue;
      const e = kind === 1 ? E_RUBBER : kind === 2 ? E_GATE : E_WALL;
      const imp = segContact(st, i, st.sAx[k], st.sAy[k], st.sUx[k], st.sUy[k], st.sLen[k], st.sBx[k], st.sBy[k], RB, e, 0, 1);
      if (imp > KTHR && kind === 1) {
        const g = st.sGrp[k] - 1;
        st.vx[i] += fl16(st.slingAdd * gnx);
        st.vy[i] += fl16(st.slingAdd * gny);
        st.sf[g] = 255;
        st.rip += 50;
        if (st.rip > 255) st.rip = 255;
      }
    }
    for (let k = 0; k < L.bum.length; k++) {
      const b = L.bum[k];
      const pin = b[3];
      const rad = b[2] * 32768 + RB;
      const dx = st.bx[i] - b[0] * 32768;
      const dy = st.by[i] - b[1] * 32768;
      if (dx >= rad || dx <= -rad || dy >= rad || dy <= -rad) continue;
      const imp = contact(st, i, dx, dy, rad, pin ? E_PIN : st.ebump, 0, 0, 0, -65536);
      if (imp > KTHR) {
        if (!pin) {
          st.vx[i] += fl16(st.bumpAdd * gnx);
          st.vy[i] += fl16(st.bumpAdd * gny);
        }
        bumpHit(st, k, pin);
      }
    }
    for (let f = 0; f < 2; f++) {
      const a = st.fa[f];
      const dth = (AN[a] - AN[st.fp[f]]) * 402;
      segContact(st, i, FPX[f], FPY[f], FUX[f][a], FUY[f][a], FLEN, FTX[f][a], FTY[f][a], RB + FR, E_FLIP, dth, f === 0 ? 1 : -1);
    }
    // the speed limit, since a flipper or a kick can ask for more
    st.vx[i] = st.vx[i] < -VMAX ? -VMAX : st.vx[i] > VMAX ? VMAX : st.vx[i];
    st.vy[i] = st.vy[i] < -VMAX ? -VMAX : st.vy[i] > VMAX ? VMAX : st.vy[i];
  }
  // rollover lights, the drain, a ball that has stopped
  for (let i = 0; i < nb; i++) {
    if (st.bs[i] !== 1) continue;
    for (let k = 0; k < L.ins.length; k++) {
      const dx = st.bx[i] - L.ins[k][0] * 32768;
      const dy = st.by[i] - L.ins[k][1] * 32768;
      if (dx > -INS_R && dx < INS_R && dy > -INS_R && dy < INS_R && dx * dx + dy * dy < INS_R2) st.il[k] = 65535;
    }
    if (st.by[i] > 8355840 || st.by[i] < -524288 || st.bx[i] < 0 || st.bx[i] > 4194304) {
      const r = rnd32();
      queueBall(st, i, 100 + (r >>> 25) * 3);
      st.drain = 255;
      continue;
    }
    const sp2 = st.vx[i] * st.vx[i] + st.vy[i] * st.vy[i];
    if (sp2 < SLOW2) st.slow[i]++;
    else st.slow[i] = 0;
    if (st.slow[i] >= SLOW_STEPS) {
      const r1 = rnd32();
      const r2 = rnd32();
      if (st.bx[i] > 3640000 && st.by[i] > 5898240) {
        st.vx[i] = ((r2 >>> 20) - 2048) * 3;
        st.vy[i] = -(39000 + Math.floor(((r1 >>> 20) * 10000) / 4096));
      } else {
        st.vx[i] += ((r1 >>> 20) - 2048) * 12;
        st.vy[i] -= (r2 >>> 20) * 10;
        st.rip += 120;
        if (st.rip > 255) st.rip = 255;
      }
      st.slow[i] = 0;
    }
  }
  // the tail: every other step, each ball's place
  if ((st.tick & 1) === 0) {
    st.hh = (st.hh + 1) % TN;
    for (let i = 0; i < nb; i++) {
      if (st.bs[i] !== 1) continue;
      st.hist[(i * TN + st.hh) * 2] = st.bx[i];
      st.hist[(i * TN + st.hh) * 2 + 1] = st.by[i];
    }
  }
  // the afterglow: 8 LED cells that fill where a ball is and empty over about half a minute
  for (let i = 0; i < nb; i++) {
    if (st.bs[i] !== 1) continue;
    let cx = st.bx[i] >> 19;
    let cy = st.by[i] >> 19;
    cx = cx < 0 ? 0 : cx > 7 ? 7 : cx;
    cy = cy < 0 ? 0 : cy > 15 ? 15 : cy;
    const g = st.gl[cy * 8 + cx] + DEP;
    st.gl[cy * 8 + cx] = g > 65535 ? 65535 : g;
  }
  if ((st.tick & 15) === 0)
    for (let c = 0; c < 128; c++) {
      const g = st.gl[c];
      if (g > 0) st.gl[c] = g - (g >> 7) - 1;
    }
  // things fade
  for (let k = 0; k < L.bum.length; k++) {
    const f = st.bf[k];
    if (f > 0) {
      const nf = f - (f >> 4) - 3;
      st.bf[k] = nf < 0 ? 0 : nf;
    }
    if (st.ba[k] < 255) st.ba[k]++;
  }
  for (let k = 0; k < L.ins.length; k++) {
    const v = st.il[k];
    if (v > 0) {
      const nv = v - (v >> 8) - 16;
      st.il[k] = nv < 0 ? 0 : nv;
    }
  }
  for (let g = 0; g < 2; g++) {
    const f = st.sf[g];
    if (f > 0) {
      const nf = f - (f >> 4) - 3;
      st.sf[g] = nf < 0 ? 0 : nf;
    }
  }
  if (st.drain > 0) st.drain -= (st.drain >> 5) + 1;
  if (st.rip > 0) st.rip -= (st.rip >> 7) + 1;
  st.rclk = (st.rclk + 12) & 1023;
  for (let i = 0; i < 5; i++) st.ph[i] += PHI[i];
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [1, 2, 0, 1];
  let lay = Math.floor(kv[0] + 0.5);
  lay = lay < 1 ? 1 : lay > 5 ? 5 : lay;
  let tt = kv[1];
  tt = tt < 0 ? 0 : tt > 4 ? 4 : tt;
  let kk = kv[2];
  kk = kk < -1 ? -1 : kk > 1 ? 1 : kk;
  let nb = Math.floor(kv[3] + 0.5);
  nb = nb < 1 ? 1 : nb > 4 ? 4 : nb;
  st.tq = Math.floor((tt - 2) * 32768 + 0.5);
  st.kq = Math.floor((kk + 1) * 32768 + 0.5);
  st.bumpAdd = fl16(st.kq * 39322);
  st.slingAdd = fl16(st.kq * 30000) + 4000;
  st.ebump = 29491 + fl16(st.kq * 26214);
  st.flashMax = 110 + fl16(st.kq * 145);

  if (nb !== st.nb) {
    const was = st.nb;
    st.nb = nb;
    if (st.layout) {
      for (let i = 0; i < 4; i++) {
        if (i >= nb) st.bs[i] = 2;
        else if (i >= was) queueBall(st, i, 100 + 70 * (i - was));
      }
    }
  }
  if (lay !== st.layout) setLayout(st, lay);

  st.acc += Math.round(dt * 1e6);
  let steps = 0;
  while (st.acc >= STEP_US && steps < MAX_STEPS) {
    step(st);
    st.acc -= STEP_US;
    steps++;
  }
  if (st.acc > STEP_US) st.acc = STEP_US;
}

// ---- drawing ---------------------------------------------------------------
function add3(fb, o, r, g, b) {
  let v = fb[o] + r;
  fb[o] = v > 255 ? 255 : v;
  v = fb[o + 1] + g;
  fb[o + 1] = v > 255 ? 255 : v;
  v = fb[o + 2] + b;
  fb[o + 2] = v > 255 ? 255 : v;
}

function drawBumper(st, k, b) {
  const fb = st.fb;
  const cx2 = b[0];
  const cy2 = b[1];
  const r8 = b[2] * 4;
  const pin = b[3];
  const f = st.bf[k];
  const age = st.ba[k];
  const ringOn = age < 110;
  const rr8 = r8 + ((age * 11) >> 3);
  const extA = (r8 + (pin ? 56 : 100)) >> 3;
  const extR = ringOn ? ((pin ? Math.min(rr8, r8 + 60) : rr8) + 24) >> 3 : 0;
  const ext = extR > extA ? extR : extA;
  const ringAmp = ringOn ? (((255 - age * 2) * st.flashMax) >> 8) >> (pin ? 1 : 0) : 0;
  const x0 = Math.max(0, (cx2 >> 1) - ext - 1);
  const x1 = Math.min(W - 1, (cx2 >> 1) + ext + 1);
  const y0 = Math.max(0, (cy2 >> 1) - ext - 1);
  const y1 = Math.min(H - 1, (cy2 >> 1) + ext + 1);
  // a bumper shows its kick: dull rubber at the bottom of the knob, a charged halo that beats at the top
  const charge = pin ? 0 : st.kq >> 8;
  const beat = 192 + ((SIN[(st.rclk * 2 + k * 171) & 1023] * 63) >> 14);
  const AR = (pin ? 200 : 120 + (charge >> 2)) + (f >> 2);
  const AF = (pin ? 230 : 20 + ((charge * 40) >> 8)) + (f >> 1);
  const AA = (pin ? 6 : (charge * 130 * beat) >> 16) + (f >> 2);
  for (let y = y0; y <= y1; y++) {
    const dy = 2 * y + 1 - cy2;
    for (let x = x0; x <= x1; x++) {
      const dx = 2 * x + 1 - cx2;
      const n = dx * dx + dy * dy;
      if (n >= 2917) continue;
      const d8 = ISQ[n];
      let ring = 0;
      let fill = 0;
      let aura = 0;
      let e = d8 - r8;
      if (pin) fill = d8 < 24 ? INSP[d8] : 0;
      else if (e < 0) fill = FILLIN[-e > 40 ? 40 : -e];
      if (e < 0) e = -e;
      else if (e < 96 && !pin) aura = AURAP[e];
      const ae = e < 0 ? -e : e;
      if (ae < 24 && !pin) ring = RINGP[ae];
      let amber = (ring * AR + fill * AF) >> 8;
      const glow = (aura * AA) >> 8;
      const white = (((ring + fill) * f) >> 9);
      let hit = 0;
      if (ringAmp > 0) {
        let q = d8 - rr8;
        if (q < 0) q = -q;
        if (q < 24) hit = (RINGP[q] * ringAmp) >> 8;
      }
      amber += hit;
      if (amber === 0 && white === 0 && glow === 0) continue;
      add3(fb, (y * W + x) * 3, amber + white + glow, ((amber * 150 + white * 235) >> 8) + ((glow * 70) >> 8), ((amber * 16 + white * 200) >> 8) + ((glow * 95) >> 8));
    }
  }
}

function drawInsert(st, k, x2, y2) {
  const fb = st.fb;
  const v = st.il[k] >> 8;
  const c = k % 3 === 0 ? 32 : k % 3 === 1 ? 31 : 0;
  const lvl = 56 + ((v * 190) >> 8);
  const glow = (v * 90) >> 8;
  const x0 = Math.max(0, (x2 >> 1) - 6);
  const x1 = Math.min(W - 1, (x2 >> 1) + 6);
  const y0 = Math.max(0, (y2 >> 1) - 6);
  const y1 = Math.min(H - 1, (y2 >> 1) + 6);
  for (let y = y0; y <= y1; y++) {
    const dy = 2 * y + 1 - y2;
    for (let x = x0; x <= x1; x++) {
      const dx = 2 * x + 1 - x2;
      const n = dx * dx + dy * dy;
      if (n >= 2917) continue;
      const d8 = ISQ[n];
      let s = 0;
      if (d8 < 24) s = (INSP[d8] * lvl) >> 8;
      if (glow > 0 && d8 < 64) s += (AURAP[d8 + (d8 >> 1)] * glow) >> 8;
      if (s === 0) continue;
      add3(fb, (y * W + x) * 3, (PALR[c] * s) >> 8, (PALG[c] * s) >> 8, (PALB[c] * s) >> 8);
    }
  }
}

function drawFlipper(st, f) {
  const fb = st.fb;
  const a = st.fa[f];
  const ax = FPX[f] >> 12;
  const ay = FPY[f] >> 12;
  const bx = FTX[f][a] >> 12;
  const by = FTY[f][a] >> 12;
  const ux = FUX[f][a];
  const uy = FUY[f][a];
  const len4 = FLEN >> 12;
  const lvl = 190 + a * 3;
  const x0 = Math.max(0, (Math.min(ax, bx) >> 4) - 3);
  const x1 = Math.min(W - 1, (Math.max(ax, bx) >> 4) + 3);
  const y0 = Math.max(0, (Math.min(ay, by) >> 4) - 3);
  const y1 = Math.min(H - 1, (Math.max(ay, by) >> 4) + 3);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const px = 16 * x + 8;
      const py = 16 * y + 8;
      const rx = px - ax;
      const ry = py - ay;
      const t = (rx * ux + ry * uy) >> 14;
      let d2;
      if (t <= 0) d2 = rx * rx + ry * ry;
      else if (t >= len4) d2 = (px - bx) * (px - bx) + (py - by) * (py - by);
      else {
        const cr = (rx * uy - ry * ux) >> 14;
        d2 = cr * cr;
      }
      const n = d2 >> 2;
      if (n >= 370) continue;
      const v = (CAPP[n] * lvl) >> 8;
      if (v === 0) continue;
      add3(fb, (y * W + x) * 3, v, (v * 222) >> 8, (v * 150) >> 8);
    }
}

// where a ball has just gone down, the gap between the flippers glows
function drawDrain(st) {
  const fb = st.fb;
  for (let y = 112; y < H; y++) {
    const dy = 2 * y + 1 - 250;
    for (let x = 14; x < 46; x++) {
      const dx = 2 * x + 1 - 58;
      const n = dx * dx + dy * dy;
      if (n >= 2917) continue;
      const d8 = ISQ[n];
      if (d8 >= 90) continue;
      const v = (AURAP[d8 + 4] * st.drain) >> 9;
      if (v === 0) continue;
      add3(fb, (y * W + x) * 3, v, (v * 120) >> 8, (v * 60) >> 8);
    }
  }
}

function drawBall(st, i, queued, rank) {
  const fb = st.fb;
  let bq = st.bx[i] >> 12;
  let cq = st.by[i] >> 12;
  if (queued) {
    bq = ENTRY_X >> 12;
    cq = (ENTRY_Y - rank * 360448) >> 12;
  }
  const cx = bq >> 4;
  const cy = cq >> 4;
  // the glow
  for (let y = Math.max(0, cy - 10); y <= Math.min(H - 1, cy + 10); y++) {
    const dy = 16 * y + 8 - cq;
    for (let x = Math.max(0, cx - 10); x <= Math.min(W - 1, cx + 10); x++) {
      const dx = 16 * x + 8 - bq;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 25600) continue;
      const v = (GLOWB[d2 >> 7] * 255) >> 8;
      if (v === 0) continue;
      add3(fb, (y * W + x) * 3, (v * HALO[i * 3]) >> 8, (v * HALO[i * 3 + 1]) >> 8, (v * HALO[i * 3 + 2]) >> 8);
    }
  }
  // the tail
  if (!queued)
    for (let j = 0; j < TN; j++) {
      const hi = (i * TN + ((st.hh - j + TN) % TN)) * 2;
      const tq = st.hist[hi] >> 12;
      const uq = st.hist[hi + 1] >> 12;
      const amp = Math.floor((210 * (TN - j)) / TN);
      const sc = 256 + 18 * j;
      const tx = tq >> 4;
      const ty = uq >> 4;
      for (let y = Math.max(0, ty - 3); y <= Math.min(H - 1, ty + 3); y++) {
        const dy = 16 * y + 8 - uq;
        for (let x = Math.max(0, tx - 3); x <= Math.min(W - 1, tx + 3); x++) {
          const dx = 16 * x + 8 - tq;
          const n = (((dx * dx + dy * dy) * sc) >> 8) >> 2;
          if (n >= 450) continue;
          const v = (TAILP[n] * amp) >> 8;
          if (v === 0) continue;
          add3(fb, (y * W + x) * 3, (v * 215) >> 8, (v * 228) >> 8, v);
        }
      }
    }
  // the body
  for (let y = Math.max(0, cy - 3); y <= Math.min(H - 1, cy + 3); y++) {
    const dy = 16 * y + 8 - cq;
    for (let x = Math.max(0, cx - 3); x <= Math.min(W - 1, cx + 3); x++) {
      const dx = 16 * x + 8 - bq;
      const n = (dx * dx + dy * dy) >> 2;
      if (n >= 530) continue;
      const cover = BALLP[n];
      if (cover === 0) continue;
      const hx = dx + 14;
      const hy = dy + 14;
      const hn = (hx * hx + hy * hy) >> 2;
      const hl = hn < 230 ? HLP[hn] : 0;
      const L = 128 + ((BALLS[n] * 56) >> 8) + ((hl * 71) >> 8);
      const o = (y * W + x) * 3;
      const rr = (L * 246) >> 8;
      const gg = (L * 250) >> 8;
      fb[o] += ((rr - fb[o]) * cover) >> 8;
      fb[o + 1] += ((gg - fb[o + 1]) * cover) >> 8;
      fb[o + 2] += ((L - fb[o + 2]) * cover) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.layout) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  const L = LAYOUTS[st.layout - 1];

  // the room light: the ground's colour and the place of the lamp over the board drift for ever
  const sr = 22 * (256 + ((SIN[st.ph[0] >>> 22] * AMB) >> 14));
  const sg = 13 * (256 + ((SIN[st.ph[1] >>> 22] * AMB) >> 14));
  const sb = 54 * (256 + ((SIN[st.ph[2] >>> 22] * AMB) >> 14));
  const ox = (SIN[st.ph[3] >>> 22] * 6) >> 14;
  const oy = (SIN[st.ph[4] >>> 22] * 10) >> 14;
  // the light by column: the board's lean and its vignette
  for (let x = 0; x < W; x++) {
    let g = 256 + (((x - 32) * st.tq) >> 14);
    if (g < 40) g = 40;
    st.tg[x] = g;
    const dx = x - 32 - ox;
    st.colG[x] = ((255 - ((dx * dx) >> 4)) * g) >> 8;
    // where the afterglow cells sit under this column, and how far between two of them
    const u = x < 4 ? 0 : x > 60 ? 56 : x - 4;
    st.gxa[x] = u >> 3;
    st.gxb[x] = (u >> 3) < 7 ? (u >> 3) + 1 : 7;
    st.gxf[x] = (u & 7) * 32;
  }
  // the ground
  for (let y = 0; y < H; y++) {
    const dy = y - 72 - oy;
    const gy = 230 - ((dy * dy) >> 5);
    const uy = y < 4 ? 0 : y > 124 ? 120 : y - 4;
    const cy0 = (uy >> 3) * 8;
    const cy1 = (uy >> 3) < 15 ? cy0 + 8 : cy0;
    const fy = (uy & 7) * 32;
    for (let c = 0; c < 8; c++) st.rv[c] = (st.gl[cy0 + c] * (256 - fy) + st.gl[cy1 + c] * fy) >> 8;
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      const fx = st.gxf[x];
      const q = (st.rv[st.gxa[x]] * (256 - fx) + st.rv[st.gxb[x]] * fx) >> 16;
      const v = ((gy * st.colG[x]) >> 8) + ((q * GLK) >> 3);
      fb[o++] = (v * sr) >> 16;
      fb[o++] = (v * sg) >> 16;
      fb[o++] = (v * sb) >> 16;
    }
  }
  // the neon lines, rippled when the table is hit
  for (let k = 0; k < st.nLP; k++) {
    const p = st.lpPos[k];
    const c = st.lpC[k];
    const g = st.lpG[k];
    let m = 196 + ((st.rip * SIN[(st.lpS[k] * 28 + st.rclk) & 1023] * 3) >> 16);
    m = m < 50 ? 50 : m > 440 ? 440 : m;
    m = (m * st.tg[p & 63]) >> 8;
    const w = st.lpW[k];
    const v = (w * m) >> 8;
    let r = (PALR[c] * v) >> 8;
    let gr = (PALG[c] * v) >> 8;
    let b = (PALB[c] * v) >> 8;
    if (g !== 0) {
      const wh = (w * st.sf[g - 1]) >> 8;
      r += wh;
      gr += (wh * 220) >> 8;
      b += (wh * 150) >> 8;
    }
    add3(fb, p * 3, r, gr, b);
  }
  for (let k = 0; k < L.ins.length; k++) drawInsert(st, k, L.ins[k][0], L.ins[k][1]);
  for (let k = 0; k < L.bum.length; k++) drawBumper(st, k, L.bum[k]);
  drawFlipper(st, 0);
  drawFlipper(st, 1);
  if (st.drain > 0) drawDrain(st);
  let rank = 0;
  for (let i = 0; i < st.nb; i++) {
    if (st.bs[i] === 1) drawBall(st, i, false, 0);
    else if (st.bs[i] === 0) drawBall(st, i, true, rank++);
  }
  let o = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o += 3) display.setPixel(x, y, fb[o], fb[o + 1], fb[o + 2]);
}
