import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

// The teal inlays in the suit and glove carry the team colour. Leave neutral
// thread, suede, rubber and the baked occlusion in the finger folds intact.
export function raceFabric(source, accent) {
  const material = source.clone();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.gloveAccent = { value: accent };
    shader.fragmentShader = 'uniform vec3 gloveAccent;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        float inlay = smoothstep(0.04, 0.18, diffuseColor.g - diffuseColor.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, gloveAccent * diffuseColor.g, inlay);
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        // Soft reflected light inside the shaded cockpit.
        totalEmissiveRadiance += diffuseColor.rgb * (0.22 + 0.16 * max(normal.y, 0.0));
      `);
  };
  return material;
}

// The hand turns with the rim. Carry the wrist's displacement along the
// sleeve, fading it out at the elbow. Rotating each joint about the hub
// instead would swing the middle of the forearm through the cockpit wall.
const JOINTS = [
  ['Wrist', 0.09],
  ['Cuff', 0.30],
  ['Sleeve', 0.60],
  ['Elbow', 1],
];

export function attachDriverGloves(pivot, scene, accent) {
  const arms = [];
  const fabric = raceFabric(scene.getObjectByName('RacingGauntlet').material, accent);
  for (const side of [1, -1]) {
    const arm = clone(scene);
    arm.scale.x = side;
    const mesh = arm.getObjectByName('RacingGauntlet');
    mesh.material = fabric;
    const joints = JOINTS.map(([name, weight]) => {
      const bone = arm.getObjectByName(name);
      return { bone, rest: bone.position.clone(), weight };
    });
    arms.push({ joints, side, skeleton: mesh.skeleton });
    pivot.add(arm);
  }

  return {
    update(angle) {
      const cos = Math.cos(angle), sin = Math.sin(angle);
      for (const { joints, side } of arms) {
        const wrist = joints[0].rest;
        const s = side * sin;
        const dx = (cos - 1) * wrist.x - s * wrist.y;
        const dy = s * wrist.x + (cos - 1) * wrist.y;
        for (const { bone, rest, weight } of joints) {
          const x = rest.x + dx * (1 - weight);
          const y = rest.y + dy * (1 - weight);
          // Convert from the fixed column to the turning wheel's local space.
          bone.position.set(cos * x + s * y, cos * y - s * x, rest.z);
          bone.rotation.z = -side * angle * weight;
        }
      }
    },
    dispose() {
      for (const { skeleton } of arms) skeleton.dispose();
      fabric.dispose();
    },
  };
}
