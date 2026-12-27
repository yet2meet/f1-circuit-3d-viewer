import * as THREE from 'three';

export const MAX_LANE_OFFSET = 3.6;

// Sample one closed line for the cars, braking model and tyre deposits.
export function createRacingLine(track) {
  // ── 行车线：按真实弧长 1 m 等距重采样 + 三次 Catmull-Rom 插值，消除折角与坡顶/坡底抖动 ──
  const N = track.N, M = Math.max(N, Math.round(track.total)), step = track.total / M;
  const cx = new Float32Array(M), cy = new Float32Array(M), cz = new Float32Array(M), nx = new Float32Array(M), nz = new Float32Array(M), kk = new Float32Array(M), hwArr = new Float32Array(M);
  for (let m = 0, i = 0; m < M; m++) {
    const s = m * step;
    while (i < N - 1 && track.dist[i + 1] <= s) i++;
    const j = (i + 1) % N, d0 = track.dist[i], d1 = j ? track.dist[j] : track.total, t = (s - d0) / Math.max(1e-6, d1 - d0);
    const a = track.pts[i], b = track.pts[j];
    cx[m] = a.x + (b.x - a.x) * t; cy[m] = a.y + (b.y - a.y) * t; cz[m] = a.z + (b.z - a.z) * t;
    const na = track.nor[i], nb = track.nor[j], L = Math.hypot(na.x + (nb.x - na.x) * t, na.z + (nb.z - na.z) * t) || 1;
    nx[m] = (na.x + (nb.x - na.x) * t) / L; nz[m] = (na.z + (nb.z - na.z) * t) / L;
    kk[m] = track.curv[i] + (track.curv[j] - track.curv[i]) * t;
    const wi = track.widthAt ? track.widthAt(i) : track.hw;
    const wj = track.widthAt ? track.widthAt(j) : track.hw;
    hwArr[m] = wi + (wj - wi) * t;
  }
  const blur = (arr, r, passes = 3) => {
    let a = arr;
    for (let p = 0; p < passes; p++) {
      const o = new Float32Array(M);
      let acc = 0;
      for (let q = -r; q <= r; q++) acc += a[(q + M) % M];
      for (let m = 0; m < M; m++) { o[m] = acc / (2 * r + 1); acc += a[(m + r + 1) % M] - a[(m - r + M) % M]; }
      a = o;
    }
    return a;
  };
  const kS = blur(kk, 12);
  // 弯中内线偏移严格受限于路面半宽（留出车宽 + 路肩安全余量）与曲率半径（防止发卡弯折回自交/穿模）
  const safeOff = new Float32Array(M);
  for (let m = 0; m < M; m++) {
    const kAbs = Math.abs(kS[m]);
    const maxByWidth = Math.max(0.25, hwArr[m] - 1.65);
    const maxByRadius = kAbs > 1e-4 ? 0.42 / kAbs : maxByWidth;
    const lim = Math.min(3.8, maxByWidth, maxByRadius);
    safeOff[m] = THREE.MathUtils.clamp(kS[m] * 420, -lim, lim);
  }
  // Open the entry and exit on the outside of a bend. Blend the two
  // shoulders through linked bends so the line never jumps across a chicane.
  const apex = blur(safeOff, 14);
  const off = new Float32Array(M);
  const reach = Math.round(44 / step);
  for (let m = 0; m < M; m++) {
    off[m] = apex[m] - 0.34 * (apex[(m + reach) % M] + apex[(m - reach + M) % M]);
  }
  const rx = new Float32Array(M), rz = new Float32Array(M), lx = new Float32Array(M), lz = new Float32Array(M);
  for (let m = 0; m < M; m++) { rx[m] = cx[m] + nx[m] * off[m]; rz[m] = cz[m] + nz[m] * off[m]; }
  // 平滑行车线与高程，消除过弯折角和坡顶/坡底分段线性抖动
  const sx = blur(rx, 8, 3), sz = blur(rz, 8, 3);
  // Smoothing a tight hairpin cuts inside the original line. Enforce the
  // same lateral clearance after smoothing, before deriving pitch and yaw.
  for (let m = 0; m < M; m++) {
    const lateral = (sx[m] - cx[m]) * nx[m] + (sz[m] - cz[m]) * nz[m];
    const limit = Math.max(0.25, hwArr[m] - 1.65);
    off[m] = THREE.MathUtils.clamp(lateral, -limit, limit);
    sx[m] += nx[m] * (off[m] - lateral);
    sz[m] += nz[m] * (off[m] - lateral);
  }
  const posY = blur(cy, 4, 2);
  const elevY = blur(cy, 8, 3);
  const tx = new Float32Array(M), ty = new Float32Array(M), tz = new Float32Array(M);
  const yawArr = new Float32Array(M), arc = new Float32Array(M);
  for (let m = 0; m < M; m++) {
    const a = (m - 4 + M) % M, b = (m + 4) % M;
    const dx = sx[b] - sx[a], dz = sz[b] - sz[a];
    const Lh = Math.hypot(dx, dz) || 1;
    const a2 = (m - 6 + M) % M, b2 = (m + 6) % M;
    const dy = (elevY[b2] - elevY[a2]) * (2 / 3);
    const L3 = Math.hypot(dx, dy, dz) || 1;
    arc[m] = Math.max(0.35, L3 / (8 * step));
    tx[m] = dx / L3; ty[m] = dy / L3; tz[m] = dz / L3;
    lx[m] = -dz / Lh; lz[m] = dx / Lh;
    yawArr[m] = Math.atan2(tx[m], tz[m]);
  }
  // 带符号曲率：与 yaw = atan2(fwd.x, fwd.z) 符号一致（正 = 向 +X 转弯）
  const kSigned = new Float32Array(M);
  for (let m = 0; m < M; m++) {
    const a = (m - 6 + M) % M, b = (m + 6) % M;
    const dYaw = Math.atan2(Math.sin(yawArr[b] - yawArr[a]), Math.cos(yawArr[b] - yawArr[a]));
    kSigned[m] = dYaw / (12 * step * arc[m]);
  }
  const kSignedS = blur(kSigned, 6, 2);
  // Fraction of the road available on the positive-normal side. Share
  // the width across both drivers as the racing line moves towards an apex.
  const share = blur(off.map((v, i) => 0.5 - 0.5 * THREE.MathUtils.clamp(v / Math.max(1, hwArr[i] - 2.6), -1, 1)), 12, 2);
  for (let m = 0; m < M; m++) {
    const room = hwArr[m] - 1.45;
    share[m] = THREE.MathUtils.clamp(share[m], 1 - (room + off[m]) / MAX_LANE_OFFSET, (room - off[m]) / MAX_LANE_OFFSET);
  }
  if (lx[0] * nx[0] + lz[0] * nz[0] < 0) for (let m = 0; m < M; m++) { lx[m] = -lx[m]; lz[m] = -lz[m]; }

  const cr = (arr, m0, m1, m2, m3, t) => {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (
      (2 * arr[m1]) +
      (-arr[m0] + arr[m2]) * t +
      (2 * arr[m0] - 5 * arr[m1] + 4 * arr[m2] - arr[m3]) * t2 +
      (-arr[m0] + 3 * arr[m1] - 3 * arr[m2] + arr[m3]) * t3
    );
  };
  const sample = (s, lane, out, dir, lateralSpeed = 0, speed = 0) => {
    const f = (((s % track.total) + track.total) % track.total) / step;
    const m1 = Math.floor(f) % M, m0 = (m1 - 1 + M) % M, m2 = (m1 + 1) % M, m3 = (m1 + 2) % M, t = f - Math.floor(f);
    const hwM = hwArr[m1] + (hwArr[m2] - hwArr[m1]) * t;
    const baseOff = off[m1] + (off[m2] - off[m1]) * t;
    const maxLat = Math.max(0.25, hwM - 1.45);
    const clampedTotal = THREE.MathUtils.clamp(baseOff + lane, -maxLat, maxLat);
    const L = clampedTotal - baseOff;
    out.set(
      cr(sx, m0, m1, m2, m3, t) + cr(lx, m0, m1, m2, m3, t) * L,
      cr(posY, m0, m1, m2, m3, t) + 0.2,
      cr(sz, m0, m1, m2, m3, t) + cr(lz, m0, m1, m2, m3, t) * L,
    );
    dir.set(cr(tx, m0, m1, m2, m3, t), cr(ty, m0, m1, m2, m3, t), cr(tz, m0, m1, m2, m3, t)).normalize();
    if (lateralSpeed) {
      const slope = lateralSpeed / Math.max(speed, 1);
      dir.x += slope * cr(lx, m0, m1, m2, m3, t);
      dir.z += slope * cr(lz, m0, m1, m2, m3, t);
      dir.normalize();
    }
  };
  const linearAt = (s, values) => {
    const f = (((s % track.total) + track.total) % track.total) / step;
    const m = Math.floor(f) % M, n2 = (m + 1) % M, t = f - Math.floor(f);
    return values[m] + (values[n2] - values[m]) * t;
  };

  return {
    sample,
    arcAt: s => linearAt(s, arc),
    leftShareAt: s => linearAt(s, share),
    roomAt: (s, side) => linearAt(s, hwArr) - 1.45 - side * linearAt(s, off),
    offsetAt: s => linearAt(s, off),
    curvatureAt: s => linearAt(s, kS),
    steeringAt: s => linearAt(s, kSignedS),
  };
}
