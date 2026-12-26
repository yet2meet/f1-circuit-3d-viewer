import * as THREE from 'three';
import { contains, distPointToPolyEdge } from './geo-kit.js';
import { groundDetail } from '../engine/textures.js';
import { std } from '../engine/util.js';

const cubic = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (
  p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))
);

// A portal may only clip one corner of a 10 m DEM cell. Refine just the
// intersected faces, retaining the original plane and UVs outside the bore.
function refineCuts(geo, cuts, blocked) {
  const depthLimit = 3;
  const divisions = 2 ** depthLimit;
  const maxVertices = cuts.length * (divisions + 1) * (divisions + 2) / 2;
  const extend = (attribute, extra) => {
    const values = new attribute.array.constructor(attribute.array.length + extra);
    values.set(attribute.array);
    return values;
  };
  const positions = extend(geo.attributes.position, maxVertices * 3);
  const uv = extend(geo.attributes.uv, maxVertices * 2);
  const indices = extend(geo.index, cuts.length * divisions ** 2 * 3);
  let vertexCount = geo.attributes.position.count, indexCount = geo.index.count;
  const midpoints = new Map();
  function midpoint(a, b) {
    const key = Math.min(a, b) + ':' + Math.max(a, b);
    if (midpoints.has(key)) return midpoints.get(key);
    const id = vertexCount++;
    for (let j = 0; j < 3; j++) positions[3 * id + j] = (positions[3 * a + j] + positions[3 * b + j]) / 2;
    for (let j = 0; j < 2; j++) uv[2 * id + j] = (uv[2 * a + j] + uv[2 * b + j]) / 2;
    midpoints.set(key, id);
    return id;
  }
  function visit(a, b, c, depth) {
    const i = a * 3, j = b * 3, k = c * 3;
    if (!blocked(positions[i], -positions[i + 2], positions[i + 1],
      positions[j], -positions[j + 2], positions[j + 1], positions[k], -positions[k + 2], positions[k + 1])) {
      indices[indexCount++] = a;
      indices[indexCount++] = b;
      indices[indexCount++] = c;
    } else if (depth > 0) {
      const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a);
      visit(a, ab, ca, depth - 1);
      visit(ab, b, bc, depth - 1);
      visit(ca, bc, c, depth - 1);
      visit(ab, bc, ca, depth - 1);
    }
  }
  for (const [a, b, c] of cuts) visit(a, b, c, depthLimit);
  geo.setAttribute('position', new THREE.BufferAttribute(positions.subarray(0, vertexCount * 3), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv.subarray(0, vertexCount * 2), 2));
  geo.setIndex(new THREE.BufferAttribute(indices.subarray(0, indexCount), 1));
}

/**
 * Shared EU-DEM terrain builder supporting near/far concentric perimeter-welded grids,
 * terrace pads, sea polygons, and optional triangle blockers (e.g. Tunnel Louis II).
 */
export function createDemTerrain({
  terrainData,
  farData,
  seaPoly = [],
  seaFloor = null,
  terraces = [],
  shadeVertex,
  nearMat,
  farMat,
  namePrefix,
  skipTriangle = null,
  nearUvScale = 60,
  farUvScale = 90,
  ringDists = [0, 35, 90, 180, 320, 520, 820, 1220, 1750, 2450, 3300, 4200, 4900],
}) {
  const { xmin, nmin, step, w, h, scale, base = 0, elev } = terrainData;
  const heights = new Float32Array(elev.length);
  for (let i = 0; i < elev.length; i++) heights[i] = (elev[i] + base) / scale;

  for (const pad of terraces) {
    let x0 = Infinity, x1 = -Infinity, n0 = Infinity, n1 = -Infinity;
    for (const [px, pn] of pad.poly) {
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (pn < n0) n0 = pn;
      if (pn > n1) n1 = pn;
    }
    const reach = pad.margin + pad.blend;
    const i0 = Math.max(0, Math.floor((x0 - reach - xmin) / step));
    const i1 = Math.min(w - 1, Math.ceil((x1 + reach - xmin) / step));
    const j0 = Math.max(0, Math.floor((n0 - reach - nmin) / step));
    const j1 = Math.min(h - 1, Math.ceil((n1 + reach - nmin) / step));
    for (let j = j0; j <= j1; j++) {
      const gn = nmin + j * step;
      for (let i = i0; i <= i1; i++) {
        const idx = j * w + i;
        if (heights[idx] <= pad.y) continue;
        const gx = xmin + i * step;
        const d = contains(pad.poly, gx, gn) ? 0 : distPointToPolyEdge(gx, gn, pad.poly);
        if (d < reach) {
          const wFade = 1 - THREE.MathUtils.smoothstep(d, pad.margin, reach);
          heights[idx] = THREE.MathUtils.lerp(heights[idx], pad.y, wFade);
        }
      }
    }
  }

  const farHeights = farData ? new Float32Array(farData.elev.length) : null;
  if (farData) {
    const farBase = farData.base || 0;
    for (let i = 0; i < farData.elev.length; i++) {
      const raw = farData.elev[i] + farBase;
      farHeights[i] = seaFloor != null && raw <= 0
        ? seaFloor
        : raw / farData.scale;
    }
  }

  function groundAt(x, z) {
    const n = -z;
    const fx = THREE.MathUtils.clamp((x - xmin) / step, 0, w - 1.0001);
    const fn = THREE.MathUtils.clamp((n - nmin) / step, 0, h - 1.0001);
    const i = Math.floor(fx);
    const j = Math.floor(fn);
    const u = fx - i;
    const v = fn - j;
    const idx = j * w + i;
    const h00 = heights[idx];
    const h10 = heights[idx + 1];
    const h01 = heights[idx + w];
    const h11 = heights[idx + w + 1];
    if (u + v <= 1.0) return h00 + (h10 - h00) * u + (h01 - h00) * v;
    return h11 + (h01 - h11) * (1.0 - u) + (h10 - h11) * (1.0 - v);
  }

  function slopeAt(x, z, d = 4) {
    const gx = (groundAt(x + d, z) - groundAt(x - d, z)) / (2 * d);
    const gn = (groundAt(x, z - d) - groundAt(x, z + d)) / (2 * d);
    return { gx, gn, grade: Math.hypot(gx, gn) };
  }

  function farDemAt(x, n) {
    if (seaFloor != null && seaPoly.length >= 3 && contains(seaPoly, x, n)) return seaFloor;
    const fx = THREE.MathUtils.clamp((x - farData.xmin) / farData.step, 0, farData.w - 1.0001);
    const fn = THREE.MathUtils.clamp((n - farData.nmin) / farData.step, 0, farData.h - 1.0001);
    const i = Math.floor(fx);
    const j = Math.floor(fn);
    const tx = fx - i;
    const tn = fn - j;
    const get = (ii, jj) => farHeights[
      THREE.MathUtils.clamp(jj, 0, farData.h - 1) * farData.w + THREE.MathUtils.clamp(ii, 0, farData.w - 1)
    ];
    const h00 = get(i, j);
    const h10 = get(i + 1, j);
    const h01 = get(i, j + 1);
    const h11 = get(i + 1, j + 1);
    if (seaFloor != null && h00 <= seaFloor + 0.05 && h10 <= seaFloor + 0.05 && h01 <= seaFloor + 0.05 && h11 <= seaFloor + 0.05) {
      return seaFloor;
    }
    const cols = [-1, 0, 1, 2].map((dj) => cubic(get(i - 1, j + dj), get(i, j + dj), get(i + 1, j + dj), get(i + 2, j + dj), tx));
    const raw = cubic(cols[0], cols[1], cols[2], cols[3], tn);
    if (seaFloor != null) {
      const lo = Math.min(h00, h10, h01, h11);
      const hi = Math.max(h00, h10, h01, h11);
      return THREE.MathUtils.clamp(raw, lo, hi);
    }
    return raw;
  }

  function buildTerrain(scene) {
    let root = scene.getObjectByName('osm');
    if (!root) {
      root = new THREE.Group();
      root.name = 'osm';
      scene.add(root);
    }

    const count = w * h;
    const pos = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);

    for (let j = 0; j < h; j++) {
      const n = nmin + j * step;
      const z = -n;
      for (let i = 0; i < w; i++) {
        const idx = j * w + i;
        const x = xmin + i * step;
        pos[idx * 3] = x;
        pos[idx * 3 + 1] = heights[idx];
        pos[idx * 3 + 2] = z;
        uv[idx * 2] = x / nearUvScale;
        uv[idx * 2 + 1] = n / nearUvScale;
      }
    }

    const idxArr = new Uint32Array((w - 1) * (h - 1) * 6);
    const cuts = [];
    let p = 0;
    for (let j = 0; j < h - 1; j++) {
      const n0 = nmin + j * step;
      const n1 = n0 + step;
      for (let i = 0; i < w - 1; i++) {
        const x0 = xmin + i * step;
        const x1 = x0 + step;
        const a = j * w + i;
        const b = a + 1;
        const c = a + w;
        const d = c + 1;
        if (!skipTriangle || !skipTriangle(x0, n0, heights[a], x1, n0, heights[b], x0, n1, heights[c])) {
          idxArr[p++] = a;
          idxArr[p++] = b;
          idxArr[p++] = c;
        } else cuts.push([a, b, c]);
        if (!skipTriangle || !skipTriangle(x1, n0, heights[b], x1, n1, heights[d], x0, n1, heights[c])) {
          idxArr[p++] = b;
          idxArr[p++] = d;
          idxArr[p++] = c;
        } else cuts.push([b, d, c]);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(skipTriangle ? idxArr.subarray(0, p) : idxArr, 1));
    if (cuts.length) refineCuts(geo, cuts, skipTriangle);
    geo.computeVertexNormals();

    const col = new Float32Array(geo.attributes.position.count * 3);
    const norms = geo.attributes.normal.array;
    const cTmp = new THREE.Color();
    for (let i = 0; i < geo.attributes.position.count; i++) {
      shadeVertex(geo.attributes.position.getY(i), norms[i * 3 + 1], cTmp);
      col[i * 3] = cTmp.r;
      col[i * 3 + 1] = cTmp.g;
      col[i * 3 + 2] = cTmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

    const mat = groundDetail(
      std('#ffffff', { vertexColors: true, roughness: nearMat?.roughness ?? 0.94, metalness: 0.0 }, nearMat?.flood ?? 0.16),
      nearMat?.detail ?? 'grass',
      { size: nearMat?.detailSize ?? 18, k: nearMat?.detailK ?? 0.25 },
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `${namePrefix}-terrain`;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    // A hillside occludes the streets, facades and trees behind it. Only
    // markings laid over this solid surface should skip depth writes.
    mesh.renderOrder = -9;
    root.add(mesh);
    return mesh;
  }

  function buildFarTerrain(scene) {
    if (!farData) return null;
    const xmax = xmin + (w - 1) * step;
    const nmax = nmin + (h - 1) * step;
    const cx = (xmin + xmax) * 0.5;
    const cn = (nmin + nmax) * 0.5;
    const halfW = (xmax - xmin) * 0.5;
    const halfN = (nmax - nmin) * 0.5;

    const perim = [];
    for (let i = 0; i < w - 1; i++) perim.push([i, 0]);
    for (let j = 0; j < h - 1; j++) perim.push([w - 1, j]);
    for (let i = w - 1; i > 0; i--) perim.push([i, h - 1]);
    for (let j = h - 1; j > 0; j--) perim.push([0, j]);

    const M = perim.length;
    const R = ringDists.length;
    const count = M * R;
    const pos = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const col = new Float32Array(count * 3);

    for (let k = 0; k < M; k++) {
      const [pi, pj] = perim[k];
      const x0 = xmin + pi * step;
      const n0 = nmin + pj * step;
      const yInner = heights[pj * w + pi];
      const ux = (x0 - cx) / halfW;
      const un = (n0 - cn) / halfN;

      for (let r = 0; r < R; r++) {
        const d = ringDists[r];
        const px = x0 + ux * d;
        const pn = n0 + un * d;
        let py = yInner;
        if (r > 0) {
          const demY = farDemAt(px, pn);
          const wBlend = THREE.MathUtils.smoothstep(d, 0, 180);
          py = seaFloor != null && yInner <= seaFloor + 0.05 && demY <= seaFloor + 0.05
            ? seaFloor
            : THREE.MathUtils.lerp(yInner, demY, wBlend);
        }
        const idx = r * M + k;
        pos[idx * 3] = px;
        pos[idx * 3 + 1] = py;
        pos[idx * 3 + 2] = -pn;
        uv[idx * 2] = px / farUvScale;
        uv[idx * 2 + 1] = pn / farUvScale;
      }
    }

    const idxArr = new Uint32Array((R - 1) * M * 6);
    let ptr = 0;
    for (let r = 0; r < R - 1; r++) {
      for (let k = 0; k < M; k++) {
        const kn = (k + 1) % M;
        const a = r * M + k;
        const b = r * M + kn;
        const ao = (r + 1) * M + k;
        const bo = (r + 1) * M + kn;
        idxArr[ptr++] = a;
        idxArr[ptr++] = ao;
        idxArr[ptr++] = b;
        idxArr[ptr++] = b;
        idxArr[ptr++] = ao;
        idxArr[ptr++] = bo;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
    geo.computeVertexNormals();

    const norms = geo.attributes.normal.array;
    const cTmp = new THREE.Color();
    for (let i = 0; i < count; i++) {
      shadeVertex(pos[i * 3 + 1], norms[i * 3 + 1], cTmp);
      col[i * 3] = cTmp.r;
      col[i * 3 + 1] = cTmp.g;
      col[i * 3 + 2] = cTmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

    const mat = groundDetail(
      std('#ffffff', { vertexColors: true, roughness: farMat?.roughness ?? 0.96, metalness: 0.0, depthWrite: true }, farMat?.flood ?? 0.14),
      farMat?.detail ?? 'grass',
      { size: farMat?.detailSize ?? 42, k: farMat?.detailK ?? 0.16 },
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `${namePrefix}-far-terrain`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = -9.8;
    scene.add(mesh);
    return mesh;
  }

  return { heights, groundAt, slopeAt, buildTerrain, buildFarTerrain };
}
