import * as THREE from 'three';
import { buildCars } from '../engine/cars.js';
import { buildControlLine, buildStartGrid, startLineSvg } from './circuit-kit.js';
import { buildEnvironment } from '../engine/environment.js';
import { std } from '../engine/util.js';

/** Convert [x0, n0, x1, n1] bounds into a closed 4-corner venue rectangle. */
export function venueFromBounds([x0, n0, x1, n1]) {
  return [x0, n0, x1, n0, x1, n1, x0, n1];
}

/** Skip track edge markings where the pit entry/exit merges within `dist` of the main track. */
export function pitEdgeSkip(pitAt, dist = 3.4, { side = -1, inset = 0.4 } = {}) {
  const s = side > 0 ? 1 : -1;
  return (i, curSide, layout) => {
    if (curSide !== side) return false;
    const p = layout.pts[i].clone().addScaledVector(layout.nor[i], s * (layout.widthAt(i) - inset));
    return (pitAt(p.x, p.z)?.d ?? Infinity) < dist;
  };
}

/** Build F1 starting grid, optional start/finish control line, and minimap SVG start line. */
export function placeStartControl(scene, track, turns, {
  startTurn,
  startIndex,
  finishIndex,
  controlName = null,
  slots = 22,
  offset = 0,
  minimapWidth,
} = {}) {
  const grid = buildStartGrid(scene, track, turns, offset, { startTurn, startIndex, slots });
  const idx = grid?.index ?? startIndex;
  if (controlName) {
    buildControlLine(scene, track, finishIndex ?? idx, controlName);
  }
  return {
    start: idx,
    minimapStartLine: startLineSvg(track, idx, minimapWidth),
  };
}

/** Per-frame visibility toggle for pitbuilding interior details + optional auxiliary updater. */
export function pitDetailUpdater(pitb, { radius = 260, onUpdate = null } = {}) {
  const _closest = new THREE.Vector3();
  return (dt, camera) => {
    onUpdate?.(dt, camera);
    pitb.axis.closestPointToPoint(camera.position, true, _closest);
    const near = camera.position.distanceTo(_closest) < radius;
    if (pitb.detail[0].visible !== near) {
      for (const m of pitb.detail) m.visible = near;
    }
  };
}

/**
 * Define a circuit module with standardized metadata defaults, declarative environment setup,
 * car traffic initialization, and optional async data prefetch integration.
 */
export function defineCircuit(def) {
  const trueNorth = def.TRUE_NORTH ?? [0, 1];
  const profile = {
    defaultNight: false,
    landmarks: [],
    ...def,
    TRUE_NORTH: trueNorth,
    minimap: def.minimap ? { orient: 'north-up', ...def.minimap } : undefined,
    async build(scene, ctx) {
      const built = await def.setup(scene, { ...ctx, profile });
      let env = built.env;
      const envCfg = built.envOpts ?? def.envOpts;
      if (!env && envCfg) {
        const cfg = typeof envCfg === 'function' ? envCfg(built) : envCfg;
        env = buildEnvironment(scene, built.track, built.stands, ctx.renderer, {
          center: profile.center,
          trueNorth,
          poles: false,
          ...cfg,
        });
        if (built.hideGround || def.hideGround) {
          env.ground.visible = false;
        } else if (built.groundColor ?? def.groundColor) {
          env.ground.material.dispose();
          env.ground.material = std(built.groundColor ?? def.groundColor, { depthWrite: false }, 0.08);
        }
        built.onEnv?.(env);
        const shadowBias = built.shadowBias ?? def.shadowBias;
        if (shadowBias != null) env.sun.shadow.normalBias = shadowBias;
        if (built.glows?.length) env.glows.push(...built.glows);
      }
      const cars = built.cars ?? buildCars(scene, built.track, undefined, ctx.brand);
      const {
        envOpts: _eo,
        hideGround: _hg,
        groundColor: _gc,
        shadowBias: _sb,
        glows: _gl,
        onEnv: _oe,
        ...rest
      } = built;
      return {
        ...rest,
        env,
        cars,
      };
    },
  };
  return profile;
}
