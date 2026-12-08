import sys, numpy as np
sys.argv += []
exec(open('scripts/uv_overlap.py').read().split('S = int')[0])
j, b, bo, acc = load(sys.argv[1])
pr = j['meshes'][0]['primitives'][0]
P = acc(pr['attributes']['POSITION']).astype(float); N = acc(pr['attributes']['NORMAL']).astype(float)
I = acc(pr['indices']).reshape(-1, 3)
fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-20
acc_n = np.zeros_like(N)
for k in range(3): np.add.at(acc_n, I[:, k], fn)
acc_n /= np.linalg.norm(acc_n, axis=1, keepdims=True) + 1e-20
d = (acc_n * N).sum(1)
print('verts', len(N), 'dot<0', int((d < 0).sum()), 'dot<0.5', int((d < 0.5).sum()), 'faces with any bad corner', int(((d[I] < 0).any(1)).sum()))
