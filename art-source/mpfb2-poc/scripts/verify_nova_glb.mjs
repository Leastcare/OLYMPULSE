import fs from 'node:fs';
import * as THREE from 'file:///C:/OLYMPULSE/node_modules/three/build/three.module.js';
import { GLTFLoader } from 'file:///C:/OLYMPULSE/node_modules/three/examples/jsm/loaders/GLTFLoader.js';

if (typeof globalThis.self === 'undefined') globalThis.self = globalThis;

async function loadGLB(filePath) {
  const buf = fs.readFileSync(filePath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((resolve, reject) => new GLTFLoader().parse(ab, '', resolve, reject));
}

const charPath = 'C:/OLYMPULSE/art-source/mpfb2-poc/nova-poc.glb';
const animPath = 'C:/OLYMPULSE/art-source/mpfb2-poc/nova-poc-anims.glb';
const prodAnimPath = 'C:/OLYMPULSE/src/client/assets/models/animations.glb';

const charGltf = await loadGLB(charPath);
const pocAnims = await loadGLB(animPath);
const prodAnims = await loadGLB(prodAnimPath);

let meshes = 0;
let tris = 0;
const bones = new Set();
const materials = new Set();
const meshSummary = [];

charGltf.scene.traverse((o) => {
  if (o.isMesh) {
    meshes++;
    const idx = o.geometry.getIndex();
    const t = Math.round(idx ? idx.count / 3 : o.geometry.attributes.position.count / 3);
    tris += t;
    meshSummary.push({ name: o.name, tris: t, mat: o.material?.name || '(unnamed)' });
    materials.add(o.material?.name || '(unnamed)');
  }
  if (o.isBone) bones.add(o.name);
});

charGltf.scene.updateMatrixWorld(true);
const box = new THREE.Box3().setFromObject(charGltf.scene);
const size = new THREE.Vector3();
box.getSize(size);

const rawJson = (() => {
  const b = fs.readFileSync(charPath);
  return JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString('utf8'));
})();

console.log('NOVA_GLB:', JSON.stringify({
  bytes: fs.statSync(charPath).size,
  meshes,
  tris,
  bones: bones.size,
  materials: [...materials],
  minY: +box.min.y.toFixed(4),
  maxY: +box.max.y.toFixed(4),
  heightM: +size.y.toFixed(3),
  images: (rawJson.images || []).map((im) => ({ name: im.name, mime: im.mimeType, bytes: im.bufferView !== undefined ? rawJson.bufferViews[im.bufferView].byteLength : 0 })),
  meshSummary,
}, null, 2));

console.log('PROD_ANIM_BONE_MATCH:', (() => {
  const missing = [];
  for (const clip of prodAnims.animations) {
    for (const tr of clip.tracks) {
      const n = tr.name.split('.')[0];
      if (!charGltf.scene.getObjectByName(n)) missing.push(n);
    }
  }
  return { clips: prodAnims.animations.length, uniqueMissingNodes: [...new Set(missing)].length };
})());

console.log('POC_ANIMS_BYTES:', fs.statSync(animPath).size, 'CLIPS:', pocAnims.animations.length);

const lToe = charGltf.scene.getObjectByName('mixamorigLeftToeBase') || charGltf.scene.getObjectByName('mixamorigLeftFoot');
const rToe = charGltf.scene.getObjectByName('mixamorigRightToeBase') || charGltf.scene.getObjectByName('mixamorigRightFoot');
const hips = charGltf.scene.getObjectByName('mixamorigHips');

for (const clip of pocAnims.animations) {
  const missing = [];
  for (const tr of clip.tracks) {
    if (!charGltf.scene.getObjectByName(tr.name.split('.')[0])) missing.push(tr.name.split('.')[0]);
  }
  const mixer = new THREE.AnimationMixer(charGltf.scene);
  const act = mixer.clipAction(clip);
  act.setLoop(THREE.LoopOnce, 1);
  act.clampWhenFinished = true;
  act.play();

  const hipsPts = [];
  let minToeY = 999;
  for (let i = 0; i <= 10; i++) {
    mixer.setTime(clip.duration * (i / 10));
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
  console.log('POC_CLIP:', JSON.stringify({
    name: clip.name,
    durationS: +clip.duration.toFixed(3),
    tracks: clip.tracks.length,
    missingBones: [...new Set(missing)].length,
    rangeZ_m: +(Math.max(...zs) - Math.min(...zs)).toFixed(4),
    rangeY_m: +(Math.max(...ys) - Math.min(...ys)).toFixed(4),
    startHipsY: +hipsPts[0].y.toFixed(3),
    minToeY: +minToeY.toFixed(3),
  }));
}
