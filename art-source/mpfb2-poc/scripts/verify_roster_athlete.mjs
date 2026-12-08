import fs from 'node:fs';
import * as THREE from 'file:///C:/OLYMPULSE/node_modules/three/build/three.module.js';
import { GLTFLoader } from 'file:///C:/OLYMPULSE/node_modules/three/examples/jsm/loaders/GLTFLoader.js';

if (typeof globalThis.self === 'undefined') globalThis.self = globalThis;

const targetPath = process.argv[2];
const animPath = 'C:/OLYMPULSE/art-source/mpfb2-poc/nova-poc-v3-anims.glb';

if (!targetPath) {
  console.error('Usage: node verify_roster_athlete.mjs <athlete.glb>');
  process.exit(1);
}

async function loadGLB(filePath) {
  const buf = fs.readFileSync(filePath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((resolve, reject) => new GLTFLoader().parse(ab, '', resolve, reject));
}

const animGltf = await loadGLB(animPath);
const charGltf = await loadGLB(targetPath);

let meshes = 0;
let tris = 0;
const bones = new Set();
const meshAudit = [];

charGltf.scene.traverse((o) => {
  if (o.isMesh) {
    meshes++;
    const idx = o.geometry.getIndex();
    const t = Math.round(idx ? idx.count / 3 : o.geometry.attributes.position.count / 3);
    tris += t;
    meshAudit.push({
      name: o.name,
      tris: t,
      hasUV: Boolean(o.geometry.attributes.uv),
      hasNormal: Boolean(o.geometry.attributes.normal),
      hasSkin: Boolean(o.geometry.attributes.skinIndex && o.geometry.attributes.skinWeight),
    });
  }
  if (o.isBone) bones.add(o.name);
});

charGltf.scene.updateMatrixWorld(true);
const box = new THREE.Box3().setFromObject(charGltf.scene);
const size = new THREE.Vector3();
box.getSize(size);

const rawJson = (() => {
  const b = fs.readFileSync(targetPath);
  return JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString('utf8'));
})();

console.log('TARGET:', targetPath);
console.log('BYTES:', fs.statSync(targetPath).size, 'MIB:', +(fs.statSync(targetPath).size / (1024 * 1024)).toFixed(2));
console.log('BONES:', bones.size, 'MESHES:', meshes, 'TRIS:', tris);
console.log('BOUNDS:', JSON.stringify({ minY: +box.min.y.toFixed(4), maxY: +box.max.y.toFixed(4), heightM: +size.y.toFixed(3) }));
console.log('IMAGES:', JSON.stringify((rawJson.images || []).map((im) => ({
  name: im.name,
  mime: im.mimeType,
  kb: +((im.bufferView !== undefined ? rawJson.bufferViews[im.bufferView].byteLength : 0) / 1024).toFixed(1),
}))));

const lToe = charGltf.scene.getObjectByName('mixamorigLeftToeBase');
const rToe = charGltf.scene.getObjectByName('mixamorigRightToeBase');
const hips = charGltf.scene.getObjectByName('mixamorigHips');

let anyMissing = 0;
let groundingOk = true;
for (const clip of animGltf.animations) {
  const missing = [];
  for (const tr of clip.tracks) {
    const bn = tr.name.split('.')[0];
    if (!charGltf.scene.getObjectByName(bn)) missing.push(bn);
  }
  anyMissing += missing.length;

  const mixer = new THREE.AnimationMixer(charGltf.scene);
  const act = mixer.clipAction(clip);
  act.setLoop(THREE.LoopOnce, 1);
  act.clampWhenFinished = true;
  act.play();

  const hipsPts = [];
  let minToeY = 999;
  for (let i = 0; i <= 12; i++) {
    mixer.setTime(clip.duration * (i / 12));
    charGltf.scene.updateMatrixWorld(true);
    const hv = new THREE.Vector3();
    hips?.getWorldPosition(hv);
    hipsPts.push(hv);
    for (const tb of [lToe, rToe]) {
      if (tb) {
        const tv = new THREE.Vector3();
        tb.getWorldPosition(tv);
        if (tv.y < minToeY) minToeY = tv.y;
      }
    }
  }
  act.stop();
  mixer.stopAllAction();
  mixer.uncacheRoot(charGltf.scene);

  const zs = hipsPts.map((p) => p.z);
  const ys = hipsPts.map((p) => p.y);
  if (minToeY < -0.005 || minToeY > 0.065) groundingOk = false;
  console.log('CLIP:', JSON.stringify({
    name: clip.name,
    durationS: +clip.duration.toFixed(3),
    missingBones: [...new Set(missing)].length,
    rangeZ_m: +(Math.max(...zs) - Math.min(...zs)).toFixed(4),
    rangeY_m: +(Math.max(...ys) - Math.min(...ys)).toFixed(4),
    minToeY: +minToeY.toFixed(3),
  }));
}

const badMesh = meshAudit.filter((m) => !m.hasUV || !m.hasNormal || !m.hasSkin);
if (anyMissing > 0 || bones.size !== 52 || badMesh.length > 0 || !groundingOk) {
  console.error('ATHLETE_VERIFICATION_FAILED', { anyMissing, bones: bones.size, badMesh, groundingOk });
  process.exit(1);
}
console.log('ATHLETE_VERIFICATION_PASSED');
