// ===== Patternflow pattern =====
// Title:   S-Stars
// Family:  longexposure
// Idea:    Two dozen young stars swing round the unseen black hole at the middle of the Galaxy on long, tilted ellipses, slow and bright far out and whipping round the hole in a blink at their closest, each drawing its orbit in its own fading light, blue where it comes toward us and red where it runs away deep in the well, the ellipses turning a little every pass so the trails lay down rosettes that never close, while now and then a gas cloud falls in, is drawn out into a long glowing thread round the hole and the hole itself flickers.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the S-stars round Sagittarius A*, their Kepler orbits and the Schwarzschild precession of S2 (Reinhard Genzel's group with the VLT and GRAVITY, Andrea Ghez's group with Keck, 1992-2020); the gas cloud G2 (Stefan Gillessen and others, 2012); near-infrared flares and the hot spot seen to orbit the hole (GRAVITY, 2018). All from memory, not checked. Original code, pattern round 471.
// Round:   471
// ===============================
// @matrix 64x128
// @knobs Plunge=-1..1, Trail=0..4, Disk=0..1, Infall=0..1
//
// Knob 1: Plunge. How long the orbits are. At -1 every star runs a near circle and the picture is a round nest of arcs. At the opening the eccentricities are spread as a relaxed cluster's are, most of them long and a few round. At 1 every orbit is a needle that falls almost straight through the hole and out again.
// Knob 2: Trail. How long a star's light stays where it was, a half-life of 0.1 s at 0, 0.9 s at the opening and 8 s at 4. At 0 the stars are bare points of light; at the opening each draws a comet's streak; at 4 the streaks run round whole orbits and lay down the turning rosettes.
// Knob 3: Disk. How the orbits lie. At 0 they are tilted every way, as the S-stars are, so the trails cross in a round tangle; at 1 they all lie near one plane seen almost edge on, turning the same way, a tall stack of narrow ellipses down the panel.
// Knob 4: Infall. How much gas falls in from outside, in clouds: never at 0, about once in forty seconds at the opening and every two seconds at 1, when up to twelve clouds are falling or unwinding at once, each twice as bright as at the opening and spread two and a half times as wide, so their threads cross the hole in a sheaf.
//
// What the picture is. The black hole sits at the middle of the panel and is never drawn. Twenty-four stars circle it, each on its own Kepler ellipse with the hole at one focus, its semi-major axis between 12 and 46 LEDs and its period between 5.6 s and 40 s, so no two of them keep step. Each orbit is tilted at random in three dimensions and seen in projection. A star moves slowly near the far end of its orbit and fast through the near end, as Kepler's second law says: the tightest of them pass 1.6 LEDs from the hole at a few LEDs a step and swing back out in a blink. Every star leaves its light on the panel where it passes, a fixed amount for each LED of path, and that light fades with the half-life Trail sets, so a slow star draws a short bright streak and a fast one a long one of the same brightness. The colour is the star's light as it reaches us: shifted blue when the star comes toward us and red when it runs away, by its speed along the line of sight, and further to the red when it is deep in the well near the hole. The orbits turn slowly forward in their planes every pass, faster the closer they come, as S2's orbit turns in Einstein's gravity, so over many passes the trails lay down rosettes. Now and then a cloud of gas falls in from beyond the panel on a long orbit: a soft knot of 64 grains that stretches as it falls, is drawn round the hole into a thread that leaves its light behind as the stars do, blue at its head and red at its tail as it swings past, and runs back out along its orbit and fades. Every so often the hole flares for four seconds, and a small hot spot circles just outside it.
// The model. Kepler's equation M = E - e sin E is solved for E with Newton's method in integers, from the last step's E, with a 4096-step sine table read between entries. The position in the orbit's plane is a (cos E - e), a sqrt(1 - e^2) sin E, turned by the argument of the closest pass and then into the sky by the orbit's tilt and node. The speed along the line of sight is the derivative of the depth over (1 - e cos E), times the mean speed, which goes as the inverse square root of a. A step the star moves through is cut into pieces no longer than 0.3 LEDs along the ellipse, each laid down as a box two LEDs wide. The light of every piece goes into a plane that loses a share of itself each step, and a second plane carries light times colour, so each LED can show the colour of the light it holds.
// What is not exact. The orbits run about a hundred million times faster than the real ones and are far closer to the hole in scale: S2's 16-year orbit takes 15 s here. The turning of the orbits is many times stronger than Einstein's 12 minutes of arc a pass, so it can be seen. The blue and red are far stronger than the real shifts, and the shift for depth grows as the inverse square of the distance rather than its inverse. A real long exposure would be faint where a star moves fast; here every LED of path gets the same light so the fast swing past the hole shows. The clouds, their light growing as they are squeezed near the hole and the flares are for the picture.

const W = 64;
const H = 128;
const CX8 = 8064; // the hole, at LED 31.5, 63.5, in 256ths of an LED
const CY8 = 16256;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 600; // steps run before the first frame, 10 s
const NS = 24; // stars
const NC = 12; // clouds at once, at most
const NG = 64; // grains in a cloud
const Q20 = 1048576; // E and M in 2^20 of a turn
const M20 = Q20 - 1;

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
const COS = (a) => SIN[(a + 1024) & 4095];
// sine of an angle in 2^20 of a turn, read between the table's entries
function sin20(a) {
  const i = (a >> 8) & 4095;
  const s0 = SIN[i];
  return s0 + (((SIN[(i + 1) & 4095] - s0) * (a & 255)) >> 8);
}
const cos20 = (a) => sin20(a + 262144);

// the floor of the square root, exact for n below 2^52
function isqrt(n) {
  if (n <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the angle in 65536ths of a turn, 0 to a half turn, whose cosine is c (Q14)
function acos16(c) {
  let lo = 0;
  let hi = 2048;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (COS(m) > c) lo = m;
    else hi = m;
  }
  return hi << 4;
}

// the tone a summed light gives, a soft knee held at 200 so the brightest stays short of white
const TONE = new Uint8Array(4096);
for (let k = 0; k < 4096; k++) TONE[k] = Math.floor((200 * isqrt(Math.floor((65536 * k) / (k + 240)))) / 256);
// the light's colour: deep blue coming toward us, the stars' own pale blue-white at rest, through white and gold
// to red running away deep in the well
const RR = new Uint8Array(256);
const RG = new Uint8Array(256);
const RB = new Uint8Array(256);
{
  const ST = [
    [0, 60, 100, 255],
    [60, 110, 152, 255],
    [118, 178, 205, 255],
    [150, 232, 234, 246],
    [180, 255, 214, 158],
    [215, 255, 142, 66],
    [255, 232, 52, 24],
  ];
  for (let k = 0; k < ST.length - 1; k++) {
    const [a, ar, ag, ab] = ST[k];
    const [b, br, bg, bb] = ST[k + 1];
    for (let i = a; i <= b; i++) {
      RR[i] = ar + Math.floor(((br - ar) * (i - a)) / (b - a));
      RG[i] = ag + Math.floor(((bg - ag) * (i - a)) / (b - a));
      RB[i] = ab + Math.floor(((bb - ab) * (i - a)) / (b - a));
    }
  }
}
// 2^28 over D, (1 - e cos E) in Q14 taken in sixteenths, for the speed along the line of sight and the squeeze
const RD = new Int32Array(2049);
for (let j = 0; j <= 2048; j++) RD[j] = Math.floor(268435456 / (j * 16 + 8));
// how far the light is shifted for its depth in the well, by its distance from the hole in eighths of an LED:
// 96 inside 1.05 LEDs and falling as the inverse square beyond
const GR = new Uint8Array(800);
for (let j = 0; j < 800; j++) {
  const r = j * 32 + 16;
  GR[j] = r < 270 ? 96 : Math.min(96, Math.floor(26214400 / (r * r)));
}
// the panel shows nothing below 20 on the brightest channel: the least tone each colour needs to reach that
const FL = new Uint8Array(256);
for (let c = 0; c < 256; c++) {
  const m = Math.max(RR[c], RG[c], RB[c]);
  FL[c] = Math.floor((5120 + m - 1) / m);
}

// a light is a box two LEDs wide centred on it: its share of each of the nine LEDs round it, for its place in
// eighths of an LED
const KW = new Int32Array(64 * 9);
for (let fy = 0; fy < 8; fy++) {
  for (let fx = 0; fx < 8; fx++) {
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        const ox = Math.max(0, Math.min(fx + 16, i * 8 + 8) - Math.max(fx, i * 8));
        const oy = Math.max(0, Math.min(fy + 16, j * 8 + 8) - Math.max(fy, j * 8));
        KW[(fy * 8 + fx) * 9 + j * 3 + i] = (ox * oy * 9) >> 4;
      }
    }
  }
}

// how much of a trail is kept each step, Q16, for Trail in 64ths of its range: a half-life of 0.1 s times 3^(4 j / 64)
const DK = new Int32Array(65);
{
  let h = 100 * 65536; // ms, Q16
  for (let j = 0; j <= 64; j++) {
    DK[j] = 65536 - Math.floor((757100 * 65536) / h);
    h = Math.floor((h * 70193) / 65536);
  }
}

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;
// a draw near a bell curve, standard deviation 4096
function gauss(st) {
  const g = (next(st) >>> 20) + (next(st) >>> 20) + (next(st) >>> 20) + (next(st) >>> 20) - 8190;
  return (g * 1773) >> 10;
}

// Newton's method on Kepler's equation from the guess E, for M and E in 2^20 of a turn and e in Q14
function kepler(M, e, E, n) {
  for (let k = 0; k < n; k++) {
    let f = E - Math.floor((e * sin20(E) * 41722) / 67108864) - M;
    f = ((f + 524288) & M20) - 524288;
    if (f > 131071) f = 131071;
    else if (f < -131071) f = -131071;
    const D = 16384 - ((e * cos20(E)) >> 14);
    E -= Math.floor((f * RD[D >> 4]) / 16384);
  }
  return E & M20;
}
// Danby's first guess
const guess = (M, e) => (M + (sin20(M) >= 0 ? (e * 8865) >> 10 : -((e * 8865) >> 10))) & M20;

// a step of mean anomaly, 2^32 of a turn, for a semi-major axis of a8 256ths of an LED: 12 s a turn at 20 LEDs
function meanStep(a8) {
  const t = Math.floor((5120 * 16384) / a8); // 20 / a, Q14
  const t15 = Math.floor((t * isqrt(t * 16384)) / 16384); // (20 / a)^(3/2)
  return Math.floor((5965232 * t15) / 16384);
}

function newState() {
  return {
    seed: 1,
    // the stars: semi-major axis (256ths of an LED), eccentricity at Plunge 0 and the most it takes (Q14), mean
    // anomaly and its step (2^32 of a turn), E (2^20 of a turn), the argument of the closest pass (2^32 of a turn),
    // tilt and node at random and in the disk (65536ths of a turn), light, and sqrt(20 / a) (Q14)
    sa: new Int32Array(NS),
    sb: new Int32Array(NS),
    sx: new Int32Array(NS),
    sM: new Uint32Array(NS),
    sdM: new Uint32Array(NS),
    sE: new Int32Array(NS),
    sw: new Uint32Array(NS),
    si0: new Int32Array(NS),
    sn0: new Int32Array(NS),
    sid: new Int32Array(NS),
    snd: new Int32Array(NS),
    sl: new Int32Array(NS),
    sf: new Int32Array(NS),
    // what the knobs set, kept from the last step: eccentricity, sqrt(1 - e^2) and the turn of the orbit a pass
    se: new Int32Array(NS).fill(-1),
    ss: new Int32Array(NS),
    sp: new Int32Array(NS),
    // the head as the last step left it: place (256ths of an LED), colour, light
    hx: new Int32Array(NS),
    hy: new Int32Array(NS),
    hc: new Int32Array(NS),
    hl: new Int32Array(NS),
    // the clouds: alive, semi-major axis, eccentricity, sqrt(1 - e^2), tilt, node, argument, how far the first grain
    // has gone (2^32 of a turn) and its step
    cOn: new Uint8Array(NC),
    ca: new Int32Array(NC),
    ce: new Int32Array(NC),
    cs: new Int32Array(NC),
    ci: new Int32Array(NC),
    cn: new Int32Array(NC),
    cw: new Uint32Array(NC),
    cp: new Uint32Array(NC),
    cm: new Int32Array(NC),
    cd: new Uint32Array(NC),
    // the grains: semi-major axis, mean anomaly and its step, E, and as last drawn: place, colour, light
    ga: new Int32Array(NC * NG),
    gM: new Uint32Array(NC * NG),
    gdM: new Uint32Array(NC * NG),
    gE: new Int32Array(NC * NG),
    gx: new Int32Array(NC * NG),
    gy: new Int32Array(NC * NG),
    gc: new Int32Array(NC * NG),
    gl: new Int32Array(NC * NG),
    cwait: 0,
    // the hole's flares: steps left, steps to the next
    fl: 0,
    fwait: 0,
    n: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(0, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// the light and the trail: light and light times colour on each LED
const TL = new Int32Array(W * H);
const TC = new Int32Array(W * H);
// what only this frame shows: the heads, the clouds and the flare
const HL = new Int32Array(W * H);
const HC = new Int32Array(W * H);

function box(L, C, X, Y, l, c) {
  const cx = (X >> 8) - 1;
  const cy = (Y >> 8) - 1;
  if (cx < -2 || cx > W || cy < -2 || cy > H) return;
  const kb = (((Y >> 5) & 7) * 8 + ((X >> 5) & 7)) * 9;
  for (let jy = 0; jy < 3; jy++) {
    const y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (let jx = 0; jx < 3; jx++) {
      const x = cx + jx;
      if (x < 0 || x >= W) continue;
      const e = (l * KW[kb + jy * 3 + jx]) >> 8;
      if (e === 0) continue;
      L[y * W + x] += e;
      C[y * W + x] += e * c;
    }
  }
}

// the eccentricity Plunge gives star i
function eccOf(st, i) {
  const P = st.k1;
  const b = st.sb[i];
  const em = st.sx[i];
  let e = P >= 0 ? b + (((em - b) * P) >> 12) : (b * (4096 + P)) >> 12;
  if (e < 400) e = 400;
  // the closest pass is 1.6 LEDs out
  const lim = 16384 - Math.floor((410 * 16384) / st.sa[i]);
  if (e > lim) e = lim;
  if (e > em) e = em;
  return e;
}

// the orbit's two axes on the sky and in depth (Q14): A along the closest pass, B a quarter turn on
const BA = new Int32Array(6);
function basis(inc, node, w32) {
  const ci = COS(inc >> 4);
  const si = SIN[(inc >> 4) & 4095];
  const cn = COS(node >> 4);
  const sn = SIN[(node >> 4) & 4095];
  const px = cn;
  const py = sn;
  const qx = (-sn * ci) >> 14;
  const qy = (cn * ci) >> 14;
  const qz = si;
  const wa = w32 >>> 20;
  const cw = COS(wa);
  const sw = SIN[wa];
  BA[0] = (px * cw + qx * sw) >> 14;
  BA[1] = (py * cw + qy * sw) >> 14;
  BA[2] = (qz * sw) >> 14;
  BA[3] = (qx * cw - px * sw) >> 14;
  BA[4] = (qy * cw - py * sw) >> 14;
  BA[5] = (qz * cw) >> 14;
}

// where E puts a body of semi-major axis a8, eccentricity e and sqrt(1 - e^2) s on the current basis, and the
// colour of its light; fa is sqrt(20 / a) in Q14 and c0 the colour at rest
const PO = new Int32Array(3);
function place(E, a8, e, s, fa, c0) {
  const c = cos20(E);
  const sn = sin20(E);
  const x = (a8 * (c - e)) >> 14;
  const y = (((a8 * s) >> 14) * sn) >> 14;
  PO[0] = CX8 + ((BA[0] * x + BA[3] * y) >> 14);
  PO[1] = CY8 + ((BA[1] * x + BA[4] * y) >> 14);
  // the speed along the line of sight over the mean speed, Q14
  const D = 16384 - ((e * c) >> 14);
  const w = (-BA[2] * sn + BA[5] * ((s * c) >> 14)) >> 14;
  let v = Math.floor((w * RD[D >> 4]) / 16384);
  if (v > 90000) v = 90000;
  else if (v < -90000) v = -90000;
  v = (v * fa) >> 14;
  // and the distance from the hole, for the climb out of the well
  const r8 = (a8 * D) >> 14;
  const g = GR[r8 >> 5];
  let k = c0 + ((v * 36) >> 14) + g;
  if (k < 0) k = 0;
  else if (k > 255) k = 255;
  PO[2] = k;
}

function initStars(st) {
  // semi-major axes spaced evenly in log from 12 to 46 LEDs and shuffled, each moved a little
  let a = 3072 * 65536;
  const as = [];
  for (let i = 0; i < NS; i++) {
    as.push(Math.floor(a / 65536));
    a = Math.floor((a * 69478) / 65536);
  }
  for (let i = NS - 1; i > 0; i--) {
    const j = rndInt(st, i + 1);
    const t = as[i];
    as[i] = as[j];
    as[j] = t;
  }
  for (let i = 0; i < NS; i++) {
    const a8 = as[i] + Math.floor((as[i] * (rndInt(st, 2048) - 1024)) / 32768);
    st.sa[i] = a8;
    st.sb[i] = isqrt(rndInt(st, 65536) << 12); // a thermal spread: e^2 even
    st.sx[i] = 15900 - rndInt(st, 512);
    st.sM[i] = next(st);
    st.sdM[i] = meanStep(a8);
    st.sw[i] = next(st);
    st.si0[i] = acos16(16384 - rndInt(st, 32768));
    st.sn0[i] = rndInt(st, 65536);
    st.sid[i] = 12743 + ((gauss(st) * 728) >> 12);
    st.snd[i] = (16384 + ((gauss(st) * 1092) >> 12)) & 65535;
    st.sl[i] = 90 + ((rndInt(st, 256) * rndInt(st, 256) * 165) >> 16);
    st.sf[i] = isqrt(Math.floor((5120 * 16384 * 16384) / a8));
    st.sE[i] = -1;
  }
}

// a cloud falls in from beyond the panel; lead is the share of a turn it starts before the closest pass
function spawnCloud(st, lead) {
  let k = -1;
  for (let c = 0; c < NC && k < 0; c++) if (!st.cOn[c]) k = c;
  if (k < 0) return;
  const a8 = 5120 + rndInt(st, 2560);
  const e = 15000 + rndInt(st, 600);
  st.cOn[k] = 1;
  st.ca[k] = a8;
  st.ce[k] = e;
  st.cs[k] = isqrt(16384 * 16384 - e * e);
  st.ci[k] = acos16(16384 - rndInt(st, 32768));
  st.cn[k] = rndInt(st, 65536);
  st.cw[k] = next(st);
  const M0 = (0 - lead) >>> 0;
  st.cp[k] = (1631000000 - lead) >>> 0;
  st.cd[k] = meanStep(a8);
  // the more gas falls in the bigger the clouds: at Infall 1 twice the light, spread 2.5 times as wide across the
  // orbit and twice as far along it
  const sz = 4096 + ((st.k4 * 6144) >> 12);
  const sm = (15729 * (4096 + st.k4)) >> 12;
  st.cm[k] = 1000 + ((1000 * st.k4) >> 12);
  for (let j = 0; j < NG; j++) {
    const g = k * NG + j;
    const ga = a8 + ((Math.floor((gauss(st) * a8) / 102400) * sz) >> 12);
    st.ga[g] = ga;
    st.gM[g] = (M0 + gauss(st) * sm) >>> 0;
    st.gdM[g] = meanStep(ga);
    const M = st.gM[g] >>> 12;
    st.gE[g] = kepler(M, e, guess(M, e), 8);
    st.gl[g] = 0;
  }
}

// steps between clouds: 40 s at the opening, 2 s at Infall 1
function cloudWait(st) {
  const u = 4096 - st.k4;
  return 120 + Math.floor((2520 * ((u * u) >> 12)) / 4096);
}

function step(st) {
  const dk = DK[st.k2 >> 8];
  for (let p = 0; p < W * H; p++) {
    if (TL[p] === 0) continue;
    TL[p] = Math.floor((TL[p] * dk) / 65536);
    // the colour goes with the last of the light, so a new light is not tinted by an old one
    TC[p] = TL[p] === 0 ? 0 : Math.floor((TC[p] * dk) / 65536);
  }
  const k3 = st.k3;
  for (let i = 0; i < NS; i++) {
    const a8 = st.sa[i];
    const e = eccOf(st, i);
    if (e !== st.se[i]) {
      st.se[i] = e;
      st.ss[i] = isqrt(16384 * 16384 - e * e);
      // the orbit turns forward 0.48 / p of a turn a pass, p the semi-latus rectum in LEDs, at most 0.12
      const lr = Math.floor((a8 * (268435456 - e * e)) / 268435456);
      st.sp[i] = Math.min(7864, Math.floor(8010240 / Math.max(1, lr)));
    }
    const s = st.ss[i];
    const inc = st.si0[i] + (((st.sid[i] - st.si0[i]) * k3) >> 12);
    const dn = ((st.snd[i] - st.sn0[i] + 32768) & 65535) - 32768;
    const node = (st.sn0[i] + ((dn * k3) >> 12)) & 65535;
    const dM = st.sdM[i];
    st.sw[i] = (st.sw[i] + Math.floor((dM * st.sp[i]) / 65536)) >>> 0;
    basis(inc, node, st.sw[i]);
    st.sM[i] = (st.sM[i] + dM) >>> 0;
    const M = st.sM[i] >>> 12;
    const E0 = st.sE[i];
    let E;
    if (E0 < 0) E = kepler(M, e, guess(M, e), 8);
    else {
      const D0 = 16384 - ((e * cos20(E0)) >> 14);
      E = kepler(M, e, (E0 + Math.floor(((dM >>> 12) * 16384) / D0)) & M20, 4);
    }
    st.sE[i] = E;
    const fa = st.sf[i];
    const lum = st.sl[i];
    // the path since the last step, in pieces of at most 0.3 LEDs along the ellipse
    if (E0 >= 0) {
      const dE = (E - E0) & M20;
      if (dE < 262144) {
        let ns = 1 + Math.floor((dE * a8 * 42) / 536870912);
        if (ns > 80) ns = 80;
        place(E0, a8, e, s, fa, 118);
        let px = PO[0];
        let py = PO[1];
        for (let k = 1; k <= ns; k++) {
          place((E0 + Math.floor((dE * k) / ns)) & M20, a8, e, s, fa, 118);
          const dx = Math.abs(PO[0] - px);
          const dy = Math.abs(PO[1] - py);
          const len = dx > dy ? dx + (dy >> 1) : dy + (dx >> 1);
          px = PO[0];
          py = PO[1];
          const l = (lum * len * 3) >> 4;
          if (l > 0) box(TL, TC, px, py, l, PO[2]);
        }
      }
    }
    place(E, a8, e, s, fa, 118);
    st.hx[i] = PO[0];
    st.hy[i] = PO[1];
    st.hc[i] = PO[2];
    st.hl[i] = lum * 24;
  }
  // the clouds
  for (let c = 0; c < NC; c++) {
    if (!st.cOn[c]) continue;
    st.cp[c] = (st.cp[c] + st.cd[c]) >>> 0;
    const prog = st.cp[c];
    // in over the first 6% of the way, out from 80% to 95%
    if (prog >= 4080218931) {
      st.cOn[c] = 0;
      for (let j = 0; j < NG; j++) st.gl[c * NG + j] = 0;
      continue;
    }
    let fade = 4096;
    if (prog < 257698038) fade = Math.floor(prog / 62915);
    else if (prog > 3435973836) fade = Math.floor((4080218931 - prog) / 157286);
    const e = st.ce[c];
    const s = st.cs[c];
    basis(st.ci[c], st.cn[c], st.cw[c]);
    for (let j = 0; j < NG; j++) {
      const g = c * NG + j;
      const ga = st.ga[g];
      const dM = st.gdM[g];
      st.gM[g] = (st.gM[g] + dM) >>> 0;
      const E0 = st.gE[g];
      const D0 = 16384 - ((e * cos20(E0)) >> 14);
      const E = kepler(st.gM[g] >>> 12, e, (E0 + Math.floor(((dM >>> 12) * RD[D0 >> 4]) / 16384)) & M20, 1);
      st.gE[g] = E;
      place(E, ga, e, s, 4096, 150);
      // squeezed near the hole the gas shines up to three times brighter
      const D = 16384 - ((e * cos20(E)) >> 14);
      const hq = Math.min(49152, RD[D >> 4]);
      const gl = (((st.cm[c] * fade) >> 12) * hq) >> 14;
      // and leaves its light along the way it went, as the stars do, half the grains on one step and half on the next
      if (st.gl[g] > 0 && ((j ^ st.n) & 1) === 0) {
        const dx = Math.abs(PO[0] - st.gx[g]);
        const dy = Math.abs(PO[1] - st.gy[g]);
        let len = dx > dy ? dx + (dy >> 1) : dy + (dx >> 1);
        if (len > 1536) len = 1536;
        const l = (gl * len) >> 8;
        if (l > 0) box(TL, TC, PO[0], PO[1], l, PO[2]);
      }
      st.gx[g] = PO[0];
      st.gy[g] = PO[1];
      st.gc[g] = PO[2];
      st.gl[g] = gl;
    }
  }
  if (st.k4 > 0 && --st.cwait <= 0) {
    spawnCloud(st, 1631000000);
    st.cwait = Math.floor((cloudWait(st) * (2458 + rndInt(st, 3277))) / 4096);
  }
  // the hole flares now and then
  if (st.fl > 0) st.fl--;
  else if (--st.fwait <= 0) {
    st.fl = 240;
    st.fwait = 1500 + rndInt(st, 2100);
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    initStars(st);
    TL.fill(0);
    TC.fill(0);
    st.cwait = cloudWait(st) >> 1;
    st.fwait = PRE + 300;
    for (let k = 0; k < PRE; k++) {
      step(st);
      st.n++;
    }
    // the first cloud is a few seconds from the hole when the picture opens
    if (st.k4 > 0) spawnCloud(st, 380000000);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
    st.n = (st.n + 1) % 262144;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  for (let i = 0; i < NS; i++) box(HL, HC, st.hx[i], st.hy[i], st.hl[i], st.hc[i]);
  for (let g = 0; g < NC * NG; g++) if (st.gl[g] > 0) box(HL, HC, st.gx[g], st.gy[g], st.gl[g], st.gc[g]);
  // a flare: the hole's own glow and a hot spot circling 1.75 LEDs out once in 1.4 s
  if (st.fl > 0) {
    const env = SIN[Math.floor((st.fl * 2048) / 240)];
    const e2 = (env * env) >> 14;
    const ph = (st.n * 49) & 4095;
    const c = COS(ph);
    box(HL, HC, CX8 + ((448 * c) >> 14), CY8 + ((390 * SIN[ph]) >> 14), (2600 * e2) >> 14, 150 - ((c * 40) >> 14));
    box(HL, HC, CX8, CY8, (900 * e2) >> 14, 170);
  }
  for (let p = 0; p < W * H; p++) {
    const v = TL[p] + HL[p];
    const cs = TC[p] + HC[p];
    HL[p] = 0;
    HC[p] = 0;
    if (v <= 0) continue;
    const t0 = TONE[v >= 16380 ? 4095 : v >> 2];
    if (t0 < 8) continue;
    const c = Math.min(255, Math.floor(cs / v));
    const fl = FL[c];
    if (t0 < fl >> 1) continue;
    const t = t0 < fl ? fl : t0;
    display.setPixel(p & 63, p >> 6, (RR[c] * t) >> 8, (RG[c] * t) >> 8, (RB[c] * t) >> 8);
  }
}
