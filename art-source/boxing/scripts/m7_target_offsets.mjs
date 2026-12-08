// M7 refinement: rest-pose world offsets (model root frame, metres) of the hit-target centroids from their bones:
// head centroid - Head bone, Spine02 torso centroid - Spine02 bone, Spine torso centroid - Spine bone.
// Same centroid definition as BoxerActor.measureGloveOffsets. Run from the repo root.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const strip = (raw) => {
  const jl = raw.readUInt32LE(12); const j = JSON.parse(raw.subarray(20, 20 + jl).toString());
  delete j.images; delete j.textures; delete j.samplers;
  for (const m of j.materials || []) { for (const k of Object.keys(m)) if (k.endsWith('Texture')) delete m[k]; if (m.pbrMetallicRoughness) { delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture; } }
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]);
  const bh = 20 + jl; const bin = raw.subarray(bh + 8, bh + 8 + raw.readUInt32LE(bh));
  const out = Buffer.alloc(28 + js.length + bin.length); out.write('glTF'); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8); out.writeUInt32LE(js.length, 12); out.write('JSON', 16); js.copy(out, 20); out.writeUInt32LE(bin.length, 20 + js.length); out.write('BIN\0', 24 + js.length); bin.copy(out, 28 + js.length);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
};
for (const f of ['red', 'blue', 'santa', 'viking', 'queen', 'toddler']) {
  const g = await new Promise((r, e) => new GLTFLoader().parse(strip(readFileSync(`src/client/assets/models/boxing/boxer-${f}.glb`)), '', r, e));
  g.scene.updateMatrixWorld(true);
  let sk = null; g.scene.traverse((o) => { if (o.isSkinnedMesh && !sk) sk = o; });
  const bones = sk.skeleton.bones; const pos = sk.geometry.getAttribute('position'); const si = sk.geometry.getAttribute('skinIndex'); const sw = sk.geometry.getAttribute('skinWeight');
  const res = {};
  for (const name of ['Head', 'Spine02', 'Spine']) {
    const bi = bones.findIndex((b) => b.name === name);
    const sum = new THREE.Vector3(); let n = 0; const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === bi && sw.getComponent(i, k) >= 0.5) { sum.add(v.fromBufferAttribute(pos, i)); n++; break; }
    // bind-space centroid -> world at rest (skinning identity at rest): world = bindMatrix * p
    const c = sum.divideScalar(n).applyMatrix4(sk.bindMatrix);
    let front = -9; for (let i = 0; i < pos.count; i++) for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === bi && sw.getComponent(i, k) >= 0.5) { const q = v.fromBufferAttribute(pos, i).applyMatrix4(sk.bindMatrix); front = Math.max(front, q.z); break; }
    const b = new THREE.Vector3().setFromMatrixPosition(bones[bi].matrixWorld);
    res[name] = { bone: b.toArray().map((x) => +x.toFixed(4)), offset: c.clone().sub(b).toArray().map((x) => +x.toFixed(4)), front: +(front - b.z).toFixed(4) };
  }
  console.log(f, JSON.stringify(res));
}
