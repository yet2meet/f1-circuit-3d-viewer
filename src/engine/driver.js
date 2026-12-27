import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createCockpitWheel } from './cockpit-wheel.js';
import { raceFabric } from './driver-gloves.js';
import { canvasTex } from './util.js';

let driverAssets;

function loadDriver() {
  if (!driverAssets) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    driverAssets = Promise.all([
      loader.loadAsync('./models/racing-driver.glb'),
      loader.loadAsync('./models/racing-glove.glb'),
    ]).catch((error) => {
      driverAssets = null;
      throw error;
    });
  }
  return driverAssets;
}

// The shell UV seam is at the back. Both sides read upright from outside.
function paintHelmet(texture, driver) {
  const [base, stripe, trim] = driver.helmet;
  const ctx = texture.image.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 1024, 512);
  for (const x of [0, 1024]) {
    ctx.save();
    ctx.translate(x, 0);
    if (x) ctx.scale(-1, 1);
    for (const [color, y, width] of [
      [stripe, 56, 51], [trim, 91, 10], ['#151820', 132, 13],
      [stripe, 292, 115], [trim, 353, 9], ['#141822', 410, 29],
    ]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      // Bleed the mirrored stripes past the UV seam at the back.
      ctx.moveTo(-16, y);
      ctx.bezierCurveTo(190, y + 35, 310, y - 75, 524, y + 45);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 1024, 15);
  ctx.fillStyle = '#141821';
  ctx.fillRect(0, 137, 1024, 37);
  ctx.fillStyle = '#f4f7fa';
  ctx.font = 'italic 900 30px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(driver.code, 512, 166);
  ctx.font = 'italic 900 98px Arial';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#10121c';
  ctx.lineWidth = 12;
  for (const x of [157, 867]) {
    ctx.strokeText(driver.num, x, 289);
    ctx.fillText(driver.num, x, 289);
  }
  texture.needsUpdate = true;
}

// A single close-up rig follows the selected car, or the closest car when
// exploring on foot. Distant cars keep their cheap instanced helmets.
export function createDriver(scene, prepareMaterials) {
  const root = new THREE.Group();
  root.name = 'driver';
  root.visible = false;
  scene.add(root);
  const paint = canvasTex(1024, 512, () => {});
  paint.flipY = false;
  let wheel, helmet, shell, suit, currentCar, paintedDriver;
  let disposed = false;

  loadDriver().then(([asset, glove]) => {
    if (disposed) return;
    const body = asset.scene.clone();
    wheel = createCockpitWheel(root, glove.scene);
    suit = body.getObjectByName('Nomex');
    suit.material = raceFabric(suit.material, wheel.accent);
    helmet = body.getObjectByName('Helmet');
    shell = body.getObjectByName('Shell');
    shell.material = shell.material.clone();
    shell.material.map = paint;
    root.add(body);
    // The rig arrives after the circuit's precompile. Queue its skinning
    // programs with the same lighting before the first camera switch.
    prepareMaterials(root);
  }).catch((error) => {
    console.error('Could not load driver', error);
  });

  return {
    update(dt, cars, camera, mode, followIdx) {
      if (!helmet) return mode === 'cockpit' ? followIdx : -1;
      let index = followIdx;
      if (mode === 'free') {
        index = -1;
        let nearest = 24 ** 2;
        for (let i = 0; i < cars.list.length; i++) {
          const d = camera.position.distanceToSquared(cars.list[i].pos);
          if (d < nearest) {
            nearest = d;
            index = i;
          }
        }
      }
      const car = cars.list[index];
      root.visible = Boolean(car && camera.position.distanceToSquared(car.pos) < 35 ** 2);
      if (!root.visible) {
        currentCar = null;
        return -1;
      }

      const anchors = cars.getAnchors();
      const reset = currentCar !== car;
      root.position.copy(car.g.position);
      root.quaternion.copy(car.g.quaternion);
      wheel.update(dt, car, anchors.wheelPos, reset);
      if (paintedDriver !== car.driver) {
        paintHelmet(paint, car.driver);
        paintedDriver = car.driver;
      }
      currentCar = car;
      helmet.visible = mode !== 'cockpit';
      helmet.position.fromArray(anchors.helmetPos);
      helmet.rotation.set(car.braking * 0.055, car.steer * 0.48, -car.steer * 0.12, 'YXZ');
      return index;
    },
    dispose() {
      disposed = true;
      scene.remove(root);
      wheel?.dispose();
      suit?.material.dispose();
      shell?.material.dispose();
      paint.dispose();
    },
  };
}
