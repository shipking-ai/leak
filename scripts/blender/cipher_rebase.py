#!/usr/bin/env python3
"""Re-base CIPHER's exported GLB onto the donor skeleton's original glTF joint frames.

Blender's glTF round trip re-derives joint rest frames (bone roll / axis conversion), so the
quaternion tracks in clips.glb (authored for the original donor joints) animate a round-tripped
skeleton into wrong poses. This rewrites the joint block of cipher.glb with the donor's node
hierarchy and rest TRS, remaps JOINTS_0 by joint name and copies the donor inverse bind matrices.
Helper nodes that were bone-parented (blade / orbit empties) are re-expressed in the donor frame,
so every node keeps its rest-pose world position. Pure stdlib, runs in any python3.

usage: cipher_rebase.py <cipher_raw.glb> <donor.glb> <out.glb>
"""
import copy
import json
import struct
import sys


def load_glb(path):
    d = open(path, 'rb').read()
    assert d[:4] == b'glTF'
    ln, = struct.unpack_from('<I', d, 12)
    js = json.loads(d[20:20 + ln])
    bo = 20 + ln
    bl, = struct.unpack_from('<I', d, bo)
    assert d[bo + 4:bo + 8] == b'BIN\x00'
    return js, bytearray(d[bo + 8:bo + 8 + bl])


def save_glb(path, js, bin_):
    while len(bin_) % 4:
        bin_ += b'\x00'
    js['buffers'][0]['byteLength'] = len(bin_)
    txt = json.dumps(js, separators=(',', ':')).encode('utf-8')
    while len(txt) % 4:
        txt += b' '
    total = 12 + 8 + len(txt) + 8 + len(bin_)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<I4s', len(txt), b'JSON') + txt)
        f.write(struct.pack('<I4s', len(bin_), b'BIN\x00') + bytes(bin_))


def mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def mat_inv(m):
    a = [list(m[i]) + [1.0 if i == j else 0.0 for j in range(4)] for i in range(4)]
    for c in range(4):
        p = max(range(c, 4), key=lambda r: abs(a[r][c]))
        a[c], a[p] = a[p], a[c]
        d = a[c][c]
        a[c] = [v / d for v in a[c]]
        for r in range(4):
            if r != c and a[r][c] != 0.0:
                f = a[r][c]
                a[r] = [a[r][j] - f * a[c][j] for j in range(8)]
    return [row[4:] for row in a]


def local_mat(n):
    if 'matrix' in n:
        m = n['matrix']  # column-major
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    t = n.get('translation', [0.0, 0.0, 0.0])
    q = n.get('rotation', [0.0, 0.0, 0.0, 1.0])
    s = n.get('scale', [1.0, 1.0, 1.0])
    x, y, z, w = q
    r = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ]
    return [[r[i][0] * s[0], r[i][1] * s[1], r[i][2] * s[2], t[i]] for i in range(3)] + [[0.0, 0.0, 0.0, 1.0]]


def parents_of(nodes):
    par = {}
    for i, n in enumerate(nodes):
        for c in n.get('children', []):
            par[c] = i
    return par


def rebase(raw_path, donor_path, out_path):
    C, Cbin = load_glb(raw_path)
    B, Bbin = load_glb(donor_path)
    bn, cn = B['nodes'], C['nodes']
    bpar, cpar = parents_of(bn), parents_of(cn)
    bj = B['skins'][0]['joints']
    cj = C['skins'][0]['joints']
    bname = {bn[i]['name']: k for k, i in enumerate(bj)}      # joint name -> donor skin slot
    cname = {cn[i]['name']: k for k, i in enumerate(cj)}      # joint name -> our skin slot
    assert set(bname) == set(cname), 'joint name mismatch'
    old2don = [bname[cn[i]['name']] for i in cj]              # our JOINTS_0 value -> donor slot

    # donor skeleton block: every joint plus its ancestors (the Armature node)
    bkeep = set()
    for j in bj:
        k = j
        while k is not None:
            bkeep.add(k)
            k = bpar.get(k)
    bkeep = sorted(bkeep)
    bmap = {old: i for i, old in enumerate(bkeep)}
    for old in bkeep:
        assert 'mesh' not in bn[old], 'mesh node inside donor skeleton'
    bj_idx = {bn[j]['name']: j for j in bj}
    bw = {}

    def bworld(i):
        if i not in bw:
            m = local_mat(bn[i])
            bw[i] = mat_mul(bworld(bpar[i]), m) if i in bpar else m
        return bw[i]

    n_don = len(bkeep)
    new_nodes = []
    for old in bkeep:
        n = copy.deepcopy(bn[old])
        n.pop('mesh', None)
        n.pop('skin', None)
        if 'children' in n:
            n['children'] = [bmap[c] for c in bn[old]['children'] if c in bmap]
            if not n['children']:
                del n['children']
        new_nodes.append(n)

    # our non-skeleton nodes: skinned meshes, helper empties (bone-parented), rigid shard meshes
    ckeep = set()
    for j in cj:
        k = j
        while k is not None:
            ckeep.add(k)
            k = cpar.get(k)
    cu = [i for i in range(len(cn)) if i not in ckeep]
    umap = {old: n_don + k for k, old in enumerate(cu)}
    cw = {}

    def cworld(i):
        if i not in cw:
            m = local_mat(cn[i])
            cw[i] = mat_mul(cworld(cpar[i]), m) if i in cpar else m
        return cw[i]

    for old in cu:
        n = copy.deepcopy(cn[old])
        if 'children' in n:
            n['children'] = [umap[c] for c in cn[old]['children'] if c in umap]
            if not n['children']:
                del n['children']
        new_parent = None
        p = cpar.get(old)
        if p is not None and p in ckeep:
            pname = cn[p]['name']
            if pname in bj_idx:                       # bone-parented helper: re-express in donor frame
                new_parent = bmap[bj_idx[pname]]
            else:                                     # child of the Armature node: keep local TRS
                new_parent = bmap[[k for k in bkeep if bn[k].get('name') == 'Armature'][0]]
        new_nodes.append(n)
        if new_parent is not None:
            new_nodes[new_parent].setdefault('children', []).append(umap[old])

    # remap JOINTS_0 on every skinned primitive
    remapped = 0
    ct = {5121: 'B', 5123: 'H', 5125: 'I'}
    for old in cu:
        n = cn[old]
        if 'mesh' not in n or 'skin' not in n:
            continue
        for prim in C['meshes'][n['mesh']]['primitives']:
            if 'JOINTS_0' not in prim.get('attributes', {}):
                continue
            a = C['accessors'][prim['attributes']['JOINTS_0']]
            bv = C['bufferViews'][a['bufferView']]
            fmt = '<' + ct[a['componentType']] * 4
            stride = bv.get('byteStride', struct.calcsize(fmt))
            base = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
            for i in range(a['count']):
                v = struct.unpack_from(fmt, Cbin, base + i * stride)
                struct.pack_into(fmt, Cbin, base + i * stride, *[old2don[x] for x in v])
            remapped += a['count']

    # copy donor inverse bind matrices
    da = B['accessors'][B['skins'][0]['inverseBindMatrices']]
    dbv = B['bufferViews'][da['bufferView']]
    dstart = dbv.get('byteOffset', 0) + da.get('byteOffset', 0)
    raw = bytes(Bbin[dstart:dstart + 64 * len(bj)])
    while len(Cbin) % 4:
        Cbin += b'\x00'
    C['bufferViews'].append({'buffer': 0, 'byteOffset': len(Cbin), 'byteLength': len(raw)})
    Cbin += raw
    acc = {k: v for k, v in da.items() if k not in ('bufferView', 'byteOffset')}
    acc['bufferView'] = len(C['bufferViews']) - 1
    C['accessors'].append(acc)
    ibm_acc = len(C['accessors']) - 1

    C['nodes'] = new_nodes
    C['skins'] = [{'name': 'Armature', 'joints': [bmap[bj_idx[bn[j]['name']]] for j in bj], 'inverseBindMatrices': ibm_acc}]
    roots = []
    arm_old = [k for k in bkeep if bn[k].get('name') == 'Armature']
    if arm_old:
        roots.append(bmap[arm_old[0]])
    roots += [umap[o] for o in cu if cpar.get(o) is None]
    if C.get('scenes'):
        scr = {k: v for k, v in C['scenes'][0].items() if k != 'nodes'}
        scr['nodes'] = roots
        C['scenes'] = [scr]
    C['scene'] = 0
    save_glb(out_path, C, Cbin)
    print('[rebase] nodes %d (donor skeleton %d + ours %d), joints %d, JOINTS_0 remapped %d, size %d' % (
        len(new_nodes), n_don, len(cu), len(bj), remapped, len(open(out_path, 'rb').read())), flush=True)


if __name__ == '__main__':
    rebase(sys.argv[1], sys.argv[2], sys.argv[3])
