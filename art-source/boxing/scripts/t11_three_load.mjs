// T11 (Node part): load boxer GLBs + animation GLB with the repo's three.js GLTFLoader, bind every clip with
// AnimationMixer, and check that tracks resolve and bones move. Images are stripped in memory because Node has
// no image decoder; texture decoding is therefore NOT covered here (browser check still needed).
// Run from repo root: node art-source/boxing/scripts/t11_three_load.mjs
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const MD = 'src/client/assets/models/boxing/';

function stripImages(buf) {
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binHeader = 20 + jsonLen;
  const bin = buf.subarray(binHeader + 8, binHeader + 8 + buf.readUInt32LE(binHeader));
  delete json.images;
  delete json.textures;
  delete json.samplers;
  for (const m of json.materials ?? []) {
    delete m.normalTexture;
    if (m.pbrMetallicRoughness) {
      delete m.pbrMetallicRoughness.baseColorTexture;
      delete m.pbrMetallicRoughness.metallicRoughnessTexture;
    }
  }
  let js = Buffer.from(JSON.stringify(json), 'utf8');
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const out = Buffer.alloc(12 + 8 + js.length + 8 + bin.length);
  out.write('glTF', 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(js.length, 12); out.write('JSON', 16); js.copy(out, 20);
  const b = 20 + js.length;
  out.writeUInt32LE(bin.length, b); out.write('BIN\0', b + 4); bin.copy(out, b + 8);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
}

function load(file, strip) {
  const raw = readFileSync(MD + file);
  const data = strip ? stripImages(raw) : raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
  return new Promise((res, rej) => new GLTFLoader().parse(data, '', res, rej));
}

const warnings = [];
const origWarn = console.warn;
console.warn = (...a) => { warnings.push(a.join(' ')); };

const anims = await load('boxer-anims-stage1.glb', false);
const result = { clips: anims.animations.map((c) => [c.name, +c.duration.toFixed(3), c.tracks.length]), boxers: {} };
let pass = anims.animations.length === 18;
for (const who of ['boxer-red.glb', 'boxer-blue.glb']) {
  const g = await load(who, true);
  const skinned = [];
  g.scene.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
  const bones = skinned[0].skeleton.bones;
  const box = new THREE.Box3().setFromObject(g.scene);
  const per = {};
  for (const clip of anims.animations) {
    const mixer = new THREE.AnimationMixer(g.scene);
    const action = mixer.clipAction(clip);
    action.play();
    mixer.update(0);
    const before = bones.map((b) => b.quaternion.clone());
    mixer.update(clip.duration * 0.5);
    const moved = bones.filter((b, i) => b.quaternion.angleTo(before[i]) > 1e-3).length;
    // count bound vs unresolved bindings
    const bindings = action._propertyBindings ?? [];
    const unbound = bindings.filter((pb) => !pb.binding.node).length;
    per[clip.name] = { moved, bindings: bindings.length, unbound };
    if (unbound > 0 || moved === 0) pass = false;
    mixer.stopAllAction();
    mixer.uncacheRoot(g.scene);
  }
  result.boxers[who] = {
    skinnedMeshes: skinned.length, bones: bones.length,
    tris: skinned.reduce((n, m) => n + m.geometry.index.count / 3, 0),
    heightM: +(box.max.y - box.min.y).toFixed(3), perClip: per,
  };
  if (skinned.length !== 1 || bones.length !== 24) pass = false;
}
const ring = await load('ring.glb', true);
let ringMeshes = 0;
ring.scene.traverse((o) => { if (o.isMesh) ringMeshes++; });
const rb = new THREE.Box3().setFromObject(ring.scene);
result.ring = { meshes: ringMeshes, size: rb.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(2)) };
if (ringMeshes === 0) pass = false;
console.warn = origWarn;
result.warnings = [...new Set(warnings)];
result.pass = pass && warnings.filter((w) => /No target node|not found|Unknown/i.test(w)).length === 0;
console.log(JSON.stringify(result, null, 1));
