// ===== Patternflow pattern =====
// Title:   Thrust Wedge
// Family:  thrustwedge
// Idea:    A cross-section of a sandbox fold-and-thrust belt runs the length of the panel, the wall at the bottom pushing and the toe at the top, where a stack of coloured layers is sheared along dark thrust faults that step forward into the foreland one after another, each slicing a shingle off the foreland and carrying it up and over the last, while the surface is cut back to a critical taper and its basins fill with pale growth strata under a hazy ground.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: analogue sandbox models of fold-and-thrust belts shortened by a moving wall over a basal detachment (Malavieille, 1984, year from memory), the critical taper wedge (Davis, Suppe and Dahlen, 1983, and Dahlen, 1990, years from memory), fault-bend fold kinematics (Suppe, 1983, year from memory), original, pattern round 323
// Round:   323
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rate=0.5..3, Friction=-1..1, Sediment=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the layers round the colour wheel once and swings the ground above between blue, violet and teal. At 0 the six layers of the foreland are indigo, rose, cerulean, lavender, plum and mint, the growth strata are pale and mixed in tint, and the ground is a periwinkle haze; at 0.25 the layers go to purple, butter yellow and apricot under a violet haze, at 0.5 to green and salmon under blue, at 0.75 to blue, green and lilac under teal. Between orange and lime every colour is lightened and softened, so the wheel never gives dark olive or brown.
// Knob 2: Rate. 0.5 to 3, opening at 2. How fast the wall pushes: 1.5 LED of shortening a second per unit, so 0.75 at the left end, 3 at the opening and 4.5 at the right end. With Friction at 0 a new thrust breaks the toe every 8 s at the opening, every 32 s at 0.5 and every 5 s at 3. The foreland runs down the panel 1.5 times as fast as the wall pushes, 4.5 LED a second at the opening, and the old sheets drift down at about half of that.
// Knob 3: Friction. -1 to 1, opening at 0. How hard the wedge grips its base, which sets the spacing of the thrusts. At -1 the ramps dip 27 degrees and a new thrust forms after 34 LED of shortening on average, so about three long sheets cross the panel at a time and each offset is big; at 0 they dip 34 degrees and a thrust forms every 24 LED, about five across the panel; at 1 they dip 42 degrees and a thrust forms every 17 LED, eight or so, steep and close, with the older ones crowded and tilted at the bottom. The knob changes the thrusts that form from then on, so a turn takes a thrust or two to show in full.
// Knob 4: Sediment. -1 to 1, opening at 0.06. How much sediment there is, in two ways. The pale growth layer on top of every sheet is absent below -0.5 and grows to 3 LED thick on average at 1 (between 1 and 6, wandering along the ground), so the stripes of the foreland end in a pale cap. And the basins fill: at -1 nothing fills, the surface is the top of whatever the thrusts lifted, and the haze shows in notches between the sheets; at 1 every basin is filled up to the erosion line, a straight slope of 22 degrees rising from the toe, with a pale striped wedge of growth strata that follows the tilt of the sheet under it. At the opening the fill stops 12 to 19 LED below the line.
//
// What is drawn. The transport axis runs along the 128 LED of the panel, the toe at the top and the wall below the bottom edge. The panel's width is the height of the section: the basal detachment is the three columns at the right edge, with a bright sliding sheet on top, and the ground above the surface is on the left. The foreland is a stack of six layers and a cap, 24 LED thick all told, whose thickness and hue change slowly along the ground, so no two sheets carry the same stripes. A new thrust breaks the surface 10 rows from the top, a ramp from the detachment up to the surface at the dip above, then a flat along the top of the stack.
// What is exact. Every fault is a ramp and a flat, and the hanging wall above it is moved by that fault's slip as a fault-bend fold: it keeps its layer thickness and the length of each bed, turns through a kink where the fault bends and turns back at the next, and the kinks are the axial surfaces that bisect each bend. Each pixel is found by undoing the slips from the newest fault to the oldest and reading the layer it came from, so the faults offset the layers by the right amounts, older thrusts are carried up the ramps of newer ones and rotate with them, and nothing is stored but a list of faults. The slip is shared among the faults in proportion to exp(-a / 1.8 D) + 0.01, a being the shortening since the fault formed and D the spacing in the Friction paragraph, so the newest takes about 40 percent when it forms and the oldest a few parts in a thousand each; the shares sum to the wall's push, and a new thrust forms whenever the wall has moved 0.7 to 1.3 times D since the last. The toe advances 1.5 times as fast as the wall, which is what lets the old faults drift out of the bottom of the panel, where they are dropped. The 420 LED of shortening that fill the panel with thrusts are run on the first frame at the knobs' values.
// What is approximate. The faults are applied one after another, not together, which is exact only when each stops before the next starts. The erosion line, the filling and the haze are drawn, not computed: nothing keeps the area of the section. The wedge is steeper than a sand wedge (22 degrees drawn against about 8), because 64 LED have to hold the whole thickness. Dark lines mark the faults 3 LED wide with a soft shadow either side, fading with age to 45 percent.

const W = 64;
const H = 128;
const { floor, exp, sin, cos, sqrt, PI, tan } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const fr = (v) => v - floor(v);

const U0 = 128, ZB = 61;       // section frame: u runs up the panel toward the toe, z runs left from the detachment at column 61
const UT = 118;                // screen u where a new thrust breaks the surface
const RHO = 1.5;               // how far the toe advances per unit of shortening
const NM = 80;                 // most faults held
const NL = 6;                  // layers of the foreland stack, and a pale cap of growth strata on top of them
const NT = NL + 1;
const Z0 = 26;                 // surface height at the toe
const SH = 6;                  // soft shadow either side of a thrust, LED
const LW = 1.5;               // fault line half width, LED

const FR = [0.13, 0.2, 0.15, 0.2, 0.15, 0.17];
const LH = [0.68, 0.93, 0.55, 0.77, 0.86, 0.46];
const LS = [0.7, 0.32, 0.74, 0.25, 0.7, 0.28];
const LV = [0.56, 0.98, 0.7, 0.98, 0.6, 0.97];
const LP = [0.3, 1.9, 3.1, 4.4, 5.2, 0.9];

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h), f = h - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  let r, g, b;
  switch (i) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    default: r = v; g = p; b = q;
  }
  o[0] = r * 255; o[1] = g * 255; o[2] = b * 255;
}

// the colour wheel turned by the Hue knob would give dark olive and brown between orange and lime, so
// in that stretch a colour is lightened and softened until it reads as butter, apricot or pale lime
function pal(h, s, v, vmin, o) {
  const f = h - floor(h);
  const d = f > 0.15 ? f - 0.15 : 0.15 - f;
  const wy = d < 0.2 ? 1 - d / 0.2 : 0;
  if (wy > 0) {
    if (v < vmin) v += (vmin - v) * wy;
    s *= 1 - 0.4 * wy;
  }
  hsv(f, s, v, o);
}

// ---- the foreland: a stack of layers whose thickness and hue wander with the distance along the ground ----
const ZTOP = 24;

const tmp = [0, 0, 0];
const CN = 4096;
const cacheTag = new Int32Array(CN).fill(-999999);
const cacheB = new Float32Array(CN * (NT + 1));
const cacheC = new Float32Array(CN * NT * 3);
const cacheH = new Float64Array(CN).fill(-1);
const cacheK = new Float64Array(CN).fill(-1);

function column(q, hue, capk) {
  const slot = ((q % CN) + CN) % CN;
  if (cacheTag[slot] === q && cacheH[slot] === hue && cacheK[slot] === capk) return slot;
  cacheTag[slot] = q;
  cacheH[slot] = hue;
  cacheK[slot] = capk;
  const G = q * 0.5;
  const cap = capk * (3.2 + 1.8 * sin(G * 0.057 + 1.1) + 0.8 * sin(G * 0.17 + 0.3));
  const th = new Array(NL);
  let sum = 0;
  for (let k = 0; k < NL; k++) {
    th[k] = FR[k] * (1 + 0.22 * sin(G * (0.041 + 0.007 * k) + LP[k]) + 0.1 * sin(G * (0.11 + 0.013 * k) + 2 * LP[k]));
    sum += th[k];
  }
  let b = 0;
  const bo = slot * (NT + 1);
  cacheB[bo] = 0;
  for (let k = 0; k < NL; k++) {
    b += (th[k] / sum) * (ZTOP - cap);
    cacheB[bo + k + 1] = b;
    const hs = 0.04 * sin(G / 173 + 0.9 + 0.5 * k) + 0.035 * sin(G / 47 + 2.1 * k);
    pal(LH[k] + hs + hue, cl(LS[k] + 0.08 * sin(G / 31 + k), 0.1, 0.9), cl(LV[k] + 0.06 * sin(G / 53 + 1.7 * k), 0.3, 1), 0.84, tmp);
    const co = (slot * NT + k) * 3;
    cacheC[co] = tmp[0]; cacheC[co + 1] = tmp[1]; cacheC[co + 2] = tmp[2];
  }
  cacheB[bo + NT] = ZTOP;
  pal(0.09 + 0.12 * sin(G / 37 + 2) + hue, 0.2, 0.94, 0.9, tmp);
  const co = (slot * NT + NL) * 3;
  cacheC[co] = tmp[0]; cacheC[co + 1] = tmp[1]; cacheC[co + 2] = tmp[2];
  return slot;
}

// ---- state ----------------------------------------------------------------------------------------
function knobSet(kv) {
  const k2 = cl(isFinite(kv[1]) ? kv[1] : 2, 0.5, 3);
  const k3 = cl(isFinite(kv[2]) ? kv[2] : 0, -1, 1);
  const k4 = cl(isFinite(kv[3]) ? kv[3] : 0.06, -1, 1);
  const u = (k3 + 1) / 2;
  const th = (27 + 15 * u) * PI / 180;
  return {
    hue: cl(+kv[0] || 0, 0, 1),
    V: 1.5 * k2,
    u,
    Dk: exp(Math.log(34) + (Math.log(17) - Math.log(34)) * u),
    th,
    tanA: 0.4,
    fill: (k4 + 1) / 2,
    cap: cl((k4 + 0.5) / 1.5, 0, 1),
  };
}

function addFault(st) {
  const kn = st.kn;
  if (st.n >= NM) return;
  const th = kn.th + (Math.random() - 0.5) * 0.09;
  const E = st.Xc + UT + (Math.random() - 0.5) * 4;
  const h = ZTOP;
  const i = st.n++;
  st.E[i] = E;
  st.h[i] = h;
  st.Lr[i] = h / sin(th);
  st.th[i] = th;
  st.tn[i] = tan(th); st.cs[i] = cos(th); st.sn[i] = sin(th); st.t2[i] = tan(th / 2);
  st.F[i] = E - h / st.tn[i];
  st.s[i] = 0; st.a[i] = 0;
  st.next = (0.7 + 0.6 * Math.random()) * kn.Dk;
  st.Wlast = st.W;
}

function advance(st, dW) {
  const kn = st.kn;
  st.W += dW;
  st.Xc += RHO * dW;
  const n = st.n;
  let sum = 0;
  const tau = 1.8 * kn.Dk;
  for (let i = 0; i < n; i++) { st.r[i] = exp(-st.a[i] / tau) + 0.01; sum += st.r[i]; }
  for (let i = 0; i < n; i++) { st.s[i] += dW * st.r[i] / sum; st.a[i] += dW; }
  if (st.W - st.Wlast >= st.next) addFault(st);
  // drop the oldest faults once they are far below the panel
  let carried = 0;
  const k = st.n;
  for (let i = k - 1; i >= 0; i--) {
    const pos = st.E[i] + carried - st.Xc;
    st.pos[i] = pos;
    carried += st.s[i];
  }
  let drop = 0;
  while (drop < st.n && st.pos[drop] < -110) drop++;
  if (drop > 0) {
    for (const key of ['E', 'th', 'tn', 'cs', 'sn', 't2', 'F', 's', 'a', 'r', 'pos', 'h', 'Lr']) {
      st[key].copyWithin(0, drop, st.n);
    }
    st.n -= drop;
  }
}

function initState(kv) {
  const mk = () => new Float64Array(NM);
  const st = {
    kn: knobSet(kv), t: 0, Xc: 1000, W: 0, Wlast: 0, next: 0, n: 0,
    E: mk(), th: mk(), tn: mk(), cs: mk(), sn: mk(), t2: mk(), F: mk(), s: mk(), a: mk(), r: mk(), pos: mk(), h: mk(), Lr: mk(),
    ph: [0, 1, 2, 3, 4, 5, 6, 7].map(() => TAU * Math.random()),
    al: new Float64Array(NM),
  };
  st.next = 0.5 * st.kn.Dk;
  const total = 420;
  for (let w = 0; w < total; w += 0.2) advance(st, 0.2);
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(kv));
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  st.t += d;
  if (d > 0) {
    let w = st.kn.V * d;
    while (w > 0.3) { advance(st, 0.3); w -= 0.3; }
    advance(st, w);
  }
}

// ---- painting ---------------------------------------------------------------------------------------
const syn = [0, 0, 0];
const skc = [0, 0, 0];

function skyColor(st, z, u, ze, out) {
  const t = st.t, ph = st.ph;
  const dz = z - ze;
  const glow = exp(-dz / 18);
  const far = exp(-dz / 55);
  const w = 0.5 + 0.5 * sin(0.083 * t + ph[0] + u * 0.021 + z * 0.017);
  const w2 = sin(0.047 * t + ph[1] - u * 0.013 + z * 0.03);
  const w3 = sin(0.029 * t + ph[2] + dz * 0.21 + u * 0.05);
  const v = (0.3 + 0.12 * far + 0.2 * glow + 0.05 * w2 + 0.04 * w3 * far) * (0.9 + 0.2 * w);
  hsv(0.66 + 0.11 * sin(TAU * st.kn.hue) - 0.1 * glow + 0.04 * sin(0.031 * t + ph[2] + z * 0.02 + u * 0.01), 0.55 - 0.22 * glow, v, out);
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const kn = st.kn;
  const t = st.t, ph = st.ph;
  const n = st.n;
  const F = st.F, E = st.E, Hh = st.h, Lr = st.Lr, tn = st.tn, cs = st.cs, sn = st.sn, t2 = st.t2, S = st.s;
  const al = st.al;
  for (let i = 0; i < n; i++) al[i] = cl(S[i] / 1.5, 0, 1) * (0.45 + 0.55 * exp(-st.a[i] / (6 * kn.Dk)));
  const hue = kn.hue;
  const Xc = st.Xc;
  const fillD = 40 * (1 - kn.fill);
  for (let py = 0; py < H; py++) {
    const u = U0 - py - 0.5;
    const x0 = UT - u;
    const knee = 0.5 * (x0 + sqrt(x0 * x0 + 36));
    const ze = Z0 + kn.tanA * knee + 2.2 * sin(u * 0.071 + 0.021 * t + ph[3]) + 1.2 * sin(u * 0.153 - 0.033 * t + ph[4]);
    const zf = ze - fillD * (0.65 + 0.35 * sin(u * 0.11 + 0.017 * t + ph[5]));
    const G = u + Xc;
    for (let px = 0; px < W; px++) {
      const z = ZB - px - 0.5;
      let r, g, b;
      if (z <= 0) {
        // the basement, a slab with the sliding sheet on its top
        const k = 0.5 + 0.5 * sin((G) * 0.31 + ph[6]) * sin(G * 0.113 + ph[7]);
        hsv(0.72 + 0.1 * sin(TAU * hue), 0.35, 0.34 + 0.12 * k + (z > -1.5 ? 0.25 : 0), skc);
        r = skc[0]; g = skc[1]; b = skc[2];
      } else if (z > ze + 0.5) {
        skyColor(st, z, u, ze, skc);
        r = skc[0]; g = skc[1]; b = skc[2];
      } else {
        let uu = G, zz = z, line = 0, shade = 0;
        for (let i = n - 1; i >= 0; i--) {
          const hi = Hh[i];
          let pl = (uu - F[i]) * tn[i];
          const ramp = pl > 0 && pl < hi;
          if (pl < 0) pl = 0; else if (pl > hi) pl = hi;
          const dd = zz - pl;
          if (dd <= 0) {
            if (ramp && dd > -SH) { const q = (1 + dd / SH) * al[i]; if (q > shade) shade = q; }
            continue;
          }
          const ad = ramp ? dd * cs[i] : dd;
          if (ad < LW) { const l = (1 - ad / LW) * al[i]; if (l > line) line = l; }
          if (ad < SH) { const q = (1 - ad / SH) * al[i]; if (q > shade) shade = q; }
          const si = S[i];
          const l1 = uu - F[i] + zz * t2[i];
          if (l1 < 0) { uu -= si; continue; }
          const l2 = uu - E[i] + (zz - hi) * t2[i];
          if (l2 < 0) {
            if (l1 >= si) { uu -= si * cs[i]; zz -= si * sn[i]; }
            else { const kz = zz - l1 * sn[i]; uu = uu - l1 * cs[i] - (si - l1); zz = kz; }
          } else if (l2 >= si) {
            uu -= si;
          } else {
            const rem = si - l2;
            const cu = uu - l2;
            if (rem <= Lr[i]) { uu = cu - rem * cs[i]; zz -= rem * sn[i]; }
            else { const c1z = zz - Lr[i] * sn[i]; uu = cu - Lr[i] * cs[i] - (rem - Lr[i]); zz = c1z; }
          }
        }
        if (zz < 0.02) zz = 0.02;
        const q = floor(uu * 2);
        const slot = column(q, hue, kn.cap);
        const bo = slot * (NT + 1);
        const zt = ZTOP;
        if (zz <= zt) {
          let k = 0;
          while (k < NT - 1 && zz > cacheB[bo + k + 1]) k++;
          const co = (slot * NT + k) * 3;
          r = cacheC[co]; g = cacheC[co + 1]; b = cacheC[co + 2];
          const dlo = zz - cacheB[bo + k], dhi = cacheB[bo + k + 1] - zz;
          if (dlo < 0.5 && k > 0) {
            const m = 0.5 + dlo; const c2 = co - 3;
            r = r * m + cacheC[c2] * (1 - m); g = g * m + cacheC[c2 + 1] * (1 - m); b = b * m + cacheC[c2 + 2] * (1 - m);
          } else if (dhi < 0.5 && k < NT - 1) {
            const m = 0.5 + dhi; const c2 = co + 3;
            r = r * m + cacheC[c2] * (1 - m); g = g * m + cacheC[c2 + 1] * (1 - m); b = b * m + cacheC[c2 + 2] * (1 - m);
          }
        } else if (z <= zf) {
          const sz = (zz - zt) / 2.3 + 0.4 * sin(uu * 0.11);
          const kk = floor(sz);
          pal(0.1 + 0.5 * fr(sin(kk * 7.1) * 43.7) + hue + uu / 1100, 0.2, (kk & 1) ? 0.9 : 0.78, 0.86, syn);
          r = syn[0]; g = syn[1]; b = syn[2];
        } else {
          skyColor(st, z, u, ze, skc);
          r = skc[0]; g = skc[1]; b = skc[2];
        }
        {
          const k = (1 - 0.88 * line) * (1 - 0.26 * shade) * (1 + 0.16 * cl(1 - (ze - z) / 4, 0, 1));
          r *= k; g *= k; b *= k;
        }
        if (z > ze - 0.5) {
          skyColor(st, z, u, ze, skc);
          const a = cl(ze + 0.5 - z, 0, 1);
          r = r * a + skc[0] * (1 - a); g = g * a + skc[1] * (1 - a); b = b * a + skc[2] * (1 - a);
        }
      }
      display.setPixel(px, py, r < 0 ? 0 : r > 255 ? 255 : (r + 0.5) | 0, g < 0 ? 0 : g > 255 ? 255 : (g + 0.5) | 0, b < 0 ? 0 : b > 255 ? 255 : (b + 0.5) | 0);
    }
  }
}
