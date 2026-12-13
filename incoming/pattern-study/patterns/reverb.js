// ===== Patternflow pattern =====
// Title:   Reverb
// Family:  lightecho
// Idea:    A restless red star sits inside three thin veils of dust, and every flare it throws runs out through the veils as its own ring of reflected light, white at the leading edge where the flare was hot and red behind where it cooled. A quick flash or a flicker goes off in one spot on the star's face, and the star hides it from the dust behind, so its ring is a crescent bright on the side the spot faced; now and then a great outburst with three peaks swells the whole star and sends out full rings. The dark panel holds several nested echoes at once, broken into arcs and curls by the grain strands in each veil, while the dust drifts slowly past the star and no flare lights the same strands twice.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 460; the light echo of V838 Monocerotis seen by Hubble from 2002 (Howard Bond and others, 2003) and its outburst of three peaks, the echo paraboloid of a flash in dust (Paul Couderc, 1939), single scattering with the Henyey-Greenstein phase function (Louis Henyey and Jesse Greenstein, 1941), all from memory
// Round:   460
// ===============================
// @matrix 64x128
// @knobs Shell=0..1, Rest=0..4, Tilt=-1..1, Burst=0..1
//
// Knob 1: Shell. How far the three veils curl round the star, from nearly flat sheets in front of it to closed shells with the star inside: at 0 each flare's rings grow out past the panel's edges and never come back; at 1 each ring grows out to the shell's rim, where it brightens, then turns and shrinks back across the far side into the star, dimmer than before.
// Knob 2: Rest. How long the star rests between flares, from two thirds of a second to fourteen: at 0 the rings crowd into fine combs; at 2 a new set of rings leaves every four seconds or so; at 4 one or two sets cross a dark panel.
// Knob 3: Tilt. How far each veil is tipped off square to your line of sight, each the way it leans: at 0 they lean 22 to 33 degrees, so each veil's rings are centred off the star and pushed apart; at 1 the nearest and the farthest veil lean 53 degrees and their rings slide across the panel as they grow, while the middle one stands square and keeps its rings round the star; at -1 the middle one leans 53 degrees the other way and the other two stand within 13 degrees of square.
// Knob 4: Burst. How long a flare lasts, from a quarter of a second to five: short flares draw thin rings, white at the outer edge and red at the inner one; long ones draw wide bands that run from white through gold to red.

const W = 64;
const H = 128;
const NPIX = W * H;
const NS = 3; // veils
const NSURF = NS * 2; // the near and far face of each
const HN = 2048; // the star's light, one entry a step, 68 seconds
const HM = HN - 1;
const TICK = 33333; // microseconds a step
const TKMAX = 2040; // the longest delay drawn, in steps; a step of delay is a twelfth of an LED, so light runs 2.5 LEDs a second
const MW = 64; // the dust maps, one panel each, tiled
const MH = 128;
const NSTR = 70; // grain strands a veil

// the veils: their distance in front of the star along your line of sight (LEDs), their lean (sine steps of 4096 a
// turn) and the direction they lean, and how they drift past the star (4096ths of an LED a step)
const VD = [11, 25, 46];
const VT = [300, -380, 250];
const VA = [600, 1500, 3300];
const VX = [21, -14, 9];
const VY = [-9, 17, -23];

// sine in Q14, 4096 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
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

// each LED's bearing from the star, in 256ths of a turn, from an arctangent read off the sine table
const AZ = new Uint8Array(NPIX);
{
  const ATN = new Int32Array(257); // the angle, 4096ths of a turn, whose tangent is r/256, up to an eighth of a turn
  let a = 0;
  for (let r = 0; r <= 256; r++) {
    while (a < 512 && SIN[a + 1] * 256 <= r * SIN[a + 1 + 1024]) a++;
    ATN[r] = a;
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const X = 16 * x - 504;
      const Y = 1016 - 16 * y;
      const ax = X < 0 ? -X : X;
      const ay = Y < 0 ? -Y : Y;
      let b = ax >= ay ? ATN[Math.floor((ay * 256) / ax)] : 1024 - ATN[Math.floor((ax * 256) / ay)];
      if (X < 0) b = 2048 - b;
      if (Y < 0) b = 4096 - b;
      AZ[y * W + x] = (b >> 4) & 255;
    }
}

// the floor of a square root; exact below 2^52, and the twin's integer root gives the same
const isqrt = (n) => (n > 0 ? Math.floor(Math.sqrt(n)) : 0);

// how much light the dust throws toward you by the cosine of the angle between the star's light and your eye, in
// 257 steps from -1 to 1: Henyey-Greenstein with g = 0.3, as 256ths of its value side on
const PH = new Int32Array(257);
{
  const d0 = 4465; // 1 + g^2 in Q12
  const n0 = Math.floor((d0 * isqrt(d0 * 4096)) / 4096);
  for (let i = 0; i <= 256; i++) {
    const d = d0 - Math.trunc((2458 * (i - 128)) / 128); // 1 + g^2 - 2 g c
    PH[i] = Math.floor((256 * n0) / Math.floor((d * isqrt(d * 4096)) / 4096));
  }
}
// and how the light thins with the dust's distance from the star, by whole LEDs: half at 20
const FA = new Int32Array(512);
for (let r = 0; r < 512; r++) FA[r] = Math.floor((256 * 20) / (20 + r));
// the star's own wind has swept its line of sight clear: dust within 3 LEDs of it on the panel is gone, and the
// veils come back in over the next 9, as 256ths
const HOLE = new Int32Array(16);
for (let r = 0; r < 16; r++) {
  const u = r <= 3 ? 0 : r >= 12 ? 256 : Math.floor(((r - 3) * 256) / 9);
  HOLE[r] = (u * u * (768 - 2 * u)) >> 16;
}
// a gain kept in five bits, four steps an octave: codes 1 to 3 are themselves, the rest (4 + m) << (e - 2)
const GD = new Int32Array(32);
for (let c = 1; c < 32; c++) GD[c] = c < 4 ? c : (4 + (c & 3)) << ((c >> 2) - 2);
function gcode(g) {
  if (g < 1) g = 1;
  if (g > 255) g = 255;
  if (g < 4) return g;
  const e = 31 - Math.clz32(g);
  return (e << 2) | ((g >> (e - 2)) & 3);
}

// one ramp of the star's colour by warmth 0-255: the deep red it rests at, through amber and gold, to the white of a
// flare's first light with a cool edge. Each stop is at full strength; how bright an LED is comes from its light alone
const PR = new Uint8Array(256);
const PG = new Uint8Array(256);
const PB = new Uint8Array(256);
{
  const st = [
    [0, 255, 22, 10],
    [70, 255, 58, 18],
    [140, 255, 138, 48],
    [200, 255, 208, 140],
    [240, 236, 234, 238],
    [255, 200, 216, 255],
  ];
  for (let k = 0; k < st.length - 1; k++) {
    const a = st[k];
    const b = st[k + 1];
    for (let t = a[0]; t <= b[0]; t++) {
      const f = Math.floor(((t - a[0]) * 256) / (b[0] - a[0]));
      PR[t] = a[1] + (((b[1] - a[1]) * f) >> 8);
      PG[t] = a[2] + (((b[2] - a[2]) * f) >> 8);
      PB[t] = a[3] + (((b[3] - a[3]) * f) >> 8);
    }
  }
}

// light to the LED: from 22, the dimmest the panel shows, bending over short of white. The faintest light, below
// FLOOR, is taken off first, so the dark between the rings stays black
const FLOOR = 160;
const SPOT = 200; // how much more a flare lights the side it faces, 256ths: the far side gets a fifth of it
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = i ? 22 + Math.floor((i * 228) / (i + 80)) : 0;

// the star's glow over the 4 x 4 LEDs round its middle, rows 62 to 65 and columns 30 to 33, in 256ths
const SK = [10, 40, 40, 10, 40, 256, 256, 40, 40, 256, 256, 40, 10, 40, 40, 10];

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

function newState() {
  return {
    seed: 1,
    HS: new Uint16Array(HN), // the star's light, a step at a time
    HW: new Uint8Array(HN), // and its warmth
    HD: new Uint8Array(HN), // the way the flare faced, 256ths of a turn
    HA: new Uint8Array(HN), // and how much more it lit that side than the other, 256ths
    T: 0,
    // the flare under way: its age and length in steps, its strength (Q12) and whether it is a great one
    fa: 0,
    fl: 0,
    famp: 0,
    fgreat: false,
    fdir: 0,
    wait: 0,
    // a flicker between flares
    ka: 0,
    kl: 0,
    kamp: 0,
    kdir: 0,
    ox: new Int32Array(NS), // the veils' drift, 4096ths of an LED
    oy: new Int32Array(NS),
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    gk: -1, // the knobs the geometry was built for
    tacc: 0,
    init: false,
  };
}

// every face's dust at every LED, one entry each, sorted by delay: the delay in the top 11 bits, then the gain code
// in 5, the face in 3 and the LED in 13; the widest knobs make 26,400 of them
const NEMAX = 32768;
const EN = new Uint32Array(NEMAX);
const BS = new Int32Array(TKMAX + 2); // where each delay's entries start
const MP = new Uint8Array(NS * MW * MH); // the veils' dust
const LA = new Uint32Array(NPIX); // the frame's light at each LED, summed over the faces
const TA = new Uint32Array(NPIX); // and its warmth

function readKnobs(st, kv) {
  st.k1 = Math.max(0, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// the dust of each veil, laid as strands of grains that curl as they go, each grain a 3 x 3 binomial on a tiled map
function buildDust(st) {
  const acc = LA; // nothing is drawn yet, so the frame's light holds the sums
  for (let s = 0; s < NS; s++) {
    acc.fill(0, 0, MW * MH);
    for (let j = 0; j < NSTR; j++) {
      let x8 = rndInt(st, MW << 8);
      let y8 = rndInt(st, MH << 8);
      let a = next(st) & 4095;
      let kap = rndInt(st, 161) - 80;
      const n = 16 + rndInt(st, 56);
      const w = 3 + rndInt(st, 6);
      for (let i = 0; i < n; i++) {
        const cx = x8 >> 8;
        const cy = y8 >> 8;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = (cy + dy + MH) & (MH - 1);
          for (let dx = -1; dx <= 1; dx++) {
            const xx = (cx + dx + MW) & (MW - 1);
            acc[yy * MW + xx] += (w << (2 - (dx < 0 ? -dx : dx) - (dy < 0 ? -dy : dy)));
          }
        }
        x8 = (x8 + ((SIN[(a + 1024) & 4095] * 192) >> 14) + (MW << 8)) % (MW << 8);
        y8 = (y8 + ((SIN[a] * 192) >> 14) + (MH << 8)) % (MH << 8);
        a = (a + kap) & 4095;
        kap += rndInt(st, 9) - 4;
        if (kap > 120) kap = 120;
        if (kap < -120) kap = -120;
      }
    }
    const b = s * MW * MH;
    for (let o = 0; o < MW * MH; o++) MP[b + o] = Math.min(255, 7 + ((acc[o] * 3) >> 1));
  }
  acc.fill(0);
}

// each face's delay and gain at every LED for the knobs now: a veil is a sphere through a point VD in front of the
// star, of radius VD over the Shell knob's curl, leaning by VT and Tilt toward VA
function buildGeometry(st) {
  let n = 0;
  BS.fill(0);
  const m = 164 + ((st.k1 * 3932) >> 12); // 0.04 to 1, Q12
  for (let s = 0; s < NS; s++) {
    const d16 = VD[s] * 16;
    const R = Math.floor((d16 * 4096) / m);
    let th = VT[s] + ((st.k3 * 400) >> 12);
    if (th > 600) th = 600;
    if (th < -600) th = -600;
    const l = (R * SIN[th & 4095]) >> 14;
    const cx = (l * SIN[(VA[s] + 1024) & 4095]) >> 14;
    const cy = (l * SIN[VA[s]]) >> 14;
    const cz = d16 - isqrt(R * R - l * l);
    const R2 = R * R;
    for (let y = 0; y < H; y++) {
      const Y = 1016 - 16 * y;
      const dy = Y - cy;
      for (let x = 0; x < W; x++) {
        const X = 16 * x - 504;
        const dx = X - cx;
        const o = y * W + x;
        const q = R2 - dx * dx - dy * dy;
        if (q <= 0) continue;
        const h = isqrt(q);
        // your line of sight runs along the veil near its rim and crosses more of its dust, up to three times
        const lb = h > 0 ? Math.min(768, Math.floor((R * 256) / h)) : 768;
        const p2 = X * X + Y * Y;
        const pr = isqrt(p2) >> 4;
        const hole = pr < 16 ? HOLE[pr] : 256;
        if (!hole) continue;
        for (let f = 0; f < 2; f++) {
          const z = f ? cz - h : cz + h;
          if (z < -2048) continue;
          const r = isqrt(p2 + z * z);
          const tk = ((r - z) * 3) >> 2;
          if (tk > TKMAX) continue;
          const ci = 128 + Math.trunc((z * 128) / r);
          const rl = r >> 4;
          const g = (((((PH[ci] * FA[rl > 511 ? 511 : rl]) >> 10) * hole) >> 8) * lb) >> 8;
          if (g < 1 || n >= NEMAX) continue;
          EN[n++] = (tk << 21) | (gcode(g) << 16) | ((2 * s + f) << 13) | o;
          BS[tk]++;
        }
      }
    }
  }
  // the counts become starts, and the entries are swapped into their delays in place
  let a = 0;
  for (let d = 0; d <= TKMAX; d++) {
    const c = BS[d];
    BS[d] = a;
    a += c;
  }
  BS[TKMAX + 1] = a;
  const nx = TA;
  for (let d = 0; d <= TKMAX; d++) nx[d] = BS[d];
  for (let d = 0; d <= TKMAX; d++) {
    const end = BS[d + 1];
    while (nx[d] < end) {
      let e = EN[nx[d]];
      let t = e >>> 21;
      while (t !== d) {
        const u = EN[nx[t]];
        EN[nx[t]++] = e;
        e = u;
        t = e >>> 21;
      }
      EN[nx[d]++] = e;
    }
  }
  nx.fill(0);
}

// the star's light this step: the flare under way and any flicker, with their warmth
function step(st) {
  st.T++;
  for (let s = 0; s < NS; s++) {
    st.ox[s] = (st.ox[s] + VX[s] + (MW << 12)) % (MW << 12);
    st.oy[s] = (st.oy[s] + VY[s] + (MH << 12)) % (MH << 12);
  }
  let lt = 0; // light, Q12 of a full flare
  let wt = 0; // warmth times light
  const fon = st.fl > 0;
  if (fon) {
    const a = st.fa;
    const L = st.fl;
    if (st.fgreat) {
      // three peaks, each a third of the way on and a little weaker, the whole cooling from white to red
      for (let p = 0; p < 3; p++) {
        const s0 = Math.floor((L * p) / 3);
        const pl = Math.floor((L * 9) / 20);
        const u = a - s0;
        if (u < 0 || u >= pl) continue;
        const v = flare(u, pl);
        lt += (v * (4096 - p * 900)) >> 12;
      }
      lt = (lt * st.famp) >> 12;
      wt = lt * (255 - Math.floor((a * 235) / L));
    } else {
      const v = flare(a, L);
      lt = (v * st.famp) >> 12;
      const r = L >> 3 > 2 ? L >> 3 : 2;
      wt = lt * (a <= r ? 255 : 255 - Math.floor(((a - r) * 215) / (L - r)));
    }
    st.fa++;
    if (st.fa >= L) st.fl = 0;
  } else {
    st.wait--;
    if (st.wait <= 0) {
      // the next flare: a quarter of a second to five, longer by 30% either way; one in six is a great outburst,
      // three peaks over two and a half times as long, each no brighter than a middling flare
      const u = next(st);
      const base = 8 + ((st.k4 * 140) >> 12);
      let L = (base * (2867 + (((u & 4095) * 2458) >> 12))) >> 12;
      const great = (u >>> 12) % 6 === 0;
      if (great) L = (L * 10650) >> 12;
      st.fl = L < 4 ? 4 : L;
      st.fa = 0;
      st.fgreat = great;
      st.famp = great ? 3400 : 2900 + ((u >>> 16) & 1023) + ((u >>> 22) & 511);
      st.fdir = next(st) & 255;
      // and the rest after it: two thirds of a second at Rest 0, four at 2, fourteen at 4, give or take half; one in
      // twelve is a long quiet half as long again, one in twelve a quick next flare
      const rb = 20 + ((((st.k2 * st.k2) >> 12) * 26) >> 12);
      const g = next(st);
      let f = 2048 + (g & 4095);
      const q = (g >>> 12) % 12;
      if (q === 0) f = (f * 6554) >> 12;
      else if (q === 1) f = (f * 1229) >> 12;
      st.wait = st.fl + ((rb * f) >> 12);
    }
  }
  // flickers between flares: about one a second and a half, small and short
  if (st.kl > 0) {
    const v = flare(st.ka, st.kl);
    const fl = (v * st.kamp) >> 12;
    lt += fl;
    wt += fl * (200 - Math.floor((st.ka * 120) / st.kl));
    st.ka++;
    if (st.ka >= st.kl) st.kl = 0;
  } else if (st.fl === 0 && (next(st) & 63) === 0) {
    st.kl = 4 + rndInt(st, 8);
    st.ka = 0;
    st.kamp = 500 + rndInt(st, 900);
    st.kdir = next(st) & 255;
  }
  const hd = st.T & HM;
  const l = lt > 4095 ? 4095 : lt;
  st.HS[hd] = l;
  st.HW[hd] = l ? Math.floor(wt / lt) : 0;
  // a flare or a flicker goes off in a spot on one face of the star, and the star hides it from the dust behind; a
  // great outburst is the whole star swelling, and lights every side alike
  st.HD[hd] = fon ? st.fdir : st.kdir;
  st.HA[hd] = !l || (fon && st.fgreat) ? 0 : SPOT;
}

// a flare's light at age a of length L, Q12: a straight rise over the first eighth, then falling as the cube of
// the square root of what is left
function flare(a, L) {
  const r = L >> 3 > 2 ? L >> 3 : 2;
  if (a < r) return Math.floor(((a + 1) * 4096) / (r + 1));
  const d = Math.floor(((L - a) * 4096) / (L - r)); // Q12, 1 to 0
  return Math.floor((d * isqrt(d * 4096)) / 4096);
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
    buildDust(st);
    st.wait = 1;
    // a history's worth of flares before the first frame, so the panel opens on nested rings
    for (let k = 0; k < HN; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// each face's place on its veil's dust this frame: the whole LEDs, and the four weights between map cells, which are
// the same at every LED; the far face reads the other half of the veil's dust
const IX = new Int32Array(NSURF);
const IY = new Int32Array(NSURF);
const W00 = new Int32Array(NSURF);
const W01 = new Int32Array(NSURF);
const W10 = new Int32Array(NSURF);
const W11 = new Int32Array(NSURF);

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const gk = ((st.k1 >> 4) << 12) | ((st.k3 >> 4) + 256);
  if (gk !== st.gk) {
    st.gk = gk;
    buildGeometry(st);
  }
  const hd = st.T & HM;
  const HS = st.HS;
  const HW = st.HW;
  for (let sf = 0; sf < NSURF; sf++) {
    const dx = st.ox[sf >> 1] + (sf & 1 ? 32 << 12 : 0);
    const dy = st.oy[sf >> 1] + (sf & 1 ? 64 << 12 : 0);
    const fx = (dx >> 4) & 255;
    const fy = (dy >> 4) & 255;
    IX[sf] = dx >> 12;
    IY[sf] = dy >> 12;
    W00[sf] = (256 - fx) * (256 - fy);
    W01[sf] = fx * (256 - fy);
    W10[sf] = (256 - fx) * fy;
    W11[sf] = fx * fy;
  }
  // only the delays that hold light are visited, each with the entries that sit at that delay
  for (let d = 0; d <= TKMAX; d++) {
    const hi = (hd - d) & HM;
    const l = HS[hi];
    if (!l) continue;
    const w = HW[hi];
    const dir = st.HD[hi];
    const A = st.HA[hi];
    const end = BS[d + 1];
    for (let i = BS[d]; i < end; i++) {
      const e = EN[i];
      const o = e & 8191;
      const lw = A ? (l * (256 + ((A * SIN[((((AZ[o] - dir) & 255) << 4) + 1024) & 4095]) >> 14))) >> 8 : l;
      const sf = (e >> 13) & 7;
      const ix = ((o & 63) + IX[sf]) & (MW - 1);
      const ix1 = (ix + 1) & (MW - 1);
      const iy = ((o >> 6) + IY[sf]) & (MH - 1);
      const r0 = (sf >> 1) * MW * MH + iy * MW;
      const r1 = (sf >> 1) * MW * MH + ((iy + 1) & (MH - 1)) * MW;
      const dn = (MP[r0 + ix] * W00[sf] + MP[r0 + ix1] * W01[sf] + MP[r1 + ix] * W10[sf] + MP[r1 + ix1] * W11[sf]) >> 16;
      const ev = (lw * GD[(e >> 16) & 31] * dn) >> 14;
      LA[o] += ev;
      TA[o] += ev * w;
    }
  }
  // the star: a dim red ember at rest, white in a flare
  const sl = 90 + HS[hd];
  const sw = HS[hd] ? HW[hd] : 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      let ls = LA[o];
      let ts = TA[o];
      LA[o] = 0;
      TA[o] = 0;
      if (y >= 62 && y <= 65 && x >= 30 && x <= 33) {
        const e = (sl * SK[(y - 62) * 4 + x - 30]) >> 6;
        ls += e;
        ts += e * sw;
      }
      if (ls <= FLOOR) continue;
      const t = Math.min(255, Math.floor(ts / ls));
      const lum = TONE[Math.min(4095, (ls - FLOOR) >> 1)];
      display.setPixel(x, y, (PR[t] * lum) >> 8, (PG[t] * lum) >> 8, (PB[t] * lum) >> 8);
    }
  }
}
