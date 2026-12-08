import json, struct, sys
for p in sys.argv[1:]:
    b = open(p, 'rb').read(); l = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + l])
    print(p.split('\\')[-1], len(b), 'nodes', len(j['nodes']), 'skins', len(j.get('skins', [])), 'meshes', len(j.get('meshes', [])))
    for a in j.get('animations', []):
        tg = {(j['nodes'][c['target']['node']]['name'], c['target']['path']) for c in a['channels']}
        cnt = max(j['accessors'][s['input']]['count'] for s in a['samplers'])
        print('  ', a['name'], 'channels', len(a['channels']), 'keys', cnt, 'paths', sorted({t[1] for t in tg}), 'trans nodes', sorted(t[0] for t in tg if t[1] == 'translation'))
