import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const raw = readFileSync('src/client/assets/models/boxing/ring.glb');
const jl = raw.readUInt32LE(12); const j = JSON.parse(raw.subarray(20, 20 + jl).toString());
console.log('images', (j.images||[]).length, 'materials', (j.materials||[]).length, 'meshes', j.meshes.length, 'nodes', j.nodes.length, 'ext', j.extensionsUsed);
delete j.images; delete j.textures; for (const m of j.materials||[]) { for (const k of Object.keys(m)) if (k.endsWith('Texture')) delete m[k]; if (m.pbrMetallicRoughness) { delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture; } }
let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]);
const bh = 20 + jl; const bin = raw.subarray(bh + 8, bh + 8 + raw.readUInt32LE(bh));
const out = Buffer.alloc(28 + js.length + bin.length); out.write('glTF'); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8); out.writeUInt32LE(js.length, 12); out.write('JSON', 16); js.copy(out, 20); out.writeUInt32LE(bin.length, 20 + js.length); out.write('BIN\0', 24 + js.length); bin.copy(out, 28 + js.length);
const g = await new Promise((r, e) => new GLTFLoader().parse(out.buffer.slice(out.byteOffset, out.byteOffset + out.length), '', r, e));
g.scene.updateMatrixWorld(true);
const rows = [];
g.scene.traverse((o) => { if (!o.isMesh) return; const b = new THREE.Box3().setFromObject(o); const s = b.getSize(new THREE.Vector3()); rows.push([o.name, o.material?.name, s.x * s.z, b.min.toArray().map(v=>+v.toFixed(2)), b.max.toArray().map(v=>+v.toFixed(2)), o.geometry.index ? o.geometry.index.count/3 : o.geometry.attributes.position.count/3]); });
rows.sort((a, b) => b[2] - a[2]);
for (const r of rows.slice(0, 12)) console.log(JSON.stringify(r));
console.log('total tris', rows.reduce((n, r) => n + r[5], 0));
const B = new THREE.Box3().setFromObject(g.scene); console.log('bbox', B.min.toArray(), B.max.toArray());
