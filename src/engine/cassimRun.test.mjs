import { readFile } from 'node:fs/promises';
import { AnimationMixer, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';

async function loadCassimSkeleton() {
  const asset = await readFile(new URL('../../public/models/cassim-mixamo.glb', import.meta.url));
  const jsonLength = asset.readUInt32LE(12);
  const binaryOffset = 20 + jsonLength;
  const document = JSON.parse(asset.toString('utf8', 20, binaryOffset));

  // Keep the baked animation and joints, without decoding textures in Node.
  for (const node of document.nodes) {
    delete node.mesh;
    delete node.skin;
  }
  const json = Buffer.from(JSON.stringify(document));
  const padding = Buffer.alloc((4 - json.length % 4) % 4, ' ');
  const glb = Buffer.concat([asset.subarray(0, 20), json, padding, asset.subarray(binaryOffset)]);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(json.length + padding.length, 12);
  return new GLTFLoader().parseAsync(new Uint8Array(glb).buffer, '');
}

it('keeps Cassim’s running knees under his hips through the exported stride', async () => {
  const { scene, animations } = await loadCassimSkeleton();
  const run = animations.find((clip) => clip.name === 'PilotRun');
  if (!run) throw new Error('Cassim’s exported Run clip is missing');

  const joints = ['mixamorigLeftUpLeg', 'mixamorigRightUpLeg', 'mixamorigLeftLeg', 'mixamorigRightLeg'].map((name) => {
    const joint = scene.getObjectByName(name);
    if (!joint) throw new Error(`Cassim’s exported ${name} joint is missing`);
    return joint;
  });
  const point = new Vector3();
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(run).play();

  let widestKneeToHipRatio = 0;
  let largestOutwardOffset = 0;
  let narrowestKneeWidth = Infinity;
  for (let sample = 0; sample < 80; sample++) {
    mixer.setTime((sample / 80) * run.duration);
    const [leftHip, rightHip, leftKnee, rightKnee] = joints.map((joint) => joint.getWorldPosition(point).x);
    const kneeWidth = leftKnee - rightKnee;
    widestKneeToHipRatio = Math.max(widestKneeToHipRatio, kneeWidth / (leftHip - rightHip));
    largestOutwardOffset = Math.max(largestOutwardOffset, leftKnee - leftHip, rightHip - rightKnee);
    narrowestKneeWidth = Math.min(narrowestKneeWidth, kneeWidth);
  }

  expect(widestKneeToHipRatio).toBeLessThan(1.1);
  expect(largestOutwardOffset).toBeLessThan(0.02);
  expect(narrowestKneeWidth).toBeGreaterThan(0.10);
});
