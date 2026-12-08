"""Print the glTF JSON summary of GLB files: extensions, images (mime, bytes), textures, materials,
meshes (triangles), skins (joint names), nodes, animations (channels). Plain Python 3."""
import json, struct, sys, os


def read_glb(path):
    with open(path, 'rb') as fh:
        data = fh.read()
    magic, version, length = struct.unpack_from('<III', data, 0)
    assert magic == 0x46546C67, 'not a GLB'
    off, js, binc = 12, None, b''
    while off < length:
        clen, ctype = struct.unpack_from('<II', data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(chunk.decode('utf-8'))
        elif ctype == 0x004E4942:
            binc = chunk
        off += 8 + clen
    return js, binc


def summary(path):
    js, binc = read_glb(path)
    out = {'file': os.path.basename(path), 'bytes': os.path.getsize(path),
           'extensionsUsed': js.get('extensionsUsed', []), 'extensionsRequired': js.get('extensionsRequired', [])}
    bvs = js.get('bufferViews', [])
    imgs = []
    for im in js.get('images', []):
        size = bvs[im['bufferView']]['byteLength'] if 'bufferView' in im else None
        dims = None
        if 'bufferView' in im:
            bv = bvs[im['bufferView']]
            raw = binc[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']]
            if raw[:8] == b'\x89PNG\r\n\x1a\n':
                dims = struct.unpack('>II', raw[16:24])
            elif raw[:2] == b'\xff\xd8':
                i = 2
                while i < len(raw):
                    if raw[i] != 0xFF:
                        break
                    marker = raw[i + 1]
                    seg = struct.unpack('>H', raw[i + 2:i + 4])[0]
                    if marker in (0xC0, 0xC1, 0xC2):
                        h, w = struct.unpack('>HH', raw[i + 5:i + 9])
                        dims = (w, h)
                        break
                    i += 2 + seg
            elif raw[:4] == b'RIFF':
                dims = 'webp'
        imgs.append({'name': im.get('name'), 'mime': im.get('mimeType'), 'bytes': size, 'dims': dims})
    out['images'] = imgs
    out['textures'] = js.get('textures', [])
    out['materials'] = [{'name': m.get('name'), 'ext': list(m.get('extensions', {}).keys()),
                         'keys': [k for k in m.keys() if k.endswith('Texture') or k == 'pbrMetallicRoughness']}
                        for m in js.get('materials', [])]
    acc = js.get('accessors', [])
    meshes = []
    for m in js.get('meshes', []):
        tris = 0
        attrs = set()
        for p in m['primitives']:
            attrs |= set(p['attributes'].keys())
            if 'indices' in p:
                tris += acc[p['indices']]['count'] // 3
            else:
                tris += acc[p['attributes']['POSITION']]['count'] // 3
        verts = sum(acc[p['attributes']['POSITION']]['count'] for p in m['primitives'])
        meshes.append({'name': m.get('name'), 'tris': tris, 'verts': verts, 'attrs': sorted(attrs)})
    out['meshes'] = meshes
    nodes = js.get('nodes', [])
    out['skins'] = [{'joints': [nodes[j].get('name') for j in s['joints']]} for s in js.get('skins', [])]
    out['node_names'] = [n.get('name') for n in nodes]
    anims = []
    for a in js.get('animations', []):
        chans = a['channels']
        tgt = sorted({nodes[c['target']['node']].get('name') + '.' + c['target']['path'] for c in chans})
        mx = 0.0
        for s in a['samplers']:
            mx = max(mx, max(acc[s['input']].get('max', [0])))
        anims.append({'name': a.get('name'), 'channels': len(chans), 'duration_s': round(mx, 3), 'targets': tgt})
    out['animations'] = anims
    return out


if __name__ == '__main__':
    full = '--full' in sys.argv
    for p in [a for a in sys.argv[1:] if not a.startswith('--')]:
        s = summary(p)
        if not full:
            s['node_names'] = f"{len(s['node_names'])} nodes"
            for a in s['animations']:
                a['targets'] = f"{len(a['targets'])} targets"
            for sk in s['skins']:
                sk['joints'] = f"{len(sk['joints'])} joints"
        print(json.dumps(s, indent=1))
