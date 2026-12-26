import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEAMS } from './teams.js';
import { std, floodlit, lampMat, canvasTex, night, nightEmissives } from './util.js';

/** Normalize geometries to non-indexed with identical position/normal/uv before mergeGeometries. */
function normalizeGeo(raw, withUv = true) {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (withUv && !g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && !(withUv && key === 'uv')) {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function safeMerge(list, withUv = true) {
  return mergeGeometries(list.map((g) => normalizeGeo(g, withUv)), false);
}

/** Build a sculpted Aston Martin Vantage-style FIA Safety Car. */
function buildSafetyCar() {
  const g = new THREE.Group();
  const bodyMat = floodlit(new THREE.MeshPhysicalMaterial({
    color: '#00594f', roughness: 0.24, metalness: 0.55, clearcoat: 0.9, clearcoatRoughness: 0.12,
  }), 0.45);
  const limeMat = floodlit(new THREE.MeshStandardMaterial({ color: '#c8e000', roughness: 0.35, metalness: 0.2 }), 0.55);
  const darkMat = std('#14161a', { roughness: 0.5, metalness: 0.3 }, 0.1);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0e1922', roughness: 0.06, metalness: 0.85, clearcoat: 1, envMapIntensity: 1.4,
  });
  const rimMat = std('#c6cbd2', { roughness: 0.25, metalness: 0.88 }, 0.25);

  const bodyGeo = safeMerge([
    new THREE.BoxGeometry(1.94, 0.52, 4.46).translate(0, 0.54, 0),
    new THREE.BoxGeometry(1.86, 0.24, 1.55).translate(0, 0.82, 1.05),
    new THREE.BoxGeometry(1.62, 0.48, 2.05).translate(0, 0.96, -0.18),
    new THREE.BoxGeometry(1.98, 0.16, 0.45).translate(0, 0.34, 2.15),
    new THREE.BoxGeometry(1.92, 0.22, 0.45).translate(0, 0.38, -2.1),
  ], false);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true; body.receiveShadow = true;
  g.add(body);

  // Lime racing trim: splitter, side sills, wing endplates
  const trimGeo = safeMerge([
    new THREE.BoxGeometry(2.0, 0.06, 0.18).translate(0, 0.28, 2.34),
    new THREE.BoxGeometry(0.06, 0.07, 2.7).translate(0.98, 0.3, 0),
    new THREE.BoxGeometry(0.06, 0.07, 2.7).translate(-0.98, 0.3, 0),
    new THREE.BoxGeometry(0.08, 0.24, 0.38).translate(0.86, 1.05, -2.02),
    new THREE.BoxGeometry(0.08, 0.24, 0.38).translate(-0.86, 1.05, -2.02),
  ], false);
  g.add(new THREE.Mesh(trimGeo, limeMat));

  // Rear GT wing & dark diffuser
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.06, 0.34), darkMat);
  wing.position.set(0, 1.12, -2.02); g.add(wing);
  for (const sx of [-0.45, 0.45]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.18), darkMat);
    strut.position.set(sx, 0.94, -2.02); g.add(strut);
  }
  const cabinGlass = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.36, 1.88), glassMat);
  cabinGlass.position.set(0, 1.02, -0.18); g.add(cabinGlass);

  // Wheels & rims
  const wGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.28, 14).rotateZ(Math.PI / 2);
  const rGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10).rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-0.92, 1.38], [0.92, 1.38], [-0.92, -1.36], [0.92, -1.36]]) {
    const w = new THREE.Mesh(wGeo, darkMat); w.position.set(wx, 0.34, wz); w.castShadow = true; g.add(w);
    const r = new THREE.Mesh(rGeo, rimMat); r.position.set(wx, 0.34, wz); g.add(r);
  }

  // Headlights & taillights
  const headMat = lampMat('#ffffff', '#fff8e6', 5.0);
  const tailMat = lampMat('#d40000', '#ff2222', 4.0);
  for (const sx of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.06), headMat);
    hl.position.set(sx, 0.62, 2.24); g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.06), tailMat);
    tl.position.set(sx, 0.68, -2.24); g.add(tl);
  }

  // Roof flashing lightbar (amber / green)
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.09, 0.24), darkMat);
  barBase.position.set(0, 1.25, -0.1); g.add(barBase);
  const lightAmber = new THREE.MeshStandardMaterial({ color: '#ffaa00', emissive: '#ffaa00', emissiveIntensity: 1.8, roughness: 0.2 });
  const lightGreen = new THREE.MeshStandardMaterial({ color: '#22ff66', emissive: '#22ff66', emissiveIntensity: 0.4, roughness: 0.2 });
  const podL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.2), lightAmber);
  podL.position.set(-0.32, 1.32, -0.1);
  const podR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.2), lightGreen);
  podR.position.set(0.32, 1.32, -0.1);
  g.add(podL, podR);

  return { group: g, lights: [lightAmber, lightGreen] };
}

/** Build a crimson FIA Medical Car SUV. */
function buildMedicalCar() {
  const g = new THREE.Group();
  const bodyMat = floodlit(new THREE.MeshPhysicalMaterial({
    color: '#b80d22', roughness: 0.28, metalness: 0.45, clearcoat: 0.85, clearcoatRoughness: 0.14,
  }), 0.45);
  const whiteMat = std('#f2f2f2', { roughness: 0.4 }, 0.35);
  const darkMat = std('#15171b', { roughness: 0.55, metalness: 0.3 }, 0.1);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0e1820', roughness: 0.06, metalness: 0.85, clearcoat: 1, envMapIntensity: 1.3,
  });
  const rimMat = std('#b8bec6', { roughness: 0.3, metalness: 0.8 }, 0.2);

  const bodyGeo = safeMerge([
    new THREE.BoxGeometry(2.04, 0.72, 4.95).translate(0, 0.74, 0),
    new THREE.BoxGeometry(1.88, 0.74, 3.25).translate(0, 1.36, -0.45),
    new THREE.BoxGeometry(2.08, 0.2, 0.5).translate(0, 0.42, 2.32),
  ], false);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true; body.receiveShadow = true;
  g.add(body);

  // Side white medical stripes
  for (const sx of [-1.03, 1.03]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 3.6), whiteMat);
    stripe.position.set(sx, 0.72, -0.1); g.add(stripe);
  }

  const cabinGlass = new THREE.Mesh(new THREE.BoxGeometry(1.91, 0.48, 2.95), glassMat);
  cabinGlass.position.set(0, 1.38, -0.46); g.add(cabinGlass);

  const wGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 14).rotateZ(Math.PI / 2);
  const rGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.32, 10).rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-0.98, 1.56], [0.98, 1.56], [-0.98, -1.52], [0.98, -1.52]]) {
    const w = new THREE.Mesh(wGeo, darkMat); w.position.set(wx, 0.4, wz); w.castShadow = true; g.add(w);
    const r = new THREE.Mesh(rGeo, rimMat); r.position.set(wx, 0.4, wz); g.add(r);
  }

  const headMat = lampMat('#ffffff', '#fff8e6', 5.0);
  const tailMat = lampMat('#d40000', '#ff2222', 4.0);
  for (const sx of [-0.72, 0.72]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.06), headMat);
    hl.position.set(sx, 0.88, 2.49); g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.06), tailMat);
    tl.position.set(sx, 0.92, -2.49); g.add(tl);
  }

  // Roof flashing lightbar (blue / amber)
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.09, 0.24), darkMat);
  barBase.position.set(0, 1.78, 0.1); g.add(barBase);
  const lightBlue = new THREE.MeshStandardMaterial({ color: '#1e90ff', emissive: '#1e90ff', emissiveIntensity: 1.8, roughness: 0.2 });
  const lightAmber = new THREE.MeshStandardMaterial({ color: '#ffaa00', emissive: '#ffaa00', emissiveIntensity: 0.4, roughness: 0.2 });
  const podL = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.2), lightBlue);
  podL.position.set(-0.34, 1.85, 0.1);
  const podR = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.2), lightAmber);
  podR.position.set(0.34, 1.85, 0.1);
  g.add(podL, podR);

  return { group: g, lights: [lightBlue, lightAmber] };
}

/** Build a sleek F1 TV Broadcast Helicopter with spinning rotors and strobes. */
function buildBroadcastHeli() {
  const g = new THREE.Group();
  const redMat = floodlit(new THREE.MeshPhysicalMaterial({ color: '#d41226', roughness: 0.25, metalness: 0.4, clearcoat: 0.8 }), 0.45);
  const whiteMat = std('#f3f4f6', { roughness: 0.35, metalness: 0.2 }, 0.35);
  const blackMat = std('#16181d', { roughness: 0.48, metalness: 0.45 }, 0.15);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0e1b29', roughness: 0.05, metalness: 0.88, clearcoat: 1, envMapIntensity: 1.4,
  });

  // Main fuselage
  const fuse = new THREE.Mesh(new THREE.SphereGeometry(1.55, 16, 12), whiteMat);
  fuse.scale.set(0.92, 0.88, 2.2); g.add(fuse);
  const redCap = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.9, 3.2), redMat);
  redCap.position.set(0, 0.72, -0.35); g.add(redCap);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.25, 14, 10), glassMat);
  canopy.scale.set(0.95, 0.72, 1.25); canopy.position.set(0, 0.15, 1.75); g.add(canopy);

  // Tail boom + stabilizers
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.48, 6.2, 8).rotateX(Math.PI / 2), redMat);
  boom.position.set(0, 0.42, -4.6); g.add(boom);
  const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 0.95), blackMat);
  vFin.position.set(0, 0.98, -7.5); vFin.rotation.x = -0.28; g.add(vFin);
  const hFin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.55), whiteMat);
  hFin.position.set(0, 0.45, -6.2); g.add(hFin);

  // Landing skids
  for (const sx of [-1.25, 1.25]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.2, 6).rotateX(Math.PI / 2), blackMat);
    skid.position.set(sx, -1.45, 0.25); g.add(skid);
    for (const sz of [-1.0, 1.1]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 6), blackMat);
      strut.position.set(sx * 0.72, -0.95, sz); strut.rotation.z = sx > 0 ? 0.5 : -0.5; g.add(strut);
    }
  }

  // Nose camera gimbal
  const gimbal = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), blackMat);
  gimbal.position.set(0, -0.82, 2.55); g.add(gimbal);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.2, 10).rotateX(Math.PI / 2), glassMat);
  lens.position.set(0, -0.82, 2.9); g.add(lens);

  // Main 4-blade rotor
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.75, 0.05);
  mainRotor.add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.7, 8), blackMat).translateY(-0.32));
  const bladeMat = new THREE.MeshStandardMaterial({ color: '#181a1e', roughness: 0.4, metalness: 0.5, transparent: true, opacity: 0.88 });
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 11.4), bladeMat);
    b.rotation.y = (i * Math.PI) / 2;
    mainRotor.add(b);
  }
  g.add(mainRotor);

  // Tail rotor
  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.26, 1.05, -7.65);
  for (let i = 0; i < 2; i++) {
    const tb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 1.9), bladeMat);
    tb.rotation.x = (i * Math.PI) / 2;
    tailRotor.add(tb);
  }
  g.add(tailRotor);

  // Wingtip / skid strobes
  const strobeRed = new THREE.MeshStandardMaterial({ color: '#ff2020', emissive: '#ff2020', emissiveIntensity: 3.0 });
  const strobeGreen = new THREE.MeshStandardMaterial({ color: '#20ff66', emissive: '#20ff66', emissiveIntensity: 3.0 });
  const sr = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), strobeRed); sr.position.set(-1.35, -1.35, 2.7);
  const sg = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), strobeGreen); sg.position.set(1.35, -1.35, 2.7);
  const st = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), strobeRed); st.position.set(0, 1.95, -7.65);
  g.add(sr, sg, st);

  return { group: g, mainRotor, tailRotor, strobeRed, strobeGreen };
}

function coneLightTexture() {
  return canvasTex(64, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,246,216,0.65)');
    g.addColorStop(0.35, 'rgba(255,240,196,0.22)');
    g.addColorStop(1, 'rgba(255,232,175,0.0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
}

export function buildRaceAtmosphere(scene, track, stands = [], env = null, { circuitId = 'sh', groundAt = null } = {}) {
  const root = new THREE.Group();
  root.name = `race-atmosphere-${circuitId}`;
  scene.add(root);

  const safeY = (x, z, fallback = 0) => {
    if (typeof groundAt === 'function') {
      const y = groundAt(x, z);
      if (Number.isFinite(y)) return y;
    }
    return fallback;
  };
  const nearStand = (x, z, pad = 6) =>
    Array.isArray(stands) && stands.some((s) => s?.center && ((s.center.x - x) ** 2 + (s.center.z - z) ** 2 < ((s.radius || 25) + pad) ** 2));

  // ── 1. FIA Safety Car & Medical Car ──
  const sc = buildSafetyCar();
  const mc = buildMedicalCar();
  const N = track?.N || 0;
  let placed = false;

  if (N > 20) {
    const pitIndices = [];
    for (let i = 0; i < N; i += 2) {
      if (track.pitZone?.(i)) pitIndices.push(i);
    }
    const candidates = [];
    if (pitIndices.length) {
      const lastPit = pitIndices[pitIndices.length - 1];
      const firstPit = pitIndices[0];
      for (const offset of [6, 12, 18, 24, -6, -12]) candidates.push((lastPit + offset + N) % N);
      for (const offset of [-6, -12, -18, 6]) candidates.push((firstPit + offset + N) % N);
    } else {
      for (let i = 0; i < Math.min(180, N); i += 10) candidates.push(i);
    }

    const prefSide = track.pitLeft ? 1 : -1;
    for (const k of candidates) {
      if (track.skipScenery?.(k)) continue;
      if ((track.pts[k]?.y ?? 0) > 1.5) continue;
      for (const side of [prefSide, -prefSide]) {
        const hw = track.widthAt ? track.widthAt(k) : (track.hw || 7.5);
        const off = hw + 4.8;
        const p = track.pts[k], n = track.nor[k], t = track.tan[k];
        const x = p.x + n.x * side * off;
        const z = p.z + n.z * side * off;
        const x2 = x - t.x * 11.5;
        const z2 = z - t.z * 11.5;
        if (nearStand(x, z, 5) || nearStand(x2, z2, 5)) continue;
        if (track.distTo && (track.distTo(x, z, 4) < hw + 3.5 || track.distTo(x2, z2, 4) < hw + 3.5)) continue;

        const yaw = Math.atan2(t.x, t.z);
        sc.group.position.set(x, safeY(x, z, p.y), z);
        sc.group.rotation.y = yaw;
        mc.group.position.set(x2, safeY(x2, z2, p.y), z2);
        mc.group.rotation.y = yaw;
        root.add(sc.group, mc.group);
        placed = true;
        break;
      }
      if (placed) break;
    }
  }

  // ── 2. TV Broadcast Helicopter ──
  const heli = buildBroadcastHeli();
  let cx = 0, cz = 0, rx = 280, rz = 240, baseAlt = 112;
  if (N > 10) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, sumY = 0;
    for (let i = 0; i < N; i += 8) {
      const p = track.pts[i];
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
      sumY += p.y || 0;
    }
    cx = (minX + maxX) * 0.5;
    cz = (minZ + maxZ) * 0.5;
    rx = THREE.MathUtils.clamp((maxX - minX) * 0.36, 180, 440);
    rz = THREE.MathUtils.clamp((maxZ - minZ) * 0.36, 160, 400);
    baseAlt = (sumY / Math.max(1, Math.ceil(N / 8))) + 114;
  }
  root.add(heli.group);

  // ── 3. Paddock Team Transporter Trucks & Hospitality Motorhomes ──
  if (N > 20 && track.pitZone) {
    const pitIdx = [];
    for (let i = 0; i < N; i += 3) if (track.pitZone(i)) pitIdx.push(i);
    if (pitIdx.length >= 4) {
      const mid = pitIdx[Math.floor(pitIdx.length / 2)];
      const pMid = track.pts[mid], tMid = track.tan[mid], nMid = track.nor[mid];
      const outSide = track.pitLeft ? 1 : -1;
      const outX = nMid.x * outSide, outZ = nMid.z * outSide;
      const yawAlong = Math.atan2(tMid.x, tMid.z);

      // Search for a clear open row behind the pit zone (farther than 34m from track)
      let rowBaseX = 0, rowBaseZ = 0, foundRow = false;
      for (const distOut of [68, 84, 102, 122]) {
        const bx = pMid.x + outX * distOut;
        const bz = pMid.z + outZ * distOut;
        let clearCount = 0;
        for (let s = -4; s <= 4; s++) {
          const sx = bx + tMid.x * s * 14;
          const sz = bz + tMid.z * s * 14;
          if (!nearStand(sx, sz, 9) && (!track.distTo || track.distTo(sx, sz, 4) > 34)) clearCount++;
        }
        if (clearCount >= 6) {
          rowBaseX = bx; rowBaseZ = bz; foundRow = true;
          break;
        }
      }

      if (foundRow) {
        const cabGeo = new THREE.BoxGeometry(2.55, 2.8, 2.9).translate(0, 1.8, 8.2);
        const trailerGeo = new THREE.BoxGeometry(2.55, 3.35, 13.6).translate(0, 2.35, -0.3);
        const stripeGeo = new THREE.BoxGeometry(2.62, 0.45, 13.4).translate(0, 2.65, -0.3);
        const wheelGeo = safeMerge([
          new THREE.CylinderGeometry(0.5, 0.5, 2.65, 8).rotateZ(Math.PI / 2).translate(0, 0.5, 8.0),
          new THREE.CylinderGeometry(0.5, 0.5, 2.65, 8).rotateZ(Math.PI / 2).translate(0, 0.5, 5.2),
          new THREE.CylinderGeometry(0.5, 0.5, 2.65, 8).rotateZ(Math.PI / 2).translate(0, 0.5, -4.6),
          new THREE.CylinderGeometry(0.5, 0.5, 2.65, 8).rotateZ(Math.PI / 2).translate(0, 0.5, -5.9),
        ], false);

        const truckMat = floodlit(new THREE.MeshStandardMaterial({ roughness: 0.36, metalness: 0.25 }), 0.4);
        const stripeMat = floodlit(new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.2 }), 0.55);
        const tyreDark = std('#1a1c20', { roughness: 0.85 }, 0.1);

        const truckSlots = [];
        for (let i = 0; i < TEAMS.length; i++) {
          const along = (i - (TEAMS.length - 1) / 2) * 10.5;
          const tx = rowBaseX + tMid.x * along;
          const tz = rowBaseZ + tMid.z * along;
          if (nearStand(tx, tz, 9)) continue;
          if (track.distTo && track.distTo(tx, tz, 4) <= 34) continue;
          truckSlots.push({ x: tx, z: tz, team: TEAMS[i] });
        }

        if (truckSlots.length > 0) {
          const imCab = new THREE.InstancedMesh(cabGeo, truckMat, truckSlots.length);
          const imTrl = new THREE.InstancedMesh(trailerGeo, truckMat, truckSlots.length);
          const imStr = new THREE.InstancedMesh(stripeGeo, stripeMat, truckSlots.length);
          const imWhl = new THREE.InstancedMesh(wheelGeo, tyreDark, truckSlots.length);
          const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
          const up = new THREE.Vector3(0, 1, 0);
          const col = new THREE.Color();
          const yawPerp = Math.atan2(outX, outZ);

          truckSlots.forEach((slot, i) => {
            pos.set(slot.x, safeY(slot.x, slot.z, pMid.y), slot.z);
            q.setFromAxisAngle(up, yawPerp);
            m.compose(pos, q, one);
            imCab.setMatrixAt(i, m); imTrl.setMatrixAt(i, m); imStr.setMatrixAt(i, m); imWhl.setMatrixAt(i, m);
            const [c0, , c2] = slot.team.livery || [slot.team.color, '#1b1b1f', slot.team.color];
            imCab.setColorAt(i, col.set(c0));
            imTrl.setColorAt(i, col.set(c0));
            imStr.setColorAt(i, col.set(c2 || slot.team.color));
          });
          imCab.castShadow = imTrl.castShadow = false;
          imCab.receiveShadow = imTrl.receiveShadow = true;
          root.add(imCab, imTrl, imStr, imWhl);

          // 2-story glass Hospitality Motorhomes behind the truck row
          const hospGlass = new THREE.MeshStandardMaterial({
            color: '#6b8aa6', roughness: 0.08, metalness: 0.8, envMapIntensity: 1.35,
            emissive: '#ffd296', emissiveIntensity: 0,
          });
          nightEmissives.push({ m: hospGlass, max: 0.65 });
          const hospBody = std('#e8ebef', { roughness: 0.42, metalness: 0.15 }, 0.35);
          const hospDark = std('#252830', { roughness: 0.48, metalness: 0.45 }, 0.15);

          for (let h = 0; h < 3; h++) {
            const along = (h - 1) * 32;
            const hx = rowBaseX + outX * 26 + tMid.x * along;
            const hz = rowBaseZ + outZ * 26 + tMid.z * along;
            if (nearStand(hx, hz, 10)) continue;
            if (track.distTo && track.distTo(hx, hz, 4) <= 34) continue;
            const mg = new THREE.Group();
            mg.position.set(hx, safeY(hx, hz, pMid.y), hz);
            mg.rotation.y = yawAlong;
            const base = new THREE.Mesh(new THREE.BoxGeometry(20, 7.6, 12), hospBody);
            base.position.y = 3.8; base.castShadow = false; base.receiveShadow = true;
            const win = new THREE.Mesh(new THREE.BoxGeometry(19.2, 5.4, 12.16), hospGlass);
            win.position.y = 4.2;
            const roof = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.55, 13.6), hospDark);
            roof.position.y = 7.85; roof.castShadow = false;
            mg.add(base, win, roof);
            root.add(mg);
          }
        }
      }
    }
  }

  // ── 4. Night Volumetric Floodlight Cones ──
  let coneMat = null;
  let coneMesh = null;
  const poles = env?.polePositions;
  if (Array.isArray(poles) && poles.length > 0) {
    const coneH = 27;
    const coneGeo = new THREE.ConeGeometry(13.5, coneH, 12, 1, true);
    coneGeo.translate(0, -coneH * 0.5, 0);
    coneGeo.rotateX(-0.28);
    coneMat = new THREE.MeshBasicMaterial({
      map: coneLightTexture(),
      color: '#fff2d0',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    coneMesh = new THREE.InstancedMesh(coneGeo, coneMat, poles.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < poles.length; i++) {
      const pl = poles[i];
      pos.set(pl.x, pl.y, pl.z);
      q.setFromAxisAngle(up, pl.yaw || 0);
      coneMesh.setMatrixAt(i, m.compose(pos, q, one));
    }
    coneMesh.frustumCulled = false;
    coneMesh.visible = false;
    root.add(coneMesh);
  }

  let t = 0;
  const tmpPos = new THREE.Vector3();
  const tmpNext = new THREE.Vector3();
  const tmpFwd = new THREE.Vector3();

  function heliPosAt(ang, out) {
    const mod = 1 + 0.16 * Math.sin(ang * 2);
    const x = cx + Math.cos(ang) * rx * mod;
    const z = cz + Math.sin(ang) * rz;
    const y = baseAlt + Math.sin(ang * 3) * 8;
    return out.set(x, y, z);
  }

  return {
    update(dt = 0) {
      const step = Math.min(Math.max(dt, 0), 0.1);
      t += step;

      // Pulse Safety Car & Medical Car flashing roof LED bars
      if (placed) {
        const scPhase = Math.sin(t * 11.5);
        sc.lights[0].emissiveIntensity = scPhase > 0 ? 3.2 : 0.2;
        sc.lights[1].emissiveIntensity = scPhase <= 0 ? 3.2 : 0.2;

        const mcPhase = Math.sin(t * 13.0 + 1.2);
        mc.lights[0].emissiveIntensity = mcPhase > 0 ? 3.4 : 0.2;
        mc.lights[1].emissiveIntensity = mcPhase <= 0 ? 3.4 : 0.2;
      }

      // Broadcast Helicopter orbit, rotors, banking, and strobes
      const ang = t * 0.11;
      heliPosAt(ang, tmpPos);
      heliPosAt(ang + 0.04, tmpNext);
      tmpFwd.subVectors(tmpNext, tmpPos).normalize();
      heli.group.position.copy(tmpPos);
      heli.group.rotation.order = 'YXZ';
      heli.group.rotation.y = Math.atan2(tmpFwd.x, tmpFwd.z);
      heli.group.rotation.x = 0.08;
      heli.group.rotation.z = -0.22 - 0.08 * Math.sin(ang * 2);
      heli.mainRotor.rotation.y += step * 26;
      heli.tailRotor.rotation.x += step * 42;
      const strobeOn = Math.sin(t * 8.5) > 0.72;
      heli.strobeRed.emissiveIntensity = strobeOn ? 5.5 : 0.25;
      heli.strobeGreen.emissiveIntensity = strobeOn ? 0.35 : 2.6;

      // Fade volumetric floodlight cones smoothly with night intensity
      if (coneMesh && coneMat) {
        const nv = night?.value ?? 0;
        if (nv > 0.01) {
          coneMesh.visible = true;
          coneMat.opacity = Math.min(0.22, nv * 0.22);
        } else {
          coneMesh.visible = false;
        }
      }
    },
  };
}
