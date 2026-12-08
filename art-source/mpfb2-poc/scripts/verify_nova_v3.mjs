import fs from 'node:fs';
import * as THREE from 'file:///C:/OLYMPULSE/node_modules/three/build/three.module.js';
import { GLTFLoader } from 'file:///C:/OLYMPULSE/node_modules/three/examples/jsm/loaders/GLTFLoader.js';

if (typeof globalThis.self === 'undefined') globalThis.self = globalThis;

async function loadGLB(filePath) {
  const buf = fs.readFileSync(filePath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((resolve, reject) => new GLTFLoader().parse(ab, '', resolve, reject));
}

const animPath = 'C:/OLYMPULSE/art-source/mpfb2-poc/nova-poc-v3-anims.glb';
const v3Anims = await loadGLB(animPath);
console.log('V3_ANIMS_BYTES:', fs.statSync(animPath).size, 'CLIPS:', v3Anims.animations.length);

for (const key of ['concept_a', 'concept_b', 'concept_c']) {
  const charPath = `C:/OLYMPULSE/art-source/mpfb2-poc/nova_${key}.glb`;
  const charGltf = await loadGLB(charPath);

  let meshes = 0;
  let tris = 0;
  const bones = new Set();
  const materials = [];
  const meshSummary = [];

  charGltf.scene.traverse((o) => {
    if (o.isMesh) {
      meshes++;
      const idx = o.geometry.getIndex();
      const t = Math.round(idx ? idx.count / 3 : o.geometry.attributes.position.count / 3);
      tris += t;
      meshSummary.push({ name: o.name, tris: t, mat: o.material?.name || '(unnamed)' });
      materials.push(o.material?.name || '(unnamed)');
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

  console.log(`\n=== ${key.toUpperCase()} ===`);
  console.log('SUMMARY:', JSON.stringify({
    bytes: fs.statSync(charPath).size,
    mib: +(fs.statSync(charPath).size / (1024 * 1024)).toFixed(2),
    meshes,
    tris,
    bones: bones.size,
    materials: [...new Set(materials)],
    minY: +box.min.y.toFixed(4),
    maxY: +box.max.y.toFixed(4),
    heightM: +size.y.toFixed(3),
    images: (rawJson.images || []).map((im) => ({
      name: im.name,
      mime: im.mimeType,
      kb: +((im.bufferView !== undefined ? rawJson.bufferViews[im.bufferView].byteLength : 0) / 1024).toFixed(1),
    })),
    pbrMetalRoughMats: (rawJson.materials || []).map((m) => ({
      name: m.name,
      hasORM: Boolean(m.pbrMetallicRoughness?.metallicRoughnessTexture),
      hasNormal: Boolean(m.normalTexture),
    })),
  }, null, 2));

  const lToe = charGltf.scene.getObjectByName('mixamorigLeftToeBase') || charGltf.scene.getObjectByName('mixamorigLeftFoot');
  const rToe = charGltf.scene.getObjectByName('mixamorigRightToeBase') || charGltf.scene.getObjectByName('mixamorigRightFoot');
  const hips = charGltf.scene.getObjectByName('mixamorigHips');

  for (const clip of v3Anims.animations) {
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
    console.log(`CLIP_${key}:`, JSON.stringify({
      name: clip.name,
      durationS: +clip.duration.toFixed(3),
      missingBones: [...new Set(missing)].length,
      rangeZ_m: +(Math.max(...zs) - Math.min(...zs)).toFixed(4),
      rangeY_m: +(Math.max(...ys) - Math.min(...ys)).toFixed(4),
      minToeY: +minToeY.toFixed(3),
    }));
  }
}
