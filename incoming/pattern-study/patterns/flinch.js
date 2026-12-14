// ===== Patternflow pattern =====
// Title:   Flinch
// Family:  shadowreflex
// Idea:    A coral face is set with the paired spiral crowns of tube worms in orange, yellow, blue, white and red, and wherever the shadow of a passing fish falls the crowns under it snap into their tubes and creep back out over seconds, but each crown learns the shadows that keep coming, so the ground the resident fish keep crossing grows calm while a stranger's path leaves a wake of shut tubes, and the rare ray that glides over shuts half the wall and leaves every crown jumpy again.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the shadow reflex of serpulid tube worms such as the Christmas tree worm Spirobranchus giganteus, which pull their crowns in when the light dims suddenly; habituation and its undoing by a strong stimulus as Thompson and Spencer set them out (Psychological Review, 1966); original code, pattern round 491
// Round:   491
// ===============================
// @matrix 64x128
// @knobs Wary=-1..1, Tubes=0..4, Shoal=-1..1, Memory=-1..1
//
// Knob 1: Wary. How little shadow a crown can bear: at -1 bold crowns that only a dark, sudden shadow shuts and that are back out in under two seconds, at the opening a shadow of medium weight shuts them for a second and a half and they take five to come out, at 1 a faint shade shuts them for four seconds and they take nine, so most of the wall is bare tubes with a few crowns peeking.
// Knob 2: Tubes. How many worms the coral holds: sixteen big ones at 0, about fifty at the opening, a hundred and four close-set at 4; new ones unfurl from their tubes and those that go pull in, so the count never pops.
// Knob 3: Shoal. What swims over: at -1 one big slow fish cruising high, whose faint shadow few crowns flinch from, and which keeps the wall to itself so a stranger comes only every half minute, at the opening four of middle size each on its own ground, at 1 a shoal of fourteen small fish that keep together and sweep wide.
// Knob 4: Memory. How the crowns learn: at -1 never, so every shadow leaves a wake and four crowns in ten are in at any moment, at the opening a crown learns how dark the fish that keep crossing it are and lets shadows that light pass, forgetting in about twenty seconds, at 1 it learns in one pass and remembers for minutes, so the resident fish shut half as many crowns as at the opening while strangers and the ray shut as many as ever.
//
// What the picture is. A coral boulder seen straight on under clear water, lit from above, its lumpy face grey-green with patches of lilac and olive. Set into it are tube worms, each showing two spiral crowns side by side over the mouth of its tube, banded like little fir trees in its own colours. Fish swim between the wall and the sun, and only their shadows show, soft fish shapes sliding over the coral and the crowns. A worm watches for the light to drop: when a shadow comes over it faster and darker than it can bear, it pulls both crowns into its tube in a tenth of a second and plugs it with a pale lid. After a while it lets them out again slowly, a narrow bud first and then the full whorls. Each shadow it feels, whether it flinched or not, teaches it that shade, so after a few passes it flinches only at a darker one, and the lesson wears off when nothing comes. The resident fish keep to their own ground, which wanders slowly over the wall, so the crowns there grow used to them and stay out as they pass, and the edge of that ground, where the fish have just started to go, flinches. Every five to ten seconds a stranger, bigger and darker than the residents, crosses straight over and leaves a wake of shut tubes behind it. Every minute or two a ray glides over: everything under its wings shuts, the crowns it frightened forget what they had learned, and the whole wall stays jumpy for a while after.
// The model. Everything is integers, 60 steps a second. Positions are in 256ths of an LED. A worm adds up the shade every fish casts on its crowns, so a shoal weighs more than one of its fish, and compares that with a slow average of it, about two seconds long; the difference is the stimulus. While the stimulus is past its base threshold the worm learns it, moving a remembered shade up toward it; it flinches only when the stimulus beats that remembered shade by half its base threshold. The memory decays a little each step, and while the ray is near it counts for a fifth. Fish steer toward targets by the sign of a cross product, no angles taken. A shadow is a soft ellipse, narrower behind, with a forked tail of two splayed prongs; the ray's is a diamond. The crowns are cones drawn row by row with antialiased edges, banded by a sine on their height that slants with the side, swayed by a surge that runs up the wall. Before the first frame the reef runs for thirty seconds.

const W = 64;
const H = 128;
const N = W * H;
const TICK = 16667; // microseconds a step, 60 a second
const PRESTEPS = 1800; // steps run before the first frame
const NWM = 112; // worms at most
const NRES = 14; // resident fish at most
const NF = 18; // fish slots: 14 residents, 3 strangers, the ray
const RAY = 17;
const WCOUNT = [16, 19, 23, 27, 32, 38, 44, 52, 59, 66, 74, 82, 90, 98, 104, 104]; // worms by Tubes, 15 steps
const FCOUNT = [1, 1, 2, 3, 3, 4, 5, 7, 9, 11, 14, 14]; // resident fish by Shoal, 11 steps
const T0S = [118, 98, 82, 68, 56, 46, 37, 29, 22, 17, 13]; // base threshold by Wary, shade out of 256
const HOLDS = [16, 22, 30, 42, 58, 76, 98, 124, 152, 180, 200]; // steps a crown stays in
const OPENS = [100, 130, 160, 200, 240, 290, 340, 390, 440, 490, 540]; // steps a crown takes to come fully out
const INCS = [0, 120, 400, 800, 1300, 2000, 2600, 3100, 3500, 3800, 4000]; // how fast a crown learns a shade, 65536ths of the gap a step
const DECS = [700, 420, 260, 160, 100, 48, 32, 22, 15, 10, 7]; // habituation lost a step, 65536ths of it
const SQ = [256, 362, 443, 512, 572, 627, 677, 724, 768, 810, 849, 887, 923, 958]; // sqrt(k + 1) in 256ths

// palettes: a crown's body colour and the colour of its bands
const PB = [
  [255, 104, 14],
  [255, 192, 22],
  [22, 82, 255],
  [208, 212, 226],
  [226, 22, 28],
  [148, 48, 255],
  [14, 196, 176],
  [168, 44, 18],
];
const PD = [
  [255, 214, 84],
  [255, 250, 176],
  [196, 228, 255],
  [255, 255, 255],
  [255, 196, 176],
  [255, 172, 236],
  [196, 255, 228],
  [255, 150, 64],
];
const PWEIGHT = [3, 5, 8, 10, 12, 13, 14, 15]; // cumulative weights out of 15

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

// a shadow's edge: 256 inside, smoothly to 0, by squared distance in 256ths of the radius squared
const SHP = new Int32Array(512);
for (let d = 0; d < 512; d++) {
  if (d <= 120) SHP[d] = 256;
  else if (d >= 400) SHP[d] = 0;
  else {
    const f = Math.floor(((400 - d) * 256) / 280);
    SHP[d] = (f * f * (768 - 2 * f)) >> 16;
  }
}

// a crown's light across it, darker toward its edges: 256 at the middle
const EDGE = new Int32Array(257);
for (let e = 0; e <= 256; e++) EDGE[e] = 256 - ((e * e * 150) >> 16);
// 65536 / n, for a crown row's half width
const RCP = new Uint16Array(1024);
for (let n = 1; n < 1024; n++) RCP[n] = Math.min(65535, Math.floor(65536 / n));

// the crown's bands, a sine sharpened to 0 (its base colour) .. 64 (its band colour)
const BANDS = new Uint8Array(4096);
for (let j = 0; j < 4096; j++) {
  const b = 128 + ((SIN[j] * 128) >> 14);
  BANDS[j] = b < 96 ? 0 : b > 160 ? 64 : b - 96;
}

const ALB = new Uint8Array(N * 3); // the coral
const LROW = new Int32Array(H); // light by row, 256ths
const SHD = new Uint8Array(N); // shade this frame
const ACT = new Int32Array(NF); // the fish swimming this step
const FB = new Uint8Array(N * 3); // the frame
const BGC = new Uint8Array(N * 3); // the coral in this light, unshaded
let bgLg = -1; // the light BGC was lit with

function hash2(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}

// value noise, 0..255, cells of s LEDs
function vnoise(x, y, s, salt) {
  const ix = Math.floor(x / s);
  const iy = Math.floor(y / s);
  let fx = Math.floor(((x - ix * s) * 256) / s);
  let fy = Math.floor(((y - iy * s) * 256) / s);
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const a = hash2(ix + salt, iy) >>> 24;
  const b = hash2(ix + 1 + salt, iy) >>> 24;
  const c = hash2(ix + salt, iy + 1) >>> 24;
  const d = hash2(ix + 1 + salt, iy + 1) >>> 24;
  const top = a + (((b - a) * fx) >> 8);
  const bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

// the coral: a lumpy face in grey-green stone, lilac and olive, lit from above
function makeCoral() {
  for (let y = 0; y < H; y++) LROW[y] = 256 - Math.floor((y * 70) / 127);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const m1 = vnoise(x, y, 23, 5);
      const m2 = vnoise(x, y, 17, 91);
      const lump = (vnoise(x, y, 7, 33) * 5 + vnoise(x, y, 3, 71) * 3) >> 3;
      let r = 96;
      let g = 116;
      let b = 114;
      if (m1 > 128) {
        const k = Math.min(256, (m1 - 128) * 3);
        r += ((132 - r) * k) >> 8;
        g += ((100 - g) * k) >> 8;
        b += ((128 - b) * k) >> 8;
      }
      if (m2 > 150) {
        const k = Math.min(256, (m2 - 150) * 3);
        r += ((118 - r) * k) >> 8;
        g += ((116 - g) * k) >> 8;
        b += ((76 - b) * k) >> 8;
      }
      const t = 150 + ((lump * 106) >> 8);
      const i = (y * W + x) * 3;
      ALB[i] = (r * t * 160) >> 16;
      ALB[i + 1] = (g * t * 168) >> 16;
      ALB[i + 2] = (b * t * 176) >> 16;
    }
  bgLg = -1;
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
const between = (st, lo, hi) => lo + rndInt(st, hi - lo + 1);

function newState() {
  return {
    init: false,
    seed: 1,
    tacc: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 246,
    // light and surge, phases in 2^20ths of a turn
    pl1: 0,
    pl2: 0,
    ps1: 0,
    ps2: 0,
    sens: 0, // how jumpy the ray left the wall, 256ths
    sct: 0, // steps to the next stranger
    rct: 0, // steps to the next ray
    // worms
    wx: new Int32Array(NWM), // tube mouth, LEDs
    wy: new Int32Array(NWM),
    ws: new Int32Array(NWM), // size, 256ths of an LED
    wp: new Int32Array(NWM), // palette
    wph: new Int32Array(NWM), // its own sway and band phase
    wr: new Int32Array(NWM), // its opening pace, 256ths
    wo: new Int32Array(NWM), // how far out, 0..65536
    wst: new Int32Array(NWM), // 1 pulled in
    whold: new Int32Array(NWM),
    wb: new Int32Array(NWM), // slow average of its shade, 256ths of a level
    whab: new Int32Array(NWM), // the shade it is used to, 16ths
    wpres: new Int32Array(NWM), // 0..256, the tube showing
    ord: new Int32Array(NWM), // drawing order, top first
    // fish
    fon: new Int32Array(NF),
    ffade: new Int32Array(NF),
    fx: new Int32Array(NF),
    fy: new Int32Array(NF),
    fa: new Int32Array(NF), // heading, 4096ths of a turn
    fv: new Int32Array(NF), // 256ths of an LED a step
    fl: new Int32Array(NF), // half length, 256ths
    fdk: new Int32Array(NF), // how dark its shadow, 256ths
    // reciprocals for its shadow, 2^24 over the squared radii in 16ths, or 2^16 over the ray's radii
    fra: new Int32Array(NF),
    frf: new Int32Array(NF),
    frr: new Int32Array(NF),
    frta: new Int32Array(NF),
    frtb: new Int32Array(NF),
    fk: new Int32Array(NF), // 0 resident, 1 stranger, 2 ray
    ftx: new Int32Array(NF),
    fty: new Int32Array(NF),
    ftt: new Int32Array(NF),
    fhx: new Int32Array(NF), // home, 256ths
    fhy: new Int32Array(NF),
    fhvx: new Int32Array(NF),
    fhvy: new Int32Array(NF),
    fout: new Int32Array(NF), // 1 leaving
    shx: 0, // the shoal's home
    shy: 0,
    shvx: 0,
    shvy: 0,
    shtx: 0,
    shty: 0,
    shtt: 0,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// a table read along a knob, -4096..4096 over its 10 spans
function lerpK(tab, k) {
  const q = (k + 4096) * 10;
  const i = q >> 13;
  const f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

const wormCount = (st) => WCOUNT[(st.k2 * 15) >> 13];
const fishCount = (st) => FCOUNT[((st.k3 + 4096) * 11) >> 13];
const fishHalf = (st) => 3840 - (((st.k3 + 4096) * 3072) >> 13); // 15 LEDs down to 3
const fishSpeed = (st) => 58 + (((st.k3 + 4096) * 54) >> 13);
const cohesion = (st) => (st.k3 > 0 ? st.k3 >> 4 : 0); // 0..256

// heading toward (dx, dy), by testing 64 directions
function aim(dx, dy) {
  let best = 0;
  let bv = -2147483647;
  for (let j = 0; j < 64; j++) {
    const a = j * 64;
    const v = ((SIN[(a + 1024) & 4095] * (dx >> 4)) >> 8) + ((SIN[a] * (dy >> 4)) >> 8);
    if (v > bv) {
      bv = v;
      best = a;
    }
  }
  return best;
}


// fish k's reciprocals, from its half length
function prep(st, k) {
  const a4 = st.fl[k] >> 4;
  st.fra[k] = Math.floor(16777216 / (a4 * a4));
  if (st.fk[k] === 2) {
    st.frf[k] = Math.floor(65536 / a4);
    st.frr[k] = Math.floor(65536 / ((a4 * 3) >> 1));
  } else {
    const bf = (a4 * 92) >> 8;
    const br = (a4 * 58) >> 8;
    const ta = (a4 * 64) >> 8;
    const tb = (a4 * 26) >> 8;
    st.frf[k] = Math.floor(16777216 / (bf * bf + 1));
    st.frr[k] = Math.floor(16777216 / (br * br + 1));
    st.frta[k] = Math.floor(16777216 / (ta * ta + 1));
    st.frtb[k] = Math.floor(16777216 / (tb * tb + 1));
  }
}

const reachOf = (st, k) => (st.fk[k] === 2 ? (st.fl[k] * 7) >> 2 : (st.fl[k] * 5) >> 2);

// the shape of fish k's shadow at (u4, v4), 16ths of an LED along and across its body: 0..256
function shapeAt(st, k, u4, v4) {
  const a4 = st.fl[k] >> 4;
  if (st.fk[k] === 2) {
    // the ray: a diamond, its wings half as wide again as it is long
    const l1 = (((u4 < 0 ? -u4 : u4) * st.frf[k]) >> 8) + (((v4 < 0 ? -v4 : v4) * st.frr[k]) >> 8);
    let d = (l1 * l1) >> 8;
    if (d > 511) d = 511;
    return SHP[d];
  }
  const av = v4 < 0 ? -v4 : v4;
  if (av * 2 > a4) return 0; // wider than any fish
  let d = ((u4 * u4 * st.fra[k]) >> 16) + ((v4 * v4 * (u4 >= 0 ? st.frf[k] : st.frr[k])) >> 16);
  if (d > 511) d = 511;
  let val = SHP[d];
  // the tail, two prongs splayed behind the body
  const tu = u4 + ((a4 * 270) >> 8);
  if (tu > -a4 && tu < a4) {
    const tv = av - ((a4 * 52) >> 8) - ((tu < 0 ? -tu : 0) >> 1);
    let e = ((tu * tu * st.frta[k]) >> 16) + ((tv * tv * st.frtb[k]) >> 16);
    if (e > 511) e = 511;
    if (SHP[e] > val) val = SHP[e];
  }
  return val;
}

// how dark fish k's shadow is at (px, py), 256ths of an LED: 0..its darkness
function shadeOf(st, k, px, py) {
  const dx = px - st.fx[k];
  const dy = py - st.fy[k];
  const R = reachOf(st, k);
  if (dx > R || dx < -R || dy > R || dy < -R) return 0;
  const c = SIN[(st.fa[k] + 1024) & 4095];
  const s = SIN[st.fa[k]];
  const val = shapeAt(st, k, (dx * c + dy * s) >> 18, (dy * c - dx * s) >> 18);
  return (((val * st.fdk[k]) >> 8) * st.ffade[k]) >> 8;
}

// fish k's shadow into SHD, its box walked with the rotation carried along each row
function stamp(st, k, lg) {
  const R = reachOf(st, k);
  let x0 = (st.fx[k] - R) >> 8;
  let x1 = (st.fx[k] + R) >> 8;
  let y0 = (st.fy[k] - R) >> 8;
  let y1 = (st.fy[k] + R) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  const c = SIN[(st.fa[k] + 1024) & 4095];
  const s = SIN[st.fa[k]];
  const dk = st.fdk[k];
  const fd = st.ffade[k];
  for (let y = y0; y <= y1; y++) {
    const dy = y * 256 + 128 - st.fy[k];
    if (dy > R || dy < -R) continue;
    const fr = (LROW[y] * lg) >> 8;
    let dx = x0 * 256 + 128 - st.fx[k];
    let U = dx * c + dy * s;
    let V = dy * c - dx * s;
    let i = y * W + x0;
    for (let x = x0; x <= x1; x++) {
      if (dx <= R && dx >= -R) {
        const val = shapeAt(st, k, U >> 18, V >> 18);
        if (val > 0) {
          const v = (((val * dk) >> 8) * fd) >> 8;
          if (v > SHD[i]) {
            SHD[i] = v;
            const f = (fr * (256 - v)) >> 8;
            const q = i * 3;
            FB[q] = (ALB[q] * f) >> 8;
            FB[q + 1] = (ALB[q + 1] * f) >> 8;
            FB[q + 2] = (ALB[q + 2] * f) >> 8;
          }
        }
      }
      dx += 256;
      U += c * 256;
      V -= s * 256;
      i++;
    }
  }
}

// a fish comes in from beyond a random edge
function enter(st, k, kind, a) {
  const R = kind === 2 ? (a * 7) >> 2 : (a * 5) >> 2;
  const e = rndInt(st, 4);
  if (e === 0) {
    st.fx[k] = -R;
    st.fy[k] = between(st, 16, 112) * 256;
  } else if (e === 1) {
    st.fx[k] = W * 256 + R;
    st.fy[k] = between(st, 16, 112) * 256;
  } else if (e === 2) {
    st.fx[k] = between(st, 8, 56) * 256;
    st.fy[k] = -R;
  } else {
    st.fx[k] = between(st, 8, 56) * 256;
    st.fy[k] = H * 256 + R;
  }
  st.fon[k] = 1;
  st.fk[k] = kind;
  st.fl[k] = a;
  st.fout[k] = 0;
  st.ffade[k] = 256;
  st.ftt[k] = 0;
  return e;
}

function newResident(st, k, inside) {
  const a = fishHalf(st);
  if (inside) {
    st.fon[k] = 1;
    st.fk[k] = 0;
    st.fl[k] = a;
    st.fout[k] = 0;
    st.ffade[k] = 256;
    st.ftt[k] = 0;
    st.fx[k] = between(st, 6, 58) * 256;
    st.fy[k] = between(st, 10, 118) * 256;
    st.fa[k] = rndInt(st, 4096);
  } else enter(st, k, 0, a);
  st.fhx[k] = between(st, 14, 50) * 256;
  st.fhy[k] = between(st, 22, 106) * 256;
  st.fhvx[k] = rndInt(st, 7) - 3;
  st.fhvy[k] = rndInt(st, 7) - 3;
  if (!inside) st.fa[k] = aim(st.fhx[k] - st.fx[k], st.fhy[k] - st.fy[k]);
  st.fdk[k] = 156 - (((a - 768) * 64) >> 12);
  st.fv[k] = fishSpeed(st);
  prep(st, k);
}

function newStranger(st, k) {
  const a = between(st, 2400, 3300); // a stranger is its own size, whatever lives here
  const e = enter(st, k, 1, a);
  // across to the far side
  let tx;
  let ty;
  if (e === 0) {
    tx = W * 256 + 4096;
    ty = between(st, 0, 128) * 256;
  } else if (e === 1) {
    tx = -4096;
    ty = between(st, 0, 128) * 256;
  } else if (e === 2) {
    tx = between(st, 0, 64) * 256;
    ty = H * 256 + 4096;
  } else {
    tx = between(st, 0, 64) * 256;
    ty = -4096;
  }
  st.fa[k] = aim(tx - st.fx[k], ty - st.fy[k]);
  st.fdk[k] = 200;
  st.fv[k] = (fishSpeed(st) * 330) >> 8;
  prep(st, k);
}

function newRay(st) {
  const k = RAY;
  const e = enter(st, k, 2, 5120);
  const tx = e === 0 ? W * 256 + 8192 : e === 1 ? -8192 : between(st, 0, 64) * 256;
  const ty = e === 2 ? H * 256 + 8192 : e === 3 ? -8192 : between(st, 0, 128) * 256;
  st.fa[k] = aim(tx - st.fx[k], ty - st.fy[k]);
  st.fdk[k] = 200;
  st.fv[k] = 74;
  prep(st, k);
}

function outside(st, k) {
  const R = reachOf(st, k) + 512;
  return st.fx[k] < -R || st.fx[k] > W * 256 + R || st.fy[k] < -R || st.fy[k] > H * 256 + R;
}

function stepFish(st) {
  const nf = fishCount(st);
  const a = fishHalf(st);
  const coh = cohesion(st);
  const tr = 16 + (((st.k3 + 4096) * 30) >> 13); // turning, 4096ths a step
  // the shoal's home and target
  if ((next(st) & 63) === 0) {
    st.shvx += rndInt(st, 3) - 1;
    st.shvy += rndInt(st, 3) - 1;
    if (st.shvx > 3) st.shvx = 3;
    if (st.shvx < -3) st.shvx = -3;
    if (st.shvy > 3) st.shvy = 3;
    if (st.shvy < -3) st.shvy = -3;
  }
  st.shx += st.shvx;
  st.shy += st.shvy;
  if (st.shx < 14 * 256 || st.shx > 50 * 256) st.shvx = -st.shvx;
  if (st.shy < 24 * 256 || st.shy > 104 * 256) st.shvy = -st.shvy;
  if (--st.shtt <= 0) {
    st.shtx = st.shx + (rndInt(st, 49) - 24) * 256;
    st.shty = st.shy + (rndInt(st, 81) - 40) * 256;
    st.shtt = between(st, 100, 240);
  }
  for (let k = 0; k < NRES; k++) {
    if (!st.fon[k]) {
      if (k < nf) newResident(st, k, false);
      continue;
    }
    if (k >= nf && !st.fout[k]) st.fout[k] = 1;
    if (k < nf && st.fout[k]) st.fout[k] = 0;
    if (st.fout[k]) {
      st.ffade[k] -= 3;
      if (st.ffade[k] <= 0) {
        st.ffade[k] = 0;
        st.fon[k] = 0;
        continue;
      }
    } else if (st.ffade[k] < 256) st.ffade[k] = Math.min(256, st.ffade[k] + 3);
    // size and pace follow Shoal
    st.fl[k] += (a - st.fl[k]) >> 6;
    st.fv[k] += (fishSpeed(st) - st.fv[k]) >> 5;
    st.fdk[k] = 156 - (((st.fl[k] - 768) * 64) >> 12);
    prep(st, k);
    // its home wanders
    if ((next(st) & 63) === 0) {
      st.fhvx[k] += rndInt(st, 3) - 1;
      st.fhvy[k] += rndInt(st, 3) - 1;
      if (st.fhvx[k] > 3) st.fhvx[k] = 3;
      if (st.fhvx[k] < -3) st.fhvx[k] = -3;
      if (st.fhvy[k] > 3) st.fhvy[k] = 3;
      if (st.fhvy[k] < -3) st.fhvy[k] = -3;
    }
    st.fhx[k] += st.fhvx[k];
    st.fhy[k] += st.fhvy[k];
    if (st.fhx[k] < 14 * 256 || st.fhx[k] > 50 * 256) st.fhvx[k] = -st.fhvx[k];
    if (st.fhy[k] < 22 * 256 || st.fhy[k] > 106 * 256) st.fhvy[k] = -st.fhvy[k];
    // its own target on its ground
    let dx = st.ftx[k] - st.fx[k];
    let dy = st.fty[k] - st.fy[k];
    if (--st.ftt[k] <= 0 || ((dx >> 8) * (dx >> 8) + (dy >> 8) * (dy >> 8) < 16 && coh < 128)) {
      if (rndInt(st, 6) === 0) {
        // now and then an excursion off its ground
        st.ftx[k] = between(st, 4, 60) * 256;
        st.fty[k] = between(st, 8, 120) * 256;
      } else {
        st.ftx[k] = st.fhx[k] + (rndInt(st, 25) - 12) * 256;
        st.fty[k] = st.fhy[k] + (rndInt(st, 33) - 16) * 256;
      }
      st.ftt[k] = between(st, 90, 240);
    }
    // the shoal's target, each fish at its own place in it
    const oa = (k * 1566) & 4095;
    const orad = (st.fl[k] * SQ[k] * 2) >> 8;
    const sx = st.shtx + ((SIN[(oa + 1024) & 4095] * (orad >> 4)) >> 10);
    const sy = st.shty + ((SIN[oa] * (orad >> 4)) >> 10);
    const tx = st.ftx[k] + (((sx - st.ftx[k]) * coh) >> 8);
    const ty = st.fty[k] + (((sy - st.fty[k]) * coh) >> 8);
    dx = (tx - st.fx[k]) >> 4;
    dy = (ty - st.fy[k]) >> 4;
    const c = SIN[(st.fa[k] + 1024) & 4095];
    const s = SIN[st.fa[k]];
    const cross = (c * dy - s * dx) >> 14;
    const dot = (c * dx + s * dy) >> 14;
    let turn = dot < 0 ? (cross < 0 ? -tr : tr) : cross >> 2;
    if (turn > tr) turn = tr;
    if (turn < -tr) turn = -tr;
    st.fa[k] = (st.fa[k] + turn + rndInt(st, 9) - 4) & 4095;
    st.fx[k] += (c * st.fv[k]) >> 14;
    st.fy[k] += (s * st.fv[k]) >> 14;
  }
  // strangers
  if (--st.sct <= 0) {
    for (let k = NRES; k < RAY; k++)
      if (!st.fon[k]) {
        newStranger(st, k);
        break;
      }
    // a big fish keeps its wall to itself, so strangers come seldom when Shoal is low
    st.sct = between(st, 240, 600) + (st.k3 < 0 ? (-st.k3 * 1800) >> 12 : 0);
  }
  for (let k = NRES; k < RAY; k++) {
    if (!st.fon[k]) continue;
    st.fa[k] = (st.fa[k] + rndInt(st, 7) - 3) & 4095;
    st.fx[k] += (SIN[(st.fa[k] + 1024) & 4095] * st.fv[k]) >> 14;
    st.fy[k] += (SIN[st.fa[k]] * st.fv[k]) >> 14;
    if (outside(st, k)) st.fon[k] = 0;
  }
  // the ray
  if (--st.rct <= 0) {
    if (!st.fon[RAY]) newRay(st);
    st.rct = between(st, 4200, 9000);
  }
  if (st.fon[RAY]) {
    const k = RAY;
    st.fa[k] = (st.fa[k] + rndInt(st, 5) - 2) & 4095;
    st.fx[k] += (SIN[(st.fa[k] + 1024) & 4095] * st.fv[k]) >> 14;
    st.fy[k] += (SIN[st.fa[k]] * st.fv[k]) >> 14;
    if (st.fx[k] > 0 && st.fx[k] < W * 256 && st.fy[k] > 0 && st.fy[k] < H * 256) st.sens = 65536;
    if (outside(st, k)) st.fon[RAY] = 0;
  }
}

function stepWorms(st) {
  const n = wormCount(st);
  const t0 = lerpK(T0S, st.k1);
  const hold = lerpK(HOLDS, st.k1);
  const rate = Math.floor(65536 / lerpK(OPENS, st.k1));
  const inc = lerpK(INCS, st.k4);
  const dec = lerpK(DECS, st.k4);
  const tb = (t0 * (256 - (((st.sens >> 8) * 150) >> 8))) >> 8;
  // after the ray it forgets what it was used to
  const keep = 256 - (((st.sens >> 8) * 200) >> 8);
  let na = 0;
  for (let k = 0; k < NF; k++) if (st.fon[k]) ACT[na++] = k;
  for (let i = 0; i < NWM; i++) {
    const here = i < n;
    if (here) {
      if (st.wpres[i] < 256) st.wpres[i] = Math.min(256, st.wpres[i] + 6);
    } else if (st.wpres[i] > 0 && st.wo[i] === 0) st.wpres[i] = Math.max(0, st.wpres[i] - 6);
    if (st.wpres[i] === 0) continue;
    // what it feels
    const px = st.wx[i] * 256 + 128;
    const py = st.wy[i] * 256 - ((st.ws[i] * 150) >> 8);
    let sh = 0;
    let ray = 0;
    for (let a = 0; a < na; a++) {
      const k = ACT[a];
      const v = shadeOf(st, k, px, py);
      sh += v; // a crown feels all the shade over it, so a shoal weighs more than one of its fish
      if (k === RAY) ray = v;
    }
    if (sh > 256) sh = 256;
    st.wb[i] += ((sh << 8) - st.wb[i]) >> 7;
    const stim = sh - (st.wb[i] >> 8);
    // it flinches only at a shade darker than the ones it is used to
    let tf = (((st.whab[i] >> 4) * keep) >> 8) + (tb >> 1) + 8;
    if (tf < tb) tf = tb;
    if (stim > tb) {
      if (stim << 4 > st.whab[i]) st.whab[i] += (((stim << 4) - st.whab[i]) * inc) >> 16;
      if (stim > tf && here) {
        if (!st.wst[i] && st.wo[i] > 8192 && ray > 0 && ray * 2 >= sh) st.whab[i] >>= 2;
        if (!st.wst[i]) {
          st.wst[i] = 1;
          st.whold[i] = hold + rndInt(st, (hold >> 1) + 1);
        } else if (st.whold[i] < hold >> 1) st.whold[i] = hold >> 1;
      }
    }
    st.whab[i] -= (st.whab[i] * dec) >> 16;
    // its crowns
    if (!here) {
      st.wo[i] -= 11000;
      if (st.wo[i] < 0) st.wo[i] = 0;
    } else if (st.wst[i]) {
      st.wo[i] -= 11000;
      if (st.wo[i] < 0) st.wo[i] = 0;
      if (--st.whold[i] <= 0) st.wst[i] = 0;
    } else if (st.wo[i] < 65536) st.wo[i] = Math.min(65536, st.wo[i] + ((rate * st.wr[i]) >> 8));
  }
}

function step(st) {
  st.pl1 = (st.pl1 + 372) & 1048575;
  st.pl2 = (st.pl2 + 238) & 1048575;
  st.ps1 = (st.ps1 + 2608) & 1048575;
  st.ps2 = (st.ps2 + 1603) & 1048575;
  st.sens -= (st.sens * 63) >> 16;
  stepFish(st);
  stepWorms(st);
}

const TIER = [12, 32, 62, 112];
const TIERR = [225, 110, 56, 31]; // squared spacing, LEDs
const TIERS = [2176, 1920, 1728, 1152]; // size, 256ths of an LED

function begin(st) {
  st.seed = rnd32() | 1;
  // the worms, any first n of them spread over the coral
  let tier = 0;
  for (let i = 0; i < NWM; i++) {
    while (i >= TIER[tier]) tier++;
    let bx = 0;
    let by = 0;
    let bd = -1;
    for (let t = 0; t < 160; t++) {
      const x = between(st, 4, 59);
      const y = between(st, 12, 125);
      let dmin = 1 << 30;
      for (let j = 0; j < i; j++) {
        const d = (st.wx[j] - x) * (st.wx[j] - x) + (((st.wy[j] - y) * (st.wy[j] - y) * 3) >> 2);
        if (d < dmin) dmin = d;
      }
      if (dmin > bd) {
        bd = dmin;
        bx = x;
        by = y;
      }
      if (dmin >= TIERR[tier]) break;
    }
    st.wx[i] = bx;
    st.wy[i] = by;
    st.ws[i] = TIERS[tier] + rndInt(st, 257) - 128;
    const pw = rndInt(st, 15);
    let p = 0;
    while (pw >= PWEIGHT[p]) p++;
    st.wp[i] = p;
    st.wph[i] = rndInt(st, 4096);
    st.wr[i] = between(st, 200, 316);
    st.wo[i] = 65536;
    st.wpres[i] = 256;
    st.whab[i] = 0;
  }
  // drawn top first, so a lower crown stands in front of a higher one
  for (let i = 0; i < NWM; i++) st.ord[i] = i;
  for (let i = 1; i < NWM; i++) {
    const v = st.ord[i];
    let j = i - 1;
    while (j >= 0 && st.wy[st.ord[j]] > st.wy[v]) {
      st.ord[j + 1] = st.ord[j];
      j--;
    }
    st.ord[j + 1] = v;
  }
  st.shx = between(st, 20, 44) * 256;
  st.shy = between(st, 30, 98) * 256;
  st.shvx = rndInt(st, 7) - 3;
  st.shvy = rndInt(st, 7) - 3;
  st.shtt = 0;
  const nf = fishCount(st);
  for (let k = 0; k < nf; k++) newResident(st, k, true);
  st.sct = PRESTEPS - 120 + (st.k3 < 0 ? (-st.k3 * 1800) >> 12 : 0);
  st.rct = PRESTEPS + between(st, 2700, 6000);
  for (let s = 0; s < PRESTEPS; s++) step(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    makeCoral();
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

function blend(i, r, g, b, cov) {
  const k = i * 3;
  FB[k] += ((r - FB[k]) * cov) >> 8;
  FB[k + 1] += ((g - FB[k + 1]) * cov) >> 8;
  FB[k + 2] += ((b - FB[k + 2]) * cov) >> 8;
}

function drawWorm(st, i, lg) {
  const x0 = st.wx[i];
  const y0 = st.wy[i];
  const o8 = st.wo[i] >> 8;
  // the lip of the tube, and the lid inside it while the crowns are in
  const pres = st.wpres[i];
  if (pres > 0) {
    const f = (((LROW[y0] * lg) >> 8) * (256 - SHD[y0 * W + x0])) >> 8;
    const lr = (170 * f) >> 8;
    const lgr = (158 * f) >> 8;
    const lb = (124 * f) >> 8;
    if (x0 > 0) blend(y0 * W + x0 - 1, lr, lgr, lb, pres);
    if (x0 < W - 1) blend(y0 * W + x0 + 1, lr, lgr, lb, pres);
    if (o8 < 160) blend(y0 * W + x0, (40 * f) >> 8, (26 * f) >> 8, (22 * f) >> 8, pres);
    else blend(y0 * W + x0, lr, lgr, lb, pres);
    // the lid it plugs the tube with, a pale knob that shows as the crowns go in
    if (o8 < 128 && y0 >= 2) {
      const lid = ((128 - o8) * 2 * pres) >> 8;
      const cr = (226 * f) >> 8;
      const cg = (212 * f) >> 8;
      const cb = (184 * f) >> 8;
      for (let ly = y0 - 2; ly < y0; ly++) {
        if (x0 > 0) blend(ly * W + x0 - 1, (cr * 200) >> 8, (cg * 200) >> 8, (cb * 200) >> 8, lid);
        blend(ly * W + x0, cr, cg, cb, lid);
        if (x0 < W - 1) blend(ly * W + x0 + 1, (cr * 200) >> 8, (cg * 200) >> 8, (cb * 200) >> 8, lid);
      }
    }
  }
  if (o8 === 0) return;
  const s = st.ws[i];
  const oh = o8 >= 176 ? 256 : (o8 * 372) >> 8;
  const ow = 96 + ((o8 * 160) >> 8);
  const hc = (((s * 380) >> 8) * oh) >> 8; // the crown's height, 256ths
  if (hc < 64) return;
  const wb = (((s * 92) >> 8) * ow) >> 8; // its half width at the base
  const sep = (s * 72) >> 8;
  let sw = (SIN[((st.ps1 >> 8) - y0 * 61 + st.wph[i]) & 4095] * 230 + SIN[((st.ps2 >> 8) + y0 * 37 + (st.wph[i] >> 1)) & 4095] * 120) >> 14;
  sw = (sw * oh) >> 8;
  const pb = PB[st.wp[i]];
  const pd = PD[st.wp[i]];
  const rows = (hc + 255) >> 8;
  const ihc = Math.floor(16777216 / hc); // one division a crown; the rows use its reciprocal
  for (let side = -1; side <= 1; side += 2) {
    const cx = x0 * 256 + 128 + side * sep;
    for (let r = 0; r < rows; r++) {
      const y = y0 - r;
      if (y < 0) break;
      let t = ((r * 256 + 128) * ihc) >> 16;
      if (t > 256) t = 256;
      let rowcov = hc - r * 256;
      if (rowcov > 256) rowcov = 256;
      const hw = (wb * (256 - t)) >> 8;
      const xc = cx + ((sw * t) >> 8);
      let xa = (xc - hw - 128) >> 8;
      let xb = (xc + hw + 128) >> 8;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      const ihw = RCP[hw + 96];
      const phase = t * 76 + st.wph[i] * 3;
      const tone = 216 + ((t * 40) >> 8);
      const frt = (((LROW[y] * lg) >> 8) * tone) >> 8; // the light on this row of the crown
      const row = y * W;
      let dx = xa * 256 + 128 - xc;
      let bi = phase + ((side * dx * 3) >> 1); // the band's sine index, which moves by side * 384 an LED
      for (let x = xa; x <= xb; x++, dx += 256, bi += side * 384) {
        const adx = dx < 0 ? -dx : dx;
        let cov = hw + 128 - adx;
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        cov = (cov * rowcov) >> 8;
        let e = (adx * ihw) >> 8;
        if (e > 256) e = 256;
        const band = BANDS[bi & 4095];
        const idx = row + x;
        const sd = SHD[idx];
        const g = (EDGE[e] * (sd === 0 ? frt : (frt * (256 - sd)) >> 8)) >> 8;
        let cr;
        let cg;
        let cb;
        if (band === 0) {
          cr = pb[0];
          cg = pb[1];
          cb = pb[2];
        } else if (band === 64) {
          cr = pd[0];
          cg = pd[1];
          cb = pd[2];
        } else {
          cr = pb[0] + (((pd[0] - pb[0]) * band) >> 6);
          cg = pb[1] + (((pd[1] - pb[1]) * band) >> 6);
          cb = pb[2] + (((pd[2] - pb[2]) * band) >> 6);
        }
        if (cov === 256) {
          const q = idx * 3;
          FB[q] = (cr * g) >> 8;
          FB[q + 1] = (cg * g) >> 8;
          FB[q + 2] = (cb * g) >> 8;
        } else blend(idx, (cr * g) >> 8, (cg * g) >> 8, (cb * g) >> 8, cov);
      }
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const lg = 232 + ((SIN[st.pl1 >> 8] * 14) >> 14) + ((SIN[st.pl2 >> 8] * 9) >> 14);
  SHD.fill(0);
  // the coral is lit again only when the light changes; the shadows darken it as they are stamped
  if (lg !== bgLg) {
    bgLg = lg;
    for (let y = 0; y < H; y++) {
      const fr = (LROW[y] * lg) >> 8;
      for (let k = y * W * 3; k < (y + 1) * W * 3; k++) BGC[k] = (ALB[k] * fr) >> 8;
    }
  }
  FB.set(BGC);
  for (let k = 0; k < NF; k++) if (st.fon[k]) stamp(st, k, lg);
  const n = NWM;
  for (let j = 0; j < n; j++) {
    const i = st.ord[j];
    if (st.wo[i] === 0 && st.wpres[i] === 0) continue;
    drawWorm(st, i, lg);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 3;
      display.setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
    }
}
