// M7: list ring meshes (name, material, bbox, vertex count) to find the rope loops.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const raw = readFileSync('src/client/assets/models/boxing/ring.glb');
const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
const g = await new Promise((r, e) => new GLTFLoader().parse(buf, '', r, e));
g.scene.updateMatrixWorld(true);
const rows = [];
g.scene.traverse((o) => {
  if (!o.isMesh) return;
  const b = new THREE.Box3().setFromObject(o);
  rows.push({ name: o.name, parent: o.parent?.name, mat: o.material?.name, v: o.geometry.attributes.position.count, min: b.min.toArray().map((v) => +v.toFixed(2)), max: b.max.toArray().map((v) => +v.toFixed(2)) });
});
const filt = process.argv[2] ? rows.filter((r) => JSON.stringify(r).toLowerCase().includes(process.argv[2])) : rows;
for (const r of filt) console.log(JSON.stringify(r));
console.log('meshes', rows.length);
