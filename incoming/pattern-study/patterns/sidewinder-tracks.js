// ===== Patternflow pattern =====
// Title:   Sidewinder Tracks
// Family:  sidewinder
// Idea:    A glossy banded chain crosses warm sand seen from above and its way of moving, undulating, sidewinding, bunching up or creeping, decides which tracks it leaves behind in the sand.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the serpenoid curve of snake robots (Shigeo Hirose, 1970s, year from memory) and the four gaits of snakes on sand (Bruce Jayne, Daniel Goldman, years from memory); the contact model, the track memory and the drawing original, pattern round 353
// Round:   353
// ===============================
// @matrix 64x128
// @knobs Gait=0..3, Wave=1..3, Links=10..24, Pace=-1..1
//
// Knob 1: Gait. How the chain moves, and so what it leaves in the sand. At 0, the opening, it undulates and the whole body follows one wavy path, leaving one long groove. At 1 it sidewinds: the body is lifted in stretches, only a few patches touch down, it travels crab-wise at a slant to its own length and the tracks are a ladder of separate parallel marks. At 2 it is a concertina: the body folds up into tight bends and stretches out again, one end anchored while the other moves, and each anchor stamps a short block of track with bare sand between. At 3 it creeps in a straight line, a wave of stretching and lifting running down a stiff body, and leaves one straight furrow. Each gait holds for the middle half of its stretch of the knob and blends into the next over the rest.
// Knob 2: Wave. How tightly the body bends, from 1, one long lazy S, to 3, a tight ripple; the waves along the body are three quarters of the number, so 2 at the opening is a wave and a half. In undulation it sets the swing and the spacing of the groove, in sidewinding the spacing of the marks, in a concertina the number of folds in a bunch.
// Knob 3: Links. How many segments the body of 56 LED is cut into, 10 at the opening and up to 24, a tan diamond to every two segments. Few segments are fat bars with visible joints and a groove that shows its facets; many make a slim smooth rope and a smooth groove.
// Knob 4: Pace. How fast it travels, from a crawl at -1 to a run at 1, a steady glide at the opening 0.06. A fast chain also stretches out, so at -1 the bends come 30 per cent tighter and the tracks bunch up, and at 1 they come 20 per cent longer and the tracks open out.
//
// The picture. Ochre sand with low ripples, lit from the upper left. The chain is a glossy rope of dark brown bars and tan diamonds with a bright line along its upper left edge, and it throws a dark contact shadow on the sand, further off where a stretch of the body is lifted. Where a stretch touches the sand it presses a groove with a lit wall on its lower right, a dark wall on its upper left and rust brown at the bottom. The chain stays in the upper middle of the panel and the sand streams past below it. The heading drifts on three sines of the distance travelled, so the path curves and never loops. A groove lasts 75 LED of travel and fills in as it goes.
//
// The chain. A chain of Links segments, 56 LED together, bent by a travelling wave: the angle of segment j is the bend times the sine of (its place along the body times the wave number, less a phase that runs on), and the segments are laid end to end from the head. A second wave lifts the body, and a segment touches the sand with a weight from 0 to 1 where it is low. The gaits are four settings of the same few numbers (the bend, the stretch of a segment, where the lift wave sits, how much of the shape is a standing fold) and Gait blends between them. How the chain moves is not set. The segments that touch the sand do not slip, and each step the body moves the way that keeps them still, found as the least-squares fit to the speeds of the touching segments, where a segment may slide along its own length freely only while the whole body is down. So undulation pushes its sides against the sand, sidewinding goes sideways because the touching stretch sits where the S is steepest, and the concertina and the creep stretch the body between anchors.
//
// The tracks. Every step each touching segment presses a soft round stamp, 4 LED across, into a table of one 16-bit stamp a LED, 64 by 128, that wraps round the sides and the ends of the world. The stamp is the distance travelled when it was pressed, and the edge of a stamp is pressed as if it were older, so a groove has soft sides. The depth of a groove is a table read of the distance travelled since, so it fills in with no pass over the panel. The light on a LED is the depth there less the depth one LED up and to the left, plus the light of the sand ripples.
//
// The device twin, sidewinder-tracks.h, draws the same frames. Every step is integer arithmetic on tables built at load (a sine, the stamp, the depth of a groove by age, the sand and two colour tables), the steps are 1/60 s of integer microseconds, and the three random draws that start the heading are 32-bit, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const NPIX = W * H;
const STEP = 16666; // us of walk a step
const PRE = 480; // steps run before the first frame, 8 s
const BODY = 56; // LED, the chain's length whatever the Links
const NLMAX = 24;
const AX = 32; // where the middle of the chain sits on the panel
const AY = 48;
const AGE_N = 600; // a groove is gone after this much travel, in 1/8 LED
const AGE_CAP = 4096;
const XM = 64 * 4096 - 1; // the world, 64 by 128 LED in Q12
const YM = 128 * 4096 - 1;
const C0 = 1365; // wave speed along the body, 20 LED a second, in Q12 LED a step
const EPS = 400; // how much the last speed counts against the touching segments, 0.1 of a segment
const FOLD = 512; // fold wave number over the bend's, Q8
const ENVR = 128; // breathing of a concertina against the bend's phase, Q8
const CT_Q = 1000; // how far to the end of the body an anchor reaches, Q12
const SH_Q = 15; // quarter-LED offset of the contact shadow, 1.5 LED when touching

// sine in Q14, 1024 steps a turn, from an integer Taylor polynomial on the first quarter
const SIN = new Int32Array(1024);
for (let i = 0; i <= 256; i++) {
  const x = (i * 25736) >> 8;
  const x2 = (x * x) >> 14;
  let t = x;
  let s = x;
  for (let k = 2; k <= 8; k += 2) {
    t = -((((t * x2) >> 14) / (k * (k + 1))) | 0);
    s += t;
  }
  s = s > 16384 ? 16384 : s < 0 ? 0 : s;
  SIN[i] = s;
  SIN[512 - i] = s;
  SIN[(512 + i) & 1023] = -s;
  SIN[(1024 - i) & 1023] = -s;
}

// the four gaits, as the numbers they are made of: serpentine, sidewinding, concertina, rectilinear
const G_TH = [190, 175, 205, 7]; // bend, in 1024ths of a turn
const G_Q = [0, 0, 4096, 0]; // share of the bend that is a standing fold, Q12
const G_THR = [49152, -4915, 0, 4915]; // the lift wave below which a segment touches, Q14
const G_E = [0, 31, 0, 115]; // stretch of a segment, Q8
const G_RATE = [256, 256, 440, 640]; // how fast the waves run, Q8

// a groove's depth by the distance travelled since it was pressed (1/8 LED), 255 down to 0
const DEPTH = new Uint8Array(AGE_N);
for (let a = 0; a < AGE_N; a++) {
  const s = ((a * 4096) / AGE_N) | 0;
  const s2 = (s * s) >> 12;
  const sm = (s2 * (12288 - 2 * s)) >> 12;
  DEPTH[a] = 255 - ((255 * sm) >> 12);
}
// and back: the age at which a groove is no deeper than v, so an edge can be pressed as if it were old
const DOFF = new Uint16Array(256);
{
  let a = AGE_N;
  for (let v = 0; v < 256; v++) {
    while (a > 0 && DEPTH[a - 1] <= v) a--;
    DOFF[v] = a;
  }
}
// the soft round stamp, 5 by 5 LED at each of 4 by 4 quarter-LED offsets, 0..255
const KER = new Uint8Array(16 * 25);
for (let fy = 0; fy < 4; fy++)
  for (let fx = 0; fx < 4; fx++)
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 5; i++) {
        const dx = 4 * (i - 2) + 2 - fx;
        const dy = 4 * (j - 2) + 2 - fy;
        const d2 = dx * dx + dy * dy;
        KER[(fy * 4 + fx) * 25 + j * 5 + i] = d2 >= 64 ? 0 : Math.min(255, (((64 - d2) * 255) / 28) | 0);
      }

// the sand: ripples lying across the way the chain goes, tiling the 64 by 128 world, and the light they catch
const LIT = new Int8Array(NPIX);
{
  const hgt = new Int32Array(NPIX);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const warp = (SIN[(x * 16 + y * 24) & 1023] * 36) >> 14;
      const a = SIN[(x * 48 + y * 112 + warp) & 1023] * 4;
      const b = SIN[(x * 32 - y * 72 - warp) & 1023] * 3;
      const c = SIN[(x * 112 + y * 88) & 1023] * 2;
      hgt[y * W + x] = (a + b + c) >> 14;
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dh = hgt[y * W + x] - hgt[((y - 1) & (H - 1)) * W + ((x - 1) & (W - 1))];
      const grain = (((x * 40503 + y * 9973 + x * y * 7) >> 3) & 3) - 1;
      let l = ((dh * 3) >> 1) + grain;
      l = l < -5 ? -5 : l > 5 ? 5 : l;
      LIT[y * W + x] = l;
    }
}
// the depth of a groove as the colour sees it: shallow ones already read as a groove
const DQ = new Uint8Array(256);
for (let d = 0; d < 256; d++) DQ[d] = (15 * (65025 - (255 - d) * (255 - d))) / 65025 | 0;
// the sand and the grooves in it: 16 depths by 32 lights, ochre to rust, a dark wall and a lit one
const COL = new Uint8Array(16 * 32 * 3);
{
  const SAND = [212, 184, 142], HI = [250, 226, 176], RUST = [150, 84, 50];
  for (let d = 0; d < 16; d++)
    for (let l = 0; l < 32; l++)
      for (let c = 0; c < 3; c++) {
        const base = SAND[c] + (((RUST[c] - SAND[c]) * d * 17) >> 8);
        const m = l - 16;
        let v;
        if (m >= 0) v = base + (((HI[c] - base) * m * 17) >> 8);
        else v = base - ((base * 3 * -m * 16) >> 11);
        COL[(d * 32 + l) * 3 + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
}
// the chain's colours: dark bar, tan diamond, head; 8 lights from the shadowed edge to the bright line
const BODYC = new Uint8Array(3 * 8 * 3);
{
  const B = [[46, 26, 16], [244, 220, 168], [74, 42, 26]];
  const F = [120, 160, 200, 236, 262, 300];
  const CREAM = [255, 238, 204];
  for (let b = 0; b < 3; b++)
    for (let l = 0; l < 8; l++)
      for (let c = 0; c < 3; c++) {
        let v;
        if (l < 6) v = (B[b][c] * F[l]) >> 8;
        else {
          const lit = (B[b][c] * 300) >> 8;
          v = lit + (((CREAM[c] - lit) * (l === 6 ? 90 : 190)) >> 8);
        }
        BODYC[(b * 8 + l) * 3 + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
}
const SX = new Int32Array(NLMAX + 1); // the chain's joints on the panel, Q4
const SY = new Int32Array(NLMAX + 1);
// the heading wanders on three sines of the distance travelled: periods, amplitudes (1024ths of a turn)
const HM = [3112, 2012, 1293]; // Q32 turns per Q12 LED: 337, 521 and 811 LED
const HA = [40, 24, 12];
const HD = [191, 74, 24]; // the same turn as it changes with distance: idx a LED, Q8

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    primed: false, acc: 0,
    gT: 0, gS: 0, nT: 0, nS: 0, nl: 0, ell: 0, pq: 0, sw: 0,
    phi: 0, phib: 0, odo: 0, Ox: 0, Oy: 0,
    Vx: 0, Vy: 0, Lx: 0, Ly: -800, dx: 0, dy: -16384, hp: [0, 0, 0],
    have: false, cx: 0, cy: 0,
    gp: new Int32Array(5),
    JX: new Int32Array(NLMAX + 1), JY: new Int32Array(NLMAX + 1),
    MX: new Int32Array(NLMAX), MY: new Int32Array(NLMAX),
    TH: new Int32Array(NLMAX), WT: new Int32Array(NLMAX), LN: new Int32Array(NLMAX),
    RX: new Int32Array(NLMAX + 1), RY: new Int32Array(NLMAX + 1),
    stamp: new Uint16Array(NPIX).fill(0x8000),
    dA: new Uint8Array(W + 2), dB: new Uint8Array(W + 2),
  };
}

function lp(x, t, k) {
  const d = t - x;
  return d >= 0 ? x + ((d + (1 << k) - 1) >> k) : x - ((-d + (1 << k) - 1) >> k);
}

function isqrt(n) {
  let r = 0;
  for (let b = 1 << 12; b; b >>= 1) {
    const t = r + b;
    if (t * t <= n) r = t;
  }
  return r;
}

// the gait at gait knob g (Q12, 0..12288): each holds for the middle half of its stretch and blends over the rest
function blend(st) {
  const gs = st.gS;
  const k = gs >= 8192 ? 2 : gs >> 12;
  const fr = gs - (k << 12);
  let t;
  if (fr <= 1024) t = 0;
  else if (fr >= 3072) t = 4096;
  else {
    const s = (fr - 1024) << 1;
    t = (((s * s) >> 12) * (12288 - 2 * s)) >> 12;
  }
  const gp = st.gp;
  gp[0] = G_TH[k] + (((G_TH[k + 1] - G_TH[k]) * t) >> 12);
  gp[1] = G_Q[k] + (((G_Q[k + 1] - G_Q[k]) * t) >> 12);
  gp[2] = G_THR[k] + (((G_THR[k + 1] - G_THR[k]) * t) >> 12);
  gp[3] = G_E[k] + (((G_E[k + 1] - G_E[k]) * t) >> 12);
  gp[4] = G_RATE[k] + (((G_RATE[k + 1] - G_RATE[k]) * t) >> 12);
}

// press a soft stamp at (wx, wy), Q12 in the world, with a touching weight 0..64
function press(st, wx, wy, w6, odo16) {
  const xi = wx >> 12, yi = wy >> 12;
  const kb = ((((wy >> 10) & 3) << 2) + ((wx >> 10) & 3)) * 25;
  const stamp = st.stamp;
  for (let j = 0; j < 5; j++) {
    const row = ((yi - 2 + j) & (H - 1)) << 6;
    for (let i = 0; i < 5; i++) {
      const k = KER[kb + j * 5 + i];
      if (!k) continue;
      const v = (k * w6) >> 6;
      if (!v) continue;
      const off = DOFF[v];
      const idx = row + ((xi - 2 + i) & (W - 1));
      if (((odo16 - stamp[idx]) & 0xffff) > off) stamp[idx] = (odo16 - off) & 0xffff;
    }
  }
}

// one step of the walk: shape the chain, find how it moves, move the world, press the tracks
function step(st) {
  st.gS = lp(st.gS, st.gT, 3);
  st.nS = lp(st.nS, st.nT, 3);
  blend(st);
  const gp = st.gp;
  const NL = st.nl, ELL = st.ell;
  const THi = gp[0], qS = gp[1], thr = gp[2], eQ = gp[3];

  // how far the waves run in a step
  let c = (C0 * gp[4]) >> 8;
  c = (c * (4096 + ((3072 * st.pq) >> 12))) >> 12;
  const dphi = Math.floor((c * st.nS * 256) / BODY);
  const dphib = Math.floor((dphi * ENVR) / 256);
  st.phi = (st.phi + dphi) >>> 0;
  st.phib = (st.phib + dphib) >>> 0;
  const dpl = Math.floor((st.nS * 1048576) / NL) >>> 0;
  const dpf = Math.floor((st.nS * FOLD * 1048576) / (NL * 256)) >>> 0;
  const ipb = st.phib >>> 22;
  const sinpb = SIN[ipb], cospb = SIN[(ipb + 256) & 1023];
  const bnd = 2600 + ((1500 * cospb) >> 14); // where the folded rear meets the stretched front of a concertina, Q12 of the body
  const ext = sinpb < 0 ? -sinpb >> 2 : 0, con = sinpb > 0 ? sinpb >> 2 : 0; // stretching, bunching, Q12

  // the path bends as the heading drifts, and the chain bends with it: how fast the heading turns a LED, Q8
  let kp = 0;
  for (let k = 0; k < 3; k++) kp += HD[k] * SIN[(((Math.imul(st.odo, HM[k]) + st.hp[k]) >>> 22) + 256) & 1023];
  kp >>= 14;

  // the chain: angles, touching weights, lengths, joints laid from the head
  let mcSum = 0;
  let jx = 0, jy = 0;
  st.JX[0] = 0;
  st.JY[0] = 0;
  for (let j = 0; j < NL; j++) {
    const i1 = (st.phi - (Math.imul(dpl, j) + (dpl >>> 1))) >>> 22;
    const trav = SIN[i1];
    const u = ((2 * j + 1) * 2048 / NL) | 0;
    let a = ((u - bnd) * 6) + 2048;
    a = a < 0 ? 0 : a > 4096 ? 4096 : a;
    const amp = 410 + ((3686 * a) >> 12); // the fold's size along the body, Q12 of a quarter turn
    const stand = (SIN[(Math.imul(dpf, j) + (dpf >>> 1)) >>> 22] * amp) >> 12;
    const sh = (trav * (4096 - qS) + stand * qS) >> 12;
    const th = ((THi * sh) >> 14) - ((kp * ((BODY << 11) - (((2 * j + 1) * ELL) >> 1))) >> 20);
    st.TH[j] = th;
    // touching: the lift wave for the walking gaits, an anchor at the end the breath leans on for the concertina
    let cw = 32 + ((thr - trav) >> 7);
    cw = cw < 0 ? 0 : cw > 64 ? 64 : cw;
    const wR = (a * ext) >> 12, wF = u < 1200 ? (((4096 - a) * con) >> 13) : 0;
    let cc = (4 * ((wR > wF ? wR : wF) - CT_Q)) >> 6;
    cc = cc < 0 ? 0 : cc > 64 ? 64 : cc;
    const w6 = cw + (((cc - cw) * qS) >> 12);
    st.WT[j] = w6;
    mcSum += w6;
    const len = ELL + ((ELL * ((eQ * trav) >> 14)) >> 8);
    st.LN[j] = len;
    jx += (len * SIN[th & 1023]) >> 14;
    jy += (len * SIN[(th + 256) & 1023]) >> 14;
    st.JX[j + 1] = jx;
    st.JY[j + 1] = jy;
  }
  // the middle of the chain, and each segment's middle from it
  let sx = 0, sy = 0;
  for (let j = 0; j < NL; j++) {
    sx += (st.JX[j] + st.JX[j + 1]) >> 1;
    sy += (st.JY[j] + st.JY[j + 1]) >> 1;
  }
  const mx = Math.trunc(sx / NL), my = Math.trunc(sy / NL);

  if (st.have) {
    // the body moves so that the touching segments stay still; a segment slides along itself freely only while the whole body is down
    const x = Math.trunc(((64 * NL - mcSum) * 2253) / (64 * NL));
    const lamT = 2 + ((62 * (x < 0 ? 0 : x > 1024 ? 1024 : x)) >> 10);
    let m11 = 0, m12 = 0, m22 = 0, b1 = 0, b2 = 0;
    for (let j = 0; j < NL; j++) {
      const w6 = st.WT[j];
      if (!w6) continue;
      let ux = ((st.JX[j] + st.JX[j + 1]) >> 1) - mx - st.MX[j];
      let uy = ((st.JY[j] + st.JY[j + 1]) >> 1) - my - st.MY[j];
      ux = ux < -3000 ? -3000 : ux > 3000 ? 3000 : ux;
      uy = uy < -3000 ? -3000 : uy > 3000 ? 3000 : uy;
      const tx = SIN[st.TH[j] & 1023], ty = SIN[(st.TH[j] + 256) & 1023];
      const wT = w6 * lamT, wN = w6 * 64;
      const uT = (ux * tx + uy * ty) >> 14, uN = (ux * ty - uy * tx) >> 14;
      m11 += (wT * ((tx * tx) >> 14) + wN * ((ty * ty) >> 14)) >> 14;
      m12 += (wT * ((tx * ty) >> 14) + wN * ((ty * -tx) >> 14)) >> 14;
      m22 += (wT * ((ty * ty) >> 14) + wN * ((tx * tx) >> 14)) >> 14;
      b1 += wT * ((uT * tx) >> 14) + wN * ((uN * ty) >> 14);
      b2 += wT * ((uT * ty) >> 14) + wN * ((uN * -tx) >> 14);
    }
    m11 += EPS;
    m22 += EPS;
    const r1 = EPS * st.Vx - b1, r2 = EPS * st.Vy - b2;
    const det = m11 * m22 - m12 * m12;
    let vx = Math.trunc((m22 * r1 - m12 * r2) / det);
    let vy = Math.trunc((m11 * r2 - m12 * r1) / det);
    vx = vx < -2400 ? -2400 : vx > 2400 ? 2400 : vx;
    vy = vy < -2400 ? -2400 : vy > 2400 ? 2400 : vy;
    st.Vx = vx;
    st.Vy = vy;
  }
  for (let j = 0; j < NL; j++) {
    st.MX[j] = ((st.JX[j] + st.JX[j + 1]) >> 1) - mx;
    st.MY[j] = ((st.JY[j] + st.JY[j + 1]) >> 1) - my;
  }
  st.have = true;

  // the way the body points: along the average of its motion, turned to the heading the path has reached
  st.Lx = lp(st.Lx, st.Vx, 6);
  st.Ly = lp(st.Ly, st.Vy, 6);
  const lm = isqrt(st.Lx * st.Lx + st.Ly * st.Ly);
  if (lm > 40) {
    st.dx = Math.trunc((st.Lx * 16384) / lm);
    st.dy = Math.trunc((st.Ly * 16384) / lm);
  }
  let psi = 0;
  for (let k = 0; k < 3; k++) psi += HA[k] * SIN[((Math.imul(st.odo, HM[k]) + st.hp[k]) >>> 22) & 1023];
  psi >>= 14;
  const hx = SIN[psi & 1023], hy = -SIN[(psi + 256) & 1023];
  const ra = (hx * st.dx + hy * st.dy) >> 14;
  const rb = (hy * st.dx - hx * st.dy) >> 14;
  st.Ox = (st.Ox + ((ra * st.Vx - rb * st.Vy) >> 14)) & XM;
  st.Oy = (st.Oy + ((rb * st.Vx + ra * st.Vy) >> 14)) & YM;
  st.odo = (st.odo + isqrt(st.Vx * st.Vx + st.Vy * st.Vy)) >>> 0;
  const odo16 = (st.odo >>> 9) & 0xffff;

  // the chain as it stands on the world, from its middle
  for (let j = 0; j <= NL; j++) {
    const px = (st.JX[j] - mx) >> 2, py = (st.JY[j] - my) >> 2;
    st.RX[j] = (ra * px - rb * py) >> 12;
    st.RY[j] = (rb * px + ra * py) >> 12;
  }
  // every touching segment presses its length into the sand
  const ns = Math.max(2, (ELL >> 12) + 2);
  for (let j = 0; j < NL; j++) {
    const w6 = st.WT[j];
    if (w6 < 3) continue;
    const ddx = Math.trunc((st.RX[j + 1] - st.RX[j]) / ns), ddy = Math.trunc((st.RY[j + 1] - st.RY[j]) / ns);
    let x = st.Ox + st.RX[j] + (ddx >> 1), y = st.Oy + st.RY[j] + (ddy >> 1);
    for (let i = 0; i < ns; i++) {
      press(st, x, y, w6, odo16);
      x += ddx;
      y += ddy;
    }
  }
  // an eighth of a row a step is looked over so no stamp grows old enough to come round again
  for (let i = 0; i < 64; i++) {
    const idx = (st.sw + i) & (NPIX - 1);
    if (((odo16 - st.stamp[idx]) & 0xffff) > AGE_CAP) st.stamp[idx] = (odo16 - AGE_CAP) & 0xffff;
  }
  st.sw = (st.sw + 64) & (NPIX - 1);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 10, 0.06];
  const g = kv[0] < 0 ? 0 : kv[0] > 3 ? 3 : kv[0];
  const n = kv[1] < 1 ? 1 : kv[1] > 3 ? 3 : kv[1];
  let nl = Math.floor(kv[2] + 0.5);
  nl = nl < 10 ? 10 : nl > 24 ? 24 : nl;
  const p = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.gT = Math.floor(g * 4096);
  st.pq = Math.floor(p * 4096);
  // the faster it goes the more it stretches out: the waves come 1.3 times as many at -1 and 0.8 at 1
  st.nT = (Math.floor(n * 192) * (4301 - (st.pq >> 2))) >> 8;
  if (nl !== st.nl) {
    st.nl = nl;
    st.ell = Math.floor((BODY * 4096) / nl);
    st.have = false;
  }

  if (!st.primed) {
    st.primed = true;
    st.gS = st.gT;
    st.nS = st.nT;
    for (let k = 0; k < 3; k++) st.hp[k] = rnd32();
    for (let i = 0; i < PRE; i++) step(st);
  }

  let us = Math.round(dt * 1e6);
  us = us > 200000 ? 200000 : us;
  st.acc += us;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

// the colour index of the ground at a LED, lowered by `drop` lights for a shadow
function ground(st, x, y, drop, odo16) {
  const wy = (st.cy + y - AY) & (H - 1), wx = (st.cx + x - AX) & (W - 1);
  const wy0 = (wy - 1) & (H - 1), wx0 = (wx - 1) & (W - 1);
  let a = (odo16 - st.stamp[wy * W + wx]) & 0xffff;
  const d = a < AGE_N ? DEPTH[a] : 0;
  a = (odo16 - st.stamp[wy0 * W + wx0]) & 0xffff;
  const d0 = a < AGE_N ? DEPTH[a] : 0;
  let l = 16 + (((d0 - d) * 3) >> 3) + ((LIT[wy * W + wx] * (255 - d)) >> 8) - drop;
  l = l < 0 ? 0 : l > 31 ? 31 : l;
  return (DQ[d] * 32 + l) * 3;
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const odo16 = (st.odo >>> 9) & 0xffff;
  st.cx = (st.Ox + 2048) >> 12;
  st.cy = (st.Oy + 2048) >> 12;
  const stamp = st.stamp;

  // the sand and the grooves in it, a row at a time, the depth one LED up and to the left kept from the row before
  let cur = st.dA, prev = st.dB;
  for (let y = -1; y < H; y++) {
    const row = ((st.cy + y - AY) & (H - 1)) * W;
    for (let x = -1; x < W; x++) {
      const a = (odo16 - stamp[row + ((st.cx + x - AX) & (W - 1))]) & 0xffff;
      cur[x + 1] = a < AGE_N ? DEPTH[a] : 0;
    }
    if (y >= 0) {
      const lrow = row;
      for (let x = 0; x < W; x++) {
        const d = cur[x + 1];
        const wx = (st.cx + x - AX) & (W - 1);
        let l = 16 + (((prev[x] - d) * 3) >> 3) + ((LIT[lrow + wx] * (255 - d)) >> 8);
        l = l < 0 ? 0 : l > 31 ? 31 : l;
        const k = (DQ[d] * 32 + l) * 3;
        display.setPixel(x, y, COL[k], COL[k + 1], COL[k + 2]);
      }
    }
    const t = cur;
    cur = prev;
    prev = t;
  }

  // the chain on the panel: joints in Q4
  const NL = st.nl;
  for (let j = 0; j <= NL; j++) {
    SX[j] = (AX * 4096 + st.RX[j]) >> 8;
    SY[j] = (AY * 4096 + st.RY[j]) >> 8;
  }
  const R = 34 + (((NLMAX - NL) * 22) / 14 | 0); // body radius, Q4: the fewer the links the chunkier each one
  const R2 = R * R;
  // contact shadows, thrown further where the body is lifted
  for (let j = NL - 1; j >= 0; j--) {
    const lift = 64 - st.WT[j];
    const off = ((SH_Q * (64 + lift)) >> 6) + 2;
    const ax = SX[j] + off, ay = SY[j] + off, bx = SX[j + 1] + off, by = SY[j + 1] + off;
    const ex = bx - ax, ey = by - ay;
    const len = isqrt(ex * ex + ey * ey);
    const ux = len ? Math.trunc((ex * 16384) / len) : 0, uy = len ? Math.trunc((ey * 16384) / len) : 0;
    const x0 = (Math.min(ax, bx) - R - 8) >> 4, x1 = (Math.max(ax, bx) + R + 8) >> 4;
    const y0 = (Math.min(ay, by) - R - 8) >> 4, y1 = (Math.max(ay, by) + R + 8) >> 4;
    for (let y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++)
      for (let x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const rx = x * 16 + 8 - ax, ry = y * 16 + 8 - ay;
        let t = (rx * ux + ry * uy) >> 14;
        t = t < 0 ? 0 : t > len ? len : t;
        const ox = rx - ((t * ux) >> 14), oy = ry - ((t * uy) >> 14);
        if (ox * ox + oy * oy > R2) continue;
        const k = ground(st, x, y, 9, odo16);
        display.setPixel(x, y, COL[k], COL[k + 1], COL[k + 2]);
      }
  }
  // the chain, tail first so the head is on top
  const ell4 = (st.ell * 16) >> 12;
  const pb = ell4 * 2; // a tan diamond over two links, so the bands count the links
  for (let j = NL - 1; j >= 0; j--) {
    const ax = SX[j], ay = SY[j], bx = SX[j + 1], by = SY[j + 1];
    const ex = bx - ax, ey = by - ay;
    const len = isqrt(ex * ex + ey * ey);
    const ux = len ? Math.trunc((ex * 16384) / len) : 0, uy = len ? Math.trunc((ey * 16384) / len) : 0;
    const Rj = j === 0 ? R + 6 : R;
    const Rj2 = Rj * Rj;
    const x0 = (Math.min(ax, bx) - Rj - 8) >> 4, x1 = (Math.max(ax, bx) + Rj + 8) >> 4;
    const y0 = (Math.min(ay, by) - Rj - 8) >> 4, y1 = (Math.max(ay, by) + Rj + 8) >> 4;
    for (let y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++)
      for (let x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const rx = x * 16 + 8 - ax, ry = y * 16 + 8 - ay;
        let t = (rx * ux + ry * uy) >> 14;
        const along = t;
        t = t < 0 ? 0 : t > len ? len : t;
        const ox = rx - ((t * ux) >> 14), oy = ry - ((t * uy) >> 14);
        if (ox * ox + oy * oy > Rj2) continue;
        // the light from the upper left on the round of the body
        const v = -(ox + oy);
        const lv = v > 27 ? 7 : v > 20 ? 6 : v > 8 ? 5 : v > -6 ? 4 : v > -18 ? 3 : v > -28 ? 2 : v > -38 ? 1 : 0;
        let base = 0;
        if (j === 0) base = 2;
        else {
          const pos = (j * ell4 + (along < 0 ? 0 : along > len ? len : along)) % pb;
          const half = pb >> 1;
          const du = pos > half ? pos - half : half - pos;
          const c = (-rx * uy + ry * ux) >> 14;
          const dc = c < 0 ? -c : c;
          base = du * R + dc * half < half * R ? 1 : 0;
        }
        const k = (base * 8 + lv) * 3;
        display.setPixel(x, y, BODYC[k], BODYC[k + 1], BODYC[k + 2]);
      }
  }
}
