(function (root) {
  'use strict';

  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  function toSmoothRgb(image) {
    const { data, width: w, height: h } = image;
    const src = new Float32Array(w * h * 3);
    for (let i = 0, n = w * h; i < n; i++) {
      const a = data[i * 4 + 3] / 255;
      for (let k = 0; k < 3; k++) src[i * 3 + k] = data[i * 4 + k] * a + 255 * (1 - a);
    }
    const tmp = new Float32Array(src.length);
    const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3, l = x ? -3 : 0, r = x < w - 1 ? 3 : 0;
      for (let k = 0; k < 3; k++) tmp[i + k] = (src[i + l + k] + 4 * src[i + k] + src[i + r + k]) / 6;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3, u = y ? -3 * w : 0, d = y < h - 1 ? 3 * w : 0;
      for (let k = 0; k < 3; k++) out[i + k] = (tmp[i + u + k] + 4 * tmp[i + k] + tmp[i + d + k]) / 6;
    }
    return out;
  }

  function gradients(rgb, w, h) {
    const central = new Float32Array(w * h), oneSided = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x, i = p * 3;
      const l = x ? -3 : 0, r = x < w - 1 ? 3 : 0, u = y ? -3 * w : 0, d = y < h - 1 ? 3 * w : 0;
      let c = 0, o = 0;
      for (let k = 0; k < 3; k++) {
        const v = rgb[i + k], L = rgb[i + l + k], R = rgb[i + r + k], U = rgb[i + u + k], D = rgb[i + d + k];
        c = Math.max(c, Math.abs(L - R), Math.abs(U - D));
        o = Math.max(o, Math.abs(v - L), Math.abs(v - R), Math.abs(v - U), Math.abs(v - D));
      }
      central[p] = c; oneSided[p] = o;
    }
    return { central, oneSided };
  }

  function findPalette(rgb, grad, colorCount) {
    const n = grad.central.length;
    const attempt = (oneSidedLimit, minShare) => {
      const count = new Uint32Array(32768), sum = new Float64Array(32768 * 3);
      let total = 0;
      for (let p = 0; p < n; p++) {
        if (grad.central[p] > 12 || grad.oneSided[p] > oneSidedLimit) continue;
        const r = rgb[p * 3], g = rgb[p * 3 + 1], b = rgb[p * 3 + 2];
        const bin = (r >> 3) << 10 | (g >> 3) << 5 | (b >> 3);
        count[bin]++; total++;
        sum[bin * 3] += r; sum[bin * 3 + 1] += g; sum[bin * 3 + 2] += b;
      }
      const bins = [];
      for (let b = 0; b < 32768; b++) if (count[b]) bins.push(b);
      bins.sort((a, b) => count[b] - count[a]);
      const mergeDistance = colorCount ? 24 : 48;
      const clusters = [];
      for (const b of bins) {
        const c = [0, 1, 2].map(k => sum[b * 3 + k] / count[b]);
        let best = null, bestD = mergeDistance;
        for (const cl of clusters) {
          const d = Math.hypot(c[0] - cl.seed[0], c[1] - cl.seed[1], c[2] - cl.seed[2]);
          if (d < bestD) { bestD = d; best = cl; }
        }
        if (!best) {
          if (clusters.length >= 64) continue;
          best = { seed: c, n: 0, s: [0, 0, 0] };
          clusters.push(best);
        }
        best.n += count[b];
        for (let k = 0; k < 3; k++) best.s[k] += sum[b * 3 + k];
      }
      return clusters
        .filter(c => c.n >= Math.max(12, total * minShare))
        .map(c => ({ n: c.n, rgb: c.s.map(v => v / c.n) }));
    };

    let list = attempt(24, 0.0005);
    if (list.length < 2) list = attempt(Infinity, 0.0002);
    list.sort((a, b) => b.n - a.n);

    const limit = colorCount || 16;
    if (!colorCount) list = list.slice(0, 16);
    while (list.length > limit) {
      let bi = 0, bj = 1, bc = Infinity;
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const d2 = a.rgb.reduce((s, v, k) => s + (v - b.rgb[k]) ** 2, 0);
        const cost = d2 * a.n * b.n / (a.n + b.n);
        if (cost < bc) { bc = cost; bi = i; bj = j; }
      }
      const a = list[bi], b = list[bj], m = a.n + b.n;
      list[bi] = { n: m, rgb: a.rgb.map((v, k) => (v * a.n + b.rgb[k] * b.n) / m) };
      list.splice(bj, 1);
    }
    return list.map(c => c.rgb);
  }

  function dilate(mask, w, h, radius) {
    let src = mask;
    for (const horizontal of [true, false]) {
      const out = new Uint32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let m = 0;
        if (horizontal) {
          const a = Math.max(0, x - radius), b = Math.min(w - 1, x + radius);
          for (let q = a; q <= b; q++) m |= src[y * w + q];
        } else {
          const a = Math.max(0, y - radius), b = Math.min(h - 1, y + radius);
          for (let q = a; q <= b; q++) m |= src[q * w + x];
        }
        out[y * w + x] = m;
      }
      src = out;
    }
    return src;
  }

  function localColors(rgb, grad, palette, w, h) {
    const n = w * h, anchor = new Uint32Array(n), label = new Uint8Array(n);
    let far = 0;
    const blend = palette.map((q, c) => palette.flatMap((a, i) => palette.flatMap((b, j) => {
      if (i >= j || i === c || j === c) return [];
      const ab = b.map((v, k) => v - a[k]), len = ab.reduce((s, v) => s + v * v, 0);
      const t = ab.reduce((s, v, k) => s + v * (q[k] - a[k]), 0) / len;
      return t > 0.1 && t < 0.9 && dist3(q, a.map((v, k) => v + ab[k] * t)) < 45 ? [1 << i | 1 << j] : [];
    })));
    for (let p = 0; p < n; p++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < palette.length; c++) {
        const q = palette[c];
        const d = Math.hypot(rgb[p * 3] - q[0], rgb[p * 3 + 1] - q[1], rgb[p * 3 + 2] - q[2]);
        if (d < bd) { bd = d; best = c; }
      }
      label[p] = best;
      if (bd > 45) far++;
      if (grad.central[p] < 12 || (grad.central[p] < 40 && bd < 60)) anchor[p] = 1 << best;
    }
    const solid = (p, c) => {
      const x = p % w, y = (p - x) / w;
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++)
        for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
          const q = v * w + u;
          if (label[q] !== c || grad.central[q] >= 20) return false;
        }
      return true;
    };
    if (blend.some(b => b.length)) {
      const around = dilate(anchor, w, h, 8);
      for (let p = 0; p < n; p++) {
        const c = label[p];
        if (anchor[p] && blend[c].some(m => (around[p] & m) === m) && !solid(p, c)) anchor[p] = 0;
      }
    }
    const near = dilate(anchor, w, h, 3), wide = dilate(anchor, w, h, 8);
    for (let p = 0; p < n; p++) {
      const m = near[p];
      if (!anchor[p] && (m & (m - 1)) === 0) near[p] = wide[p] || 1 << label[p];
    }
    return { mask: near, label, farShare: far / n };
  }

  function fieldFor(c, rgb, mask, palette, w, h) {
    const W = w + 2, H = h + 2, f = new Float32Array(W * H).fill(-1);
    const bit = 1 << c;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x, m = mask[p];
      if (!(m & bit)) continue;
      const o = (y + 1) * W + x + 1;
      if (m === bit) { f[o] = 1; continue; }
      let own = 0, other = Infinity;
      for (let k = 0; k < palette.length; k++) {
        if (!(m & 1 << k)) continue;
        const q = palette[k];
        const d = Math.hypot(rgb[p * 3] - q[0], rgb[p * 3 + 1] - q[1], rgb[p * 3 + 2] - q[2]);
        if (k === c) own = d; else if (d < other) other = d;
      }
      f[o] = (other - own) / (other + own + 1e-6) || -1e-6;
    }
    return { f, W, H };
  }

  const SEGMENTS = {
    1: [3, 2], 2: [2, 1], 3: [3, 1], 4: [1, 0], 6: [2, 0], 7: [3, 0],
    8: [0, 3], 9: [0, 2], 11: [0, 1], 12: [1, 3], 13: [1, 2], 14: [2, 3],
  };

  function contours({ f, W, H }) {
    const next = new Int32Array(W * H * 2).fill(-1);
    const starts = [];
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
      const i = y * W + x;
      const a = f[i], b = f[i + 1], d = f[i + W], c = f[i + W + 1];
      const code = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
      if (code === 0 || code === 15) continue;
      let seg = SEGMENTS[code];
      if (!seg) {
        const joined = a + b + c + d > 0;
        seg = code === 10 ? (joined ? [0, 1, 2, 3] : [0, 3, 2, 1]) : (joined ? [3, 0, 1, 2] : [1, 0, 3, 2]);
      }
      const edge = e => e === 0 ? i * 2 : e === 2 ? (i + W) * 2 : e === 3 ? i * 2 + 1 : (i + 1) * 2 + 1;
      for (let s = 0; s < seg.length; s += 2) {
        const from = edge(seg[s]);
        next[from] = edge(seg[s + 1]);
        starts.push(from);
      }
    }
    const point = e => {
      const i = e >> 1, vertical = e & 1, j = vertical ? i + W : i + 1;
      const t = f[i] / (f[i] - f[j]);
      const x = i % W - 0.5, y = Math.floor(i / W) - 0.5;
      return vertical ? [x, y + t] : [x + t, y];
    };
    const loops = [];
    for (const s of starts) {
      if (next[s] < 0) continue;
      const pts = [];
      let e = s;
      while (next[e] >= 0) { pts.push(point(e)); const q = next[e]; next[e] = -1; e = q; }
      if (pts.length > 2) loops.push(pts);
    }
    return loops;
  }

  function signedArea(pts) {
    let s = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    return s / 2;
  }

  function bounds(pts) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of pts) {
      if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y;
      if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y;
    }
    return b;
  }

  function contains(poly, [x, y]) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function resample(pts) {
    const cum = [0];
    for (let i = 1; i <= pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i % pts.length]));
    const total = cum[pts.length], n = Math.max(8, Math.round(total)), out = [];
    for (let k = 0, i = 0; k < n; k++) {
      const t = total * k / n;
      while (cum[i + 1] < t) i++;
      const a = pts[i], b = pts[(i + 1) % pts.length], u = (t - cum[i]) / (cum[i + 1] - cum[i] || 1);
      out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
    }
    return out;
  }

  function findCorners(p, threshold) {
    const n = p.length;
    if (n < 16) return [];
    const at = i => p[(i % n + n) % n];
    const turn = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = at(i - 5), b = at(i - 2), c = at(i + 2), d = at(i + 5);
      const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1];
      turn[i] = Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
    }
    const T = i => turn[(i % n + n) % n];
    const found = [];
    for (let i = 0; i < n; i++) {
      if (turn[i] < threshold) continue;
      let peak = true;
      for (let k = 1; k <= 3 && peak; k++) if (T(i - k) >= turn[i] || T(i + k) > turn[i]) peak = false;
      if (!peak || Math.min(T(i - 5), T(i + 5)) > turn[i] * 0.55) continue;
      found.push({ i, at: sharpen(at(i), at(i - 5), at(i - 2), at(i + 2), at(i + 5)) });
    }
    return found;
  }

  function sharpen(p, a, b, c, d) {
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1];
    const den = ux * vy - uy * vx;
    if (Math.abs(den) < 1e-6) return p;
    const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / den;
    const q = [a[0] + ux * t, a[1] + uy * t];
    return dist(p, q) < 3.5 ? q : p;
  }

  const unit = (a, b) => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };

  function bezierAt(b, t) {
    const s = 1 - t, c0 = s * s * s, c1 = 3 * s * s * t, c2 = 3 * s * t * t, c3 = t * t * t;
    return [c0 * b[0][0] + c1 * b[1][0] + c2 * b[2][0] + c3 * b[3][0],
            c0 * b[0][1] + c1 * b[1][1] + c2 * b[2][1] + c3 * b[3][1]];
  }

  function solveBezier(pts, u, t1, t2) {
    const A = pts[0], D = pts[pts.length - 1];
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i < pts.length; i++) {
      const t = u[i], s = 1 - t, b1 = 3 * s * s * t, b2 = 3 * s * t * t;
      const b01 = s * s * s + b1, b23 = b2 + t * t * t;
      const ax = t1[0] * b1, ay = t1[1] * b1, bx = t2[0] * b2, by = t2[1] * b2;
      const rx = pts[i][0] - A[0] * b01 - D[0] * b23, ry = pts[i][1] - A[1] * b01 - D[1] * b23;
      c00 += ax * ax + ay * ay; c01 += ax * bx + ay * by; c11 += bx * bx + by * by;
      x0 += ax * rx + ay * ry; x1 += bx * rx + by * ry;
    }
    const det = c00 * c11 - c01 * c01, chord = dist(A, D);
    let a1 = det ? (x0 * c11 - x1 * c01) / det : 0, a2 = det ? (c00 * x1 - c01 * x0) / det : 0;
    const bad = v => !(v > chord * 0.01) || v > chord * 3;
    if (bad(a1) || bad(a2)) a1 = a2 = chord / 3;
    return [A, [A[0] + t1[0] * a1, A[1] + t1[1] * a1], [D[0] + t2[0] * a2, D[1] + t2[1] * a2], D];
  }

  function refine(b, pts, u) {
    return u.map((t, i) => {
      if (i === 0 || i === u.length - 1) return t;
      const s = 1 - t, q = bezierAt(b, t), dx = q[0] - pts[i][0], dy = q[1] - pts[i][1];
      let n = 0, m = 0;
      for (let k = 0; k < 2; k++) {
        const d1 = 3 * (s * s * (b[1][k] - b[0][k]) + 2 * s * t * (b[2][k] - b[1][k]) + t * t * (b[3][k] - b[2][k]));
        const d2 = 6 * (s * (b[2][k] - 2 * b[1][k] + b[0][k]) + t * (b[3][k] - 2 * b[2][k] + b[1][k]));
        const e = k ? dy : dx;
        n += e * d1; m += d1 * d1 + e * d2;
      }
      return m ? Math.min(1, Math.max(0, t - n / m)) : t;
    });
  }

  function fitCurve(pts, t1, t2, tol, out) {
    const last = pts.length - 1, A = pts[0], D = pts[last];
    const chord = dist(A, D);
    let bend = 0;
    if (chord > 1e-6) for (const p of pts)
      bend = Math.max(bend, Math.abs((D[0] - A[0]) * (A[1] - p[1]) - (A[0] - p[0]) * (D[1] - A[1])) / chord);
    if (last < 2 || (chord > 1e-6 && bend < tol * 0.5)) { out.push([D]); return; }

    let u = [0];
    for (let i = 1; i <= last; i++) u.push(u[i - 1] + dist(pts[i - 1], pts[i]));
    u = u.map(v => v / u[last]);
    let split = last >> 1;
    for (let round = 0; round < 5; round++) {
      const b = solveBezier(pts, u, t1, t2);
      let worst = 0;
      for (let i = 1; i < last; i++) {
        const e = dist(bezierAt(b, u[i]), pts[i]);
        if (e > worst) { worst = e; split = i; }
      }
      if (worst < tol) { out.push(b.slice(1)); return; }
      if (worst > tol * 5) break;
      u = refine(b, pts, u);
    }
    split = Math.min(last - 1, Math.max(1, split));
    const k = Math.min(3, split, last - split);
    const back = unit(pts[split + k], pts[split - k]);
    fitCurve(pts.slice(0, split + 1), t1, back, tol, out);
    fitCurve(pts.slice(split), [-back[0], -back[1]], t2, tol, out);
  }

  const num = v => String(Math.round(v * 100) / 100);

  function loopToPath(raw, opt) {
    const p = resample(raw), n = p.length, at = i => p[(i % n + n) % n];
    let marks = findCorners(p, opt.corner);
    const smooth = marks.length === 0;
    if (smooth) {
      const idx = [0, 0, 0, 0];
      for (let i = 1; i < n; i++) {
        if (p[i][0] < p[idx[0]][0]) idx[0] = i;
        if (p[i][1] < p[idx[1]][1]) idx[1] = i;
        if (p[i][0] > p[idx[2]][0]) idx[2] = i;
        if (p[i][1] > p[idx[3]][1]) idx[3] = i;
      }
      marks = [...new Set(idx)].sort((a, b) => a - b).map(i => ({ i, at: p[i] }));
    }
    const segments = [];
    marks.forEach((m, k) => {
      const e = marks[(k + 1) % marks.length];
      const end = e.i > m.i ? e.i : e.i + n;
      const skip = smooth ? 1 : 2, pts = [m.at];
      for (let i = m.i + skip; i <= end - skip; i++) pts.push(at(i));
      pts.push(e.at);
      const s = Math.min(3, pts.length - 1);
      const t1 = smooth ? unit(at(m.i - 2), at(m.i + 2)) : unit(pts[0], pts[s]);
      const t2 = smooth ? unit(at(e.i + 2), at(e.i - 2)) : unit(pts[pts.length - 1], pts[pts.length - 1 - s]);
      fitCurve(pts, t1, t2, opt.tolerance, segments);
    });
    const xy = q => num(q[0]) + ' ' + num(q[1]);
    return 'M' + xy(marks[0].at) + segments.map(s => (s.length === 1 ? 'L' : 'C') + s.map(xy).join(' ')).join('') + 'Z';
  }

  function joinDots(pieces) {
    const core = new Map(pieces.map(p => [p, p.box]));
    const size = p => { const b = core.get(p); return [b[2] - b[0], b[3] - b[1]]; };
    const gone = new Set();
    for (const dot of [...pieces].sort((a, b) => a.area - b.area)) {
      const [dw, dh] = size(dot), cx = (dot.box[0] + dot.box[2]) / 2;
      let best = null, bestGap = Infinity;
      for (const host of pieces) {
        if (host === dot || gone.has(host) || host.color !== dot.color || host.area <= dot.area) continue;
        const [hw, hh] = size(host);
        if (dh > hh * 0.5 || dw > Math.max(hw, hh * 0.5) * 1.2) continue;
        const body = core.get(host);
        if (cx < body[0] || cx > body[2]) continue;
        const gap = Math.max(body[1] - dot.box[3], dot.box[1] - body[3]);
        if (gap > -hh * 0.1 && gap < hh * 0.3 && gap < bestGap) { best = host; bestGap = gap; }
      }
      if (!best) continue;
      best.loops.push(...dot.loops);
      best.area += dot.area;
      best.box = [Math.min(best.box[0], dot.box[0]), Math.min(best.box[1], dot.box[1]),
                  Math.max(best.box[2], dot.box[2]), Math.max(best.box[3], dot.box[3])];
      gone.add(dot);
    }
    return pieces.filter(p => !gone.has(p));
  }

  function readingOrder(pieces) {
    const rows = [];
    for (const p of [...pieces].sort((a, b) => (a.box[1] + a.box[3]) - (b.box[1] + b.box[3]))) {
      const row = rows[rows.length - 1], h = p.box[3] - p.box[1];
      const overlap = row ? Math.min(row.bottom, p.box[3]) - Math.max(row.top, p.box[1]) : 0;
      if (row && overlap > 0.5 * Math.min(h, row.bottom - row.top)) row.items.push(p);
      else rows.push({ top: p.box[1], bottom: p.box[3], items: [p] });
    }
    return rows.flatMap(r => r.items.sort((a, b) => a.box[0] - b.box[0]));
  }

  const hex = c => '#' + c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');

  function trace(image, options) {
    const o = Object.assign({ colors: 0, smoothness: 3, minArea: 12, removeBackground: true, joinDots: true }, options);
    const { width: w, height: h } = image;
    const rgb = toSmoothRgb(image), grad = gradients(rgb, w, h);
    const palette = findPalette(rgb, grad, o.colors);
    if (!palette.length) return { width: w, height: h, pieces: [], background: null, looksLikePhoto: true };
    const { mask, label, farShare } = localColors(rgb, grad, palette, w, h);

    const edge = new Array(palette.length).fill(0);
    for (let x = 0; x < w; x++) { edge[label[x]]++; edge[label[(h - 1) * w + x]]++; }
    for (let y = 0; y < h; y++) { edge[label[y * w]]++; edge[label[y * w + w - 1]]++; }
    const background = edge.indexOf(Math.max(...edge));

    const fit = { tolerance: 0.2 + o.smoothness * 0.12, corner: (26 + o.smoothness * 4) * Math.PI / 180 };
    let pieces = [];
    palette.forEach((color, c) => {
      if (o.removeBackground && c === background) return;
      const outers = [], holes = [];
      for (const pts of contours(fieldFor(c, rgb, mask, palette, w, h))) {
        const area = signedArea(pts);
        if (Math.abs(area) < o.minArea) continue;
        (area > 0 ? outers : holes).push({ pts, area: Math.abs(area), box: bounds(pts) });
      }
      const own = outers.map(s => ({ color: hex(color), area: s.area, box: s.box, outer: s.pts, loops: [s.pts] }));
      own.sort((a, b) => a.area - b.area);
      for (const hole of holes) {
        const [x, y] = hole.pts[0];
        const host = own.find(s => s.area > hole.area && x >= s.box[0] && x <= s.box[2] && y >= s.box[1] && y <= s.box[3]
          && contains(s.outer, hole.pts[0]));
        if (host) host.loops.push(hole.pts);
      }
      pieces.push(...own);
    });
    if (o.joinDots) pieces = joinDots(pieces);
    pieces = readingOrder(pieces);
    const digits = Math.max(2, String(pieces.length).length);
    return {
      width: w, height: h,
      background: hex(palette[background]),
      looksLikePhoto: farShare > 0.2 || pieces.length > 1500,
      pieces: pieces.map((p, i) => ({
        id: 'parca-' + String(i + 1).padStart(digits, '0'),
        color: p.color, box: p.box,
        d: p.loops.map(l => loopToPath(l, fit)).join(''),
      })),
    };
  }

  function placedBox(p) {
    if (!p.m) return p.box;
    const [a, b, c, d, e, f] = p.m, [x0, y0, x1, y1] = p.box;
    return bounds([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]));
  }

  function pathOf(p) {
    const move = p.m ? ` transform="matrix(${p.m.map(v => Math.round(v * 1e5) / 1e5).join(' ')})"` : '';
    return `<path fill="${p.color}" fill-rule="evenodd"${move} d="${p.d}"/>`;
  }

  function toSvg(result) {
    const b = [0, 0, result.width, result.height];
    for (const q of result.pieces.map(placedBox)) {
      b[0] = Math.min(b[0], Math.floor(q[0])); b[1] = Math.min(b[1], Math.floor(q[1]));
      b[2] = Math.max(b[2], Math.ceil(q[2])); b[3] = Math.max(b[3], Math.ceil(q[3]));
    }
    const w = b[2] - b[0], h = b[3] - b[1];
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${b[0]} ${b[1]} ${w} ${h}">\n`
      + result.pieces.map(p => `  <g id="${p.id}">${pathOf(p)}</g>\n`).join('') + '</svg>\n';
  }

  function cropToSvg(list) {
    const box = list.map(placedBox).reduce((a, b) =>
      [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
    const x = Math.floor(box[0]) - 1, y = Math.floor(box[1]) - 1;
    const w = Math.ceil(box[2]) + 1 - x, h = Math.ceil(box[3]) + 1 - y;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">`
      + list.map(p => `<g id="${p.id}">${pathOf(p)}</g>`).join('') + '</svg>\n';
  }

  const pieceToSvg = p => cropToSvg([p]);

  root.Tracer = { trace, toSvg, pieceToSvg, cropToSvg, placedBox };
})(typeof window !== 'undefined' ? window : globalThis);
