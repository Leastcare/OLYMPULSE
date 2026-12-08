import struct, json, sys, io
import numpy as np
from PIL import Image
p = sys.argv[1]
b = open(p, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]
j = json.loads(b[20:20 + jl]); binoff = 20 + jl + 8
for im in j['images']:
    bv = j['bufferViews'][im['bufferView']]
    data = b[binoff + bv.get('byteOffset', 0): binoff + bv.get('byteOffset', 0) + bv['byteLength']]
    a = np.asarray(Image.open(io.BytesIO(data)).convert('RGB')).astype(int)
    if 'normal' in im['name']:
        bl = a[..., 2]
        print(im['name'], 'blue<128:', int((bl < 128).sum()), 'black:', int((a.sum(-1) == 0).sum()), 'of', bl.size)
        Image.fromarray(((bl < 128) * 255).astype('uint8')).save(sys.argv[2])
