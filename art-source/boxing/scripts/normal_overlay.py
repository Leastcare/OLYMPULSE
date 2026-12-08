import struct, json, sys, io
import numpy as np
from PIL import Image
b = open(sys.argv[1], 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]
j = json.loads(b[20:20 + jl]); binoff = 20 + jl + 8
ims = {}
for im in j['images']:
    bv = j['bufferViews'][im['bufferView']]; o = binoff + bv.get('byteOffset', 0)
    ims[im['name']] = np.asarray(Image.open(io.BytesIO(b[o:o + bv['byteLength']])).convert('RGB')).astype(int)
n = ims['rig_normal']; c = ims['rig_basecolor'].copy()
m = n[..., 2] < 128
c[m] = [255, 0, 255]
Image.fromarray(c.astype('uint8')).save(sys.argv[2])
ys, xs = np.nonzero(m)
print('sample invalid normals', [tuple(n[y, x]) for y, x in list(zip(ys, xs))[::1500]])
