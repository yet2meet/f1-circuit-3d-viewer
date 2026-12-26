// Loader & InstancedMesh adapter for the ready-made 2026-spec Formula F226 GLB model.
// Asset: "Formula F226" by CarlosCG31 (CC BY 4.0), web-packed via BadCodesGG/interactive-f1.
// See public/models/SOURCES.md for full attribution.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let _cachedPromise = null;

/** De-quantize & transform a mesh geometry into plain non-indexed Float32 attributes. */
function extractFloatGeo(mesh, worldMat, origin = null) {
  const src = mesh.geometry;
  if (!src?.attributes?.position) return null;

  const nonIdx = src.index ? src.toNonIndexed() : src;
  const posAttr = nonIdx.attributes.position;
  const count = posAttr.count;
  const posArr = new Float32Array(count * 3);
  const nrmArr = new Float32Array(count * 3);

  const v = new THREE.Vector3();
  const nrmMat = new THREE.Matrix3().getNormalMatrix(worldMat);
  const nrmAttr = nonIdx.attributes.normal;
  const ox = origin ? origin.x : 0;
  const oy = origin ? origin.y : 0;
  const oz = origin ? origin.z : 0;

  for (let i = 0; i < count; i++) {
    v.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(worldMat);
    posArr[i * 3] = v.x - ox;
    posArr[i * 3 + 1] = v.y - oy;
    posArr[i * 3 + 2] = v.z - oz;
    if (nrmAttr) {
      v.set(nrmAttr.getX(i), nrmAttr.getY(i), nrmAttr.getZ(i)).applyMatrix3(nrmMat).normalize();
      nrmArr[i * 3] = v.x;
      nrmArr[i * 3 + 1] = v.y;
      nrmArr[i * 3 + 2] = v.z;
    }
  }

  const uvArr = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const lx = posArr[i * 3];
    const ly = posArr[i * 3 + 1];
    const lz = posArr[i * 3 + 2];
    uvArr[i * 2] = lz * 1.6;
    uvArr[i * 2 + 1] = (lx + ly) * 1.6;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  if (nrmAttr) g.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
  else g.computeVertexNormals();
  g.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  if (nonIdx !== src) nonIdx.dispose();
  return g;
}

function safeMerge(list) {
  if (!list.length) return null;
  const merged = mergeGeometries(list, false);
  for (const g of list) g.dispose();
  return merged;
}

/** Build thin left & right sidewall compound stripe rings matching a wheel's dimensions. */
function makeStripeRings(halfW, radius) {
  const outerR = radius * 0.78;
  const innerR = radius * 0.70;
  const ringL = new THREE.RingGeometry(innerR, outerR, 32);
  ringL.rotateY(Math.PI / 2);
  ringL.translate(halfW + 0.004, 0, 0);
  const ringR = new THREE.RingGeometry(innerR, outerR, 32);
  ringR.rotateY(-Math.PI / 2);
  ringR.translate(-halfW - 0.004, 0, 0);
  const norm = (g) => {
    const ni = g.index ? g.toNonIndexed() : g;
    if (!ni.attributes.normal) ni.computeVertexNormals();
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', ni.attributes.position.clone());
    out.setAttribute('normal', ni.attributes.normal.clone());
    out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ni.attributes.position.count * 2), 2));
    ni.dispose();
    if (ni !== g) g.dispose();
    return out;
  };
  return safeMerge([norm(ringL), norm(ringR)]);
}

function classifyMaterial(matName = '', groupName = '') {
  const m = matName.toLowerCase();
  if (groupName === 'rain-light' || m.includes('redlight')) return 'redlight';
  if (m.includes('bodylivery')) return 'paint';
  if (m.includes('rearwinglivery')) return 'rearWing';
  if (m.includes('frontwinglivery')) return 'frontWing';
  if (m.includes('rearendplatelivery')) return 'rearEndplate';
  if (m.includes('frontendplatelivery')) return 'frontEndplate';
  if (m.includes('aerolivery')) return 'aero';
  if (m.includes('tyre')) return 'tyre';
  if (m.includes('cover')) return 'cover';
  if (m.includes('metal')) return 'metal';
  return 'carbon';
}

function topGroupName(obj, root) {
  let cur = obj;
  while (cur && cur.parent && cur.parent !== root) cur = cur.parent;
  return cur?.name || '';
}

const WHEEL_NAMES = new Set([
  'front-left-wheel',
  'front-right-wheel',
  'rear-left-wheel',
  'rear-right-wheel',
]);

/** Load & normalize public/models/f226.glb once, returning merged InstancedMesh-ready geometries. */
export function loadF1CarGLB(url = './models/f226.glb') {
  if (_cachedPromise) return _cachedPromise;

  _cachedPromise = new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(
      url,
      (gltf) => {
        try {
          const root = gltf.scene;
          root.updateMatrixWorld(true);

          // Step 1: Detect primary length axis and normalize to +Z forward, length 5.6m, bottom at y = 0.
          const rawBox = new THREE.Box3().setFromObject(root);
          const rawSize = rawBox.getSize(new THREE.Vector3());
          const wrapper = new THREE.Group();
          wrapper.add(root);

          if (rawSize.x > rawSize.z) {
            root.rotation.y = Math.PI / 2;
          }
          wrapper.updateMatrixWorld(true);

          const fw = root.getObjectByName('front-wing');
          const rw = root.getObjectByName('rear-wing');
          if (fw && rw) {
            const fwC = new THREE.Box3().setFromObject(fw).getCenter(new THREE.Vector3());
            const rwC = new THREE.Box3().setFromObject(rw).getCenter(new THREE.Vector3());
            if (fwC.z < rwC.z) {
              root.rotation.y += Math.PI;
              wrapper.updateMatrixWorld(true);
            }
          }

          const alignedBox = new THREE.Box3().setFromObject(wrapper);
          const alignedSize = alignedBox.getSize(new THREE.Vector3());
          const targetLen = 5.6;
          const scale = targetLen / Math.max(0.01, alignedSize.z);
          root.scale.multiplyScalar(scale);
          wrapper.updateMatrixWorld(true);

          const scaledBox = new THREE.Box3().setFromObject(wrapper);
          const center = scaledBox.getCenter(new THREE.Vector3());
          root.position.set(-center.x, -scaledBox.min.y, -center.z);
          wrapper.updateMatrixWorld(true);

          // Step 2: Locate wheel centers from the TYRE mesh specifically (ignoring inner brake ducts/winglets)
          // so spinning axles and Pirelli sidewall stripes sit strictly flush with the rubber.
          const wheelCenters = {};
          const wheelRadii = {};
          const wheelMinX = {};
          const wheelMaxX = {};
          for (const wn of WHEEL_NAMES) {
            const node = root.getObjectByName(wn);
            if (!node) continue;
            const tyreBox = new THREE.Box3();
            node.traverse((obj) => {
              if (!obj.isMesh) return;
              const matName = Array.isArray(obj.material) ? (obj.material[0]?.name || '') : (obj.material?.name || '');
              if (matName.toLowerCase().includes('tyre')) {
                tyreBox.expandByObject(obj);
              }
            });
            const wb = tyreBox.isEmpty() ? new THREE.Box3().setFromObject(node) : tyreBox;
            const wc = wb.getCenter(new THREE.Vector3());
            const ws = wb.getSize(new THREE.Vector3());
            wheelCenters[wn] = wc;
            wheelRadii[wn] = Math.max(ws.y, ws.z) * 0.5;
            wheelMinX[wn] = wb.min.x - wc.x;
            wheelMaxX[wn] = wb.max.x - wc.x;
          }

          const getCenter = (name, fallback) => {
            const node = root.getObjectByName(name);
            if (!node) return fallback;
            const c = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
            return [c.x, c.y, c.z];
          };
          const rearLightPos = getCenter('rain-light', [0, 0.34, -2.68]);

          // Compute exact anchor bounds from F226's own cameras & cockpit nodes
          const camNode = root.getObjectByName('cameras');
          let tcamPos = [0, 0.99, -0.34];
          if (camNode) {
            const cb = new THREE.Box3().setFromObject(camNode);
            const cc = cb.getCenter(new THREE.Vector3());
            tcamPos = [cc.x, cb.max.y + 0.025, cc.z];
          }
          // Static GLB steering wheel nodes excluded from merged cockpit mesh so the animated hero wheel replaces them cleanly
          const STATIC_WHEEL_NODES = new Set(['Object_113', 'Object_115', 'Object_117', 'Object_119', 'Object_121']);
          const swNode = root.getObjectByName('Object_113');
          let wheelPos = [0, 0.63, 0.65];
          if (swNode) {
            const swc = new THREE.Box3().setFromObject(swNode).getCenter(new THREE.Vector3());
            wheelPos = [swc.x, swc.y, swc.z];
          }
          // Driver eye strictly 0.56 m BEHIND the steering wheel, looking straight over the wheel & down the nose
          const cockpitEye = [0, wheelPos[1] + 0.14, wheelPos[2] - 0.56];
          // The cockpit group also contains the steering column all the way to
          // the front axle. Use the same seat reference for both driver LODs.
          const helmetPos = [cockpitEye[0], cockpitEye[1] + 0.01, cockpitEye[2] - 0.004];

          // Step 3: Partition all meshes into semantic InstancedMesh buckets.
          const bodyBuckets = {
            paint: [], rearWing: [], frontWing: [], rearEndplate: [], frontEndplate: [], aero: [],
            carbon: [], metal: [], cover: [], redlight: [],
          };
          const wheelBuckets = {
            'front-left-wheel': { tyre: [], cover: [], metal: [], carbon: [] },
            'front-right-wheel': { tyre: [], cover: [], metal: [], carbon: [] },
            'rear-left-wheel': { tyre: [], cover: [], metal: [], carbon: [] },
            'rear-right-wheel': { tyre: [], cover: [], metal: [], carbon: [] },
          };

          let totalTris = 0;
          root.traverse((obj) => {
            if (!obj.isMesh) return;
            if (STATIC_WHEEL_NODES.has(obj.name) || STATIC_WHEEL_NODES.has(obj.parent?.name)) return;
            const gName = topGroupName(obj, root);
            const matName = Array.isArray(obj.material) ? (obj.material[0]?.name || '') : (obj.material?.name || '');
            const bucketKey = classifyMaterial(matName, gName);

            if (WHEEL_NAMES.has(gName) && wheelCenters[gName]) {
              const g = extractFloatGeo(obj, obj.matrixWorld, wheelCenters[gName]);
              if (!g) return;
              totalTris += g.attributes.position.count / 3;
              const wb = wheelBuckets[gName];
              if (bucketKey === 'tyre') wb.tyre.push(g);
              else if (bucketKey === 'cover') wb.cover.push(g);
              else if (bucketKey === 'metal') wb.metal.push(g);
              else wb.carbon.push(g);
            } else {
              const g = extractFloatGeo(obj, obj.matrixWorld, null);
              if (!g) return;
              // Fit the removable seat insert inside the F226 cockpit tub.
              // Its original 294 mm opening intersects both sleeves.
              if (obj.name === 'Object_111') g.scale(1.23, 1, 1);
              totalTris += g.attributes.position.count / 3;
              const target = bodyBuckets[bucketKey] || bodyBuckets.carbon;
              target.push(g);
            }
          });

          // Build clean merged geometries & exact livery bounding boxes
          const body = {};
          const bounds = {};
          const liveryKeys = new Set(['paint', 'rearWing', 'frontWing', 'rearEndplate', 'frontEndplate', 'aero']);
          for (const [k, list] of Object.entries(bodyBuckets)) {
            const m = safeMerge(list);
            if (m) {
              body[k] = m;
              if (liveryKeys.has(k)) {
                const bb = new THREE.Box3().setFromBufferAttribute(m.attributes.position);
                bounds[k] = {
                  min: [bb.min.x, bb.min.y, bb.min.z],
                  max: [bb.max.x, bb.max.y, bb.max.z],
                };
              }
            }
          }

          const wheels = {};
          const WHEEL_POS = {};
          const wheelKeyMap = {
            'front-left-wheel': 'fl',
            'front-right-wheel': 'fr',
            'rear-left-wheel': 'rl',
            'rear-right-wheel': 'rr',
          };
          for (const [wn, short] of Object.entries(wheelKeyMap)) {
            const wc = wheelCenters[wn];
            if (!wc) continue;
            WHEEL_POS[short] = [wc.x, wc.y, wc.z];
            const wb = wheelBuckets[wn];
            const tyreMerged = safeMerge(wb.tyre);
            let halfW = Math.max(Math.abs(wheelMinX[wn] || 0.16), Math.abs(wheelMaxX[wn] || 0.16));
            let rad = wheelRadii[wn] || 0.36;
            if (tyreMerged) {
              const tb = new THREE.Box3().setFromBufferAttribute(tyreMerged.attributes.position);
              halfW = Math.min(Math.abs(tb.min.x), Math.abs(tb.max.x));
              rad = Math.max(tb.max.y, tb.max.z);
            }
            // Place Pirelli stripe ring cleanly flush ONLY on the outer visible face to avoid inner wishbone clipping
            const outerSide = (short === 'fl' || short === 'rl') ? 1 : -1;
            const stripeRing = new THREE.RingGeometry(rad * 0.65, rad * 0.72, 32);
            stripeRing.rotateY(outerSide > 0 ? Math.PI / 2 : -Math.PI / 2);
            stripeRing.translate(outerSide * (halfW + 0.002), 0, 0);
            const ni = stripeRing.index ? stripeRing.toNonIndexed() : stripeRing;
            if (!ni.attributes.normal) ni.computeVertexNormals();
            const stripeClean = new THREE.BufferGeometry();
            stripeClean.setAttribute('position', ni.attributes.position.clone());
            stripeClean.setAttribute('normal', ni.attributes.normal.clone());
            stripeClean.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ni.attributes.position.count * 2), 2));
            ni.dispose();
            if (ni !== stripeRing) stripeRing.dispose();
            wheels[short] = {
              tyre: tyreMerged,
              cover: safeMerge(wb.cover),
              metal: safeMerge(wb.metal),
              carbon: safeMerge(wb.carbon),
              stripe: stripeClean,
            };
          }

          // Dispose source GLTF buffers now that merged geometries exist
          root.traverse((obj) => {
            if (obj.isMesh) {
              obj.geometry?.dispose();
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach((m) => m?.dispose?.());
            }
          });

          const finalSize = new THREE.Box3().setFromObject(new THREE.Mesh(body.paint)).getSize(new THREE.Vector3());
          const radiusAvg = (wheelRadii['front-left-wheel'] || 0.36 + (wheelRadii['rear-left-wheel'] || 0.36)) * 0.5 || 0.36;

          resolve({
            body,
            bounds,
            wheels,
            WHEEL_POS,
            wheelRadius: wheelRadii['front-left-wheel'] || radiusAvg || 0.36,
            rearLightPos,
            paintSize: [finalSize.x, finalSize.y, finalSize.z],
            totalTris: Math.round(totalTris),
            // Cockpit helmet, steering wheel, eye & T-cam offsets computed cleanly from normalized Formula F226 bounds
            helmetPos,
            wheelPos,
            cockpitEye,
            tcamPos,
            brakePos: [
              Math.abs(WHEEL_POS.fl?.[0] ?? 0.80),
              WHEEL_POS.fl?.[1] ?? 0.36,
              WHEEL_POS.fl?.[2] ?? 1.72,
            ],
          });
        } catch (err) {
          _cachedPromise = null;
          reject(err);
        }
      },
      undefined,
      (err) => {
        _cachedPromise = null;
        reject(err);
      }
    );
  });

  return _cachedPromise;
}
