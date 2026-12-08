// M7: print non-joint node transforms, skin info and mesh bounds of a GLB (debug skinning differences).
import { readFileSync } from 'node:fs';
for (const f of process.argv.slice(2)) {
  const raw = readFileSync(f);
  const jl = raw.readUInt32LE(12);
  const j = JSON.parse(raw.subarray(20, 20 + jl).toString());
  const joints = new Set(j.skins?.[0]?.joints ?? []);
  console.log('==', f, 'nodes', j.nodes.length, 'skins', j.skins?.length, 'joints', joints.size);
  j.nodes.forEach((n, i) => {
    if (joints.has(i) && n.name !== 'Hips') return;
    console.log('  node', i, n.name, 'mesh', n.mesh, 'skin', n.skin, 'T', n.translation, 'R', n.rotation, 'S', n.scale, 'children', n.children?.length);
  });
  for (const m of j.meshes) for (const p of m.primitives) {
    const a = j.accessors[p.attributes.POSITION];
    console.log('  mesh', m.name, 'pos min', a.min, 'max', a.max, 'count', a.count);
  }
}
