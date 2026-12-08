import struct, json, sys, io
import numpy as np
from PIL import Image
b = open(sys.argv[1], 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]
j = json.loads(b[20:20 + jl]); binoff = 20 + jl + 8
for im in j['images']:
    bv = j['bufferViews'][im['bufferView']]
    o = binoff + bv.get('byteOffset', 0)
    img = Image.open(io.BytesIO(b[o:o + bv['byteLength']]))
    a = np.asarray(img.convert('RGB')).astype(int)
    print(im['name'], img.mode, [(c, int(a[..., c].min()), int(a[..., c].max()), round(float(a[..., c].std()), 1)) for c in range(3)])
