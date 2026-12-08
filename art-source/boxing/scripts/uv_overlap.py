"""UV overlap: rasterise every triangle's UVs at 1024 and count coverage; compare with baked-normal invalid mask."""
import struct, json, sys, io
import numpy as np
from PIL import Image
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
def load(p):
    b = open(p, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl]); bo = 20 + jl + 8
    def acc(i):
        a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
        o = bo + bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        n = NC[a['type']]
        return np.frombuffer(b, CT[a['componentType']], a['count'] * n, o).reshape(a['count'], n)
    return j, b, bo, acc
S = int(sys.argv[3])
def coverage(p):
    j, b, bo, acc = load(p)
    cov = np.zeros((S, S), np.int32)
    for m in j['meshes']:
        for pr in m['primitives']:
            if 'TEXCOORD_0' not in pr['attributes'] or len(j['meshes']) > 1 and m['name'].startswith('Ico'):
                continue
            uv = acc(pr['attributes']['TEXCOORD_0']).astype(np.float64) * S
            idx = acc(pr['indices']).reshape(-1, 3)
            if len(idx) < 1000: continue
            for t in idx:
                a, bb, c = uv[t[0]], uv[t[1]], uv[t[2]]
                x0, x1 = int(max(0, min(a[0], bb[0], c[0]))), int(min(S - 1, max(a[0], bb[0], c[0])))
                y0, y1 = int(max(0, min(a[1], bb[1], c[1]))), int(min(S - 1, max(a[1], bb[1], c[1])))
                if x1 < x0 or y1 < y0: continue
                xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
                d = (bb[1] - c[1]) * (a[0] - c[0]) + (c[0] - bb[0]) * (a[1] - c[1])
                if abs(d) < 1e-12: continue
                l1 = ((bb[1] - c[1]) * (xs - c[0]) + (c[0] - bb[0]) * (ys - c[1])) / d
                l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d
                inside = (l1 > 0) & (l2 > 0) & (1 - l1 - l2 > 0)
                cov[y0:y1 + 1, x0:x1 + 1] += inside
    return cov
out = coverage(sys.argv[2]); src = np.zeros_like(out) if sys.argv[1] == '-' else coverage(sys.argv[1])
print('src overlap px', int((src > 1).sum()), 'out overlap px', int((out > 1).sum()), 'out covered', int((out > 0).sum()))
mask = np.asarray(Image.open(sys.argv[4])) > 0
mask = np.asarray(Image.fromarray(mask.astype('uint8') * 255).resize((S, S))) > 0
print('invalid px', int(mask.sum()), 'of which overlapped in out', int((mask & (out > 1)).sum()), 'in src', int((mask & (src > 1)).sum()))
img = np.zeros((S, S, 3), np.uint8); img[out > 0] = 60; img[out > 1] = [255, 255, 0]; img[mask] = [255, 0, 255]; img[mask & (out > 1)] = [255, 0, 0]
Image.fromarray(img).save(sys.argv[5])

