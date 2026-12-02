// ===== Patternflow pattern =====
// Title:   Thrust Wedge
// Family:  thrustwedge
// Idea:    placeholder
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: placeholder
// Round:   323
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rate=0.5..3, Friction=-1..1, Sediment=-1..1
//
// Knob 1: Hue.
// Knob 2: Rate.
// Knob 3: Friction.
// Knob 4: Sediment.

const W = 64;
const H = 128;
const { floor, abs, exp, sin, cos, sqrt, PI, min, max, tan } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const fr = (v) => v - floor(v);

const U0 = 128, ZB = 61;       // section frame: u runs up the panel toward the toe, z runs left from the detachment at column 58
const UT = 118;                // screen u where a new thrust breaks the surface
const RHO = 1.5;               // how far the toe advances per unit of shortening
const NM = 80;                 // most faults held
const NL = 6;                  // pre-tectonic layers
const Z0 = 26;                 // surface height at the toe
const LW = 1.5;               // fault line half width, LED

const FR = [0.13, 0.2, 0.15, 0.2, 0.15, 0.17];
const LH = [0.68, 0.96, 0.50, 0.76, 0.88, 0.45];
const LS = [0.62, 0.32, 0.7, 0.25, 0.62, 0.28];
const LV = [0.46, 0.98, 0.66, 0.98, 0.52, 0.97];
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

// ---- the foreland: a stack of layers whose thickness and hue wander with the distance along the ground ----
const ZTOP = 24;
function ztopOf() {
  return ZTOP;
}

const tmp = [0, 0, 0];
const CN = 4096;
const cacheTag = new Int32Array(CN).fill(-999999);
const cacheB = new Float32Array(CN * (NL + 1));
const cacheC = new Float32Array(CN * NL * 3);
let cacheHue = -1;

function column(q, hue) {
  const slot = ((q % CN) + CN) % CN;
  if (cacheTag[slot] === q && cacheHue === hue) return slot;
  cacheTag[slot] = q;
  const G = q * 0.5;
  const zt = ztopOf(G);
  const th = new Array(NL);
  let sum = 0;
  for (let k = 0; k < NL; k++) {
    th[k] = FR[k] * (1 + 0.22 * sin(G * (0.041 + 0.007 * k) + LP[k]) + 0.1 * sin(G * (0.11 + 0.013 * k) + 2 * LP[k]));
    sum += th[k];
  }
  let b = 0;
  const bo = slot * (NL + 1);
  cacheB[bo] = 0;
  for (let k = 0; k < NL; k++) {
    b += (th[k] / sum) * zt;
    cacheB[bo + k + 1] = b;
    const hs = 0.1 * sin(G / 173 + 0.9 + 0.5 * k) + 0.05 * sin(G / 61 + 2.1 * k) + 0.03 * sin(G / 23.7 + k);
    hsv(LH[k] + hs + hue, cl(LS[k] + 0.08 * sin(G / 31 + k), 0.1, 0.9), cl(LV[k] + 0.06 * sin(G / 53 + 1.7 * k), 0.3, 1), tmp);
    const co = (slot * NL + k) * 3;
    cacheC[co] = tmp[0]; cacheC[co + 1] = tmp[1]; cacheC[co + 2] = tmp[2];
  }
  cacheHue = hue;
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
    hue: cl(+kv[0] || 0, 0, 1) + 0.0,
    V: 1.15 * k2,
    u,
    Dk: exp(Math.log(52) + (Math.log(18) - Math.log(52)) * u),
    th,
    tanA: 0.3,
    fill: (k4 + 1) / 2,
  };
}

function addFault(st) {
  const kn = st.kn;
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
  const tau = 2.4 * kn.Dk;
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
    prof: new Float32Array(H),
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
const rock = [0, 0, 0];
const syn = [0, 0, 0];
const skc = [0, 0, 0];

function skyColor(st, z, u, ze, out) {
  const t = st.t, ph = st.ph;
  const dz = z - ze;
  const glow = exp(-dz / 20);
  const w = 0.5 + 0.5 * sin(0.083 * t + ph[0] + u * 0.021 + z * 0.017);
  const w2 = sin(0.047 * t + ph[1] - u * 0.013 + z * 0.03);
  const v = (0.34 + 0.24 * glow + 0.05 * w2) * (0.9 + 0.2 * w);
  hsv(0.66 + 0.04 * sin(0.031 * t + ph[2] + z * 0.02) + st.kn.hue - 0.04 * glow, 0.5 - 0.15 * glow, v, out);
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const kn = st.kn;
  const t = st.t, ph = st.ph;
  const n = st.n;
  const F = st.F, E = st.E, Hh = st.h, Lr = st.Lr, tn = st.tn, cs = st.cs, sn = st.sn, t2 = st.t2, S = st.s;
  const al = new Float64Array(n);
  for (let i = 0; i < n; i++) al[i] = cl(S[i] / 1.5, 0, 1) * (0.45 + 0.55 * exp(-st.a[i] / (6 * kn.Dk)));
  const hue = kn.hue;
  const Xc = st.Xc;
  const fillD = 16 * (1 - kn.fill);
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
        hsv(0.72 + hue, 0.35, 0.34 + 0.12 * k + (z > -1.5 ? 0.25 : 0), skc);
        r = skc[0]; g = skc[1]; b = skc[2];
      } else if (z > ze + 0.5) {
        skyColor(st, z, u, ze, skc);
        r = skc[0]; g = skc[1]; b = skc[2];
      } else {
        let uu = G, zz = z, line = 0;
        for (let i = n - 1; i >= 0; i--) {
          const hi = Hh[i];
          let pl = (uu - F[i]) * tn[i];
          const ramp = pl > 0 && pl < hi;
          if (pl < 0) pl = 0; else if (pl > hi) pl = hi;
          const dd = zz - pl;
          if (dd <= 0) continue;
          const ad = ramp ? dd * cs[i] : dd;
          if (ad < LW) { const l = (1 - ad / LW) * al[i]; if (l > line) line = l; }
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
        const slot = column(q, hue);
        const bo = slot * (NL + 1);
        const zt = cacheB[bo + NL];
        if (zz <= zt) {
          let k = 0;
          while (k < NL - 1 && zz > cacheB[bo + k + 1]) k++;
          const co = (slot * NL + k) * 3;
          r = cacheC[co]; g = cacheC[co + 1]; b = cacheC[co + 2];
          const dlo = zz - cacheB[bo + k], dhi = cacheB[bo + k + 1] - zz;
          if (dlo < 0.5 && k > 0) {
            const m = 0.5 + dlo; const c2 = co - 3;
            r = r * m + cacheC[c2] * (1 - m); g = g * m + cacheC[c2 + 1] * (1 - m); b = b * m + cacheC[c2 + 2] * (1 - m);
          } else if (dhi < 0.5 && k < NL - 1) {
            const m = 0.5 + dhi; const c2 = co + 3;
            r = r * m + cacheC[c2] * (1 - m); g = g * m + cacheC[c2 + 1] * (1 - m); b = b * m + cacheC[c2 + 2] * (1 - m);
          }
        } else if (z <= zf) {
          const sz = (zz - zt) / 2.3 + 0.4 * sin(uu * 0.11);
          const kk = floor(sz);
          hsv(0.1 + 0.5 * fr(sin(kk * 7.1) * 43.7) + hue + uu / 1100, 0.2, (kk & 1) ? 0.9 : 0.74, syn);
          r = syn[0]; g = syn[1]; b = syn[2];
        } else {
          skyColor(st, z, u, ze, skc);
          r = skc[0]; g = skc[1]; b = skc[2];
        }
        if (line > 0) { const k = 1 - 0.88 * line; r *= k; g *= k; b *= k; }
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
