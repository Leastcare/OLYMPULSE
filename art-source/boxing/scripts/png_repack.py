"""Lossless: re-encode PNG images inside a GLB at max zlib compression, verify identical pixels, rebuild the BIN chunk."""
import struct, json, sys, io
import numpy as np
from PIL import Image
def pad(b, c=b'\0'):
    return b + c * ((4 - len(b) % 4) % 4)
for p in sys.argv[1:]:
    raw = open(p, 'rb').read()
    jl = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + jl]); bo = 20 + jl + 8
    views = [raw[bo + v.get('byteOffset', 0): bo + v.get('byteOffset', 0) + v['byteLength']] for v in j['bufferViews']]
    for im in j['images']:
        if im.get('mimeType') != 'image/png': continue
        i = im['bufferView']; src = Image.open(io.BytesIO(views[i])); src.load()
        out = io.BytesIO(); src.save(out, 'PNG', optimize=True, compress_level=9)
        chk = Image.open(io.BytesIO(out.getvalue()))
        assert chk.mode == src.mode and np.array_equal(np.asarray(chk), np.asarray(src)), im['name']
        if out.tell() < len(views[i]):
            print(p[-14:], im['name'], len(views[i]), '->', out.tell()); views[i] = out.getvalue()
    binb = b''
    for v, data in zip(j['bufferViews'], views):
        binb = pad(binb); v['byteOffset'] = len(binb); v['byteLength'] = len(data); v['buffer'] = 0; binb += data
    binb = pad(binb)
    j['buffers'] = [{'byteLength': len(binb)}]
    js = pad(json.dumps(j, separators=(',', ':')).encode(), b' ')
    glb = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack('<I', len(js)) + b'JSON' + js + struct.pack('<I', len(binb)) + b'BIN\0' + binb
    open(p, 'wb').write(glb)
    print(p[-14:], len(raw), '->', len(glb))
