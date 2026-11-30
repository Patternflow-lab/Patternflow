// ===== Patternflow pattern =====
// Title:   Tip and Stalk
// Family:  angiogenesis
// Idea:    Starved tissue calls for blood with a violet haze, tip cells sprout from two parent vessels and climb the call, vessels fuse where tips meet, and the loops that end up carrying blood thicken and glow while idle branches are pruned, so the net is rebuilt round demand that keeps moving.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: sprouting angiogenesis as the developmental biologists describe it: tissue short of oxygen releases VEGF, endothelial tip cells climb its gradient, Notch signalling keeps tips apart and turns their neighbours into stalk cells (Gerhardt and others 2003, Hellstrom and others 2007, years from memory), a tip that meets another vessel fuses with it (anastomosis), and a vessel that carries flow is kept and widened while one that does not is pruned (Pries, Secomb and Gaehtgens on structural adaptation of microvascular networks, 1998 from memory); the tip-agent form follows the tumour angiogenesis models of Anderson and Chaplain (1998, from memory); simplified to a 64 x 128 raster of vessel cells, oxygen and VEGF on a 32 x 64 grid, point tips, and a resistor network between two fixed pressures with conductance r cubed, with no haematocrit, no vessel wall mechanics and no real units
// Round:   298
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Demand=1.5..4, Notch=-1..1, Pruning=-1..1
//
// Knob 1: Hue. An offset added to every hue, one turn over the knob. At 0 the ground runs from dark blue (hue 0.585) to teal (0.53) with the oxygen, the haze is violet-magenta (0.83), the vessels go from crimson (0.955) at low flow to coral (0.045) at high flow, tips are pink-white and the blood packets cream. At 0.25 the vessels are lime on purple, at 0.5 cyan on brown, at 0.75 violet on green.
// Knob 2: Demand. How hungry the tissue is, 1.5 to 4, opening at 2. Oxygen is used at Demand/2 x (0.012 + 0.4 s) a second, s being the sum of six demand sites. Averaged over 300 s the haze (VEGF over 0.3) covers 23 percent of the panel at 1.5, 36 at the opening 2 and 62 at 4, the mean level is 114, 121 and 140 of 255, and 6.2, 7.4 and 8.4 tips are alive at once.
// Knob 3: Notch. The reach of lateral inhibition between tips, 11.5 x 1.9^K3 LED: 6.1 at -1, 11.5 at the opening 0 and 21.9 at 1. A new sprout needs no tip within that distance and no other vessel within 0.42 of it. Over 300 s the panel starts 88 sprouts a minute at -1, 54 at 0 and 27 at 1; 9.8, 7.4 and 5.2 tips are alive and 497, 437 and 369 vessel cells stand. At -1 the haze is combed with short fine sprouts, at 1 a few long ones cross it.
// Knob 4: Pruning. How fast a vessel with no flow is let go, 2.3^K4 (0.43 to 2.3) times the base rate, opening at 0.06 (1.05). A dead end thins 0.02 LED of radius a second at the base rate, so it takes 29 s to go at -1, 12 s at 0 and 5 s at 1. The demand sites drift 1.7^K4 as fast (0.59 to 1.7). Over 300 s there are 535 vessel cells at -1 and 412 at 1, with 39 and 60 new sprouts a minute and 5.5 and 8.9 tips alive.
//
// The tissue. Two parent vessels run down the edges, the artery on the left at pressure 1 and the vein on the right at pressure 0, each about 4.5 LED across and cut off by the panel edge to 2 to 4 LED, with a slow wave of up to 1.5 LED along them. Between them lie oxygen and VEGF on a grid of 2 LED cells. Oxygen spreads at 12 LED squared a second, is fed at 1.5 a second by every cell that is covered by a parent or a perfused vessel, and is used by the tissue. Six demand sites of 5.5 to 8.5 LED by 6.5 to 10 LED, each on a Lissajous orbit that swings 6 to 13 LED sideways and 8 to 17 LED up and down (periods of 126 to 370 s) and each swelling and fading between 35 and 100 percent over 84 to 210 s, set the use; a small base of 0.012 a second covers the rest. Where oxygen falls under 0.5 the tissue makes VEGF. Two blurs of that give the haze (about 5 LED wide, drawn as violet-magenta) and a wide field (about 13 LED) that tips and sprouts read, so a call is heard from the far parent too. Both follow the oxygen with a lag of 2.5 s.
// The vessels. A vessel is a raster of 8-connected cells, each with a radius: a new cell is 1.15 LED (2.3 wide), a cell is dropped under 0.9, the widest are 1.9, and a cell fades out between 1.1 and 0.9 so nothing pops. Tips are point agents moving at 2.2 to 7 LED a second, slower where the call is flat. A tip steers by the wide gradient, a slow undulation of its own, noise, and the Notch repulsion from tips of its own parent. Its bend is capped at 0.2 rad a LED so it cannot spiral. Tips from the artery and the vein answer each other instead: a perfused vessel or the other parent within 5 LED draws a tip in, and two tips waiting at the same call from opposite sides seek each other and join when they come within 2.6 LED. A tip that touches any other vessel fuses with it, and one that comes back to its own old trail stops. Sprouts start where the VEGF is high from about 250 free cells along the parents and from perfused cells, a tip branches at 0.1 a second when no other tip is within 0.65 of the Notch distance, and a tip that has been in flat call for 6 s, or in none for 3 s, stops and its sprout becomes a dead end.
// The flow. Every cell has a conductance of its radius cubed. The cells and the two parents form a resistor network over the 8 neighbours with harmonic means between cells, and six symmetric over-relaxed Gauss-Seidel sweeps run every third frame from the pressure of the last, so a new loop is felt in about half a second. Flow in a cell is half the sum of the absolute pressure drops times conductances, then averaged over its neighbours. A dead end carries none. A vessel scores its flow over the mean flow of the perfused cells times how much the tissue within about 10 LED is calling; its radius moves toward 0.8 + 1.1 x smoothstep over the score, widening at 0.1 LED of radius a second and thinning at 0.02 x Pruning. The perfused net has a budget of 400 LED squared. Over it, the score a vessel needs to stay rises, set from a histogram of the scores, so the lowest go first. The cells of a sprout whose tip is alive are never pruned. Oxygen is supplied by perfused cells only, which closes the loop: a net that reaches a hot spot quiets the call, the call moves on and the vessels that fed it lose their share.
// The picture. The ground is one lookup on the oxygen, deep blue where it is low and teal where it is high, with a fixed smooth mottling of 13 percent. The haze mixes violet-magenta in up to 82 percent. Each vessel cell is a soft disc of its radius with the strongest cover winning, coloured by its flow over the mean (64 steps) and shifted by its pressure toward magenta on the venous side, with a lighter core in the wide ones. Up to 110 pale packets are born at the arterial inlets, hop from cell to cell down the pressure at a rate that follows the flow, 3.2 to 7.7 LED a second, and end at the vein; a packet only shows on a vessel. Packets also run down the artery and up the vein, 0.4 a second each. A tip is a pink-white blob of 2.3 LED radius inside a 5 LED glow. About 17 percent of the panel is vessel at the opening, 7 of it the parents.
// Why it does not come back. The six demand sites move on orbits whose three rates each differ, the net is a history of what was sprouted and pruned, and tip noise is drawn fresh, so no state repeats. The first update runs 50 s of the model at 0.1 s steps so the first frame is already a net; that takes about 0.4 s once. A frame is about 1 ms.

const W = 64, H = 128, N = W * H, CW = 32, CH = 64, CN = CW * CH;
const { floor, sqrt, sin, cos, exp, pow, min, max, abs, atan2, ceil, PI, random } = Math;
const TP = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

const NB = [-65, -64, -63, -1, 1, 63, 64, 65];
const NWT = [0.7071, 1, 0.7071, 1, 1, 0.7071, 1, 0.7071];
const NDX = [-1, 0, 1, -1, 1, -1, 0, 1];
const NDY = [-1, -1, -1, 0, 0, 1, 1, 1];
const LISTCAP = 5000, PMAX = 110, ND = 6, R0 = 1.15;

function hsv(h, s, v, out) {
  h = h - floor(h);
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

export function setup(params) {
  const S = {
    T: 20 + 200 * random(), warm: false, hue: 0, dm: 1, dn: 11.5, prune: 1, wander: 1,
    phase: 0, cap: 400, capT: 800, accF: 0, accR: 0, nextSid: 1, qm: 0.02, cover: 0, firstField: true, th: 0.1,
    o: new Float32Array(CN).fill(0.75), v: new Float32Array(CN), vl: new Float32Array(CN), lgx: new Float32Array(CN), lgy: new Float32Array(CN), tmp3: new Float32Array(CN), gvx: new Float32Array(CN), gvy: new Float32Array(CN),
    cons: new Float32Array(CN), sup: new Float32Array(CN), supPar: new Float32Array(CN), hy: new Float32Array(CN),
    tmp: new Float32Array(CN), tmp2: new Float32Array(CN), dw: new Float32Array(CN),
    rr: new Float32Array(N), score: new Float32Array(N), hist: new Float32Array(48), bpath: new Float32Array(N), clock: 0, cxp: new Float32Array(N), cyp: new Float32Array(N), sid: new Uint16Array(N), typ: new Uint8Array(N),
    P: new Float32Array(N), Q: new Float32Array(N), Qt: new Float32Array(N), cond: new Float32Array(N),
    list: new Int32Array(LISTCAP), nl: 0, inlets: [],
    live: new Uint8Array(65536), parentOf: new Uint16Array(65536),
    tips: [], origins: [], parts: [], surf: [], sv: 0, sgx: 0, sgy: 0,
    cov: new Float32Array(N), tone: new Float32Array(N), pres: new Float32Array(N), core: new Float32Array(N),
    glow: new Float32Array(N), pk: new Float32Array(N),
    pI: new Int32Array(N), pFx: new Float32Array(N), pFy: new Float32Array(N),
    tex: new Float32Array(N), pp: [],
    out: new Uint8Array(N * 3),
    lutG: new Float32Array(32 * 3), lutH: new Float32Array(32 * 3), lutV: new Float32Array(64 * 8 * 3),
    c: [0, 0, 0], tipCol: [1, 1, 1], pkCol: [1, 1, 1],
    cxs: new Float32Array(CW * ND), cys: new Float32Array(CH * ND), dmd: [], wt: new Float32Array(8),
    parL: new Float32Array(H * 2), parR: new Float32Array(H * 2),
    stats: { cells: 0, tips: 0, cover: 0, parts: 0, sprouts: 0, fuses: 0, retired: 0, branches: 0 },
  };
  // The two parent vessels: a wavy band cut off by each edge of the panel.
  for (let y = 0; y < H; y++) {
    const cxL = 0.1 + 0.9 * sin(0.071 * y + 0.6) + 0.6 * sin(0.19 * y + 2.0);
    const rL = 2.25 + 0.3 * sin(0.11 * y + 1.3);
    const cxR = 63.9 - (0.9 * sin(0.083 * y + 4.1) + 0.6 * sin(0.21 * y + 0.4));
    const rR = 2.25 + 0.3 * sin(0.097 * y + 3.3);
    S.parL[y * 2] = cxL; S.parL[y * 2 + 1] = rL;
    S.parR[y * 2] = cxR; S.parR[y * 2 + 1] = rR;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (x + 0.5 < cxL + rL - 0.4) { S.typ[i] = 1; S.P[i] = 1; S.cond[i] = -1; }
      else if (x + 0.5 > cxR - rR + 0.4) { S.typ[i] = 2; S.P[i] = 0; S.cond[i] = -1; }
      if (S.typ[i]) S.supPar[(y >> 1) * CW + (x >> 1)] += 0.25;
    }
  }
  // Surface sites: free cells next to a parent where a sprout can start.
  for (let y = 2; y < H - 2; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (S.typ[i]) continue;
      if (S.typ[i - 1] === 1) S.surf.push(i);
      else if (S.typ[i + 1] === 2) S.surf.push(i);
    }
  }
  // Demand centres on slow Lissajous paths, each swelling and fading at a rate of its own.
  for (let k = 0; k < ND; k++) {
    S.dmd[k] = {
      cx: [20, 44, 26, 40, 18, 46][k] + 6 * (random() - 0.5), cy: 12 + (k + 0.15 + 0.7 * random()) * (104 / ND),
      ax: 6 + 7 * random(), ay: 8 + 9 * random(),
      wx: 0.02 + 0.03 * random(), wy: 0.017 + 0.027 * random(), ws: 0.03 + 0.045 * random(),
      px: random() * TP, py: random() * TP, ps: random() * TP,
      sx: 5.5 + 3 * random(), sy: 6.5 + 3.5 * random(), a: 0,
    };
  }
  // Where each pixel reads the coarse fields.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = cl((x + 0.5) * 0.5 - 0.5, 0, CW - 1.001), w = cl((y + 0.5) * 0.5 - 0.5, 0, CH - 1.001);
      const i = floor(u), j = floor(w), p = y * W + x;
      S.pI[p] = j * CW + i; S.pFx[p] = u - i; S.pFy[p] = w - j;
    }
  }
  // A fixed mottling of the tissue ground, two scales of smooth value noise.
  for (const [cw, ch, amp] of [[17, 33, 0.65], [33, 65, 0.35]]) {
    const g = new Float32Array(cw * ch);
    for (let i = 0; i < g.length; i++) g[i] = random() * 2 - 1;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const u = x * (cw - 1) / W, w = y * (ch - 1) / H, i = floor(u), j = floor(w);
        let fu = u - i, fw = w - j;
        fu = fu * fu * (3 - 2 * fu); fw = fw * fw * (3 - 2 * fw);
        const a = g[j * cw + i], b = g[j * cw + i + 1], c = g[(j + 1) * cw + i], d = g[(j + 1) * cw + i + 1];
        S.tex[y * W + x] += amp * ((a + (b - a) * fu) * (1 - fw) + (c + (d - c) * fu) * fw);
      }
    }
  }
  params.s = S;
}

// ---------- the coarse fields: demand, oxygen, VEGF ----------

function consumption(S) {
  const T = S.T, cons = S.cons, cxs = S.cxs, cys = S.cys;
  for (let k = 0; k < ND; k++) {
    const h = S.dmd[k];
    const cx = h.cx + h.ax * sin(h.wx * T + h.px), cy = h.cy + h.ay * sin(h.wy * T + h.py);
    h.a = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(h.ws * T + h.ps), 1.2);
    for (let i = 0; i < CW; i++) {
      const dx = (2 * i + 1 - cx) / h.sx;
      cxs[k * CW + i] = exp(-0.5 * dx * dx) * h.a;
    }
    for (let j = 0; j < CH; j++) {
      const dy = (2 * j + 1 - cy) / h.sy;
      cys[k * CH + j] = exp(-0.5 * dy * dy);
    }
  }
  const dm = S.dm;
  for (let j = 0; j < CH; j++) {
    for (let i = 0; i < CW; i++) {
      let s = 0;
      for (let k = 0; k < ND; k++) s += cxs[k * CW + i] * cys[k * CH + j];
      cons[j * CW + i] = dm * (0.012 + 0.4 * min(s, 1.3));
    }
  }
}

function boxH(src, dst, R) {
  const inv = 1 / (2 * R + 1);
  for (let j = 0; j < CH; j++) {
    const row = j * CW;
    let acc = 0;
    for (let k = -R; k <= R; k++) acc += src[row + cl(k, 0, CW - 1)];
    for (let i = 0; i < CW; i++) {
      dst[row + i] = acc * inv;
      acc += src[row + min(i + R + 1, CW - 1)] - src[row + max(i - R, 0)];
    }
  }
}
function boxV(src, dst, R) {
  const inv = 1 / (2 * R + 1);
  for (let i = 0; i < CW; i++) {
    let acc = 0;
    for (let k = -R; k <= R; k++) acc += src[cl(k, 0, CH - 1) * CW + i];
    for (let j = 0; j < CH; j++) {
      dst[j * CW + i] = acc * inv;
      acc += src[min(j + R + 1, CH - 1) * CW + i] - src[max(j - R, 0) * CW + i];
    }
  }
}
function blur(S, a, R, passes) {
  const t = S.tmp2;
  for (let p = 0; p < passes; p++) {
    boxH(a, t, R);
    boxV(t, a, R);
  }
}

function fields(S, ds) {
  const { o, v, cons, sup, tmp, hy, rr, Q, list } = S;
  consumption(S);
  sup.set(S.supPar);
  for (let n = 0; n < S.nl; n++) {
    const c = list[n], rc = rr[c];
    if (rc <= 0) continue;
    sup[((c >> 7) << 5) + ((c & 63) >> 1)] += 0.25 * (1 - exp(-Q[c] / 0.003)) * sm(0.9, 1.1, rc);
  }
  // Oxygen: diffusion, supply from perfused vessels, consumption by the tissue.
  const DC = 3.0, KS = 1.5;
  const nsub = ceil(DC * ds / 0.2), h = ds / nsub;
  for (let s = 0; s < nsub; s++) {
    for (let j = 0; j < CH; j++) {
      const jm = j > 0 ? -CW : 0, jp = j < CH - 1 ? CW : 0;
      for (let i = 0; i < CW; i++) {
        const id = j * CW + i, im = i > 0 ? -1 : 0, ip = i < CW - 1 ? 1 : 0, ov = o[id];
        const lap = o[id + im] + o[id + ip] + o[id + jm] + o[id + jp] - 4 * ov;
        tmp[id] = cl(ov + h * (DC * lap + KS * sup[id] * (1 - ov) - cons[id] * ov), 0, 1);
      }
    }
    o.set(tmp);
  }
  // VEGF: made where oxygen is short and spread by a blur, twice: a narrow field that is the haze, and a wide one that
  // the tips and the sprouts read, so that a call is heard from the far parent as well.
  for (let i = 0; i < CN; i++) hy[i] = cl((0.5 - o[i]) / 0.35, 0, 1);
  const t3 = S.tmp3, vl = S.vl;
  t3.set(hy);
  blur(S, hy, 2, 3);
  blur(S, t3, 6, 3);
  const f = S.firstField ? 1 : 1 - exp(-ds / 2.5);
  S.firstField = false;
  for (let i = 0; i < CN; i++) {
    vl[i] += (hy[i] - vl[i]) * f;
    v[i] += ((0.55 * hy[i] + 1.1 * t3[i]) - v[i]) * f;
  }
  for (let j = 0; j < CH; j++) {
    for (let i = 0; i < CW; i++) {
      const id = j * CW + i;
      const i0 = i > 0 ? id - 1 : id, i1 = i < CW - 1 ? id + 1 : id, j0 = j > 0 ? id - CW : id, j1 = j < CH - 1 ? id + CW : id;
      const sx = (i < CW - 1 ? 1 : 0) + (i > 0 ? 1 : 0), sy = (j < CH - 1 ? 1 : 0) + (j > 0 ? 1 : 0);
      S.gvx[id] = (v[i1] - v[i0]) / sx;
      S.gvy[id] = (v[j1] - v[j0]) / sy;
      S.lgx[id] = (vl[i1] - vl[i0]) / sx;
      S.lgy[id] = (vl[j1] - vl[j0]) / sy;
    }
  }
  // The demand a branch has to answer to, wide: a vessel is kept where tissue within about 15 LED is hungry.
  const dw = S.dw;
  dw.set(cons);
  blur(S, dw, 3, 2);
}

function sampleV(S, x, y) {
  const u = cl(x * 0.5 - 0.5, 0, CW - 1.001), w = cl(y * 0.5 - 0.5, 0, CH - 1.001);
  const i = u | 0, j = w | 0, fu = u - i, fw = w - j, a = j * CW + i, b = a + CW;
  const w00 = (1 - fu) * (1 - fw), w10 = fu * (1 - fw), w01 = (1 - fu) * fw, w11 = fu * fw;
  const v = S.v, gx = S.gvx, gy = S.gvy;
  S.sv = v[a] * w00 + v[a + 1] * w10 + v[b] * w01 + v[b + 1] * w11;
  S.sgx = (gx[a] * w00 + gx[a + 1] * w10 + gx[b] * w01 + gx[b + 1] * w11) * 0.5;
  S.sgy = (gy[a] * w00 + gy[a + 1] * w10 + gy[b] * w01 + gy[b + 1] * w11) * 0.5;
  const vl = S.vl, lx = S.lgx, ly = S.lgy;
  S.sl = vl[a] * w00 + vl[a + 1] * w10 + vl[b] * w01 + vl[b + 1] * w11;
  const lgx = (lx[a] * w00 + lx[a + 1] * w10 + lx[b] * w01 + lx[b + 1] * w11) * 0.5, lgy = (ly[a] * w00 + ly[a + 1] * w10 + ly[b] * w01 + ly[b + 1] * w11) * 0.5;
  S.slg = sqrt(lgx * lgx + lgy * lgy) / (S.sl + 0.05);
}

// ---------- the vessel raster, the tips ----------

function lay(S, c, sidv, p0, fx, fy, bp) {
  if (S.nl >= LISTCAP) return false;
  S.bpath[c] = bp || 0;
  S.cxp[c] = fx === undefined ? (c & 63) + 0.5 : fx;
  S.cyp[c] = fy === undefined ? (c >> 6) + 0.5 : fy;
  S.rr[c] = R0; S.sid[c] = sidv; S.P[c] = p0; S.Q[c] = 0; S.cond[c] = R0 * R0 * R0;
  S.list[S.nl++] = c;
  return true;
}

function newTip(S, x, y, ang, par, root, side) {
  let s = S.nextSid;
  for (let k = 0; k < 65535; k++) {
    s = (s % 65535) + 1;
    if (S.live[s] === 0) break;
  }
  S.nextSid = s;
  S.parentOf[s] = par;
  for (let q = s, g = 0; q && g < 60; q = S.parentOf[q], g++) S.live[q]++;
  const t = { x, y, ang, w: 0, sid: s, root: root || s, side: side || 1, age: 0, low: 0, nb: 3, cell: -1, ox: x, oy: y, ox0: x, oy0: y, host: 0, arr: 0, path: 0, ph: random() * TP };
  S.tips.push(t);
  S.origins.push({ x, y, t: 0 });
  return t;
}

function killTip(S, t) {
  for (let q = t.sid, g = 0; q && g < 60; q = S.parentOf[q], g++) if (S.live[q] > 0) S.live[q]--;
}

// Lay the cells of a straight line between two cells so that the vessel is one piece.
function bridge(S, c0, c1, sidv) {
  let x = c0 & 63, y = c0 >> 6;
  const x1 = c1 & 63, y1 = c1 >> 6;
  for (let g = 0; g < 12 && (x !== x1 || y !== y1); g++) {
    x += x1 > x ? 1 : x1 < x ? -1 : 0;
    y += y1 > y ? 1 : y1 < y ? -1 : 0;
    const c = y * W + x;
    if (S.rr[c] === 0 && S.typ[c] === 0) lay(S, c, sidv, S.P[c0]);
  }
}

// A tip steps into cell ci. Returns true when it has fused with another vessel.
function enter(S, t, ci) {
  const { rr, typ, sid } = S;
  const x = ci & 63, y = ci >> 6;
  const far = (nx, ny) => {
    const dx = nx + 0.5 - t.ox, dy = ny + 0.5 - t.oy, d2 = dx * dx + dy * dy;
    if (d2 <= 30) return false;
    // a lateral sprout does not fuse back into the vessel it grew from, near its root
    if (t.host && sid[ny * W + nx] === t.host && (nx + 0.5 - t.ox0) * (nx + 0.5 - t.ox0) + (ny + 0.5 - t.oy0) * (ny + 0.5 - t.oy0) < 169) return false;
    return true;
  };
  let hit = false;
  if (rr[ci] === 0 && typ[ci] === 0) {
    const pp = t.cell >= 0 ? S.P[t.cell] : 0.5;
    if (!lay(S, ci, t.sid, pp, t.x, t.y, t.path)) return true;
  } else if (rr[ci] > 0 && sid[ci] !== t.sid && far(x, y)) hit = true;
  for (let d = 0; d < 8 && !hit; d++) {
    const m = ci + NB[d];
    if (typ[m] > 0 || (rr[m] > 0 && sid[m] !== t.sid)) {
      if (far(x + NDX[d], y + NDY[d])) hit = true;
    } else if (rr[m] > 0 && t.path - S.bpath[m] > 12) hit = true; // back on its own old trail: a ring closes and the tip stops
  }
  t.cell = ci;
  return hit;
}

function moveTips(S, dt) {
  const tips = S.tips, dn = S.dn, st = S.stats;
  for (let a = tips.length - 1; a >= 0; a--) {
    const t = tips[a];
    t.age += dt;
    t.nb -= dt;
    sampleV(S, t.x, t.y);
    const v = S.sv, gx = S.sgx, gy = S.sgy;
    const gl = sqrt(gx * gx + gy * gy) + 1e-9, gm = gl / (v + 0.05);
    const gs = sm(0.004, 0.04, gm);
    let sx = (gx / gl) * gs, sy = (gy / gl) * gs;
    let near = 1e9, loser = false, joined = null, seek = false;
    for (let b = 0; b < tips.length; b++) {
      const u = tips[b];
      if (u === t) continue;
      const ddx = t.x - u.x, ddy = t.y - u.y, d2 = ddx * ddx + ddy * ddy;
      if (d2 < near) near = d2;
      if (u.side !== t.side && d2 < dn * dn && d2 > 0.01) {
        // a tip from the other parent is answered, not inhibited
        const d = sqrt(d2);
        sx -= (ddx / d) * 0.7 * (1 - d / dn);
        sy -= (ddy / d) * 0.7 * (1 - d / dn);
        if (d2 < 7 && t.age > 1.5 && u.age > 1.5) joined = u;
      }
      if (u.side !== t.side && t.arr > 0.8 && u.arr > 0.8 && d2 < 2300 && d2 > 0.01) {
        // two tips waiting at the call from opposite parents seek each other
        const d = sqrt(d2);
        seek = true;
        sx -= (ddx / d) * 1.8;
        sy -= (ddy / d) * 1.8;
        if (d2 < 7 && t.age > 1.5 && u.age > 1.5) joined = u;
      }
      if (u.side === t.side && d2 < dn * dn && d2 > 0.01) {
        const d = sqrt(d2), k = (1 - d / dn) * (u.root === t.root ? 0.5 : 1.3);
        sx += (ddx / d) * k;
        sy += (ddy / d) * k;
        if (d < 0.45 * dn && u.root !== t.root && t.age > 2.5 && u.age > 2.5 && t.age < u.age) loser = true;
      }
    }
    sx += (t.side === 1 ? 0.15 : -0.15);
    // sight: a perfused vessel just ahead draws the tip in
    {
      const px = t.x | 0, py = t.y | 0, ca = cos(t.ang), sa = sin(t.ang);
      let best = 1e9, bx = 0, by = 0;
      for (let yy = max(1, py - 5); yy <= min(H - 2, py + 5); yy++) {
        for (let xx = max(0, px - 5); xx <= min(W - 1, px + 5); xx++) {
          const c = yy * W + xx;
          const ty = S.typ[c];
          if (!(ty > 0 ? ty !== t.side : (S.rr[c] > 0.95 && S.Q[c] > 0.0008 && S.sid[c] !== t.sid))) continue;
          const dx = xx + 0.5 - t.x, dy = yy + 0.5 - t.y, d2 = dx * dx + dy * dy;
          if (d2 > 30 || d2 >= best || dx * ca + dy * sa < 0.2 * sqrt(d2)) continue;
          const ox = xx + 0.5 - t.ox, oy = yy + 0.5 - t.oy;
          if (ox * ox + oy * oy < 30) continue;
          if (t.host && S.sid[c] === t.host && (xx + 0.5 - t.ox0) * (xx + 0.5 - t.ox0) + (yy + 0.5 - t.oy0) * (yy + 0.5 - t.oy0) < 169) continue;
          best = d2; bx = dx; by = dy;
        }
      }
      if (best < 1e9) {
        const d = sqrt(best);
        sx += (bx / d) * 1.6;
        sy += (by / d) * 1.6;
      }
    }
    near = sqrt(near);
    if (t.y < 9) sy += ((9 - t.y) / 9) * 1.4;
    else if (t.y > H - 9) sy -= ((t.y - (H - 9)) / 9) * 1.4;
    sx += cos(t.ang) * 0.35;
    sy += sin(t.ang) * 0.35;
    const mag = sqrt(sx * sx + sy * sy);
    const inCall = sm(0.2, 0.4, S.sl);
    let sp = (2.2 + 4.8 * sm(0.04, 0.35, v)) * (1 - inCall + inCall * max(0.03, sm(0.015, 0.1, S.slg)));
    if (seek && sp < 2.6) sp = 2.6;
    // Heading: toward the wish, a slow undulation of its own, and noise; the bend per LED is capped so a tip cannot spiral.
    let dang = t.w * dt;
    if (mag > 1e-4) {
      let da = atan2(sy, sx) - t.ang;
      da = da - TP * floor((da + PI) / TP);
      dang += cl(da * 1.2 * min(1, mag), -1.3 * dt, 1.3 * dt);
    }
    t.w += -t.w * dt / 2.0 + (random() - 0.5) * 2.1 * sqrt(dt);
    t.path += sp * dt;
    dang += 0.16 * sin(0.26 * t.path + t.ph) * sp * dt;
    const cap = 0.2 * sp * dt;
    t.ang += cl(dang, -cap, cap);
    if (S.slg < 0.03 && S.sl > 0.3) t.arr += dt;
    else t.arr = max(0, t.arr - dt);
    t.x += cos(t.ang) * sp * dt;
    t.y += sin(t.ang) * sp * dt;
    if (v < 0.05) t.low += dt;
    else t.low = max(0, t.low - dt);
    if (joined && joined.cell >= 0 && t.cell >= 0) {
      bridge(S, t.cell, joined.cell, t.sid);
      killTip(S, joined);
      const bi = tips.indexOf(joined);
      tips[bi] = tips[tips.length - 1];
      tips.pop();
      st.fuses++;
      killTip(S, t);
      const ai = tips.indexOf(t);
      tips[ai] = tips[tips.length - 1];
      tips.pop();
      a = min(a, tips.length);
      continue;
    }
    let dead = loser || t.low > 3 || t.arr > 6 || t.age > 50 || t.x < 1.2 || t.x > W - 1.2 || t.y < 1.2 || t.y > H - 1.2;
    if (dead) st.retired++;
    if (!dead) {
      const ci = (t.y | 0) * W + (t.x | 0);
      if (ci !== t.cell && enter(S, t, ci)) {
        dead = true;
        st.fuses++;
      }
    }
    if (dead) {
      killTip(S, t);
      tips[a] = tips[tips.length - 1];
      tips.pop();
      continue;
    }
    // Branching: only where no other tip stands within the Notch distance.
    if (t.age > 3 && t.nb <= 0 && tips.length < 24 && near > 0.65 * dn && S.cover < 1.1 * S.capT) {
      if (random() < 0.1 * dt * sm(0.12, 0.45, v)) {
        const sgn = random() < 0.5 ? -1 : 1, off = 0.6 + 0.25 * random();
        const c = newTip(S, t.x, t.y, t.ang + sgn * off, t.sid, t.root, t.side);
        c.cell = t.cell;
        t.ang -= sgn * 0.3;
        t.nb = 6;
        c.nb = 8;
        t.ox = t.x; t.oy = t.y; c.ox = t.x; c.oy = t.y;
        st.branches++;
      }
    }
  }
}

function sprout(S, ds) {
  const tips = S.tips, rr = S.rr, typ = S.typ, dn = S.dn;
  if (tips.length >= 22) return;
  const gate = cl((1.15 * S.capT - S.cover) / (0.6 * S.capT), 0.05, 1);
  const rate = 0.14 * ds * gate;
  const o = S.origins;
  for (let k = o.length - 1; k >= 0; k--) {
    o[k].t += ds;
    if (o[k].t > 18) { o[k] = o[o.length - 1]; o.pop(); }
  }
  const tryAt = (c, parent) => {
    const x = (c & 63) + 0.5, y = (c >> 6) + 0.5;
    const ci = ((c >> 7) << 5) + ((c & 63) >> 1);
    const vv = S.v[ci];
    if (vv < 0.03 || random() > rate * sm(0.02, 0.2, vv) * 2.2) return;
    for (let b = 0; b < tips.length; b++) {
      const dx = tips[b].x - x, dy = tips[b].y - y;
      if (dx * dx + dy * dy < dn * dn) return;
    }
    for (let b = 0; b < o.length; b++) {
      const dx = o[b].x - x, dy = o[b].y - y;
      if (dx * dx + dy * dy < 0.49 * dn * dn) return;
    }
    // no other vessel within the Notch reach of the site (the sprout's own host does not count)
    {
      const rho = max(3.2, 0.42 * dn), hs = S.sid[c], cx = c & 63, cy = c >> 6, ri = ceil(rho);
      for (let yy = max(1, cy - ri); yy <= min(H - 2, cy + ri); yy++) {
        for (let xx = max(0, cx - ri); xx <= min(W - 1, cx + ri); xx++) {
          const m = yy * W + xx;
          if (rr[m] > 0 && !(hs && S.sid[m] === hs) && (xx - cx) * (xx - cx) + (yy - cy) * (yy - cy) < rho * rho) return;
        }
      }
    }
    sampleV(S, x, y);
    let ang;
    if (parent) {
      const gl = sqrt(S.sgx * S.sgx + S.sgy * S.sgy);
      const dir = parent === 1 ? 1 : -1;
      if (gl < 1e-5 || S.sgx * dir <= 0.2 * gl) return;
      ang = atan2(S.sgy / gl * 0.7, dir * 0.45 + S.sgx / gl * 0.8) + (random() - 0.5) * 0.5;
      const ax = floor(x + cos(ang) * 4), ay = floor(y + sin(ang) * 4);
      if (ay < 2 || ay > H - 3 || rr[ay * W + ax] > 0 || typ[ay * W + ax] > 0) return;
    } else {
      const gl = sqrt(S.sgx * S.sgx + S.sgy * S.sgy);
      if (gl < 1e-5) return;
      // the host's local direction from the cells around the site, then the side the call is on
      const cx = c & 63, cy = c >> 6;
      let sxx = 0, sxy = 0, syy = 0, n = 0;
      for (let yy = max(1, cy - 4); yy <= min(H - 2, cy + 4); yy++) {
        for (let xx = max(0, cx - 4); xx <= min(W - 1, cx + 4); xx++) {
          if (rr[yy * W + xx] <= 0 && typ[yy * W + xx] === 0) continue;
          const dx = xx - cx, dy = yy - cy;
          sxx += dx * dx; sxy += dx * dy; syy += dy * dy; n++;
        }
      }
      const phi = 0.5 * atan2(2 * sxy, sxx - syy);
      let nx = -sin(phi), ny = cos(phi);
      if (nx * S.sgx + ny * S.sgy < 0) { nx = -nx; ny = -ny; }
      const gx = S.sgx / gl, gy = S.sgy / gl;
      ang = atan2(ny * 0.8 + gy * 0.5, nx * 0.8 + gx * 0.5) + (random() - 0.5) * 0.4;
      const ax = floor(x + cos(ang) * 3.4), ay = floor(y + sin(ang) * 3.4), ax2 = floor(x + cos(ang) * 6), ay2 = floor(y + sin(ang) * 6);
      if (ax < 2 || ax > W - 3 || ay < 2 || ay > H - 3 || ax2 < 2 || ax2 > W - 3 || ay2 < 2 || ay2 > H - 3) return;
      if (rr[ay * W + ax] > 0 || typ[ay * W + ax] > 0 || rr[ay2 * W + ax2] > 0 || typ[ay2 * W + ax2] > 0) return;
    }
    const t = newTip(S, x, y, ang, 0, 0, parent ? parent : S.P[c] > 0.5 ? 1 : 2);
    if (parent) {
      if (!lay(S, c, t.sid, parent === 1 ? 1 : 0)) { killTip(S, t); tips.pop(); return; }
      t.cell = c;
    } else { t.cell = c; t.host = S.sid[c]; }
    S.stats.sprouts++;
    if (!parent) S.stats.lat = (S.stats.lat || 0) + 1;
  };
  const surf = S.surf;
  for (let n = 0; n < surf.length; n++) {
    const c = surf[n];
    if (rr[c] > 0) continue;
    tryAt(c, typ[c - 1] === 1 ? 1 : 2);
    if (tips.length >= 22) return;
  }
  for (let n = 0; n < S.nl; n++) {
    const c = S.list[n];
    if (rr[c] < 0.95 || S.Q[c] < 0.0008) continue;
    tryAt(c, 0);
    if (tips.length >= 22) return;
  }
}

// ---------- flow ----------

function pressure(S, sweeps) {
  const { list, cond, P, Q } = S;
  const n = S.nl;
  for (let s = 0; s < sweeps; s++) {
    const fwd = (s & 1) === 0;
    for (let q = 0; q < n; q++) {
      const c = list[fwd ? q : n - 1 - q];
      const gc = cond[c];
      if (gc <= 0) continue;
      let sg = 0, sp = 0;
      for (let d = 0; d < 8; d++) {
        const m = c + NB[d], gm = cond[m];
        if (gm > 0) {
          const g = NWT[d] * 2 * gc * gm / (gc + gm);
          sg += g; sp += g * P[m];
        } else if (gm < 0) {
          const g = NWT[d] * gc;
          sg += g; sp += g * P[m];
        }
      }
      if (sg > 0) P[c] += 1.75 * (sp / sg - P[c]);
    }
  }
  for (let q = 0; q < n; q++) {
    const c = list[q];
    const gc = cond[c];
    if (gc <= 0) { Q[c] = 0; continue; }
    let f = 0;
    for (let d = 0; d < 8; d++) {
      const m = c + NB[d], gm = cond[m];
      if (gm > 0) f += abs(NWT[d] * 2 * gc * gm / (gc + gm) * (P[c] - P[m]));
      else if (gm < 0) f += abs(NWT[d] * gc * (P[c] - P[m]));
    }
    Q[c] = 0.5 * f;
  }
  // The solver is not fully relaxed, so the flow of neighbouring cells can differ a little; each cell takes the mean of its neighbourhood.
  const Qt = S.Qt, rr = S.rr;
  for (let q = 0; q < n; q++) {
    const c = list[q];
    let sum = 2 * Q[c], w = 2;
    for (let d = 0; d < 8; d++) {
      const m = c + NB[d];
      if (rr[m] > 0) { sum += Q[m]; w += 1; }
    }
    Qt[c] = sum / w;
  }
  for (let q = 0; q < n; q++) Q[list[q]] = Qt[list[q]];
}

function remodel(S, ds) {
  const { list, rr, Q, cond, sid, live, dw, score, hist } = S;
  let sq = 0, nq = 0;
  for (let q = 0; q < S.nl; q++) {
    const c = list[q];
    if (rr[c] > 0 && Q[c] > 5e-4) { sq += Q[c]; nq++; }
  }
  if (nq > 3) S.qm += (max(0.006, sq / nq) - S.qm) * 0.3;
  const qm = S.qm;
  const dnorm = 1 / (0.13 * sqrt(S.dm));
  // The score of a vessel is its share of the flow, weighted by how much the tissue near it is calling.
  hist.fill(0);
  let coverP = 0;
  for (let q = 0; q < S.nl; q++) {
    const c = list[q];
    if (rr[c] <= 0) continue;
    const ci = ((c >> 7) << 5) + ((c & 63) >> 1);
    const dn = min(1.5, dw[ci] * dnorm);
    const sc = (Q[c] / qm) * (0.3 + 1.0 * sm(0.12, 0.9, dn));
    score[c] = sc;
    if (Q[c] > 5e-4 && live[sid[c]] === 0) {
      hist[min(47, (sc * 8) | 0)] += 2 * max(rr[c], 1);
      coverP += 2 * max(rr[c], 1);
    }
  }
  // The perfused net has a budget. When it is over, the lowest scores are the ones that go.
  let thRaw = 0.08;
  if (coverP > S.cap) {
    let acc = 0;
    for (let b = 47; b >= 0; b--) {
      acc += hist[b];
      if (acc >= S.cap) { thRaw = b / 8 + 0.125; break; }
    }
  }
  S.th += (thRaw - S.th) * (1 - exp(-ds / 5));
  const th = S.th;
  const overP = max(0, coverP / S.cap - 1);
  const kg = 0.1 * ds * (1 - min(1, overP * 2)), kd = 0.02 * S.prune * ds * (1 + 2 * overP);
  let nl = 0, cover = 0;
  for (let q = 0; q < S.nl; q++) {
    const c = list[q];
    let r = rr[c];
    if (r <= 0) continue;
    let rt = 0.8 + 1.1 * sm(th, th + 1.4, score[c]);
    const prot = live[sid[c]] > 0;
    if (prot && rt < R0) rt = R0;
    if (rt > r) r = min(rt, r + kg);
    else r = max(rt, r - kd);
    if (r < 0.9 && !prot) {
      rr[c] = 0; cond[c] = 0; S.sid[c] = 0; S.P[c] = 0; Q[c] = 0;
      continue;
    }
    rr[c] = r;
    cond[c] = r * r * r;
    list[nl++] = c;
    cover += 2 * max(r, 1);
  }
  S.nl = nl;
  S.cover = cover;
  // inlets: skeleton cells that touch the arterial parent
  const inl = S.inlets;
  inl.length = 0;
  for (let q = 0; q < nl; q++) {
    const c = list[q];
    for (let d = 0; d < 8; d++) if (S.typ[c + NB[d]] === 1) { inl.push(c); break; }
  }
}

// ---------- blood packets ----------

function pickNext(S, p) {
  const { rr, typ, P, cond } = S, c = p.c, wt = S.wt;
  let tot = 0;
  for (let d = 0; d < 8; d++) {
    const m = c + NB[d];
    wt[d] = 0;
    if (typ[m] === 1) continue;
    if (rr[m] > 0 || typ[m] === 2) {
      const dp = P[c] - P[m];
      if (dp > 1e-5) {
        const g = NWT[d] * (typ[m] === 2 ? cond[c] : 2 * cond[c] * cond[m] / (cond[c] + cond[m]));
        wt[d] = g * dp;
        tot += wt[d];
      }
    }
  }
  if (tot <= 0) return false;
  let r = random() * tot;
  for (let d = 0; d < 8; d++) {
    r -= wt[d];
    if (r <= 0 && wt[d] > 0) { p.n = c + NB[d]; p.len = 1 / NWT[d]; p.s = 0; return true; }
  }
  for (let d = 7; d >= 0; d--) if (wt[d] > 0) { p.n = c + NB[d]; p.len = 1 / NWT[d]; p.s = 0; return true; }
  return false;
}

function stepParts(S, dt) {
  const parts = S.parts, rr = S.rr, Q = S.Q, typ = S.typ;
  for (let a = parts.length - 1; a >= 0; a--) {
    const p = parts[a];
    p.age += dt;
    let kill = false;
    if (p.dy > 0) { p.dy += dt; if (p.dy > 0.6) kill = true; }
    else {
      if (p.n < 0 && !pickNext(S, p)) p.dy = 0.001;
      if (p.n >= 0) {
        if (rr[p.c] <= 0) p.dy = 0.001;
        const qn = Q[p.c] / S.qm;
        const sp = 3.2 + 4.5 * sm(0.05, 1.3, qn);
        p.s += sp * dt / p.len;
        if (typ[p.n] === 2 && p.s > 0.4) p.dy = 0.001;
        if (p.s >= 1) {
          p.c = p.n;
          p.n = -1;
          if (typ[p.c] === 2) p.dy = 0.001;
          else if (!pickNext(S, p)) p.dy = 0.001;
        }
      }
    }
    if (kill || p.age > 60) { parts[a] = parts[parts.length - 1]; parts.pop(); }
  }
}

function stepParents(S, dt) {
  const pp = S.pp;
  for (let a = pp.length - 1; a >= 0; a--) {
    const q = pp[a];
    q.y += q.v * dt;
    q.age += dt;
    if (q.y < -3 || q.y > H + 3) { pp[a] = pp[pp.length - 1]; pp.pop(); }
  }
  // the artery runs down the left edge, the vein back up the right
  if (random() < 0.4 * dt) pp.push({ side: 1, y: -2.5, v: 4 + 3 * random(), age: 0 });
  if (random() < 0.4 * dt) pp.push({ side: 2, y: H + 2.5, v: -(4 + 3 * random()), age: 0 });
}

function spawnParts(S, ds) {
  const inl = S.inlets, Q = S.Q;
  if (!inl.length || S.parts.length >= PMAX) return;
  let tot = 0;
  for (let k = 0; k < inl.length; k++) tot += Q[inl[k]];
  if (tot <= 0) return;
  const n = 2.0 * ds * min(1, tot / (S.qm * 3));
  let m = floor(n) + (random() < n - floor(n) ? 1 : 0);
  while (m-- > 0) {
    let r = random() * tot, pick = inl[0];
    for (let k = 0; k < inl.length; k++) {
      r -= Q[inl[k]];
      if (r <= 0) { pick = inl[k]; break; }
    }
    S.parts.push({ c: pick, n: -1, s: 0, len: 1, age: 0, dy: 0 });
  }
}

// ---------- one step of the model ----------

function advance(S, dt) {
  S.T += dt * S.wander;
  S.clock += dt;
  moveTips(S, dt);
  stepParts(S, dt);
  stepParents(S, dt);
  S.accF += dt;
  S.accR += dt;
  const ph = S.phase;
  S.phase = (ph + 1) % 3;
  if (ph === 0) {
    fields(S, S.accF);
    S.accF = 0;
  } else if (ph === 1) {
    pressure(S, 6);
  } else {
    remodel(S, S.accR);
    sprout(S, S.accR);
    spawnParts(S, S.accR);
    S.accR = 0;
  }
}

// ---------- drawing ----------

function palette(S) {
  const c = S.c, off = S.hue;
  for (let i = 0; i < 32; i++) {
    const u = i / 31;
    hsv(0.585 - 0.055 * u + off, 0.88 - 0.2 * u, 0.2 + 0.24 * u, c);
    S.lutG.set(c, i * 3);
    hsv(0.83 + off - 0.02 * u, 0.72 - 0.1 * u, 0.28 + 0.42 * u, c);
    S.lutH.set(c, i * 3);
  }
  for (let p = 0; p < 8; p++) {
    const pr = p / 7;
    for (let i = 0; i < 64; i++) {
      const t = i / 63;
      hsv(0.955 + 0.09 * t - 0.04 * (1 - pr) + off, 0.8 - 0.3 * pow(t, 1.6), 0.7 + 0.3 * pow(t, 0.7), c);
      S.lutV.set(c, (p * 64 + i) * 3);
    }
  }
  hsv(0.935 + off, 0.3, 1, S.tipCol);
  hsv(0.075 + off, 0.3, 1, S.pkCol);
}

function stamp(S, x, y, r, a, tone, pr, core) {
  const x0 = max(0, floor(x - r - 0.6)), x1 = min(W - 1, floor(x + r + 0.6));
  const y0 = max(0, floor(y - r - 0.6)), y1 = min(H - 1, floor(y + r + 0.6));
  const { cov, tone: tn, pres, core: cr } = S;
  const rc = r * 0.55;
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy + 0.5 - y;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x;
      const dd = sqrt(dx * dx + dy * dy);
      let c = r + 0.5 - dd;
      if (c <= 0) continue;
      if (c > 1) c = 1;
      const i = yy * W + xx, v = c * c * (3 - 2 * c) * a;
      if (v > cov[i]) {
        cov[i] = v; tn[i] = tone; pres[i] = pr;
      }
      if (core > 0) {
        let k = rc + 0.5 - dd;
        if (k > 0) {
          if (k > 1) k = 1;
          k = k * k * (3 - 2 * k) * core;
          if (k > cr[i]) cr[i] = k;
        }
      }
    }
  }
}

function blob(arr, x, y, r, k) {
  const x0 = max(0, floor(x - r)), x1 = min(W - 1, floor(x + r));
  const y0 = max(0, floor(y - r)), y1 = min(H - 1, floor(y + r));
  const inv = 1 / (r * r);
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy + 0.5 - y;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x;
      const q = (dx * dx + dy * dy) * inv;
      if (q >= 1) continue;
      const f = 1 - q;
      arr[yy * W + xx] += k * f * f;
    }
  }
}

function render(S) {
  const { cov, tone, pres, core, glow, pk, rr, Q, P, list, out, o } = S, v = S.vl;
  cov.fill(0); tone.fill(0); pres.fill(0); core.fill(0); glow.fill(0); pk.fill(0);
  const qm = S.qm;
  // the parent vessels
  for (let y = 0; y < H; y++) {
    const cxL = S.parL[y * 2], rL = S.parL[y * 2 + 1], cxR = S.parR[y * 2], rR = S.parR[y * 2 + 1];
    for (let x = 0; x < W; x++) {
      const i = y * W + x, px = x + 0.5;
      const cL = cl(rL + 0.5 - abs(px - cxL), 0, 1), cR = cl(rR + 0.5 - abs(px - cxR), 0, 1);
      if (cL > 0) {
        cov[i] = cL * cL * (3 - 2 * cL); tone[i] = 1; pres[i] = 1;
        core[i] = 0.9 * cl(1 - abs(px - cxL) / (rL * 0.55), 0, 1);
      } else if (cR > 0) {
        cov[i] = cR * cR * (3 - 2 * cR); tone[i] = 0.85; pres[i] = 0;
        core[i] = 0.9 * cl(1 - abs(px - cxR) / (rR * 0.55), 0, 1);
      }
    }
  }
  for (let q = 0; q < S.nl; q++) {
    const c = list[q], r = rr[c];
    if (r <= 0) continue;
    const a = sm(0.9, 1.1, r);
    if (a <= 0.01) continue;
    const tn = sm(0.04, 2.0, Q[c] / qm);
    stamp(S, S.cxp[c], S.cyp[c], max(r, 1), a, tn, cl(P[c], 0, 1), cl((r - 1.05) / 0.9, 0, 1) * a);
  }
  const parts = S.parts;
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k];
    if (p.n < 0 || S.rr[p.c] <= 0 && S.typ[p.c] === 0) continue;
    const cx = (p.c & 63) + 0.5, cy = (p.c >> 6) + 0.5, nx = (p.n & 63) + 0.5, ny = (p.n >> 6) + 0.5;
    const a = min(1, p.age / 0.6) * (p.dy > 0 ? max(0, 1 - p.dy / 0.6) : 1) * (0.5 + 0.5 * sm(0.05, 1.0, Q[p.c] / qm));
    blob(pk, cx + (nx - cx) * p.s, cy + (ny - cy) * p.s, 2.1, 0.8 * a);
  }
  for (let k = 0; k < S.pp.length; k++) {
    const q = S.pp[k], yi = cl(q.y | 0, 0, H - 1);
    const cx = q.side === 1 ? S.parL[yi * 2] : S.parR[yi * 2];
    blob(pk, cx, q.y, 2.6, 0.4 * min(1, q.age / 0.5));
  }
  for (let k = 0; k < S.tips.length; k++) {
    const t = S.tips[k];
    const a = sm(0, 1.2, t.age);
    blob(glow, t.x, t.y, 5.2, 0.36 * a);
    blob(glow, t.x, t.y, 2.3, 0.75 * a);
  }
  const lutG = S.lutG, lutH = S.lutH, lutV = S.lutV, pI = S.pI, pFx = S.pFx, pFy = S.pFy;
  const tc = S.tipCol, kc = S.pkCol;
  for (let p = 0; p < N; p++) {
    const b = pI[p], fx = pFx[p], fy = pFy[p];
    const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
    const ov = o[b] * w00 + o[b + 1] * w10 + o[b + CW] * w01 + o[b + CW + 1] * w11;
    const vv = v[b] * w00 + v[b + 1] * w10 + v[b + CW] * w01 + v[b + CW + 1] * w11;
    const gi = ((cl(ov, 0, 1) * 31) | 0) * 3;
    const hz = sm(0.03, 0.75, vv), hi = ((hz * 31) | 0) * 3, hm = hz * 0.82;
    const tx = 1 + 0.13 * S.tex[p];
    let r = (lutG[gi] + (lutH[hi] - lutG[gi]) * hm) * tx;
    let g = (lutG[gi + 1] + (lutH[hi + 1] - lutG[gi + 1]) * hm) * tx;
    let bl = (lutG[gi + 2] + (lutH[hi + 2] - lutG[gi + 2]) * hm) * tx;
    const a = cov[p];
    if (a > 0) {
      const vi = ((((pres[p] * 7 + 0.5) | 0) * 64) + ((tone[p] * 63) | 0)) * 3, cb = 1 + 0.12 * core[p];
      r = r * (1 - a) + lutV[vi] * cb * a;
      g = g * (1 - a) + lutV[vi + 1] * cb * a;
      bl = bl * (1 - a) + lutV[vi + 2] * cb * a;
    }
    const gl = glow[p], pc = pk[p];
    if (gl > 0) { r += gl * tc[0]; g += gl * tc[1]; bl += gl * tc[2]; }
    if (pc > 0) { r += pc * kc[0] * a; g += pc * kc[1] * a; bl += pc * kc[2] * a; }
    const o3 = p * 3;
    out[o3] = r > 1 ? 255 : (r * 255) | 0;
    out[o3 + 1] = g > 1 ? 255 : (g * 255) | 0;
    out[o3 + 2] = bl > 1 ? 255 : (bl * 255) | 0;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  S.dm = cl(k[1], 1.5, 4) / 2;
  S.dn = 11.5 * pow(1.9, cl(k[2], -1, 1));
  const kk = cl(k[3], -1, 1);
  S.prune = pow(2.3, kk);
  S.wander = pow(1.7, kk);
  if (!S.warm) {
    S.warm = true;
    for (let n = 0; n < 500; n++) advance(S, 0.1);
  }
  advance(S, cl(dt || 0, 0, 0.1));
  const st = S.stats;
  st.cells = S.nl; st.tips = S.tips.length; st.cover = S.cover; st.parts = S.parts.length;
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
      display.setPixel(x, y, out[o] | 0, out[o + 1] | 0, out[o + 2] | 0);
    }
  }
}

