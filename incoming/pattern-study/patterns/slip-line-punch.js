// ===== Patternflow pattern =====
// Title:   Slip-Line Punch
// Family:  slipline
// Idea:    A flat punch is pressed into rigid-plastic ground and the ground fails along two crossing families of slip lines, a wedge under the punch, a fan of arcs or logarithmic spirals round each of its corners and two passive wedges that heave the ground up beside it, while layers of ground flow through the field and the punch wanders, rocks and changes width.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: slip-line field theory of plane plasticity: Ludwig Prandtl (1920) solved the flat punch on a purely cohesive ground, Hans Reissner (1924) added a friction angle so that the fans turn into logarithmic spirals, and Rodney Hill's The Mathematical Theory of Plasticity (1950) set out the general theory (years from memory). The construction is the textbook one. The velocity field is the simplest one that fits it, and it is simplified further to a steady mechanism redrawn every frame from the punch's pose, with a ground that rises past the punch like a belt in place of a punch that sinks.
// Round:   300
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Friction=0..35, Width=38..60, Tilt=-1..1
//
// Knob 1: Hue. A turn added to every hue, ground, zones, lines, punch and sky together. At 0 the ground is indigo with teal and violet layers, the wedge is pale lilac (hue 0.74), the fans violet (0.82), the passive wedges green (0.46), the alpha lines amber (0.10), the beta lines ice cyan (0.50) and the sky runs from indigo to magenta; at 0.25 the alpha lines are green and the beta lines violet over wine and plum layers, at 0.5 blue and salmon over green and wine, at 0.75 magenta and pale green over teal. A dark orange would read as brown, so dark colours near hues 0.11 are pushed off it, to wine one side and to green the other.
// Knob 2: Friction. The friction angle phi of the ground, 0 to 35 degrees, opening at 2. At 0 the wedge under the punch has base angles of 45 degrees, the fans are quarter circles and the passive wedges have base angles of 45; at 35 the wedge base angles are 62.5, the passive ones 27.5, and the fan lines are logarithmic spirals r = r0 exp(t tan phi) that grow by exp(90 degrees tan 35) = 3.0 from one edge of the fan to the other. Averaged over 60 s at width 38 and tilt 0 the plastic field reaches 26 LED below the punch at phi 0, 30 at the opening and 69 at 35, and at 35 with the widest punch it reaches 90 and leaves the rigid ground 8 percent of the working grid.
// Knob 3: Width. The punch's width in LED, 38 to 60, its half width b being 19 to 30 and wandering by 10 percent. The whole field scales with b: the wedge is 2b wide at the top and b tan(45 + phi/2) deep, a fan's inner edge is up to 2.4 b long, the heave beside the punch is 0.17 b high at most. At the opening the field is 30 LED deep on average (34 at most) and the passive wedges run off the panel edges; at 60 it is 44 deep and only the two fans and the wedge are on the panel.
// Knob 4: Tilt. How far the load leans, -1 to 1, opening at 0.06. The principal stress under the punch turns by 0.42 K4 radians (24 degrees at 1), so the right fan opens to 90 degrees plus that and the left to 90 minus it, the wedge shears into a skew triangle, the ram above the punch leans by the same angle and the punch drives sideways a little. At 1 the right fan covers about ten percent of the working grid and the left one percent, and the other way round at -1. A slow wander of up to 8.6 degrees is added to it, so even at 0 the field is never quite symmetric.
//
// The construction. A rigid punch of width 2b sits on ground with a flat surface. Under it lies a wedge, the triangle A, B, C with base angles 45 + phi/2 (more exactly, for a tilt omega, 45 + phi/2 - omega on the right and 45 + phi/2 + omega on the left). Round each base corner, A and B, lies a fan opening 180 degrees minus the wedge angle there minus the passive angle 45 - phi/2, which is 90 degrees for no tilt. Beyond each fan lies a passive wedge, an isosceles triangle on the free surface with base angles of 45 - phi/2, and then the ground does not move. The fan's outer edge is the log spiral through C, so its far edge is longer by exp(opening x tan phi). Its two families of lines are the radial lines from the corner and the spirals that cross them at 90 - phi (at 90 degrees for phi = 0). One family, the alpha lines, runs as lines parallel to AC in the wedge, as spirals about B in the left fan, as lines parallel to the left passive wedge's far edge and as radial lines about A in the right fan; the beta lines are the same on the other side. The numbers of lines are chosen so that two lines are seldom nearer than about 6 LED: nc = b/6 lines of each family across the wedge (3.2 to 5 over the Width knob) at fractions k/nc of the base, 0.75 nc x opening radial lines in a fan (the opening in radians), and r1 cos(phi)/9 lines (1 to 8) across a passive wedge. The last line of a family grows out of its boundary line as nc passes a whole number and fades in over the first 0.6 of the step, so none is born in the open. Lines also fade within 1.5 to 7 LED of a fan's centre, where they would tangle.
//
// The flow. The ground rises on the panel at Vs, 2.2 x (1 + 0.38 sin + 0.18 sin) LED a second (1.0 to 3.4), as if the punch sank at that rate and the panel followed it, and where the ground is rigid that is all it does. The wedge moves with the punch and stands still on the panel. The material in a fan moves at a speed vt = V cos(base angle) along arcs about the corner (the only field that keeps the ground at rest outside the fan and the wedge moving with the punch), and a passive wedge moves rigidly at the same speed along the normal to the fan's last radius, up and out at 45 + phi/2 degrees: 45 for phi = 0, 62.5 for phi = 35. For phi above 0 that is inclined to the passive wedge's slip line by phi, the dilatancy of the heave. Material crosses a slip line with a jump in velocity along the line and, for phi > 0, a jump across it as well. To follow the layers a coordinate s is carried on a grid of 56 x 64 cells of 2 x 2 LED, which reaches 24 LED beyond each side of the panel. Each frame every cell in a fan or a passive wedge takes its s from a point one step upstream, by a bilinear mix of the four nearest cells that are in the same zone, so that no mix is taken across a slip line; the rigid ground and the wedge are given exactly, the ground as y plus the belt's travel plus a gentle fold, the wedge as the punch's own frame. The first update runs 20 s of the model in 160 steps (about 0.1 s once), so the first frame has a flow. Layers are bands of 2 to 6 LED in dark, middling or light, read from a table of s over a period of 2000 LED (about 14 minutes of belt), with a slow hue drift and a slow swell of brightness over 30 to 150 LED; in the plastic zones the table is blurred where s changes by more than 1 a LED, so a layer squeezed to under a LED shows its mean colour and not noise. New ground comes in from below all the time, and a layer is only ever sheared for as long as it takes to cross a zone. At 50 s the material in the fans and the passive wedges had been there a median of 11 s at the opening, 90 percent of it under 21 s; at friction 35 a median of 14 s and 90 percent under 34, which is why the layers never turn to mush.
//
// The picture. The surface is a third of the way down, at 38 LED, wandering by 3.7. Under it the zones are tinted: ground in indigo (value 0.30 to 0.58), the wedge pale lilac (0.40 to 0.80), the fans violet (0.30 to 0.72), the passive wedges green (0.30 to 0.68), each tint taking the layers as brightness. The slip lines are 2 LED wide, the alpha lines amber and the beta lines ice cyan, with a soft glow a few LED wide at 30 percent, and the free surface is a cream line 2 LED thick that rides the heave, a mound beside the punch of up to 0.17 b (1 + 1.6 tan phi) LED, which builds up and eases back over 1.5 s. The punch is a cream block 9 LED tall and above it a ram leans to the top of the panel. The sky is indigo to magenta with slow ribbons of light, so the top third is not dead.
//
// Why it does not come back. The punch's centre, height, width, tilt and friction wander each on two or three sine rates that share no period (0.036 to 0.22 rad a second), as does the belt's speed. The ground it moves through is a table of 2000 LED of layers, about 14 minutes of belt, so a layer is not in the picture twice in a sitting. A 240 s run at the five test places gives recur of 0.59, 0.50, 0.48, 0.54 and 0.57, and over 900 s the mean level holds between 110 and 121 of 255. A frame is about 3 ms in the Lab, and turning Hue adds up to 3 ms, since one tint of the colour table is rebuilt a frame.

const W = 64, H = 128, NP = W * H;
const MX = 24, CW = 56, CH = 64, CN = CW * CH;
const NB = 4000, PP = 2000, NZT = 4, NLV = 4;
const HWL = [0, 3, 6, 12]; // half widths, in table steps, of the blurred copies of the stripe table
const { floor, round, sqrt, sin, cos, tan, exp, min, max, abs, atan2, PI, random } = Math;
const TP = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  v = (v - a) / (b - a);
  v = v < 0 ? 0 : v > 1 ? 1 : v;
  return v * v * (3 - 2 * v);
};

const Z_AIR = -1, Z_ROCK = 0, Z_WEDGE = 1, Z_FR = 2, Z_FL = 3, Z_PR = 4, Z_PL = 5;

// outputs of zone()
let ZA = 0, ZR = 0, ZT = 0, ZS = 0, ZW = 0, ZU = 0, ZV = 0;
// outputs of vel()
let VX = 0, VY = 0;
// outputs of slip()
let DP = 99, DQ = 99, DF = 1;

function hsv(h, s, v, out) {
  h = h - floor(h);
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

export function setup(params) {
  const S = {
    T: 0, ph: 0, warm: false,
    kh: 0, kf: 2, kw: 38, kt: 0.06,
    tk: [0, 2, 38, 0.06],
    p: [], HR: 0, HL: 0,
    g: { xc: 32, yB: 40, b: 13, xa: 45, xb: 19, b2: 26, mxR: 0, mxL: 0, HR: 0, HL: 0 },
    s: new Float64Array(CN), s2: new Float64Array(CN),
    zc: new Int8Array(CN), zp: new Int8Array(CN),
    bnd: new Float32Array(NB), hsh: new Float32Array(NB), env: new Float32Array(NB),
    lut: new Float32Array(NLV * NZT * NB * 3), lutH: [-9, -9, -9, -9], zi: 0, gs: new Float32Array(CN),
    out: new Uint8Array(NP * 3),
    c: [0, 0, 0],
    fa1: 2.8 + random(), fa2: 1.1 + 0.6 * random(), fc1: random() * TP, fc2: random() * TP,
    cw0: 300 + 100 * random(),
  };
  for (let i = 0; i < 16; i++) S.p.push(random() * TP);
  // two tables over one period of PP LED: stripes (sharp) and a slow hue drift, sums of sines at whole harmonics so the period is exact
  const comp = (n, lo, hi) => {
    const a = [];
    for (let i = 0; i < n; i++) a.push({ k: round(PP / (lo + (hi - lo) * (i + random()) / n)), p: random() * TP, w: 0.6 + 0.8 * random() });
    return a;
  };
  const ch = comp(6, 24, 150), ce = comp(4, 28, 120);
  const nrm = (l) => {
    let v = 0;
    for (const q of l) v += q.w * q.w / 2;
    return sqrt(v);
  };
  const sh = nrm(ch), se = nrm(ce);
  for (let i = 0; i < NB; i++) {
    let b = 0, e = 0;
    for (const q of ch) b += q.w * sin(TP * q.k * i / NB + q.p);
    for (const q of ce) e += q.w * sin(TP * q.k * i / NB + q.p);
    S.hsh[i] = b / sh;
    S.env[i] = cl(0.5 + 0.35 * e / se, 0, 1);
  }
  // the layers: bands 2 to 6 LED wide, dark, middling or light, edges softened over about a LED
  const raw = new Float32Array(NB);
  let pos = 0, last = -1;
  while (pos < NB) {
    const w = round((2 + 3.6 * random() * random() + 1.6 * random()) * 2);
    const u = random();
    let lv = u < 0.4 ? 0 : u < 0.8 ? 1 : 0.5;
    if (lv === last) lv = lv === 0.5 ? (random() < 0.5 ? 0 : 1) : 1 - lv;
    last = lv;
    for (let i = pos; i < min(NB, pos + w); i++) raw[i] = lv;
    pos += w;
  }
  for (let i = 0; i < NB; i++) S.bnd[i] = (raw[(i + NB - 1) % NB] + 6 * raw[i] + raw[(i + 1) % NB]) / 8;
  for (let i = 0; i < CN; i++) S.s[i] = 0;
  params.s = S;
}

// ---- the ground -------------------------------------------------------------------------------

// layers of the rigid ground: horizontal, gently folded, rising with the conveyor
function rockS(S, x, y) {
  const Y = y + S.ph;
  return Y + S.fa1 * sin(0.093 * x + 0.0306 * Y + S.fc1) + S.fa2 * sin(0.171 * x - 0.0472 * Y + S.fc2);
}

// the wedge belongs to the punch: its layers are fixed to it and tilt with the load
function wedgeS(S, g, x, y) {
  const e = 0.5 * g.om;
  return S.cw0 + 0.12 * S.ph + (y - g.yB) * cos(e) + (x - g.xc) * sin(e);
}

function moundH(g, x) {
  let d = x - g.xa;
  if (d > 0) {
    if (d >= g.mxR) return 0;
    const u = d / g.mxR;
    return g.HR * (1 - u * u * (3 - 2 * u));
  }
  d = g.xb - x;
  if (d > 0) {
    if (d >= g.mxL) return 0;
    const u = d / g.mxL;
    return g.HL * (1 - u * u * (3 - 2 * u));
  }
  return 0;
}

// Which zone a point is in. Sets the coordinates the lines and the flow need.
function zone(g, x, y) {
  const Y = y - g.yB;
  if (Y < 0) {
    const dr = x - g.xa;
    if (dr > 0) {
      if (dr < g.mxR) {
        const u = dr / g.mxR;
        if (-Y <= g.HR * (1 - u * u * (3 - 2 * u))) {
          ZS = 0.5 * (dr / g.cb + Y / g.sb);
          ZW = 0.5 * (dr / g.cb - Y / g.sb);
          return Z_PR;
        }
      }
      return Z_AIR;
    }
    const dl = g.xb - x;
    if (dl > 0 && dl < g.mxL) {
      const u = dl / g.mxL;
      if (-Y <= g.HL * (1 - u * u * (3 - 2 * u))) {
        ZS = 0.5 * (dl / g.cb + Y / g.sb);
        ZW = 0.5 * (dl / g.cb - Y / g.sb);
        return Z_PL;
      }
    }
    return Z_AIR;
  }
  const xp = x + Y * g.cotR, xq = x - Y * g.cotL;
  if (xp <= g.xa && xq >= g.xb) {
    ZU = (xp - g.xb) / g.b2;
    ZV = (g.xa - xq) / g.b2;
    return Z_WEDGE;
  }
  let dx = x - g.xa;
  if (dx * g.sAR + Y * g.cAR >= 0) {
    const wv = 0.5 * (dx / g.cb - Y / g.sb);
    if (wv >= 0) {
      const sv = 0.5 * (dx / g.cb + Y / g.sb);
      if (sv <= g.r1R) {
        ZS = sv;
        ZW = wv;
        return Z_PR;
      }
    } else {
      const r = sqrt(dx * dx + Y * Y), a = atan2(Y, dx), t = PI - g.aR - a;
      if (r <= g.r0R * exp(t * g.tphi)) {
        ZR = r;
        ZT = t;
        ZA = a;
        return Z_FR;
      }
    }
  }
  dx = g.xb - x;
  if (dx * g.sAL + Y * g.cAL >= 0) {
    const wv = 0.5 * (dx / g.cb - Y / g.sb);
    if (wv >= 0) {
      const sv = 0.5 * (dx / g.cb + Y / g.sb);
      if (sv <= g.r1L) {
        ZS = sv;
        ZW = wv;
        return Z_PL;
      }
    } else {
      const r = sqrt(dx * dx + Y * Y), a = atan2(Y, dx), t = PI - g.aL - a;
      if (r <= g.r0L * exp(t * g.tphi)) {
        ZR = r;
        ZT = t;
        ZA = a;
        return Z_FL;
      }
    }
  }
  return Z_ROCK;
}

// Velocity of the ground on the screen, which rides down with the punch, so the rigid ground rises at Vs.
function vel(g, z) {
  if (z === Z_FR) {
    VX = g.vtR * sin(ZA);
    VY = -g.vtR * cos(ZA) - g.Vs;
  } else if (z === Z_FL) {
    VX = -g.vtL * sin(ZA);
    VY = -g.vtL * cos(ZA) - g.Vs;
  } else if (z === Z_PR) {
    VX = g.vtR * g.sb;
    VY = -g.vtR * g.cb - g.Vs;
  } else if (z === Z_PL) {
    VX = -g.vtL * g.sb;
    VY = -g.vtL * g.cb - g.Vs;
  } else if (z === Z_WEDGE) {
    VX = g.xcd;
    VY = g.yBd;
  } else {
    VX = 0;
    VY = -g.Vs;
  }
}

// Distance to the nearest of the lines u = k / n (k = 1 .. floor n) and the boundary u = 1. The last of them
// grows out of the boundary as n passes a whole number, so a line is never born in the open.
function nearU(u, n) {
  const nf = floor(n), wl = sm(0.15, 0.75, n - nf);
  let best = abs(1 - u);
  const k0 = floor(u * n);
  for (let k = k0; k <= k0 + 1; k++) {
    if (k < 1 || k > nf) continue;
    let d = abs(u - k / n);
    if (k === nf) d += (1 - wl) * 3;
    if (d < best) best = d;
  }
  return best;
}

// Perpendicular distances to the nearest alpha line (DP) and beta line (DQ), and a fade near the fans' centres.
function slip(g, z) {
  DF = 1;
  const nc = g.nc;
  if (z === Z_WEDGE) {
    DP = nearU(ZU, nc) * g.b2 * g.sAR;
    DQ = nearU(ZV, nc) * g.b2 * g.sAL;
    return;
  }
  if (z === Z_FR || z === Z_FL) {
    const right = z === Z_FR;
    const r0 = right ? g.r0R : g.r0L, d = right ? g.dR : g.dL, m = right ? g.mR : g.mL;
    const e = exp(ZT * g.tphi);
    const u = ZR / (e * r0);
    const dsp = nearU(u, nc) * r0 * e * g.cphi;
    let j = round(ZT * m / d);
    const jm = floor(m);
    j = j < 0 ? 0 : j > jm ? jm : j;
    let da = abs(ZT - j * d / m);
    const db = abs(ZT - d);
    if (db < da) da = db;
    const drad = da * ZR;
    if (right) {
      DP = drad;
      DQ = dsp;
    } else {
      DQ = drad;
      DP = dsp;
    }
    DF = sm(1.5, 7, ZR);
    return;
  }
  if (z === Z_PR || z === Z_PL) {
    const right = z === Z_PR;
    const r1 = right ? g.r1R : g.r1L, np = right ? g.npR : g.npL;
    const dsp = nearU(ZS / r1, nc) * r1 * g.cphi;
    let j = round(ZW * np / r1);
    const jm = floor(np);
    j = j < 0 ? 0 : j > jm ? jm : j;
    const dw = abs(ZW - j * r1 / np) * g.cphi;
    if (right) {
      DQ = dsp;
      DP = dw;
    } else {
      DP = dsp;
      DQ = dw;
    }
  }
}

// ---- the layers' advection, on a grid of 2 x 2 LED cells -------------------------------------------

function sampleS(S, x, y, zt) {
  const gx = (x + MX) * 0.5 - 0.5, gy = y * 0.5 - 0.5;
  const i0 = floor(gx), j0 = floor(gy), fx = gx - i0, fy = gy - j0;
  const s = S.s, zp = S.zp;
  let sa = 0, sw = 0, best = 0, bw = -1;
  for (let q = 0; q < 4; q++) {
    const di = q & 1, dj = q >> 1;
    let ii = i0 + di, jj = j0 + dj;
    ii = ii < 0 ? 0 : ii >= CW ? CW - 1 : ii;
    jj = jj < 0 ? 0 : jj >= CH ? CH - 1 : jj;
    const c = jj * CW + ii, w = (di ? fx : 1 - fx) * (dj ? fy : 1 - fy);
    if (w > bw) {
      bw = w;
      best = c;
    }
    if (zp[c] === zt) {
      sa += w * s[c];
      sw += w;
    }
  }
  return sw > 0.05 ? sa / sw : s[best];
}

function advect(S, dt) {
  const g = S.g, zc = S.zc, s = S.s, s2 = S.s2;
  for (let j = 0; j < CH; j++) {
    const y = 2 * j + 1;
    for (let i = 0; i < CW; i++) {
      const c = j * CW + i, x = 2 * i + 1 - MX;
      const z = zone(g, x, y);
      zc[c] = z;
      if (z <= Z_ROCK) {
        s2[c] = rockS(S, x, y);
      } else if (z === Z_WEDGE) {
        s2[c] = wedgeS(S, g, x, y);
      } else {
        vel(g, z);
        const fx = x - VX * dt, fy = y - VY * dt;
        const zf = zone(g, fx, fy);
        if (zf <= Z_ROCK) s2[c] = rockS(S, fx, fy);
        else if (zf === Z_WEDGE) s2[c] = wedgeS(S, g, fx, fy);
        else s2[c] = sampleS(S, fx, fy, zf);
      }
    }
  }
  S.s = s2;
  S.s2 = s;
  S.zp.set(zc);
  // how fast the layer coordinate changes across a cell, in layer units a LED
  const gs = S.gs;
  for (let j = 0; j < CH; j++) {
    for (let i = 0; i < CW; i++) {
      const c = j * CW + i, z = zc[c];
      if (z <= Z_WEDGE) {
        gs[c] = 1;
        continue;
      }
      let ax = 0, ay = 0;
      const l = i > 0 && zc[c - 1] === z ? c - 1 : c, r = i < CW - 1 && zc[c + 1] === z ? c + 1 : c;
      const u = j > 0 && zc[c - CW] === z ? c - CW : c, d = j < CH - 1 && zc[c + CW] === z ? c + CW : c;
      if (r !== l) ax = (s2[r] - s2[l]) / (2 * (r - l));
      if (d !== u) ay = (s2[d] - s2[u]) / (2 * ((d - u) / CW));
      gs[c] = sqrt(ax * ax + ay * ay);
    }
  }
}

// ---- motion and geometry ------------------------------------------------------------------------

function motion(S, dt) {
  const T = S.T, p = S.p, g = S.g;
  const a = 1 - exp(-dt / 0.3);
  const tk = S.tk;
  S.kh += (tk[0] - S.kh) * a;
  S.kf += (tk[1] - S.kf) * a;
  S.kw += (tk[2] - S.kw) * a;
  S.kt += (tk[3] - S.kt) * a;
  const R = 1.7, Tw = T * R;
  const xc = 32 + 4.5 * sin(0.0213 * Tw + p[0]) + 3 * sin(0.0471 * Tw + p[1]) + 1.2 * sin(0.1117 * Tw + p[2]);
  const xcd = R * (4.5 * 0.0213 * cos(0.0213 * Tw + p[0]) + 3 * 0.0471 * cos(0.0471 * Tw + p[1]) + 1.2 * 0.1117 * cos(0.1117 * Tw + p[2]));
  const yB = 38 + 2.4 * sin(0.0317 * Tw + p[3]) + 1.3 * sin(0.0791 * Tw + p[4]);
  const yBd = R * (2.4 * 0.0317 * cos(0.0317 * Tw + p[3]) + 1.3 * 0.0791 * cos(0.0791 * Tw + p[4]));
  const b = 0.5 * S.kw * (1 + 0.07 * sin(0.0293 * Tw + p[5]) + 0.035 * sin(0.0687 * Tw + p[6]));
  const om = cl(S.kt * 0.42 + 0.1 * sin(0.0361 * Tw + p[7]) + 0.05 * sin(0.0877 * Tw + p[8]), -0.44, 0.44);
  const phi = max(0, S.kf * PI / 180 + 0.012 * sin(0.0407 * Tw + p[9]));
  const Vs = 2.2 * (1 + 0.38 * sin(0.0517 * Tw + p[10]) + 0.18 * sin(0.1313 * Tw + p[11]));
  S.ph += Vs * dt;
  const tphi = tan(phi), beta = PI / 4 - phi / 2;
  const aR = PI / 4 + phi / 2 - om, aL = PI / 4 + phi / 2 + om;
  const sC = cos(phi);
  g.xc = xc;
  g.yB = yB;
  g.b = b;
  g.b2 = 2 * b;
  g.xa = xc + b;
  g.xb = xc - b;
  g.om = om;
  g.phi = phi;
  g.tphi = tphi;
  g.cphi = sC;
  g.beta = beta;
  g.cb = cos(beta);
  g.sb = sin(beta);
  g.aR = aR;
  g.aL = aL;
  g.sAR = sin(aR);
  g.cAR = cos(aR);
  g.cotR = g.cAR / g.sAR;
  g.sAL = sin(aL);
  g.cAL = cos(aL);
  g.cotL = g.cAL / g.sAL;
  g.r0R = 2 * b * g.sAL / sC;
  g.r0L = 2 * b * g.sAR / sC;
  g.dR = PI - aR - beta;
  g.dL = PI - aL - beta;
  g.r1R = g.r0R * exp(g.dR * tphi);
  g.r1L = g.r0L * exp(g.dL * tphi);
  g.Vs = Vs;
  g.xcd = xcd;
  g.yBd = yBd;
  const Vg = Vs + yBd;
  const wx = xcd - 0.5 * Vg * tan(om);
  g.vtR = max(0.2 * Vg, wx * g.sAR + Vg * g.cAR);
  g.vtL = max(0.2 * Vg, -wx * g.sAL + Vg * g.cAL);
  // lines: how many of each family
  g.nc = cl(b / 6, 1.5, 7);
  g.mR = g.nc * g.dR * 0.75;
  g.mL = g.nc * g.dL * 0.75;
  g.npR = cl(g.r1R * sC / 9, 1, 8);
  g.npL = cl(g.r1L * sC / 9, 1, 8);
  // the heave beside the punch
  const hk = 1 - exp(-dt / 1.5);
  const hr = b * 0.17 * (1 + 1.6 * tphi) * cl(g.vtR / Vg / 0.7, 0.4, 1.6);
  const hl = b * 0.17 * (1 + 1.6 * tphi) * cl(g.vtL / Vg / 0.7, 0.4, 1.6);
  S.HR += (hr - S.HR) * hk;
  S.HL += (hl - S.HL) * hk;
  g.HR = S.HR;
  g.HL = S.HL;
  g.mxR = min(5.2 * b, 0.9 * 2 * g.r1R * g.cb);
  g.mxL = min(5.2 * b, 0.9 * 2 * g.r1L * g.cb);
}

function step(S, dt) {
  S.T += dt;
  motion(S, dt);
  advect(S, dt);
}

// ---- palette -------------------------------------------------------------------------------------

const HV = [0.1, 0.035, 0.04, 0.04], HB = [0.09, 0.03, 0.04, 0.04];
// hue, saturation, and the dark and light value of each tint: rock, wedge, fans, passive wedges
const TINT = [[0.62, 0.74, 0.22, 0.62], [0.74, 0.42, 0.4, 0.8], [0.82, 0.7, 0.3, 0.72], [0.46, 0.66, 0.3, 0.68]];

// A dark orange or yellow reads as brown or olive. Dark colours near them are pushed off, to wine on one side and to green on the other.
function fixHue(h, v) {
  h = h - floor(h);
  if (h > 0.6) h -= 1;
  const m = exp(-((h - 0.11) / 0.09) * ((h - 0.11) / 0.09)) * (1 - sm(0.5, 0.85, v));
  return h + 0.13 * m * cl((h - 0.11) / 0.035, -1, 1);
}

// One tint at a time is rebuilt, so that turning Hue costs a quarter of a table a frame.
function tint(S, z) {
  const c = S.c, lut = S.lut, ZB = NB * 3, T = TINT[z];
  S.lutH[z] = S.kh;
  for (let i = 0; i < NB; i++) {
    const bd = S.bnd[i], v = (T[2] + (T[3] - T[2]) * bd) * (0.72 + 0.56 * S.env[i]);
    hsv(fixHue(T[0] + S.kh + HV[z] * S.hsh[i] + HB[z] * (bd - 0.5), v), T[1] * (1 - 0.18 * bd), v, c);
    const o = z * ZB + i * 3;
    lut[o] = c[0];
    lut[o + 1] = c[1];
    lut[o + 2] = c[2];
  }
  // blurred copies, for where the layers are squeezed finer than the panel can show
  for (let l = 1; l < NLV; l++) {
    const hw = HWL[l], o0 = z * ZB, o1 = (l * NZT + z) * ZB, n = 2 * hw + 1;
    for (let q = 0; q < 3; q++) {
      let acc = 0;
      for (let k = -hw; k <= hw; k++) acc += lut[o0 + ((k + NB) % NB) * 3 + q];
      for (let i = 0; i < NB; i++) {
        lut[o1 + i * 3 + q] = acc / n;
        let ia = i + hw + 1, ib = i - hw;
        if (ia >= NB) ia -= NB;
        if (ib < 0) ib += NB;
        acc += lut[o0 + ia * 3 + q] - lut[o0 + ib * 3 + q];
      }
    }
  }
}

function palette(S) {
  for (let n = 0; n < NZT; n++) {
    const z = (S.zi + n) % NZT;
    if (abs(S.kh - S.lutH[z]) >= 0.002) {
      tint(S, z);
      S.zi = z + 1;
      return;
    }
  }
}

// ---- render --------------------------------------------------------------------------------------

function render(S) {
  const g = S.g, out = S.out, lut = S.lut, zc = S.zc, c = S.c;
  const h0 = S.kh;
  const lp = [0, 0, 0], lq = [0, 0, 0], pc = [0, 0, 0], sk = [0, 0, 0], st = [0, 0, 0], sf = [0, 0, 0];
  hsv(h0 + 0.1, 0.78, 1, lp);
  hsv(h0 + 0.5, 0.42, 1, lq);
  hsv(h0 + 0.11, 0.14, 0.96, pc);
  hsv(h0 + 0.13, 0.25, 1, sf);
  // stem of the ram, leaning with the load
  const tl = tan(g.om), hp = 9, yT = g.yB - hp, hw = 0.16 * g.b + 1.6;
  for (let y = 0; y < H; y++) {
    const py = y + 0.5;
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, o = (y * W + x) * 3;
      const z = zone(g, px, py);
      let r, gg, b;
      if (z === Z_AIR) {
        // sky
        const hz = sm(0, g.yB, py);
        // soft slow ribbons of light in the sky
        const rb = sm(-0.3, 0.9, sin(0.071 * px + 0.052 * py + 0.34 * S.T + 1.3) * sin(0.043 * px - 0.031 * py - 0.23 * S.T + 0.4));
        const sv = 0.18 + 0.2 * hz * hz + 0.15 * rb * (1 - 0.5 * hz);
        hsv(fixHue(h0 + 0.66 + 0.2 * hz * hz + 0.08 * rb, sv), 0.8, sv, sk);
        r = sk[0];
        gg = sk[1];
        b = sk[2];
        // stem
        if (py < yT + 1) {
          const cx = g.xc + (yT - py) * tl, d = abs(px - cx) / cos(g.om);
          const cv = cl((hw - d) / 0.9 + 0.5, 0, 1);
          if (cv > 0) {
            const e = cl((px - cx) / hw * 0.5 + 0.5, 0, 1);
            hsv(h0 + 0.62, 0.3, 0.32 + 0.24 * (1 - e), st);
            r = r * (1 - cv) + st[0] * cv;
            gg = gg * (1 - cv) + st[1] * cv;
            b = b * (1 - cv) + st[2] * cv;
          }
        }
        // punch block
        if (px > g.xb && px < g.xa && py > yT && py < g.yB) {
          const v = 1 - 0.28 * sm(yT, g.yB, py);
          const ex = min(px - g.xb, g.xa - px), ey = min(py - yT, g.yB - py);
          const edge = 1 - 0.3 * (1 - sm(0, 1.4, min(ex, ey)));
          r = pc[0] * v * edge;
          gg = pc[1] * v * edge;
          b = pc[2] * v * edge;
        }
      } else {
        let s, zt, gr = 1;
        if (z === Z_ROCK) {
          s = rockS(S, px, py);
          zt = 0;
        } else if (z === Z_WEDGE) {
          s = wedgeS(S, g, px, py);
          zt = 1;
        } else {
          s = sampleS(S, px, py, z);
          zt = z <= Z_FL ? 2 : 3;
          gr = S.gs[(floor(py * 0.5)) * CW + floor((px + MX) * 0.5)];
        }
        let si = floor((s - floor(s / PP) * PP) * 2);
        si = si < 0 ? 0 : si >= NB ? NB - 1 : si;
        const dep = cl(1.1 - 0.004 * (py - g.yB), 0.72, 1.1);
        // a layer squeezed finer than a LED is shown by its average colour
        const need = 3.2 * (gr > 0.9 ? gr - 0.9 : 0);
        let l0 = 0, lf = 0;
        if (need > 0.3) {
          l0 = need >= HWL[2] ? 2 : need >= HWL[1] ? 1 : 0;
          const a0 = HWL[l0], a1 = HWL[l0 + 1];
          lf = cl((need - a0) / (a1 - a0), 0, 1);
        }
        const oa = ((l0 * NZT + zt) * NB + si) * 3, ob = (((l0 + 1) * NZT + zt) * NB + si) * 3;
        r = (lut[oa] + (lut[ob] - lut[oa]) * lf) * dep;
        gg = (lut[oa + 1] + (lut[ob + 1] - lut[oa + 1]) * lf) * dep;
        b = (lut[oa + 2] + (lut[ob + 2] - lut[oa + 2]) * lf) * dep;
        if (z !== Z_ROCK) {
          slip(g, z);
          let f = DF;
          if (z === Z_WEDGE) {
            const da = sqrt((px - g.xa) * (px - g.xa) + (py - g.yB) * (py - g.yB));
            const db = sqrt((px - g.xb) * (px - g.xb) + (py - g.yB) * (py - g.yB));
            f = sm(1.5, 6, min(da, db));
          }
          const cq = cl((1.45 - DQ) / 0.85, 0, 1) * f, cp = cl((1.45 - DP) / 0.85, 0, 1) * f;
          // a soft glow round each line
          const gq = max(0, 1 - DQ / 4.4), gp = max(0, 1 - DP / 4.4);
          const hq = gq * gq * 0.3 * f * (1 - cq), hp2 = gp * gp * 0.3 * f * (1 - cp);
          r += lq[0] * hq + lp[0] * hp2;
          gg += lq[1] * hq + lp[1] * hp2;
          b += lq[2] * hq + lp[2] * hp2;
          r = r * (1 - cq) + lq[0] * cq;
          gg = gg * (1 - cq) + lq[1] * cq;
          b = b * (1 - cq) + lq[2] * cq;
          r = r * (1 - cp) + lp[0] * cp;
          gg = gg * (1 - cp) + lp[1] * cp;
          b = b * (1 - cp) + lp[2] * cp;
        }
        // the free surface
        const sy = g.yB - moundH(g, px), ds = py - sy;
        if (ds < 2.2) {
          const e = cl((2.2 - ds) / 1.2, 0, 1);
          r = r * (1 - e) + sf[0] * e;
          gg = gg * (1 - e) + sf[1] * e;
          b = b * (1 - e) + sf[2] * e;
        }
      }
      out[o] = r > 1 ? 255 : (r * 255) | 0;
      out[o + 1] = gg > 1 ? 255 : (gg * 255) | 0;
      out[o + 2] = b > 1 ? 255 : (b * 255) | 0;
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  dt = cl(dt || 0, 0, 0.1);
  S.tk[0] = k[0];
  S.tk[1] = cl(k[1], 0, 35);
  S.tk[2] = cl(k[2], 38, 60);
  S.tk[3] = cl(k[3], -1, 1);
  if (!S.warm) {
    S.warm = true;
    S.kh = S.tk[0];
    S.kf = S.tk[1];
    S.kw = S.tk[2];
    S.kt = S.tk[3];
    S.T = 3;
    for (let n = 0; n < 160; n++) step(S, 0.125);
    for (let z = 0; z < NZT; z++) tint(S, z);
  }
  step(S, dt);
  palette(S);
  render(S);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  const out = S.out;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, out[o], out[o + 1], out[o + 2]);
    }
  }
}
