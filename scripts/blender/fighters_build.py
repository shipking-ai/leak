"""Build LEAK's fighters in Blender from CC0 parts.

    blender -b -P scripts/blender/fighters_build.py -- <ubc dir> <fabric dir> <out dir> [rook cable forge cipher king volt halfsword coldforge epochus lavaeyes skullbash cassian silhouette widow]

Bodies, faces and hair: Quaternius Universal Base Characters (CC0). Fabric and leather: Poly Haven (CC0).
Every surface is a procedural material (weave, wear on edges, dirt in recesses, cracks, scars) that Cycles bakes into
one atlas per fighter: base colour, occlusion/roughness/metal, tangent normal and emission. Everything is weighted
to the 65-bone skeleton, so clips.glb plays on all of them.
"""
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

UBC, FAB, OUT, *ONLY = sys.argv[sys.argv.index('--') + 1:]
ONLY = ONLY or ['rook', 'cable', 'forge', 'cipher', 'king', 'volt', 'halfsword', 'coldforge', 'epochus', 'lavaeyes', 'skullbash', 'cassian', 'silhouette', 'widow']
GODOT = f'{UBC}/Base Characters/Godot - UE'
HAIR = f'{UBC}/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)'
TEX = f'{UBC}/Base Characters/Textures'
D = bpy.data


# ------------------------------------------------------------------ materials
def linear(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c] + [1]


def img(path, data=False, size=None, grey=False):
    key = os.path.basename(path) + ('g' if grey else '')
    if key in D.images: return D.images[key]
    i = D.images.load(path); i.name = key
    if size and i.size[0] > size: i.scale(size, size)
    if grey:  # neutral fabric detail around 1.0 mean, so the material colour sets the dye
        import numpy as np
        a = np.empty(len(i.pixels), 'f4'); i.pixels.foreach_get(a); a = a.reshape(-1, 4)
        l = a[:, :3].mean(1); l = np.clip(.78 * l / l.mean(), 0, 1); a[:, 0] = a[:, 1] = a[:, 2] = l
        i.pixels.foreach_set(a.ravel())
    if data: i.colorspace_settings.name = 'Non-Color'
    i.pack()
    return i


def mat(name, color, kind='cloth', rough=.8, metal=0., wear=None, dirt=.75, dust=0., fab=None, bump=1., tex=None, nor=None, emit=None, cracks=None, double=False, var=.22, relief=None, scorch=None, facet=None):
    """kind: cloth leather paint metal skin rock glass glow. cracks=(scale, width, colour, strength, mask) where mask is
    None or (centre, radius): glowing fractures fading out from a point."""
    m = D.materials.new(name); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links; b = N['Principled BSDF']; m['kind'] = kind
    m.use_backface_culling = not double
    def n(t, **kw):
        q = N.new('ShaderNode' + t)
        for k, v in kw.items(): setattr(q, k, v)
        return q
    def val(x):
        q = n('Value'); q.outputs[0].default_value = x; return q.outputs[0]
    def rgb(c):
        q = n('RGB'); q.outputs[0].default_value = c if len(c) == 4 else (*c, 1); return q.outputs[0]
    def math_(op, a, c=None, clamp=False):
        q = n('Math', operation=op, use_clamp=clamp)
        for k, x in enumerate((a, c)):
            if x is None: continue
            if isinstance(x, (int, float)): q.inputs[k].default_value = x
            else: L.new(x, q.inputs[k])
        return q.outputs[0]
    def mix(f, a, c, mode='MIX'):
        q = n('Mix', data_type='RGBA', blend_type=mode)
        if isinstance(f, (int, float)): q.inputs['Factor'].default_value = f
        else: L.new(f, q.inputs['Factor'])
        L.new(a, q.inputs[6]); L.new(c, q.inputs[7]); return q.outputs[2]
    def ramp(x, lo, hi):
        q = n('MapRange', clamp=True); q.interpolation_type = 'SMOOTHSTEP'; L.new(x, q.inputs[0]); q.inputs[1].default_value = lo; q.inputs[2].default_value = hi; return q.outputs[0]
    geo = n('NewGeometry'); pos = geo.outputs['Position']
    def noise(scale, detail=5, vec=None):
        q = n('TexNoise'); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = detail; L.new(vec or pos, q.inputs['Vector']); return q.outputs[0]
    def ridge(scale, detail=2, stretch=(1, 1, 1), warp=0.):
        """Creased noise: sharp crests, soft valleys."""
        vm = n('VectorMath', operation='MULTIPLY'); L.new(pos, vm.inputs[0]); vm.inputs[1].default_value = stretch; q = n('TexNoise'); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = detail; q.inputs['Distortion'].default_value = warp; L.new(vm.outputs[0], q.inputs['Vector'])
        return math_('SUBTRACT', 1, math_('ABSOLUTE', math_('SUBTRACT', math_('MULTIPLY', q.outputs[0], 4.), 2.)), True)
    folds = {'cloth': ((6.5, .011, (1, 1, .62), .8), (15, .0045, (1, 1, .8), 1.2)), 'leather': ((9, .006, (1, 1, .75), 1.0), (34, .0016, (1, 1, 1), 1.5))}.get(kind, ()); folds = [(ridge(sc, 2, st, wp), ds) for sc, ds, st, wp in folds]
    col = rgb(linear(color)); uvn = n('UVMap', uv_map='UVMap').outputs[0]
    if tex: t = n('TexImage', image=tex); L.new(uvn, t.inputs[0]); col = mix(1, t.outputs[0], col, 'MULTIPLY')
    if fab: t = n('TexImage', image=img(f'{FAB}/{fab}_diff.jpg', size=1024, grey=True)); L.new(uvn, t.inputs[0]); col = mix(.75, col, t.outputs[0], 'MULTIPLY'); col = mix(1, col, rgb([1.22] * 3), 'MULTIPLY')
    big, fine = noise(5.5), noise(60, 4)
    v = math_('ADD', math_('MULTIPLY', big, var * 2), 1 - var); cv = n('CombineColor'); [L.new(v, cv.inputs[k]) for k in range(3)]; col = mix(1, col, cv.outputs[0], 'MULTIPLY')
    if folds:  # crests catch dust and light, valleys stay dark
        fv = math_('ADD', math_('MULTIPLY', folds[0][0], .34), math_('ADD', math_('MULTIPLY', folds[1][0], .16), .72)); fc = n('CombineColor'); [L.new(fv, fc.inputs[k]) for k in range(3)]; col = mix(1, col, fc.outputs[0], 'MULTIPLY')
    if kind == 'skin':  # blood under thin skin, uneven tone, freckles
        col = mix(math_('MULTIPLY', ramp(noise(8, 4), .5, .72), .3), col, rgb((.5, .13, .08))); col = mix(math_('MULTIPLY', ramp(noise(170, 2), .66, .74), .22), col, rgb((.2, .07, .035)))
    if kind == 'metal':  # heat and oil staining
        col = mix(math_('MULTIPLY', ramp(noise(4, 6), .5, .7), .35), col, rgb((.05, .035, .028)))
    ao = n('AmbientOcclusion', samples=8); ao.inputs['Distance'].default_value = .09; occ = ao.outputs['AO']
    bv = n('Bevel', samples=6); bv.inputs['Radius'].default_value = .007; dp = n('VectorMath', operation='DOT_PRODUCT'); L.new(bv.outputs[0], dp.inputs[0]); L.new(geo.outputs['True Normal'], dp.inputs[1])
    edge = ramp(math_('MULTIPLY', math_('SUBTRACT', 1, dp.outputs['Value']), math_('ADD', math_('MULTIPLY', noise(26), 2.2), -.35)), .015, .12)
    edge = math_('MULTIPLY', edge, ramp(occ, .55, .85))
    hollow = ramp(occ, .95, .35); c0 = linear(color); dk = [x * .22 + y for x, y in zip(c0[:3], (.004, .003, .003))]
    if kind == 'skin': col = mix(math_('MULTIPLY', hollow, .55), col, rgb((.16, .045, .03)))
    else: col = mix(math_('MULTIPLY', hollow, dirt), col, rgb(dk))
    r = math_('ADD', math_('MULTIPLY', math_('SUBTRACT', noise(14), .5), .5 if kind in ('metal', 'paint', 'rock') else .22), rough); me = val(metal)
    if wear:
        amt = {'cloth': .5, 'leather': .8, 'paint': 1, 'metal': .9, 'rock': .45, 'glass': .4}.get(kind, .4); col = mix(math_('MULTIPLY', edge, amt), col, rgb(linear(wear)))
        if kind in ('metal', 'paint'):
            r = math_('SUBTRACT', r, math_('MULTIPLY', edge, .3)); me = math_('MAXIMUM', me, math_('MULTIPLY', edge, .9))
            sc = ramp(noise(9, 9, None), .54, .62); sv = n('VectorMath', operation='MULTIPLY'); L.new(pos, sv.inputs[0]); sv.inputs[1].default_value = (30, 30, 300); scr = math_('MULTIPLY', ramp(noise(1.2, 3, sv.outputs[0]), .66, .72), sc); col = mix(math_('MULTIPLY', scr, .7), col, rgb(linear(wear)))
    if dust:
        sx = n('SeparateXYZ'); L.new(pos, sx.inputs[0]); col = mix(math_('MULTIPLY', math_('MULTIPLY', ramp(sx.outputs[2], .5, .0), ramp(big, .35, .6)), dust), col, rgb((.17, .13, .095)))
    # relief
    h = {'cloth': ((90, .0004),), 'leather': ((55, .0011), (180, .0004)), 'skin': ((46, .0009), (300, .0004)), 'metal': ((11, .0034), (30, .0012), (120, .0003)), 'paint': ((30, .0005), (130, .0002)), 'rock': ((9, .011), (32, .006), (110, .0018)), 'glass': ((3, .001),)}.get(kind, ())
    nrm = None
    if fab: nor = img(f'{FAB}/{fab}_nor.jpg', True, 1024)
    if nor: t = n('TexImage', image=nor); L.new(uvn, t.inputs[0]); q = n('NormalMap', uv_map='UVMap'); q.inputs['Strength'].default_value = bump; L.new(t.outputs[0], q.inputs['Color']); nrm = q.outputs[0]
    for ht, dist in [*folds, *((noise(sc, 6), d_) for sc, d_ in h)]:
        q = n('Bump'); q.inputs['Strength'].default_value = 1; q.inputs['Distance'].default_value = dist; L.new(ht, q.inputs['Height'])
        if nrm: L.new(nrm, q.inputs['Normal'])
        nrm = q.outputs[0]
    em = rgb((0, 0, 0)); es = 1.
    if emit: em = rgb(linear(emit[0])); es = emit[1]
    if cracks:
        sc, wd, cc, es, mask = cracks; wob = n('TexNoise'); wob.inputs['Scale'].default_value = sc * 1.4; wob.inputs['Detail'].default_value = 5; L.new(pos, wob.inputs['Vector']); w2 = n('VectorMath', operation='SCALE'); L.new(wob.outputs[1], w2.inputs[0]); w2.inputs[3].default_value = .55 / sc; ad = n('VectorMath', operation='ADD'); L.new(pos, ad.inputs[0]); L.new(w2.outputs[0], ad.inputs[1])
        vo = n('TexVoronoi', feature='DISTANCE_TO_EDGE'); vo.inputs['Scale'].default_value = sc; L.new(ad.outputs[0], vo.inputs['Vector']); d0 = vo.outputs[0]; thick = math_('ADD', math_('MULTIPLY', noise(sc * .55, 2), 6.), -2.35); thick = math_('MINIMUM', thick, .95); wdn = math_('MULTIPLY', thick, wd * .72); cold = ramp(noise(sc * .32, 3), .40, .58)
        core = ramp(math_('DIVIDE', d0, math_('MAXIMUM', wdn, .0005)), 1.0, .25); halo = math_('MULTIPLY', ramp(math_('DIVIDE', d0, math_('MAXIMUM', wdn, .0005)), 4.5, .8), .22)
        v2 = n('TexVoronoi', feature='DISTANCE_TO_EDGE'); v2.inputs['Scale'].default_value = sc * 2.7; L.new(ad.outputs[0], v2.inputs['Vector']); hair = math_('MULTIPLY', math_('MULTIPLY', ramp(v2.outputs[0], .035, .006), ramp(math_('DIVIDE', d0, math_('MAXIMUM', wdn, .0005)), 9., 2.)), .4)
        core = math_('MAXIMUM', math_('MULTIPLY', core, math_('ADD', math_('MULTIPLY', cold, .86), .14)), math_('MULTIPLY', hair, cold)); halo = math_('MULTIPLY', halo, cold)
        if mask: ds = n('VectorMath', operation='DISTANCE'); L.new(pos, ds.inputs[0]); ds.inputs[1].default_value = mask[0]; k = ramp(ds.outputs['Value'], mask[1], mask[1] * .35); core = math_('MULTIPLY', core, k); halo = math_('MULTIPLY', halo, k)
        hotc = linear(cc); wh = [min(1, x + .45) for x in hotc[:3]]; em = mix(core, mix(halo, rgb((0, 0, 0)), rgb(hotc)), rgb([(x + y) / 2 for x, y in zip(hotc[:3], wh)])); col = mix(core, col, rgb((.01, .005, .004)))
        q = n('Bump'); q.inputs['Distance'].default_value = .006 if kind == 'rock' else .002; L.new(ramp(math_('DIVIDE', d0, math_('MAXIMUM', wdn, .0005)), .2, 3), q.inputs['Height'])
        if nrm: L.new(nrm, q.inputs['Normal'])
        nrm = q.outputs[0]
    if relief:  # sculpted height from relief(): deep parts darken and blush, crests catch light, and all of it lands in the normal map
        im, depth, low, high, *seam = relief; t = n('TexImage', image=im); L.new(uvn, t.inputs[0]); ht = t.outputs[0]
        col = mix(math_('MULTIPLY', ramp(ht, .5, .2), .62), col, rgb(linear(low))); col = mix(math_('MULTIPLY', ramp(ht, .58, .95), .5), col, rgb(linear(high)))
        q = n('Bump'); q.inputs['Strength'].default_value = 1; q.inputs['Distance'].default_value = depth; L.new(ht, q.inputs['Height'])
        if nrm: L.new(nrm, q.inputs['Normal'])
        nrm = q.outputs[0]
        if seam: es = seam[1]; em = mix(math_('MULTIPLY', ramp(ht, .36, .2), ramp(noise(7, 3), .36, .6)), rgb((0, 0, 0)), rgb(linear(seam[0])))
    if scorch:  # burnt from a height downwards: brown, then char, with the burn line still glowing
        z0, z1, cc, es, *tan = scorch; sx = n('SeparateXYZ'); L.new(pos, sx.inputs[0]); zz = math_('ADD', sx.outputs[2], math_('MULTIPLY', math_('SUBTRACT', noise(11, 7), .5), (z1 - z0) * 1.5)); k = ramp(zz, z1, z0)
        col = mix(math_('MULTIPLY', ramp(k, .02, .3), .7), col, rgb(linear(tan[0]) if tan else (.13, .05, .018))); col = mix(ramp(k, .3, .52), col, rgb((.012, .009, .008)))
        line = math_('MULTIPLY', math_('MULTIPLY', ramp(k, .36, .46), ramp(k, .62, .5)), ramp(noise(17, 3), .42, .62)); em = mix(line, rgb((0, 0, 0)), rgb(linear(cc)))
    if facet:  # a pavement of cut stones: every cell tilts its own way and takes the light on its own
        for sc, k in facet:
            vo = n('TexVoronoi'); vo.inputs['Scale'].default_value = sc; L.new(pos, vo.inputs['Vector']); ve = n('TexVoronoi', feature='DISTANCE_TO_EDGE'); ve.inputs['Scale'].default_value = sc; L.new(pos, ve.inputs['Vector']); sep = n('SeparateColor'); L.new(vo.outputs['Color'], sep.inputs[0]); v = math_('ADD', math_('MULTIPLY', sep.outputs[0], .75), .45); cv = n('CombineColor'); [L.new(v, cv.inputs[j]) for j in range(3)]; col = mix(1, col, cv.outputs[0], 'MULTIPLY'); col = mix(math_('MULTIPLY', ramp(ve.outputs[0], .09, .0), .7), col, rgb((.03, .035, .05)))
            tl = n('VectorMath', operation='SUBTRACT'); L.new(vo.outputs['Color'], tl.inputs[0]); tl.inputs[1].default_value = (.5, .5, .5); t2 = n('VectorMath', operation='SCALE'); L.new(tl.outputs[0], t2.inputs[0]); t2.inputs[3].default_value = k; ad = n('VectorMath', operation='ADD'); L.new(nrm or geo.outputs['Normal'], ad.inputs[0]); L.new(t2.outputs[0], ad.inputs[1]); nz = n('VectorMath', operation='NORMALIZE'); L.new(ad.outputs[0], nz.inputs[0]); nrm = nz.outputs[0]
    L.new(col, b.inputs['Base Color']); L.new(r, b.inputs['Roughness']); L.new(me, b.inputs['Metallic']); L.new(em, b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = es
    if nrm: L.new(nrm, b.inputs['Normal'])
    m['es'] = es if (emit or cracks or scorch or (relief and len(relief) > 4)) else 0.
    o = n('CombineColor'); o.name = 'ORM'; L.new(math_('ADD', math_('MULTIPLY', occ, .8), .2), o.inputs[0]); L.new(math_('MAXIMUM', math_('MINIMUM', r, 1.), .06), o.inputs[1]); L.new(me, o.inputs[2]); return m


# ------------------------------------------------------------------ body access
# Who has which skin: (base texture, tint over it). Anyone missing keeps what their own function asks for.
TONES = {
    'marcus': ('dark', '7d6152'), 'voidbane': ('dark', '765c52'), 'echo': ('dark', '8c6c5c'), 'spinover': ('dark', '967462'),
    'cassian': ('dark', 'ad8873'), 'vex': ('dark', 'b08a76'), 'rook': ('dark', 'c09a84'), 'gravity': ('dark', 'c8a188'),
    'halfsword': ('light', 'dcbb9c'), 'weak': ('dark', '8a6857'), 'atomic': ('dark', 'a9836c'), 'ante': ('dark', 'c4987c'), 'farid': ('dark', 'b48e72'), 'prism': ('dark', '785c50'), 'architect': ('light', 'd6c4b4'),
}


class Body:
    def __init__(self, skin, build, scars=None):
        """build: metres to push torso, arms and legs along the surface (negative = leaner)."""
        female = bool(build.get('female')); skin, tint = TONES.get(name, (skin, 'ffffff'))
        before = set(D.objects)
        bpy.ops.import_scene.gltf(filepath=f'{GODOT}/Superhero_{"Female" if female else "Male"}_FullBody.gltf')
        new = [o for o in D.objects if o not in before]
        for o in [o for o in new if o.name.startswith('Icosphere')]: D.objects.remove(o); new.remove(o)
        self.arm = next(o for o in new if o.type == 'ARMATURE')
        self.arm.data.pose_position = 'REST'
        self.obj = next(o for o in new if o.type == 'MESH' and o.name.lower().startswith('superhero'))
        self.face = [o for o in new if o.type == 'MESH' and o is not self.obj]
        self.female = female; sx = 'Female' if female else 'Male'
        t = {('Male', 'light'): 'T_Superhero_Male_Ligh.png', ('Male', 'dark'): 'T_Superhero_Male_Dark.png', ('Female', 'light'): 'T_Superhero_Female_Light_BaseColor.png', ('Female', 'dark'): 'T_Superhero_Female_Dark_BaseColor.png'}[(sx, skin)]
        self.obj.data.materials.clear()
        self.obj.data.materials.append(mat('Skin', tint, 'skin', .5, cracks=scars, var=.06, bump=1.25, tex=img(f'{TEX}/{t}', size=2048), nor=img(f'{TEX}/T_Superhero_{sx}_Normal.png', True, 2048)))
        self.obj.name = 'Body'
        # glTF splits vertices at UV seams; weld them (UVs live on the loops) so reshaping cannot open the skin
        bm = bmesh.new(); bm.from_mesh(self.obj.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5); bm.to_mesh(self.obj.data); bm.free()
        for a in [a for a in ('custom_normal', 'sharp_edge') if a in self.obj.data.attributes]: self.obj.data.attributes.remove(self.obj.data.attributes[a])
        for f in self.obj.data.polygons: f.use_smooth = True
        names = {g.index: g.name for g in self.obj.vertex_groups}; me = self.obj.data
        def part(v):
            t = {'arm': 0, 'fore': 0, 'leg': 0, 'torso': 0}
            for g in v.groups:
                n = names[g.group]
                if n.startswith('lowerarm'): t['fore'] += g.weight
                elif n.startswith('upperarm'): t['arm'] += g.weight
                elif n.startswith(('thigh', 'calf')): t['leg'] += g.weight
                elif n.startswith(('spine', 'pelvis', 'clavicle')): t['torso'] += g.weight
            return t
        parts = [part(v) for v in me.vertices]; nrm = [v.normal.copy() for v in me.vertices]; adj = [[] for _ in nrm]
        for e in me.edges: a, b = e.vertices; adj[a].append(b); adj[b].append(a)
        for _ in range(6): nrm = [(n + sum((nrm[j] for j in adj[i]), Vector())).normalized() for i, n in enumerate(nrm)]
        for v, t, n in zip(me.vertices, parts, nrm): v.co += n * sum(t[k] * build.get(k, 0) for k in t)
        if build.get('soft'):  # relax muscle definition
            for _ in range(build['soft']):
                new = [v.co.lerp(sum((me.vertices[j].co for j in adj[i]), Vector()) / max(1, len(adj[i])), .5 * min(1, sum(parts[i].values()))) for i, v in enumerate(me.vertices)]
                for v, c in zip(me.vertices, new): v.co = c
        if build.get('mould'):  # free-form push, in world space (the import carries no transform worth keeping apart)
            for v, n in zip(me.vertices, nrm): v.co += build['mould'](self.obj.matrix_world @ v.co, n)
        if build.get('cut'):  # deepen the lines between muscles: what a strong blur removes, put back harder
            far = [v.co.copy() for v in me.vertices]
            for _ in range(14): far = [far[i].lerp(sum((far[j] for j in adj[i]), Vector()) / max(1, len(adj[i])), .6) for i in range(len(far))]
            for i, v in enumerate(me.vertices): n = nrm[i]; d = (v.co - far[i]).dot(n); v.co += n * max(-.012, min(.014, d * build['cut'])) * min(1, sum(parts[i].values()))
        mw = self.obj.matrix_world
        self.co = [mw @ v.co for v in self.obj.data.vertices]
        names = {g.index: g.name for g in self.obj.vertex_groups}
        self.w = [{names[g.group]: g.weight for g in v.groups} for v in self.obj.data.vertices]
        self.bone = {b.name: (self.arm.matrix_world @ b.head_local, self.arm.matrix_world @ b.tail_local) for b in self.arm.data.bones}
        bm = bmesh.new(); bm.from_mesh(self.obj.data); bm.transform(mw); self.bvh = BVHTree.FromBMesh(bm); bm.free(); globals()['SKIN'] = self.bvh
        self.covered = set(); self.post = []; self.scale = {}

    def sum(self, i, *keys): return sum(w for n, w in self.w[i].items() if any(n.startswith(k) for k in keys))


def eyes_brows(B, brow_hex, glow=None):
    for o in B.face:
        m = o.data.materials[0].name.lower(); o.data.materials.clear()
        if 'eye' in m and 'hair' not in m and not o.name.startswith('Eyebrow'):
            o.name = 'Eyes'; o.data.materials.append(mat('Eyes', 'ffffff' if not glow else '55407a', 'glass', .12, var=0, dirt=.3, tex=img(f'{TEX}/T_Eye_Brown.png', size=256), emit=glow))
        else: o.name = 'Brows'; o.data.materials.append(mat('Brows', brow_hex, 'cloth', .7, double=True))


def add_hair(B, name, color):
    before = set(D.objects); bpy.ops.import_scene.gltf(filepath=f'{HAIR}/{name}.gltf')
    new = [o for o in D.objects if o not in before]; out = None
    for o in new:
        if o.type == 'MESH' and not o.name.startswith('Icosphere'):
            mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
            for md in list(o.modifiers): o.modifiers.remove(md)
            o.vertex_groups.clear(); g = o.vertex_groups.new(name='Head'); g.add(range(len(o.data.vertices)), 1, 'REPLACE')
            o.data.materials.clear(); n = '2' if name in ('Hair_Long', 'Hair_Buns') else '1'
            o.data.materials.append(mat('Hair', color, 'cloth', .5, var=.3, nor=img(f'{UBC}/Hairstyles/Textures/T_Hair_{n}_Normal.png', True, 512), double=True)); o.name = 'Hair'; out = o
    for o in new:
        if o is not out: D.objects.remove(o)
    return out


def head_fit(B, o):
    """Move imported hair onto this skeleton's head (packs share the rig, but the sexes differ in height)."""
    top = max(c.z for c in B.co); zs = [(o.matrix_world @ v.co).z for v in o.data.vertices]
    return top, max(zs)


# ------------------------------------------------------------------ garments
def shell(B, name, pick, offset, smooth=2, sub=1, hems=14, cover=True):
    """Copy the picked body faces and push them out. offset: metres, or fn(co, i)."""
    src = B.obj; ob = src.copy(); ob.data = src.data.copy(); ob.name = name; bpy.context.collection.objects.link(ob)
    ob.data.materials.clear()
    keep = [pick(B.co[i], i) for i in range(len(B.co))]
    if cover:
        for p in src.data.polygons:
            if all(keep[v] for v in p.vertices): B.covered.add(p.index)
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.transform(ob.matrix_world); bm.verts.ensure_lookup_table()
    lay = bm.verts.layers.int.new('src')
    for i, v in enumerate(bm.verts): v[lay] = i
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(keep[v.index] for v in f.verts)], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    hem(bm, hems)
    for _ in range(smooth): bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    mv = {v: v.normal * (offset(v.co, v[lay]) if callable(offset) else offset) for v in bm.verts}
    for v, d in mv.items(): v.co += d
    bm.to_mesh(ob.data); bm.free(); ob.matrix_world = Matrix()
    ob.parent = None
    for m in list(ob.modifiers): ob.modifiers.remove(m)
    if sub: apply(ob, 'SUBSURF', levels=sub)
    return ob


def hem(bm, n):
    """Relax open edges along themselves so cut lines run clean."""
    ed = [v for v in bm.verts if v.is_boundary]
    for _ in range(n):
        new = {}
        for v in ed:
            nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(nb) == 2: new[v] = v.co.lerp((nb[0].co + nb[1].co) / 2, .6)
        for v, c in new.items(): v.co = c


def apply(ob, kind, **kw):
    m = ob.modifiers.new('m', kind)
    for k, v in kw.items(): setattr(m, k, v)
    bpy.context.view_layer.objects.active = ob
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]): bpy.ops.object.modifier_apply(modifier='m')


def drape(B, ob, frames=26, grow=.05, pin=None, stiff=6, bend=.4, mass=.25, gap=.006):
    """Let the cloth fall. grow > 0 cuts the garment larger than the body so it folds."""
    col = B.obj.modifiers.new('col', 'COLLISION'); B.obj.collision.thickness_outer = gap; B.obj.collision.cloth_friction = 12
    c = ob.modifiers.new('cloth', 'CLOTH'); s = c.settings
    s.quality = 6; s.mass = mass; s.tension_stiffness = s.compression_stiffness = stiff; s.shear_stiffness = stiff * .6; s.bending_stiffness = bend
    s.shrink_min = -grow; s.air_damping = 2
    c.collision_settings.distance_min = gap; c.collision_settings.collision_quality = 3
    if pin:
        g = ob.vertex_groups.new(name='_pin')
        for v in ob.data.vertices:
            w = pin(v.co)
            if w > 0: g.add([v.index], min(1, w), 'REPLACE')
        s.vertex_group_mass = '_pin'
    sc = bpy.context.scene; sc.frame_start = 1; sc.frame_end = frames; c.point_cache.frame_end = frames
    for f in range(1, frames + 1): sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get(); me = D.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    for v, e in zip(ob.data.vertices, me.vertices): v.co = e.co
    D.meshes.remove(me); ob.modifiers.remove(c); B.obj.modifiers.remove(col); sc.frame_set(1)
    if '_pin' in ob.vertex_groups: ob.vertex_groups.remove(ob.vertex_groups['_pin'])


def finish(B, ob, material, thick=.006, uv=.35, clear=.004, relax=1, trim=None):
    """Push clear of the skin, thicken, unwrap at real-world scale, bind."""
    bm = bmesh.new(); bm.from_mesh(ob.data)
    for _ in range(relax): bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for v in bm.verts:
        hit = B.bvh.find_nearest(v.co)
        if hit[0] is not None:
            d = (v.co - hit[0]).dot(hit[1])
            if d < clear and hit[3] < .06: v.co = hit[0] + hit[1] * clear
    hem(bm, 6); loops = edge_loops(bm) if trim else []; bm.to_mesh(ob.data); bm.free()
    for lp in loops:
        if len(lp) > 8: t = tube('Piping', [c + n * thick * .6 for c, n in lp], trim[1], 6, True); weights_like(ob, t); box_uv(t, .1); bind(B, t, trim[0])
    if thick: apply(ob, 'SOLIDIFY', thickness=thick, offset=1, use_rim=True)
    box_uv(ob, uv); bind(B, ob, material)


def weights_like(src, ob):
    """Skin ob like the garment it is sewn to, so a hem never borrows weights from the other leg."""
    from mathutils.kdtree import KDTree
    vs = src.data.vertices; kd = KDTree(len(vs)); [kd.insert(v.co, i) for i, v in enumerate(vs)]; kd.balance(); ob.vertex_groups.clear(); gs = [ob.vertex_groups.new(name=g.name) for g in src.vertex_groups]
    for v in ob.data.vertices:
        for g in vs[kd.find(v.co)[1]].groups:
            if g.weight > 0: gs[g.group].add([v.index], g.weight, 'REPLACE')


def edge_loops(bm):
    left = {e for e in bm.edges if e.is_boundary}; out = []; bm.normal_update()
    while left:
        e = left.pop(); a, b = e.verts; lp = [a, b]
        while lp[-1] is not lp[0]:
            nx = next((f for f in lp[-1].link_edges if f in left), None)
            if not nx: break
            left.discard(nx); lp.append(nx.other_vert(lp[-1]))
        if lp[-1] is lp[0]: lp = lp[:-1]
        st = max(1, len(lp) // 90); out.append([(v.co.copy(), v.normal.copy()) for v in lp[::st]])
    return out


def tree_of(B, over):
    if not over: return [B.bvh]
    out = [B.bvh]
    for o in over: b = bmesh.new(); b.from_mesh(o.data); out.append(BVHTree.FromBMesh(b)); b.free()
    return out


def strap(B, pts, width, material, over=(), lift=.004, thick=.006, closed=False, bone=None, reach=.16):
    """Webbing that hugs whatever lies under it. pts: rough path; each point is pulled onto the outermost surface."""
    P = [Vector(p) for p in pts]; n = len(P); fine = []
    for i in range(n if closed else n - 1):  # catmull-rom
        p0, p1, p2, p3 = (P[(i + k) % n] if closed else P[max(0, min(n - 1, i + k))] for k in (-1, 0, 1, 2))
        for q in range(8): t = q / 8; fine.append(.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    if not closed: fine.append(P[-1])
    trees = tree_of(B, over); S2 = []
    for c in fine:
        h = B.bvh.find_nearest(c); nn = h[1]; best = h[0]
        for t in trees:
            r = t.ray_cast(h[0] + nn * reach, -nn)
            if r[0] is not None and (r[0] - h[0]).dot(nn) > (best - h[0]).dot(nn) - 1e-6 and (r[0] - h[0]).length < .14: best = r[0]
        S2.append((best + nn * lift, nn))
    for _ in range(3): S2 = [((S2[i - 1][0] + S2[i][0] * 2 + S2[(i + 1) % len(S2)][0]) / 4, (S2[i - 1][1] + S2[i][1] * 2 + S2[(i + 1) % len(S2)][1]).normalized()) if closed or 0 < i < len(S2) - 1 else S2[i] for i in range(len(S2))]
    V = []; F = []; m = len(S2)
    for i, (c, nn) in enumerate(S2):
        t = (S2[(i + 1) % m if closed else min(m - 1, i + 1)][0] - S2[i - 1 if closed or i else 0][0]).normalized(); w = t.cross(nn).normalized() * width / 2; V += [c - w, c - w + nn * thick, c + w + nn * thick, c + w]
    for i in range(m if closed else m - 1):
        for j in range(4): F.append([i * 4 + j, i * 4 + (j + 1) % 4, ((i + 1) % m) * 4 + (j + 1) % 4, ((i + 1) % m) * 4 + j])
    if not closed: F += [[0, 1, 2, 3], [(m - 1) * 4 + k for k in (3, 2, 1, 0)]]
    o = mesh('Strap', V, F); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); apply(o, 'BEVEL', width=.0012, segments=1, limit_method='ANGLE')
    if bone: rigid(B, o, bone, material); return o, S2
    weights_from(B, o); box_uv(o, .12); bind(B, o, material); return o, S2


def buckle(B, at, nn, along, w, bone, material):
    """Small roller buckle sitting on a strap."""
    u = along.normalized(); v = nn.cross(u).normalized(); R = Matrix((u, v, nn)).transposed(); o = box('Buckle', at + nn * .007, (w * .85, w * 1.25, .007), R, .002); rigid(B, o, bone, material)
    rigid(B, box('BuckleHole', at + nn * .0085, (w * .5, w * .85, .008), R, .002), bone, B.black)


def boot(B, s, upper, sole, trim, shaft=.16, bulk=1., laces=6, cap=None):
    """High-top built in sections: vamp, shaft, toe cap, lugged sole, laces."""
    a, bl = B.bone['foot_' + s][0], B.bone['ball_' + s][0]; f = Vector((bl.x - a.x, bl.y - a.y, 0)).normalized(); sd = Vector((-f.y, f.x, 0)); Z = Vector((0, 0, 1))
    vs = [c for i, c in enumerate(B.co) if c.z < .09 and B.sum(i, 'foot_' + s, 'ball_' + s) > .5]; heel = min((c - a).dot(f) for c in vs) - .012; toe = max((c - a).dot(f) for c in vs) + .02; base = Vector((a.x, a.y, 0)); L = toe - heel; k = bulk
    prof = [(0, .024, .05, .062), (.06, .034, .062, .07), (.22, .039, .078, .072), (.42, .041, .078, .066), (.6, .046, .06, .054), (.78, .049, .046, .043), (.92, .041, .037, .035), (1, .02, .024, .024)]
    va = loft('Vamp', [(base + f * (heel + L * t) + Z * (.024 + h * .5), sd, Z, w * k, (h * .5 + .012) * (k * .5 + .5), 2.5) for t, w, h, _ in prof], 30); apply(va, 'SUBSURF', levels=1); weights_from(B, va); box_uv(va, .2); bind(B, va, upper)
    top = a.z + shaft; c0 = base + f * (heel + L * .2)
    sh = loft('Shaft', [(c0.lerp(Vector((a.x, a.y, 0)), .4 + .6 * t) + Z * (.05 + (top - .05) * t) + f * .004, sd, f, (.043 + .014 * t) * k, (.055 + .006 * t) * k, 2.3) for t in (0, .2, .45, .7, .9, 1)], 30); apply(sh, 'SUBSURF', levels=1); weights_from(B, sh); box_uv(sh, .2); bind(B, sh, upper)
    cu = tube('Cuff', [Vector((a.x, a.y, top)) + f * .004 + sd * math.cos(q) * .058 * k + f * math.sin(q) * .063 * k for q in [2 * math.pi * i / 24 for i in range(24)]], .009, 8, True); weights_from(B, cu); box_uv(cu, .1); bind(B, cu, trim)
    B.covered |= {p.index for p in B.obj.data.polygons if all(B.co[v].z < top - .02 and B.sum(v, 'foot_' + s, 'ball_' + s, 'calf_' + s) > .5 for v in p.vertices)}
    n = 34; V = []; F = []
    def outline(q, g):  # stadium shape, narrower at the waist
        t = (1 - math.cos(q)) / 2; w = (.036 + .02 * math.sin(min(1, max(0, (t - .0) / 1)) * math.pi) + .012 * t - .012 * math.exp(-((t - .4) / .15) ** 2)) * k + g; return base + f * (heel - g + (L + 2 * g) * t) + sd * math.sin(q) * w * 1.0 * (abs(math.sin(q)) ** -.35 if abs(math.sin(q)) > .05 else 1) ** .55
    for g, z in ((.0, 0), (.004, .004), (.006, .026), (.003, .034), (-.006, .036)):
        for i in range(n): q = 2 * math.pi * i / n; t = (1 - math.cos(q)) / 2; V.append(outline(q, g) + Z * (z + .016 * max(0, (t - .72) / .28) ** 1.6))
    for r in range(4):
        for i in range(n): F.append([r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i])
    F += [list(range(n))[::-1], [4 * n + i for i in range(n)]]; so = mesh('Sole', V, F); bm = bmesh.new(); bm.from_mesh(so.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(so.data); bm.free(); weights_from(B, so); box_uv(so, .15); bind(B, so, sole); so.data.set_sharp_from_angle(angle=.7)
    for i in range(11):  # lugs
        t = .06 + .88 * i / 10
        for g in (1, -1): q = math.acos(1 - 2 * t) * g; c = outline(q, .003); o = box('Lug', c + Z * (.011 + .016 * max(0, (t - .72) / .28) ** 1.6), (.012, .015, .02), Matrix((sd, f, Z)).transposed(), .002); weights_from(B, o); bind(B, o, sole); box_uv(o, .1)
    if cap: tc = loft('Cap', [(base + f * (heel + L * t) + Z * (.026 + h * .5), sd, Z, w * k + .004, (h * .5 + .014) * (k * .5 + .5) + .002, 2.5) for t, w, h, _ in ((.76, .0492, .0475, 0), (.86, .046, .041, 0), (.94, .038, .035, 0), (1.005, .02, .024, 0))], 30); apply(tc, 'SUBSURF', levels=1); weights_from(B, tc); box_uv(tc, .2); bind(B, tc, cap)
    b2 = bmesh.new(); b2.from_mesh(va.data); t1 = BVHTree.FromBMesh(b2); b2.free(); b2 = bmesh.new(); b2.from_mesh(sh.data); t2 = BVHTree.FromBMesh(b2); b2.free()
    for i in range(laces):
        u = i / max(1, laces - 1); z = .1 + (top - .13) * u; fw = L * (.62 - .3 * min(1, u * 1.6)); c = base + f * (heel + fw) + Z * z; pts = []
        for j in range(7):
            x = (j / 6 - .5) * .05 * k; o = c + sd * x + Z * (.007 * (1 if j % 2 else -1) * 0) + f * .2 + Z * .0; r = [h for h in (t.ray_cast(o, -f - Z * .25 * (1 - u)) for t in (t1, t2)) if h[0]]
            if r: h = min(r, key=lambda h: h[3]); pts.append(h[0] + h[1] * .003)
        if len(pts) > 3: la = tube('Lace', pts, .0042, 6); weights_from(B, la); bind(B, la, trim); box_uv(la, .1)


def box_uv(ob, scale):
    me = ob.data; 
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    l = me.uv_layers.new(name='UVMap').data
    for p in me.polygons:
        n = p.normal; ax = max(range(3), key=lambda k: abs(n[k])); a, b = [(1, 2), (0, 2), (0, 1)][ax]
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co; l[li].uv = (c[a] / scale, c[b] / scale)


def bind(B, ob, material):
    if material: ob.data.materials.clear(); ob.data.materials.append(material)
    for p in ob.data.polygons: p.use_smooth = True
    ob.parent = B.arm; m = ob.modifiers.new('arm', 'ARMATURE'); m.object = B.arm


def rigid(B, ob, bone, material, smooth=True, uv=.35):
    """Hard part that follows one bone."""
    ob.vertex_groups.clear(); g = ob.vertex_groups.new(name=bone); g.add(range(len(ob.data.vertices)), 1, 'REPLACE')
    if uv: box_uv(ob, uv)
    bind(B, ob, material)
    for p in ob.data.polygons: p.use_smooth = smooth
    return ob


def mesh(name, verts, faces):
    me = D.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update(); o = D.objects.new(name, me); bpy.context.collection.objects.link(o); return o


def box(name, c, s, rot=None, bevel=.006):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, verts=bm.verts, vec=s)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(s) * .4), segments=2, affect='EDGES', profile=.6)
    if rot: bm.transform(rot.to_4x4())
    bmesh.ops.translate(bm, verts=bm.verts, vec=c); me = D.meshes.new(name); bm.to_mesh(me); bm.free()
    o = D.objects.new(name, me); bpy.context.collection.objects.link(o); return o


def tube(name, pts, r, seg=10, closed=False):
    """Swept tube; r: number or fn(u)."""
    pts = [Vector(p) for p in pts]; n = len(pts); V = []; F = []; up = Vector((0, 0, 1)); prev = None
    for i, p in enumerate(pts):
        t = (pts[(i + 1) % n if closed else min(n - 1, i + 1)] - pts[(i - 1) % n if closed else max(0, i - 1)]).normalized()
        a = (prev - t * prev.dot(t)).normalized() if prev else (t.cross(up) if abs(t.z) < .9 else t.cross(Vector((1, 0, 0)))).normalized()
        prev = a; b = t.cross(a); rr = r(i / (n - 1)) if callable(r) else r
        for k in range(seg): q = 2 * math.pi * k / seg; V.append(p + (a * math.cos(q) + b * math.sin(q)) * rr)
    for i in range(n if closed else n - 1):
        for k in range(seg): F.append([i * seg + k, i * seg + (k + 1) % seg, ((i + 1) % n) * seg + (k + 1) % seg, ((i + 1) % n) * seg + k])
    if not closed: F.append(list(range(seg))[::-1]); F.append([(n - 1) * seg + k for k in range(seg)])
    return mesh(name, V, F)


def ring(B, name, z_or_bone, thick, height, sel, material, pad=.004):
    """Belt / strap: slice the body region at a height and extrude the outline outward."""
    pts = [c for i, c in enumerate(B.co) if sel(c, i) and abs(c.z - z_or_bone) < .03]
    cx = sum(p.x for p in pts) / len(pts); cy = sum(p.y for p in pts) / len(pts); n = 40; R = [0] * n
    for p in pts:
        k = int((math.atan2(p.y - cy, p.x - cx) / (2 * math.pi) % 1) * n) % n; R[k] = max(R[k], math.hypot(p.x - cx, p.y - cy))
    for k in range(n):
        if R[k] == 0: R[k] = max(R[k - 1], R[(k + 1) % n])
    R = [(R[k - 1] + R[k] * 2 + R[(k + 1) % n]) / 4 for k in range(n)]
    V = []; F = []
    for k in range(n):
        q = 2 * math.pi * (k + .5) / n
        for r, z in ((R[k] + pad, -1), (R[k] + pad + thick, -1), (R[k] + pad + thick, 1), (R[k] + pad, 1)):
            V.append(Vector((cx + math.cos(q) * r, cy + math.sin(q) * r, z_or_bone + z * height / 2)))
    for k in range(n):
        for j in range(4): F.append([k * 4 + j, ((k + 1) % n) * 4 + j, ((k + 1) % n) * 4 + (j + 1) % 4, k * 4 + (j + 1) % 4])
    o = mesh(name, V, F); weights_from(B, o); box_uv(o, .3); bind(B, o, material); return o


def weights_from(B, ob):
    from mathutils.kdtree import KDTree
    if not hasattr(B, 'kd'):
        B.kd = KDTree(len(B.co))
        for i, c in enumerate(B.co): B.kd.insert(c, i)
        B.kd.balance()
    gs = {}
    for v in ob.data.vertices:
        acc = {}; tot = 0
        for _, i, d in B.kd.find_n(v.co, 4):
            k = 1 / (d + .004); tot += k
            for n, w in B.w[i].items(): acc[n] = acc.get(n, 0) + w * k
        for n, w in acc.items():
            if w / tot > .01: (gs.get(n) or gs.setdefault(n, ob.vertex_groups.new(name=n))).add([v.index], w / tot, 'REPLACE')


def shoes(B, upper, sole, high=.13, puff=.012, sole_h=.032):
    """Upper: smoothed, inflated foot. Sole: beveled slab from its outline."""
    for s in 'lr':
        sg = 1 if s == 'l' else -1
        o = shell(B, 'Shoe_' + s, lambda c, i: c.x * sg > 0 and c.z < high and B.sum(i, 'foot_' + s, 'ball_' + s, 'calf_' + s) > .5, puff, smooth=7, sub=1)
        bm = bmesh.new(); bm.from_mesh(o.data); lo = min(v.co.z for v in bm.verts)
        for v in bm.verts:
            f = max(0, min(1, (.055 - v.co.z) / .055)); v.co.z = max(v.co.z, sole_h * .75)
            if v.co.y < B.bone['ball_' + s][0].y: v.co.z = max(v.co.z, sole_h * .75) + .006 * f
        bm.to_mesh(o.data); bm.free(); finish(B, o, upper, .007, .25, .003)
        pts = [Vector((v.co.x, v.co.y)) for v in o.data.vertices if v.co.z < .075]
        import mathutils
        hull = [pts[i] for i in mathutils.geometry.convex_hull_2d(pts)]; c = sum(hull, Vector((0, 0))) / len(hull); n = len(hull)
        V = []; F = []
        for k, z in ((.93, 0), (1.03, .006), (1.05, sole_h * .8), (1.01, sole_h * 1.15)):
            for p in hull: q = c + (p - c) * k; V.append((q.x, q.y, z + (.012 * max(0, (c.y - .07 - q.y) / .1) if z < .02 else 0)))
        for j in range(3):
            for i in range(n): F.append([j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i])
        F.append(list(range(n))[::-1]); F.append([3 * n + i for i in range(n)])
        so = mesh('Sole_' + s, V, F); weights_from(B, so); box_uv(so, .2); bind(B, so, sole)
        for p in so.data.polygons: p.use_smooth = False


def strip_covered(B, margin=2):
    """Remove skin hidden under clothes, keeping a margin at the edges."""
    me = B.obj.data; bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); cov = set(B.covered)
    for _ in range(margin): cov = {f for f in cov if all(g.index in cov for e in bm.faces[f].edges for g in e.link_faces)}
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in cov], context='FACES'); bm.to_mesh(me); bm.free()


def stripe(ob, material, bands):
    ob.data.materials.append(material); k = len(ob.data.materials) - 1
    bm = bmesh.new(); bm.from_mesh(ob.data)
    for z in sorted({z for b in bands for z in b}): bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1), dist=1e-4)
    bm.to_mesh(ob.data); bm.free()
    for p in ob.data.polygons:
        if any(lo < p.center.z < hi for lo, hi in bands): p.material_index = k


def cowl(B, name, centre, material, extra=(), pad=.03, open_deg=62, drop=.16, back=.03):
    """Hood: rays from the head centre, floored to a smooth radius, open at the face."""
    bm = bmesh.new(); bm.from_mesh(B.obj.data); bm.transform(B.obj.matrix_world)
    trees = [B.bvh]
    for o in extra:
        b2 = bmesh.new(); b2.from_mesh(o.data); b2.transform(o.matrix_world); trees.append(BVHTree.FromBMesh(b2)); b2.free()
    bm.free(); nu, nv = 44, 26; V = []; F = []
    for j in range(nv):
        t = j / (nv - 1); el = math.radians(88 - 138 * t)
        for i in range(nu):
            u = i / (nu - 1) * 2 - 1; op = open_deg * (1 - .75 * max(0, math.sin(el)) ** 2); az = u * math.radians(180 - op)
            d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))); r = .105
            for tr in trees:
                h = tr.ray_cast(centre + d * .5, -d)
                if h[0] and (h[0] - centre).length < .19: r = max(r, (h[0] - centre).length)
            q = centre + d * (r + pad + back * max(0, d.y)); V.append(q)
    for j in range(nv - 1):
        for i in range(nu - 1): F.append([j * nu + i, (j + 1) * nu + i, (j + 1) * nu + i + 1, j * nu + i + 1])
    o = mesh(name, V, F); bm = bmesh.new(); bm.from_mesh(o.data)
    for _ in range(4): bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    if sum(f.normal.dot(f.calc_center_median() - centre) for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free(); weights_from(B, o); apply(o, 'SUBSURF', levels=1); apply(o, 'SOLIDIFY', thickness=.012, offset=1, use_rim=True); box_uv(o, .3); bind(B, o, material); return o


def leg(B, i): return B.sum(i, 'pelvis', 'thigh', 'calf', 'foot', 'ball')
def armw(B, i, s=''): return B.sum(i, 'upperarm' + (f'_{s}' if s else ''), 'lowerarm' + (f'_{s}' if s else ''), 'hand' + (f'_{s}' if s else ''), 'thumb', 'index', 'middle', 'ring', 'pinky')
def headw(B, i): return B.sum(i, 'Head', 'head', 'neck')


# ------------------------------------------------------------------ hard-surface kit
def V3(*a): return Vector(a)


def loft(name, rings, seg=28, caps=True):
    """rings: (centre, u, v, ru, rv, exponent). Superellipse sections joined into a tube."""
    V = []; F = []; n = len(rings)
    for c, u, v, ru, rv, ex in rings:
        for k in range(seg):
            a = 2 * math.pi * k / seg; x, y = math.cos(a), math.sin(a); q = 2 / ex
            V.append(c + u * (abs(x) ** q * math.copysign(ru, x)) + v * (abs(y) ** q * math.copysign(rv, y)))
    for i in range(n - 1):
        for k in range(seg): F.append([i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k])
    if caps: F.append(list(range(seg))[::-1]); F.append([(n - 1) * seg + k for k in range(seg)])
    o = mesh(name, V, F); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); return o


def limb(name, a, b, prof, front=(0, -1, 0), ex=2.4, seg=28):
    """Loft along a->b. prof: (t, half width, half depth[, push toward front])."""
    t = (b - a).normalized(); f = Vector(front); v = (f - t * f.dot(t)).normalized(); u = t.cross(v)
    return loft(name, [(a.lerp(b, p[0]) + v * (p[3] if len(p) > 3 else 0), u, v, p[1], p[2], ex) for p in prof], seg)


def blob(name, c, r, ex=2.6, rot=None, seg=28, rows=16):
    V = []; F = []; q = 2 / ex; sp = lambda x: abs(x) ** q * math.copysign(1, x); R = rot or Matrix.Identity(3)
    for j in range(rows + 1):
        e = -math.pi / 2 + math.pi * j / rows
        for k in range(seg): a = 2 * math.pi * k / seg; V.append(Vector(c) + R @ V3(sp(math.cos(e)) * sp(math.cos(a)) * r[0], sp(math.cos(e)) * sp(math.sin(a)) * r[1], sp(math.sin(e)) * r[2]))
    for j in range(rows):
        for k in range(seg): F.append([j * seg + k, j * seg + (k + 1) % seg, (j + 1) * seg + (k + 1) % seg, (j + 1) * seg + k])
    o = mesh(name, V, F); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); return o


def shard(name, a, b, w, d, side, belly=.3):
    """Long faceted crystal from a to b."""
    t = (b - a).normalized(); sd = Vector(side); u = (sd - t * sd.dot(t)).normalized(); v = t.cross(u); m = a.lerp(b, belly); V = [a, m + u * w, m + v * d, m - u * w * .8, m - v * d, b]
    o = mesh(name, V, [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]]); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); return o


def shatter(ob, seeds, gap=.006, thick=.014, lift=None):
    """Cut a surface into straight-edged voronoi plates with gaps between them."""
    out = bmesh.new(); seeds = [Vector(p) for p in seeds]
    for i, p in enumerate(seeds):
        bm = bmesh.new(); bm.from_mesh(ob.data)
        for j, q in enumerate(seeds):
            if i == j or not bm.faces: continue
            n = (q - p).normalized(); r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(p + q) / 2 - n * gap / 2, plane_no=n, clear_outer=True)
        if bm.faces:
            if lift:
                k = lift(p)
                for v in bm.verts: v.co += k
            me = D.meshes.new('t'); bm.to_mesh(me); out.from_mesh(me); D.meshes.remove(me)
        bm.free()
    out.to_mesh(ob.data); out.free(); apply(ob, 'SOLIDIFY', thickness=thick, offset=-1, use_rim=True); return ob


def seeds_on(ob, n, seed):
    import random
    r = random.Random(seed); vs = [v.co.copy() for v in ob.data.vertices]; out = [r.choice(vs)]
    while len(out) < n:  # farthest-point sampling keeps plates even
        c = [r.choice(vs) for _ in range(12)]; out.append(max(c, key=lambda p: min((p - q).length for q in out)))
    return out


def soft(B, ob, material):
    weights_from(B, ob); bind(B, ob, material); return ob


def flat(ob):
    for p in ob.data.polygons: p.use_smooth = False
    return ob


def sharp(ob, deg=38):
    """Smooth shading that still breaks at hard corners."""
    me = ob.data; me.set_sharp_from_angle(angle=math.radians(deg)); return ob


def nobody(B):
    D.objects.remove(B.obj)
    for o in B.face: D.objects.remove(o)
    B.obj = None


# ------------------------------------------------------------------ the fighters
def marks(B):
    b = B.bone; B.black = mat('Black', '0b0b0d', 'cloth', .8); return b, abs(b['upperarm_l'][0].x), abs(b['lowerarm_l'][0].x), abs(b['hand_l'][0].x), b['spine_01'][0].z, b['foot_l'][0].z, b['neck_01'][0].z, b['Head' if 'Head' in b else 'head'][0]


def around(B, z, r=.3, n=14, tilt=0.):
    """Points circling the torso, for belts."""
    return [Vector((math.cos(q) * r, math.sin(q) * r, z + tilt * math.cos(q))) for q in [2 * math.pi * i / n for i in range(n)]]


def limb_ring(a, b, t, r=.12, n=12):
    """Ring on the skin of one limb: cast outwards from the bone so the other leg is never hit."""
    c = a.lerp(b, t); ax = (b - a).normalized(); u = ax.orthogonal().normalized(); v = ax.cross(u); out = []
    for i in range(n): q = 2 * math.pi * i / n; d = u * math.cos(q) + v * math.sin(q); h = SKIN.ray_cast(c, d, .2); out.append(h[0] if h[0] else c + d * r * .6)
    return out


def bandage(B, s, t0, t1, material, turns=7, r=.007):
    """Overlapping wound strips on a forearm."""
    e, h = B.bone['lowerarm_' + s][0], B.bone['hand_' + s][0]; pts = []; ax = (h - e).normalized(); u = ax.orthogonal().normalized(); v = ax.cross(u); n = turns * 9
    for k in range(n): q = k / (n - 1); a = q * turns * 2 * math.pi; pts.append(e.lerp(h, t0 + (t1 - t0) * q) + (u * math.cos(a) + v * math.sin(a)) * .1)
    return strap(B, pts, .036, material, lift=.0025, thick=.0035)


def rook():
    """Street fighter of about twenty. A living shadow has eaten his right arm and is working up his neck."""
    B = Body('light', dict(arm=-.004, torso=-.004, leg=-.002, soft=1)); eyes_brows(B, '17111d', ('a35cff', 2.2)); hr = add_hair(B, 'Hair_SimpleParted', '241733')
    bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Z = V3(1, 0, 0), V3(0, 0, 1)
    ink = mat('Hoodie', '3a3350', 'cloth', .9, wear='8f86ad', fab='jogging_melange', bump=1.5); jack = mat('Jacket', '17161d', 'leather', .52, wear='6e6878', fab='fabric_leather_02', bump=1.2); jog = mat('Cargo', '2a2b33', 'cloth', .88, wear='6d6f7c', dust=.5, fab='denim_fabric', bump=1.3); vio = mat('Violet', '6a35b0', 'cloth', .75, wear='a880e6', fab='cotton_jersey', bump=1.3); wrap = mat('Wraps', 'b9ab92', 'cloth', .95, wear='e8dcc4', fab='rough_linen', bump=1.6); web = mat('Webbing', '101014', 'cloth', .8, wear='55535e', fab='rough_linen'); steel = mat('Steel', '8d9099', 'metal', .38, .95, wear='dfe3ea')
    shd = mat('Shadow', '100b1a', 'rock', .42, wear='4b3a78', cracks=(15, .03, '8a35ff', 5., None)); claw = mat('Claw', '1a1030', 'glass', .2, .2, wear='9a6cff', cracks=(26, .02, 'a45cff', 4., None))
    p = shell(B, 'Cargo', lambda c, i: ank + .05 < c.z < waist + .06 and leg(B, i) > .3, lambda c, i: .014 + .02 * max(0, min(1, (waist - .12 - c.z) / .3)) * (1 if c.z > ank + .16 else .3), 4, hems=5)
    drape(B, p, 26, .11, lambda c: 1 if c.z > waist - .01 or c.z < ank + .085 else 0, bend=.15); finish(B, p, jog, .005, .3, trim=(jog, .006))
    # sleeveless hoodie under a cropped jacket worn on the left side only
    h = shell(B, 'Hoodie', lambda c, i: waist - .1 < c.z < neck + .04 and abs(c.x) < sh + .035 and headw(B, i) < .7 and B.sum(i, 'thigh') < .9, .013, 4, hems=6)
    drape(B, h, 26, .1, lambda c: 1 if c.z > neck - .02 or c.z < waist - .075 or abs(c.x) > sh + .01 else 0, bend=.2); finish(B, h, ink, .006, .3, trim=(vio, .0055))
    j = shell(B, 'Jacket', lambda c, i: waist + .06 < c.z < neck + .01 and c.x < wrist - .075 and c.x > (-.02 if c.y > 0 else .055 + .03 * max(0, (neck - c.z) / .3)) and headw(B, i) < .5, lambda c, i: .03 + .008 * max(0, min(1, (abs(c.x) - .2) / .1)), 4, hems=8, cover=False)
    drape(B, j, 24, .09, lambda c: 1 if c.z > neck - .06 or c.x > wrist - .1 or c.z < waist + .08 else 0, bend=1.2, stiff=9); finish(B, j, jack, .007, .3, .02, trim=(web, .006))
    top = max(c.z for c in B.co); cowl(B, 'Hood', V3(0, hd.y + .012, (hd.z + top) / 2 + .008), ink, [hr], .02, 60, back=.035)
    nose = min((c for i, c in enumerate(B.co) if headw(B, i) > .9), key=lambda c: c.y)
    g = shell(B, 'Mask', lambda c, i: headw(B, i) > .15 and neck - .02 < c.z < nose.z + .008 and c.y < hd.y + .045, .006, 3, cover=False, hems=8); finish(B, g, jack, .004, .2, .005, 1, trim=(vio, .003))
    for sx in (1, -1): rigid(B, box('Vent', nose + V3(sx * .031, .026, -.03), (.02, .008, .014), Matrix.Rotation(sx * .75, 3, 'Z'), .003), 'Head', steel)
    # the arm: swollen, plated in cracked black, spined
    sel = lambda c, i: c.x < -(sh - .01) and armw(B, i) > .4
    a = shell(B, 'ShadowArm', sel, lambda c, i: .004 + .016 * math.exp(-((abs(c.x) - elbow - .1) / .09) ** 2) + .012 * math.exp(-((abs(c.x) - sh - .06) / .06) ** 2), 1, sub=1, hems=0); finish(B, a, shd, 0, .3, .002, 0)
    ridge = shell(B, 'ArmRidge', lambda c, i: c.x < -(elbow - .02) and c.x > -(wrist - .01) and armw(B, i) > .5 and c.y > B.bone['lowerarm_r'][0].y - .012, .024, 2, cover=False, hems=4); shatter(ridge, [V3(-elbow - .03 - .052 * k, .06 if k % 2 else -.0, B.bone['lowerarm_r'][0].z + (.05 if k % 3 else -.04)) for k in range(6)], .007, .012, lambda p: V3(0, .006, .004)); sharp(soft(B, ridge, shd))
    for f in ('thumb', 'index', 'middle', 'ring', 'pinky'): a, b = bone[f + '_03_r']; d = (b - a).normalized(); flat(rigid(B, shard('Claw', a + d * .008, a + d * .062 - Z * .008, .009, .0075, (0, 0, 1), .22), f + '_03_r', claw))
    e = bone['lowerarm_r'][0]
    for x, l, y in ((-.02, .13, .035), (.045, .1, .04), (.1, .075, .035), (.15, .05, .03)): flat(rigid(B, shard('Spine', e + V3(-x, y, .02), e + V3(-x + l * .85, y + l * .55, .02 + l * .5), .014, .02, (0, 0, 1), .22), 'lowerarm_r', shd))
    u = bone['upperarm_r'][0]
    for k in range(4): q = k / 3; flat(rigid(B, shard('ShSpine', u + V3(-.01 - .035 * k, .03, .055), u + V3(.03 - .035 * k, .09 + .02 * k, .15 - .02 * k), .015, .02, (0, 0, 1), .25), 'upperarm_r', shd))
    # kit
    w, _ = bandage(B, 'l', .5, .97, wrap, 5)
    hw = shell(B, 'HandWrap', lambda c, i: wrist - .02 < c.x < bone['middle_01_l'][1].x + .002 and armw(B, i) > .5, .004, 1, cover=False, hems=4); finish(B, hw, wrap, .003, .14, .002, 0, trim=(wrap, .003))
    bl, pt = strap(B, around(B, waist - .045, tilt=.02), .042, web, [h, p], .003, .006, True); buckle(B, pt[int(len(pt) * .75)][0], pt[int(len(pt) * .75)][1], X, .046, 'pelvis', steel)
    cs, pt = strap(B, [V3(.1, -.2, waist + .02), V3(.03, -.25, waist + .16), V3(-.08, -.22, waist + .3), V3(-.14, -.08, neck + .02), V3(-.1, .1, neck - .04), V3(.04, .2, waist + .24), V3(.15, .16, waist + .08)], .034, web, [h], .004); buckle(B, pt[14][0], pt[14][1], pt[15][0] - pt[13][0], .038, 'spine_02', steel)
    for s2, t in (('r', .38), ('r', .54)): th, kn = bone['thigh_' + s2][0], bone['calf_' + s2][0]; st, pt = strap(B, limb_ring(th, kn, t, .16), .028, web, [p], .003, .005, True, reach=.05)
    th, kn = bone['thigh_r'][0], bone['calf_r'][0]; m = th.lerp(kn, .46); rigid(B, box('Pouch', m + V3(-.125, .01, 0), (.045, .11, .135), Matrix.Rotation(.06, 3, 'Y'), .01), 'thigh_r', jog); rigid(B, box('Flap', m + V3(-.13, .008, .045), (.05, .116, .055), Matrix.Rotation(.06, 3, 'Y'), .008), 'thigh_r', jack)
    for s2 in 'lr': boot(B, s2, jack, mat('Rubber' + s2, 'c9c2b4', 'cloth', .8, wear='f0ece2', dirt=.9, dust=.8), vio, .1, 1.04)
    B.scale = dict(hand_r=1.1, hand_l=1.0); return B


def cable():
    """High-voltage lineman built like a wrestler. Survived a strike: the burn still glows through his chest and right arm."""
    q = (-.48, -.1, 1.33); B = Body('light', dict(arm=.009, fore=.007, torso=.010, leg=.006), (13, .02, '3fb4ff', 3.2, (q, .55))); eyes_brows(B, '6b3514'); add_hair(B, 'Hair_Beard', '7d3a16'); add_hair(B, 'Hair_Buzzed', '6b3214')
    bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Z = V3(1, 0, 0), V3(0, 0, 1)
    vest = mat('Vest', 'd9480f', 'cloth', .75, wear='ff9a5c', dirt=.9, fab='rough_linen', bump=1.4); refl = mat('Reflective', 'c9d2cf', 'cloth', .35, .4, wear='ffffff', fab='rough_linen'); canvas = mat('Canvas', '39424e', 'cloth', .9, wear='8593a3', dust=.8, fab='denim_fabric_05', bump=1.6) if os.path.exists(f'{FAB}/denim_fabric_05_diff.jpg') else mat('Canvas', '39424e', 'cloth', .9, wear='8593a3', dust=.8, fab='denim_fabric', bump=1.6)
    lea = mat('Leather', '5d3a20', 'leather', .6, wear='b98a5a', fab='brown_leather', bump=1.5); rub = mat('CableRubber', '15161a', 'leather', .5, wear='4c4f58'); steel = mat('Steel', '8b9299', 'metal', .36, .95, wear='e6ebf0'); hat = mat('HardHat', 'e8a50c', 'paint', .38, wear='8d9299', dirt=.85); live = mat('Live', '8fdcff', 'glow', .4, emit=('49b8ff', 6.)); web = mat('Webbing', '1b1d22', 'cloth', .8, wear='6b6f78', fab='rough_linen')
    p = shell(B, 'Trousers', lambda c, i: ank + .06 < c.z < waist + .05 and leg(B, i) > .3, lambda c, i: .014 + .018 * max(0, min(1, (waist - .15 - c.z) / .3)) * (1 if c.z > ank + .18 else .5), 4, hems=5)
    drape(B, p, 26, .1, lambda c: 1 if c.z > waist - .01 or c.z < ank + .1 else 0, bend=.25); finish(B, p, canvas, .006, .3, trim=(canvas, .007))
    v = shell(B, 'Vest', lambda c, i: waist + .0 < c.z < neck + .02 and abs(c.x) < sh + .002 and headw(B, i) < .55 and not (c.y < 0 and abs(c.x) < .075 + .035 * max(0, (c.z - neck + .2) / .2)), .017, 3, hems=9, cover=False)
    drape(B, v, 24, .05, lambda c: 1 if c.z > neck - .1 else 0, bend=2, stiff=10); finish(B, v, vest, .009, .3, .011, trim=(web, .006)); B.post.append((v, refl, [(waist + .075, waist + .12), (waist + .215, waist + .26)]))
    bl, pt = strap(B, around(B, waist - .03), .06, lea, (), .02, .01, True); buckle(B, pt[int(len(pt) * .75)][0], pt[int(len(pt) * .75)][1], X, .064, 'pelvis', steel)
    for sx in (1, -1):  # climbing harness
        s = 'l' if sx > 0 else 'r'; th, kn = bone['thigh_' + s][0], bone['calf_' + s][0]; strap(B, limb_ring(th, kn, .2, .17), .038, web, [p], .003, .006, True, reach=.05)
        st, pt = strap(B, [V3(sx * .09, -.25, waist - .03), V3(sx * .1, -.27, waist + .12), V3(sx * .12, -.24, waist + .27), V3(sx * .115, -.12, neck + .02), V3(sx * .1, .08, neck + .02), V3(sx * .07, .24, waist + .25), V3(sx * .05, .22, waist - .02)], .034, web, [v], .004); buckle(B, pt[15][0], pt[15][1], pt[16][0] - pt[14][0], .036, 'spine_02', steel)
        c = V3(sx * .2, .0, waist - .1); hit = B.bvh.ray_cast(c + V3(sx * .4, 0, 0), V3(-sx, 0, 0)); x = hit[0].x + sx * .055; rigid(B, box('Pouch', (x, .02, waist - .125), (.062, .125, .14), bevel=.012), 'pelvis', lea); rigid(B, box('Flap', (x + sx * .004, .02, waist - .075), (.068, .131, .05), bevel=.009), 'pelvis', lea); rigid(B, box('Stud', (x + sx * .038, .02, waist - .09), (.008, .016, .016), bevel=.004), 'pelvis', steel)
    ss, _ = strap(B, [V3(-.12, -.27, waist + .22), V3(0, -.27, waist + .215), V3(.12, -.27, waist + .22)], .03, web, [v], .004)
    # hard hat sits on the skull: ribbed shell, short peak, lamp
    top = max(c.z for c in B.co); hc = V3(0, hd.y + .008, top - .062); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=28, radius=1); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, -1), clear_outer=True)
    for c in bm.verts:
        a = math.atan2(c.co.x, c.co.z) if c.co.z > .02 else 9; rib = 1 + .035 * (math.exp(-(a / .1) ** 2) + .7 * math.exp(-((abs(a) - .42) / .07) ** 2)) if abs(a) < 1.2 else 1; c.co = hc + V3(c.co.x * .094 * rib, c.co.y * .117 * rib, c.co.z * .09 * rib)
    me = D.meshes.new('Hat'); bm.to_mesh(me); bm.free(); ho = D.objects.new('Hat', me); bpy.context.collection.objects.link(ho); apply(ho, 'SOLIDIFY', thickness=.005, offset=1); rigid(B, ho, 'Head', hat)
    br = []; bf = []; n = 48
    for k in range(n):
        a = 2 * math.pi * k / n; fr = max(0, -math.sin(a)) ** 2.2
        for r, z in ((.985, .008), (1.09 + .33 * fr, -.004 - .016 * fr), (1.09 + .33 * fr, -.011 - .016 * fr), (.985, -.004)): br.append(hc + V3(math.cos(a) * .099 * min(r, 1.12), math.sin(a) * .122 * r, z))
    for k in range(n):
        for j in range(4): bf.append([k * 4 + j, ((k + 1) % n) * 4 + j, ((k + 1) % n) * 4 + (j + 1) % 4, k * 4 + (j + 1) % 4])
    bo = mesh('Brim', br, bf); bm = bmesh.new(); bm.from_mesh(bo.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(bo.data); bm.free(); sharp(rigid(B, bo, 'Head', hat), 50)
    rigid(B, box('LampBody', hc + V3(0, -.127, .034), (.044, .026, .032), bevel=.006), 'Head', rub); rigid(B, box('LampRim', hc + V3(0, -.141, .034), (.036, .006, .025), bevel=.002), 'Head', steel); rigid(B, box('LampGlass', hc + V3(0, -.1435, .034), (.028, .004, .018), bevel=.0015), 'Head', live)
    # insulated gauntlet + cable bitten into the forearm
    e, h = bone['lowerarm_r'][0], bone['hand_r'][0]; ax = (h - e).normalized(); u = ax.orthogonal().normalized(); vv = ax.cross(u)
    for ph, r, rr, m, tn in ((0, .0125, 0, rub, 5.5), (math.pi, .0125, 0, rub, 5.5), (math.pi / 2, .0042, .002, live, 5.5)):
        pts = []
        for k in range(190):
            t = k / 189; a = t * tn * 2 * math.pi + ph; c = e.lerp(h, -.25 + t * 1.12); d = u * math.cos(a) + vv * math.sin(a); hh = B.bvh.ray_cast(c + d * .3, -d); pts.append(c + d * (((hh[0] - c).length if hh[0] else .06) + r * .8))
        pts = [(pts[max(0, i - 1)] + pts[i] * 2 + pts[min(189, i + 1)]) / 4 for i in range(190)]; soft(B, tube('Coil', pts, r, 8), m)
    for s in 'lr':
        g = shell(B, 'Glove_' + s, lambda c, i, s=s: (c.x > 0) == (s == 'l') and abs(c.x) > wrist - .055 and armw(B, i) > .5, lambda c, i: .005 + .013 * max(0, min(1, (wrist - .01 - abs(c.x)) / .045)), 1, hems=5); finish(B, g, lea, .004, .16, .003, 0, trim=(web, .005))
        hh = bone['hand_' + s][0]; sg = 1 if s == 'l' else -1; ks, _ = strap(B, limb_ring(bone['lowerarm_' + s][0], hh, .93, .08), .024, web, [g], .003, .005, True, reach=.05); rigid(B, box('Knuckle', hh + V3(sg * .092, 0, .021), (.03, .085, .013), bevel=.005), 'hand_' + s, rub)
        kn = bone['calf_' + s][0]; th = bone['thigh_' + s][0]; ft = bone['foot_' + s][0]; ky = min(c.y for i, c in enumerate(B.co) if abs(c.z - kn.z) < .02 and (c.x > 0) == (s == 'l') and leg(B, i) > .5)
        for z, w, hgt, y in ((.0, .066, .06, -.022), (.072, .056, .035, -.018), (-.074, .054, .038, -.014)): b0 = blob('KneePad', (kn.x, ky + y + .012, kn.z + z), (w, .032, hgt), 3.4, seg=24, rows=12); sharp(rigid(B, b0, 'calf_' + s if z <= 0 else 'thigh_' + s, rub), 45)
        for z in (.045, -.05): strap(B, limb_ring(V3(kn.x, kn.y, kn.z + z + .1), V3(kn.x, kn.y, kn.z + z - .1), .5, .13), .02, web, [p], .003, .004, True, reach=.05)
        boot(B, s, lea, rub, web, .15, 1.18, 7, steel)
    B.scale = dict(hand_l=1.03, hand_r=1.06); return B


def forge(P=None):
    """A furnace spirit in the shape of a titan: cooling-lava flesh, blackened plate bolted over it, a head of live fire."""
    P = {**FORGED, **(P or {})}; B = Body('dark', P['build']); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)
    for o in B.face: D.objects.remove(o)
    B.face = []; lava = mat('Magma', P['rock'][0], 'rock', .85, wear=P['rock'][1], cracks=(*P['rock'][2:6], None)); B.obj.data.materials.clear(); B.obj.data.materials.append(lava)
    iron = mat('Iron', P['iron'][0], 'metal', P['iron'][2], P['iron'][3], wear=P['iron'][1], dirt=.9); brass = mat('Brass', P['brass'][0], 'metal', .42, .9, wear=P['brass'][1], dirt=.95); hot = mat('Hot', P['hot'][0], 'glow', .5, emit=P['hot'][1:]); black = mat('Soot', P['black'][0], 'metal', .7, .5, wear=P['black'][1]); lea = mat('Leather', P['lea'], 'leather', .7, wear='7d5a44', fab='brown_leather', bump=1.5)
    flame = mat('Flame', P['flame'][0], 'glow', .6, emit=P['flame'][1:]); flame['keep'] = 1
    def armour(name, pick, off, seeds, lift=lambda p: V3(0, 0, 0), m=iron, sm=5, gap=.007, thick=.014, bev=.0035, rim=None):
        a = shell(B, name, pick, off, sm, cover=False, hems=12); shatter(a, seeds, gap, thick, lift); apply(a, 'BEVEL', width=bev, segments=2, limit_method='ANGLE', angle_limit=.7); weights_from(B, a); sharp(bind(B, a, m) or a, 40); box_uv(a, .3); return a
    mir = lambda ps: [V3(sx * x, y, z) for x, y, z in ps for sx in ((1, -1) if x else (1,))]
    out = lambda k: (lambda p: V3(p.x, p.y * .8, 0).normalized() * k)
    # cuirass: pectorals, sternum keel, ribs; back plates
    armour('Cuirass', lambda c, i: waist + .13 < c.z < neck - .02 and abs(c.x) < sh - .005 and armw(B, i) < .55 and headw(B, i) < .3, .02, mir(((.1, -.17, neck - .13), (0, -.2, neck - .16), (.17, -.08, waist + .19), (.07, -.16, waist + .17), (.1, .15, neck - .1), (0, .18, neck - .16), (.12, .14, waist + .18), (.17, .02, neck - .1))), lambda p: V3(p.x, p.y, 0).normalized() * (.012 if p.z > neck - .15 and p.y < 0 else .002))
    core = V3(0, B.bvh.ray_cast(V3(0, -1, neck - .165), Y)[0].y - .042, neck - .165)
    rigid(B, tube('CoreRing', [core + V3(math.cos(a) * .052, 0, math.sin(a) * .062) for a in [2 * math.pi * k / 28 for k in range(28)]], .011, 10, True), 'spine_03', brass); rigid(B, blob('Core', core + V3(0, .006, 0), (.046, .018, .056), 2), 'spine_03', hot)
    for k in range(6): a = 2 * math.pi * (k + .5) / 6; flat(rigid(B, shard('CoreClaw', core + V3(math.cos(a) * .085, .012, math.sin(a) * .1), core + V3(math.cos(a) * .022, -.018, math.sin(a) * .026), .012, .008, (-math.sin(a), 0, math.cos(a)), .3), 'spine_03', brass))
    # belt, chain, tassets
    bl, pt = strap(B, around(B, waist + .0), .06, lea, (), .008, .012, True); fr = pt[int(len(pt) * .75)]
    rigid(B, blob('BeltSkull', fr[0] + V3(0, -.012, -.005), (.05, .02, .045), 3), 'pelvis', brass); rigid(B, box('BeltSlit', fr[0] + V3(0, -.032, .0), (.05, .006, .008), bevel=.002), 'pelvis', hot)
    for a, w, l in ((-90, .085, .26), (-138, .1, .2), (-42, .1, .2), (180, .11, .17), (0, .11, .17), (122, .12, .21), (58, .12, .21)):
        q = math.radians(a); d = V3(math.cos(q), math.sin(q), 0); hh = B.bvh.ray_cast(V3(0, 0, waist - .06) + d * .6, -d)[0]; r = V3(hh.x, hh.y, 0).length + .03; sd = V3(-d.y, d.x, 0); bn = 'pelvis' if abs(a) == 90 or a > 50 else 'thigh_' + ('l' if d.x > 0 else 'r')
        for k in range(3): c = d * (r + .012 + .007 * k) + Z * (waist - .05 - l * .3 * k); V = [c - sd * w * .5, c + sd * w * .5, c + sd * w * (.5 - .06 * k) - Z * l * .3 + d * .01, c - Z * (l * .3 + (.035 if k < 2 else .07)) + d * .012, c - sd * w * (.5 - .06 * k) - Z * l * .3 + d * .01]; t = mesh('Tasset', V, [[0, 1, 2, 3, 4]]); bm = bmesh.new(); bm.from_mesh(t.data); bm.normal_update(); [bmesh.ops.reverse_faces(bm, faces=bm.faces) for f in bm.faces[:1] if f.normal.dot(d) < 0]; bm.to_mesh(t.data); bm.free(); apply(t, 'SOLIDIFY', thickness=.009, offset=1); apply(t, 'BEVEL', width=.003, segments=2, limit_method='ANGLE'); rigid(B, t, 'pelvis' if k == 0 else bn, iron, False)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; u, e, h = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        for k in range(4):  # layered pauldron: each lame overlaps the next
            c = V3(u.x + sg * (-.012 + .04 * k), u.y + .004, u.z + .03 - .017 * k); R = .145 - .011 * k; V = []; F = []; nu, nv = 21, 5
            for j in range(nv):
                tt = j / (nv - 1); x = sg * (-.045 + .075 * tt)
                for i in range(nu): a = math.radians(-112 + 224 * i / (nu - 1)); pk = 1 + .13 * math.exp(-(a / .22) ** 2) * (1 - tt * .4); V.append(c + V3(x + sg * .03 * math.cos(a), math.sin(a) * R * (.98 - .1 * tt), math.cos(a) * R * pk * (1.0 - .16 * tt)))
            for j in range(nv - 1):
                for i in range(nu - 1): F.append([j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i])
            pl = mesh('Lame', V, F); bm = bmesh.new(); bm.from_mesh(pl.data); bm.normal_update()
            if sum(f.normal.dot(f.calc_center_median() - c) for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.to_mesh(pl.data); bm.free(); apply(pl, 'SOLIDIFY', thickness=.01, offset=1); apply(pl, 'BEVEL', width=.003, segments=2, limit_method='ANGLE', angle_limit=.8); bn = 'clavicle_' + s if k < 1 else 'upperarm_' + s; sharp(rigid(B, pl, bn, iron), 42)
            ed = tube('LameTrim', [V[(nv - 1) * nu + i] + (V[(nv - 1) * nu + i] - c).normalized() * .008 for i in range(nu)], .0055, 6); rigid(B, ed, bn, brass)
        for k, (y, l) in enumerate(((-.05, .085), (.012, .13), (.07, .095))): b0 = V3(u.x + sg * .0, u.y + y, u.z + .135 - abs(y) * .5); flat(rigid(B, shard('Horn', b0, b0 + V3(sg * l * .75, y * .5, l), .022, .02, (0, 1, 0), .15), 'clavicle_' + s, black))
        arm = lambda c, i, sg=sg: c.x * sg > elbow + .025 and c.x * sg < wrist - .005 and armw(B, i) > .5
        armour('Vambrace', arm, .022, [V3(sg * x, y, e.z + z) for x in (elbow + .05, elbow + .115, elbow + .18, elbow + .235) for y, z in ((0, .07), (.06, -.03), (-.06, -.03))], lambda p: V3(sg * .0, p.y, p.z - e.z).normalized() * .004, sm=3)
        for t in (.95,): rigid(B, tube('Band', [c0 for c0 in [(lambda c, d: c + d * (min(.1, (B.bvh.ray_cast(c, d)[3] or .06)) + .03))(e.lerp(h, t), V3(0, math.cos(a), math.sin(a))) for a in [2 * math.pi * k / 28 for k in range(28)]]], .0085, 8, True), 'lowerarm_' + s, brass)
        flat(rigid(B, shard('ElbowSpike', e + V3(sg * .02, .045, 0), e + V3(-sg * .07, .16, .02), .03, .026, (0, 0, 1), .2), 'lowerarm_' + s, black))
        for k in range(4): f = ('index', 'middle', 'ring', 'pinky')[k]; a, b = bone[f + '_01_' + s]; a = a - V3(sg * .008, 0, 0); flat(rigid(B, shard('Knuckle', a + V3(-sg * .01, 0, .016), a + V3(sg * .028, 0, .034), .013, .012, (0, 1, 0), .4), 'hand_' + s, iron)); m = (b - a) * .5 + a; rigid(B, box('FingerPlate', m + V3(0, 0, .013), (.026, .019, .008), bevel=.003), f + '_01_' + s, iron)
        rigid(B, box('HandPlate', h + V3(sg * .05, 0, .024), (.062, .082, .014), bevel=.005), 'hand_' + s, iron); rigid(B, box('HandSlit', h + V3(sg * .05, 0, .032), (.034, .01, .006), bevel=.002), 'hand_' + s, hot)
        th, kn, ft = bone['thigh_' + s][0], bone['calf_' + s][0], bone['foot_' + s][0]
        armour('Cuisse', lambda c, i, sg=sg: c.x * sg > .015 and kn.z + .07 < c.z < th.z - .1 and leg(B, i) > .5 and c.y < th.y + .035, .018, [V3(kn.x + dx, -.1, z) for z in (kn.z + .1, kn.z + .19, kn.z + .28) for dx in (-.06, .06)], sm=3)
        armour('Greave', lambda c, i, sg=sg: c.x * sg > .015 and ft.z + .02 < c.z < kn.z - .055 and leg(B, i) > .5, .022, [V3(kn.x + dx, dy, z) for z in (ft.z + .06, ft.z + .16, ft.z + .27) for dx, dy in ((-.05, -.09), (.05, -.09), (0, .12))], sm=3)
        ky = min(c.y for i, c in enumerate(B.co) if abs(c.z - kn.z) < .02 and c.x * sg > 0 and leg(B, i) > .5); sharp(rigid(B, blob('Knee', (kn.x, ky + .0, kn.z), (.068, .034, .074), 2.6), 'calf_' + s, iron), 45); flat(rigid(B, shard('KneeSpike', V3(kn.x, ky - .01, kn.z - .035), V3(kn.x, ky - .085, kn.z + .1), .024, .02, (1, 0, 0), .25), 'calf_' + s, brass))
        boot(B, s, black, iron, brass, .09, 1.24, 0, iron)
        f = (bone['ball_' + s][0] - ft); f.z = 0; f.normalize()
        for k in range(3): flat(rigid(B, shard('ToeClaw', V3(ft.x, ft.y, .05) + f * .17 + V3((k - 1) * .034, 0, 0), V3(ft.x, ft.y, .012) + f * .245 + V3((k - 1) * .046, 0, 0), .014, .013, (1, 0, 0), .25), 'ball_' + s, black))
    # helm: keeled face plate, cheek blades, eye slits under a heavy brow
    c0 = hd + V3(0, -.012, .092); V = []; F = []; nu = 40; prof = ((-.135, .034, .078, .034), (-.112, .056, .096, .03), (-.07, .082, .108, .02), (-.02, .094, .113, .014), (.03, .098, .112, .016), (.07, .096, .108, .012), (.1, .088, .1, .004))
    for z, rx, ry, kl in prof:
        for k in range(nu): a = 2 * math.pi * k / nu; V.append(c0 + V3(math.cos(a) * rx, math.sin(a) * ry - kl * math.exp(-((math.degrees(a) - 270) / 16) ** 2), z))
    for j in range(len(prof) - 1):
        for k in range(nu): F.append([j * nu + k, j * nu + (k + 1) % nu, (j + 1) * nu + (k + 1) % nu, (j + 1) * nu + k])
    F += [list(range(nu))[::-1]]; he = mesh('Helm', V, F); bm = bmesh.new(); bm.from_mesh(he.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(he.data); t = BVHTree.FromBMesh(bm); bm.free(); sharp(rigid(B, he, 'Head', iron), 30)
    on = lambda x, z, k=.002: (lambda q: q[0] + V3(0, -k, 0))(t.ray_cast(c0 + V3(x, -.5, z), Y))
    for sx in (1, -1):
        ps = [on(sx * x, z) for x, z in ((.014, .004), (.034, .011), (.056, .022), (.07, .034))]; rigid(B, tube('Eye', ps, lambda u: .0095 * math.sin(max(.2, min(.86, u)) * math.pi), 8), 'Head', hot)
        ps = [on(sx * x, z, .006) for x, z in ((.004, .012), (.03, .026), (.058, .042), (.084, .066))]; br = tube('Brow', ps, lambda u: .0115 - .004 * u, 7); sharp(rigid(B, br, 'Head', black), 40)
        for k in range(4): z = -.05 - .018 * k; rigid(B, tube('Breath', [on(sx * (.014 + .003 * k), z - .008, .001), on(sx * (.045 - .004 * k), z + .008, .001)], .0035, 6), 'Head', hot)
        flat(rigid(B, shard('Cheek', c0 + V3(sx * .096, .02, -.02), c0 + V3(sx * .06, -.12, -.135), .03, .01, (0, 1, 0), .35), 'Head', iron))
        if not P['horns']: continue
        hn = [c0 + V3(sx * x, y, z) for x, y, z in ((.082, .0, .058), (.125, .012, .085), (.158, .02, .135), (.165, .0, .195), (.145, -.035, .245))]; hn = [hn[0] + (q - hn[0]) * P['horns'] for q in hn]; hn = [hn[0].lerp(hn[1], q) for q in (0, .5)] + [.25 * hn[i] + .5 * (hn[i].lerp(hn[i + 1], .5)) + .25 * hn[i + 1] for i in range(1, 4)] + [hn[4]]; rigid(B, tube('Horn', hn, lambda u: .027 * (1 - u) ** .75 * P['horns'] ** .5 + .0015, 12), 'Head', black)
        for q in (1, 2): rigid(B, tube('HornBand', [hn[q] + V3(math.cos(a) * 0, math.sin(a) * .026 * (1 - q * .12), math.cos(a) * .026 * (1 - q * .12)) for a in [2 * math.pi * k / 16 for k in range(16)]], .004, 6, True), 'Head', brass)
    rigid(B, tube('CrownRing', [c0 + V3(math.cos(a) * .09, math.sin(a) * .102, .1) for a in [2 * math.pi * k / 32 for k in range(32)]], .008, 8, True), 'Head', brass)
    import random
    r = random.Random(5)
    for k in range(P['tongues']):  # hair of fire, swept back, thin curling tongues
        a = 2.39996 * k; q = math.sqrt((k + .5) / P['tongues']); base = c0 + V3(math.cos(a) * .078 * q, math.sin(a) * .09 * q, .088); L = (.3 - .13 * q) * r.uniform(.75, 1.25) * P['tall']; w = .027 - .008 * q; ph = r.uniform(0, 6)
        pts = [base + V3(math.cos(a) * .045 * q * math.sin(t * 2.4) + .02 * t * math.sin(t * 6 + ph), math.sin(a) * .03 * q * math.sin(t * 2.4) + .2 * P['back'] * t ** 1.6 + .015 * t * math.cos(t * 5 + ph), L * (t - .22 * t * t)) for t in [j / 11 for j in range(12)]]; rigid(B, tube('Fire', pts, lambda t, w=w: max(.0008, w * (1 - t) ** 1.1 * (.55 + 1.9 * t)), 7), 'Head', flame)
    B.obj.name = 'Magma'; B.scale = dict(hand_l=1.08, hand_r=1.08); B.covered |= {p.index for p in B.obj.data.polygons if all(headw(B, v) > .95 for v in p.vertices)}; return B


def cipher():
    """Something wearing a coat. Smooth mask, body of black glass that broke and was put back wrong; the light leaks out."""
    B = Body('light', dict(arm=-.006, fore=-.004, torso=-.008, leg=-.006, soft=1)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); knee = bone['calf_l'][0].z
    for o in B.face: D.objects.remove(o)
    B.face = []; glass = mat('VoidGlass', '10161a', 'glass', .16, .15, wear='3f6a60', dirt=.5, cracks=(10, .024, '22f59a', 6., None)); B.obj.data.materials.clear(); B.obj.data.materials.append(glass)
    coat = mat('Coat', '1d2427', 'cloth', .82, wear='5f7472', dust=.5, fab='denim_fabric', bump=1.2, double=True); lin = mat('Lining', '0f6e50', 'cloth', .7, fab='rough_linen', double=True); lea = mat('Leather', '14171a', 'leather', .5, wear='55605f', fab='fabric_leather_02'); steel = mat('Steel', '7f8a8c', 'metal', .32, .95, wear='dbe8e4'); lit = mat('Lit', '8affd0', 'glow', .3, emit=('22f59a', 8.)); cry = mat('Crystal', '2f8f72', 'glass', .1, .1, wear='c8ffe8', cracks=(12, .02, '6dffc4', 4., None), emit=None); mask = mat('MaskShell', '0d1012', 'paint', .2, .2, wear='6f8883', dirt=.6)
    # coat: fitted top, raglan sleeves pushed to the elbow on the broken (left) arm, full on the right
    c0 = shell(B, 'CoatTop', lambda c, i: waist - .02 < c.z < neck + .012 and -(wrist - .05) < c.x < elbow - .02 and headw(B, i) < .5 and not (c.y < 0 and abs(c.x) < .045 + .06 * max(0, (c.z - waist - .1) / .35)), lambda c, i: .015 + .012 * max(0, min(1, (abs(c.x) - .2) / .15)), 3, hems=9, cover=False)
    drape(B, c0, 26, .09, lambda c: 1 if c.z > neck - .04 or c.z < waist + .01 or c.x > elbow - .04 else 0, bend=.5); finish(B, c0, coat, .007, .3, .009, trim=(lea, .0055))
    zt = waist + .012; V = []; F = []; nu, nv = 73, 34; teeth = [.18, .42, .3, .12, .36, .22, .1, .3, .16]
    for j in range(nv):
        q = j / (nv - 1)
        for i in range(nu):
            f = i / (nu - 1); k = f * 9; tt = teeth[min(8, int(k))]; tooth = abs(k % 1 - .5) * 2; zb = .17 + .16 * tooth ** 1.6 + .3 * tt * tooth; z = zt + (zb - zt) * q; a = math.radians(-46 + 272 * f); d = V3(math.cos(a), math.sin(a), 0); hh = B.bvh.ray_cast(V3(0, .01, zt - .12 * min(1, q * 3)) + d * .8, -d); r = (V3(hh[0].x, hh[0].y, 0).length if hh[0] else .15) + .02 + (.13 + .05 * math.sin(f * 40)) * q ** 1.2; V.append((d.x * r, d.y * r + .01 + .06 * q * max(0, d.y), z))
    for j in range(nv - 1):
        for i in range(nu - 1):
            if i % 24 == 0 and i and j > 7: continue
            F.append([j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i])
    tl = mesh('CoatTails', V, F); drape(B, tl, 12, .03, lambda c: 1 if c.z > zt - .04 else .35, bend=1); weights_from(B, tl)
    li = tl.copy(); li.data = tl.data.copy(); bpy.context.collection.objects.link(li)
    for q in li.data.vertices: q.co -= V3(q.co.x, q.co.y, 0).normalized() * .003
    apply(tl, 'SOLIDIFY', thickness=.006, offset=1); box_uv(tl, .3); bind(B, tl, coat); box_uv(li, .3); bind(B, li, lin)
    n = 38; V = []; F = []  # collar
    for k in range(n):
        a = math.radians(-64 + 308 * k / (n - 1)); d = V3(math.cos(a), math.sin(a), 0); bk = max(0, math.sin(a))
        for z, r in ((neck - .035, .082), (neck + .0, .084), (neck + .04, .092), (neck + .085 + .03 * bk, .108 + .01 * bk)): V.append(V3(d.x * r, d.y * r * 1.02 + .016, z))
    for k in range(n - 1):
        for j in range(3): F.append([k * 4 + j, (k + 1) * 4 + j, (k + 1) * 4 + j + 1, k * 4 + j + 1])
    co = mesh('Collar', V, F); bm = bmesh.new(); bm.from_mesh(co.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); lp = edge_loops(bm); bm.to_mesh(co.data); bm.free(); apply(co, 'SUBSURF', levels=1); apply(co, 'SOLIDIFY', thickness=.008, offset=0); rigid(B, co, 'spine_03', coat); [rigid(B, tube('Piping', [c for c, _ in l], .0055, 6, True), 'spine_03', lea) for l in lp]
    # straps and hardware
    bl, pt = strap(B, around(B, waist + .005, tilt=.015), .045, lea, [c0], .003, .007, True); m = int(len(pt) * .75); buckle(B, pt[m][0], pt[m][1], X, .046, 'spine_01', steel)
    for sg in (1, -1): st, pt = strap(B, [V3(sg * .13, -.2, waist + .02), V3(sg * .05, -.24, waist + .14), V3(-sg * .06, -.24, waist + .27), V3(-sg * .12, -.12, neck - .02)], .026, lea, (), .003, .005); buckle(B, pt[9][0], pt[9][1], pt[10][0] - pt[8][0], .028, 'spine_02', steel)
    for t in (.35, .62): strap(B, limb_ring(bone['upperarm_r'][0], bone['lowerarm_r'][0], t, .13), .024, lea, [c0], .003, .005, True, reach=.05)
    for t in (.3, .55, .8): strap(B, limb_ring(bone['lowerarm_r'][0], bone['hand_r'][0], t, .12), .02, lea, [c0], .003, .005, True, reach=.05)
    # crystal growing out of both forearms; the left has burst right through
    import random
    r = random.Random(8)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; e, h = bone['lowerarm_' + s][0], bone['hand_' + s][0]
        flat(rigid(B, shard('Blade', e + V3(sg * .05, .045, .0), h + V3(sg * .4, .02, .0), .046, .014, (0, 1, 0), .32), 'lowerarm_' + s, cry)); rigid(B, tube('BladeEdge', [(e + V3(sg * .05, .045, 0)).lerp(h + V3(sg * .4, .02, 0), .33) + V3(0, .045, 0), h + V3(sg * .395, .021, 0)], lambda u: .0026 * (1 - u * .7), 5), 'lowerarm_' + s, lit)
        for k in range(13 if sg > 0 else 5):
            t = r.uniform(-.1, .85); a = r.uniform(-.5, 1.3); d = V3(0, math.cos(a), math.sin(a)); c = e.lerp(h, t); hh = B.bvh.ray_cast(c + d * .3, -d); b0 = hh[0] - d * .012 if hh[0] else c; l = r.uniform(.05, .15); flat(rigid(B, shard('Growth', b0, b0 + d * l * .8 + V3(sg * l * .75, 0, 0), l * .13, l * .1, (sg, -.4, .3), .35), 'lowerarm_' + s if t > .05 else 'upperarm_' + s, cry if k % 4 else lit))
        u = bone['upperarm_' + s][0]
        for k in range(7 if sg > 0 else 2): a = r.uniform(.2, 1.9); d = V3(sg * r.uniform(.2, .7), math.cos(a) * .7, math.sin(a)).normalized(); b0 = u + d * .055; l = r.uniform(.07, .17); flat(rigid(B, shard('ShGrowth', b0, b0 + d * l + V3(sg * .02, .02, 0), l * .13, l * .1, (0, 1, .2), .35), 'clavicle_' + s, cry if k % 3 else lit))
        # shins break up and end in points: it does not stand, it hangs
        kn, ft = bone['calf_' + s][0], bone['foot_' + s][0]
        flat(rigid(B, shard('Spike', V3(ft.x, ft.y, ft.z + .16), V3(ft.x, ft.y - .05, -.02), .045, .048, (1, 0, 0), .2), 'calf_' + s, cry))
        for k in range(9): a = 2 * math.pi * k / 9 + r.uniform(-.3, .3); z = ft.z + .1 + r.uniform(0, .12); b0 = V3(ft.x + math.cos(a) * .036, ft.y + math.sin(a) * .042, z); l = r.uniform(.08, .18); flat(rigid(B, shard('ShinShard', b0 + V3(0, 0, .05), b0 + V3(math.cos(a) * .035, math.sin(a) * .035, -l), .017, .01, (-math.sin(a), math.cos(a), 0), .3), 'calf_' + s, cry if k % 4 else lit))
        th = bone['thigh_' + s][0]; strap(B, limb_ring(th, kn, .42, .15), .03, lea, (), .003, .005, True, reach=.05)
    # mask
    hc = hd + V3(0, -.012, .088); mk = blob('Mask', hc, (.079, .1, .122), 2.1, None, 48, 32)
    for q in mk.data.vertices: t0 = (q.co.z - hc.z) / .122; k = 1 - .34 * max(0, -t0) ** 1.5; q.co.x = hc.x + (q.co.x - hc.x) * k; q.co.y = hc.y + (q.co.y - hc.y) * (1 - .2 * max(0, -t0) ** 1.6)
    bm = bmesh.new(); bm.from_mesh(mk.data); tr = BVHTree.FromBMesh(bm); bm.free(); inner = mk.copy(); inner.data = mk.data.copy(); bpy.context.collection.objects.link(inner)
    for q in inner.data.vertices: q.co = hc + (q.co - hc) * .92
    box_uv(inner, .2); rigid(B, inner, 'Head', glass)
    sd = [hc + V3(*p) for p in ((-.02, -.1, .0), (.072, -.02, .085), (.088, .02, .03), (.045, .06, .09), (.02, -.02, .125), (-.05, .09, .04), (.03, .1, -.04), (.08, .04, -.045), (.058, -.052, .06))]; shatter(mk, sd, .004, .006, lambda p: (p - hc).normalized() * (.007 if p.x > hc.x + .04 else .0)); sharp(rigid(B, mk, 'Head', mask), 35)
    on = lambda x, z: tr.ray_cast(hc + V3(x, -.5, z), Y)[0] + V3(0, -.0015, 0)
    for a, b in (((-.046, .032), (-.016, -.004)), ((-.046, -.004), (-.016, .032))): rigid(B, tube('X', [on(a[0] + (b[0] - a[0]) * t / 6, a[1] + (b[1] - a[1]) * t / 6) for t in range(7)], lambda u: .0042 * (.45 + .55 * math.sin(u * math.pi)), 8), 'Head', lit)
    rigid(B, tube('Slit', [on(.014 + .04 * t / 8, .008 + .014 * t / 8) for t in range(9)], lambda t: .0062 * math.sin(max(.08, min(.92, t)) * math.pi), 8), 'Head', lit)
    B.obj.name = 'VoidGlass'; B.covered = {p.index for p in B.obj.data.polygons if all(headw(B, v) > .9 or (B.co[v].z < ank + .11 and leg(B, v) > .5) for v in p.vertices)}; B.scale = {}; return B


def king():
    """Blood King, from the owner's concept art: a horned skull helm on black plate, a crown burning on the breastplate, a torn cloak."""
    B = Body('dark', dict(arm=.02, fore=.016, torso=.024, leg=.014)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)
    for o in B.face: D.objects.remove(o)
    B.face = []; suit = mat('Mail', '15110f', 'metal', .62, .7, wear='4b403a', dirt=.9, bump=1.4); B.obj.data.materials.clear(); B.obj.data.materials.append(suit)
    plate = mat('BlackPlate', '35302d', 'metal', .5, .8, wear='8f7a6b', dirt=1., bump=1.6); edge = mat('Edge', '7a4630', 'metal', .42, .9, wear='d09a72', dirt=1.); bonem = mat('SkullIron', '77695b', 'metal', .62, .35, wear='cbb8a2', dirt=1.); horn = mat('HornKeratin', '2b221d', 'leather', .5, wear='8a6a52', dirt=.9); pit = mat('Pit', '050404', 'cloth', .95); hot = mat('Ember', '8a2408', 'glow', .5, emit=('ff2203', 1.9)); lea = mat('Leather', '1f1512', 'leather', .7, wear='5d4234', fab='brown_leather', bump=1.5); cloak = mat('Cloak', '3a0b0a', 'cloth', .86, wear='7a2a20', dust=.35, fab='rough_linen', bump=1.4, double=True)
    def armour(name, pick, off, seeds, lift=lambda p: V3(0, 0, 0), m=plate, sm=5, gap=.006, thick=.014, bev=.004):
        a = shell(B, name, pick, off, sm, cover=False, hems=12); shatter(a, seeds, gap, thick, lift); apply(a, 'BEVEL', width=bev, segments=2, limit_method='ANGLE', angle_limit=.7); weights_from(B, a); sharp(bind(B, a, m) or a, 40); box_uv(a, .3); return a
    def tree(o): bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world); t = BVHTree.FromBMesh(bm); bm.free(); return t
    mir = lambda ps: [V3(sx * x, y, z) for x, y, z in ps for sx in ((1, -1) if x else (1,))]
    cu = armour('Cuirass', lambda c, i: waist + .1 < c.z < neck - .02 and abs(c.x) < sh - .005 and armw(B, i) < .55 and headw(B, i) < .3, .022, mir(((.09, -.17, neck - .14), (.17, -.06, waist + .2), (.055, -.16, waist + .19), (.06, -.16, waist + .1), (.1, .15, neck - .1), (0, .18, neck - .18), (.12, .14, waist + .16), (.17, .02, neck - .1))), lambda p: V3(p.x, p.y, 0).normalized() * (.014 if p.z > neck - .16 and p.y < 0 else .002))
    # the crown, cut into the breastplate
    cz = neck - .165; px = lambda x, y: (x * .00098, (800 - y) * .00098); half = [px(0, 696), px(25, 772)] + [px(52 + 31 * math.cos(math.radians(a)), 803 + 31 * math.sin(math.radians(a))) for a in range(200, -51, -25)] + [px(127, 737), px(94, 872), px(38, 886), px(0, 917)]
    out = half + [(-x, z) for x, z in half[1:-1][::-1]]; bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, 0, z)) for x, z in out]); f.normal_update(); bmesh.ops.triangulate(bm, faces=[f]); bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=2, use_grid_fill=True); t = tree(cu); bt = B.bvh
    for v in bm.verts:
        q = t.ray_cast(V3(v.co.x, -1, cz + v.co.z), Y)[0]; b0 = bt.ray_cast(V3(v.co.x, -1, cz + v.co.z), Y)[0]; v.co = V3(v.co.x, min(q.y if q else 9, b0.y - .03 if b0 else 9) - .004, cz + v.co.z)
    bm.normal_update()
    if sum(f.normal.y * f.calc_area() for f in bm.faces) > 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    me = D.meshes.new('Sigil'); bm.to_mesh(me); bm.free(); sg = D.objects.new('Sigil', me); bpy.context.collection.objects.link(sg); apply(sg, 'SOLIDIFY', thickness=.007, offset=1); rigid(B, sg, 'spine_03', hot, False)
    # gorget: tall collar open at the throat
    n = 44; V = []; F = []; m = 5
    for k in range(n):
        a = math.radians(-90 + 360 * k / n); d = V3(math.cos(a), math.sin(a), 0); fr = math.exp(-((k / n * 360 + 180) % 360 - 180) ** 2 / 900.)
        for j in range(m): u = j / (m - 1); r = .118 - .02 * math.sin(u * math.pi) + .012 * u; V.append(V3(d.x * r * 1.04, d.y * r + .012, neck - .045 + u * (.125 - .085 * fr)))
    for k in range(n):
        for j in range(m - 1): k2 = (k + 1) % n; F.append([k * m + j, k2 * m + j, k2 * m + j + 1, k * m + j + 1])
    g = mesh('Gorget', V, F); apply(g, 'SOLIDIFY', thickness=.01, offset=1); apply(g, 'BEVEL', width=.003, segments=2, limit_method='ANGLE', angle_limit=.8); sharp(rigid(B, g, 'spine_03', plate), 40); rigid(B, tube('GorgetTrim', [V[k * m + m - 1] for k in range(n)], .0065, 7, True), 'spine_03', edge); rigid(B, tube('GorgetTrim', [V[k * m] * 1 + V3(0, 0, .004) for k in range(n)], .006, 7, True), 'spine_03', edge)
    # belt with a pointed plate, tassets
    bl, pt = strap(B, around(B, waist + .02), .075, lea, (), .01, .014, True); fr = pt[int(len(pt) * .75)]
    flat(rigid(B, shard('BeltPlate', fr[0] + V3(0, -.012, .075), fr[0] + V3(0, -.014, -.085), .062, .02, (1, 0, 0), .5), 'pelvis', plate)); flat(rigid(B, shard('BeltGem', fr[0] + V3(0, -.03, .025), fr[0] + V3(0, -.032, -.03), .016, .01, (1, 0, 0), .5), 'pelvis', hot))
    for a, w, l in ((-90, .1, .3), (-140, .125, .26), (-40, .125, .26), (180, .13, .2), (0, .13, .2)):
        q = math.radians(a); d = V3(math.cos(q), math.sin(q), 0); hh = B.bvh.ray_cast(V3(0, 0, waist - .06) + d * .6, -d)[0]; r = V3(hh.x, hh.y, 0).length + .03; sd = V3(-d.y, d.x, 0); bn = 'pelvis' if a == -90 else 'thigh_' + ('l' if d.x > 0 else 'r')
        for k in range(2):
            c = d * (r + .012 + .009 * k) + Z * (waist - .02 - l * .45 * k); V = [c - sd * w * .5, c + sd * w * .5, c + sd * w * (.52 - .07 * k) - Z * l * .42 + d * .012, c - Z * (l * .42 + (.035 if k < 1 else .1)) + d * .014, c - sd * w * (.52 - .07 * k) - Z * l * .42 + d * .012]; t = mesh('Tasset', V, [[0, 1, 2, 3, 4]]); bm = bmesh.new(); bm.from_mesh(t.data); bm.normal_update(); [bmesh.ops.reverse_faces(bm, faces=bm.faces) for f in bm.faces[:1] if f.normal.dot(d) < 0]; bm.to_mesh(t.data); bm.free(); apply(t, 'SOLIDIFY', thickness=.01, offset=1); apply(t, 'BEVEL', width=.003, segments=2, limit_method='ANGLE'); rigid(B, t, 'pelvis' if k == 0 else bn, plate, False); rigid(B, tube('TassetTrim', [V[2] + d * .008, V[3] + d * .008, V[4] + d * .008], .005, 6), 'pelvis' if k == 0 else bn, edge)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; u, e, h = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        for k in range(2):  # two broad shoulder plates with an angular, trimmed hem
            c = V3(u.x + sg * (-.025 + .075 * k), u.y + .004, u.z + .022 - .03 * k); R = .168 - .03 * k; V = []; F = []; nu, nv = 25, 6
            for j in range(nv):
                tt = j / (nv - 1); x = sg * (-.06 + .13 * tt)
                for i in range(nu): a = math.radians(-108 + 216 * i / (nu - 1)); dip = .035 * (1 - abs(math.sin(a))) * tt; V.append(c + V3(x + sg * (.035 * math.cos(a) + dip), math.sin(a) * R * (.95 - .12 * tt * tt), math.cos(a) * R * (1.0 - .26 * tt * tt)))
            for j in range(nv - 1):
                for i in range(nu - 1): F.append([j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i])
            pl = mesh('Lame', V, F); bm = bmesh.new(); bm.from_mesh(pl.data); bm.normal_update()
            if sum(f.normal.dot(f.calc_center_median() - c) for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.to_mesh(pl.data); bm.free(); apply(pl, 'SOLIDIFY', thickness=.012, offset=1); apply(pl, 'BEVEL', width=.0035, segments=2, limit_method='ANGLE', angle_limit=.8); bn = 'clavicle_' + s if k < 1 else 'upperarm_' + s; sharp(rigid(B, pl, bn, plate), 42)
            rigid(B, tube('LameTrim', [V[(nv - 1) * nu + i] + (V[(nv - 1) * nu + i] - c).normalized() * .01 for i in range(nu)], .0075, 7), bn, edge)
        b0 = V3(u.x + sg * .0, u.y - .02, u.z + .15); flat(rigid(B, shard('ShoulderSpike', b0, b0 + V3(sg * .035, .0, .2), .058, .034, (1, 0, 0), .16), 'clavicle_' + s, plate)); rigid(B, tube('SpikeEdge', [b0 + V3(-sg * .05, -.004, .036), b0 + V3(sg * .034, 0, .197)], lambda q: .005 * (1 - q * .7), 6), 'clavicle_' + s, edge)
        for y in (-.07, .075): b1 = V3(u.x + sg * .045, u.y + y * 1.2, u.z + .13); flat(rigid(B, shard('ShoulderSpike', b1, b1 + V3(sg * .03, y * .5, .09), .026, .02, (0, 1, 0), .16), 'clavicle_' + s, plate))
        armour('Vambrace', lambda c, i, sg=sg: c.x * sg > elbow + .02 and c.x * sg < wrist - .005 and armw(B, i) > .5, .022, [V3(sg * x, y, e.z + z) for x in (elbow + .06, elbow + .16, elbow + .24) for y, z in ((0, .07), (.06, -.03), (-.06, -.03))], lambda p: V3(0, p.y, p.z - e.z).normalized() * .004, sm=3)
        for t in (.93,): rigid(B, tube('Band', [(lambda c, d: c + d * (min(.052, (B.bvh.ray_cast(c, d)[3] or .04)) + .02))(e.lerp(h, t), V3(0, math.cos(a), math.sin(a))) for a in [2 * math.pi * k / 28 for k in range(28)]], .0085, 8, True), 'lowerarm_' + s, edge)
        for k in range(3): c = e.lerp(h, .25 + .25 * k) + V3(0, .055, .02); flat(rigid(B, shard('ArmFin', c, c + V3(-sg * .05, .085 - .015 * k, .035), .022, .012, (1, 0, 0), .2), 'lowerarm_' + s, plate))
        for k in range(4): f = ('index', 'middle', 'ring', 'pinky')[k]; a, b = bone[f + '_01_' + s]; a = a - V3(sg * .008, 0, 0); flat(rigid(B, shard('Knuckle', a + V3(-sg * .01, 0, .016), a + V3(sg * .028, 0, .034), .013, .012, (0, 1, 0), .4), 'hand_' + s, edge)); mm = (b - a) * .5 + a; rigid(B, box('FingerPlate', mm + V3(0, 0, .013), (.026, .019, .008), bevel=.003), f + '_01_' + s, plate)
        rigid(B, box('HandPlate', h + V3(sg * .05, 0, .024), (.062, .082, .014), bevel=.005), 'hand_' + s, plate)
        th, kn, ft = bone['thigh_' + s][0], bone['calf_' + s][0], bone['foot_' + s][0]
        armour('Cuisse', lambda c, i, sg=sg: c.x * sg > .015 and kn.z + .06 < c.z < th.z - .1 and leg(B, i) > .5 and c.y < th.y + .05, .018, [V3(kn.x + dx, -.1, z) for z in (kn.z + .12, kn.z + .25) for dx in (-.06, .06)], sm=3)
        armour('Greave', lambda c, i, sg=sg: c.x * sg > .015 and ft.z + .02 < c.z < kn.z - .05 and leg(B, i) > .5, .022, [V3(kn.x + dx, dy, z) for z in (ft.z + .08, ft.z + .24) for dx, dy in ((-.05, -.09), (.05, -.09), (0, .12))], sm=3)
        ky = min(c.y for i, c in enumerate(B.co) if abs(c.z - kn.z) < .02 and c.x * sg > 0 and leg(B, i) > .5); flat(rigid(B, shard('KneePlate', V3(kn.x, ky - .008, kn.z - .1), V3(kn.x, ky - .035, kn.z + .125), .07, .04, (1, 0, 0), .5), 'calf_' + s, plate)); flat(rigid(B, shard('KneeRidge', V3(kn.x, ky - .04, kn.z - .05), V3(kn.x, ky - .07, kn.z + .1), .012, .016, (1, 0, 0), .5), 'calf_' + s, edge))
        boot(B, s, suit, plate, edge, .09, 1.2, 0, plate); f = (bone['ball_' + s][0] - ft); f.z = 0; f.normalize(); flat(rigid(B, shard('ToeBlade', V3(ft.x, ft.y, .05) + f * .15, V3(ft.x, ft.y, .02) + f * .285, .04, .02, (1, 0, 0), .2), 'ball_' + s, plate))
    # helm shell, open at the face
    c0 = hd + V3(0, -.008, .1); V = []; F = []; nu = 48; prof = ((-.12, .1, .108), (-.075, .108, .116), (-.02, .106, .118), (.035, .104, .118), (.075, .096, .108), (.108, .074, .084), (.13, .04, .046), (.137, .006, .007)); np = len(prof)
    for z, rx, ry in prof:
        for k in range(nu): a = 2 * math.pi * k / nu; V.append(c0 + V3(math.cos(a) * rx, math.sin(a) * ry, z))
    for j in range(np - 1):
        for k in range(nu):
            fa = abs((360 * (k + .5) / nu - 270 + 180) % 360 - 180); z = (prof[j][0] + prof[j + 1][0]) / 2
            if z < .045 and fa < (44 if z > -.05 else 34): continue
            F.append([j * nu + k, j * nu + (k + 1) % nu, (j + 1) * nu + (k + 1) % nu, (j + 1) * nu + k])
    he = mesh('Helm', V, F); bm = bmesh.new(); bm.from_mesh(he.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); lp = edge_loops(bm); bm.to_mesh(he.data); bm.free(); apply(he, 'SOLIDIFY', thickness=.011, offset=1); apply(he, 'BEVEL', width=.003, segments=2, limit_method='ANGLE', angle_limit=.8); sharp(rigid(B, he, 'Head', plate), 34)
    # skull: brow, sockets, cheekbones, nose, long jaw
    sk = blob('Skull', c0 + V3(0, .0, -.02), (.094, .112, .15), 2.1, None, 64, 56); g = lambda x, z, cx, cz, rx, rz: math.exp(-((x - cx) / rx) ** 2 - ((z - cz) / rz) ** 2)
    for q in sk.data.vertices:
        p = q.co - c0; ax, z = abs(p.x), p.z
        if p.y < .02:
            k = 1 - .42 * min(1, max(0, (-z - .035) / .12)) ** .8; dy = .036 * g(ax, z, .044, .006, .024, .02) - .02 * g(ax, z, .05, .04, .05, .014) - .02 * g(ax, z, .066, -.034, .024, .016) + .024 * g(ax, z, .07, -.085, .026, .036) + .02 * g(ax, z, 0, -.045, .013, .02) - .012 * g(ax, z, 0, -.1, .045, .035) - .01 * g(ax, z, 0, -.155, .03, .016); q.co.x = c0.x + p.x * k; q.co.y += dy
    t = tree(sk); sharp(rigid(B, sk, 'Head', bonem), 50); on = lambda x, z, k=.002: t.ray_cast(c0 + V3(x, -.5, z), Y)[0] + V3(0, -k, 0)
    for sx in (1, -1):
        rigid(B, blob('Socket', on(sx * .044, .004, -.002), (.026, .009, .017), 2.2, None, 20, 12), 'Head', pit)
        ps = [on(sx * x, z, .009) for x, z in ((.024, -.004), (.036, -.003), (.048, .004), (.062, .013))]; rigid(B, tube('Eye', ps, lambda u: .0115 * math.sin(max(.16, min(.88, u)) * math.pi), 9), 'Head', hot)
        br = tube('Brow', [on(sx * x, z, .004) for x, z in ((.006, .008), (.028, .022), (.054, .036), (.082, .046))], lambda u: .013 - .004 * u, 7); sharp(rigid(B, br, 'Head', bonem), 40)
        flat(rigid(B, shard('NoseHole', on(sx * .007, -.028, .0), on(sx * .012, -.062, .0), .007, .008, (1, 0, 0), .6), 'Head', pit))
        for k in range(4): x = sx * (.007 + .0125 * k); z = -.105 + .0018 * k * k; flat(rigid(B, shard('Tooth', on(x, z + .024, .0), on(x, z - .003, .004), .0066, .007, (1, 0, 0), .3), 'Head', bonem)); flat(rigid(B, shard('Tooth', on(x * .92, z - .03, .0), on(x * .92, z - .005, .003), .006, .007, (1, 0, 0), .3), 'Head', bonem))
        flat(rigid(B, shard('CheekGuard', c0 + V3(sx * .1, -.045, .03), c0 + V3(sx * .066, -.1, -.165), .034, .012, (.35 * sx, 1, 0), .4), 'Head', plate)); flat(rigid(B, shard('EarSpur', c0 + V3(sx * .1, .0, -.02), c0 + V3(sx * .135, .03, -.075), .026, .014, (0, 1, 0), .3), 'Head', plate))
        hp = [V3(sx * x, y, z) + c0 for x, y, z in ((.078, .0, .062), (.13, .004, .074), (.185, .01, .105), (.226, .012, .165), (.224, .004, .235), (.188, -.01, .3), (.146, -.022, .352), (.112, -.03, .395))]
        for _ in range(2): hp = [hp[0]] + [x for i in range(len(hp) - 1) for x in (hp[i].lerp(hp[i + 1], .25), hp[i].lerp(hp[i + 1], .75))] + [hp[-1]]
        rigid(B, tube('Horn', hp, lambda u: .043 * (1 - u ** 1.7) ** .9 * (1 + .035 * math.sin(u * 62) * (1 - u)) + .001, 16), 'Head', horn)
        d = (hp[3] - hp[0]).normalized(); w = d.orthogonal().normalized(); w2 = d.cross(w)
        for q, r in ((2, .046), (5, .045)): rigid(B, tube('HornBand', [hp[q] + (w * math.cos(a) + w2 * math.sin(a)) * r for a in [2 * math.pi * k / 24 for k in range(24)]], .0075, 7, True), 'Head', edge)
    flat(rigid(B, shard('Crest', c0 + V3(0, -.112, .058), c0 + V3(0, -.075, .262), .034, .03, (1, 0, 0), .4), 'Head', plate)); rigid(B, tube('CrestEdge', [c0 + V3(0, -.126, .062), c0 + V3(0, -.132, .135), c0 + V3(0, -.077, .258)], lambda u: .0045 * (1 - .7 * u), 6), 'Head', edge)
    rigid(B, tube('HelmRim', [c0 + V3(math.cos(a) * .106, math.sin(a) * .12 - .004, .05 + .012 * abs(math.cos(a))) for a in [math.radians(222 + 96 * k / 20) for k in range(21)]], .0075, 7), 'Head', edge)
    # torn cloak from under the shoulder plates
    zt = neck - .04; V = []; F = []; nu, nv = 61, 34; teeth = [.1, .34, .18, .42, .24, .05, .38, .2, .46, .14]
    for j in range(nv):
        q = j / (nv - 1)
        for i in range(nu):
            f = i / (nu - 1); k = f * 10; tt = teeth[min(9, int(k))]; tooth = abs(k % 1 - .5) * 2; zb = .2 + .12 * tooth ** 1.5 + .42 * tt * tooth; z = zt + (zb - zt) * q; a = math.radians(12 + 156 * f); d = V3(math.cos(a), math.sin(a), 0); w = .2 + .16 * q; V.append((d.x * w * (1 + .1 * math.sin(f * 31) * q), .125 + d.y * .045 + .13 * q + .03 * math.sin(f * 36) * (.25 + q), z))
    for j in range(nv - 1):
        for i in range(nu - 1): F.append([j * nu + i, (j + 1) * nu + i, (j + 1) * nu + i + 1, j * nu + i + 1])
    ck = mesh('Cape', V, F); apply(ck, 'SOLIDIFY', thickness=.006, offset=0); box_uv(ck, .3); weights_from(B, ck); bind(B, ck, cloak)
    B.obj.name = 'Mail'; B.scale = dict(hand_l=1.06, hand_r=1.06, Head=1.04); B.covered |= {p.index for p in B.obj.data.polygons if all(headw(B, v) > .9 for v in p.vertices)}; return B


def volt():
    """Voltstrike. The owner's concept art gave the bolt, the white eyes and the coat; the floating storm ring, the live hair and the light inside the armour are ours."""
    B = Body('light', dict(arm=.009, fore=.006, torso=.010, leg=.005)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); hr = bone['hand_r'][0]
    B.obj.data.materials.clear(); B.obj.data.materials.append(mat('Skin', '4a7cf0', 'glass', .46, var=.06, dirt=.9, bump=1.5, tex=img(f'{TEX}/T_Superhero_Male_Ligh.png', size=2048), nor=img(f'{TEX}/T_Superhero_Male_Normal.png', True, 2048)))
    eyes_brows(B, '0a0c16', ('d8f0ff', 9.)); hz = add_hair(B, 'Hair_Buzzed', '0c0e1a')
    suit = mat('Suit', '18233f', 'leather', .6, wear='33497c', dirt=.9, fab='fabric_leather_02', bump=1.5, cracks=(11, .03, '5cb8ff', 6., ((0, -.16, neck - .2), .3))); live = mat('Live', 'a8e2ff', 'glow', .4, emit=('4fb4ff', 7.)); panel = mat('Panel', '1a2545', 'leather', .5, .15, wear='5674b8', dirt=1., fab='brown_leather', bump=1.6); cloth = mat('CowlCloth', '161e38', 'cloth', .9, wear='35477a', dirt=.95, fab='rough_linen', bump=1.7); tail = mat('TailCloth', '16203e', 'cloth', .88, wear='3b5090', dirt=.9, dust=.3, fab='rough_linen', bump=1.6, double=True)
    plate = mat('NavyPlate', '2b3454', 'metal', .46, .75, wear='93a8d8', dirt=1., bump=1.5); gold = mat('Gold', 'b8822a', 'metal', .36, .95, wear='ffd98a', dirt=1., bump=1.2); bolt = mat('BoltGold', 'e0a02c', 'metal', .32, .8, wear='ffe6a0', dirt=.6, emit=('ff9a1a', .55)); lea = mat('BeltLeather', '241c1a', 'leather', .62, wear='7a5c38', fab='brown_leather', bump=1.5)
    glove = mat('Glove', '151b30', 'leather', .55, wear='5a70a8', fab='fabric_leather_02', bump=1.4, cracks=(13, .022, '7cc8ff', 5., (tuple(hr + V3(-.08, 0, 0)), .42)))
    def tree(o): bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world); t = BVHTree.FromBMesh(bm); bm.free(); return t
    def armour(name, pick, off, seeds, m=panel, sm=3, gap=.009, thick=.011, bev=.003, lift=lambda p: V3(0, 0, 0)):
        a = shell(B, name, pick, off, sm, cover=False, hems=12); shatter(a, seeds, gap, thick, lift); apply(a, 'BEVEL', width=bev, segments=2, limit_method='ANGLE', angle_limit=.7); weights_from(B, a); sharp(bind(B, a, m) or a, 40); box_uv(a, .3); return a
    mir = lambda ps: [V3(sx * x, y, z) for x, y, z in ps for sx in ((1, -1) if x else (1,))]
    su = shell(B, 'Suit', lambda c, i: waist - .1 < c.z < neck + .03 and abs(c.x) < wrist - .01 and headw(B, i) < .6 and B.sum(i, 'thigh') < .9, .008, 2, hems=6); finish(B, su, suit, .003, .3, .005)
    pa = shell(B, 'Pants', lambda c, i: ank + .04 < c.z < waist + .04 and leg(B, i) > .3, lambda c, i: .010 + .006 * max(0, min(1, (waist - .15 - c.z) / .3)) * (1 if c.z > ank + .3 else .2), 3, hems=5); drape(B, pa, 16, .05, lambda c: 1 if c.z > waist - .01 or c.z < ank + .08 else 0, bend=.5); finish(B, pa, suit, .004, .3)
    cu = armour('Cuirass', lambda c, i: waist + .02 < c.z < neck - .03 and abs(c.x) < sh - .01 and armw(B, i) < .5 and headw(B, i) < .3, .014, mir(((.085, -.17, neck - .15), (.17, -.04, waist + .2), (.05, -.16, waist + .2), (.05, -.16, waist + .1), (.14, -.08, waist + .08), (.1, .15, neck - .12), (0, .17, waist + .2), (.12, .14, waist + .12))))
    # the bolt, laid over the chest
    cz = neck - .235; out = [(x * .084, z * .115) for x, z in ((.62, 1.), (-.2, .72), (-.74, -.12), (-.1, -.06), (-.56, -1.), (.76, .2), (.16, .2))]
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, 0, z)) for x, z in out]); bmesh.ops.triangulate(bm, faces=[f]); bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=3, use_grid_fill=True); t = tree(cu); bt = B.bvh
    for v in bm.verts:
        q = t.ray_cast(V3(v.co.x, -1, cz + v.co.z), Y)[0]; b0 = bt.ray_cast(V3(v.co.x, -1, cz + v.co.z), Y)[0]; v.co = V3(v.co.x, min(q.y if q else 9, b0.y - .02 if b0 else 9) - .003, cz + v.co.z)
    for _ in range(2): bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=.5, use_axis_x=False, use_axis_y=True, use_axis_z=False)
    bm.normal_update()
    if sum(f.normal.y * f.calc_area() for f in bm.faces) > 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    me = D.meshes.new('Sigil'); bm.to_mesh(me); bm.free(); sg = D.objects.new('Sigil', me); bpy.context.collection.objects.link(sg); apply(sg, 'SOLIDIFY', thickness=.009, offset=1); apply(sg, 'BEVEL', width=.003, segments=2, limit_method='ANGLE', angle_limit=.8); weights_from(B, sg); box_uv(sg, .2); bind(B, sg, bolt); sharp(sg, 40)
    # cowl: two soft folded rolls that sink at the throat
    for name, prof, dip in (('Mantle', ((.11, .02), (.15, .014), (.178, -.012), (.192, -.04)), .035), ('CowlRoll', ((.1, -.03), (.15, -.04), (.178, -.012), (.176, .026), (.15, .048), (.12, .045), (.1, .02)), .07), ('CowlTop', ((.092, .01), (.13, .02), (.15, .046), (.146, .082), (.124, .108), (.104, .106), (.092, .08), (.09, .04)), .05)):
        n = 72; V = []; F = []; m = len(prof)
        for k in range(n):
            a = 2 * math.pi * k / n; fr = max(0, -math.sin(a)) ** 1.6
            for j, (r, z) in enumerate(prof):
                fold = .011 * math.sin(a * 4 + j * 1.3 + len(prof)) + .006 * math.sin(a * 9 - j * 1.9) + .012 * noise.noise(V3(math.cos(a) * 3, math.sin(a) * 3, j * .6)); q = r + fold * (1 if j else .3); V.append(V3(math.cos(a) * q * 1.06, .016 + math.sin(a) * q * (.86 if name == 'Mantle' else .92), neck + z - dip * fr + .4 * fold))
        for k in range(n):
            for j in range(m - 1): k2 = (k + 1) % n; F.append([k * m + j, k2 * m + j, k2 * m + j + 1, k * m + j + 1])
        o = mesh(name, V, F); bm = bmesh.new(); bm.from_mesh(o.data)
        for v in bm.verts:
            h = B.bvh.find_nearest(v.co); d = (v.co - h[0]).dot(h[1])
            if d < .016 and h[3] < .08: v.co = h[0] + h[1] * .016
        bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.3, use_axis_x=True, use_axis_y=True, use_axis_z=True); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); apply(o, 'SUBSURF', levels=1); apply(o, 'SOLIDIFY', thickness=.008, offset=0); box_uv(o, .25); weights_from(B, o); bind(B, o, cloth)
    # belt, hex buckle, plates
    bl, pt = strap(B, around(B, waist - .005), .066, lea, (), .012, .011, True); N = len(pt); fi = int(N * .75)
    def hexa(name, c, w, h, bn, tilt=0., depth=.012, mt=plate, rim=.006, nn=V3(0, -1, 0)):
        u = Z.cross(nn).normalized(); up = (Z + nn * tilt).normalized(); P = [(0, 1), (.86, .52), (.86, -.52), (0, -1), (-.86, -.52), (-.86, .52)]; V = [c + nn * depth] + [c + u * x * w + up * z * h - nn * (.012 * abs(x)) for x, z in P]; o = mesh(name, V, [[0, k + 1, (k + 1) % 6 + 1] for k in range(6)])
        bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update()
        if sum(f.normal.dot(nn) for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(o.data); bm.free(); apply(o, 'SOLIDIFY', thickness=.012, offset=1); apply(o, 'BEVEL', width=.0025, segments=2, limit_method='ANGLE', angle_limit=.5); sharp(rigid(B, o, bn, mt), 34); rigid(B, tube(name + 'Rim', [q + nn * .009 for q in V[1:]], rim, 7, True), bn, gold)
    c, nn = pt[fi]; hexa('Buckle', c + V3(0, -.014, 0), .055, .05, 'pelvis', mt=gold, rim=.0065); hexa('BuckleCore', c + V3(0, -.03, 0), .026, .024, 'pelvis', mt=lea, rim=.0035)
    for k in (.09, .17, .27, -.09, -.17, -.27):
        c, nn = pt[int(fi + k * N) % N]; u = Z.cross(nn).normalized(); R = Matrix((u, nn, Z)).transposed(); rigid(B, box('BeltPlate', c + nn * .012, (.052, .012, .05), R, .003), 'pelvis', gold); rigid(B, box('BeltInset', c + nn * .0165, (.036, .01, .034), R, .002), 'pelvis', lea)
    # coat tails: open in front, torn at the hem
    V = []; F = []; nu, nv = 73, 24; teeth = [.3, .1, .22, .05, .16, .02, .12, .2, .04, .18, .08, .28]
    for j in range(nv):
        q = j / (nv - 1)
        for i in range(nu):
            f = i / (nu - 1); a = math.radians(-34 + 248 * f); d = V3(math.cos(a), math.sin(a), 0); hh = B.bvh.ray_cast(V3(0, .0, waist - .03) + d * .6, -d)[0]; r0 = V3(hh.x, hh.y, 0).length + .024 if hh else .19; k = f * 12; tt = teeth[min(11, int(k))]; tooth = 1 - abs(k % 1 - .5) * 2; zb = .34 + tt * .7 - .12 * tooth ** 1.3 + .1 * abs(math.cos(math.radians(a * 0 + 180 * f))); w = r0 + .15 * q ** 1.1 + .022 * math.sin(f * 44) * q; V.append((d.x * w, d.y * w + .02 * q, waist - .012 + (zb - waist) * q))
    for j in range(nv - 1):
        for i in range(nu - 1): F.append([j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i])
    ct = mesh('CoatTails', V, F); apply(ct, 'SOLIDIFY', thickness=.006, offset=0); box_uv(ct, .3); weights_from(B, ct); bind(B, ct, tail)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; u, e, h = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]; big = s == 'l'
        for k in range(3 if big else 1):  # the left shoulder carries the heavy layered plate
            c = V3(u.x + sg * (-.035 + .058 * k), u.y + .004, u.z + .018 - .026 * k); R = (.15 if big else .116) - .016 * k; V = []; F = []; nu, nv = 25, 6
            for j in range(nv):
                tt = j / (nv - 1); x = sg * (-.055 + (.125 if big else .1) * tt)
                for i in range(nu): a = math.radians(-104 + 208 * i / (nu - 1)); flare = .022 * tt ** 3 * (1 if big else .5); V.append(c + V3(x + sg * .032 * math.cos(a), math.sin(a) * (R * (.97 - .1 * tt * tt - .2 * (1 - tt) ** 2) + flare), math.cos(a) * (R * (1. - .24 * tt * tt - .26 * (1 - tt) ** 2) + flare)))
            for j in range(nv - 1):
                for i in range(nu - 1): F.append([j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i])
            pl = mesh('Lame', V, F); bm = bmesh.new(); bm.from_mesh(pl.data); bm.normal_update()
            if sum(f.normal.dot(f.calc_center_median() - c) for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.to_mesh(pl.data); bm.free(); apply(pl, 'SOLIDIFY', thickness=.011, offset=1); apply(pl, 'BEVEL', width=.003, segments=2, limit_method='ANGLE', angle_limit=.8); bn = 'clavicle_' + s if k < 1 else 'upperarm_' + s; sharp(rigid(B, pl, bn, plate if big else panel), 42)
            rigid(B, tube('LameTrim', [V[(nv - 1) * nu + i] + (V[(nv - 1) * nu + i] - c).normalized() * .009 for i in range(nu)], .0085 if big else .006, 7), bn, gold)
            if big and k < 1: rigid(B, tube('LameTop', [V[i] + (V[i] - c).normalized() * .009 for i in range(nu)], .007, 7), bn, gold)
        armour('Vambrace', lambda c, i, sg=sg: c.x * sg > elbow + .035 and c.x * sg < wrist - .02 and armw(B, i) > .5, .016, [V3(sg * x, y, e.z + z) for x in (elbow + .08, elbow + .2) for y, z in ((0, .07), (.06, -.03), (-.06, -.03))], plate, 2)
        rad = lambda t, a: (lambda c, d: c + d * (min(.06, (B.bvh.ray_cast(c, d)[3] or .04)) + .024))(e.lerp(h, t), V3(0, math.cos(a), math.sin(a)))
        for t0 in (.17, .86): rigid(B, tube('Band', [rad(t0, 2 * math.pi * k / 28) for k in range(28)], .0095, 8, True), 'lowerarm_' + s, gold)
        for q0 in (0., math.pi): rigid(B, tube('Slash', [rad(.2 + .62 * k / 14, q0 + .9 + 1.7 * k / 14) for k in range(15)], .0065, 7), 'lowerarm_' + s, gold)
        g = shell(B, 'Glove_' + s, lambda c, i, s=s: (c.x > 0) == (s == 'l') and abs(c.x) > wrist - .05 and armw(B, i) > .5, .005, 1, hems=5); finish(B, g, glove if s == 'r' else suit, .003, .16, .003, 0)
        for f in ('index', 'middle', 'ring', 'pinky'): a, b = bone[f + '_01_' + s]; mm = (b - a) * .1 + a; rigid(B, box('Knuckle', mm + V3(0, 0, .013), (.022, .018, .01), bevel=.004), f + '_01_' + s, gold)
        th, kn, ft = bone['thigh_' + s][0], bone['calf_' + s][0], bone['foot_' + s][0]
        armour('Greave', lambda c, i, sg=sg: c.x * sg > .015 and ft.z + .15 < c.z < kn.z - .07 and leg(B, i) > .5 and c.y < kn.y + .07, .034, [V3(kn.x + dx, -.09, z) for z in (ft.z + .2, ft.z + .32) for dx in (-.05, .05)], plate, 3)
        ky = min(c.y for i, c in enumerate(B.co) if abs(c.z - kn.z) < .02 and c.x * sg > 0 and leg(B, i) > .5); hexa('Knee', V3(kn.x, ky - .026, kn.z + .012), .068, .092, 'calf_' + s, .1, .026, plate, .008); strap(B, limb_ring(V3(kn.x, kn.y, kn.z + .06), V3(kn.x, kn.y, kn.z - .14), .5, .13), .022, lea, [pa], .003, .004, True, reach=.05)
        boot(B, s, suit, plate, gold, .13, 1.12, 0, plate)
    st, pt = strap(B, [V3(.13, -.2, waist + .02), V3(.04, -.25, waist + .1), V3(-.1, -.2, waist + .19), V3(-.18, -.05, waist + .27)], .02, lea, [cu], .003, .004)
    # hair: thick locks thrown up and across, longest over the brow
    lock = mat('Lock', '0a0c16', 'leather', .62, var=.1, wear='27325a', dirt=.7); c0 = hd + V3(0, .004, .085); t = B.bvh
    for row, (el, cnt, ln) in enumerate(((14, 15, .045), (32, 16, .068), (48, 14, .078), (63, 11, .098), (78, 7, .108))):
        for k in range(cnt):
            f = (k + (row % 2) * .5) / cnt; az = 2 * math.pi * f; r1 = noise.noise(V3(row * 1.7, k * 2.3, .5)); r2 = noise.noise(V3(k * 1.9, row * 3.1, 7.)); fr = max(0, -math.sin(az))
            if row < 2 and fr > (.35 if row < 1 else .62): continue
            d = V3(math.cos(az) * math.cos(math.radians(el)), math.sin(az) * math.cos(math.radians(el)), math.sin(math.radians(el))); hit = t.ray_cast(c0 + d * .4, -d)
            if not hit[0]: continue
            p = hit[0]; L = ln * (1 + .5 * fr + .5 * r1); go = (d * .55 + Z * (.75 + .3 * fr) + V3(-.5 + .3 * r2, -.34 * fr + .16 * (1 - fr), 0)).normalized(); cv = V3(-.42, .5, -.12 + .2 * r2) * L; ps = [p - d * .008 + go * L * u + cv * u * u for u in (0, .2, .42, .65, .85, 1)]
            o = tube('Lock', ps, lambda u, w=.0235 + .006 * r2: w * (1 - .1 * u) * max(.03, 1 - u ** 1.9), 8); rigid(B, o, 'Head', live if row > 1 and (k * 5 + row * 2) % 7 < 2 else lock)
    # the storm ring: a conductor that burst and never came down. Five broken arcs, rods pointing out, a live cell in every gap
    bk = B.bvh.ray_cast(V3(0, 1, neck - .1), -Y)[0].y; C = V3(0, bk + .17, neck + .0); R = .36; at = lambda a, r, y=0.: C + V3(math.cos(a) * r, y, math.sin(a) * r)
    for k in range(5):
        a0 = math.radians(90 + 72 * k + 11); a1 = math.radians(90 + 72 * (k + 1) - 11); off = (0., .014, -.01, .022, -.006)[k]; r0 = R + (.0, .012, -.008, .02, .0)[k]; n = 16; V = []; F = []
        for j in range(n):
            u = j / (n - 1); a = a0 + (a1 - a0) * u; w = .026 * (.45 + .55 * math.sin(math.pi * u) ** .5); d = .013
            V += [at(a, r0 - w, off), at(a, r0 - w * .3, off - d), at(a, r0 + w * .6, off - d), at(a, r0 + w, off), at(a, r0 + w * .6, off + d), at(a, r0 - w * .3, off + d)]
        for j in range(n - 1):
            for q in range(6): F.append([j * 6 + q, j * 6 + (q + 1) % 6, (j + 1) * 6 + (q + 1) % 6, (j + 1) * 6 + q])
        F += [list(range(6)), [(n - 1) * 6 + q for q in range(6)][::-1]]; o = mesh('StormRing', V, F); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); flat(rigid(B, o, 'spine_03', plate if k % 2 else gold))
        rigid(B, tube('RingTrim', [at(a0 + (a1 - a0) * (.06 + .88 * j / 15), r0 + .004, off + .015) for j in range(16)], .005, 6), 'spine_03', gold if k % 2 else plate)
        for u, l in ((.28, .1), (.5, .19), (.72, .1)): a = a0 + (a1 - a0) * u; flat(rigid(B, shard('Rod', at(a, r0 + .01, off), at(a, r0 + l, off + .03), .013, .012, (0, 1, 0), .2), 'spine_03', gold if l > .15 else plate))
        g = math.radians(90 + 72 * k); rigid(B, blob('Cell', at(g, R), (.022, .018, .022), 2., None, 14, 10), 'spine_03', live)
        for s in (-1, 1): rigid(B, blob('CellCap', at(g + s * .1, R), (.018, .02, .018), 2.6, None, 12, 8), 'spine_03', gold)
    B.scale = dict(hand_l=1.05, hand_r=1.08); return B


# ------------------------------------------------------------------ shared pieces for the later fighters
def skin_tree(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world); t = BVHTree.FromBMesh(bm); bm.free(); return t


def tidy(o):
    """Slivers left by the cuts make the bevel divide by nothing; one such point blackens the whole bake."""
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if any(x != x or abs(x) > 50 for x in v.co)], context='VERTS'); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=2e-5); bm.to_mesh(o.data); bm.free()


def plates(B, name, pick, off, seeds, material, sm=3, gap=.007, thick=.013, bev=.0035, lift=lambda p: V3(0, 0, 0)):
    """Armour cut from the body's own surface, split into bevelled plates."""
    a = shell(B, name, pick, off, sm, cover=False, hems=12); shatter(a, seeds, gap, thick, lift); tidy(a); apply(a, 'BEVEL', width=bev, segments=2, limit_method='ANGLE', angle_limit=.7); tidy(a); weights_from(B, a); sharp(bind(B, a, material) or a, 40); box_uv(a, .3); return a


def outward(o, c):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update()
    if sum(f.normal.dot(f.calc_center_median() - c) for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free(); return o


def lame(B, c, sg, R, length, bn, material, trim=None, arc=106, flare=.02, drop=.03, r=.0075):
    """One curved shoulder plate."""
    V = []; F = []; nu, nv = 25, 6
    for j in range(nv):
        t = j / (nv - 1); x = sg * (-.06 + length * t)
        for i in range(nu): a = math.radians(-arc + 2 * arc * i / (nu - 1)); q = flare * t ** 3; V.append(c + V3(x + sg * drop * math.cos(a), math.sin(a) * (R * (.97 - .1 * t * t - .16 * (1 - t) ** 2) + q), math.cos(a) * (R * (1. - .24 * t * t - .22 * (1 - t) ** 2) + q)))
    for j in range(nv - 1):
        for i in range(nu - 1): F.append([j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i])
    pl = outward(mesh('Lame', V, F), c); apply(pl, 'SOLIDIFY', thickness=.012, offset=1); apply(pl, 'BEVEL', width=.0035, segments=2, limit_method='ANGLE', angle_limit=.8); sharp(rigid(B, pl, bn, material), 42)
    if trim: rigid(B, tube('LameTrim', [V[(nv - 1) * nu + i] + (V[(nv - 1) * nu + i] - c).normalized() * .01 for i in range(nu)], r, 7), bn, trim)


def roll(B, name, prof, dip, material, z0, seed=0., deep=1., uv=.25):
    """A soft fold of cloth round the neck and shoulders. prof: (radius, height)."""
    n = 72; V = []; F = []; m = len(prof)
    for k in range(n):
        a = 2 * math.pi * k / n; fr = max(0, -math.sin(a)) ** 1.6
        for j, (r, z) in enumerate(prof):
            fold = deep * (.011 * math.sin(a * 4 + j * 1.3 + m + seed) + .006 * math.sin(a * 9 - j * 1.9 + seed) + .012 * noise.noise(V3(math.cos(a) * 3 + seed, math.sin(a) * 3, j * .6))); q = r + fold * (1 if j else .3); V.append(V3(math.cos(a) * q * 1.06, .016 + math.sin(a) * q * .9, z0 + z - dip * fr + .4 * fold))
    for k in range(n):
        for j in range(m - 1): k2 = (k + 1) % n; F.append([k * m + j, k2 * m + j, k2 * m + j + 1, k * m + j + 1])
    o = mesh(name, V, F); bm = bmesh.new(); bm.from_mesh(o.data)
    for v in bm.verts:
        h = B.bvh.find_nearest(v.co); d = (v.co - h[0]).dot(h[1])
        if d < .016 and h[3] < .08: v.co = h[0] + h[1] * .016
    bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.3, use_axis_x=True, use_axis_y=True, use_axis_z=True); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); apply(o, 'SUBSURF', levels=1); apply(o, 'SOLIDIFY', thickness=.008, offset=0); box_uv(o, uv); weights_from(B, o); bind(B, o, material); return o


def skirt(B, name, material, z0, a0, a1, hemline, grow=.15, teeth=(), clear=.024, folds=44, wave=.022, nv=24, thick=.006):
    """Cloth hanging from the hips between two angles (degrees, -90 is the front). hemline(f) -> height; teeth tear it."""
    V = []; F = []; nu = 73; nt = len(teeth) or 1
    for j in range(nv):
        q = j / (nv - 1)
        for i in range(nu):
            f = i / (nu - 1); a = math.radians(a0 + (a1 - a0) * f); d = V3(math.cos(a), math.sin(a), 0); hh = B.bvh.ray_cast(V3(0, .0, z0 - .03) + d * .6, -d)[0]; r0 = V3(hh.x, hh.y, 0).length + clear if hh else .19
            k = f * nt; tt = teeth[min(nt - 1, int(k))] if teeth else 0; tooth = 1 - abs(k % 1 - .5) * 2; zb = hemline(f) + tt * (1 - .7 * tooth ** 1.3); w = r0 + grow * q ** 1.1 + wave * math.sin(f * folds) * q; V.append((d.x * w, d.y * w + .02 * q, z0 + (zb - z0) * q))
    for j in range(nv - 1):
        for i in range(nu - 1): F.append([j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i])
    o = mesh(name, V, F); apply(o, 'SOLIDIFY', thickness=thick, offset=0); box_uv(o, .3); weights_from(B, o); bind(B, o, material); return o


def cape(B, material, zt, a0, a1, hemline, teeth, top=.2, grow=.16, back=.125, nv=34, thick=.006, slant=0.):
    """A cloak off the shoulders. hemline(f) -> height; slant drops one end of the collar."""
    V = []; F = []; nu = 61; nt = len(teeth)
    for j in range(nv):
        q = j / (nv - 1)
        for i in range(nu):
            f = i / (nu - 1); k = f * nt; tt = teeth[min(nt - 1, int(k))]; tooth = abs(k % 1 - .5) * 2; zb = hemline(f) + .12 * tooth ** 1.5 + .42 * tt * tooth; z1 = zt - slant * f; z = z1 + (zb - z1) * q; a = math.radians(a0 + (a1 - a0) * f); d = V3(math.cos(a), math.sin(a), 0); w = top + grow * q; V.append((d.x * w * (1 + .1 * math.sin(f * 31) * q), back + d.y * .045 + .13 * q + .03 * math.sin(f * 36) * (.25 + q), z))
    for j in range(nv - 1):
        for i in range(nu - 1): F.append([j * nu + i, (j + 1) * nu + i, (j + 1) * nu + i + 1, j * nu + i + 1])
    o = mesh('Cape', V, F); apply(o, 'SOLIDIFY', thickness=thick, offset=0); box_uv(o, .3); weights_from(B, o); bind(B, o, material); return o


def blade(name, outline, O, U, L, N, edge=.016, h=.0075):
    """A flat piece of steel ground to an edge all round. outline: (across, along) in metres from O."""
    bm = bmesh.new()
    for sg in (1, -1):
        f = bm.faces.new([bm.verts.new(O + U * x + L * y) for x, y in outline]); f.normal_update()
        if f.normal.dot(N) * sg < 0: f.normal_flip()
        bmesh.ops.inset_region(bm, faces=[f], thickness=edge, depth=h, use_even_offset=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = D.meshes.new(name); bm.to_mesh(me); bm.free(); o = D.objects.new(name, me); bpy.context.collection.objects.link(o); return flat(o)


def smoothpath(p, n=2):
    for _ in range(n): p = [p[0]] + [x for i in range(len(p) - 1) for x in (p[i].lerp(p[i + 1], .25), p[i].lerp(p[i + 1], .75))] + [p[-1]]
    return p


def stars(m, size=30., hexs=('fff1cc', 'a9b4ff'), es=5.):
    """Scatter pinpoint stars over a material's emission."""
    nt = m.node_tree; L = nt.links; b = nt.nodes['Principled BSDF']; geo = nt.nodes.new('ShaderNodeNewGeometry'); src = b.inputs['Emission Color'].links[0].from_socket
    for k, (sc, r, hx) in enumerate(((size, .11, hexs[0]), (size * 2.1, .1, hexs[1]))):
        v = nt.nodes.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = sc; L.new(geo.outputs['Position'], v.inputs['Vector']); mr = nt.nodes.new('ShaderNodeMapRange'); L.new(v.outputs['Distance'], mr.inputs[0]); mr.inputs[1].default_value = r; mr.inputs[2].default_value = r * .35; sep = nt.nodes.new('ShaderNodeSeparateColor'); L.new(v.outputs['Color'], sep.inputs[0]); pick = nt.nodes.new('ShaderNodeMath'); pick.operation = 'GREATER_THAN'; L.new(sep.outputs[0], pick.inputs[0]); pick.inputs[1].default_value = .55
        mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; L.new(mr.outputs[0], mu.inputs[0]); L.new(pick.outputs[0], mu.inputs[1]); mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; L.new(mu.outputs[0], mx.inputs['Factor']); L.new(src, mx.inputs[6]); mx.inputs[7].default_value = linear(hx); src = mx.outputs[2]
    L.new(src, b.inputs['Emission Color']); m['es'] = max(m['es'], es); b.inputs['Emission Strength'].default_value = m['es']; return m


def halfsword():
    """Half Sword. A young rebel who broke out of his cell with the shackle still on and half a sword. Somebody else's power makes up the rest."""
    B = Body('light', dict(arm=.004, torso=.002, leg=0., fore=.004)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)
    eyes_brows(B, '1d1512', ('ff8fb0', .9)); add_hair(B, 'Hair_Buzzed', '20140f')
    shirt = mat('Shirt', '8c7f68', 'cloth', .94, wear='c9bd9f', dirt=.95, dust=.3, fab='rough_linen', bump=1.7); coat = mat('Coat', '2f3a33', 'cloth', .9, wear='6f7d70', dirt=.95, dust=.5, fab='denim_fabric', bump=1.5); cloak = mat('Cloak', '4a3d31', 'cloth', .93, wear='8d7a63', dirt=.9, dust=.55, fab='rough_linen', bump=1.7, double=True); red = mat('Scarf', '5e1420', 'cloth', .92, wear='a8434c', dirt=.85, dust=.25, fab='rough_linen', bump=1.7)
    jog = mat('Trousers', '3b342d', 'cloth', .9, wear='7d6d5c', dust=.6, fab='denim_fabric', bump=1.4); lea = mat('Leather', '4a2f1e', 'leather', .62, wear='a9774a', dirt=.95, fab='brown_leather', bump=1.5); steel = mat('Steel', '8b9098', 'metal', .34, .95, wear='e8ecf2', dirt=.9, bump=1.1); iron = mat('Iron', '3b3937', 'metal', .55, .85, wear='9a8f84', dirt=1., bump=1.5); wrap = mat('Wraps', 'b5a88f', 'cloth', .95, wear='e8dcc4', fab='rough_linen', bump=1.6); spoil = mat('Spoil', '4d3a33', 'metal', .55, .75, wear='c98a5c', dirt=1., bump=1.7)
    p = shell(B, 'Trousers', lambda c, i: ank + .05 < c.z < waist + .06 and leg(B, i) > .3, lambda c, i: .014 + .022 * max(0, min(1, (waist - .12 - c.z) / .3)) * (1 if c.z > ank + .2 else .25), 4, hems=5); drape(B, p, 26, .11, lambda c: 1 if c.z > waist - .01 or c.z < ank + .1 else 0, bend=.15); finish(B, p, jog, .005, .3, trim=(jog, .006))
    h = shell(B, 'Hoodie', lambda c, i: waist - .1 < c.z < neck + .02 and abs(c.x) < wrist - .09 and headw(B, i) < .6 and B.sum(i, 'thigh') < .9, lambda c, i: .012 + .01 * max(0, min(1, (abs(c.x) - sh) / .1)), 4, hems=6); drape(B, h, 24, .11, lambda c: 1 if c.z > neck - .03 or c.z < waist - .07 or abs(c.x) > wrist - .12 else 0, bend=.2); finish(B, h, shirt, .005, .3, trim=(shirt, .005))
    v = shell(B, 'Vest', lambda c, i: waist - .06 < c.z < neck - .0 and abs(c.x) < sh + .02 and (c.y > -.02 or abs(c.x) > .05 + .05 * max(0, (c.z - waist - .1) / .3)) and headw(B, i) < .4 and B.sum(i, 'thigh') < .8, .032, 4, hems=10, cover=False); drape(B, v, 18, .05, lambda c: 1 if c.z > neck - .08 or c.z < waist - .0 else 0, bend=1., stiff=9); finish(B, v, coat, .007, .3, .02, trim=(lea, .006))
    skirt(B, 'CoatTails', coat, waist - .02, -52, 232, lambda f: .46 - .06 * math.cos(math.pi * (2 * f - 1)), .13, (.16, .04, .22, .08, .18, .02, .12, .2, .06, .14))
    cape(B, cloak, neck - .0, 2, 150, lambda f: .34 + .44 * f, [.12, .3, .05, .36, .2, .4, .1, .28], .215, .13, .13, slant=.05)
    roll(B, 'ScarfA', ((.108, -.02), (.15, -.035), (.176, -.008), (.17, .028), (.142, .046), (.112, .036)), .05, red, neck, 1.3); roll(B, 'ScarfB', ((.096, .02), (.13, .03), (.143, .056), (.128, .084), (.1, .082)), .045, red, neck, 4.1)
    t = [V3(-.06, -.13, neck - .01), V3(-.1, -.2, neck - .1), V3(-.11, -.215, neck - .24), V3(-.09, -.205, neck - .38)]  # the loose end
    for dx, l in ((0, 1.), (.045, .78)):
        ps = smoothpath([t[0] + V3(dx * .4, 0, 0)] + [q.lerp(t[0], 1 - l) + V3(dx, .004, 0) for q in t[1:]]); V = []; F = []
        for k, q in enumerate(ps): u = k / (len(ps) - 1); w = .02 + .02 * u; s0 = .006 * math.sin(k * 1.7); V += [q + V3(-w, s0, 0), q + V3(0, -.006, 0), q + V3(w, -s0, 0)]
        for k in range(len(ps) - 1):
            for j in range(2): F.append([k * 3 + j, k * 3 + j + 1, k * 3 + j + 4, k * 3 + j + 3])
        o = mesh('Hoodie', V, F); apply(o, 'SOLIDIFY', thickness=.006, offset=0); box_uv(o, .25); rigid(B, o, 'spine_03', red)
    # one shoulder is a plate he cut off somebody bigger
    u, e, hl = bone['upperarm_l'][0], bone['lowerarm_l'][0], bone['hand_l'][0]
    for k in range(3): lame(B, V3(u.x - .03 + .056 * k, u.y + .004, u.z + .012 - .024 * k), 1, .142 - .014 * k, .115, 'clavicle_l' if k < 1 else 'upperarm_l', spoil, iron if k != 1 else None)
    for k in range(5): a = math.radians(-60 + 30 * k); rigid(B, blob('Rivet', V3(u.x + .03, u.y + math.sin(a) * .143, u.z + .012 + math.cos(a) * .14), (.008, .008, .008), 2.2, None, 10, 6), 'clavicle_l', iron)
    # shackle and what is left of the chain
    c = e.lerp(hl, .8); rr = .056; rigid(B, loft('Shackle', [(c + X * x, Y, Z, r, r, 2.2) for x, r in ((-.032, .048), (-.032, rr), (-.022, rr + .006), (.022, rr + .006), (.032, rr), (.032, .048))], 32, False), 'lowerarm_l', iron); rigid(B, box('Lock', c + V3(0, 0, -.064), (.03, .032, .03), bevel=.005), 'lowerarm_l', iron)
    cd = V3(.82, 0, -.57); q = c + V3(.0, 0, -.085)
    for k in range(5): ax = Y if k % 2 else V3(.57, 0, .82); rigid(B, tube('Link', [q + cd * (.027 * k) + (ax * math.cos(a) * .011 + cd * math.sin(a) * .019) for a in [2 * math.pi * j / 14 for j in range(14 if k < 4 else 9)]], .0042, 7, k < 4), 'lowerarm_l', iron)
    bandage(B, 'l', .1, .62, wrap, 5); bandage(B, 'r', .3, .98, wrap, 6)
    gl = shell(B, 'Glove', lambda c, i: c.x < -(wrist - .04) and c.x > bone['middle_01_r'][1].x - .004 and armw(B, i) > .5, .005, 1, cover=False, hems=4); finish(B, gl, lea, .003, .14, .002, 0, trim=(lea, .003))
    bl, pt = strap(B, around(B, waist - .01, tilt=.02), .058, lea, [h, p, v], .006, .009, True); fi = int(len(pt) * .75); buckle(B, pt[fi][0], pt[fi][1], X, .06, 'pelvis', steel); strap(B, around(B, waist - .065, tilt=-.03), .034, lea, [h, p, v], .012, .007, True)
    cs, pt = strap(B, [V3(.14, -.16, waist + .0), V3(.07, -.25, waist + .13), V3(-.04, -.25, waist + .26), V3(-.13, -.1, neck - .01), V3(-.1, .1, neck - .04), V3(.04, .2, waist + .24), V3(.16, .15, waist + .05)], .044, lea, [h, v], .005); buckle(B, pt[18][0], pt[18][1], pt[19][0] - pt[17][0], .046, 'spine_02', steel)
    for a, s0 in ((-20, 1.), (200, .8)): d = V3(math.cos(math.radians(a)), math.sin(math.radians(a)), 0); q = B.bvh.ray_cast(V3(0, 0, waist - .05) + d * .6, -d)[0] + d * .05 - Z * .03; R = Matrix.Rotation(math.radians(a + 90), 3, 'Z'); rigid(B, box('Pouch', q, (.09 * s0, .05, .1 * s0), R, .012), 'pelvis', lea); rigid(B, box('Flap', q + d * .006 + Z * .028 * s0, (.096 * s0, .052, .05 * s0), R, .01), 'pelvis', lea)
    for s in 'lr':
        th, kn, ft = bone['thigh_' + s][0], bone['calf_' + s][0], bone['foot_' + s][0]; sg = 1 if s == 'l' else -1
        for q in (.24, .5): strap(B, limb_ring(kn, ft, q + .12, .14), .022, lea, [p], .003, .005, True, reach=.06)
        boot(B, s, lea, mat('Sole' + s, '1b1714', 'cloth', .85, dust=.8), iron, .14, 1.06)
    th, kn = bone['thigh_r'][0], bone['calf_r'][0]; ky = min(c.y for i, c in enumerate(B.co) if abs(c.z - kn.z) < .02 and c.x < 0 and leg(B, i) > .5); plates(B, 'KneeGuard', lambda c, i: c.x < -.015 and kn.z - .12 < c.z < kn.z + .1 and c.y < kn.y + .01 and leg(B, i) > .5, .045, [V3(kn.x, -.1, kn.z + z) for z in (-.09, .0, .09)], spoil, 4, lift=lambda p: V3(0, -.006 if abs(p.z - kn.z) < .03 else 0, 0))
    # hair: grown out in the cell, hacked short at the front, the rest shoved back and tied
    lock = mat('Lock', '2a1a13', 'leather', .6, var=.12, wear='6b4630', dirt=.7); pale = mat('LockPale', 'b9a99c', 'leather', .6, var=.1, wear='e6dacd', dirt=.5); c0 = hd + V3(0, .004, .085); t = B.bvh; tie = hd + V3(0, .118, .115)
    for row, (el, cnt, ln) in enumerate(((10, 14, .06), (28, 16, .085), (45, 14, .1), (60, 11, .11), (77, 7, .11))):
        for k in range(cnt):
            f = (k + (row % 2) * .5) / cnt; az = 2 * math.pi * f; r1 = noise.noise(V3(row * 2.7, k * 1.3, 4.5)); r2 = noise.noise(V3(k * 2.9, row * 1.1, 9.)); fr = max(0, -math.sin(az))
            if row < 2 and fr > (.3 if row < 1 else .6): continue
            d = V3(math.cos(az) * math.cos(math.radians(el)), math.sin(az) * math.cos(math.radians(el)), math.sin(math.radians(el))); hit = t.ray_cast(c0 + d * .4, -d)
            if not hit[0]: continue
            p0 = hit[0]; L = ln * (1 + .35 * r1); brow = row > 1 and fr > .72 and k % 2 == 0
            if brow: go = (d * .5 + V3(.5 * (1 if d.x > 0 else -1) + .3 * r2, -.45, .25)).normalized(); cv = V3(.12 * (1 if d.x > 0 else -1), .02, -.95) * L * 1.1
            else: to = tie - p0; go = (d * .42 + to.normalized() * .9 + V3(.25 * r2, 0, .15 * r1)).normalized(); cv = (to.normalized() * .2 - Z * .22 - d * .22) * L
            ps = [p0 - d * .008 + go * L * u + cv * u * u for u in (0, .2, .42, .65, .85, 1)]
            rigid(B, tube('Lock', ps, lambda u, w=.0215 + .006 * r2: w * (1 - .1 * u) * max(.03, 1 - u ** 1.9), 8), 'Head', pale if row == 3 and k == 7 else lock)
    rigid(B, tube('HairTie', [tie + V3(.019 * math.cos(a), .004 + .006 * math.sin(a), .019 * math.sin(a)) for a in [2 * math.pi * j / 14 for j in range(14)]], .006, 6, True), 'Head', red)
    for k in range(7): a = 2 * math.pi * k / 7; o = V3(math.cos(a), 0, math.sin(a)) * .011; L = .1 + .03 * (k % 3); rigid(B, tube('Lock', [tie + o * (1 + 1.4 * u) + V3(.02 * math.sin(k * 2.1) * u, .075 * u, .02 * u - L * u * u) for u in (0, .2, .42, .65, .85, 1)], lambda u: .0125 * max(.03, 1 - u ** 2), 7), 'Head', lock)
    # the sword: grip through the right fist, edge in line with the knuckles
    g = bone['hand_r'][0].lerp(bone['middle_01_r'][0], .92) + V3(0, -.0, -.03); L = V3(-.13, -1, .03).normalized(); N = (Z - L * L.z).normalized(); U = L.cross(N).normalized(); P = lambda x, y, z=0.: g + U * x + L * y + N * z
    rigid(B, tube('Grip', [P(0, -.13 + .2 * k / 8) for k in range(9)], lambda q: .0145 + .002 * math.sin(q * 30), 12), 'hand_r', lea); rigid(B, blob('Pommel', P(0, -.152), (.026, .026, .026), 2.4, None, 16, 10), 'hand_r', steel)
    flat(rigid(B, blade('Guard', [(-.125, .1), (-.1, .072), (-.02, .066), (.02, .066), (.1, .072), (.125, .1), (.085, .098), (.03, .108), (-.03, .108), (-.085, .098)], g, U, L, N, .01, .014), 'hand_r', iron))
    # there is no top half. It snapped short and ragged; the game grows a new one out of whatever power he takes
    cut = mat('CutSteel', 'c3c9d2', 'metal', .24, .95, wear='ffffff', dirt=.75, bump=1.1); raw = mat('RawEdge', 'e6ebf2', 'metal', .5, .9, wear='ffffff', dirt=.5, bump=2.); W = .058
    low = [(-.034, .1), (.034, .1), (W, .15), (W * .98, .5), (.034, .455), (.024, .535), (.006, .44), (-.012, .575), (-.026, .485), (-W * .98, .62), (-W, .15)]
    flat(rigid(B, blade('BladeLow', low, g, U, L, N, .0145, .0095), 'hand_r', cut))
    for z in (1, -1): rigid(B, tube('Fuller', [P(0, .15 + .27 * k / 6, z * .0098) for k in range(7)], lambda q: .0058 * max(.15, math.sin(math.pi * min(.97, max(.03, q)))), 6), 'hand_r', iron)
    rigid(B, tube('BreakEdge', [P(x, y) for x, y in low[3:10]], .0036, 6), 'hand_r', raw)
    for z in (1, -1): rigid(B, tube('Split', [P(x, y, z * .0092) for x, y in ((.006, .44), (.014, .4), (.006, .36), (.016, .31))], lambda q: .0026 * (1.05 - q), 5), 'hand_r', iron)
    T3 = lambda v: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]; print('SWORD', dict(o=T3(g - bone['hand_r'][0]), u=T3(U), l=T3(L), n=T3(N)))
    B.scale = dict(hand_r=1.04, hand_l=1.02); return B


def coldforge():
    """Coldforge, general of the BlastRiders. Polished plate at absolute zero; the ice grows out of it faster than he can break it off."""
    B = Body('dark', dict(arm=.016, fore=.02, torso=.02, leg=.012)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)
    for o in B.face: D.objects.remove(o)
    B.face = []; suit = mat('Underplate', '1a2530', 'metal', .5, .7, wear='5d7488', dirt=.9, bump=1.4); B.obj.data.materials.clear(); B.obj.data.materials.append(suit)
    mir = mat('Mirror', 'a9c3d6', 'metal', .2, 1., wear='ffffff', dirt=.8, bump=.6); deep = mat('DeepSteel', '3f5b74', 'metal', .3, .95, wear='c4dcee', dirt=1., bump=1.); trim = mat('WhiteGold', 'd9e2ea', 'metal', .24, .95, wear='ffffff', dirt=1., bump=.9); ice = mat('Ice', '9fd4f2', 'glass', .12, .05, wear='ffffff', dirt=.45, bump=1.3, cracks=(13, .018, 'bfeaff', 1.1, None)); core = mat('Core', 'd8f4ff', 'glow', .2, emit=('8fdcff', 6.)); pit = mat('Pit', '03070b', 'cloth', .9); cloth = mat('FrostCape', '8fa6bd', 'cloth', .82, wear='f4faff', dirt=.9, dust=0., fab='rough_linen', bump=1.5, double=True); lea = mat('ColdLeather', '202c38', 'leather', .6, wear='7f97ab', fab='brown_leather', bump=1.5)
    M = lambda ps: [V3(sx * x, y, z) for x, y, z in ps for sx in ((1, -1) if x else (1,))]
    cu = plates(B, 'Cuirass', lambda c, i: waist + .08 < c.z < neck - .02 and abs(c.x) < sh - .005 and armw(B, i) < .55 and headw(B, i) < .3, .026, M(((.1, -.17, neck - .13), (.17, -.05, waist + .2), (0, -.18, waist + .2), (.08, -.16, waist + .1), (.1, .15, neck - .1), (0, .18, neck - .18), (.12, .14, waist + .16), (.17, .02, neck - .1))), mir, 5, .008, .015, .0045, lambda p: V3(p.x, p.y, 0).normalized() * (.016 if p.z > neck - .16 and p.y < 0 else .002))
    t = skin_tree(cu); on = lambda x, z, k=.0: (t.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.17, z)) + V3(0, -k, 0)
    cz = neck - .2; c = on(0, cz, .008)  # the cold core: a six-armed crystal sunk in the breastplate
    rigid(B, tube('CoreRim', [c + V3(math.cos(a) * .06, .004, math.sin(a) * .06) for a in [math.pi * k / 3 + math.pi / 6 for k in range(6)]], .0085, 6, True), 'spine_03', trim); rigid(B, blob('CoreWell', c + V3(0, .014, 0), (.052, .014, .052), 2., None, 24, 10), 'spine_03', pit)
    for k in range(6): a = math.pi * k / 3 + math.pi / 2; d = V3(math.cos(a), 0, math.sin(a)); flat(rigid(B, shard('CoreArm', c - V3(0, .006, 0), c + d * .046 - V3(0, .008, 0), .0095, .009, (0, 1, 0), .55), 'spine_03', core))
    n = 44; V = []; F = []; m = 5  # high collar
    for k in range(n):
        a = math.radians(-90 + 360 * k / n); d = V3(math.cos(a), math.sin(a), 0); fr = math.exp(-((k / n * 360 + 180) % 360 - 180) ** 2 / 700.)
        for j in range(m): q = j / (m - 1); r = .12 - .018 * math.sin(q * math.pi) + .022 * q; V.append(V3(d.x * r * 1.04, d.y * r + .012, neck - .045 + q * (.15 - .1 * fr)))
    for k in range(n):
        for j in range(m - 1): k2 = (k + 1) % n; F.append([k * m + j, k2 * m + j, k2 * m + j + 1, k * m + j + 1])
    g = mesh('Gorget', V, F); apply(g, 'SOLIDIFY', thickness=.011, offset=1); apply(g, 'BEVEL', width=.003, segments=2, limit_method='ANGLE', angle_limit=.8); sharp(rigid(B, g, 'spine_03', mir), 40); rigid(B, tube('GorgetTrim', [V[k * m + m - 1] for k in range(n)], .006, 7, True), 'spine_03', trim)
    bl, pt = strap(B, around(B, waist + .01), .07, lea, (), .01, .014, True); fr = pt[int(len(pt) * .75)]; flat(rigid(B, shard('BeltPlate', fr[0] + V3(0, -.012, .06), fr[0] + V3(0, -.014, -.1), .07, .022, (1, 0, 0), .4), 'pelvis', mir)); flat(rigid(B, shard('BeltIce', fr[0] + V3(0, -.034, .02), fr[0] + V3(0, -.036, -.045), .018, .011, (1, 0, 0), .4), 'pelvis', core))
    for a, w, l in ((-132, .15, .3), (-48, .15, .3), (180, .15, .24), (0, .15, .24)):  # long faulds
        q = math.radians(a); d = V3(math.cos(q), math.sin(q), 0); hh = B.bvh.ray_cast(V3(0, 0, waist - .06) + d * .6, -d)[0]; r = V3(hh.x, hh.y, 0).length + .03; sd = V3(-d.y, d.x, 0); bn = 'thigh_' + ('l' if d.x > 0 else 'r')
        for k in range(3):
            o0 = d * (r + .012 + .01 * k) + Z * (waist - .02 - l * .3 * k); ww = w * (1 - .1 * k); V = [o0 - sd * ww * .5, o0 + sd * ww * .5, o0 + sd * ww * .5 - Z * l * .3 + d * .012, o0 - Z * (l * .3 + (.03 if k < 2 else .1)) + d * .014, o0 - sd * ww * .5 - Z * l * .3 + d * .012]; o = outward(mesh('Tasset', V, [[0, 1, 2, 3, 4]]), V3(0, 0, o0.z)); apply(o, 'SOLIDIFY', thickness=.01, offset=1); apply(o, 'BEVEL', width=.003, segments=2, limit_method='ANGLE'); rigid(B, o, 'pelvis' if k == 0 else bn, mir if k != 1 else deep, False); rigid(B, tube('TassetTrim', [V[2] + d * .008, V[3] + d * .008, V[4] + d * .008], .0045, 6), 'pelvis' if k == 0 else bn, trim)
    skirt(B, 'CoatTails', cloth, waist - .01, -18, 198, lambda f: .2, .14, (.14, .03, .2, .07, .16, .02, .18, .05), .02)
    import random; rnd = random.Random(7)
    def crystals(at, dirs, bn, lo, hi, w, material=ice):
        for d in dirs: L = rnd.uniform(lo, hi); d = V3(*d).normalized(); p0 = at + V3(rnd.uniform(-1, 1), rnd.uniform(-1, 1), 0) * .02; flat(rigid(B, shard('Crystal', p0 - d * .03, p0 + d * L, w * rnd.uniform(.75, 1.2), w * rnd.uniform(.7, 1.), (0, 1, 0) if abs(d.y) < .8 else (1, 0, 0), .22), bn, material))
    for s in 'lr':
        sg = 1 if s == 'l' else -1; u, e, h = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]; big = s == 'r'
        for k in range(3): lame(B, V3(u.x + sg * (-.03 + .062 * k), u.y + .004, u.z + .02 - .028 * k), sg, .168 - .018 * k, .125, 'clavicle_' + s if k < 1 else 'upperarm_' + s, mir if k != 1 else deep, trim, flare=.028)
        top = V3(u.x + sg * .0, u.y, u.z + .15)
        crystals(top, [(sg * .35, .1, 1), (sg * .75, .25, .8), (sg * .05, .35, .9), (sg * .55, -.25, .85), (sg * .95, .05, .55)] + ([(sg * .2, -.1, 1.1), (sg * .45, .5, 1)] if big else []), 'clavicle_' + s, .12 if big else .07, .3 if big else .15, .036 if big else .026)
        plates(B, 'Vambrace', lambda c, i, sg=sg: c.x * sg > elbow + .01 and c.x * sg < wrist + .005 and armw(B, i) > .5, .03, [V3(sg * x, y, e.z + z) for x in (elbow + .06, elbow + .17, elbow + .25) for y, z in ((0, .07), (.06, -.03), (-.06, -.03))], mir, 3, lift=lambda p: V3(0, p.y, p.z - e.z).normalized() * .005)
        rad = lambda t, a, x=.034: (lambda c, d: c + d * (min(.06, (B.bvh.ray_cast(c, d)[3] or .04)) + x))(e.lerp(h, t), V3(0, math.cos(a), math.sin(a)))
        for q in (.1, .95): rigid(B, tube('Band', [rad(q, 2 * math.pi * k / 28) for k in range(28)], .0095, 8, True), 'lowerarm_' + s, trim)
        for q in (.35, .55, .75): a = math.pi / 2; w0 = rad(q, a - .25, .03); w1 = rad(q, a + .25, .03); rigid(B, tube('Vent', [w0, rad(q, a, .034), w1], .006, 6), 'lowerarm_' + s, core)
        crystals(e + V3(sg * .02, .05, .03), [(-sg * .6, .9, .35), (-sg * .2, 1, .6), (-sg * .9, .6, .1)], 'lowerarm_' + s, .09, .17, .02)
        g = shell(B, 'Gauntlet', lambda c, i, s=s: (c.x > 0) == (s == 'l') and abs(c.x) > wrist - .03 and armw(B, i) > .5, .009, 1, hems=5); finish(B, g, deep, .004, .16, .003, 0)
        rigid(B, box('HandPlate', h + V3(sg * .05, 0, .028), (.07, .092, .016), bevel=.006), 'hand_' + s, mir)
        for f in ('index', 'middle', 'ring', 'pinky'): a, b = bone[f + '_01_' + s]; mm = (b - a) * .4 + a; rigid(B, box('FingerPlate', mm + V3(0, 0, .016), (.032, .022, .011), bevel=.004), f + '_01_' + s, mir); flat(rigid(B, shard('Knuckle', a + V3(-sg * .01, 0, .018), a + V3(sg * .024, 0, .042), .013, .012, (0, 1, 0), .4), 'hand_' + s, ice))
        th, kn, ft = bone['thigh_' + s][0], bone['calf_' + s][0], bone['foot_' + s][0]
        plates(B, 'Cuisse', lambda c, i, sg=sg: c.x * sg > .015 and kn.z + .06 < c.z < th.z - .08 and leg(B, i) > .5 and c.y < th.y + .05, .02, [V3(kn.x + dx, -.1, z) for z in (kn.z + .12, kn.z + .25) for dx in (-.06, .06)], deep, 3)
        plates(B, 'Greave', lambda c, i, sg=sg: c.x * sg > .015 and ft.z + .02 < c.z < kn.z - .04 and leg(B, i) > .5, .028, [V3(kn.x + dx, dy, z) for z in (ft.z + .08, ft.z + .24) for dx, dy in ((-.05, -.09), (.05, -.09), (0, .12))], mir, 3)
        ky = min(c.y for i, c in enumerate(B.co) if abs(c.z - kn.z) < .02 and c.x * sg > 0 and leg(B, i) > .5); flat(rigid(B, shard('KneePlate', V3(kn.x, ky - .01, kn.z - .1), V3(kn.x, ky - .045, kn.z + .15), .074, .046, (1, 0, 0), .45), 'calf_' + s, mir)); crystals(V3(kn.x + sg * .05, ky + .03, kn.z + .05), [(sg * .6, -.3, 1), (sg * .9, .1, .7)], 'calf_' + s, .06, .1, .016)
        boot(B, s, suit, mir, trim, .1, 1.24, 0, mir); f = (bone['ball_' + s][0] - ft); f.z = 0; f.normalize(); flat(rigid(B, shard('ToeBlade', V3(ft.x, ft.y, .055) + f * .15, V3(ft.x, ft.y, .025) + f * .29, .042, .024, (1, 0, 0), .2), 'ball_' + s, mir))
    # closed helm: a tall mirrored face, a slit, a cross of breaths, a crown of ice
    c0 = hd + V3(0, -.008, .1); V = []; F = []; nu = 56; prof = ((-.15, .066, .078), (-.115, .094, .108), (-.06, .106, .12), (0., .108, .122), (.05, .105, .12), (.09, .092, .106), (.122, .066, .078), (.142, .03, .036), (.147, .004, .005)); m = len(prof)
    for z, rx, ry in prof:
        for k in range(nu): a = 2 * math.pi * k / nu; fa = max(0, -math.sin(a)); keel = .028 * fa ** 8 * (1 - max(0, z) * 4); V.append(c0 + V3(math.cos(a) * rx * (1 - .1 * fa), math.sin(a) * (ry + keel), z - .035 * fa ** 3 * (1 if z < -.1 else 0)))
    for j in range(m - 1):
        for k in range(nu): F.append([j * nu + k, j * nu + (k + 1) % nu, (j + 1) * nu + (k + 1) % nu, (j + 1) * nu + k])
    he = mesh('Helm', V, F); ht = outward(he, c0); t = skin_tree(he); apply(he, 'SUBSURF', levels=1); sharp(rigid(B, he, 'Head', mir), 50); hit = lambda x, z, k=.002: (t.ray_cast(c0 + V3(x, -.5, z), Y)[0] or c0 + V3(x, -.1, z)) + V3(0, -k, 0)
    for sx in (1, -1):
        rigid(B, tube('Slit', [hit(sx * x, .012 + .012 * (x / .08) ** 2, .0) for x in (.006, .02, .035, .05, .065, .08)], lambda q: .0125 * max(.3, 1 - q ** 3), 9), 'Head', pit); rigid(B, tube('Eye', [hit(sx * x, .012 + .012 * (x / .08) ** 2, .0085) for x in (.016, .03, .045, .06)], lambda q: .0062 * max(.2, math.sin(math.pi * min(.95, max(.08, q)))), 8), 'Head', core)
        br = tube('Brow', [hit(sx * x, z, .004) for x, z in ((.003, .022), (.03, .034), (.06, .046), (.088, .066))], lambda q: .0115 - .003 * q, 7); sharp(rigid(B, br, 'Head', trim), 40)
        for k in range(4): rigid(B, tube('Breath', [hit(sx * (.02 + .015 * k), -.045 - .004 * k, .001), hit(sx * (.018 + .013 * k), -.082 + .002 * k, .001)], .0042, 6), 'Head', pit)
        flat(rigid(B, shard('CheekFin', c0 + V3(sx * .1, -.05, -.02), c0 + V3(sx * .125, .09, .1), .034, .012, (0, 0, 1), .3), 'Head', deep))
    rigid(B, tube('Keel', [hit(0, z, .002) for z in (.02, -.02, -.06, -.1, -.14)], .006, 7), 'Head', trim)
    for k in range(9):  # crown of ice, tallest over the brow
        a = math.radians(-90 + (k - 4) * 34); d = V3(math.cos(a), math.sin(a), 0); hgt = .19 - .022 * abs(k - 4) + .02 * (k % 2); flat(rigid(B, shard('CrownIce', c0 + V3(d.x * .084, d.y * .098, .045), c0 + V3(d.x * .125, d.y * .14, .07 + hgt), .024, .019, (-d.y, d.x, 0), .3), 'Head', ice))
    rigid(B, tube('CrownBand', [c0 + V3(math.cos(a) * .106, math.sin(a) * .122, .062 + .012 * max(0, -math.sin(a))) for a in [2 * math.pi * k / 40 for k in range(40)]], .0078, 7, True), 'Head', trim)
    cape(B, cloth, neck - .03, 10, 170, lambda f: .14, [.1, .26, .05, .32, .14, .05, .3, .1, .36, .12], .215, .18, .13)
    for k in range(9): f = (k + .5) / 9; a = math.radians(12 + 156 * f); crystals(V3(math.cos(a) * .2, .13 + math.sin(a) * .05, neck - .0), [(math.cos(a) * .7, .6, .9 - .3 * abs(f - .5))], 'spine_03', .06, .13, .02)
    B.obj.name = 'Underplate'; B.scale = dict(hand_l=1.14, hand_r=1.14, Head=1.02); B.covered |= {q.index for q in B.obj.data.polygons if all(headw(B, v) > .9 for v in q.vertices)}; return B


def epochus():
    """Epochus, from the owner's concept art: antlers, a pointed hood over a cracked skull, a stacked mantle, two buckles. Under the cloth there is only sky."""
    B = Body('dark', dict(arm=.0, fore=.0, torso=.006, leg=.0)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)
    for o in B.face: D.objects.remove(o)
    B.face = []; void = stars(mat('Void', '07060f', 'glass', .3, .1, wear='2c2a55', dirt=.5, bump=1.1, cracks=(7, .014, 'ffd9a0', 3.5, None)), 26.); B.obj.data.materials.clear(); B.obj.data.materials.append(void)
    robe = mat('Robe', '211a1b', 'cloth', .92, wear='5f5050', dirt=.95, dust=.25, fab='rough_linen', bump=1.8); dark = mat('Mantle', '1c161d', 'leather', .6, wear='6a5560', dirt=1., fab='brown_leather', bump=1.6); sky = stars(mat('SkyCloth', '0a0817', 'cloth', .75, wear='37305e', dirt=.6, fab='rough_linen', bump=1.3, double=True), 22., es=4.5); wrapm = mat('Wrap', '3a2d29', 'cloth', .93, wear='8a7466', dirt=.95, fab='rough_linen', bump=1.7); bonem = mat('SkullBone', '8b7c6c', 'rock', .6, wear='e0d2bd', dirt=1., cracks=(12, .02, 'ff7a24', 3.2, (tuple(hd + V3(.05, -.1, .16)), .2))); pit = mat('Pit', '040206', 'cloth', .95); hot = mat('EmberEye', 'ffc070', 'glow', .3, emit=('ff7a1e', 8.)); gold = mat('OldGold', '8f6f3a', 'metal', .38, .95, wear='ffe2a0', dirt=1., bump=1.3); horn = mat('Antler', '4a3a30', 'rock', .62, wear='b79f86', dirt=1., cracks=(19, .012, 'ffcf8a', 3., (tuple(hd + V3(0, 0, .62)), .36))); sun = mat('Ring', 'fff0cc', 'glow', .3, emit=('ffd28a', 8.)); iron = mat('BuckleIron', '4b4650', 'metal', .42, .9, wear='c9c0cf', dirt=1.)
    # wrapped tunic, open at the throat over the sky inside him
    tu = shell(B, 'Tunic', lambda c, i: waist - .12 < c.z < neck - .01 and abs(c.x) < sh + .02 and headw(B, i) < .5 and B.sum(i, 'thigh') < .9 and not (c.y < -.02 and c.z > waist + .12 and abs(c.x) < .075 * (c.z - waist - .12) / .2), .016, 4, hems=10); drape(B, tu, 20, .07, lambda c: 1 if c.z > neck - .08 or c.z < waist - .06 else 0, bend=.3); finish(B, tu, robe, .007, .3, .008, trim=(dark, .007))
    for k in range(4): z = waist + .03 + .05 * k; strap(B, [V3(.17, -.1, z + .035), V3(.08, -.24, z + .02), V3(-.02, -.26, z - .005), V3(-.13, -.16, z - .035), V3(-.18, .02, z - .05)], .05, wrapm, [tu], .003, .006)
    sl = shell(B, 'Sleeves', lambda c, i: abs(c.x) > sh - .04 and abs(c.x) < elbow + .1 and armw(B, i) > .4, .018, 3, hems=6); drape(B, sl, 18, .1, lambda c: 1 if abs(c.x) < sh or abs(c.x) > elbow + .07 else 0, bend=.25); finish(B, sl, robe, .006, .3, .006, trim=(robe, .006))
    pa = shell(B, 'Trousers', lambda c, i: ank + .04 < c.z < waist + .03 and leg(B, i) > .3, .012, 3, hems=5); drape(B, pa, 16, .07, lambda c: 1 if c.z > waist - .02 or c.z < ank + .08 else 0, bend=.3); finish(B, pa, robe, .005, .3)
    # two belts, two buckles
    for k, (dz, tl) in enumerate(((.012, .0), (-.055, .012))):
        bl, pt = strap(B, around(B, waist + dz, tilt=tl), .05, dark, [tu], .01, .011, True); c, nn = pt[int(len(pt) * .75)]; P = [c + V3(sx * .046, -.022, sz * .034) for sx, sz in ((1, 1), (-1, 1), (-1, -1), (1, -1))]; rigid(B, tube('BuckleFrame', P, .0095, 6, True), 'pelvis', gold if k < 1 else iron); rigid(B, tube('Prong', [c + V3(-.046, -.03, 0), c + V3(.05, -.032, 0)], .006, 6), 'pelvis', gold if k < 1 else iron)
        for q in range(1, 12): c2, n2 = pt[int(len(pt) * (.75 + q / 12)) % len(pt)]; rigid(B, blob('Stud', c2 + n2 * .013, (.0085, .0085, .0085), 2., None, 10, 6), 'pelvis', gold)
    skirt(B, 'CoatTails', sky, waist - .05, -62, 242, lambda f: .13 + .16 * abs(math.cos(math.pi * f)) ** 2, .2, (.3, .08, .4, .12, .26, .02, .2, .06, .32, .1, .42, .16), .016, 52, .026); skirt(B, 'CoatTails', robe, waist - .035, -78, 258, lambda f: .5 - .12 * math.sin(math.pi * f), .12, (.16, .05, .2, .02, .14, .07, .1, .03, .18, .06, .2, .1), .03, 40, .018)
    V = []; F = []  # torn front panel
    for j in range(14):
        q = j / 13
        for i in range(9): f = i / 8 - .5; V.append((f * (.17 - .05 * q), -(.15 + .045 * q + .012 * math.sin(i * 1.9) * q) - .01, waist - .05 - (.5 - .14 * abs(math.sin(i * 2.3))) * q))
    for j in range(13):
        for i in range(8): F.append([j * 9 + i, (j + 1) * 9 + i, (j + 1) * 9 + i + 1, j * 9 + i + 1])
    o = mesh('CoatTails', V, F); apply(o, 'SOLIDIFY', thickness=.006, offset=0); box_uv(o, .3); weights_from(B, o); bind(B, o, wrapm)
    # stacked mantle
    for k, (r0, r1, z0, z1, mt) in enumerate(((.13, .262, .02, -.15, robe), (.12, .225, .035, -.085, dark), (.11, .185, .05, -.03, robe))):
        n = 60; V = []; F = []; m = 6
        for i in range(n):
            a = 2 * math.pi * i / n; fr = max(0, -math.sin(a)) ** 3; tor = .5 + .5 * math.sin(i * 2.4 + k * 1.7)
            for j in range(m): q = j / (m - 1); r = r0 + (r1 - r0) * q ** .85 + .006 * math.sin(a * 11 + k) * q; V.append(V3(math.cos(a) * r * (1.12 if k < 1 else 1.06), .014 + math.sin(a) * r * .78, neck + z0 + (z1 - z0) * q ** 1.25 + (.13, .055, .0)[k] * fr * q - .035 * tor * (q == 1) * (1 - fr)))
        for i in range(n):
            for j in range(m - 1): i2 = (i + 1) % n; F.append([i * m + j, i2 * m + j, i2 * m + j + 1, i * m + j + 1])
        o = mesh('MantleCloth', V, F); bm = bmesh.new(); bm.from_mesh(o.data)
        for v in bm.verts:
            h = B.bvh.find_nearest(v.co); d = (v.co - h[0]).dot(h[1]); w = .026 - .004 * k
            if d < w and h[3] < .1: v.co = h[0] + h[1] * w
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); apply(o, 'SUBSURF', levels=1); apply(o, 'SOLIDIFY', thickness=.009, offset=0); box_uv(o, .25); weights_from(B, o); bind(B, o, mt)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; u, e, h = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        for k in range(3): lame(B, V3(u.x + sg * (-.02 + .06 * k), u.y + .004, u.z + .004 - .03 * k), sg, .158 - .016 * k, .12, 'clavicle_' + s if k < 1 else 'upperarm_' + s, dark, gold, flare=.03, r=.0055)
        plates(B, 'Vambrace', lambda c, i, sg=sg: c.x * sg > elbow + .07 and c.x * sg < wrist - .01 and armw(B, i) > .5, .017, [V3(sg * x, y, e.z + z) for x in (elbow + .1, elbow + .2) for y, z in ((0, .07), (.06, -.03), (-.06, -.03))], dark, 2)
        rad = lambda t, a: (lambda c, d: c + d * (min(.06, (B.bvh.ray_cast(c, d)[3] or .04)) + .022))(e.lerp(h, t), V3(0, math.cos(a), math.sin(a)))
        for q in (.34, .62, .9): rigid(B, tube('Band', [rad(q, 2 * math.pi * k / 28) for k in range(28)], .007, 7, True), 'lowerarm_' + s, gold)
        for f in ('thumb', 'index', 'middle', 'ring', 'pinky'): a, b = bone[f + '_03_' + s]; d = (b - a).normalized(); flat(rigid(B, shard('Claw', a + d * .008, a + d * .055 - Z * .008, .0085, .007, (0, 0, 1), .22), f + '_03_' + s, gold))
        kn, ft = bone['calf_' + s][0], bone['foot_' + s][0]
        for q in (.2, .4, .6): strap(B, limb_ring(kn, ft, q + .1, .14), .04, wrapm, [pa], .003, .006, True, reach=.06)
        boot(B, s, dark, dark, gold, .13, 1.1, 0, dark)
    # hood: peaked, deep
    top = max(c.z for c in B.co); c0 = hd + V3(0, -.004, .095); V = []; F = []; nu, nv = 45, 22
    for j in range(nv):
        q = j / (nv - 1); el = math.radians(90 - 142 * q)
        for i in range(nu):
            w = i / (nu - 1) * 2 - 1; op = 52 * (1 - .8 * max(0, math.sin(el)) ** 2); az = w * math.radians(180 - op); d = V3(math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)); r = .142 + .03 * max(0, d.y) + .085 * max(0, math.sin(el)) ** 5 + .03 * max(0, -math.sin(el)) ** 1.5; p = c0 + V3(d.x * r * .96, d.y * r * 1.04 - .05 * max(0, math.sin(el)) ** 4, d.z * r); V.append(p + V3(0, -.03 * abs(w) ** 6, 0) + d * .006 * math.sin(az * 7 + el * 3))
    for j in range(nv - 1):
        for i in range(nu - 1): F.append([j * nu + i, (j + 1) * nu + i, (j + 1) * nu + i + 1, j * nu + i + 1])
    ho = outward(mesh('CowlShell', V, F), c0); apply(ho, 'SUBSURF', levels=1); apply(ho, 'SOLIDIFY', thickness=.013, offset=1, use_rim=True); box_uv(ho, .3); rigid(B, ho, 'Head', robe, uv=.3); rigid(B, tube('HoodHem', [V[j * nu] for j in range(nv - 1, 0, -1)] + [V[j * nu + nu - 1] for j in range(0, nv)], .009, 7), 'Head', dark)
    # the skull in it
    s0 = c0 + V3(0, -.016, -.012); sk = blob('Skull', s0, (.084, .108, .158), 2.1, None, 64, 56); g = lambda x, z, cx, cz, rx, rz: math.exp(-((x - cx) / rx) ** 2 - ((z - cz) / rz) ** 2)
    for q in sk.data.vertices:
        p = q.co - s0; ax, z = abs(p.x), p.z
        if p.y < .02: k = 1 - .46 * min(1, max(0, (-z - .03) / .115)) ** .8; q.co.x = s0.x + p.x * k; q.co.y += .05 * g(ax, z, .038, .002, .022, .025) - .01 * g(ax, z, .045, .036, .05, .012) - .026 * g(ax, z, .062, -.036, .02, .014) + .036 * g(ax, z, .064, -.088, .026, .04) + .024 * g(ax, z, 0, -.05, .011, .024) - .014 * g(ax, z, 0, -.108, .034, .03)
    t = skin_tree(sk); sharp(rigid(B, sk, 'Head', bonem), 50); on = lambda x, z, k=.002: (t.ray_cast(s0 + V3(x, -.5, z), Y)[0] or s0 + V3(x, -.08, z)) + V3(0, -k, 0)
    for sx in (1, -1):
        rigid(B, blob('Socket', on(sx * .038, .0, -.004), (.021, .009, .021), 2.1, None, 20, 12), 'Head', pit); rigid(B, blob('Eye', on(sx * .036, -.001, .005), (.0062, .005, .0062), 2., None, 14, 8), 'Head', hot)
        sharp(rigid(B, tube('BrowBone', [on(sx * x, z, .004) for x, z in ((.007, .016), (.024, .027), (.048, .029), (.07, .018))], lambda q: .008 - .003 * q, 7), 'Head', bonem), 40); flat(rigid(B, shard('NoseHole', on(sx * .006, -.032), on(sx * .0115, -.07), .0065, .008, (1, 0, 0), .6), 'Head', pit))
        for k in range(4): x = sx * (.0055 + .0105 * k); z = -.114 + .002 * k * k; flat(rigid(B, shard('Tooth', on(x, z + .022, .0), on(x, z - .003, .004), .006, .0065, (1, 0, 0), .3), 'Head', bonem)); flat(rigid(B, shard('Tooth', on(x * .92, z - .028, .0), on(x * .92, z - .005, .003), .0055, .0065, (1, 0, 0), .3), 'Head', bonem))
        # antlers: a main beam and five tines
        beam = smoothpath([c0 + V3(sx * x, y, z) for x, y, z in ((.06, .0, .12), (.1, .012, .2), (.19, .03, .27), (.285, .03, .36), (.325, .0, .48), (.3, -.03, .6), (.245, -.05, .7))], 3); rigid(B, tube('Antler', beam, lambda q: .026 * (1 - q ** 1.5) ** .8 * (1 + .06 * math.sin(q * 47)) + .0015, 12), 'Head', horn); N1 = len(beam) - 1
        for q, d, l, r in ((.12, (.25, -.75, .75), .15, .015), (.34, (.55, -.2, 1), .2, .016), (.52, (1, .05, .55), .2, .015), (.68, (.95, -.1, .7), .16, .0125), (.84, (.7, -.15, .9), .12, .01)): p0 = beam[int(q * N1)]; d = V3(sx * d[0], d[1], d[2]).normalized(); rigid(B, tube('Tine', smoothpath([p0 - d * .012, p0 + d * l * .45, p0 + d * l * .8 + Z * l * .1, p0 + d * l * .95 + Z * l * .26]), lambda w, r=r: r * (1 - w ** 1.6) ** .85 + .001, 10), 'Head', horn)
        rigid(B, tube('AntlerBand', [beam[3] + (V3(0, 1, 0) * math.cos(a) + V3(.55, 0, -.8).normalized() * math.sin(a) * 1) * .0285 for a in [2 * math.pi * k / 20 for k in range(20)]], .006, 7, True), 'Head', gold)
    # the singularity in his chest: nothing, and light falling round it
    c = V3(0, min((v.co.y for v in tu.data.vertices if abs(v.co.x) < .05 and abs(v.co.z - neck + .2) < .05), default=-.17) - .012, neck - .185)
    rigid(B, blob('Singularity', c, (.042, .034, .042), 2., None, 24, 16), 'spine_03', pit); tl = Matrix.Rotation(.45, 3, 'X') @ Matrix.Rotation(.35, 3, 'Y')
    for r, w in ((.06, .0062), (.078, .0038), (.094, .0022)): rigid(B, tube('Ring', [c + tl @ V3(math.cos(a) * r, math.sin(a) * r * .55 - .006, math.sin(a) * r * .8) for a in [2 * math.pi * k / 40 for k in range(40)]], w, 7, True), 'spine_03', sun)
    cape(B, sky, neck - .05, 8, 172, lambda f: .06, [.06, .24, .1, .34, .04, .2, .38, .08, .28, .1], .22, .22, .14)
    B.obj.name = 'Void'; B.scale = dict(hand_l=1.08, hand_r=1.12, Head=1.0); B.covered |= {q.index for q in B.obj.data.polygons if all(headw(B, v) > .9 for v in q.vertices)}; return B


# ------------------------------------------------------------------ atlas bake
SIZE = int(os.environ.get('ATLAS', 2048))


LOOSE = {  # how freely each part swings: metres of hang below its anchor -> 0..1 (the game's cloth spring moves these)
    'CoatTails': lambda c, z: min(1, max(0, (z - .02 - c.z) / .62)) ** 1.15,
    'Cape': lambda c, z: .95 * min(1, max(0, (z + .38 - c.z) / 1.1)) ** 1.1,
    'Tasset': lambda c, z: .42 * min(1, max(0, (z - .05 - c.z) / .3)),
    'Hood': lambda c, z: .16 if c.y > .05 else 0,
    'Hoodie': lambda c, z: .2 * min(1, max(0, (z + .06 - c.z) / .1)),
    'Vest': lambda c, z: .34 * min(1, max(0, (z + .3 - c.z) / .3)) ** 1.4,
    'Cargo': lambda c, z: .12 * max(0, 1 - abs(c.z - .3) / .2), 'Trousers': lambda c, z: .1 * max(0, 1 - abs(c.z - .3) / .2),
}


def mark_loose(o, waist):
    f = LOOSE.get(o.name.split('.')[0])
    g = o.vertex_groups.new(name='LOOSE')
    if f:
        for v in o.data.vertices:
            w = f(o.matrix_world @ v.co, waist)
            if w > .002: g.add([v.index], w, 'REPLACE')


def bake_loose(o):
    """Vertex group -> custom attribute _LOOSE, so the skin weights stay clean."""
    gi = o.vertex_groups['LOOSE'].index; at = o.data.attributes.new('_LOOSE', 'FLOAT', 'POINT')
    for v in o.data.vertices: at.data[v.index].value = next((g.weight for g in v.groups if g.group == gi), 0.)
    o.vertex_groups.remove(o.vertex_groups['LOOSE'])


def bake_atlas(name, arm):
    """Join everything except flames into one mesh, unwrap it, bake the procedural materials into four maps."""
    obs = [o for o in D.objects if o.type == 'MESH' and not o.data.materials[0].get('keep')]; sc = bpy.context.scene
    waist = (arm.matrix_world @ arm.data.bones['spine_01'].head_local).z
    for o in obs:
        mark_loose(o, waist)
        if 'UVMap' not in o.data.uv_layers: box_uv(o, .3)
        for l in [l.name for l in o.data.uv_layers if l.name != 'UVMap']: o.data.uv_layers.remove(o.data.uv_layers[l])
    with bpy.context.temp_override(active_object=obs[0], object=obs[0], selected_objects=obs, selected_editable_objects=obs): bpy.ops.object.join()
    o = obs[0]; o.name = o.data.name = name.capitalize(); at = o.data.uv_layers.new(name='Atlas'); o.data.uv_layers.active = at; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.0015, area_weight=.3); bpy.ops.object.mode_set(mode='OBJECT')
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False; sc.render.bake.margin = 6; sc.render.bake.use_clear = True; sc.world = sc.world or D.worlds.new('w')
    mats = [m for m in o.data.materials]; maps = {}
    for kind, smp in (('col', 6), ('orm', 6), ('emi', 2), ('nor', 4)):
        im = D.images.new(f'{name}_{kind}', SIZE, SIZE, alpha=False); im.colorspace_settings.name = 'sRGB' if kind in ('col', 'emi') else 'Non-Color'; maps[kind] = im; sc.cycles.samples = smp
        for m in mats:
            nt = m.node_tree; t = nt.nodes.get('BAKE') or nt.nodes.new('ShaderNodeTexImage'); t.name = 'BAKE'; t.image = im; nt.nodes.active = t; b = nt.nodes['Principled BSDF']; out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
            if kind == 'nor': nt.links.new(b.outputs[0], out.inputs[0]); continue
            e = nt.nodes.get('BE') or nt.nodes.new('ShaderNodeEmission'); e.name = 'BE'; src = {'col': b.inputs['Base Color'].links, 'orm': None, 'emi': b.inputs['Emission Color'].links}[kind]; nt.links.new(nt.nodes['ORM'].outputs[0] if kind == 'orm' else src[0].from_socket, e.inputs[0]); e.inputs[1].default_value = m['es'] / PEAK if kind == 'emi' else 1; nt.links.new(e.outputs[0], out.inputs[0])
        bpy.ops.object.bake(type='NORMAL' if kind == 'nor' else 'EMIT'); im.pack()
    f = D.materials.new(name.capitalize() + 'Body'); f.use_nodes = True; nt = f.node_tree; b = nt.nodes['Principled BSDF']; f.use_backface_culling = False
    T = {}
    for k, im in maps.items(): t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; T[k] = t
    nt.links.new(T['col'].outputs[0], b.inputs['Base Color']); sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(T['orm'].outputs[0], sp.inputs[0]); nt.links.new(sp.outputs[1], b.inputs['Roughness']); nt.links.new(sp.outputs[2], b.inputs['Metallic']); nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(T['nor'].outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal']); nt.links.new(T['emi'].outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = PEAK
    g = D.node_groups.new('glTF Material Output', 'ShaderNodeTree'); g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat'); gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = g; nt.links.new(sp.outputs[0], gn.inputs[0])
    o.data.materials.clear(); o.data.materials.append(f)
    for q in o.data.polygons: q.material_index = 0
    o.data.uv_layers.remove(o.data.uv_layers['UVMap']); o.data.uv_layers['Atlas'].name = 'UVMap'
    for a in [a.name for a in o.data.color_attributes]: o.data.color_attributes.remove(o.data.color_attributes[a])
    bake_loose(o); o.modifiers.clear(); o.modifiers.new('arm', 'ARMATURE').object = arm; o.parent = arm; return o


PEAK = 8.


# ------------------------------------------------------------------ sculpting tools
def relief(ob, fn, level=3, size=2048, span=.006):
    """Sculpt at high resolution without paying for it in triangles. The mesh is subdivided in secret, fn(P, N) says how
    high every point stands (metres), and the result is baked to a height image in the mesh's own UVs for mat(relief=)."""
    import numpy as np
    hi = ob.copy(); hi.data = ob.data.copy(); bpy.context.collection.objects.link(hi); hi.modifiers.clear(); hi.data.materials.clear()
    for _ in range(level): apply(hi, 'SUBSURF', levels=1, subdivision_type='SIMPLE')
    me = hi.data; n = len(me.vertices); P = np.empty(n * 3, 'f'); N = np.empty(n * 3, 'f'); me.vertices.foreach_get('co', P); me.vertices.foreach_get('normal', N)
    h = np.clip(np.asarray(fn(P.reshape(-1, 3), N.reshape(-1, 3))) / span * .5 + .5, 0, 1).astype('f'); c = np.repeat(h[:, None], 4, 1); c[:, 3] = 1
    for a in [a.name for a in me.color_attributes]: me.color_attributes.remove(me.color_attributes[a])
    me.color_attributes.new('H', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c.ravel())
    m = D.materials.new('H'); m.use_nodes = True; nt = m.node_tree; at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'H'; e = nt.nodes.new('ShaderNodeEmission'); nt.links.new(at.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], nt.nodes['Material Output'].inputs[0])
    im = D.images.new(ob.name + '_relief', size, size, float_buffer=True, is_data=True); t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; nt.nodes.active = t; me.materials.append(m); me.uv_layers.active = me.uv_layers['UVMap']
    for p in me.polygons: p.material_index = 0
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 1; sc.render.bake.margin = 8; sc.render.bake.use_clear = True; sc.render.bake.use_selected_to_active = False
    bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); bpy.context.view_layer.objects.active = hi; bpy.ops.object.bake(type='EMIT'); im.pack(); D.objects.remove(hi); return im


def veins(B, paths, r=.0045, h=.0042, seed=3):
    """Raised veins along rough paths: each is pulled onto the skin, made to wander, and allowed to fork."""
    import random
    from mathutils.kdtree import KDTree
    rnd = random.Random(seed); pts = []
    def run(p, w):
        p = smoothpath([Vector(q) for q in p], 2); ln = 0
        for i in range(len(p) - 1):
            a, b = p[i], p[i + 1]; d = b - a; sd = d.cross(V3(.3, .5, .8)).normalized(); k = max(2, int(d.length / .0025))
            for j in range(k): q = a + d * (j / k); ln += d.length / k; q = q + sd * .008 * noise.noise(V3(ln * 24, seed, w * 100)); x = B.bvh.find_nearest(q); pts.append((x[0], w * (.75 + .5 * abs(noise.noise(V3(ln * 9, 2, seed))))))
    for p in paths:
        run(p, r); k = rnd.randrange(1, len(p) - 1); a, b = Vector(p[k]), Vector(p[min(len(p) - 1, k + 1)]); run([a, a.lerp(b, .5) + V3(rnd.uniform(-.02, .02), rnd.uniform(-.02, .02), rnd.uniform(-.035, .035)), b + V3(rnd.uniform(-.02, .02), 0, rnd.uniform(-.04, .04))], r * .62)
    kd = KDTree(len(pts)); [kd.insert(q, i) for i, (q, _) in enumerate(pts)]; kd.balance()
    def at(c): q, i, d = kd.find(c); w = pts[i][1]; return h * w / r * math.exp(-(d / w) ** 2 * 1.3) if d < w * 3 else 0.
    return at


def along(B, a, b):
    """Coordinates on a limb: fraction along a->b and angle round it."""
    ax = (b - a); L = ax.length; ax.normalize(); u = ax.cross(V3(0, 0, 1)).normalized(); v = ax.cross(u)
    def f(c): d = c - a; return d.dot(ax) / L, math.atan2(d.dot(v), d.dot(u))
    return f


def scales(t, a, rows, cols, h=.005):
    """Overlapping dragon scales: each row tucks under the next, rounded tip, keel down the middle."""
    best = 0.
    for k in (0, 1):
        y = t * rows + k; r = math.floor(y); fy = y - r; x = (a / (2 * math.pi) * cols + (r - k) * .5) % 1. - .5; w = .56 * math.sqrt(max(0., 1 - max(0., (fy + k * 0 - .0)) ** 2.4)) if k == 0 else .56
        if k == 0 and abs(x) < w: best = max(best, h * (.35 + .65 * fy) * (1 - .55 * (x / .56) ** 2) + h * .3 * math.exp(-(x / .06) ** 2) * fy)
    return best - h * .5


def clay(name, add, cut=(), voxel=.005, smooth=4, tris=9000, fillet=0.):
    """Model by lumps: fuse everything in add into one skin, carve out everything in cut, then settle the surface."""
    with bpy.context.temp_override(active_object=add[0], object=add[0], selected_objects=add, selected_editable_objects=add): bpy.ops.object.join()
    o = add[0]; o.name = name; apply(o, 'REMESH', mode='VOXEL', voxel_size=voxel)
    if fillet:  # swell until the creases close, settle, shrink back: lumps end up growing out of each other
        for _ in range(2): apply(o, 'DISPLACE', strength=fillet / 2, mid_level=0); apply(o, 'REMESH', mode='VOXEL', voxel_size=voxel); apply(o, 'SMOOTH', factor=.5, iterations=3)
        for _ in range(2): apply(o, 'DISPLACE', strength=-fillet / 2, mid_level=0); apply(o, 'SMOOTH', factor=.5, iterations=2)
        apply(o, 'REMESH', mode='VOXEL', voxel_size=voxel)
    apply(o, 'SMOOTH', factor=.5, iterations=smooth)
    for c in cut: apply(o, 'BOOLEAN', operation='DIFFERENCE', object=c, solver='EXACT'); D.objects.remove(c)
    if cut: apply(o, 'REMESH', mode='VOXEL', voxel_size=voxel); apply(o, 'SMOOTH', factor=.5, iterations=max(1, smooth // 2))
    k = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if k > tris: apply(o, 'DECIMATE', ratio=tris / k)
    for p in o.data.polygons: p.use_smooth = True
    return o


def girdle(B, z, height, pad, over=(), n=72):
    """A smooth path round the body that clears everything under it: for belts that should not look shrink-wrapped."""
    ts = tree_of(B, over); R = []
    for k in range(n):
        a = 2 * math.pi * k / n; d = V3(math.cos(a), math.sin(a), 0); R.append(max((h[0] - V3(0, 0, h[0].z)).length for t in ts for q in (-.5, 0, .5) for h in [t.ray_cast(V3(0, 0, z + height * q) + d, -d)] if h[0]))
    for _ in range(12): R = [max(R[i] * .5 + R[i - 1] * .25 + R[(i + 1) % n] * .25, R[i] - .004) for i in range(n)]
    for _ in range(3): R = [R[i] * .5 + R[i - 1] * .25 + R[(i + 1) % n] * .25 for i in range(n)]
    return [V3(math.cos(2 * math.pi * k / n) * (R[k] + pad), math.sin(2 * math.pi * k / n) * (R[k] + pad), z) for k in range(n)]


def belt(B, path, height, thick, material):
    n = len(path); V = []; prof = ((0, -.5), (1, -.44), (1.15, 0), (1, .44), (0, .5))
    for q in path: d = V3(q.x, q.y, 0).normalized(); V += [q + d * thick * a + V3(0, 0, height * b) for a, b in prof]
    o = mesh('Belt', V, [[k * 5 + j, ((k + 1) % n) * 5 + j, ((k + 1) % n) * 5 + (j + 1) % 5, k * 5 + (j + 1) % 5] for k in range(n) for j in range(5)]); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); sharp(soft(B, o, material), 50); box_uv(o, .25); return o


def twist(B, path, r, material, turns=26, strands=3):
    """Rope: strands wound round a closed path."""
    n = len(path) * 4; f = lambda u: path[int(u) % len(path)].lerp(path[(int(u) + 1) % len(path)], u % 1)
    for s in range(strands):
        pts = []
        for k in range(n): c = f(k / 4); d = V3(c.x, c.y, 0).normalized(); a = 2 * math.pi * (turns * k / n + s / strands); pts.append(c + d * math.cos(a) * r * .55 + V3(0, 0, math.sin(a) * r * .55))
        soft(B, tube('Strand', pts, r * .62, 6, True), material)


def own_uv(ob):
    """An unwrap with no overlaps, which relief() needs."""
    if 'UVMap' not in ob.data.uv_layers: ob.data.uv_layers.new(name='UVMap')
    ob.data.uv_layers.active = ob.data.uv_layers['UVMap']; bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.004); bpy.ops.object.mode_set(mode='OBJECT'); return ob


def lock(name, pts, nrm, w, h):
    """One lock of hair: a tapered leaf section swept along pts, lying flat against nrm."""
    V = []; F = []; n = len(pts)
    for i, c in enumerate(pts):
        u = i / (n - 1); t = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized(); z = (nrm[i] - t * nrm[i].dot(t)).normalized(); x = t.cross(z); k = (min(1, .45 + u * 3) * (1 - u) ** .55 + .02)
        V += [c - x * w * k, c - x * w * .45 * k + z * h * k, c + z * h * 1.25 * k, c + x * w * .45 * k + z * h * k, c + x * w * k, c - z * h * .5 * k]
    for i in range(n - 1): F += [[i * 6 + j, i * 6 + (j + 1) % 6, i * 6 + 6 + (j + 1) % 6, i * 6 + 6 + j] for j in range(6)]
    o = mesh(name, V, F + [[5, 4, 3, 2, 1, 0], [(n - 1) * 6 + j for j in range(6)]]); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); return o


def hairdo(B, c0, pick, n, flow, length, width, mats, seed=1, lift=.012, steps=9, wild=.25):
    """Grow layered locks from the scalp. pick(dir) says where hair grows, flow(root, u) which way it is combed."""
    import random
    r = random.Random(seed)
    for k in range(n):
        z = 1 - 2 * (k + .5) / n; a = 2.39996 * k; d = V3(math.cos(a) * math.sqrt(1 - z * z), math.sin(a) * math.sqrt(1 - z * z), z)
        if not pick(d): continue
        q = B.bvh.ray_cast(c0 + d * .4, -d)
        if not q[0]: continue
        p = q[0] - d * .004; L = length(d) * r.uniform(.75, 1.2); dr = (d * .5 + flow(p, 0)).normalized(); pts = []; ns = []; ly = lift * r.uniform(.25, 1); ph = r.uniform(0, 6)
        for i in range(steps):
            u = i / (steps - 1); pts.append(p.copy()); x = B.bvh.find_nearest(p); ns.append((x[1] * .7 + (p - c0).normalized() * .5).normalized()); g = flow(p, u) + V3(math.sin(ph + u * 5), math.cos(ph * 1.7 + u * 4), math.sin(ph * 2.3 + u * 3)) * wild * u
            dr = (dr + g.normalized() * .9).normalized(); p = p + dr * L / (steps - 1); x = B.bvh.find_nearest(p); gap = (p - x[0]).dot(x[1]); need = ly * min(1, u * 3) + .002
            if gap < need: p = p + x[1] * (need - gap)
        rigid(B, lock('Lock', pts, ns, width * r.uniform(.75, 1.25), width * .34), 'Head', mats[1] if len(mats) > 1 and r.random() < mats[2] else mats[0])


def chain(B, pts, size, material, over=(), lift=.004, bone=None, hang=False):
    """Linked chain lying on the body along pts."""
    p = smoothpath([Vector(q) for q in pts], 3); t = tree_of(B, over); q = []; acc = 0.; step = size * 1.45
    for a, b in zip(p, p[1:]):
        d = (b - a).length
        while acc <= d: q.append(a.lerp(b, acc / d)); acc += step
        acc -= d
    P = []; N = []
    for c in q:  # the outermost layer under each point wins
        x = max((h for h in (k.find_nearest(c, .12) for k in t) if h[0]), key=lambda h: (h[0] - B.bvh.find_nearest(h[0])[0]).length, default=None); P.append(x[0] + x[1] * lift if x else c); N.append(x[1] if x else V3(0, -1, 0))
    if hang:  # a necklace spans hollows instead of sinking into them
        for i, c in enumerate(P):
            x = B.bvh.ray_cast(V3(q[i].x, -1, q[i].z), V3(0, 1, 0))
            if x[0] and q[i].y < -.08: P[i] = x[0] + x[1] * lift; N[i] = x[1]
        for _ in range(8):
            for i in range(1, len(P) - 1): P[i].y = min(P[i].y, (P[i - 1].y + P[i + 1].y) / 2)
    for i in range(len(P) - 1):
        ax = (P[i + 1] - P[i]).normalized(); n = (N[i] - ax * N[i].dot(ax)).normalized(); sd = ax.cross(n); w = (n * .35 + sd).normalized() if i % 2 else (sd * .55 + n).normalized(); m = P[i].lerp(P[i + 1], .5)
        o = tube('Link', [m + ax * math.cos(a) * size + w * math.sin(a) * size * .62 for a in [2 * math.pi * k / 10 for k in range(10)]], size * .24, 5, True)
        if bone: rigid(B, o, bone, material)
        else: soft(B, o, material)


def lavaeyes():
    """Jewel thief who knows every fighting style. They blindfolded him with steel; he looked straight through it."""
    B = Body('light', dict(arm=.004, fore=.002, torso=.002, leg=.001, cut=.9), (21, .02, 'ff5a12', 6., (V3(0, -.1, 1.66), .3))); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .092)
    ey = [o for o in B.face if 'eye' in o.data.materials[0].name.lower() and not o.name.startswith('Eyebrow')][0]; ev = [ey.matrix_world @ v.co for v in ey.data.vertices]; ex = sum(abs(v.x) for v in ev) / len(ev); ez = sum(v.z for v in ev) / len(ev); eyy = min(v.y for v in ev)
    for o in B.face: D.objects.remove(o)
    B.face = []; u, e, h = bone['upperarm_l'][0], bone['lowerarm_l'][0], bone['hand_l'][0]
    vn = veins(B, [[V3(s * x, y, z) for x, y, z in P] for s in (1, -1) for P in (((u.x + .03, -.05, u.z + .05), (elbow - .07, -.06, e.z + .03), (elbow + .05, -.05, e.z + .03), (wrist - .03, -.03, h.z + .03)), ((elbow - .12, .0, e.z + .06), (elbow + .06, .02, e.z + .05), (wrist, .02, h.z + .03), (wrist + .07, .01, h.z + .03)), ((.06, -.2, neck - .02), (.1, -.2, neck - .1), (.16, -.14, neck - .08)), ((.05, -.2, waist + .02), (.07, -.2, waist + .1), (.06, -.2, waist + .16)))], .0036, .003, 5)
    fl = along(B, u, h)
    def skin(P, N):
        out = []
        for c in P:
            c = Vector(c); k = vn(c); f = noise.noise(c * 130) * .0006 + noise.noise(c * 38) * .0008
            if sh - .02 < abs(c.x) < wrist: t, a = fl(V3(abs(c.x), c.y, c.z)); f += .0007 * (1 - abs(noise.noise(V3(t * 5, math.cos(a) * 9, math.sin(a) * 9))) * 2)
            elif waist - .05 < c.z < neck - .03 and c.y < 0: f += .0006 * (1 - abs(noise.noise(V3(c.x * 16, 0, c.z * 75))) * 2)
            out.append(k + f)
        return out
    m = B.obj.data.materials[0]; im = relief(B.obj, skin, 3); B.obj.data.materials.clear()
    B.obj.data.materials.append(mat('Skin', 'b08b76', 'skin', .6, cracks=(21, .02, 'ff5a12', 6., (V3(0, eyy, ez - .02), .25)), var=.06, bump=1.25, tex=img(f'{TEX}/T_Superhero_Male_Dark.png', size=2048), nor=img(f'{TEX}/T_Superhero_Male_Normal.png', True, 2048), relief=(im, .012, '8a3a26', 'f6d9c2')))
    coat = mat('Coat', 'd8ccb4', 'cloth', .82, wear='fff6e2', dirt=.9, fab='cotton_jersey', bump=1.3, scorch=(ank + .32, ank + .62, 'ff6a14', 5.)); vestm = mat('Vest', 'd8ccb4', 'cloth', .8, wear='fff6e2', dirt=.9, fab='cotton_jersey', bump=1.3); line = mat('Lining', '8e1d14', 'cloth', .6, wear='d6482c', fab='cotton_jersey', bump=1.1); jog = mat('Trousers', '1d1c22', 'cloth', .88, wear='5d5a66', dust=.5, fab='denim_fabric', bump=1.2)
    wrap = mat('Wraps', '3a2f2a', 'cloth', .95, wear='a08a70', fab='rough_linen', bump=1.6, scorch=(-1, -.9, 'ff6a14', 0)); gold = mat('Gold', 'c98a26', 'metal', .26, 1., wear='ffe9a8', dirt=.9); steel = mat('Steel', '54575f', 'metal', .36, .95, wear='d5dae2', dirt=.9); lea = mat('Leather', '1b1514', 'leather', .5, wear='7d6454', fab='fabric_leather_02', bump=1.2); hair = mat('Hair', '1a1113', 'cloth', .42, var=.35, wear='5d3a34'); ember = mat('Ember', '3a0f08', 'cloth', .5, wear='ff8a4a', emit=('ff4a10', 2.2)); hot = mat('Hot', 'ffc070', 'glow', .4, emit=('ff7a1c', 9.)); cool = mat('Cooling', '2a1410', 'rock', .5, wear='ff8a3a', cracks=(60, .05, 'ff5a12', 7., None)); ruby = mat('Ruby', '7a0618', 'glass', .08, .1, wear='ff6a7a', emit=('d0102c', 1.2))
    p = shell(B, 'Trousers', lambda c, i: ank + .15 < c.z < waist + .05 and leg(B, i) > .3, lambda c, i: .014 + .046 * max(0, min(1, (waist - .1 - c.z) / .3)) * max(.1, min(1, (c.z - ank - .15) / .14)), 4, hems=6)
    drape(B, p, 28, .15, lambda c: 1 if c.z > waist - .01 or c.z < ank + .18 else 0, bend=.12); finish(B, p, jog, .005, .3, trim=(jog, .005))
    # the coat: no sleeves, open to the sash, tails burnt off at the knee
    v = shell(B, 'Coat', lambda c, i: waist - .02 < c.z < neck + .02 and abs(c.x) < sh + .012 and headw(B, i) < .5 and not (c.y < 0 and abs(c.x) < .06 + .06 * max(0, (c.z - waist) / .4)), .018, 3, hems=10, cover=False)
    drape(B, v, 22, .05, lambda c: 1 if c.z > neck - .1 or c.z < waist + .03 else 0, bend=1.6, stiff=10); finish(B, v, vestm, .008, .3, .012, trim=(line, .0075))
    tails = []
    for nm, a0, a1 in (('TailL', -58, 84), ('TailR', 96, 238)): before = set(D.objects); skirt(B, nm, coat, waist + .03, a0, a1, lambda q: ank + .36 + .035 * math.sin(q * 23) + .02 * math.sin(q * 51), .2, clear=.03, folds=20, wave=.03); tails += [o for o in D.objects if o not in before and o.type == 'MESH']
    col = [V3(sx * .0 + math.cos(a) * .088, hd.y + .01 + math.sin(a) * .088, neck + .045 + .02 * math.sin(a)) for sx in (1,) for a in [math.radians(-50 + 280 * k / 17) for k in range(18)]]
    V = [q + V3(0, 0, -.045) for q in col] + [q + (q - V3(0, hd.y, q.z)).normalized() * .006 + V3(0, 0, .02) for q in col] + [q + (q - V3(0, hd.y, q.z)).normalized() * .03 + V3(0, 0, .052) for q in col]; o = mesh('Collar', V, [[r * 18 + k, r * 18 + k + 1, (r + 1) * 18 + k + 1, (r + 1) * 18 + k] for r in range(2) for k in range(17)]); apply(o, 'SUBSURF', levels=1); apply(o, 'SOLIDIFY', thickness=.006, offset=0); soft(B, o, vestm); box_uv(o, .3)
    # sash with two tails, and what he took from the last shop
    belt(B, girdle(B, waist + .03, .06, .004, [p, v] + tails), .062, .012, line); belt(B, [q + V3(0, 0, .022 * math.sin(math.atan2(q.y, q.x) * 1)) for q in girdle(B, waist + .012, .05, .012, [p, v] + tails)], .034, .009, line)
    k0 = V3(-.11, -1, waist + .005); k0 = max((h[0] for h in (q.ray_cast(k0, Y) for q in tree_of(B, [p, v] + tails)) if h[0]), key=lambda q: -q.y) + V3(0, -.026, 0); rigid(B, blob('Knot', k0, (.032, .024, .03), 2.2), 'pelvis', line)
    for dx, L in ((-.03, .36), (.012, .28)): q = [k0 + V3(dx * t * 2 + .014 * math.sin(t * 7), -.01 - .012 * math.sin(t * 5), -L * t) for t in [j / 9 for j in range(10)]]; o = lock('SashTail', q, [V3(0, -1, 0)] * 10, .032, .005); soft(B, o, line)
    for dz, dy in ((.0, 0), (.055, .01)): chain(B, [V3(-.085, .03, neck + .0 + dz * .2), V3(-.1, -.1, neck - .05 - dz), V3(-.055, -.19, neck - .12 - dz * 1.6), V3(0, -.21, neck - .155 - dz * 1.9), V3(.055, -.19, neck - .12 - dz * 1.6), V3(.1, -.1, neck - .05 - dz), V3(.085, .03, neck + .0 + dz * .2)], .0085 if dz else .0068, gold, (), .0085, None, True)
    g = B.bvh.ray_cast(V3(0, -1, neck - .285), Y)[0] + V3(0, -.014, 0); flat(rigid(B, blob('Gem', g, (.019, .012, .024), 1.5, seg=8, rows=6), 'spine_03', ruby)); rigid(B, tube('GemRing', [g + V3(math.cos(a) * .022, 0, math.sin(a) * .027) for a in [2 * math.pi * k / 20 for k in range(20)]], .0042, 6, True), 'spine_03', gold)
    chain(B, [V3(.1, -.19, waist - .02), V3(.15, -.2, waist - .1), V3(.2, -.12, waist - .12), V3(.2, 0, waist - .03)], .0095, gold, [p], .012, 'pelvis')
    for s in 'lr':
        sg = 1 if s == 'l' else -1; bandage(B, s, .3, .98, wrap, 7); hw = shell(B, 'HandWrap', lambda c, i, sg=sg: wrist - .02 < c.x * sg < bone['middle_01_l'][1].x - .004 and armw(B, i) > .5, .0042, 1, cover=False, hems=4); finish(B, hw, wrap, .003, .14, .002, 0, trim=(line, .003))
        for f in ('index', 'ring') if s == 'l' else ('middle',): a, b = bone[f'{f}_01_{s}']; d = (b - a).normalized(); uu = d.orthogonal().normalized(); vv = d.cross(uu); rigid(B, tube('Ring', [a.lerp(b, .55) + (uu * math.cos(q) + vv * math.sin(q)) * .0112 for q in [2 * math.pi * k / 14 for k in range(14)]], .0028, 6, True), f'{f}_01_{s}', gold)
        kn, ft = bone['calf_' + s][0], bone['foot_' + s][0]
        for k in range(7): strap(B, limb_ring(ft, kn, .1 + .083 * k, .12), .046, wrap, [], .006 + .0015 * (k % 2), .004, True, reach=.08)
        a = bone['upperarm_' + s][0].lerp(bone['lowerarm_' + s][0], .55); st, pt = strap(B, limb_ring(bone['upperarm_' + s][0], bone['lowerarm_' + s][0], .6, .09), .02, line if s == 'l' else gold, (), .003, .005, True, reach=.06)
    shoes(B, lea, mat('Sole', '8e1d14', 'cloth', .7, wear='d6482c', dirt=.9), .12, .012, .03)
    # the blindfold, two holes melted through it, and what comes out of them
    bf = shell(B, 'Blindfold', lambda c, i: headw(B, i) > .8 and abs(c.z - ez) < .03, .0075, 3, cover=False, hems=14); finish(B, bf, steel, .005, .2, .005, 1, trim=(steel, .0032)); lay = tree_of(B, [bf])
    class t: ray_cast = staticmethod(lambda o, d: min((h for h in (k.ray_cast(o, d) for k in lay) if h[0]), key=lambda h: h[3]))
    for sx in (1, -1):
        q = t.ray_cast(V3(sx * ex, -1, ez), Y); c = q[0]; n = q[1]; rt = n.cross(Z).normalized(); up = rt.cross(n)
        rg = [c + n * .0015 + (rt * math.cos(a) * .019 + up * math.sin(a) * .0135) * (1 + .16 * math.sin(a * 3 + sx) + .1 * math.sin(a * 5)) for a in [2 * math.pi * k / 22 for k in range(22)]]; rigid(B, tube('Melt', rg, lambda w: .0042 + .0016 * math.sin(w * 19), 7, True), 'Head', cool); rigid(B, blob('Eye', c - n * .001, (.0165, .006, .0115), 2), 'Head', hot)
        for dx, L, r in ((-.007, .085, .0036), (.006, .05, .0028), (.012, .028, .0022)):
            pts = []
            for k in range(12): w = k / 11; f = t.ray_cast(V3(c.x + dx * sx + .004 * math.sin(w * 6 + dx * 300), -1, ez - .009 - L * w), Y); pts.append(f[0] + f[1] * .0022)
            rigid(B, tube('Tear', pts, lambda w, r=r: r * (.62 + .25 * math.sin(w * 11)) + (r * .75 if w > .9 else 0), 7), 'Head', hot if dx < 0 else cool)
    rv = t.ray_cast(V3(0, 1, ez), -Y)[0]; rigid(B, box('Lock', rv + V3(0, .012, 0), (.045, .02, .04), bevel=.005), 'Head', steel); rigid(B, box('Keyhole', rv + V3(0, .023, .002), (.007, .004, .018), bevel=.001), 'Head', B.black)
    top = max(c.z for c in B.co)
    hairdo(B, c0, lambda d: d.z > .12 - .5 * max(0, d.y) and not (d.y < -.55 and d.z < .62) and not (abs(d.x) > .8 and d.y < .1 and d.z < .3), 330, lambda q, w: V3((q.x - c0.x) * 2.2, 1., .32 - 1.25 * w), lambda d: .1 + .07 * max(0, d.z) + .05 * max(0, d.y), .0135, (hair, ember, .1), 4, .03, 9, .5)
    B.obj.name = 'Body'; B.scale = dict(hand_l=1.02, hand_r=1.02); return B


def skullbash():
    """Seven feet of muscle with a bare skull for a face. The sacred Dragon Fighting Style lives in his arms: red for force, green for grace."""
    def mould(c, n):
        g = lambda x, y, z, r: math.exp(-(((abs(c.x) - x) / r[0]) ** 2 + ((c.y - y) / r[1]) ** 2 + ((c.z - z) / r[2]) ** 2)); d = V3(0, 0, 0); sg = 1 if c.x > 0 else -1
        d += V3(sg * .012, .01, .05) * g(.1, .03, 1.5, (.075, .08, .07))           # traps up to the jaw
        d += V3(sg * .014, -.034, .0) * g(.1, -.14, 1.36, (.1, .07, .08))          # chest
        d += V3(sg * .042, .02, 0) * g(.19, .05, 1.24, (.07, .11, .13))            # lats
        d += V3(sg * .018, 0, .03) * g(.25, 0, 1.45, (.08, .1, .07))               # shoulders
        d += -n * .03 * math.exp(-((c.z - 1.08) / .1) ** 2) * (1 if abs(c.x) < .24 else 0)   # waist, so the back can look wide
        return d
    B = Body('dark', dict(arm=.036, fore=.032, torso=.038, leg=.024, mould=mould, cut=1.15)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.022, .088)
    for o in B.face: D.objects.remove(o)
    B.face = []; u, e, h = bone['upperarm_l'][0], bone['lowerarm_l'][0], bone['hand_l'][0]; fl = along(B, u, h)
    vn = veins(B, [[V3(s * x, y, z) for x, y, z in P] for s in (1, -1) for P in (((sh - .05, -.16, neck - .08), (sh + .05, -.1, u.z + .05), (elbow - .07, -.09, e.z + .04), (elbow + .03, -.08, e.z + .03)), ((.05, -.26, neck - .1), (.12, -.25, neck - .15), (.2, -.17, neck - .08)), ((.04, -.1, neck + .05), (.07, -.13, neck), (.1, -.2, neck - .06)), ((.05, -.26, waist + .0), (.09, -.25, waist + .1), (.07, -.26, waist + .2)), ((.17, -.1, waist + .1), (.2, -.05, waist + .22), (.22, .0, waist + .34)))], .0058, .0052, 9)
    scar = smoothpath([V3(-.14, -.28, neck - .09), V3(-.04, -.29, neck - .17), V3(.05, -.28, neck - .28), V3(.1, -.26, waist + .08)], 3)
    from mathutils.kdtree import KDTree
    me = B.obj.data; adj = [[] for _ in B.co]; [(adj[e.vertices[0]].append(e.vertices[1]), adj[e.vertices[1]].append(e.vertices[0])) for e in me.edges]; far = [c.copy() for c in B.co]
    for _ in range(18): far = [far[i].lerp(sum((far[j] for j in adj[i]), V3(0, 0, 0)) / max(1, len(adj[i])), .6) for i in range(len(far))]
    curve = [(B.co[i] - far[i]).dot(v.normal) for i, v in enumerate(me.vertices)]
    for _ in range(2): curve = [curve[i] * .5 + .5 * sum(curve[j] for j in adj[i]) / max(1, len(adj[i])) for i in range(len(curve))]
    vk = KDTree(len(B.co)); [vk.insert(c, i) for i, c in enumerate(B.co)]; vk.balance()
    pb = neck - .235; gr = lambda d, w: math.exp(-(d / w) ** 2)
    def lines(c):  # the cuts a light ash skin would otherwise wash out
        ax = abs(c.x); wob = noise.noise(c * 22) * .006
        if c.y > -.06: return -.0035 * gr(ax, .012) * (waist < c.z < neck - .02) if c.y > .05 else 0
        q = gr(ax + wob * .4, .008) * (waist - .03 < c.z < neck - .06)
        if .012 < ax < .22: q = max(q, 1.15 * gr(c.z - (pb + 1.5 * (ax - .09) ** 2) + wob, .009))
        if ax < .1:
            for z in (pb - .062, pb - .125, pb - .192): q = max(q, .9 * gr(c.z - z - .1 * ax + wob, .0075) * (1 - gr(ax - .1, .02)))
        if waist - .02 < c.z < pb - .01: q = max(q, .8 * gr(ax - .1 - .03 * (c.z - waist) + wob, .009))
        if .12 < ax < .24 and waist + .04 < c.z < pb: q = max(q, .6 * gr(((c.z + ax * .9 + wob) % .05) - .025, .008))
        return -.0042 * q
    def muscle(c): h = vk.find_n(c, 4); w = [1 / (q[2] + .002) for q in h]; return max(-.0028, min(.0016, sum(curve[q[1]] * a for q, a in zip(h, w)) / sum(w) * .55)) + lines(c)
    def skin(P, N):
        out = []
        for c in P:
            c = Vector(c); k = vn(c) + muscle(c) + noise.noise(c * 110) * .0006 + noise.noise(c * 30) * .0006
            if sh - .05 < abs(c.x): t, a = fl(V3(abs(c.x), c.y, c.z)); k += .0014 * (1 - abs(noise.noise(V3(t * 6, math.cos(a) * 8, math.sin(a) * 8))) * 2)
            elif c.z > waist - .05 and c.y < 0: an = math.atan2(c.z - (neck - .1), sh - abs(c.x)); k += .0013 * (1 - abs(noise.noise(V3(an * 14, 3, abs(c.x) * 5))) * 2)
            elif c.z > waist: k += .0013 * (1 - abs(noise.noise(V3(c.x * 9, c.z * 34 - abs(c.x) * 30, 1))) * 2)
            d = min((c - q).length for q in scar) if c.y < -.1 else 1
            if d < .02: k += .004 * math.exp(-(d / .006) ** 2) - .003 * math.exp(-((d - .011) / .004) ** 2)
            out.append(k)
        return out
    im = relief(B.obj, skin, 3); B.obj.data.materials.clear(); B.obj.data.materials.append(mat('Skin', '8d8f9c', 'leather', .56, wear='b9b4b4', var=.16, dirt=.5, bump=1.2, tex=img(f'{TEX}/T_Superhero_Male_Ligh.png', size=2048, grey=True), nor=img(f'{TEX}/T_Superhero_Male_Normal.png', True, 2048), relief=(im, .016, '1d1418', 'a9a2a4')))
    jog = mat('Trousers', '2b2624', 'cloth', .92, wear='4c433b', dust=.7, fab='denim_fabric', bump=1.5); lea = mat('Leather', '3a2417', 'leather', .6, wear='a87a52', fab='brown_leather', bump=1.5); iron = mat('Iron', '3c3b3f', 'metal', .5, .9, wear='b9bcc2', dirt=.9); brass = mat('Brass', '93621f', 'metal', .38, .95, wear='f4c775', dirt=.95); rope = mat('Rope', '8d1a16', 'cloth', .85, wear='d8584a', fab='rough_linen', bump=1.8); black = mat('Soot', '141316', 'leather', .6, wear='5c5860')
    pal = {'r': ('4a0f0d', 'ff3a1c', 'e0503a', 'ff2a12'), 'l': ('0c3320', '35ff7a', '55c488', '1cff66')}
    p = shell(B, 'Trousers', lambda c, i: ank + .27 < c.z < waist + .03 and leg(B, i) > .3, lambda c, i: .014 + .03 * max(0, min(1, (waist - .12 - c.z) / .3)), 4, hems=2)
    drape(B, p, 26, .13, lambda c: 1 if c.z > waist - .03 or c.z < ank + .31 else 0, bend=.2); finish(B, p, jog, .006, .3, trim=(jog, .006))
    # arms: scaled skin over the whole forearm, red up to the shoulder, green to the elbow
    for s in 'rl':
        sg = 1 if s == 'l' else -1; base, hotc, edge, glow = pal[s]; st = sh + .05 if s == 'r' else elbow - .05; uu, ee, hh = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]; fa = along(B, uu, hh)
        a = shell(B, 'DragonArm_' + s, lambda c, i, sg=sg, st=st: c.x * sg > st and armw(B, i) > .5, lambda c, i, sg=sg: .006 + .012 * math.exp(-((c.x * sg - elbow - .1) / .1) ** 2), 1, sub=0, hems=3); own_uv(a)
        im = relief(a, lambda P, N, fa=fa: [(lambda q: scales(q[0], q[1], 26, 15, .0052) if q[0] < .93 else scales(q[0], q[1], 60, 30, .002))(fa(Vector(c))) + noise.noise(Vector(c) * 90) * .0006 for c in P], 3, 2048)
        dm = mat('Dragon_' + s, base, 'leather', .38, .15, wear=edge, relief=(im, .02, '050303', edge, hotc, 5.), bump=1.); bind(B, a, dm); horn = mat('Claw_' + s, '1a1412', 'rock', .3, .1, wear=edge, cracks=(30, .03, hotc, 4.5, None)); hot = mat('Hot_' + s, 'ffffff', 'glow', .4, emit=(glow, 7.))
        for j, t in enumerate((.56, .645, .73, .815, .9) if s == 'l' else (.16, .25, .34, .43, .56, .645, .73, .815, .9)):  # raised scales along the top of the arm, pointing back
            for k in range(-2, 3):
                q = math.radians(90 + 31 * k + (15 if j % 2 else 0)); c = uu.lerp(hh, t); d = V3(0, math.cos(q), math.sin(q)); x = B.bvh.ray_cast(c + d * .3, -d)
                if x[0]: L = (.085 if k == 0 else .07) * (1.15 - .4 * abs(t - .6)); r0 = x[0] + d * .01 + V3(sg * .025, 0, 0); flat(rigid(B, shard('Scale', r0, r0 + V3(-sg * L, 0, 0) + d * L * (.46 if abs(k) < 2 else .3), .024, .009, d.cross(X), .42), ('upperarm_' if t < .5 else 'lowerarm_') + s, horn if (j + k) % 3 else dm))
        for f in ('thumb', 'index', 'middle', 'ring', 'pinky'): a0, b0 = bone[f + '_03_' + s]; d = (b0 - a0).normalized(); flat(rigid(B, shard('Claw', a0 + d * .004, a0 + d * .072 - Z * .012, .013, .011, (0, 0, 1), .25), f + '_03_' + s, horn))
        for f in ('index', 'middle', 'ring', 'pinky'): a0, b0 = bone[f + '_01_' + s]; flat(rigid(B, shard('Knuckle', a0 + V3(-sg * .03, 0, .02), a0 + V3(sg * .03, 0, .05), .016, .014, (0, 1, 0), .5), 'hand_' + s, horn))
        rigid(B, blob('Seal', hh + V3(sg * .045, 0, .03), (.021, .021, .009), 2), 'hand_' + s, hot); rigid(B, tube('SealRing', [hh + V3(sg * .045 + math.cos(q) * .029, math.sin(q) * .029, .032) for q in [2 * math.pi * k / 20 for k in range(20)]], .005, 6, True), 'hand_' + s, brass)
    # green side wears the chain he was held with
    cu = bone['upperarm_l'][0]; ce = bone['lowerarm_l'][0]
    for k in range(3): r = limb_ring(cu, ce, .34 + .15 * k, .13); chain(B, r + [r[0]], .015, iron, (), .011, 'upperarm_l')
    # belt: wide hide, a rope over it, a dragon's eye for a buckle
    gp = girdle(B, waist - .035, .09, .008, [p]); belt(B, gp, .09, .014, lea); fr = [gp[54] + V3(0, -.012, 0)]; twist(B, girdle(B, waist + .028, .03, .016, [p]), .017, rope)
    for j in range(0, 72, 6):
        if j != 54: d = V3(gp[j].x, gp[j].y, 0).normalized(); rigid(B, blob('Stud', gp[j] + d * .018, (.011, .011, .011), 2, seg=10, rows=6), 'pelvis', brass)
    bk = clay('Buckle', [blob('a', fr[0] + V3(0, -.014, 0), (.062, .018, .05), 2.4), tube('b', [fr[0] + V3(math.cos(q) * .06, -.022, math.sin(q) * .047) for q in [2 * math.pi * k / 26 for k in range(26)]], .009, 8, True)], [blob('c', fr[0] + V3(0, -.034, 0), (.04, .016, .017), 1.6)], .004, 2, 1800); rigid(B, bk, 'pelvis', brass); rigid(B, blob('Iris', fr[0] + V3(0, -.024, 0), (.034, .008, .014), 1.6), 'pelvis', mat('IrisHot', 'ffffff', 'glow', .4, emit=('ffb020', 6.))); rigid(B, box('Slit', fr[0] + V3(0, -.033, 0), (.006, .006, .024), bevel=.002), 'pelvis', black)
    for dx, L in ((.2, .34), (.23, .26)): x = B.bvh.ray_cast(V3(dx * .55, -1, waist - .03), Y)[0]; q = [x + V3(.012 * math.sin(t * 6 + dx * 20) + .02 * t, -.035 - .01 * t, .03 - L * t) for t in [j / 9 for j in range(10)]]; soft(B, tube('RopeEnd', q, lambda w: .011 if w < .9 else .017, 8), rope)
    for a, w, l in ((-90, .15, .36), (90, .17, .3)):  # loincloth front and back
        q = math.radians(a); d = V3(math.cos(q), math.sin(q), 0); V = []; n = 9
        for j in range(n):
            t = j / (n - 1); z = waist - .07 - l * t; x = B.bvh.ray_cast(V3(0, d.y * .6, z), -d); y = max(abs(x[0].y) if x[0] else .1, .14) + .035 + .02 * math.sin(t * 3)
            for i in range(7): f = i / 6 - .5; V.append(V3(f * w * (1 - .25 * t) * (1 if d.y < 0 else -1), d.y * (y + .008 * math.sin(f * 14 + t * 3)), z - (.03 * abs(math.sin(f * 19)) if j == n - 1 else 0)))
        o = mesh('Loin', V, [[j * 7 + i, j * 7 + i + 1, j * 7 + 8 + i, j * 7 + 7 + i] for j in range(n - 1) for i in range(6)]); apply(o, 'SUBSURF', levels=1); apply(o, 'SOLIDIFY', thickness=.006, offset=0); soft(B, o, rope); box_uv(o, .3)
    for s in 'lr':
        kn, ft = bone['calf_' + s][0], bone['foot_' + s][0]; boot(B, s, black, iron, brass, .15, 1.34, 0, iron); g = shell(B, 'Greave' + s, lambda c, i, s=s: (c.x > 0) == (s == 'l') and ft.z + .1 < c.z < kn.z - .05 and leg(B, i) > .5 and c.y < ft.y + .02 and abs(c.x) > abs(ft.x) - .07, .03, 2, cover=False, hems=14); finish(B, g, iron, .01, .3, .03, trim=(brass, .006))
        pass
        gt = tree_of(B, [g])[1]; sx = 1 if s == 'l' else -1
        for q, L in ((.62, .1), (.4, .075)): c = ft.lerp(kn, q); x = gt.ray_cast(V3(c.x + sx * .01, -1, c.z), Y)[0]; x and flat(rigid(B, shard('Horn', x + V3(0, .012, -.02), x + V3(sx * .01, -L * .75, L), .03, .022, (1, 0, 0), .35), 'calf_' + s, iron))
    # the skull
    P = lambda x, y, z: c0 + V3(x, y, z); add = [blob('s', P(0, .026, .048), (.085, .108, .084), 2.1), blob('s', P(0, -.05, .05), (.066, .05, .05), 2.2), blob('s', P(0, -.078, -.056), (.037, .034, .03), 2.5), blob('s', P(0, -.06, -.02), (.046, .04, .045), 2.3), blob('s', P(0, .03, -.03), (.06, .066, .055), 2), blob('s', P(0, -.084, -.118), (.032, .024, .019), 2.8)]
    for sx in (1, -1):
        add += [tube('s', [P(sx * .002, -.099, .014), P(sx * .02, -.106, .022), P(sx * .046, -.098, .041), P(sx * .067, -.074, .052), P(sx * .077, -.04, .05)], lambda w: .0185 * (1 - .5 * w), 12), tube('s', [P(sx * .02, -.098, -.034), P(sx * .048, -.096, -.032), P(sx * .075, -.066, -.018), P(sx * .085, -.02, -.006), P(sx * .078, .03, .0)], lambda w: .0175 - .008 * w, 12),
                tube('s', [P(sx * .074, .022, -.01), P(sx * .073, .012, -.055), P(sx * .067, -.008, -.092), P(sx * .046, -.055, -.112), P(sx * .016, -.085, -.117)], lambda w: .0115 + .006 * w, 12), blob('s', P(sx * .066, -.0, -.088), (.014, .026, .024), 2.4), blob('s', P(sx * .019, -.099, -.128), (.015, .012, .013), 2.3)]
    cut = []
    for sx in (1, -1):
        cut += [blob('c', P(sx * .04, -.108, .0), (.031, .058, .0245), 2.3, Matrix.Rotation(-sx * .42, 3, 'Y')), blob('c', P(sx * .0105, -.122, -.034), (.0105, .038, .019), 2, Matrix.Rotation(sx * .32, 3, 'Y')), blob('c', P(sx * .1, -.045, .02), (.022, .045, .032), 2), blob('c', P(sx * .075, -.042, -.058), (.03, .05, .026), 2.2)]
    cut += [blob('c', P(0, -.055, -.0895), (.04, .06, .012), 3)]
    sk = own_uv(clay('Skull', add, cut, .004, 3, 11000, .016))
    crk = [smoothpath([V3(*q) + c0 for q in Q], 3) for Q in (((.05, -.09, .07), (.03, -.075, .1), (.045, -.03, .135), (.02, .03, .145), (.035, .08, .12)), ((-.06, -.08, .05), (-.085, -.03, .08), (-.07, .02, .12)), ((.03, -.075, .1), (-.005, -.06, .12), (-.02, -.02, .14)), ((.06, -.08, -.03), (.066, -.06, -.06), (.07, -.02, -.1)))]
    from mathutils.kdtree import KDTree
    bm = bmesh.new(); bm.from_mesh(sk.data); st = BVHTree.FromBMesh(bm); bm.free(); crk = [[st.find_nearest(q)[0] for q in c] for c in crk]
    ks = [q for c in crk for a, b in zip(c, c[1:]) for q in [a.lerp(b, j / 6) for j in range(6)]]; kd = KDTree(len(ks)); [kd.insert(q, i) for i, q in enumerate(ks)]; kd.balance()
    def bone_h(P, N):
        out = []
        for c in P: c = Vector(c); w = c + V3(noise.noise(c * 60), noise.noise(c * 60 + V3(9, 0, 0)), noise.noise(c * 60 + V3(0, 9, 0))) * .005; d = kd.find(w)[2]; out.append(-.0055 * math.exp(-(d / .0016) ** 2) + .0012 * math.exp(-((d - .004) / .002) ** 2) + noise.noise(c * 45) * .0014 + noise.noise(c * 170) * .0008 - .003 * max(0, noise.noise(c * 95) - .42) * 4)
        return out
    bn = mat('Bone', 'b5a078', 'rock', .62, wear='efe3c6', dirt=1., var=.4, relief=(relief(sk, bone_h, 2, 1024), .012, '2a170c', 'e6d8b8'), bump=1.); rigid(B, sk, 'Head', bn, uv=0) if False else None
    for g in list(sk.vertex_groups): sk.vertex_groups.remove(g)
    sk.vertex_groups.new(name='Head').add(range(len(sk.data.vertices)), 1, 'REPLACE'); bind(B, sk, bn); tooth = mat('Tooth', 'c9b98e', 'rock', .35, wear='f2ead2', dirt=.95)
    rigid(B, blob('Throat', P(0, -.04, -.09), (.04, .045, .02), 2.4), 'Head', black); rigid(B, blob('Inside', P(0, .012, -.03), (.056, .06, .09), 2.4), 'Head', black); rigid(B, tube('NeckCore', [P(0, .02, -.05), P(0, .025, -.13), P(0, .03, -.2)], .05, 14), 'neck_01', black)
    for up in (1, -1):
        for j in range(11):
            a = (j - 5) * .2; x = math.sin(a) * .046; y = -.11 + .05 * (1 - math.cos(a)) * 1.5 + (.006 if up < 0 else 0); w = .0046 if abs(j - 5) < 2 else .0042; fang = abs(j - 5) == (2 if up > 0 else 3); L = .017 if fang else .0095; z = -.0845 + up * .0052 - (up * .007 if fang else 0)
            o = tube('Tooth', [P(x, y + .002, z + up * L), P(x, y - .001, z + up * L * .2), P(x, y, z - up * L * .55)], (lambda t, w=w: w * (1.15 - t * .25)) if not fang else (lambda t, w=w: w * 1.45 * (1 - t) ** .6 + .0008), 8); rigid(B, o, 'Head', tooth)
    for sx, s in ((1, 'l'), (-1, 'r')): rigid(B, blob('EyeFire', P(sx * .039, -.06, .001), (.0135, .007, .0068), 2, Matrix.Rotation(-sx * .5, 3, 'Y'), seg=14, rows=8), 'Head', mat('EyeHot' + s, 'ffffff', 'glow', .4, emit=(pal[s][3], 10.)))
    # a dragon's crest grows out of the back of it and down his spine
    horn = mat('Crest', '1d1715', 'rock', .75, 0, wear='6b5a4c', cracks=(22, .03, 'ff7a1c', 4., None))
    q = [V3(0, -.045, .118), V3(0, .03, .132), V3(0, .1, .105), V3(0, .128, .05), V3(0, .125, -.0)]
    for j in range(8):
        t = j / 7 * 4; i = min(3, int(t)); c = c0 + q[i].lerp(q[i + 1], t - i); d = (c - (c0 + V3(0, .03, .03))).normalized(); L = .075 + .075 * math.sin(.5 + j * .33); flat(rigid(B, shard('Crest', c - d * .02, c + d * L * .8 + V3(0, L * .75, 0), .03 + L * .1, .014, (0, d.z, -d.y), .34), 'Head', horn))
    for j in range(6):
        z = neck - .01 - .078 * j; x = B.bvh.ray_cast(V3(0, 1, z), -Y)[0]; L = .17 - .018 * j; flat(rigid(B, shard('Crest', x - Y * .02, x + V3(0, L * .9, L * .5), .042 - .003 * j, .02, (0, 0, 1), .34), 'spine_03' if j < 4 else 'spine_02', horn))
    for o in D.objects:
        if o.type == 'MESH' and o.data.vertices: xs = [v.co.x for v in o.data.vertices if v.co.z < .5]; print('BRIDGE', o.name, min(xs), max(xs)) if xs and min(xs) < -.03 and max(xs) > .03 and o is not B.obj else None
    B.obj.name = 'Body'; B.covered |= {p.index for p in B.obj.data.polygons if all(headw(B, v) > .6 and B.co[v].z > hd.z - .03 for v in p.vertices)}; B.scale = dict(hand_l=1.25, hand_r=1.25, Head=.93); return B


def held(B, s):
    """A weapon frame in a closed fist: origin, across, along (out of the front of the fist), up."""
    b = B.bone; sg = -1 if s == 'r' else 1; g = b['hand_' + s][0].lerp(b['middle_01_' + s][0], .92) + V3(0, 0, -.03); L = V3(.13 * sg, -1, .03).normalized(); N = (V3(0, 0, 1) - L * L.z).normalized(); U = L.cross(N).normalized(); return g, U, L, N


def aimed(B, s):
    """The same frame for something that is pointed rather than swung: along runs out past the knuckles, up is the thumb side."""
    b = B.bone; a, k = b['hand_' + s][0], b['middle_01_' + s][0]; L = (k - a).normalized(); N = V3(0, -1, 0); N = (N - L * L.dot(N)).normalized(); U = L.cross(N).normalized(); return a.lerp(k, .86) + V3(0, 0, -.03), U, L, N


def sidearm(B, s, body, grip, can=.16, bore=.012):
    """A pistol in the fist: slide, frame, guard, sights, and a suppressor if can is not 0."""
    g, U, L, N = aimed(B, s); P = lambda x, y, z: g + U * x + L * y + N * z; bn = 'hand_' + s; R = Matrix((U, L, N)).transposed()
    bx = lambda n, c, d, m, bv=.003: rigid(B, box(n, P(*c), d, R, bv), bn, m)
    bx('Slide', (0, .075, .072), (.027, .2, .032), body, .005); bx('Frame', (0, .06, .05), (.022, .165, .02), grip, .003); bx('Grip', (0, -.002, .004), (.026, .046, .1), grip, .007)
    for k in range(6): bx('Serration', (0, -.014 + .0085 * k, .073), (.0285, .003, .024), grip, .0008)
    bx('RearSight', (0, -.015, .091), (.018, .008, .008), grip, .001); bx('FrontSight', (0, .163, .091), (.004, .01, .008), grip, .001)
    rigid(B, tube('Guard', [P(0, .025 + .03 * math.cos(a) + .022, .028 + .018 * math.sin(a)) for a in [2 * math.pi * k / 16 for k in range(16)]], .0032, 6, True), bn, grip)
    if can: rigid(B, tube('Can', [P(0, .175 + can * k / 8, .072) for k in range(9)], lambda q: .0185 if .06 < q < .96 else .0145, 16), bn, grip); rigid(B, tube('Bore', [P(0, .176 + can, .072), P(0, .179 + can, .072)], bore * .6, 10), bn, B.black)
    else: rigid(B, tube('Barrel', [P(0, .17, .072), P(0, .182, .072)], bore * .75, 12), bn, grip)


def jacket(B, name, material, line, waist, neck, wrist, sh, open_at, off=.016, puff=.012):
    """Tailored coat body with sleeves, open down the front. open_at(c) -> half width of the gap."""
    o = shell(B, name, lambda c, i: abs(c.x) < wrist - .012 and headw(B, i) < .5 and ((waist - .03 < c.z < neck + .015) or armw(B, i) > .35) and not (c.y < 0 and abs(c.x) < open_at(c) and abs(c.x) < sh), lambda c, i: off + puff * min(1, armw(B, i)), 4, hems=10, cover=False)
    drape(B, o, 20, .04, lambda c: 1 if c.z > neck - .09 or c.z < waist or abs(c.x) > wrist - .05 else 0, bend=2.2, stiff=12); finish(B, o, material, .007, .3, .01, trim=(line, .004)); return o


def lapels(B, over, material, z0, z1, x0, x1, wide, notch=True):
    """Turned-back lapels lying on the coat, from the button point (x0, z0) up to the collar (x1, z1)."""
    lay = tree_of(B, over)
    for sg in (1, -1):
        V = []; n = 22; m = 7
        for k in range(n):
            u = k / (n - 1); z = z0 + (z1 - z0) * u; w = wide * (.12 + .88 * math.sin(min(1, u * 1.25) * math.pi * .5)) * (1 if not notch or u < .74 else .62 if u < .82 else .8)
            for j in range(m):
                x = (x0 + (x1 - x0) * u ** 1.15 + w * j / (m - 1)) * sg; h = [q.ray_cast(V3(x, -1, z), V3(0, 1, 0)) for q in lay]; h = [q for q in h if q[0]]; c = min(h, key=lambda q: q[3]) if h else None; V.append((c[0] + V3(0, -.0075 - .004 * math.sin(math.pi * j / (m - 1)), 0)) if c else V3(x, -.12, z))
        for _ in range(3): V = [V[i] if i % m in (0, m - 1) or i < m or i >= m * (n - 1) else V[i].lerp((V[i - 1] + V[i + 1] + V[i - m] + V[i + m]) / 4, .5) for i in range(len(V))]
        o = mesh('Lapel', V, [[a * m + b, a * m + b + 1, (a + 1) * m + b + 1, (a + 1) * m + b] for a in range(n - 1) for b in range(m - 1)]); apply(o, 'SOLIDIFY', thickness=.0055, offset=0); apply(o, 'BEVEL', width=.0015, segments=2, limit_method='ANGLE', angle_limit=.9); box_uv(o, .3); soft(B, o, material)


def jewels(B, name, over, pick, n, size, material, seed=2):
    """Cut stones set all over a surface, every one with its own facets."""
    import random
    r = random.Random(seed); bm = bmesh.new(); src = bmesh.new(); src.from_mesh(over.data); src.transform(over.matrix_world); src.faces.ensure_lookup_table(); fs = [f for f in src.faces if pick(f.calc_center_median(), f.normal)]; ar = [f.calc_area() for f in fs]
    for f in r.choices(fs, ar, k=n):
        vs = [v.co for v in f.verts]; w = [r.random() for _ in vs]; c = sum((v * k for v, k in zip(vs, w)), V3(0, 0, 0)) / sum(w); nn = f.normal; u = nn.orthogonal().normalized(); v2 = nn.cross(u); z = size * r.choice((.6, .8, 1, 1.5)); a0 = r.uniform(0, 6); k = 6
        rim = [bm.verts.new(c + (u * math.cos(a0 + 6.283 * j / k) + v2 * math.sin(a0 + 6.283 * j / k)) * z + nn * .001) for j in range(k)]; top = [bm.verts.new(c + (u * math.cos(a0 + 6.283 * (j + .5) / k) + v2 * math.sin(a0 + 6.283 * (j + .5) / k)) * z * .55 + nn * z * .62) for j in range(k)]
        for j in range(k): bm.faces.new([rim[j], rim[(j + 1) % k], top[j]]); bm.faces.new([top[j], rim[(j + 1) % k], top[(j + 1) % k]])
        bm.faces.new(top)
    src.free(); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = D.meshes.new(name); bm.to_mesh(me); bm.free(); o = D.objects.new(name, me); bpy.context.collection.objects.link(o); flat(o); weights_like(over, o); bind(B, o, material); return o


def cassian():
    """A fixer in a midnight-blue three-piece with a ceramic plate under it. Somebody has already ruined the suit."""
    B = Body('light', dict(arm=-.004, fore=-.004, torso=-.002, leg=-.004, soft=2)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .092); eyes_brows(B, '20170f')
    suit = mat('Suit', '0f1a33', 'paint', .74, wear='2c4270', dirt=.6, dust=.2, fab='denim_fabric', bump=.45, var=.08); vestm = mat('Waistcoat', '0b1324', 'paint', .7, wear='2c4270', dirt=.4, fab='denim_fabric', bump=.5); line = mat('Lining', '4a0f17', 'cloth', .42, wear='b8404a'); silk = mat('Lapel', '0c1120', 'cloth', .34, wear='3a4a70', dirt=.3)
    shirt = mat('Shirt', 'e7e3da', 'cloth', .8, wear='ffffff', dirt=.7, fab='cotton_jersey', bump=.5); tie = mat('Tie', '5a0f18', 'cloth', .72, wear='8e2c36', dirt=.5, fab='cotton_jersey', bump=.4); glove = mat('Gloves', '15110f', 'leather', .42, wear='6a5648', fab='fabric_leather_02', bump=1.1); plate = mat('Ceramic', '3b3f45', 'metal', .55, .35, wear='c6ccd4', dirt=.9, bump=1.2); web = mat('Webbing', '1d2024', 'cloth', .9, wear='5d636c', fab='denim_fabric', bump=1.2)
    gun = mat('Gun', '23262b', 'metal', .34, .9, wear='aab2bd', dirt=.6); steel = mat('Steel', '8d949e', 'metal', .25, .95, wear='ffffff', dirt=.6); hair = mat('Hair', '15100e', 'leather', .8, var=.25, dirt=.5); grey = mat('HairGrey', '4c4945', 'leather', .8, var=.2, dirt=.4); blue = mat('Lamp', '0b1a26', 'metal', .3, .2, emit=('49c7ff', 5.))
    p = shell(B, 'Trousers', lambda c, i: ank - .012 < c.z < waist + .03 and leg(B, i) > .3, lambda c, i: .009 + .024 * max(0, min(1, (bone['calf_l'][0].z + .05 - c.z) / .34)), 9, hems=8); finish(B, p, suit, .005, .3, trim=(suit, .004))
    for sx in (1, -1):  # pressed creases
        cr = []
        for k in range(14): z = ank + .04 + (waist - .16 - ank) * k / 13; x = sx * (bone['foot_l'][0].x + (bone['thigh_l'][0].x - bone['foot_l'][0].x) * k / 13); h = skin_tree(p).ray_cast(V3(x, -1, z), Y); cr.append(h[0] + V3(0, -.0005, 0)) if h[0] else None
        soft(B, tube('Crease', cr, .0028, 6), vestm)
    hs = shell(B, 'Socks', lambda c, i: ank - .04 < c.z < ank + .12 and leg(B, i) > .3, .0035, 1, hems=4); finish(B, hs, silk, .003, .2, .002, 0)
    sh1 = shell(B, 'Shirt', lambda c, i: waist - .02 < c.z < neck + .045 and abs(c.x) < sh + .02 and headw(B, i) < .75, .006, 3, hems=8, cover=True); finish(B, sh1, shirt, .004, .3, .003)
    vs = shell(B, 'Waistcoat', lambda c, i: waist - .05 < c.z < neck - .03 and abs(c.x) < sh - .012 and not (c.y < 0 and abs(c.x) < .012 + .32 * max(0, c.z - (waist + .2))), .0125, 3, hems=8, cover=False); finish(B, vs, vestm, .006, .3, .005, trim=(silk, .003))
    # the plate carrier he hides under the jacket, showing now that the jacket will not close
    lay = tree_of(B, [vs, sh1])
    f = lambda x, z, k=.0: (lambda h: h + V3(0, -.016 - k, 0))(min((q[0] for q in (t.ray_cast(V3(x, -1, z), Y) for t in lay) if q[0]), key=lambda q: q.y)); zc = waist + .235
    pts = [(-.088, .085), (-.06, .118), (.06, .118), (.088, .085), (.088, -.085), (.062, -.108), (-.062, -.108), (-.088, -.085)]; V = [f(x, zc + z, .004) for x, z in pts]; V2 = [q + V3(0, .02, 0) for q in V]; o = mesh('Plate', V + V2, [list(range(8))[::-1], list(range(8, 16))] + [[j, (j + 1) % 8, 8 + (j + 1) % 8, 8 + j] for j in range(8)]); outward(o, V3(0, V[0].y + .01, zc)); apply(o, 'BEVEL', width=.005, segments=3, limit_method='ANGLE', angle_limit=.6); sharp(rigid(B, o, 'spine_02', plate), 40)
    for z in (-.055, .0, .055): strap(B, [f(x, zc + z, .006) for x in (-.15, -.09, -.04, 0, .04, .09, .15)], .02, web, [vs], .018, .004, bone='spine_02')
    for k in range(3): c = f(-.05 + .05 * k, waist + .085, .008); rigid(B, box('Mag', c, (.034, .026, .085), bevel=.005), 'spine_01', web); rigid(B, box('MagCap', c + V3(0, -.002, .046), (.026, .02, .016), bevel=.003), 'spine_01', gun)
    jk = shell(B, 'Jacket', lambda c, i: abs(c.x) < wrist - .012 and headw(B, i) < .5 and (waist - .15 < c.z < neck + .015 or armw(B, i) > .35) and not (c.y < 0 and abs(c.x) < .05 + .05 * max(0, c.z - waist) + .22 * max(0, waist - .02 - c.z)), lambda c, i: .019 + .002 * armw(B, i) + .05 * max(0, min(.2, waist - c.z)), 12, hems=10, cover=False); finish(B, jk, suit, .007, .3, .012, trim=(silk, .0035))
    for s in 'lr':
        sg = 1 if s == 'l' else -1; h = skin_tree(jk).ray_cast(V3(sg * .115, -1, waist - .05), Y); rigid(B, box('Flap', h[0] + V3(0, -.004, 0), (.08, .009, .034), bevel=.003), 'pelvis', suit) if h[0] else None
        u0 = bone['upperarm_' + s][0]; strap(B, limb_ring(bone['lowerarm_' + s][0], bone['hand_' + s][0], .8, .09), .004, silk, [jk], .002, .002, True, reach=.06)
    tails = []
    lapels(B, [jk, vs, sh1], silk, waist + .06, neck + .0, .05, .066, .07)
    for a0, sg in ((0, 1), (0, -1)):  # shirt collar
        V = [V3(sg * .082 * math.cos(a) * 1., hd.y + .012 - .083 * math.sin(a), neck + .03 + dz + (.0 if a < 1.2 else -.018 * (a - 1.2) * (1 - k))) * 1 + V3(0, 0, 0) for k, dz in ((0, 0), (1, .038)) for a in [(-1.5 + 2.95 * j / 15) for j in range(16)]]; o = mesh('Collar', V, [[j, j + 1, 17 + j, 16 + j] for j in range(15)]); apply(o, 'SOLIDIFY', thickness=.005, offset=0); soft(B, o, shirt)
    kt = f(0, neck - .012, .004); rigid(B, blob('Knot', kt + V3(0, -.006, .006), (.0155, .011, .016), 3), 'spine_03', tie); q = [f(.012 * math.sin(t * 5), neck - .02 - .2 * t, .004 + .006 * t) for t in [k / 9 for k in range(10)]]; V = [c + X * w * sg for c, w in zip(q, [.012 + .016 * min(1, k / 7) for k in range(10)]) for sg in (-1, 1)]; o = mesh('Tie', V, [[k * 2, k * 2 + 1, k * 2 + 3, k * 2 + 2] for k in range(9)]); apply(o, 'SOLIDIFY', thickness=.006, offset=0); rigid(B, o, 'spine_03', tie)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; g = shell(B, 'Glove', lambda c, i, sg=sg: c.x * sg > wrist - .03 and armw(B, i) > .5, .0035, 1, cover=True, hems=4); finish(B, g, glove, .003, .14, .002, 0, trim=(glove, .003))
        cf = shell(B, 'Cuff', lambda c, i, sg=sg: wrist - .035 < c.x * sg < wrist + .004 and armw(B, i) > .5, .016, 2, cover=False, hems=6); finish(B, cf, shirt, .004, .2, .003, 1); rigid(B, blob('Link', V3(sg * (wrist - .012), -.045, bone['hand_' + s][0].z), (.007, .005, .007), 2, seg=10, rows=6), 'lowerarm_' + s, steel)
    shoes(B, mat('Oxford', '1a1210', 'leather', .2, wear='7c5138', dirt=.5), mat('Sole', '0c0a09', 'cloth', .7), .075, .006, .024)
    # a coil of speaker wire and one very small grenade
    cc = V3(.185, .03, waist - .03)
    for k in range(5): rigid(B, tube('Wire', [cc + V3(.006 * math.sin(a * 3 + k) + .012 * (k % 3), math.sin(a) * (.058 + .003 * k), math.cos(a) * (.066 - .003 * k) - .05) for a in [2 * math.pi * j / 26 for j in range(26)]], .0046, 6, True), 'pelvis', web)
    gr = V3(-.185, -.035, waist - .06); rigid(B, blob('Grenade', gr, (.026, .026, .034), 2.2), 'pelvis', plate); rigid(B, tube('GrenadeBand', [gr + V3(math.cos(a) * .027, math.sin(a) * .027, 0) for a in [2 * math.pi * j / 20 for j in range(20)]], .0042, 6, True), 'pelvis', blue); rigid(B, box('Spoon', gr + V3(-.01, 0, .044), (.02, .012, .022), bevel=.003), 'pelvis', steel); rigid(B, tube('Pin', [gr + V3(-.024, math.cos(a) * .012, .045 + math.sin(a) * .012) for a in [2 * math.pi * j / 14 for j in range(14)]], .0018, 5, True), 'pelvis', steel)
    sidearm(B, 'r', gun, mat('GunGrip', '121417', 'metal', .6, .3, wear='6c737d'))
    hairdo(B, c0, lambda d: d.z > .05 - .55 * max(0, d.y) and not (d.y < -.5 and d.z < .6) and not (abs(d.x) > .82 and d.y < 0 and d.z < .22), 330, lambda q, w: V3(.12 * (1 if q.x > .02 else -1), 1.3 if q.y < c0.y + .05 else .1, .1 - .9 * w if q.y < c0.y + .05 else -1.3), lambda d: .085 + .03 * max(0, d.z) - .03 * max(0, d.y), .0135, (hair, grey, .08), 9, .01, 6, .06)
    B.obj.name = 'Body'; B.scale = dict(hand_l=1.02, hand_r=1.02); return B


def silhouette():
    """The one who moves between shadows. Two katanas, no face, and a cloak that does not quite stop where the cloth does."""
    B = Body('light', dict(female=1, arm=-.002, fore=-.002, torso=0, leg=0, soft=3)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09)
    ey = [o for o in B.face if 'eye' in o.data.materials[0].name.lower() and not o.name.startswith('Eyebrow')][0]; ev = [ey.matrix_world @ v.co for v in ey.data.vertices]; ex = sum(abs(v.x) for v in ev) / len(ev); ez = sum(v.z for v in ev) / len(ev)
    for o in B.face: D.objects.remove(o)
    B.face = []
    cloth = mat('Shroud', '131218', 'cloth', .9, wear='4a4658', dirt=.5, fab='rough_linen', bump=1.4, scorch=(ank + .3, ank + .78, '8f6bff', 4., '1a1430')); wrapm = mat('Wraps', '1a1920', 'cloth', .92, wear='565268', dirt=.5, fab='rough_linen', bump=1.5); under = mat('Suit', '0d0d12', 'leather', .5, wear='3c3a4a', fab='fabric_leather_02', bump=1.); lac = mat('Lacquer', '101016', 'metal', .22, .35, wear='8d88a8', dirt=.5); cord = mat('Cord', '33266a', 'cloth', .7, wear='7d68c8', fab='cotton_jersey', bump=1.)
    steel = mat('Katana', 'aeb6c6', 'metal', .16, .95, wear='ffffff', dirt=.35); edge = mat('Hamon', 'f2f4ff', 'metal', .12, .9, emit=('b9a4ff', .6)); tsuka = mat('Tsuka', '17151d', 'cloth', .7, wear='6a6480', fab='rough_linen', bump=1.6); glow = mat('Eye', 'e9e2ff', 'metal', .3, 0., emit=('d8ccff', 9.)); bone_m = mat('Mask', 'd9d6de', 'metal', .38, .05, wear='ffffff', dirt=1.1, cracks=(26, .016, '8f6bff', 3., (V3(.05, -.12, ez + .03), .1)))
    sk = shell(B, 'Suit', lambda c, i: c.z < neck + .05 and headw(B, i) < .8 and abs(c.x) < wrist + .01 and c.z > ank - .05, .004, 2, hems=6); finish(B, sk, under, .003, .2, .002, 0)
    # split lacquer plates over the chest, hips, shins and forearms, laced with violet cord
    plates(B, 'Cuirass', lambda c, i: waist + .03 < c.z < neck - .05 and abs(c.x) < sh - .03, lambda c, i: .014 + .012 * (1 if c.y < 0 else .4), [V3(x, y, waist + .06 + .058 * k) for k in range(7) for x, y in ((-.09, -.15), (.09, -.15), (-.1, .13), (.1, .13))], lac, 5, gap=.005, thick=.01, bev=.003)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; a, b = bone['lowerarm_' + s][0], bone['hand_' + s][0]; plates(B, 'Bracer', lambda c, i, sg=sg: elbow + .05 < c.x * sg < wrist - .02 and armw(B, i) > .5 and c.z > a.z - .03, .013, [a.lerp(b, t) + V3(0, 0, .05) for t in (.3, .5, .7, .9)], lac, 3, gap=.005, thick=.008, bev=.0025)
        kn, ft = bone['calf_' + s][0], bone['foot_' + s][0]; plates(B, 'Greave', lambda c, i, sg=sg: c.x * sg > 0 and ank + .07 < c.z < kn.z + .06 and c.y < kn.y + .03 and leg(B, i) > .5, .014, [V3(kn.x, -.08, ank + .1 + .085 * k) for k in range(6)], lac, 3, gap=.005, thick=.009, bev=.003)
        for k in range(3): c = bone['upperarm_' + s][0] + V3(sg * (.0 + .034 * k), 0, .012 - .012 * k); lame(B, c, sg, .088 - .004 * k, .075, 'upperarm_' + s, lac, cord, 96, .014, .024, .003)
        for q in (.28, .42, .56, .7): strap(B, limb_ring(bone['thigh_' + s][0], kn, q, .105), .026, wrapm, [sk], .004, .004, True, reach=.05)
        shoes_done = None; bandage(B, s, .84, 1., wrapm, 3); hw = shell(B, 'HandWrap', lambda c, i, sg=sg: c.x * sg > wrist - .01 and armw(B, i) > .5, .0035, 1, cover=True, hems=4); finish(B, hw, under, .003, .14, .002, 0)
    shoes(B, under, mat('Sole', '2b2740', 'cloth', .8), .1, .006, .018)
    belt(B, girdle(B, waist + .02, .07, .012, [sk]), .075, .012, cord); belt(B, girdle(B, waist + .02, .03, .02, [sk]), .022, .008, lac)
    for nm, a0, a1, zb in (('TailL', -62, -6, .5), ('TailSL', 0, 74, .2), ('TailB', 80, 180 - 80, .16), ('TailSR', 106, 180, .2), ('TailR', 186, 242, .5)): skirt(B, nm, cloth, waist + .02, a0, a1, lambda q, zb=zb: ank + zb + .04 * math.sin(q * 17), .17, (.0, .22, .06, .28, .02), clear=.03, folds=16, wave=.02)
    cape(B, cloth, neck + .0, 8, 172, lambda q: ank + .42, (.1, .34, .0, .42, .12, .3, .04, .38), .19, .14, .08, 30, .006)
    roll(B, 'Scarf', ((.088, .075), (.118, .085), (.142, .05), (.15, .0), (.13, -.05), (.112, -.07)), .03, wrapm, neck + .0, 2.2, 1.2)
    for k, (x, L) in enumerate(((.05, .62), (.11, .46))): q = [V3(x + .05 * t + .02 * math.sin(t * 8 + k), .13 + .3 * t + .05 * math.sin(t * 5 + k), neck + .01 - L * .62 * t) for t in [j / 11 for j in range(12)]]; o = lock('ScarfTail', q, [V3(.3, 1, .6).normalized()] * 12, .046, .005); soft(B, o, cloth)
    # no face: a cracked white half mask under a hood, and two slits of light
    mk = shell(B, 'Mask', lambda c, i: headw(B, i) > .8 and c.y < hd.y - .035 and hd.z + .005 < c.z < ez + .07, .008, 6, cover=True, hems=10); finish(B, mk, bone_m, .005, .2, .005, 1, trim=(lac, .0025)); hdw = shell(B, 'Balaclava', lambda c, i: headw(B, i) > .5, .0045, 3, cover=True, hems=6); finish(B, hdw, under, .003, .2, .002, 1); mt = tree_of(B, [mk, hdw])
    for sx in (1, -1):
        rw = []
        for k in range(9): u = k / 8; x = sx * (ex - .021 + .046 * u); z = ez - .004 + .013 * u; h = min((t.ray_cast(V3(x, -1, z), Y) for t in mt if t.ray_cast(V3(x, -1, z), Y)[0]), key=lambda h: h[3]); rw.append(h[0] + h[1] * .0012)
        rigid(B, tube('Slit', rw, lambda q: .0058 * math.sin(math.pi * min(.97, max(.05, q))) ** .7, 8), 'Head', glow)
    cowl(B, 'Hood', hd + V3(0, .0, .085), cloth, (), .034, 58, .15, .035)
    for s in 'lr':
        g, U, L, N = held(B, s); P = lambda x, y, z=0.: g + U * x + L * y + N * z; bn = 'hand_' + s; cv = lambda y: .034 * (y / .8) ** 2
        rigid(B, tube('Tsuka', [P(0, -.17 + .25 * k / 9) for k in range(10)], lambda q: .0145 + .0012 * math.sin(q * 42), 12), bn, tsuka); rigid(B, tube('Kashira', [P(0, -.18), P(0, -.166)], .0165, 12), bn, steel); rigid(B, tube('Tsuba', [P(math.cos(a) * .036, .083, math.sin(a) * .036) for a in [2 * math.pi * k / 24 for k in range(24)]], .0052, 7, True), bn, lac); rigid(B, tube('Seppa', [P(0, .078), P(0, .088)], .032, 20), bn, lac); rigid(B, tube('Habaki', [P(0, .088), P(0, .118)], .0165, 10), bn, cord)
        low = [(0, .1 + .72 * k / 14, cv(.72 * k / 14)) for k in range(15)]; w = .0165; V = []; F = []
        for k, (_, y, z) in enumerate(low): ta = 1 if k < 13 else .78 if k == 13 else .1; V += [P(0, y, z - w), P(.0042 * ta, y, z + w * .2 * ta), P(0, y, z - w + 2 * w * ta), P(-.0042 * ta, y, z + w * .2 * ta)]
        for k in range(14): F += [[k * 4 + j, k * 4 + (j + 1) % 4, k * 4 + 4 + (j + 1) % 4, k * 4 + 4 + j] for j in range(4)]
        o = mesh('Blade', V, F + [[3, 2, 1, 0], [56, 57, 58, 59]]); outward(o, P(0, .46, cv(.36))); flat(rigid(B, o, bn, steel)); rigid(B, tube('Hamon', [P(0, y, z - w) for _, y, z in low], .0017, 5), bn, edge)
    B.obj.name = 'Body'; B.scale = {}; return B


def widow():
    """She runs the syndicate from a white leather throne: a dress made of diamonds, a black coat, and six crystal limbs folded behind her."""
    B = Body('light', dict(female=1, arm=-.006, fore=-.005, torso=-.002, leg=-.003, soft=5)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '241f22')
    silk = mat('Gown', 'dfe6f4', 'metal', .1, .75, wear='ffffff', dirt=.5, facet=((95, 1.15), (210, .5))); gem = mat('Diamond', 'eef4ff', 'metal', .06, .55, wear='ffffff', dirt=.1, var=.3, emit=('9fc4ff', .12)); coat = mat('Coat', '0c0b0f', 'cloth', .62, wear='3b3844', dirt=.35, fab='cotton_jersey', bump=.9); line = mat('Lining', '5e0f1c', 'cloth', .35, wear='b23a4c'); fur = mat('Collar', '111014', 'cloth', .95, var=.4, wear='4a4754', fab='rough_linen', bump=2.); glove = mat('Gloves', '0b0a0d', 'leather', .28, wear='4c4754', fab='fabric_leather_02', bump=.8)
    hair = mat('Hair', 'c9c5c3', 'cloth', .68, var=.22, wear='ffffff', dirt=.35); ruby = mat('Ruby', 'a30d1e', 'metal', .08, .4, emit=('ff1428', .7)); glass = mat('Limb', '0d0d13', 'metal', .1, .6, wear='c9d2ee', dirt=.3, facet=((38, .55),)); silver = mat('Silver', 'd5d9e0', 'metal', .16, 1., wear='ffffff', dirt=.5); pearl = mat('GunGrip', 'e9e4dc', 'metal', .28, .05, wear='ffffff', dirt=.6)
    gw = shell(B, 'Gown', lambda c, i: waist - .16 < c.z < neck + .035 and abs(c.x) < sh + .005 and headw(B, i) < .6, .006, 4, hems=10); finish(B, gw, silk, .004, .3, .003, trim=(silver, .0035)); lg = shell(B, 'Hose', lambda c, i: ank + .03 < c.z < waist - .06 and leg(B, i) > .3, .004, 2, hems=6); finish(B, lg, glove, .003, .2, .002, 0)
    jewels(B, 'Stones', gw, lambda c, n: True, 170, .0085, gem, 3)
    for nm, a0, a1 in (('SkirtL', -66, 88), ('SkirtR', 92, 246)):
        before = set(D.objects); skirt(B, nm, silk, waist + .0, a0, a1, lambda q: ank + .07 + .02 * math.sin(q * 11), .17, clear=.014, folds=26, wave=.016); k = [o for o in D.objects if o not in before and o.type == 'MESH'][0]; jewels(B, 'Stones', k, lambda c, n, k=k: n.dot(V3(c.x, c.y, 0)) > 0 and (c.z > waist - .3 or (c.z * 9173) % 1 < .55), 90, .0085, gem, 7)
    skirt(B, 'SkirtF', silk, waist + .0, -122, -58, lambda q: ank + .46 + .1 * abs(q - .5), .07, clear=.011, folds=14, wave=.01)
    jk = jacket(B, 'CoatBody', coat, line, waist, neck - .0, wrist, sh, lambda c: .085 + .05 * max(0, (c.z - waist) / .4), .02, .02)
    for nm, a0, a1 in (('CoatL', -34, 88), ('CoatR', 92, 214)): skirt(B, nm, coat, waist + .04, a0, a1, lambda q: ank + .05 + .03 * math.sin(q * 13), .27, clear=.036, folds=18, wave=.034)
    # a high collar of cut feathers, open at the throat
    for row, (r0, n, L) in enumerate(((.125, 30, .15), (.14, 34, .11))):
        for k in range(n): a = math.radians(-48 + 276 * k / (n - 1)); d = V3(math.cos(a), math.sin(a) * .9, 0); c = V3(0, hd.y + .02, neck - .005 - .02 * row) + d * r0; up = max(0, math.sin(a)); flat(soft(B, shard('Plume', c - d * .02 - Z * .02, c + d * (.05 + .03 * row) + Z * L * (.55 + .6 * up), .026, .006, tuple(d), .3), fur) or o)
    hg = B.bvh.ray_cast(V3(0, -1, neck - .115), Y)[0] + V3(0, -.02, 0)
    for sg in (1, -1): flat(rigid(B, shard('Hourglass', hg, hg + Z * .042 * sg, .042, .014, (0, -1, 0), .92), 'spine_03', ruby))
    rigid(B, tube('HourRing', [hg + V3(math.cos(a) * .034, .004, math.sin(a) * .05) for a in [2 * math.pi * k / 26 for k in range(26)]], .0032, 6, True), 'spine_03', silver)
    belt(B, girdle(B, waist + .0, .03, .008, [gw]), .026, .008, silver)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; g = shell(B, 'Glove', lambda c, i, sg=sg: c.x * sg > wrist - .05 and armw(B, i) > .5, .0032, 1, cover=True, hems=4); finish(B, g, glove, .003, .14, .002, 0); a, b = bone['ring_01_' + s]; d = (b - a).normalized(); u = d.orthogonal().normalized(); v = d.cross(u); rigid(B, tube('Ring', [a.lerp(b, .55) + (u * math.cos(q) + v * math.sin(q)) * .0108 for q in [2 * math.pi * k / 14 for k in range(14)]], .0026, 6, True), 'ring_01_' + s, silver)
    shoes(B, glove, mat('Sole', '5e0f1c', 'cloth', .5), .13, .004, .02)
    # six limbs of black diamond folded behind the shoulders
    for s in 'lr':
        sg = 1 if s == 'l' else -1
        for k, (up, out, dn) in enumerate(((.5, .36, .34), (.3, .46, .4), (.06, .44, .46))):
            a = B.bvh.ray_cast(V3(sg * .05, 1, neck - .1 - .085 * k), -Y)[0] + V3(0, .035, 0); m = a + V3(sg * out, .16 + .03 * k, up); e = m + V3(sg * .17, -.05 - .05 * k, -dn); q = a.lerp(m, .5) + V3(sg * .0, .05, .06)
            for n, (i0, i1, w) in enumerate(((a, q, .03), (q, m, .034), (m, e, .036))): flat(rigid(B, shard('SpiderLimb', i0 - (i1 - i0) * .05, i1, w, w * .8, (0, 1, .2), .22 if n < 2 else .14), 'spine_03', glass))
            for c in (q, m): flat(rigid(B, blob('Joint', c, (.02, .02, .02), 1.3, seg=8, rows=6), 'spine_03', ruby if c is m else silver))
    sidearm(B, 'r', silver, pearl, 0, .014)
    bun = hd + V3(0, .115, .14); hairdo(B, c0, lambda d: d.z > .05 - .6 * max(0, d.y) and not (d.y < -.52 and d.z < .58) and not (abs(d.x) > .84 and d.y < 0 and d.z < .2), 320, lambda q, w: (bun - q).normalized() * 1.6 + V3(0, 0, .25 * (1 - w)), lambda d: .1 + .05 * max(0, -d.y), .012, (hair,), 5, .012, 6, .08)
    for k in range(16): a = 2 * math.pi * k / 16; t0 = V3(math.cos(a), .25, math.sin(a)); rigid(B, tube('Bun', [bun + V3(math.cos(a + w * 2.6) * (.034 - .012 * w), .012 + .03 * math.sin(w * 3.1), math.sin(a + w * 2.6) * (.034 - .012 * w)) for w in [j / 9 for j in range(10)]], .0095, 6), 'Head', hair)
    for sg in (1, -1): a = bun + V3(sg * .075, .0, .06); flat(rigid(B, shard('Pin', bun - (a - bun) * .8, a + (a - bun) * .25, .008, .006, (0, 1, 0), .8), 'Head', silver)); flat(rigid(B, blob('PinGem', a + (a - bun) * .25, (.011, .011, .014), 1.3, seg=8, rows=6), 'Head', ruby))
    for sg in (1, -1): h = B.bvh.ray_cast(V3(sg * .3, hd.y + .004, hd.z + .045), V3(-sg, 0, 0))[0]; [flat(rigid(B, blob('Earring', h + V3(sg * .004, 0, -.014 * k), (.0055 + .001 * k,) * 2 + (.008,), 1.3, seg=8, rows=6), 'Head', gem)) for k in range(4)] if h else None
    B.obj.name = 'Body'; B.scale = {}; return B


def furline(B, name, c, dirs, n, L, w, material, bone=None, seed=5):
    """A strip of fur: many thin pointed tufts, each leaning its own way. c(t) and dirs(t) -> (out, along)."""
    import random
    r = random.Random(seed); bm = bmesh.new()
    for k in range(n):
        t = (k + r.random()) / n; p = c(t); o, u = dirs(t); d = (u + o * r.uniform(.15, .75) + V3(r.uniform(-.35, .35), r.uniform(-.35, .35), r.uniform(-.25, .25))).normalized(); sd = d.cross(o).normalized(); ln = L * r.uniform(.65, 1.25); ww = w * r.uniform(.7, 1.2); p = p + o * r.uniform(-.01, .012) + sd * r.uniform(-.01, .01)
        a = p - d * ln * .25; m = p + d * ln * .4 + o * ln * .1; e = p + d * ln; ring0 = [bm.verts.new(a + sd * ww * x + o * ww * .55 * y) for x, y in ((-.7, 0), (0, 1), (.7, 0), (0, -1))]; ring1 = [bm.verts.new(m + sd * ww * x + o * ww * .55 * y) for x, y in ((-1, 0), (0, 1), (1, 0), (0, -1))]; tp = bm.verts.new(e)
        for j in range(4): bm.faces.new([ring0[j], ring0[(j + 1) % 4], ring1[(j + 1) % 4], ring1[j]]); bm.faces.new([ring1[j], ring1[(j + 1) % 4], tp])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = D.meshes.new(name); bm.to_mesh(me); bm.free(); o = D.objects.new(name, me); bpy.context.collection.objects.link(o)
    if bone: return rigid(B, o, bone, material)
    return soft(B, o, material)


class Lay:
    """Several surfaces read as one: a ray finds whichever of them is outermost."""
    def __init__(self, trees): self.t = trees
    def ray_cast(self, o, d): h = [q for q in (t.ray_cast(o, d) for t in self.t) if q[0]]; return min(h, key=lambda q: q[3]) if h else (None, None, None, None)


def vex():
    """Cassian's associate, still in the habit she wore to the last job. Two butterfly knives and a mouthful of gum."""
    B = Body('dark', dict(female=1, arm=-.003, fore=-.002, torso=0, leg=.001, soft=3)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '1a1012')
    habit = mat('Habit', '121115', 'cloth', .82, wear='46424c', dirt=.5, fab='cotton_jersey', bump=1.1); line = mat('Lining', 'e0307f', 'cloth', .5, wear='ffa3cc', dirt=.3, fab='cotton_jersey', bump=.6); linen = mat('Linen', 'e9e5dd', 'cloth', .8, wear='ffffff', dirt=.7, fab='rough_linen', bump=.7); hose = mat('Trousers', '1b1a20', 'cloth', .7, wear='5b5866', dirt=.6, fab='denim_fabric', bump=1.1)
    hide = mat('Straps', '17130f', 'leather', .45, wear='7a6450', fab='fabric_leather_02', bump=1.1); glove = mat('Gloves', 'c92a70', 'leather', .5, wear='ff9cc7', dirt=.7, fab='fabric_leather_02', bump=1.); steel = mat('Steel', 'b9c0cc', 'metal', .18, .95, wear='ffffff', dirt=.5); chrome = mat('Chrome', '8d949e', 'metal', .22, 1., wear='ffffff', dirt=.7); bead = mat('Beads', '1a0d12', 'metal', .25, .1, wear='7a4458'); gum = mat('Gum', 'ff5fa8', 'metal', .14, 0., var=.06, dirt=0, emit=('ff3d94', .35)); hair = mat('Hair', 'ff6db0', 'cloth', .55, var=.25, wear='ffd0e6', dirt=.2); charm = mat('Charm', 'ff4f9c', 'metal', .1, .5, emit=('ff2f8a', 1.6))
    p = shell(B, 'Trousers', lambda c, i: ank + .05 < c.z < waist + .03 and leg(B, i) > .3, lambda c, i: .008 + .012 * max(0, min(1, (waist - .2 - c.z) / .3)), 5, hems=8); finish(B, p, hose, .005, .3, .004)
    tn = shell(B, 'Tunic', lambda c, i: waist - .06 < c.z < neck + .03 and abs(c.x) < wrist - .06 and headw(B, i) < .5, lambda c, i: .012 + .03 * max(0, min(1, (abs(c.x) - elbow + .05) / .16)), 7, hems=10, cover=True); drape(B, tn, 14, .03, lambda c: 1 if c.z > neck - .08 or c.z < waist + .03 else 0, bend=1.6, stiff=9); finish(B, tn, habit, .006, .3, .007, trim=(line, .004))
    for nm, a0, a1, zb in (('HabitF', -121, -59, .13), ('HabitL', -36, 88, .06), ('HabitR', 92, 216, .06)):
        for m, cl, dz in ((habit, .03, 0), (line, .019, .012)): skirt(B, nm, m, waist + .03, a0, a1, lambda q, zb=zb, dz=dz: ank + zb + dz + .03 * math.sin(q * 15), .16 if nm != 'HabitF' else .1, clear=cl, folds=20, wave=.024, thick=.005)
    bib = shell(B, 'Guimpe', lambda c, i: neck - .1 - .05 * (1 if c.y < 0 else 0) < c.z + .9 * max(0, abs(c.x) - .1) and c.z < neck + .07 and abs(c.x) < sh - .02 and headw(B, i) < .62, .024, 6, hems=12, cover=False); finish(B, bib, linen, .006, .3, .005, trim=(linen, .003))
    # the coif leaves only the face; the veil hangs off the crown
    cf = shell(B, 'Coif', lambda c, i: headw(B, i) > .45 and not (c.y < hd.y - .03 and ((c.x / .066) ** 2 + ((c.z - hd.z - .052) / .088) ** 2) < 1), .0125, 5, hems=14, cover=False); finish(B, cf, linen, .006, .25, .004, trim=(linen, .0035))
    cowl(B, 'Veil', hd + V3(0, .012, .1), habit, (), .03, 74, .12, .03); cape(B, habit, c0.z + .0, 22, 158, lambda q: waist + .05 + .05 * math.sin(q * 9), (.1, .0, .14, .05, .12), .095, .17, .075, 26, .005)
    fr = Lay(tree_of(B, [cf]))
    for k, (x0, x1, L) in enumerate(((.012, .058, .1), (.02, .07, .135), (.0, .045, .075), (-.008, -.05, .07), (-.016, -.062, .1))):  # a fringe nobody at the convent approved
        q = []
        for j in range(10):
            u = j / 9; x = x0 + (x1 - x0) * u ** .8; z = c0.z + .078 - L * u ** 1.5; h = [t.ray_cast(V3(x, -1, z), Y)[0] for t in (fr, B.bvh)]; h = [a for a in h if a]; q.append((min(h, key=lambda a: a.y) if h else V3(x, hd.y - .1, z)) + V3(0, -.006 - .004 * math.sin(u * 3.1), 0))
        rigid(B, tube('Fringe', smoothpath(q, 1), lambda t: .0085 * (1 - .75 * t ** 2), 7), 'Head', hair)
    mo = B.bvh.ray_cast(V3(.0, -1, hd.z + .012), Y)[0]; rigid(B, blob('Bubble', mo + V3(.002, -.026, .0), (.027, .027, .027), 2, seg=22, rows=16), 'Head', gum)
    belt(B, girdle(B, waist + .03, .05, .012, [tn]), .046, .01, hide); tr = Lay(tree_of(B, [tn, bib])); fb = lambda x, z, k: (tr.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.13, z)) + V3(0, -k, 0)
    ros = [fb(.085 * math.cos(a), neck - .1 - .17 * (1 - abs(math.cos(a))) ** .8, .008) for a in [math.pi * k / 30 for k in range(31)]]
    for k, c in enumerate(ros): rigid(B, blob('Bead', c, (.0068,) * 3 if k % 5 else (.01,) * 3, 2, seg=10, rows=7), 'spine_03', bead if k % 5 else chrome)
    cc = fb(0, neck - .315, .014)
    for sg in (1, -1):  # where the cross should be there is a butterfly
        for dz, r, a in ((.02, .062, 38), (-.014, .044, -34)): t = math.radians(a); flat(rigid(B, shard('Wing', cc + V3(sg * .003, 0, dz * .2), cc + V3(sg * r * math.cos(t), -.004, r * math.sin(t)), .038, .007, (0, -1, 0), .62), 'spine_02', charm))
    rigid(B, tube('CharmBody', [cc + Z * .026, cc - Z * .028], .0052, 8), 'spine_02', chrome)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; g = shell(B, 'Glove', lambda c, i, sg=sg: c.x * sg > wrist - .07 and armw(B, i) > .5 and B.sum(i, 'index_02', 'middle_02', 'ring_02', 'pinky_02', 'thumb_02', 'index_03', 'middle_03', 'ring_03', 'pinky_03', 'thumb_03') < .5 and c.x * sg < wrist + .115, .0042, 1, cover=False, hems=5); finish(B, g, glove, .003, .14, .002, 0, trim=(hide, .003)); strap(B, limb_ring(bone['lowerarm_' + s][0], bone['hand_' + s][0], .9, .08), .018, hide, [g], .003, .003, True, reach=.05)
        boot(B, s, hide, mat('Sole', '0e0c0d', 'cloth', .8), line, .2, 1.02, 7)
        kn = bone['calf_' + s][0]; strap(B, limb_ring(bone['thigh_' + s][0], kn, .5, .11), .03, hide, [p], .004, .005, True, reach=.06)
        g0, U, L, N = held(B, s); P = lambda x, y, z=0.: g0 + U * x + L * y + N * z; bn = 'hand_' + s; R = Matrix((U, L, N)).transposed()
        for dx in (.0, .021):  # a balisong, one handle in the fist and the other folded beside it
            hl = box('Handle', P(dx * .7, .0 + dx * .4, dx), (.015, .165, .019), R, .004); rigid(B, hl, bn, chrome); [rigid(B, tube('Hole', [P(dx * .6 - .0066, -.055 + .027 * k, dx), P(dx * .6 + .0066, -.055 + .027 * k, dx)], .0042, 8), bn, B.black) for k in range(5)]
        rigid(B, tube('Pivot', [P(-.008, .078, .004), P(.016, .078, .004)], .0055, 10), bn, steel); flat(rigid(B, blade('Blade', [(-.019, .07), (.019, .07), (.024, .13), (.021, .26), (.01, .33), (-.008, .385), (-.019, .28)], P(0, 0, .004), N, L, U, .009, .005), bn, steel))
    B.obj.name = 'Body'; B.scale = {}; return B


def gunner():
    """The weaponsmith. He built the rifle himself, nobody else can lift it, and he names every round."""
    B = Body('light', dict(arm=.032, fore=.03, torso=.05, leg=.024, soft=4)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '5b3a22'); add_hair(B, 'Hair_Beard', '6e4020')
    parka = mat('Parka', '3d4430', 'cloth', .88, wear='8b9270', dirt=.9, dust=.3, fab='denim_fabric', bump=1.4); line = mat('Lining', 'd9661c', 'cloth', .7, wear='ffb070', dirt=.5, fab='cotton_jersey', bump=.7); fur = mat('Fur', 'a98c66', 'cloth', .95, var=.45, wear='e6d3b0', fab='rough_linen', bump=2.2); knit = mat('Jumper', '5a5148', 'cloth', .95, wear='a39684', dirt=.6, fab='rough_linen', bump=2.); pants = mat('Trousers', '4b4f52', 'cloth', .9, wear='9aa0a3', dirt=1., dust=.4, fab='denim_fabric', bump=1.4)
    hide = mat('Hide', '3a2617', 'leather', .6, wear='a37a50', dirt=.8, fab='fabric_leather_02', bump=1.3); gun = mat('Gun', '2a2e32', 'metal', .42, .9, wear='b4bbc4', dirt=.9, bump=1.1); paint = mat('GunPaint', '4a5138', 'paint', .6, .2, wear='a9adb0', dirt=1.); tape = mat('Tape', 'e2611a', 'cloth', .75, wear='ffb47a', dirt=.8); brass = mat('Brass', 'c9963a', 'metal', .28, 1., wear='ffe2a0', dirt=.7); tip = mat('Tip', 'a4512a', 'metal', .35, .9, wear='e8a070'); rubber = mat('Rubber', '141414', 'cloth', .8); lens = mat('Lens', '3a1804', 'metal', .06, .2, emit=('ff8a2a', 1.3)); steel = mat('Steel', '8d949e', 'metal', .3, .95, wear='ffffff', dirt=.7)
    p = shell(B, 'Trousers', lambda c, i: ank + .03 < c.z < waist + .03 and leg(B, i) > .3, lambda c, i: .016 + .02 * max(0, min(1, (bone['calf_l'][0].z + .12 - c.z) / .3)), 6, hems=8); finish(B, p, pants, .006, .3, .005)
    jm = shell(B, 'Jumper', lambda c, i: waist - .04 < c.z < neck + .05 and abs(c.x) < sh + .02 and headw(B, i) < .6, .01, 4, hems=8, cover=True); finish(B, jm, knit, .006, .22, .004)
    for s in 'lr':
        kn = bone['calf_' + s][0]; plates(B, 'KneePad', lambda c, i, sg=(1 if s == 'l' else -1): c.x * sg > 0 and kn.z - .07 < c.z < kn.z + .075 and c.y < kn.y - .01 and leg(B, i) > .5, .034, [V3(kn.x, -.1, kn.z + z) for z in (-.04, .04)], rubber, 3, gap=.006, thick=.012, bev=.004)
    jk = jacket(B, 'Parka', parka, line, waist, neck - .005, wrist, sh, lambda c: .075 + .03 * max(0, (c.z - waist) / .4), .034, .026)
    for nm, a0, a1 in (('ParkaL', -56, 88), ('ParkaR', 92, 236)): skirt(B, nm, parka, waist + .05, a0, a1, lambda q: waist - .3 + .015 * math.sin(q * 15), .07, clear=.05, folds=14, wave=.018, thick=.012)
    for a0, a1 in ((-56, 88), (92, 236)):  # fur along the hem
        an = lambda t, a0=a0, a1=a1: math.radians(a0 + (a1 - a0) * t); dd = lambda t: V3(math.cos(an(t)), math.sin(an(t)), 0)
        def hc(t): d = dd(t); h = B.bvh.ray_cast(V3(0, 0, waist + .02) + d * .6, -d)[0]; return d * ((V3(h.x, h.y, 0).length if h else .18) + .118) + V3(0, .018, waist - .295)
        furline(B, 'HemFur', hc, lambda t: (dd(t), -Z), 150, .06, .011, fur, seed=int(a0) + 90)
    for s in 'lr': c = B.bvh.ray_cast(V3((.5 if s == 'l' else -.5), 0, waist - .34), V3(-1 if s == 'l' else 1, 0, 0))[0]; sg = 1 if s == 'l' else -1; rigid(B, box('Cargo', c + V3(sg * .032, -.01, 0), (.034, .13, .15), bevel=.012), 'thigh_' + s, pants); rigid(B, box('CargoFlap', c + V3(sg * .036, -.01, .062), (.036, .138, .05), bevel=.01), 'thigh_' + s, hide)
    hd_ = lambda t: (lambda a: V3(math.cos(a), math.sin(a) * .92, 0))(math.radians(-60 + 300 * t))
    for row, (r0, dz, up0) in enumerate(((.14, .02, 1.), (.165, .0, .5), (.18, -.035, -.15), (.17, -.06, -.7))):  # the hood lies open round his neck
        furline(B, 'HoodFur', lambda t: V3(0, hd.y + .03, neck + dz + .05 * max(0, hd_(t).y)) + hd_(t) * (r0 + .03 * max(0, hd_(t).y)), lambda t: (hd_(t), (hd_(t) * .7 + Z * up0).normalized()), 130, .085, .015, fur, seed=row)
    lay = Lay(tree_of(B, [jk, jm])); f = lambda x, z, k: (lay.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.2, z)) + V3(0, -k, 0); bk = lambda x, z, k: (lay.ray_cast(V3(x, 1, z), -Y)[0] or V3(x, .2, z)) + V3(0, k, 0)
    # a bandolier of rounds as long as a hand
    path = [f(-.16 + .32 * t, neck - .05 - (neck - waist - .1) * t, .012) for t in [k / 11 for k in range(12)]]; strap(B, path, .07, hide, [jk, jm], .01, .008, bone='spine_02', reach=.2)
    for k in range(9):
        t = (k + .7) / 10; i = int(t * 11); c = path[i].lerp(path[min(11, i + 1)], t * 11 - i) + V3(0, -.021, 0); d = (V3(.55, 0, .62)).normalized(); b0 = 'spine_03' if t < .45 else 'spine_02'
        rigid(B, tube('Case', [c - d * .062, c - d * .058, c + d * .018, c + d * .03], lambda q: .0135 if q < .8 else .0098, 12), b0, brass); rigid(B, tube('Bullet', [c + d * .029, c + d * .05, c + d * .07], lambda q: .0094 * (1 - .8 * q ** 2), 10), b0, tip)
    belt(B, girdle(B, waist + .02, .07, .02, [jm, jk]), .062, .014, hide); rigid(B, box('Plate', f(0, waist + .025, .03), (.085, .014, .066), bevel=.008), 'pelvis', steel); rigid(B, box('PlateIn', f(0, waist + .025, .039), (.05, .008, .036), bevel=.005), 'pelvis', brass)
    for x in (.125, .195, -.15): rigid(B, box('Pouch', f(x, waist - .02, .036), (.062, .046, .1), bevel=.012), 'pelvis', hide); rigid(B, box('PouchFlap', f(x, waist + .024, .04), (.067, .052, .034), bevel=.01), 'pelvis', parka)
    # his workshop, on his back
    c = bk(0, neck - .19, .09); rigid(B, box('Crate', c, (.33, .17, .36), bevel=.018), 'spine_03', paint); rigid(B, box('Lid', c + Z * .175, (.345, .185, .04), bevel=.012), 'spine_03', gun); rigid(B, tube('Roll', [c + V3(x, .0, -.235) for x in (-.2, -.19, .19, .2)], lambda q: .066, 18), 'spine_03', hide)
    for x in (-.1, .1): rigid(B, box('Latch', c + V3(x, .09, .13), (.035, .014, .07), bevel=.004), 'spine_03', steel); rigid(B, box('CrateTape', c + V3(x, .0, 0), (.03, .176, .366), bevel=.006), 'spine_03', tape)
    for k in range(4): a = c + V3(-.12 + .08 * k, -.01, .2); rigid(B, tube('Shell', [a, a + Z * .1], .024, 14), 'spine_03', brass); rigid(B, tube('ShellTip', [a + Z * .1, a + Z * .15, a + Z * .19], lambda q: .0225 * (1 - .85 * q ** 2), 12), 'spine_03', tip)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; strap(B, [f(sg * .125, neck - .04 - .05 * k, .008) for k in range(6)], .04, hide, [jk], .01, .008, bone='spine_03', reach=.2)
        g = shell(B, 'Mitt', lambda c, i, sg=sg: c.x * sg > wrist - .05 and armw(B, i) > .5, .009, 2, cover=True, hems=5); finish(B, g, hide, .004, .16, .003, 0)
        w = bone['hand_' + s][0]; cd = lambda t: V3(0, math.cos(6.2832 * t), math.sin(6.2832 * t)); furline(B, 'CuffFur', lambda t, sg=sg, w=w: V3(sg * (wrist - .03), w.y, w.z) + cd(t) * .055, lambda t, sg=sg: (cd(t), V3(sg, 0, 0)), 110, .05, .01, fur, 'lowerarm_' + s, 9)
        boot(B, s, hide, rubber, fur, .2, 1.22, 6, cap=steel)
    # the hat, the flaps, the goggles pushed up
    sharp(rigid(B, blob('Hat', c0 + V3(0, .008, .075), (.106, .122, .076), 2.5, seg=30, rows=14), 'Head', hide), 60)
    hh = lambda t: V3(math.cos(6.2832 * t) * .9, math.sin(6.2832 * t), 0)
    for row in range(3): furline(B, 'HatFur', lambda t: c0 + V3(0, .006, .04 + .022 * row) + hh(t) * .109, lambda t: (hh(t), Z), 110, .055, .012, fur, 'Head', 20 + row)
    for sg in (1, -1):
        for row in range(5): furline(B, 'Flap', lambda t, sg=sg: c0 + V3(sg * (.094 + .004 * row), -.05 + .1 * t, .045 - .03 * row), lambda t, sg=sg: (X * sg, -Z), 26, .055, .013, fur, 'Head', 30 + row)
        q = c0 + V3(sg * .042, -.128, .094); rigid(B, tube('Goggle', [q + V3(0, .03, -.006), q], .034, 20), 'Head', gun); rigid(B, blob('Lens', q + V3(0, -.001, 0), (.028, .008, .028), 2, seg=18, rows=8), 'Head', lens)
    rigid(B, tube('GoggleStrap', [c0 + V3(math.cos(a) * .115, .008 + math.sin(a) * .13, .09) for a in [2 * math.pi * k / 30 for k in range(30)]], .009, 6, True), 'Head', rubber)
    # the rifle
    g0, U, L, N = aimed(B, 'r'); P = lambda x, y, z: g0 + U * x + L * y + N * z; bn = 'hand_r'; R = Matrix((U, L, N)).transposed(); bx = lambda n, c, d, m, bv=.005: rigid(B, box(n, P(*c), d, R, bv), bn, m); tb = lambda n, pts, r, m, seg=16: rigid(B, tube(n, [P(*q) for q in pts], r, seg), bn, m)
    bx('Grip', (0, -.004, -.0), (.032, .05, .12), rubber, .01); bx('Receiver', (0, .12, .088), (.056, .44, .078), paint, .01); bx('ReceiverTop', (0, .12, .134), (.044, .42, .02), gun, .004); bx('MagWell', (0, .17, .04), (.05, .12, .05), gun, .006); bx('Magazine', (0, .178, -.04), (.044, .1, .15), gun, .008); bx('MagTape', (0, .178, -.06), (.047, .104, .03), tape, .004)
    bx('Stock', (0, -.2, .084), (.04, .24, .042), gun, .008); bx('Butt', (0, -.335, .06), (.046, .05, .15), paint, .01); bx('Pad', (0, -.366, .06), (.048, .022, .156), rubber, .008); bx('Cheek', (0, -.21, .122), (.044, .15, .03), rubber, .01)
    tb('Shroud', [(0, .33, .094), (0, .345, .094), (0, .53, .094), (0, .545, .094)], lambda q: .034, paint); [bx('Vent', (sx * .033, .38 + .05 * k, .094), (.006, .03, .014), B.black, .002) for k in range(3) for sx in (1, -1)]; tb('Barrel', [(0, .54, .094), (0, .7, .094), (0, .85, .094)], lambda q: .02 - .004 * q, gun); tb('BarrelTape', [(0, .62, .094), (0, .66, .094)], .0215, tape)
    bx('Brake', (0, .88, .094), (.066, .13, .05), gun, .01); [bx('BrakeSlot', (sx * .033, 0.845 + .035 * k, .094), (.008, .018, .03), B.black, .002) for k in range(3) for sx in (1, -1)]; tb('Bore', [(0, .942, .094), (0, .95, .094)], .0125, B.black)
    tb('Scope', [(0, -.01, .192), (0, .05, .192), (0, .07, .192), (0, .2, .192), (0, .22, .192), (0, .3, .192)], lambda q: .025 if q < .2 else .017 if q < .7 else .03, gun); rigid(B, blob('ScopeLens', P(0, .302, .192), (.026, .005, .026), 2, seg=16, rows=8), bn, lens); [bx('Mount', (0, y, .162), (.03, .025, .04), gun, .004) for y in (.07, .2)]; tb('Turret', [(0, .135, .2), (0, .135, .225)], .012, steel, 12)
    for sx in (1, -1): tb('Bipod', [(sx * .03, .55, .06), (sx * .038, .36, .035)], .0085, steel, 8); tb('Foot', [(sx * .038, .37, .035), (sx * .038, .345, .034)], .013, rubber, 8)
    tb('Bolt', [(-.028, .02, .1), (-.07, .01, .085)], .008, steel, 8); rigid(B, blob('BoltKnob', P(-.076, .008, .083), (.015,) * 3, 2, seg=12, rows=8), bn, steel); [bx('Tally', (.0285, .02 + .016 * k, .09), (.002, .005, .03), tape, .0005) for k in range(7)]
    B.obj.name = 'Body'; B.scale = dict(hand_l=1.08, hand_r=1.08); return B


def echo():
    """A tracker who lives so far off the map that nobody is sure she is alive. Wire, a hooked blade, and no noise."""
    B = Body('light', dict(female=1, arm=.004, fore=.002, torso=.0, leg=.004, soft=1)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '1b110c')
    canvas = mat('Canvas', '4a4a34', 'cloth', .9, wear='97946c', dirt=1., dust=.4, fab='denim_fabric', bump=1.4); shawl = mat('Shawl', '8a4a24', 'cloth', .95, var=.35, wear='d99a5c', dirt=1., dust=.4, fab='rough_linen', bump=2.2); wrapm = mat('Wraps', 'b8a67e', 'cloth', .95, wear='e8dcb8', dirt=1.1, dust=.5, fab='rough_linen', bump=1.8); top = mat('Top', '23241f', 'cloth', .9, wear='63645a', dirt=.7, fab='cotton_jersey', bump=1.1)
    hide = mat('Hide', '3b2414', 'leather', .6, wear='a87a4a', dirt=.9, fab='fabric_leather_02', bump=1.3); iron = mat('Iron', '2b2d2e', 'metal', .45, .9, wear='a9b0b4', dirt=1.); steel = mat('Steel', '9aa4a8', 'metal', .22, .95, wear='ffffff', dirt=.7); wire = mat('Wire', '0c2420', 'metal', .3, .6, emit=('35f0c4', 3.4)); bone_m = mat('Bone', 'd8ccb0', 'metal', .5, .0, wear='ffffff', dirt=1.2); hair = mat('Hair', '0d0807', 'leather', .85, var=.25, wear='1e120d', dirt=.1); paint = mat('Paint', '0e3a33', 'paint', .8, emit=('1fbf9c', .5))
    tp = shell(B, 'Top', lambda c, i: waist - .03 < c.z < neck - .035 and abs(c.x) < sh - .03 and headw(B, i) < .4, .006, 3, hems=8); finish(B, tp, top, .005, .25, .004, trim=(top, .004))
    p = shell(B, 'Trousers', lambda c, i: ank + .1 < c.z < waist + .03 and leg(B, i) > .3, lambda c, i: .014 + .04 * max(0, min(1, (c.z - bone['calf_l'][0].z + .12) / .16)) * max(0, min(1, (waist - .05 - c.z) / .2)), 6, hems=8); drape(B, p, 14, .03, lambda c: 1 if c.z > waist - .05 or c.z < ank + .16 else 0, bend=1.4, stiff=9); finish(B, p, canvas, .006, .3, .006)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; kn, ft = bone['calf_' + s][0], bone['foot_' + s][0]
        for q in (.34, .44, .54, .64): strap(B, limb_ring(kn, ft, q + .02 * math.sin(q * 40 + sg), .1), .04, wrapm, [p], .004, .004, True, reach=.06)
        bandage(B, s, .2, .98, wrapm, 8); hw = shell(B, 'HandWrap', lambda c, i, sg=sg: c.x * sg > wrist - .01 and armw(B, i) > .5 and B.sum(i, 'index', 'middle', 'ring', 'pinky', 'thumb') < .5, .004, 1, cover=False, hems=4); finish(B, hw, wrapm, .003, .14, .002, 0)
        strap(B, limb_ring(bone['thigh_' + s][0], kn, .42, .11), .034, hide, [p], .005, .006, True, reach=.06); strap(B, limb_ring(bone['upperarm_' + s][0], bone['lowerarm_' + s][0], .55, .08), .02, paint, (), .001, .0015, True, reach=.06)
    for s in 'lr': boot(B, s, hide, mat('Sole', '17110c', 'cloth', .85), wrapm, .13, .98, 5)
    sk = lambda nm, a0, a1, zb, g: skirt(B, nm, shawl, waist + .03, a0, a1, lambda q: zb + .03 * math.sin(q * 11), g, (.0, .16, .04, .22, .02, .12), clear=.026, folds=18, wave=.018)
    sk('ClothF', -118, -66, ank + .46, .1); sk('ClothB', 62, 128, ank + .3, .14)
    belt(B, girdle(B, waist + .02, .07, .014, [tp, p]), .06, .013, hide); twist(B, girdle(B, waist + .064, .03, .01, [tp]), .0055, wire, 46, 2)
    lay = Lay(tree_of(B, [tp, p])); f = lambda x, z, k: (lay.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.14, z)) + V3(0, -k, 0)
    for x in (-.13, .1, .165): rigid(B, box('Pouch', f(x, waist - .02, .028), (.056, .036, .08), bevel=.01), 'pelvis', hide); rigid(B, box('Flap', f(x, waist + .016, .032), (.06, .04, .026), bevel=.008), 'pelvis', canvas)
    strap(B, [f(-.13 + .27 * t, neck - .05 - (neck - waist - .09) * t, .006) for t in [k / 11 for k in range(12)]], .045, hide, [tp], .006, .007, bone='spine_02', reach=.2)
    for k in range(4):  # wire stakes across the chest
        t = .2 + .17 * k; c = f(-.13 + .27 * t, neck - .05 - (neck - waist - .09) * t, .024); d = V3(.5, 0, .7).normalized(); rigid(B, shard('Stake', c + d * .06, c - d * .075, .009, .009, (1, 0, 0), .2), 'spine_02', iron); rigid(B, tube('StakeWire', [c + d * .012, c + d * .034], .0115, 9), 'spine_02', wire)
    # the shawl: round the neck, off one shoulder, and ragged behind
    roll(B, 'Scarf', ((.084, .07), (.122, .09), (.155, .05), (.168, -.01), (.15, -.07), (.126, -.1)), .045, shawl, neck + .0, 1.4, 1.4); cape(B, shawl, neck - .02, 20, 158, lambda q: waist - .12 - .3 * q, (.1, .28, .02, .34, .08, .26, .0), .19, .13, .085, 30, .006)
    for s, n in (('l', 3),):
        for k in range(n): c = bone['upperarm_' + s][0] + V3(.0 + .032 * k, 0, .012 - .012 * k); lame(B, c, 1, .092 - .004 * k, .075, 'upperarm_' + s, hide, bone_m, 92, .014, .024, .0035)
    for k in range(7): a = -.9 + .3 * k; c = V3(.155 * math.sin(a), -.0 - .165 * math.cos(a) * .95, neck - .075 - .035 * math.cos(a)); rigid(B, shard('Tooth', c + Z * .012, c - Z * (.045 + .012 * math.cos(a)), .0085, .0085, (1, 0, 0), .2), 'spine_03', bone_m)
    # two stripes of paint under each eye
    for sx in (1, -1):
        for k in range(2): soft(B, tube('Mark', [(lambda h: h[0] + h[1] * .0006)(B.bvh.ray_cast(V3(sx * (.022 + .034 * t), -1, hd.z + .058 - .014 * k - .008 * t), Y)) for t in [j / 7 for j in range(8)]], lambda q: .0034 * math.sin(math.pi * min(.96, max(.06, q))) ** .6, 7), paint)
    # hair pulled tight, then one rope of it bound with wire
    hairdo(B, c0, lambda d: d.z > .02 - .5 * max(0, d.y) and not (d.y < -.62 and d.z < .56) and not (abs(d.x) > .86 and d.y < .1 and d.z < .2), 420, lambda q, w: V3(-q.x * 3.2 * w, 1.5, .25 - .5 * w), lambda d: .11, .0125, (hair,), 5, .007, 7, .05)
    kn = c0 + V3(0, .125, .035); rigid(B, blob('Knot', kn, (.032, .03, .032), 2, seg=16, rows=10), 'Head', hair); br = smoothpath([kn + V3(0, .02, 0), kn + V3(.01, .055, -.06), kn + V3(.03, .07, -.17), kn + V3(.05, .085, -.3), kn + V3(.055, .1, -.42), kn + V3(.06, .1, -.5)], 2)
    for j in range(3): rigid(B, tube('Braid', [c + V3(math.cos(k * .62 + j * 2.094) * .0125, math.sin(k * .62 + j * 2.094) * .0125, 0) * (1 - .55 * k / len(br)) for k, c in enumerate(br)], lambda q: .0125 * (1 - .55 * q), 7), 'neck_01', hair)
    for k in range(4, len(br) - 1, 5): rigid(B, tube('Bind', [br[k], br[k].lerp(br[k + 1], .5)], .021 * (1 - .5 * k / len(br)), 10), 'neck_01', wire if k % 2 else bone_m)
    # the reel on her left forearm
    e, w = bone['lowerarm_l'][0], bone['hand_l'][0]; c = e.lerp(w, .55) + V3(0, -.012, .062); rigid(B, box('ReelBase', c - Z * .018, (.15, .062, .016), bevel=.006), 'lowerarm_l', iron)
    rigid(B, tube('Drum', [c + V3(0, -.03, .014), c + V3(0, .03, .014)], .03, 20), 'lowerarm_l', wire); [rigid(B, tube('Cheek', [c + V3(0, y - .004, .014), c + V3(0, y + .004, .014)], .043, 24), 'lowerarm_l', iron) for y in (-.034, .034)]; rigid(B, tube('Crank', [c + V3(0, -.04, .014), c + V3(0, -.05, .014), c + V3(.03, -.054, .03)], .005, 8), 'lowerarm_l', steel); rigid(B, tube('Nozzle', [c + V3(.05, 0, .004), c + V3(.1, 0, .0)], .0115, 12), 'lowerarm_l', steel); rigid(B, tube('Line', [c + V3(.02, 0, .04), c + V3(.06, 0, .004)], .003, 6), 'lowerarm_l', wire)
    for a in (0, 2.09, 4.19): q = c + V3(.1, 0, 0); d = V3(0, math.cos(a), math.sin(a)); rigid(B, tube('Hook', [q, q + X * .025 + d * .012, q + X * .03 + d * .028, q + X * .012 + d * .036], lambda t: .0042 * (1 - .7 * t), 7), 'lowerarm_l', steel)
    # the blade: a long hook, sharpened on the inside
    g0, U, L, N = held(B, 'r'); P = lambda x, y, z=0.: g0 + U * x + L * y + N * z; rigid(B, tube('Haft', [P(0, -.1 + .2 * k / 9, .006 * math.sin(k * .8)) for k in range(10)], lambda q: .0155 + .002 * math.sin(q * 30), 12), 'hand_r', hide); rigid(B, tube('Pommel', [P(0, -.115), P(0, -.098)], .019, 12), 'hand_r', bone_m); rigid(B, tube('Collar', [P(0, .088), P(0, .112)], .019, 12), 'hand_r', iron)
    flat(rigid(B, blade('Blade', [(-.02, .1), (.014, .1), (.012, .24), (.03, .36), (.075, .46), (.15, .53), (.075, .535), (.01, .49), (-.03, .4), (-.045, .27), (-.034, .16)], P(0, 0), N, L, U, .013, .006), 'hand_r', steel)); rigid(B, tube('BladeWire', [P(0, .12 + .014 * k, 0) + N * (.024 * math.cos(k * 1.6) - .006) + U * .01 * math.sin(k * 1.6) for k in range(12)], .0026, 5), 'hand_r', wire)
    B.obj.name = 'Body'; B.scale = {}; return B


def marcus():
    """The man who taught Cassian everything, ten years dead. Plain black fatigues, a coat he never bothers to put on, and one worn knife."""
    B = Body('light', dict(arm=.008, fore=.008, torso=.012, leg=.008, soft=2)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '6f6c68', ('c8d6e0', .5)); add_hair(B, 'Hair_Buzzed', '77746f'); add_hair(B, 'Hair_Beard', '8a8680')
    fat = mat('Fatigues', '17181a', 'cloth', .86, wear='55595e', dirt=.9, dust=.3, fab='denim_fabric', bump=1.5); coat = mat('Coat', '202328', 'cloth', .82, wear='626871', dirt=.9, dust=.4, fab='denim_fabric', bump=1.2); line = mat('Lining', '5c1216', 'cloth', .6, wear='b24a4a', dirt=.5, fab='cotton_jersey', bump=.7); web = mat('Webbing', '2a2c2c', 'cloth', .9, wear='74787a', dirt=.9, fab='denim_fabric', bump=1.4); plate = mat('Plate', '26282b', 'metal', .6, .2, wear='8f959c', dirt=1.1, bump=1.3); hide = mat('Hide', '1d1613', 'leather', .5, wear='7d6350', dirt=.9, fab='fabric_leather_02', bump=1.2)
    steel = mat('Steel', '7f868c', 'metal', .36, .95, wear='f2f4f6', dirt=1.1, bump=1.4); grip = mat('Grip', '3a2618', 'leather', .7, wear='a07a54', dirt=1., fab='fabric_leather_02', bump=1.6); scar = mat('Scar', 'b06a60', 'skin', .45, var=.15); silver = mat('Silver', 'a8adb3', 'metal', .25, 1., wear='ffffff', dirt=.8); red = mat('Ribbon', '8c1a1e', 'cloth', .8, wear='d86a62', dirt=.6)
    p = shell(B, 'Trousers', lambda c, i: ank + .05 < c.z < waist + .03 and leg(B, i) > .3, lambda c, i: .014 + .02 * max(0, min(1, (bone['calf_l'][0].z + .12 - c.z) / .3)), 6, hems=8); finish(B, p, fat, .006, .3, .005)
    sh1 = shell(B, 'Shirt', lambda c, i: waist - .03 < c.z < neck + .035 and abs(c.x) < elbow - .03 and headw(B, i) < .6, lambda c, i: .012 + .008 * armw(B, i), 4, hems=8); drape(B, sh1, 14, .025, lambda c: 1 if c.z > neck - .04 or c.z < waist + .02 or abs(c.x) > elbow - .09 else 0, bend=1.6, stiff=10); finish(B, sh1, fat, .006, .28, .006, trim=(fat, .005))
    for s in 'lr':
        sg = 1 if s == 'l' else -1; a, b = bone['upperarm_' + s][0], bone['lowerarm_' + s][0]
        for k, q in enumerate((.8, .88)): strap(B, limb_ring(a, b, q, .1), .046, fat, [sh1], .007 + .004 * k, .009, True, reach=.07)  # sleeves rolled twice
        g = shell(B, 'Glove', lambda c, i, sg=sg: c.x * sg > wrist - .05 and armw(B, i) > .5 and B.sum(i, 'index_02', 'middle_02', 'ring_02', 'pinky_02', 'thumb_02', 'index_03', 'middle_03', 'ring_03', 'pinky_03', 'thumb_03') < .5, .0048, 1, cover=False, hems=5); finish(B, g, hide, .0035, .14, .002, 0, trim=(hide, .003)); strap(B, limb_ring(b, bone['hand_' + s][0], .93, .07), .024, web, [g], .003, .004, True, reach=.05)
        kn = bone['calf_' + s][0]; plates(B, 'KneePad', lambda c, i, sg=sg: c.x * sg > 0 and kn.z - .075 < c.z < kn.z + .08 and c.y < kn.y - .01 and leg(B, i) > .5, .03, [V3(kn.x, -.1, kn.z + z) for z in (-.045, .045)], plate, 3, gap=.006, thick=.012, bev=.004)
        boot(B, s, hide, mat('Sole', '0e0c0b', 'cloth', .8), web, .2, 1.1, 8)
    lay = Lay(tree_of(B, [sh1, p])); f = lambda x, z, k: (lay.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.18, z)) + V3(0, -k, 0)
    plates(B, 'Carrier', lambda c, i: waist + .07 < c.z < neck - .06 and abs(c.x) < sh - .05, .024, [V3(x, y, z) for z in (waist + .14, waist + .29) for x, y in ((0, -.2), (0, .18))], plate, 7, gap=.008, thick=.018, bev=.006)
    ca = Lay(tree_of(B, [o for o in D.objects if o.name.startswith('Carrier')] + [sh1])); fc = lambda x, z, k: (ca.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.19, z)) + V3(0, -k, 0)
    for s in (1, -1): strap(B, [fc(s * .1, neck - .02 - .045 * k, .006) for k in range(6)], .038, web, [sh1], .014, .007, bone='spine_03', reach=.2)
    for z in (.1, .155, .21): strap(B, [fc(x, waist + z, .004) for x in (-.14, -.09, -.04, 0, .04, .09, .14)], .018, web, [sh1], .026, .004, bone='spine_02', reach=.2)
    for k in range(3): c = fc(-.085 + .085 * k, waist + .13, .024); rigid(B, box('Pouch', c, (.066, .036, .1), bevel=.009), 'spine_01', web); rigid(B, box('PouchFlap', c + V3(0, -.004, .04), (.07, .04, .03), bevel=.007), 'spine_01', hide)
    belt(B, girdle(B, waist + .02, .07, .018, [sh1, p]), .056, .012, hide); rigid(B, box('Buckle', f(0, waist + .02, .03), (.06, .012, .05), bevel=.006), 'pelvis', silver); c = V3(-.2, -.02, waist - .11); rigid(B, box('Sheath', c, (.03, .05, .2), bevel=.01), 'thigh_r', hide); strap(B, limb_ring(bone['thigh_r'][0], bone['calf_r'][0], .3, .12), .03, web, [p], .006, .005, True, reach=.06)
    # tags he still wears, and the scars
    ch = [fc(.05 * math.cos(a) * 1.3, neck + .015 - .125 * abs(math.sin(a)), .006) for a in [math.pi * k / 24 for k in range(25)]]; rigid(B, tube('TagChain', ch, .0024, 6), 'spine_03', silver); tg = fc(.0, neck - .125, .01); [rigid(B, box('Tag', tg + V3(.008 * k, -.004 * k, -.02), (.027, .003, .046), Matrix.Rotation(.18 * k, 3, 'Y'), .0012), 'spine_03', silver) for k in range(2)]
    on = lambda x, z: (lambda h: h[0] + h[1] * .0007)(B.bvh.ray_cast(V3(x, -1, z), Y))
    for a, b, r in (((.052, .118), (.018, .012), .0036), ((-.02, .128), (-.05, .07), .0026), ((-.03, .035), (-.056, .005), .003), ((.0, .045), (.03, .038), .0022)): soft(B, tube('Scar', [on(a[0] + (b[0] - a[0]) * t + .002 * math.sin(t * 9), hd.z + a[1] + (b[1] - a[1]) * t) for t in [k / 9 for k in range(10)]], lambda q, r=r: r * math.sin(math.pi * min(.95, max(.07, q))) ** .7, 7), scar)
    for s in 'lr':
        e, w = bone['lowerarm_' + s][0], bone['hand_' + s][0]
        for q0, q1, a in ((.2, .5, .4), (.34, .72, -.35), (.55, .8, .1)): pt = [B.bvh.find_nearest(e.lerp(w, q0 + (q1 - q0) * t) + V3(0, a * .07, .07)) for t in [k / 7 for k in range(8)]]; soft(B, tube('ArmScar', [h[0] + h[1] * .0006 for h in pt], lambda q: .003 * math.sin(math.pi * min(.95, max(.07, q))) ** .7, 7), scar)
    # the coat over his shoulders, sleeves hanging empty
    for m, k in ((coat, 0), (line, 1)): cape(B, m, neck + .012 - .006 * k, -14, 194, lambda q, k=k: ank + .16 + .012 * k, (.0, .02, .0, .03, .01), .242 - .012 * k, .1, .03 - .008 * k, 30, .007)
    roll(B, 'Collar', ((.092, .05), (.118, .085), (.15, .055), (.168, .0), (.185, -.04)), .06, coat, neck + .0, 3.1, .5)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; a = bone['upperarm_' + s][0]
        for k in range(2): lame(B, a + V3(sg * (.0 + .03 * k), .01, .03 - .012 * k), sg, .112 - .004 * k, .08, 'clavicle_' + s, coat, line if k else None, 98, .012, .02, .004)
        q = smoothpath([a + V3(sg * .075, .05, .02), a + V3(sg * .105, .075, -.14), a + V3(sg * .11, .095, -.32), a + V3(sg * .1, .11, -.5)], 3); o = tube('Sleeve', q, lambda t: .05 + .008 * math.sin(t * 17), 14); apply(o, 'SUBSURF', levels=1); rigid(B, o, 'spine_03', coat); rigid(B, tube('SleeveTrim', [q[-1] + Z * .02, q[-1] - Z * .004], .0535, 16), 'spine_03', line)
        rigid(B, box('Rank', a + V3(sg * .0, -.0, .128), (.1, .046, .012), bevel=.004), 'clavicle_' + s, hide); [rigid(B, blob('Pip', a + V3(sg * (-.028 + .026 * k), 0, .137), (.0075,) * 3, 2, seg=10, rows=7), 'clavicle_' + s, silver) for k in range(3)]
    for k, w in enumerate((.03, .024, .03)): rigid(B, box('Bar', fc(.085 + .028 * k - .028, neck - .1, .012), (.026, .005, .012), bevel=.0015), 'spine_03', (red, silver, line)[k])
    # the knife: plain, ground down by thirty years of sharpening
    g0, U, L, N = held(B, 'r'); P = lambda x, y, z=0.: g0 + U * x + L * y + N * z; rigid(B, tube('Handle', [P(0, -.07 + .15 * k / 9) for k in range(10)], lambda q: .0165 + .0018 * math.sin(q * 34), 12), 'hand_r', grip); rigid(B, tube('Butt', [P(0, -.086), P(0, -.068)], .0195, 12), 'hand_r', steel); rigid(B, box('Guard', P(0, .088), (.018, .014, .085), Matrix((U, L, N)).transposed(), .004), 'hand_r', steel)
    flat(rigid(B, blade('Blade', [(-.021, .094), (.019, .094), (.019, .2), (.016, .29), (.02, .335), (.004, .385), (-.012, .34), (-.02, .25)], P(0, 0), N, L, U, .011, .0062), 'hand_r', steel)); rigid(B, tube('Fuller', [P(.0068, .12, .006), P(.0068, .29, .006)], .0026, 6), 'hand_r', grip); rigid(B, tube('Lanyard', [P(0, -.08), P(.02, -.1, -.02), P(.03, -.12, -.06), P(.02, -.12, -.1)], .004, 7), 'hand_r', red)
    B.obj.name = 'Body'; B.scale = dict(hand_l=1.04, hand_r=1.04); return B


def reflect():
    """A hero in chrome who can step through any mirror. The right arm is cursed, and it is what does it."""
    B = Body('light', dict(arm=.0, fore=.002, torso=.002, leg=.0, soft=4)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09)
    for o in B.face: D.objects.remove(o)
    B.face = []
    suit = mat('Suit', '14151c', 'leather', .5, wear='4a4c60', dirt=.4, fab='fabric_leather_02', bump=.9); chrome = mat('Chrome', 'dfe5ee', 'metal', .07, 1., var=.05, wear='ffffff', dirt=.22, bump=.4); dark = mat('DarkChrome', '5b6172', 'metal', .16, 1., wear='ffffff', dirt=.4); glass = mat('Mirror', 'f2f6ff', 'metal', .03, 1., var=.02, dirt=.05, bump=.1); violet = mat('Curse', '4a1a8c', 'metal', .2, .75, wear='d9b8ff', dirt=.4, emit=('5a14d8', .12)); seam = mat('Seam', '1a0a33', 'metal', .3, .2, emit=('9a4bff', 4.)); visor = mat('Visor', '0d0a1c', 'metal', .03, .9, var=.02, dirt=.1, emit=('4a1fb0', .06)); cloth = mat('Sash', '2a1450', 'cloth', .6, wear='8a5ce0', dirt=.3, fab='cotton_jersey', bump=.7)
    sk = shell(B, 'Suit', lambda c, i: c.z > ank - .07 and headw(B, i) < .8 and abs(c.x) < wrist + .03, .003, 2, hems=6); finish(B, sk, suit, .003, .2, .002, 0)
    gl = shell(B, 'Gloves', lambda c, i: abs(c.x) > wrist - .01 and armw(B, i) > .5, .004, 1, cover=True, hems=4); finish(B, gl, suit, .003, .14, .002, 0)
    arm_r = lambda c, i: c.x < 0 and armw(B, i) > .45
    PL = lambda n, pick, off, seeds, m=chrome, **k: plates(B, n, pick, off, seeds, m, **{**dict(sm=5, gap=.006, thick=.012, bev=.004), **k})
    PL('Breast', lambda c, i: waist + .16 < c.z < neck - .01 and abs(c.x) < sh + .005 and headw(B, i) < .3 and c.y < .02 and not armw(B, i) > .5, .022, [V3(.11, -.2, neck - .14), V3(-.11, -.2, neck - .14), V3(0, -.2, neck - .02)], lift=lambda p: V3(0, -.006, 0))
    PL('Abs', lambda c, i: waist + .0 < c.z < waist + .17 and c.y < .03, .012, [V3(x, -.2, waist + .045 + .06 * k) for k in range(3) for x in (-.11, 0, .11)], dark, sm=3, thick=.009)
    PL('Back', lambda c, i: waist + .03 < c.z < neck - .01 and abs(c.x) < sh and c.y > .0 and not armw(B, i) > .5, .016, [V3(x, .2, waist + .08 + .12 * k) for k in range(4) for x in (-.1, .1)])
    for s in 'lr':
        sg = 1 if s == 'l' else -1; m = chrome if s == 'l' else violet; kn, ft, th = bone['calf_' + s][0], bone['foot_' + s][0], bone['thigh_' + s][0]; a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        PL('Cuisse', lambda c, i, sg=sg: c.x * sg > .0 and kn.z + .09 < c.z < waist - .09 and leg(B, i) > .5 and not (c.x * sg < .05 and c.z > waist - .2), .032, [V3(th.x + dx, dy, z) for z in (kn.z + .15, waist - .17) for dx, dy in ((.05 * sg, -.12), (.05 * sg, .12))], sm=3)
        PL('Poleyn', lambda c, i, sg=sg: c.x * sg > 0 and kn.z - .055 < c.z < kn.z + .075 and c.y < kn.y + .01 and leg(B, i) > .5, .026, [V3(kn.x, -.1, kn.z - .03), V3(kn.x, -.1, kn.z + .045)], dark)
        PL('Greave', lambda c, i, sg=sg: c.x * sg > 0 and ank + .05 < c.z < kn.z - .07 and leg(B, i) > .5, .016, [V3(ft.x, -.14, ank + .2), V3(ft.x + .09 * sg, .12, ank + .2), V3(ft.x - .09 * sg, .12, ank + .2)])
        PL('Sabaton', lambda c, i, sg=sg: c.x * sg > 0 and c.z < ank + .03 and leg(B, i) > .5, .013, [V3(ft.x, y, .05) for y in (-.17, -.1, -.03, .06)], chrome, sm=3, thick=.009)
        bulk = .026 if s == 'l' else .034
        PL('Rerebrace', lambda c, i, sg=sg: sh + .05 < c.x * sg < elbow - .045 and armw(B, i) > .5, bulk, [a.lerp(e, q) + V3(0, y, z) for q in (.45, .8) for y, z in ((-.07, .03), (.07, .03), (0, -.08))], m)
        PL('Vambrace', lambda c, i, sg=sg: elbow + .04 < c.x * sg < wrist - .01 and armw(B, i) > .5, bulk, [e.lerp(w, q) + V3(0, y, z) for q in (.3, .75) for y, z in ((-.07, .03), (.07, .03), (0, -.08))], m)
        PL('Gauntlet', lambda c, i, sg=sg: c.x * sg > wrist + .012 and c.z > w.z - .012 and armw(B, i) > .5, .009 if s == 'l' else .013, [w + V3(sg * q, y, .05) for q in (.05, .1, .14, .18) for y in (-.03, .03)], m, sm=2, gap=.004, thick=.006, bev=.002)
        for k in range(3): lame(B, a + V3(sg * (.0 + .036 * k), 0, .016 - .013 * k), sg, (.1 if s == 'l' else .118) - .004 * k, .085, 'upperarm_' + s, m, seam if s == 'r' else dark, 100, .016, .026, .0038)
        rigid(B, blob('Couter', e + V3(0, .05, .0), (.045, .035, .045), 2.4, seg=18, rows=10), 'lowerarm_' + s, dark if s == 'l' else violet)
    # what the curse has done to that arm: it grows mirrors
    import random
    r = random.Random(11); a, e, w = bone['upperarm_r'][0], bone['lowerarm_r'][0], bone['hand_r'][0]
    for k in range(15): q = k / 14; c = (a.lerp(e, q * 2) if q < .5 else e.lerp(w, q * 2 - 1)); d = V3(.25, .55 + .3 * math.sin(k * 2.1), .75 + .3 * math.cos(k * 1.7)).normalized(); L = (.07 + .1 * r.random()) * (1.25 - .55 * q); flat(rigid(B, shard('Growth', c + d * .03, c + d * (.05 + L), .012 + .008 * r.random(), .006, (1, .2, 0), .35), 'upperarm_r' if q < .5 else 'lowerarm_r', glass if k % 3 else seam))
    ax = (e - a).normalized()
    for p0, p1, bn in ((a, e, 'upperarm_r'), (e, w, 'lowerarm_r')):
        for j in range(3): u = V3(0, math.cos(j * 2.1 + .5), math.sin(j * 2.1 + .5)); rigid(B, tube('Vein', [p0.lerp(p1, .12 + .78 * t) + u * (.05 + .006 * math.sin(t * 14 + j)) for t in [k / 11 for k in range(12)]], .0042, 6), bn, seam)
    # a faceless helm: one polished curve, and a split down the middle
    hm = shell(B, 'Helm', lambda c, i: headw(B, i) > .5 and c.z > neck + .02, lambda c, i: .02 + .012 * max(0, min(1, (c.y - hd.y) / .08)), 22, hems=8, cover=True); finish(B, hm, chrome, .005, .2, .004, 1)
    vz = shell(B, 'Visor', lambda c, i: headw(B, i) > .7 and c.y < hd.y - .018 and hd.z + .0 < c.z < hd.z + .135 and abs(c.x) < .078, .03, 24, cover=False, hems=12); finish(B, vz, visor, .006, .2, .004, 1, trim=(dark, .0035)); ht = Lay(tree_of(B, [hm, vz]))
    hp = lambda x, z, k=.003: (ht.ray_cast(V3(x, -1, z), Y)[0] or V3(x, hd.y - .1, z)) + V3(0, -k, 0)
    rigid(B, tube('Split', [hp(0, hd.z - .03 + .2 * t, .0) for t in [k / 12 for k in range(13)]], lambda q: .0034 * math.sin(math.pi * min(.95, max(.08, q))) ** .5, 7), 'Head', seam)
    for sx in (1, -1): rigid(B, tube('Eye', [hp(sx * (.016 + .042 * t), hd.z + .07 + .014 * t, .001) for t in [k / 8 for k in range(9)]], lambda q: .0062 * math.sin(math.pi * min(.96, max(.06, q))) ** .6, 8), 'Head', seam); flat(rigid(B, shard('Crest', c0 + V3(sx * .1, .0, .03), c0 + V3(sx * .135, .13, .16), .024, .006, (0, 1, .4), .3), 'Head', chrome))
    flat(rigid(B, shard('Fin', c0 + V3(0, -.07, .105), c0 + V3(0, .19, .2), .03, .0065, (0, 0, 1), .4), 'Head', glass)); rigid(B, tube('Gorget', [V3(math.cos(t) * .088, .008 + math.sin(t) * .09, neck + .025) for t in [2 * math.pi * k / 30 for k in range(30)]], .015, 8, True), 'neck_01', dark)
    # sash and the broken mirror that follows him about
    belt(B, girdle(B, waist + .01, .07, .02, [sk]), .05, .013, dark); rigid(B, blob('Lens', V3(0, -.17, waist + .01), (.034, .012, .034), 2, seg=20, rows=10), 'pelvis', seam)
    for nm, a0, a1, zb in (('TailL', 40, 84, .2), ('TailR', 96, 140, .12)): skirt(B, nm, cloth, waist + .0, a0, a1, lambda q, zb=zb: ank + zb + .03 * math.sin(q * 9), .14, (.0, .18, .04), clear=.03, folds=10, wave=.016)
    for k in range(9):
        t = (k - 4) / 4; an = math.radians(90 + 74 * t); c = V3(math.cos(an) * .34, .2, neck - .1 + math.sin(an) * .36); d = V3(math.cos(an), .12, math.sin(an)).normalized(); L = .15 + .1 * (1 - abs(t)) + .03 * (k % 2); flat(rigid(B, shard('Halo', c - d * L * .45, c + d * L, .042, .006, (-d.z, 0, d.x), .38), 'spine_03', glass)); flat(rigid(B, shard('HaloRim', c - d * L * .5 + Y * .008, c + d * L * 1.05 + Y * .008, .048, .003, (-d.z, 0, d.x), .38), 'spine_03', seam if k % 2 else dark))
    B.obj.name = 'Body'; B.scale = dict(hand_r=1.16, lowerarm_r=1.06); return B



def gravity():
    """A hero young enough to still be called Kid. Flight suit, training weights he refuses to take off, and nothing near him that stays down."""
    B = Body('light', dict(arm=-.002, fore=-.002, torso=-.006, leg=-.002, soft=2)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '5a2e14', ('b8f23c', .9))
    suit = mat('Suit', '1d2b4a', 'cloth', .75, wear='5f78a8', dirt=.6, fab='denim_fabric', bump=1.1); white = mat('Panel', 'e4e6e0', 'paint', .45, wear='8b8f93', dirt=.9, bump=.8); navy = mat('Trim', '0f1626', 'leather', .6, wear='46557a', dirt=.5, fab='fabric_leather_02', bump=1.); gun = mat('Gunmetal', '2a2e36', 'metal', .35, .95, wear='c8ced8', dirt=.8); coral = mat('Coral', 'e2492f', 'paint', .5, wear='ffb39e', dirt=.8, bump=.8); lime = mat('Lime', '20300a', 'metal', .3, .3, emit=('b4f42e', 4.2)); glass = mat('Lens', '1b2608', 'metal', .05, .8, emit=('8fce1e', .5)); hair = mat('Hair', '6b3517', 'leather', .8, var=.3, wear='b06a33', dirt=.1); tip = mat('HairTip', 'b86a2c', 'leather', .8, var=.3, wear='e6a05a', dirt=.1); stone = mat('Stone', '6f6a63', 'cloth', .95, var=.3, wear='a8a196', dirt=1.2, bump=2.2); tee = mat('Scarf', 'd9a62b', 'cloth', .9, wear='ffe08a', dirt=.7, fab='cotton_jersey', bump=1.2)
    p = shell(B, 'Trousers', lambda c, i: ank + .02 < c.z < waist + .03 and leg(B, i) > .3, lambda c, i: .012 + .02 * max(0, min(1, (waist - .05 - c.z) / .2)), 5, hems=8); drape(B, p, 11, .018, lambda c: 1 if c.z > waist - .05 or c.z < ank + .1 else 0, bend=1.3, stiff=10); finish(B, p, suit, .005, .3, .005)
    jk = shell(B, 'Jacket', lambda c, i: waist - .02 < c.z < neck + .005 and abs(c.x) < wrist - .03 and headw(B, i) < .4, lambda c, i: .016 + .012 * max(0, min(1, (neck - .1 - c.z) / .3)), 5, hems=8); drape(B, jk, 12, .016, lambda c: 1 if c.z < waist + .03 or abs(c.x) > wrist - .09 else 0, bend=1.3, stiff=10); finish(B, jk, suit, .006, .3, .005, trim=(coral, .006))
    PL = lambda n, pick, off, seeds, m=white, **k: plates(B, n, pick, off, seeds, m, **{**dict(sm=4, gap=.006, thick=.011, bev=.004), **k})
    PL('Chest', lambda c, i: waist + .19 < c.z < neck - .03 and abs(c.x) < sh - .0 and headw(B, i) < .3 and c.y < .02 and not armw(B, i) > .5, .05, [V3(.11, -.2, neck - .14), V3(-.11, -.2, neck - .14), V3(0, -.2, neck - .05)], sm=7)
    PL('Back', lambda c, i: waist + .12 < c.z < neck - .03 and abs(c.x) < sh - .02 and c.y > .02 and not armw(B, i) > .5, .03, [V3(.09, .2, neck - .15), V3(-.09, .2, neck - .15)])
    lay = Lay(tree_of(B, [jk, p])); f = lambda x, z, k: (lay.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.14, z)) + V3(0, -k, 0)
    # the core: the thing that decides which way is down
    c = f(0, neck - .17, .05); [rigid(B, tube('CoreRing', [c + V3(math.cos(t) * r, -y, math.sin(t) * r) for t in [2 * math.pi * k / 28 for k in range(28)]], w, 8, True), 'spine_03', m) for r, y, w, m in ((.062, .004, .015, gun), (.044, .01, .006, lime), (.028, .014, .0045, gun))]; rigid(B, blob('Core', c + V3(0, -.008, 0), (.024, .018, .024), 2, seg=18, rows=10), 'spine_03', lime)
    for sx in (1, -1):
        rigid(B, tube('Hose', smoothpath([c + V3(sx * .058, 0, -.02), f(sx * .12, neck - .26, .03), f(sx * .15, waist + .1, .03), f(sx * .12, waist + .02, .03)], 4), .009, 8), 'spine_02', gun)
    belt(B, girdle(B, waist + .02, .07, .02, [jk, p]), .05, .014, navy); rigid(B, box('Buckle', f(0, waist + .012, .034), (.07, .024, .05), bevel=.008), 'pelvis', gun)
    for x in (-.14, -.085, .09, .145): rigid(B, box('Weight', f(x, waist - .0, .03), (.042, .034, .07), bevel=.009), 'pelvis', gun if x < 0 else coral)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; kn, ft, th = bone['calf_' + s][0], bone['foot_' + s][0], bone['thigh_' + s][0]; a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        gl = shell(B, 'Glove', lambda c, i, sg=sg: c.x * sg > wrist - .01 and armw(B, i) > .5, .006, 1, cover=True, hems=4); finish(B, gl, navy, .003, .14, .002, 0)
        boot(B, s, navy, gun, coral, .2, 1.1, 5)
        # weights he trains in: three fat rings on each forearm, two on each shin
        for k, q in enumerate((.3, .52, .74)): strap(B, limb_ring(e, w, q, .12), .04, white if k == 1 else gun, [jk], .016, .018, True, reach=.08)
        strap(B, limb_ring(e, w, .63, .12), .012, lime, [jk], .03, .006, True, reach=.08)
        for k, q in enumerate((.36, .6)): strap(B, limb_ring(kn, ft, q, .13), .06, white if k else gun, [p], .016, .02, True, reach=.08)
        strap(B, limb_ring(kn, ft, .48, .13), .014, lime, [p], .026, .006, True, reach=.08)
        PL('Knee', lambda c, i, sg=sg: c.x * sg > 0 and kn.z - .06 < c.z < kn.z + .08 and c.y < kn.y + .02 and leg(B, i) > .5, .058, [V3(kn.x, -.1, kn.z - .02), V3(kn.x, -.1, kn.z + .05)], white)
        lame(B, a + V3(sg * .012, 0, .018), sg, .108, .11, 'upperarm_' + s, white, coral, 104, .018, .028, .004)
        rigid(B, tube('Knuckle', [w + V3(sg * .085, y, .032) for y in (-.045, -.015, .015, .045)], .014, 9), 'hand_' + s, gun)
    roll(B, 'Collar', ((.082, .05), (.108, .05), (.118, .0), (.1, -.03)), .03, tee, neck + .005, .8, .8)
    # the scarf floats out behind him
    cape(B, tee, neck + .01, 66, 114, lambda q: waist + .02 + .05 * math.sin(q * 13), (.1, .3, .04, .36, .0), .14, .55, .1, 14, .006)
    # harness over the jacket, and a fin of a pack that keeps the field pointed the right way
    for sx in (1, -1): strap(B, [f(sx * (.15 - .05 * t), neck - .03 - (neck - waist - .06) * t, .034) for t in [k / 10 for k in range(11)]], .03, navy, [jk], .012, .008, bone='spine_02', reach=.2)
    bk = V3(0, .2, neck - .19); rigid(B, box('Pack', bk, (.2, .09, .27), bevel=.03), 'spine_03', white); rigid(B, box('PackCore', bk + V3(0, .04, 0), (.06, .03, .2), bevel=.01), 'spine_03', lime)
    for sx in (1, -1): rigid(B, tube('Coil', [bk + V3(sx * .125, .01, -.12), bk + V3(sx * .125, .01, .13)], lambda q: .03 + .006 * math.sin(q * 50), 14), 'spine_03', gun); flat(rigid(B, shard('Vane', bk + V3(sx * .1, .02, .1), bk + V3(sx * .24, .1, .25), .04, .012, (0, 1, 0), .4), 'spine_03', coral))
    # goggles shoved up, hair that has forgotten about gravity
    hairdo(B, c0, lambda d: d.z > .0 - .55 * max(0, d.y) and not (d.y < -.55 and d.z < .55) and not (abs(d.x) > .86 and d.y < .1 and d.z < .15), 360, lambda q, w: V3(q.x * 9 + .9 * math.sin(q.y * 23), (q.y + .02) * 7 + .5 * math.cos(q.x * 31), .75 + .5 * w), lambda d: .1 + .075 * max(0, d.z) * (1 + .5 * math.sin(d.x * 11 + d.y * 7)), .021, (hair, tip, .22), 5, .012, 9, .7)
    gy = hd.z + .172; ring = [V3(math.cos(t) * .098, .0 + math.sin(t) * .118, gy - .012 * math.sin(t)) for t in [2 * math.pi * k / 30 for k in range(30)]]; rigid(B, tube('Strap', ring, .0095, 7, True), 'Head', navy)
    for sx in (1, -1): q = V3(sx * .037, -.118, gy + .006); rigid(B, blob('Cup', q, (.037, .026, .029), 2.6, seg=20, rows=12), 'Head', gun); rigid(B, blob('Lens', q + V3(0, -.014, 0), (.029, .018, .022), 2.3, seg=20, rows=12), 'Head', glass)
    import random
    r = random.Random(5)
    for k in range(11):  # bits of the street he has not put down yet
        a = 2 * math.pi * k / 11 + .3 * r.random(); R = .4 + .12 * r.random(); q = V3(math.cos(a) * R, .06 + math.sin(a) * R * .9, waist + .1 + .75 * r.random()); z = .022 + .03 * r.random()
        if q.y < .12: q.y = .14 + .3 * r.random()
        q.x = math.copysign(max(.24, abs(q.x)), q.x)
        rigid(B, blob('Rock', q, (z, z * .8, z * .95), 2.8, seg=7, rows=5), 'spine_03', stone if k % 4 else gun)
    B.obj.name = 'Body'; B.scale = dict(hand_l=1.14, hand_r=1.14); return B


def voidbane():
    """She came to cleanse the world and nobody has talked her out of it. Bone-white plate, a black shroud, and a scythe taller than she is."""
    B = Body('light', dict(female=1, arm=.0, fore=.0, torso=.0, leg=.0, soft=2)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, 'd8d4e4', ('c83cff', 5.))
    cloth = mat('Shroud', '0e0b14', 'cloth', .85, var=.3, wear='3a2d52', dirt=.6, fab='rough_linen', bump=1.8); under = mat('Under', '16121f', 'leather', .6, wear='4a3c66', dirt=.4, fab='fabric_leather_02', bump=1.); ivory = mat('Ivory', 'd9d2c4', 'metal', .42, .1, wear='ffffff', dirt=1.3, bump=1.1); iron = mat('Iron', '1b1a21', 'metal', .3, .95, wear='8f8ca6', dirt=.8); edge = mat('Edge', 'b9b4cc', 'metal', .15, 1., wear='ffffff', dirt=.4); void = mat('Void', '14041f', 'metal', .3, .2, emit=('cf3cff', 4.6)); dim = mat('VoidCloth', '1d0c2b', 'cloth', .8, var=.35, wear='5a2a80', emit=('7a1fb0', .05), fab='rough_linen', bump=1.4); hair = mat('Hair', 'd6d2e2', 'leather', .6, var=.15, wear='ffffff', dirt=.1)
    sk = shell(B, 'Undersuit', lambda c, i: c.z > ank - .07 and c.z < neck + .02 and headw(B, i) < .4, .004, 2, cover=True, hems=6); finish(B, sk, under, .003, .2, .002, 0)
    PL = lambda n, pick, off, seeds, m=ivory, **k: plates(B, n, pick, off, seeds, m, **{**dict(sm=4, gap=.007, thick=.011, bev=.004), **k})
    PL('Ribs', lambda c, i: waist + .13 < c.z < neck - .04 and abs(c.x) < sh - .0 and headw(B, i) < .3 and c.y < .03 and not armw(B, i) > .5, .02, [V3(sx * (.05 + .05 * (k % 2)), -.2, waist + .17 + .065 * k) for k in range(4) for sx in (1, -1)])
    PL('Spine', lambda c, i: waist + .05 < c.z < neck - .04 and abs(c.x) < .06 and c.y > .0 and not armw(B, i) > .5, .018, [V3(0, .2, waist + .08 + .075 * k) for k in range(5)])
    for s in 'lr':
        sg = 1 if s == 'l' else -1; kn, ft, th = bone['calf_' + s][0], bone['foot_' + s][0], bone['thigh_' + s][0]; a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        PL('Greave', lambda c, i, sg=sg: c.x * sg > 0 and ank + .03 < c.z < kn.z + .05 and c.y < .05 and leg(B, i) > .5, .017, [V3(ft.x, -.14, ank + .12), V3(ft.x, -.14, ank + .3), V3(kn.x, -.14, kn.z + .03)])
        boot(B, s, under, iron, ivory, .12, .96, 0)
        for k in range(3): flat(rigid(B, shard('Claw', V3(ft.x + (k - 1) * .03, -.13 - .02 * (k == 1), .045), V3(ft.x + (k - 1) * .036, -.2 - .025 * (k == 1), .02), .014, .012, (1, 0, 0), .3), 'ball_' + s, ivory))
        PL('Vambrace', lambda c, i, sg=sg: elbow + .05 < c.x * sg < wrist - .01 and armw(B, i) > .5, .016, [e.lerp(w, q) + V3(0, y, z) for q in (.3, .75) for y, z in ((-.06, .03), (.06, .03))])
        PL('Gauntlet', lambda c, i, sg=sg: c.x * sg > wrist + .01 and c.z > w.z - .012 and armw(B, i) > .5, .009, [w + V3(sg * q, y, .05) for q in (.05, .1, .15) for y in (-.03, .03)], iron, sm=2, gap=.004, thick=.006, bev=.002)
        for k in range(3): lame(B, a + V3(sg * (-.004 + .034 * k), 0, .02 - .013 * k), sg, .1 - .004 * k, .085, 'upperarm_' + s, ivory if k % 2 == 0 else iron, void, 100, .016, .026, .0035)
        for k in range(3): d = V3(sg * .55, .1 - .1 * k, .9).normalized(); q = a + V3(sg * (.0 + .03 * k), .03 - .03 * k, .085 - .012 * k); flat(rigid(B, shard('Spur', q - d * .03, q + d * (.13 - .03 * k), .016, .012, (0, 1, 0), .25), 'upperarm_' + s, ivory))
        sl = [e.lerp(w, .15), e.lerp(w, .45), e.lerp(w, .8)]; strap(B, limb_ring(e, w, .2, .1), .02, void, [sk], .004, .004, True, reach=.07)
        for k in range(5): q = a.lerp(e, .55 + .09 * k); flat(rigid(B, shard('Rag', q + V3(0, .03, -.03), q + V3(sg * .03, .09 + .02 * (k % 2), -.2 - .07 * (k % 3)), .035, .004, (1, 0, 0), .2), 'upperarm_' + s, cloth))
    S = lambda nm, m, a0, a1, zb, g, **k: skirt(B, nm, m, waist + .03, a0, a1, lambda q: zb + .07 * math.sin(q * 13) + .03 * math.sin(q * 31), g, (.0, .2, .04, .26, .02, .14), clear=.03, folds=20, wave=.02, **k)
    S('ShroudB', cloth, 20, 160, ank + .06, .2); S('ShroudL', dim, -50, 18, ank + .3, .14); S('ShroudR', dim, 162, 230, ank + .3, .14); skirt(B, 'Tabard', cloth, waist + .02, -112, -68, lambda q: ank + .24 + .04 * math.sin(q * 15), .08, (.0, .1, .02), clear=.034, folds=6, wave=.012)
    belt(B, girdle(B, waist + .02, .075, .018, [sk]), .05, .014, iron); lay = Lay(tree_of(B, [sk])); f = lambda x, z, k: (lay.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.14, z)) + V3(0, -k, 0)
    sk0 = f(0, waist + .015, .03); rigid(B, blob('Skull', sk0, (.036, .026, .04), 2.2, seg=18, rows=12), 'pelvis', ivory); [rigid(B, blob('Socket', sk0 + V3(sx * .0145, -.022, .006), (.0095, .008, .011), 2, seg=10, rows=6), 'pelvis', void) for sx in (1, -1)]
    c = f(0, neck - .15, .02); flat(rigid(B, shard('Rift', c + V3(0, 0, .075), c - V3(0, 0, .1), .022, .01, (1, 0, 0), .4), 'spine_03', void))
    cape(B, cloth, neck - .0, 14, 166, lambda q: ank + .22 + .1 * math.sin(q * 17), (.12, .3, .02, .38, .08, .3, .0), .2, .14, .1, 34, .006)
    # hood, with nothing soft about the edge, and the lower half of the face behind bone
    cowl(B, 'Hood', hd + V3(0, .0, .09), cloth, (), .038, 62, .17, .05)
    jaw = shell(B, 'Jaw', lambda c, i: headw(B, i) > .6 and c.y < hd.y - .01 and hd.z - .05 < c.z < hd.z + .034 and abs(c.x) < .07, .008, 3, cover=False, hems=5); finish(B, jaw, ivory, .005, .16, .003, trim=(void, .0025)); jt = Lay(tree_of(B, [jaw])); jp = lambda x, z: (jt.ray_cast(V3(x, -1, z), Y)[0] or V3(x, hd.y - .1, z))
    for k in range(5): x = (k - 2) * .0135; rigid(B, tube('Slit', [jp(x, hd.z + .016 - .004 * abs(k - 2)) + V3(0, -.001, 0), jp(x, hd.z - .02) + V3(0, -.001, 0)], .0024, 6), 'Head', void)
    hairdo(B, c0, lambda d: d.z > .25 - .5 * max(0, d.y) and not (d.y < -.7 and d.z < .5), 460, lambda q, w: V3(-q.x * 2.2 * w, 1.5, .25 - .5 * w), lambda d: .11, .0125, (hair,), 5, .006, 7, .05)
    import random
    r = random.Random(9)
    for k in range(26):  # white hair spilling out of the hood
        sx = 1 if k % 2 else -1; u = r.random(); st = V3(sx * (.05 + .03 * u), -.09 + .035 * u, hd.z + .1 - .05 * u); L = .2 + .22 * r.random(); w0 = .02 * r.random()
        rigid(B, tube('Lock', smoothpath([st, st + V3(sx * (.022 + w0), -.022, -.25 * L), st + V3(sx * (.01 + w0), -.05 + .02 * u, -.55 * L), st + V3(sx * (.035 + 2 * w0), -.05 + .03 * u, -.8 * L), st + V3(sx * (.02 + 3 * w0), -.065 + .03 * u, -L)], 4), lambda q: .0075 * (1 - q) ** .6 + .0008, 6), 'Head' if L < .26 else 'neck_01', hair)
    for k in range(5): an = math.radians(90 + 32 * (k - 2)); d = V3(math.cos(an) * .8, .25, math.sin(an)); q = c0 + V3(math.cos(an) * .118, -.02, .03 + math.sin(an) * .122); flat(rigid(B, shard('Crown', q, q + d * (.15 - .025 * abs(k - 2)), .014, .01, (0, 1, 0), .2), 'Head', ivory if k % 2 == 0 else iron))
    # the scythe
    g0, U, L, N = held(B, 'r'); P = lambda x, y, z=0.: g0 + U * x + L * y + N * z
    rigid(B, tube('Haft', [P(.02 * math.sin(k * .42), -.72 + .095 * k) for k in range(17)], lambda q: .0145 + .003 * math.sin(q * 44) ** 2, 10), 'hand_r', iron); [rigid(B, tube('Bind', [P(.0, y), P(.0, y + .03)], .022, 12), 'hand_r', m) for y, m in ((-.5, ivory), (-.12, void), (.14, void), (.44, ivory))]; flat(rigid(B, shard('Butt', P(0, -.7), P(0, -.88), .02, .02, N, .3), 'hand_r', edge))
    flat(rigid(B, blade('Scythe', [(-.05, .74), (.03, .7), (.14, .74), (.28, .735), (.43, .67), (.56, .55), (.66, .38), (.6, .58), (.48, .76), (.32, .87), (.14, .91), (-.03, .88), (-.14, .95), (-.1, .82)], P(0, 0), N, L, U, .016, .009), 'hand_r', edge)); flat(rigid(B, blade('ScytheCore', [(-.03, .78), (.14, .8), (.3, .785), (.44, .71), (.5, .68), (.44, .76), (.3, .835), (.12, .86), (-.03, .84)], P(0, 0), N, L, U, .0215, .004), 'hand_r', void))
    rigid(B, blob('Socket', P(-.02, .79), (.045, .035, .06), 2.4, seg=16, rows=10), 'hand_r', ivory)
    for k in range(4): flat(rigid(B, shard('HaftSpur', P(-.01, .56 + .05 * k), P(-.07 - .012 * k, .6 + .055 * k), .012, .01, N, .25), 'hand_r', ivory))
    B.obj.name = 'Body'; B.scale = {}; return B


def spinover():
    """He waited tables and dreamed about the end of the world until it turned out to be a memory. The suit runs on air; the apron is still on."""
    B = Body('light', dict(arm=.0, fore=.0, torso=-.002, leg=.0, soft=1)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '120e0c', ('ffe14a', 1.6))
    suit = mat('Suit', '23272b', 'leather', .5, wear='6d7780', dirt=.5, fab='fabric_leather_02', bump=1.); rib = mat('Rib', '0f1113', 'cloth', .8, wear='3e454b', dirt=.4, fab='cotton_jersey', bump=1.2); shellm = mat('Shell', 'd8d4c8', 'paint', .4, wear='6f7276', dirt=1., bump=.8); steel = mat('Steel', 'a4acb2', 'metal', .18, 1., wear='ffffff', dirt=.5); gun = mat('Gunmetal', '2c3034', 'metal', .35, .95, wear='c2c8cd', dirt=.8); yel = mat('Air', '2c2403', 'metal', .3, .3, emit=('ffdc32', 4.4)); red = mat('Apron', '8e1f1a', 'cloth', .9, var=.25, wear='d8685c', dirt=1.1, dust=.3, fab='denim_fabric', bump=1.4); wht = mat('Stripe', 'e6dfd0', 'cloth', .9, dirt=1., fab='cotton_jersey', bump=1.); ash = mat('Ash', '5c5752', 'cloth', .95, var=.4, wear='a39b92', dirt=1.2, fab='rough_linen', bump=2.); hair = mat('Hair', '14100f', 'leather', .8, var=.25, wear='3d332f', dirt=.2); streak = mat('Streak', 'cfc8bd', 'leather', .8, var=.2, dirt=.2)
    sk = shell(B, 'Suit', lambda c, i: ank - .07 < c.z < neck + .03 and headw(B, i) < .5 and abs(c.x) < wrist + .02, .006, 2, cover=True, hems=6); finish(B, sk, suit, .003, .24, .003, 0)
    ribs = shell(B, 'RibSide', lambda c, i: waist + .02 < c.z < neck - .12 and abs(c.x) > .1 and not armw(B, i) > .4, .009, 2, cover=False, hems=6); finish(B, ribs, rib, .003, .2, .002, 0)
    gl = shell(B, 'Gloves', lambda c, i: abs(c.x) > wrist - .01 and armw(B, i) > .5 and B.sum(i, 'index', 'middle', 'ring', 'pinky', 'thumb') < .6, .006, 1, cover=False, hems=4); finish(B, gl, rib, .003, .14, .002, 0)
    PL = lambda n, pick, off, seeds, m=shellm, **k: plates(B, n, pick, off, seeds, m, **{**dict(sm=5, gap=.008, thick=.01, bev=.004), **k})
    PL('Chest', lambda c, i: waist + .2 < c.z < neck - .03 and abs(c.x) < sh - .0 and headw(B, i) < .3 and c.y < .02 and not armw(B, i) > .5, .03, [V3(.12, -.2, neck - .1), V3(-.12, -.2, neck - .1), V3(.07, -.2, neck - .2), V3(-.07, -.2, neck - .2)])
    for s in 'lr':
        sg = 1 if s == 'l' else -1; kn, ft, th = bone['calf_' + s][0], bone['foot_' + s][0], bone['thigh_' + s][0]; a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        PL('Thigh', lambda c, i, sg=sg: c.x * sg > .09 and kn.z + .1 < c.z < waist - .12 and leg(B, i) > .5, .03, [V3(th.x + .09 * sg, 0, (kn.z + waist) / 2)]); PL('Shin', lambda c, i, sg=sg: c.x * sg > 0 and ank + .05 < c.z < kn.z + .06 and c.y < .03 and leg(B, i) > .5, .026, [V3(ft.x, -.14, ank + .14), V3(kn.x, -.14, kn.z + .01)])
        boot(B, s, rib, gun, shellm, .1, 1.02, 5)
        for k in range(2): lame(B, a + V3(sg * (.0 + .04 * k), 0, .014 - .014 * k), sg, .096 - .004 * k, .08, 'upperarm_' + s, shellm, yel, 96, .014, .024, .0035)
        # calf jets and heel fans
        for dy in (.05, .085): q = V3(ft.x + sg * .03, dy + .02, ank + .25); rigid(B, tube('Jet', [q + Z * .06, q - Z * .04], lambda t: .018 + .006 * t, 12), 'calf_' + s, gun); rigid(B, tube('JetGlow', [q - Z * .036, q - Z * .043], .018, 12), 'calf_' + s, yel)
        # the arm blades: out past the fist, hinged at the elbow
        c = e.lerp(w, .5) + V3(0, .0, .062); rigid(B, box('Mount', c, (.2, .05, .026), bevel=.008), 'lowerarm_' + s, gun); rigid(B, tube('Turbine', [e.lerp(w, .18) + V3(0, -.0, .085), e.lerp(w, .42) + V3(0, -.0, .085)], .03, 18), 'lowerarm_' + s, gun); rigid(B, tube('TurbineGlow', [e.lerp(w, .15) + V3(0, 0, .085), e.lerp(w, .18) + V3(0, 0, .085)], .025, 18), 'lowerarm_' + s, yel)
        bx = lambda q: e + (w - e) * q + V3(0, 0, .098)
        flat(rigid(B, blade('ArmBlade', [(-.2, .035), (-.28, .075), (.02, .05), (.2, .052), (.4, .035), (.56, -.012), (.36, -.018), (.16, -.012), (.0, -.016), (-.1, .0)], e + V3(sg * .06, 0, .1), X * sg, Z, Y, .009, .006), 'lowerarm_' + s, steel)); rigid(B, tube('BladeLine', [e + V3(sg * (.06 + q), 0, .1 + .018 - .03 * max(0, q - .2)) for q in (-.12, 0, .1, .2, .3, .4)], .0095, 6), 'lowerarm_' + s, yel)
    lay = Lay(tree_of(B, [sk])); f = lambda x, z, k: (lay.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.14, z)) + V3(0, -k, 0)
    # air comes in along the collarbones and under the ribs, and goes out of the fan on his back
    for sx in (1, -1):
        for k in range(3): strap(B, [f(sx * (.15 - .085 * t), neck - .225 - .028 * k - .03 * t, .02) for t in [q / 6 for q in range(7)]], .012, gun, [sk], .008, .008, bone='spine_02', reach=.2); strap(B, [f(sx * (.145 - .07 * t), neck - .239 - .028 * k - .03 * t, .018) for t in [q / 6 for q in range(7)]], .006, yel, [sk], .006, .004, bone='spine_02', reach=.2)
    strap(B, [f(0, neck - .06 - .2 * t, .03) for t in [q / 8 for q in range(9)]], .012, yel, [sk], .014, .006, bone='spine_03', reach=.2)
    bk = V3(0, .175, neck - .19); rigid(B, tube('FanRim', [bk + V3(math.cos(t) * .105, 0, math.sin(t) * .105) for t in [2 * math.pi * k / 32 for k in range(32)]], .017, 9, True), 'spine_03', shellm); rigid(B, tube('FanGlow', [bk + V3(math.cos(t) * .086, .004, math.sin(t) * .086) for t in [2 * math.pi * k / 32 for k in range(32)]], .0055, 7, True), 'spine_03', yel); rigid(B, blob('Hub', bk + V3(0, .01, 0), (.026, .024, .026), 2, seg=16, rows=10), 'spine_03', gun); rigid(B, box('FanBase', bk - V3(0, .04, 0), (.16, .05, .18), bevel=.02), 'spine_03', gun)
    for k in range(7): an = 2 * math.pi * k / 7; d = V3(math.cos(an), 0, math.sin(an)); flat(rigid(B, shard('Vane', bk + d * .018, bk + d * .092 + V3(0, .012, 0), .019, .004, (-d.z, .6, d.x), .8), 'spine_03', steel))
    # the apron from Rosie's, tied at the hip, order pad still in the pocket
    skirt(B, 'Apron', red, waist + .03, -150, -34, lambda q: ank + .42 + .03 * math.sin(q * 9), .1, (.0, .1, .02, .12), clear=.022, folds=9, wave=.013); skirt(B, 'ApronHem', wht, waist + .03, -150, -34, lambda q: waist - .05 + .004 * math.sin(q * 9), .02, (.0, .03), clear=.03, folds=9, wave=.006); belt(B, girdle(B, waist + .035, .05, .014, [sk]), .03, .01, red)
    rigid(B, box('Pad', V3(.09, -.19, waist - .09), (.06, .016, .085), bevel=.004), 'pelvis', wht); rigid(B, tube('Pen', [V3(.125, -.2, waist - .1), V3(.13, -.205, waist - .01)], .0055, 8), 'pelvis', yel)
    for sx in (1, -1): rigid(B, tube('Tie', smoothpath([V3(sx * .02, .16, waist + .03), V3(sx * .06, .2, waist + .05), V3(sx * .09, .21, waist - .04), V3(sx * .08, .24, waist - .2)], 4), lambda q: .011 * (1 - .4 * q), 7), 'pelvis', red)
    # a long burnt scarf, always mid-gust
    roll(B, 'Scarf', ((.08, .06), (.112, .07), (.13, .02), (.118, -.035), (.1, -.05)), .036, ash, neck + .0, 1.2, 1.2); cape(B, ash, neck - .0, 62, 118, lambda q: waist - .22 + .05 * math.sin(q * 15), (.2, .42, .06, .5, .1, .44, .0), .12, .13, .1, 16, .006)
    hairdo(B, c0, lambda d: d.z > .0 - .6 * max(0, d.y) and not (d.y < -.6 and d.z < .5) and not (abs(d.x) > .86 and d.y < .1 and d.z < .15), 420, lambda q, w: V3(q.x * .5 + .5, 1.7, .5 + .4 * (1 - w)), lambda d: .12 + .05 * max(0, d.z), .0145, (hair, streak, .16), 5, .012, 9, .08)
    for k in range(3): flat(rigid(B, shard('Fringe', c0 + V3(.02 + .022 * k, -.1, .075), c0 + V3(.05 + .03 * k, -.125, -.0 + .012 * k), .014, .006, (1, 0, 0), .25), 'Head', streak if k == 1 else hair))
    soft(B, tube('Scar', [(lambda h: h[0] + h[1] * .0005)(B.bvh.ray_cast(V3(-.035 - .012 * t, -1, hd.z + .1 - .07 * t), Y)) for t in [j / 7 for j in range(8)]], lambda q: .0024 * math.sin(math.pi * min(.96, max(.06, q))) ** .6, 6), yel)
    B.obj.name = 'Body'; B.scale = {}; return B


# ------------------------------------------------------------------ the other Blastforges
# One furnace, many universes. forge() takes the metal, the cracks and the fire; each of these adds what only that one has.
FORGED = dict(build=dict(arm=.026, fore=.022, torso=.03, leg=.018), rock=('1b1614', '4a3a30', 8.5, .045, 'ff5a0a', 7.), iron=('2c2c31', '9a9ca3', .52, .85), brass=('8a5a24', 'e9b765'), hot=('ffb060', 'ff6a14', 9.), black=('131214', '55504e'), lea='33211a', flame=('ff9a2a', 'ff7a14', 5.), tongues=26, tall=1., back=1., horns=1.)


def at_marks(B):
    bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); return bone, sh, elbow, wrist, waist, ank, neck, hd, hd + V3(0, -.012, .092)


def forge_og():
    """The one who won, and kept winning. Seventeen universes, one throne, and a shadow that burns."""
    B = forge(dict(build=dict(arm=.034, fore=.03, torso=.04, leg=.022), rock=('09070d', '2c2238', 7., .04, '8a2cff', 6.), iron=('121016', '6a5a80', .38, .95), brass=('7a1420', 'ff8a7a'), hot=('ffd0a0', 'ff3a10', 11.), black=('07060a', '3a3048'), lea='120a10', flame=('7a2cff', '6a1cff', 5.), tongues=34, tall=1.35, back=1.5, horns=1.5)); bone, sh, elbow, wrist, waist, ank, neck, hd, c0 = at_marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)
    sha = mat('ShadowCloth', '08060c', 'cloth', .95, var=.4, wear='3a2460', emit=('5a14c0', .12), fab='rough_linen', bump=2.2); blk = mat('Throne', '0d0b12', 'metal', .3, .95, wear='8a6ac0', dirt=.5); vio = mat('ShadowFire', '2a0a50', 'glow', .3, emit=('8a2cff', 6.)); red = mat('KreatanFire', 'ff6a3a', 'glow', .3, emit=('ff3a10', 9.))
    cape(B, sha, neck + .03, 6, 174, lambda q: ank + .02 + .16 * abs(math.sin(q * 10)), (.2, .5, .05, .6, .1, .45, .0), .26, .42, .2, 40, .007)
    for a0, a1 in ((20, 90), (90, 160), (-40, 14), (166, 220)): skirt(B, 'Shade', sha, waist + .02, a0, a1, lambda q: ank + .24 + .1 * math.sin(q * 14), .18, (.1, .4, .0, .5, .15), clear=.07, folds=14, wave=.03)
    for s, sg in (('l', 1), ('r', -1)):
        a = bone['upperarm_' + s][0]
        for k in range(5): d = V3(sg * (.62 - .1 * k), .15 + .05 * k, .6 + .16 * k).normalized(); q = a + V3(sg * (.05 - .035 * k), .02 + .012 * k, .13 + .008 * k); flat(rigid(B, shard('Spire', q - d * .04, q + d * (.3 + .05 * (2 - abs(k - 2))), .034, .028, (0, 1, 0), .16), 'clavicle_' + s, blk)); rigid(B, tube('SpireVein', [q + d * .03, q + d * .2], lambda u: .0055 * (1 - u), 6), 'clavicle_' + s, vio)
        for k in range(3): w = bone['lowerarm_' + s][0].lerp(bone['hand_' + s][0], .25 + .25 * k); flat(rigid(B, shard('ArmFin', w + V3(0, .03, .06), w + V3(-sg * .07, .15, .17 - .03 * k), .026, .016, (1, 0, 0), .2), 'lowerarm_' + s, blk))
    for k in range(9): a = math.radians(90 + 21 * (k - 4)); d = V3(math.cos(a), .1, math.sin(a)); L = .2 + .12 * (k % 2 == 0) - .012 * abs(k - 4) ** 1.4; q = hd + V3(0, .16, .08) + d * .2; flat(rigid(B, shard('Crown', q, q + d * L, .03, .016, (0, 1, 0), .25), 'spine_03', blk)); rigid(B, tube('CrownVein', [q + d * .02 + V3(0, -.014, 0), q + d * L * .7 + V3(0, -.01, 0)], lambda u: .005 * (1 - u) + .001, 6), 'spine_03', red if k % 2 == 0 else vio)
    f0 = B.bvh.ray_cast(V3(0, -1, neck - .165), Y)[0]; [flat(rigid(B, shard('Burst', f0 + V3(math.cos(t) * .07, -.04, math.sin(t) * .08), f0 + V3(math.cos(t) * (.17 + .05 * (k % 2)), -.05, math.sin(t) * (.17 + .05 * (k % 2))), .013, .01, (0, 1, 0), .3), 'spine_03', red if k % 2 else vio)) for k, t in enumerate([2 * math.pi * j / 10 for j in range(10)])]
    B.scale = dict(hand_l=1.16, hand_r=1.16); return B


def forge_au():
    """He builds things. Fire that holds its shape: lattices, girders, scaffolding, all of it load-bearing."""
    B = forge(dict(rock=('2a2c30', '6a7078', 9., .03, 'ffb42a', 6.), iron=('56708a', 'dcecff', .4, .8), brass=('c8993a', 'fff0b8'), hot=('ffe6a0', 'ffb52a', 9.), black=('26323e', '8aa0b4'), lea='4a3a28', flame=('ffc84a', 'ffb02a', 5.), tongues=20, tall=.8, back=.7, horns=.55)); bone, sh, elbow, wrist, waist, ank, neck, hd, c0 = at_marks(B); Y, Z = V3(0, 1, 0), V3(0, 0, 1)
    lat = mat('Lattice', 'ffd27a', 'glow', .2, emit=('ffae2a', 6.)); brn = mat('Strut', '8a949e', 'metal', .3, .95, wear='ffffff', dirt=.7); wht = mat('Enamel', 'e9e6dc', 'paint', .4, wear='8a949e', dirt=.9); cry = mat('FireCrystal', 'ffb84a', 'glass', .06, .1, emit=('ff9a1a', 1.8), wear='fff0c0', dirt=.05)
    def cell(c, r, bn, rot=0., n=6, d=V3(0, 1, 0)):  # a hexagon of solid fire with a brace through it
        u = d.cross(Z).normalized() if abs(d.z) < .9 else V3(1, 0, 0); v = d.cross(u).normalized(); P = [c + (u * math.cos(rot + 2 * math.pi * k / n) + v * math.sin(rot + 2 * math.pi * k / n)) * r for k in range(n)]
        for k in range(n): rigid(B, tube('Edge', [P[k], P[(k + 1) % n]], .0055, 6), bn, lat); rigid(B, blob('Node', P[k], (.0105, .0105, .0105), 2, seg=8, rows=6), bn, brn)
        return P
    for row in range(3):
        for k in range(3 - (row % 2)): c = V3((k - (1 if row % 2 == 0 else .5)) * .19, .26, neck - .02 - .165 * row + .1); cell(c, .1, 'spine_03', math.pi / 6)
    for s, sg in (('l', 1), ('r', -1)):
        a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]; kn = bone['calf_' + s][0]
        sharp(rigid(B, blob('Cap', a + V3(sg * .045, 0, .1), (.11, .12, .045), 2.6, seg=24, rows=10), 'upperarm_' + s, wht), 40)
        for k, (d, r) in enumerate(((V3(sg * .5, .0, 1), .2), (V3(sg * .9, .15, .55), .16), (V3(sg * .2, -.2, 1), .15))): d.normalize(); q = a + V3(sg * .04, 0, .11); flat(rigid(B, shard('Crystal', q, q + d * r, .032, .03, (0, 1, 0), .45), 'upperarm_' + s, cry))
        for k in range(3): c = e.lerp(w, .2 + .28 * k); cell(c, .105, 'lowerarm_' + s, k * .5, 6, V3(1, 0, 0))
        for k in range(3): p = [e.lerp(w, .2 + .28 * k) + V3(0, math.cos(t) * .105, math.sin(t) * .105) for t in (k * .5, k * .5 + 2.1, k * .5 + 4.2)]; n_ = [e.lerp(w, min(.9, .48 + .28 * k)) + V3(0, math.cos(t) * .09, math.sin(t) * .09) for t in (k * .5 + 1, k * .5 + 3.1, k * .5 + 5.2)]; [rigid(B, tube('Brace', [a_, b_], .0042, 5), 'lowerarm_' + s, lat) for a_, b_ in zip(p, n_)]
        rigid(B, box('KneeCap', V3(kn.x, kn.y - .105, kn.z + .02), (.09, .03, .1), bevel=.012), 'calf_' + s, wht)
    f0 = B.bvh.ray_cast(V3(0, -1, neck - .165), Y)[0]; rigid(B, tube('Suppressor', [f0 + V3(math.cos(t) * .09, -.03, math.sin(t) * .1) for t in [2 * math.pi * k / 8 for k in range(8)]], .012, 8, True), 'spine_03', wht); cell(f0 + V3(0, -.052, 0), .078, 'spine_03', 0.)
    rigid(B, box('ToolRoll', V3(.17, -.05, waist - .06), (.05, .15, .13), bevel=.014), 'pelvis', wht); [rigid(B, tube('Tool', [V3(.19, -.1 + .035 * k, waist - .05), V3(.195, -.1 + .035 * k, waist + .06)], .009, 8), 'pelvis', brn) for k in range(4)]
    return B


def forge_sup():
    """Fire as an art form. He has never burned anything he did not mean to, and he has never once been sorry."""
    B = forge(dict(rock=('3a2a1c', 'a88a5a', 10., .03, 'fff0c0', 6.), iron=('e6ddc8', 'ffffff', .28, .55), brass=('d8a83a', 'fff4c0'), hot=('ffffff', 'fff0c0', 10.), black=('c09a48', 'fff0c0'), lea='6a1c22', flame=('fff0b0', 'ffe08a', 5.), tongues=46, tall=1.15, back=1.9, horns=.0)); bone, sh, elbow, wrist, waist, ank, neck, hd, c0 = at_marks(B); Y, Z = V3(0, 1, 0), V3(0, 0, 1)
    gold = mat('Gilt', 'e0ae3c', 'metal', .16, 1., wear='fff6c8', dirt=.35); red = mat('Mantle', '9a1420', 'cloth', .75, var=.15, wear='ff8a7a', dirt=.3, fab='cotton_jersey', bump=.8); glo = mat('WhiteFire', 'ffffff', 'glow', .2, emit=('ffe9b0', 8.))
    cape(B, red, neck + .03, 14, 166, lambda q: ank + .08, (.0, .02), .2, .3, .17, 30, .008)
    for s, sg in (('l', 1), ('r', -1)):  # a lion on each shoulder, mouth open
        a = bone['upperarm_' + s][0]; c = a + V3(sg * .07, -.02, .12); bn = 'upperarm_' + s; sharp(rigid(B, blob('LionHead', c, (.066, .074, .062), 2.5, seg=22, rows=14), bn, gold), 45); sharp(rigid(B, blob('Muzzle', c + V3(sg * .02, -.07, -.012), (.036, .036, .028), 2.6, seg=16, rows=10), bn, gold), 45); rigid(B, blob('Jaw', c + V3(sg * .02, -.062, -.05), (.03, .034, .013), 2.6, seg=14, rows=8), bn, gold); rigid(B, blob('Throat', c + V3(sg * .02, -.06, -.032), (.026, .03, .012), 2, seg=12, rows=8), bn, glo)
        for e_ in (1, -1): rigid(B, blob('LionEye', c + V3(sg * .012 + e_ * .028, -.066, .018), (.0085, .006, .007), 2, seg=10, rows=6), bn, glo); flat(rigid(B, shard('Fang', c + V3(sg * .02 + e_ * .018, -.094, -.026), c + V3(sg * .02 + e_ * .018, -.096, -.052), .006, .006, (1, 0, 0), .2), bn, glo)); rigid(B, blob('LionEar', c + V3(e_ * .05, .0, .055), (.018, .012, .02), 2.2, seg=12, rows=8), bn, gold)
        for k in range(16): t = 2 * math.pi * k / 16; d = V3(math.cos(t), .35, math.sin(t)).normalized(); q = c + V3(math.cos(t) * .05, .01, math.sin(t) * .05); flat(rigid(B, shard('Mane', q, q + d * (.1 + .03 * (k % 2)), .018, .01, (0, 1, 0), .3), bn, gold))
    for k in range(7): a = math.radians(90 + 24 * (k - 3)); d = V3(math.cos(a), -.05, math.sin(a)); q = c0 + V3(math.cos(a) * .09, -.06, .03 + math.sin(a) * .085); flat(rigid(B, shard('Diadem', q, q + d * (.15 - .018 * abs(k - 3)), .016, .01, (0, 1, 0), .3), 'Head', gold))
    for k in range(5): a = math.radians(200 + 35 * k); d = V3(math.cos(a), math.sin(a), 0); rigid(B, tube('Filigree', smoothpath([V3(d.x * .17, d.y * .16, waist + .02), V3(d.x * .2, d.y * .2, waist - .06), V3(d.x * .17, d.y * .19, waist - .14)], 4), .006, 6), 'pelvis', gold)
    return B


def forge_88():
    """Blastforge-88. One hand freezes, one hand burns, and she has never needed to pick."""
    B = forge(dict(build=dict(female=1, arm=.008, fore=.008, torso=.008, leg=.008), rock=('22303c', '7aa0b8', 9., .04, 'ff7a2a', 6.), iron=('a9c4d6', 'ffffff', .22, .75), brass=('4a6a86', 'd0ecff'), hot=('c8f4ff', '5ad0ff', 8.), black=('d6ecf6', 'ffffff'), lea='26343e', flame=('6ad8ff', '3cc0ff', 5.), tongues=40, tall=1.1, back=2.3, horns=.8)); bone, sh, elbow, wrist, waist, ank, neck, hd, c0 = at_marks(B); Y, Z = V3(0, 1, 0), V3(0, 0, 1)
    ice = mat('Ice', 'c6ecff', 'glass', .05, .05, emit=('4ab8ff', .9), wear='ffffff', dirt=.05); emb = mat('Ember', 'ff9a4a', 'glow', .2, emit=('ff6a1a', 8.)); emr = mat('EmberRock', '2c1a14', 'rock', .8, wear='7a4a34', cracks=(11, .05, 'ff6a1a', 7., None))
    import random
    r = random.Random(88)
    for s, sg, m, m2 in (('l', 1, ice, ice), ('r', -1, emr, emb)):  # the left side is winter, the right side is not
        a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        for k in range(9): d = V3(sg * r.uniform(.1, .9), r.uniform(-.3, .5), r.uniform(.5, 1.)).normalized(); q = a + V3(sg * r.uniform(-.04, .07), r.uniform(-.06, .06), .1); flat(rigid(B, shard('Growth', q - d * .02, q + d * r.uniform(.12, .28), r.uniform(.018, .034), r.uniform(.016, .028), (0, 1, 0), .35), 'upperarm_' + s, m if k % 3 else m2))
        for k in range(7): q = e.lerp(w, .1 + .12 * k); d = V3(-sg * .5, r.uniform(-.5, .9), .9).normalized(); flat(rigid(B, shard('ArmGrowth', q + d * .04, q + d * r.uniform(.1, .17), .018, .016, (1, 0, 0), .35), 'lowerarm_' + s, m if k % 3 else m2))
        for k, n_ in enumerate(('index', 'middle', 'ring', 'pinky')): t_ = f'{n_}_03_{s}'; p0, p1 = bone[t_][0], bone[t_][1]; d = (p1 - p0).normalized(); flat(rigid(B, shard('Nail', p0, p1 + d * .045, .0105, .0105, (0, 0, 1), .3), t_, m2))
    for a0, a1, m, z in ((20, 88, ice, .2), (92, 160, emr, .2), (-44, 14, ice, .4), (166, 224, emr, .4)):
        n = 7
        for k in range(n): t = math.radians(a0 + (a1 - a0) * (k + .5) / n); d = V3(math.cos(t), math.sin(t), 0); q = V3(d.x * .19, d.y * .16, waist - .02); L = waist - ank - z - .08 * (k % 2); flat(rigid(B, shard('Train', q, q + d * (.12 + .25 * max(0, d.y)) - Z * L, .05, .012, (-d.y, d.x, 0), .3), 'pelvis', m))
    for k in range(5): a = math.radians(90 + 26 * (k - 2)); d = V3(math.cos(a), -.04, math.sin(a)); q = c0 + V3(math.cos(a) * .085, -.07, .03 + math.sin(a) * .08); flat(rigid(B, shard('Tiara', q, q + d * (.16 - .02 * abs(k - 2)), .017, .012, (0, 1, 0), .35), 'Head', ice if k >= 2 and k != 0 else emb))
    B.scale = dict(hand_l=1.02, hand_r=1.02); return B


def forge_666():
    """In this universe the furnace was already down there, and something came up through it."""
    B = forge(dict(build=dict(arm=.03, fore=.03, torso=.034, leg=.02), rock=('3a0a0a', '8a2a22', 7.5, .05, 'ff2a0a', 8.), iron=('1c0e0e', '8a4038', .6, .7), brass=('5a1410', 'e0604a'), hot=('fff07a', 'ffd02a', 10.), black=('1e1512', '8a7060'), lea='1c0c0a', flame=('ff2a10', 'ff1a08', 6.), tongues=30, tall=1.2, back=1.2, horns=.0)); bone, sh, elbow, wrist, waist, ank, neck, hd, c0 = at_marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)
    horn = mat('RamHorn', '2a1e18', 'rock', .6, var=.35, wear='b89a78', dirt=1., bump=2.2); web = mat('WingSkin', '5a0f0c', 'leather', .65, var=.3, wear='c84a30', dirt=.6, emit=('ff2000', .12), fab='brown_leather', bump=2., double=True); bonem = mat('WingBone', '1c1010', 'rock', .6, wear='8a5a4a', dirt=.8); hell = mat('Hellfire', 'ffb03a', 'glow', .2, emit=('ff3a08', 9.))
    for sg in (1, -1):
        pts = [c0 + V3(sg * (.085 + .15 * math.sin(t * .62) + .02 * t), .02 + .085 * (1 - math.cos(t)) - .02 * t, .065 + .1 * math.sin(t) - .035 * t) for t in [j * .36 for j in range(15)]]; rigid(B, tube('Ram', smoothpath(pts, 2), lambda u: .046 * (1 - u) ** .7 + .002 + .0035 * math.sin(u * 90), 14), 'Head', horn)
        # wings, half open
        sb = V3(sg * .1, .17, neck - .12); el = sb + V3(sg * .34, .2, .36); tp = el + V3(sg * .36, .14, .16); fing = [tp, el + V3(sg * .52, .2, -.24), el + V3(sg * .34, .22, -.52), el + V3(sg * .1, .18, -.72), sb + V3(sg * .05, .08, -.42)]
        rigid(B, tube('WingArm', [sb, el], lambda u: .03 - .008 * u, 10), 'spine_03', bonem); [rigid(B, tube('WingFinger', smoothpath([el, el.lerp(q, .5) + V3(sg * .03, .04, .05), q], 5), lambda u: .016 * (1 - .8 * u), 8), 'spine_03', bonem) for q in fing[:4]]; flat(rigid(B, shard('WingClaw', el, el + V3(sg * .03, -.05, .15), .02, .018, (1, 0, 0), .2), 'spine_03', horn))
        for i in range(4):  # webbing: each panel sags between its two fingers
            a, b = fing[i], fing[i + 1]; n = 7; V = [[(lambda u, v: el.lerp(a.lerp(b, v), u) + V3(0, .03, 0) * math.sin(math.pi * v) * u + (el - a.lerp(b, v)) * (.2 * math.sin(math.pi * v) * u ** 3))(j / n, k / n) for k in range(n + 1)] for j in range(n + 1)]; vv = [p for r_ in V for p in r_]; o = mesh('Web', vv, [[j * (n + 1) + k, j * (n + 1) + k + 1, (j + 1) * (n + 1) + k + 1, (j + 1) * (n + 1) + k] for j in range(n) for k in range(n)]); apply(o, 'SOLIDIFY', thickness=.006, offset=0); rigid(B, o, 'spine_03', web)
        s = 'l' if sg > 0 else 'r'; a = bone['upperarm_' + s][0]
        for k in range(4): d = V3(sg * (.4 + .2 * k), .3, 1 - .2 * k).normalized(); q = a + V3(sg * (.0 + .03 * k), .03, .11 - .01 * k); flat(rigid(B, shard('Spike', q, q + d * (.2 - .03 * k), .028, .024, (0, 1, 0), .15), 'upperarm_' + s, horn))
    tail = smoothpath([V3(0, .12, waist - .06), V3(.03, .28, waist - .22), V3(-.04, .42, waist - .5), V3(.05, .58, waist - .66), V3(.16, .74, waist - .56), V3(.2, .82, waist - .38)], 4); rigid(B, tube('Tail', tail, lambda u: .046 * (1 - u) ** .8 + .008, 12), 'pelvis', bonem); flat(rigid(B, shard('Barb', tail[-1] - V3(0, 0, .02), tail[-1] + V3(.02, .06, .17), .05, .016, (1, 0, 0), .3), 'pelvis', horn)); rigid(B, tube('TailVein', [p + V3(0, 0, .02 * (1 - k / len(tail))) for k, p in enumerate(tail)], lambda u: .009 * (1 - u) + .002, 6), 'pelvis', hell)
    for k in range(6): q = V3(0, .16 + .02 * math.sin(k), neck - .02 - .075 * k); flat(rigid(B, shard('BackSpike', q, q + V3(0, .13 - .01 * k, .07), .02, .022, (1, 0, 0), .2), 'spine_03' if k < 3 else 'spine_02', horn))
    for k in range(3): flat(rigid(B, shard('Chin', c0 + V3((k - 1) * .03, -.11, -.11), c0 + V3((k - 1) * .045, -.15, -.2 - .03 * (k == 1)), .014, .012, (1, 0, 0), .2), 'Head', horn))
    B.scale = dict(hand_l=1.16, hand_r=1.16); return B


def forge_robo():
    """Perfect Replica, Blastforge pattern. Every flaw removed, including the part that made him interesting."""
    B = forge(dict(build=dict(arm=.022, fore=.02, torso=.026, leg=.014), rock=('0e1114', '4a525a', 14., .02, 'ff2a2a', 5.), iron=('b9c0c8', 'ffffff', .26, .9), brass=('2a2e34', 'a0a8b2'), hot=('ffc0b8', 'ff1e1e', 10.), black=('1c1f24', '8a929c'), lea='17191d', flame=('5ab8ff', '3a9cff', 5.), tongues=0, tall=1., back=1., horns=.0)); bone, sh, elbow, wrist, waist, ank, neck, hd, c0 = at_marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)
    wht = mat('Casing', 'eceef0', 'paint', .3, .1, wear='8a929c', dirt=.5); gun = mat('Servo', '1f2328', 'metal', .3, .95, wear='a8b2bc', dirt=.6); red = mat('Sensor', 'ff9a90', 'glow', .2, emit=('ff1a1a', 10.)); blu = mat('Plasma', 'c0e6ff', 'glow', .2, emit=('4ab0ff', 8.)); org = mat('Stencil', 'e8641a', 'paint', .5, wear='5a3a24', dirt=.8)
    sharp(rigid(B, blob('Crown', c0 + V3(0, .006, .07), (.1, .116, .062), 2.8, seg=30, rows=14), 'Head', wht), 50); rigid(B, box('VisorBar', c0 + V3(0, -.118, .024), (.16, .03, .026), bevel=.008), 'Head', gun); rigid(B, box('VisorLit', c0 + V3(0, -.135, .024), (.13, .008, .009), bevel=.003), 'Head', red); rigid(B, blob('VisorDot', c0 + V3(.032, -.138, .024), (.012, .006, .012), 2, seg=14, rows=8), 'Head', red)
    for sg in (1, -1):
        rigid(B, tube('EarPod', [c0 + V3(sg * .085, .0, .02), c0 + V3(sg * .125, .0, .02)], .042, 20), 'Head', gun); rigid(B, tube('Aerial', [c0 + V3(sg * .115, .0, .04), c0 + V3(sg * .125, .03, .2)], lambda u: .008 * (1 - .6 * u), 7), 'Head', gun); rigid(B, box('Serial', c0 + V3(sg * .1, -.05, .07), (.006, .05, .018), bevel=.002), 'Head', org)
        s = 'l' if sg > 0 else 'r'; a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]; kn, ft = bone['calf_' + s][0], bone['foot_' + s][0]
        sharp(rigid(B, box('Shoulder', a + V3(sg * .05, 0, .08), (.19, .22, .15), bevel=.04), 'upperarm_' + s, wht), 40); rigid(B, box('ShoulderStripe', a + V3(sg * .05, 0, .158), (.05, .2, .008), bevel=.003), 'upperarm_' + s, org); [rigid(B, tube('Pod', [a + V3(sg * (.01 + .042 * k), -.1, .1), a + V3(sg * (.01 + .042 * k), -.118, .1)], .016, 12), 'upperarm_' + s, red if k == 1 else gun) for k in range(3)]
        rigid(B, tube('Cannon', [e.lerp(w, .1) + V3(0, .0, .09), e.lerp(w, 1.02) + V3(0, .0, .09)], lambda u: .036 - .006 * u, 18), 'lowerarm_' + s, gun); rigid(B, tube('CannonLit', [e.lerp(w, 1.02) + V3(0, 0, .09), e.lerp(w, 1.05) + V3(0, 0, .09)], .022, 16), 'lowerarm_' + s, blu); [rigid(B, tube('CannonRing', [e.lerp(w, q) + V3(0, math.cos(t) * .042, .09 + math.sin(t) * .042) for t in [2 * math.pi * k / 18 for k in range(18)]], .006, 6, True), 'lowerarm_' + s, blu if q == .5 else wht) for q in (.3, .5, .7)]
        for y in (-.05, .05): rigid(B, tube('Piston', [V3(kn.x + sg * .07, kn.y + y, kn.z + .02), V3(ft.x + sg * .06, ft.y + y + .02, ft.z + .08)], lambda u: .016 if u < .55 else .009, 10), 'calf_' + s, gun)
        # thrusters where his fire should be
        b = V3(sg * .12, .22, neck - .1); rigid(B, tube('Thruster', [b + Z * .12, b, b - Z * .2, b - Z * .26], lambda u: .05 + .018 * (u > .7), 18), 'spine_03', wht); rigid(B, tube('ThrusterLit', [b - Z * .255, b - Z * .27], .055, 18), 'spine_03', blu); flat(rigid(B, blade('FinW', [(.0, .1), (.22, .22), (.26, .1), (.05, -.1)], b, X * sg, Z, Y, .01, .008), 'spine_03', wht))
    rigid(B, box('Hump', V3(0, .2, neck - .14), (.2, .12, .26), bevel=.03), 'spine_03', gun); [rigid(B, box('Vent', V3(0, .262, neck - .06 - .04 * k), (.12, .01, .016), bevel=.003), 'spine_03', red) for k in range(4)]
    return B


def forge_prime():
    """A planet that learned to make a fist. The ring is real. So are the moons."""
    B = forge(dict(build=dict(arm=.048, fore=.046, torso=.056, leg=.034), rock=('3b4a34', '8a9a6a', 5., .05, 'ff7a1a', 7.), iron=('4a4038', 'a89a80', .85, .05), brass=('5e6a50', 'c0caa0'), hot=('ffd08a', 'ff8a1a', 9.), black=('3a342e', '9a8a74'), lea='2c4250', flame=('a0e0ff', '6ac4ff', 4.), tongues=18, tall=.7, back=.8, horns=.9)); bone, sh, elbow, wrist, waist, ank, neck, hd, c0 = at_marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)
    import random
    r = random.Random(7); moss = mat('Forest', '3f6a2c', 'cloth', .95, var=.4, wear='8ac05a', dirt=.4, fab='rough_linen', bump=2.6); rock = mat('Crust', '5a4c40', 'rock', .9, var=.35, wear='b0a088', dirt=.9, bump=2.6, cracks=(9, .03, 'ff7a1a', 4., None)); sea = mat('Sea', '1a6ab0', 'glass', .08, .1, emit=('1a7ad0', .7), wear='ffffff', dirt=.05); ice = mat('RingIce', 'e0ecf4', 'rock', .6, wear='ffffff', dirt=.3); snow = mat('Snowcap', 'f4f8fa', 'cloth', .9, dirt=.1); moon = mat('Moon', 'b8b4ac', 'rock', .95, var=.35, wear='e8e4dc', dirt=.9, bump=2.4)
    for s, sg in (('l', 1), ('r', -1)):
        a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]; kn = bone['calf_' + s][0]
        for k in range(7):  # a mountain range on each shoulder
            q = a + V3(sg * (-.06 + .035 * k), .05 * math.sin(k * 2.1), .09 - .006 * k); h = .16 + .12 * abs(math.sin(k * 1.7 + 1)); d = V3(sg * .12 * (k - 2), .1 * math.sin(k), 1).normalized(); flat(rigid(B, shard('Peak', q - d * .05, q + d * h, .07, .06, (0, 1, 0), .15), 'clavicle_' + s if k < 2 else 'upperarm_' + s, rock)); flat(rigid(B, shard('Cap', q + d * h * .66, q + d * (h + .012), .03, .027, (0, 1, 0), .1), 'clavicle_' + s if k < 2 else 'upperarm_' + s, snow))
        for k in range(8): q = e.lerp(w, .05 + .12 * k); t = r.uniform(.4, 2.8); d = V3(0, math.cos(t), math.sin(t)); z = r.uniform(.04, .07); rigid(B, blob('Boulder', q + d * .075, (z, z * .9, z * .8), 2.9, seg=8, rows=6), 'lowerarm_' + s, (rock, moss, rock, sea)[k % 4])
        for k in range(5): z = r.uniform(.05, .075); rigid(B, blob('Hill', V3(kn.x + sg * r.uniform(-.03, .07), kn.y + r.uniform(-.09, .06), kn.z - .32 + .1 * k), (z, z, z * .9), 2.8, seg=8, rows=6), 'calf_' + s, moss if k % 2 else rock)
        for k, n_ in enumerate(('index', 'middle', 'ring', 'pinky')): q = bone[f'{n_}_01_{s}'][0]; rigid(B, blob('Knuck', q + V3(0, 0, .012), (.03, .024, .026), 2.9, seg=8, rows=6), 'hand_' + s, rock)
    for k in range(10): t = math.radians(200 + 14 * k); rigid(B, blob('Continent', V3(math.cos(t) * .165, math.sin(t) * .135, waist + .1 + .09 * math.sin(k * 2.3)), (.07, .03, .075), 2.6, seg=10, rows=7), 'spine_01', (rock, moss, rock, sea, moss)[k % 5])
    for k in range(120):  # the ring: dust, ice and rubble, tilted
        t = 2 * math.pi * k / 120 + r.uniform(-.02, .02); R = r.uniform(.5, .74); q = V3(math.cos(t) * R, math.sin(t) * R * .95, waist + .32 + .16 * math.cos(t) + .05 * math.sin(t)); z = r.uniform(.008, .03) * (1.5 if k % 11 == 0 else 1); rigid(B, blob('RingRock', q, (z, z * .8, z * .7), 2.8, seg=6, rows=4), 'spine_02', (ice, rock, ice, moon)[k % 4])
    for (x, y, z, R) in ((.62, .2, neck + .22, .085), (-.58, .3, neck + .02, .055), (.1, .56, neck + .36, .045)): rigid(B, blob('Moon', V3(x, y, z), (R, R, R), 2, seg=20, rows=12), 'spine_03', moon)
    for k in range(9): a = 2 * math.pi * k / 9; q = c0 + V3(math.cos(a) * .075, math.sin(a) * .085, .09); flat(rigid(B, shard('CrownPeak', q, q + V3(math.cos(a) * .04, math.sin(a) * .04, .13 + .05 * (k % 2)), .034, .03, (-math.sin(a), math.cos(a), 0), .2), 'Head', rock)); flat(rigid(B, shard('CrownSnow', q + V3(math.cos(a) * .026, math.sin(a) * .026, .085 + .04 * (k % 2)), q + V3(math.cos(a) * .041, math.sin(a) * .041, .136 + .05 * (k % 2)), .015, .014, (-math.sin(a), math.cos(a), 0), .1), 'Head', snow))
    B.scale = dict(hand_l=1.3, hand_r=1.3); return B


def forge_weak():
    """Blastforge-447. Power level: negligible. Up to two whole candles now, and he made the helmet himself."""
    B = Body('dark', dict(arm=-.012, fore=-.012, torso=-.012, leg=-.01, soft=2)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .092); eyes_brows(B, '15100d')
    hood = mat('Hoodie', 'd8741e', 'cloth', .95, var=.2, wear='ffc890', dirt=1., fab='cotton_jersey', bump=1.3); jean = mat('Jeans', '33465e', 'cloth', .9, wear='90a8c4', dirt=.9, fab='denim_fabric', bump=1.4); card = mat('Cardboard', 'a87c4c', 'cloth', .95, var=.25, wear='d8b488', dirt=.9, fab='rough_linen', bump=.8); tape = mat('DuctTape', '9aa0a6', 'paint', .4, .3, wear='e0e4e8', dirt=.6); pen = mat('Marker', '161414', 'paint', .8, dirt=.1); towel = mat('Towel', 'b02430', 'cloth', .95, var=.2, wear='ff9a9a', dirt=.7, fab='rough_linen', bump=2.); wax = mat('Wax', 'f0e8d4', 'paint', .5, dirt=.2, emit=('ffb060', .15)); shoe = mat('Sneaker', 'e8e4da', 'leather', .7, wear='8a8478', dirt=1.2); foil = mat('Foil', 'c8ccd0', 'metal', .2, 1., wear='ffffff', dirt=.3); flame = mat('Flame', 'ff9a2a', 'glow', .6, emit=('ff7a14', 5.)); flame['keep'] = 1; hair = mat('Hair', '1a1210', 'leather', .9, var=.2, dirt=.1)
    p = shell(B, 'Jeans', lambda c, i: ank + .0 < c.z < waist + .03 and leg(B, i) > .3, lambda c, i: .014 + .018 * max(0, min(1, (waist - .05 - c.z) / .25)), 5, hems=8); drape(B, p, 11, .018, lambda c: 1 if c.z > waist - .05 else 0, bend=1.1, stiff=8); finish(B, p, jean, .005, .3, .005)
    jk = shell(B, 'Hoodie', lambda c, i: waist - .09 < c.z < neck + .01 and abs(c.x) < wrist - .01 and headw(B, i) < .4, lambda c, i: .026 + .016 * max(0, min(1, (neck - .1 - c.z) / .3)), 6, hems=8); drape(B, jk, 13, .024, lambda c: 1 if abs(c.x) > wrist - .05 or c.z > neck - .04 else 0, bend=1., stiff=8); finish(B, jk, hood, .007, .3, .005); roll(B, 'HoodDown', ((.084, .03), (.12, .05), (.15, .0), (.13, -.05)), .05, hood, neck - .005, 1.2, 1.2)
    lay = Lay(tree_of(B, [jk])); f = lambda x, z, k: (lay.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.16, z)) + V3(0, -k, 0)
    # chest plate: a pizza box, a core drawn on it in marker
    c = f(0, neck - .18, .016); rigid(B, box('PizzaBox', c, (.25, .022, .25), bevel=.003), 'spine_03', card); [rigid(B, tube('Ring', [c + V3(math.cos(t) * R, -.0125, math.sin(t) * R) for t in [2 * math.pi * k / 22 for k in range(22)]], .0035, 5, True), 'spine_03', pen) for R in (.05, .075)]; [flat(rigid(B, shard('Scribble', c + V3((k - 1) * .022, -.013, -.035), c + V3((k - 1) * .03, -.013, .035 - .012 * abs(k - 1)), .008, .002, (1, 0, 0), .4), 'spine_03', pen)) for k in range(3)]
    for sx in (1, -1): strap(B, [f(sx * .09, neck - .075 + .012 * k, .004) for k in range(5)], .034, tape, [jk], .01, .004, bone='spine_03', reach=.2); strap(B, [f(sx * (.12 + .012 * k), neck - .25, .004) for k in range(6)], .034, tape, [jk], .01, .004, bone='spine_02', reach=.2); rigid(B, tube('String', smoothpath([f(sx * .035, neck - .02, .012), f(sx * .04, neck - .05, .03)], 4), .004, 6), 'spine_03', shoe)
    for s, sg in (('l', 1), ('r', -1)):
        a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]; rigid(B, box('BoxShoulder', a + V3(sg * .05, 0, .085), (.15, .17, .05), bevel=.003), 'upperarm_' + s, card); rigid(B, box('BoxTape', a + V3(sg * .05, 0, .112), (.03, .175, .004), bevel=.001), 'upperarm_' + s, tape); flat(rigid(B, shard('PaperSpike', a + V3(sg * .09, 0, .1), a + V3(sg * .14, 0, .21), .03, .028, (0, 1, 0), .05), 'upperarm_' + s, card)); strap(B, limb_ring(e, w, .55, .1), .11, foil, [jk], .008, .006, True, reach=.09); boot(B, s, shoe, shoe, hood, .05, .98, 5)
    cape(B, towel, neck + .01, 34, 146, lambda q: waist - .22, (.0, .01), .12, .1, .13, 16, .01)
    hairdo(B, c0, lambda d: d.z > .0 - .5 * max(0, d.y) and d.z < .6 and not (d.y < -.6 and d.z < .45), 260, lambda q, w_: V3(q.x * 8 + math.sin(w_ * 9), q.y * 6 + .4, -.2), lambda d: .07, .013, (hair,), 5, .008, 7, .7)
    # the helmet: cereal box, paper horns, and the two candles
    hb = c0 + V3(0, .005, .075); rigid(B, box('BoxLid', hb + Z * .05, (.2, .225, .014), bevel=.003), 'Head', card); [rigid(B, box('BoxSide', hb + V3(x, y, 0), (sx, sy, .1), bevel=.003), 'Head', card) for x, y, sx, sy in ((.095, 0, .01, .225), (-.095, 0, .01, .225), (0, -.108, .2, .01), (0, .108, .2, .01))]; rigid(B, box('BoxTape', hb + V3(0, -.114, .03), (.204, .004, .024), bevel=.001), 'Head', tape)
    for sx in (1, -1): flat(rigid(B, shard('Angry', hb + V3(sx * .015, -.1145, -.02), hb + V3(sx * .075, -.1145, .008), .009, .002, (0, 0, 1), .4), 'Head', pen)); hp = [hb + V3(sx * .1, 0, .02), hb + V3(sx * .15, .0, .05), hb + V3(sx * .165, -.01, .12)]; rigid(B, tube('PaperHorn', smoothpath(hp, 5), lambda u: .026 * (1 - u) + .002, 8), 'Head', card)
    def candle(q, h, bn, d=Z): rigid(B, tube('Candle', [q, q + d * h], .013, 12), bn, wax); rigid(B, tube('Wick', [q + d * h, q + d * (h + .014)], .0025, 5), bn, pen); rigid(B, tube('Flame', [q + d * (h + .008) + Z * (.085 * t) for t in [j / 9 for j in range(10)]], lambda t: max(.0008, .017 * (1 - t) ** .9 * (.45 + 2.2 * t)), 8), bn, flame)
    candle(hb + V3(.045, 0, .057), .07, 'Head'); candle(hb + V3(-.045, 0, .057), .05, 'Head'); [rigid(B, blob('Drip', hb + V3(x, .0, .06), (.022, .022, .007), 2.2, seg=12, rows=6), 'Head', wax) for x in (.045, -.045)]
    g0, U, L, N = held(B, 'r'); rigid(B, tube('Sparkler', [g0 - N * .05, g0 + N * .27], .0035, 6), 'hand_r', foil); [rigid(B, tube('Spark', [g0 + N * .27, g0 + N * .27 + V3(math.cos(k * 2.4) * .05, math.sin(k * 2.4) * .05, .05 * math.cos(k * 1.3))], lambda u: .003 * (1 - u) + .0005, 4), 'hand_r', wax) for k in range(10)]
    B.obj.name = 'Body'; B.scale = {}; return B


def atomic():
    """Half of him is running too hot and half too cold, and the armour is the only thing holding the argument together."""
    B = Body('dark', dict(arm=.024, fore=.022, torso=.03, leg=.02, soft=2)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '120d0b', ('ffffff', 3.))
    under = mat('Under', '15171c', 'leather', .6, wear='4c525e', dirt=.5, fab='fabric_leather_02', bump=1.1); red = mat('RedPlate', 'a8201a', 'paint', .35, .35, wear='ffb09a', dirt=.9, bump=.9); blue = mat('BluePlate', '1b4fb8', 'paint', .35, .35, wear='a8d0ff', dirt=.9, bump=.9); gun = mat('Gunmetal', '24272d', 'metal', .35, .95, wear='c0c6d0', dirt=.9); steel = mat('Steel', '9aa2ac', 'metal', .25, 1., wear='ffffff', dirt=.7); hot = mat('Hot', '3a0c04', 'metal', .3, .3, emit=('ff4a22', 4.6)); cold = mat('Cold', '04163a', 'metal', .3, .3, emit=('2e9dff', 4.8)); core = mat('Core', 'ffffff', 'glow', .2, emit=('fff2dc', 7.)); yel = mat('Hazard', 'e0b21e', 'paint', .5, wear='3a3420', dirt=1.)
    sk = shell(B, 'Undersuit', lambda c, i: ank - .07 < c.z < neck + .03 and headw(B, i) < .5, .006, 2, cover=True, hems=6); finish(B, sk, under, .003, .22, .003, 0)
    PL = lambda n, pick, off, seeds, m, **k: plates(B, n, pick, off, seeds, m, **{**dict(sm=5, gap=.008, thick=.018, bev=.006), **k})
    for sg, m, g in ((1, red, hot), (-1, blue, cold)):
        s = 'l' if sg > 0 else 'r'; kn, ft, th = bone['calf_' + s][0], bone['foot_' + s][0], bone['thigh_' + s][0]; a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        PL('Chest', lambda c, i, sg=sg: c.x * sg > .004 and waist + .18 < c.z < neck - .02 and abs(c.x) < sh + .0 and headw(B, i) < .3 and not armw(B, i) > .5, .036, [V3(sg * .12, -.2, neck - .1), V3(sg * .12, -.2, neck - .24), V3(sg * .12, .2, neck - .14)], m)
        PL('Abs', lambda c, i, sg=sg: c.x * sg > .004 and waist + .03 < c.z < waist + .175 and not armw(B, i) > .5, .022, [V3(sg * x, y, waist + .06 + .07 * k) for k in range(2) for x, y in ((.06, -.2), (.16, 0.), (.06, .2))], m)
        PL('Thigh', lambda c, i, sg=sg: c.x * sg > .03 and kn.z + .09 < c.z < waist - .08 and leg(B, i) > .5, .028, [V3(th.x, -.15, (kn.z + waist) / 2), V3(th.x + .12 * sg, .05, (kn.z + waist) / 2)], m); PL('Shin', lambda c, i, sg=sg: c.x * sg > 0 and ank + .06 < c.z < kn.z - .04 and leg(B, i) > .5, .03, [V3(ft.x, -.14, ank + .2), V3(ft.x, .14, ank + .2)], m)
        PL('Knee', lambda c, i, sg=sg: c.x * sg > 0 and kn.z - .05 < c.z < kn.z + .08 and c.y < kn.y and leg(B, i) > .5, .042, [V3(kn.x, -.1, kn.z)], gun)
        PL('Upper', lambda c, i, sg=sg: a.x * sg + .07 < c.x * sg < elbow - .03 and armw(B, i) > .5, .022, [a.lerp(e, .55) + V3(0, y, 0) for y in (-.08, .08)], gun); PL('Fore', lambda c, i, sg=sg: elbow + .04 < c.x * sg < wrist - .005 and armw(B, i) > .5, .034, [e.lerp(w, .5) + V3(0, y, z) for y, z in ((-.08, 0), (.08, 0), (0, .08))], m)
        g_ = shell(B, 'Glove', lambda c, i, sg=sg: c.x * sg > wrist - .01 and armw(B, i) > .5, .012, 1, cover=True, hems=4); finish(B, g_, gun, .004, .14, .002, 0); boot(B, s, under, gun, m, .14, 1.24, 0)
        for k in range(3): lame(B, a + V3(sg * (-.006 + .044 * k), 0, .03 - .018 * k), sg, .142 - .008 * k, .1, 'upperarm_' + s, m if k != 1 else gun, g, 112, .024, .03, .005)
        for q in (.2, .5, .8): strap(B, limb_ring(e, w, q, .13), .016, g, [sk], .045, .006, True, reach=.1)
        strap(B, limb_ring(kn, ft, .35, .085), .016, g, [sk], .018, .006, True, reach=.06)
        for k in range(3): q = V3(sg * (.07 + .045 * k), .17, neck - .05 - .03 * k); rigid(B, tube('Rod', [q, q + V3(sg * .03, .08, .09), q + V3(sg * .05, .11, .24 - .04 * k)], .02, 14), 'spine_03', gun); rigid(B, tube('RodTip', [q + V3(sg * .05, .11, .24 - .04 * k), q + V3(sg * .052, .112, .3 - .04 * k)], .016, 14), 'spine_03', g)
        rigid(B, blob('Ear', hd + V3(sg * .088, .0, .09), (.022, .04, .04), 2.4, seg=18, rows=10), 'Head', gun); rigid(B, blob('EarGlow', hd + V3(sg * .105, .0, .09), (.01, .022, .022), 2, seg=14, rows=8), 'Head', g)
    lay = Lay(tree_of(B, [sk])); c = (lay.ray_cast(V3(0, -1, neck - .17), Y)[0] or V3(0, -.15, neck - .17)) + V3(0, -.05, 0)
    rigid(B, blob('CoreBall', c + V3(0, -.012, 0), (.036, .026, .036), 2, seg=22, rows=14), 'spine_03', core); rigid(B, tube('CoreRim', [c + V3(math.cos(t) * .066, .01, math.sin(t) * .066) for t in [2 * math.pi * k / 30 for k in range(30)]], .016, 9, True), 'spine_03', steel)
    for k, m in ((0, hot), (1, cold), (2, core)):  # three orbits that never touch
        a = k * math.pi / 3 + .3; u = V3(math.cos(a), 0, math.sin(a)); v = V3(-math.sin(a) * .36, -.55, math.cos(a) * .36); rigid(B, tube('Orbit', [c + V3(0, -.02, 0) + u * math.cos(t) * .125 + v * math.sin(t) * .125 for t in [2 * math.pi * j / 40 for j in range(40)]], .0042, 7, True), 'spine_03', m); rigid(B, blob('Electron', c + V3(0, -.02, 0) + u * math.cos(1 + k) * .125 + v * math.sin(1 + k) * .125, (.013, .013, .013), 2, seg=12, rows=8), 'spine_03', m)
    belt(B, girdle(B, waist + .01, .075, .02, [sk]), .06, .018, gun); [rigid(B, box('Haz', V3(x, -.19, waist + .01), (.03, .02, .05), bevel=.005), 'pelvis', yel) for x in (-.1, -.05, .05, .1)]; roll(B, 'Gorget', ((.1, .0), (.14, .05), (.15, .02), (.13, -.02)), .04, gun, neck + .0, .3, .3)
    cap = shell(B, 'Helm', lambda c, i: headw(B, i) > .4 and c.z > hd.z + .0 and not (c.y < hd.y - .03 and abs(c.x) < .062 and c.z < hd.z + .135), .02, 4, hems=8); finish(B, cap, gun, .008, .2, .005, trim=(steel, .005))
    flat(rigid(B, blade('CrestL', [(-.1, .12), (.0, .19), (.13, .16), (.1, .1), (-.02, .13)], V3(.014, hd.y, hd.z + .03), Y, Z, X, .008, .007), 'Head', hot)); flat(rigid(B, blade('CrestR', [(-.1, .12), (.0, .19), (.13, .16), (.1, .1), (-.02, .13)], V3(-.014, hd.y, hd.z + .03), Y, Z, X, .008, .007), 'Head', cold))
    B.obj.name = 'Body'; B.scale = dict(hand_l=1.16, hand_r=1.16); return B


def oblivion():
    """What is left when everything else has been eaten. Armour that cracked a long time ago and something very bright behind it."""
    B = Body('dark', dict(arm=.03, fore=.036, torso=.036, leg=.016, soft=1)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09)
    void = mat('Void', '050509', 'glass', .5, var=.3, dirt=.3, bump=2., cracks=(9, .02, 'dfeaff', 3.2, None)); plate = mat('Plate', '17171c', 'rock', .55, .5, wear='7a7f90', dirt=.9, bump=2.2, cracks=(13, .016, 'eef4ff', 5., None)); shroud = mat('Shroud', '08080c', 'cloth', .95, var=.4, wear='2a2c38', fab='rough_linen', bump=2.4); light = mat('Light', 'ffffff', 'glow', .2, emit=('eaf2ff', 8.)); claw = mat('Claw', '0c0c11', 'metal', .2, .9, wear='c8d2ea', dirt=.4)
    B.obj.data.materials.clear(); B.obj.data.materials.append(void)
    for o in B.face: D.objects.remove(o)
    B.face = []
    PL = lambda n, pick, off, seeds, m=plate, **k: plates(B, n, pick, off, seeds, m, **{**dict(sm=3, gap=.014, thick=.022, bev=.005), **k})
    import random
    r = random.Random(4)
    PL('Chest', lambda c, i: waist + .1 < c.z < neck and abs(c.x) < sh + .02 and headw(B, i) < .3 and not armw(B, i) > .5, .03, [V3(r.uniform(-.2, .2), sy * .2, waist + .12 + r.random() * .36) for sy in (-1, 1) for _ in range(9)])
    for s in 'lr':
        sg = 1 if s == 'l' else -1; kn, ft, th = bone['calf_' + s][0], bone['foot_' + s][0], bone['thigh_' + s][0]; a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        PL('Fore', lambda c, i, sg=sg: elbow + .01 < c.x * sg < wrist + .01 and armw(B, i) > .5, .034, [e.lerp(w, .2 + .3 * k) + V3(0, y, z) for k in range(3) for y, z in ((-.08, 0), (.08, .02), (0, .09))]); PL('Shin', lambda c, i, sg=sg: c.x * sg > 0 and ank + .02 < c.z < kn.z + .08 and leg(B, i) > .5, .026, [V3(ft.x + .04 * (k % 2) * sg, -.14 + .28 * (k % 2), ank + .08 * k + .03) for k in range(6)]); PL('Foot', lambda c, i, sg=sg: c.x * sg > 0 and c.z < ank + .01 and leg(B, i) > .5, .016, [V3(ft.x, y, .05) for y in (-.17, -.06, .05)], claw)
        for k in range(4): lame(B, a + V3(sg * (-.02 + .046 * k), 0, .05 - .02 * k), sg, .16 - .012 * k, .11, 'upperarm_' + s, plate, None, 116, .03, .034, .006)
        for k in range(6): d = V3(sg * (.3 + .2 * (k % 3)), .25 - .1 * (k % 2), .95).normalized(); q = a + V3(sg * (-.06 + .035 * k), .05 - .04 * (k % 3), .1 - .01 * k); flat(rigid(B, shard('Spire', q - d * .04, q + d * (.34 - .05 * abs(k - 2)), .026, .02, (0, 1, 0), .2), 'upperarm_' + s, claw))
        for k in range(4): q = e.lerp(w, .1 + .24 * k) + V3(0, .05, .05); flat(rigid(B, shard('Fin', q, q + V3(-sg * .06, .12, .13), .022, .014, (1, 0, 0), .2), 'lowerarm_' + s, claw))
        for n_ in ('thumb', 'index', 'middle', 'ring', 'pinky'):  # hands made for taking things out of the world
            tipn = f'{n_}_03_{s}'; 
            if tipn not in bone: continue
            p0, p1 = bone[tipn][0], bone[tipn][1]; d = (p1 - p0).normalized(); flat(rigid(B, shard('Claw', p0 - d * .01, p1 + d * (.085 if n_ != 'thumb' else .06) - Z * .02, .0135, .015, (0, 0, 1), .25), tipn, claw))
    for k in range(18):  # shroud that comes apart as it falls
        a0 = 360 * k / 18; an = math.radians(a0); d = V3(math.cos(an), math.sin(an), 0); q = V3(d.x * .2, d.y * .15, waist + .04); L = .5 + .36 * r.random(); flat(rigid(B, shard('Rag', q, q + d * (.16 + .1 * r.random()) - Z * L, .05 + .02 * r.random(), .008, (-d.y, d.x, 0), .35), 'pelvis' if k % 2 else ('thigh_l' if d.x > 0 else 'thigh_r'), shroud))
    cape(B, shroud, neck + .02, 8, 172, lambda q: ank + .1 + .2 * abs(math.sin(q * 9)), (.2, .5, .05, .6, .1, .45, .0), .24, .3, .16, 34, .006)
    c = V3(0, -.19, neck - .2); flat(rigid(B, shard('Wound', c + V3(.05, 0, .14), c - V3(.06, 0, .2), .03, .014, (1, 0, 0), .45), 'spine_03', light)); [flat(rigid(B, shard('Split', c + V3(x, .0, z), c + V3(x * 2.6, .012, z * 1.9), .01, .008, (0, 0, 1), .2), 'spine_03', light)) for x, z in ((.05, .05), (-.05, .03), (.045, -.06), (-.05, -.07))]
    # no face: a smooth dark mask, two slots, and an eclipse standing behind it
    hood = shell(B, 'Mask', lambda c, i: headw(B, i) > .35, .022, 8, hems=8); finish(B, hood, claw, .008, .2, .005); ht = Lay(tree_of(B, [hood])); hp = lambda x, z: (ht.ray_cast(V3(x, -1, z), Y)[0] or V3(x, hd.y - .12, z))
    for sg in (1, -1): rigid(B, tube('Eye', [hp(sg * (.018 + .011 * k), hd.z + .088 + .005 * k) + V3(0, -.001, 0) for k in range(5)], lambda q: .0068 * math.sin(math.pi * min(.95, max(.08, q))) ** .6, 7), 'Head', light)
    ec = hd + V3(0, .13, .12); rigid(B, tube('Corona', [ec + V3(math.cos(t) * .24, .0, math.sin(t) * .24) for t in [2 * math.pi * k / 48 for k in range(48)]], lambda q: .011 + .007 * math.sin(q * 40) ** 2, 9, True), 'spine_03', light); rigid(B, blob('Eclipse', ec + V3(0, .012, 0), (.226, .012, .226), 2, seg=44, rows=8), 'spine_03', claw)
    for k in range(20): t = 2 * math.pi * k / 20; d = V3(math.cos(t), .1, math.sin(t)); L = .07 + .14 * r.random(); flat(rigid(B, shard('Ray', ec + d * .25, ec + d * (.25 + L), .012, .008, (0, 1, 0), .2), 'spine_03', claw if k % 2 else light))
    for k in range(5): an = math.radians(90 + 30 * (k - 2)); d = V3(math.cos(an), .15, math.sin(an)); q = c0 + V3(math.cos(an) * .1, .0, .02 + math.sin(an) * .11); flat(rigid(B, shard('Horn', q, q + d * (.2 - .03 * abs(k - 2)), .02, .016, (0, 1, 0), .2), 'Head', claw))
    B.obj.name = 'Body'; B.scale = dict(hand_l=1.3, hand_r=1.3); return B


def ante():
    """Controls the odds and will bet you he doesn't. Waistcoat, rolled sleeves, a deck that is never short a card when it matters."""
    B = Body('dark', dict(arm=-.004, fore=-.004, torso=-.008, leg=-.003, soft=2)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '17100c', ('3dffa0', 1.4))
    shirt = mat('Shirt', 'e9e2d2', 'cloth', .9, wear='ffffff', dirt=.7, fab='cotton_jersey', bump=1.); vest = mat('Waistcoat', '0d5a3c', 'cloth', .7, var=.2, wear='56b48a', dirt=.5, fab='denim_fabric', bump=1.1); sat = mat('Satin', '141a18', 'cloth', .35, wear='56645e', dirt=.3, fab='cotton_jersey', bump=.6); trs = mat('Trousers', '23252b', 'cloth', .85, wear='6c707c', dirt=.7, fab='denim_fabric', bump=1.2); gold = mat('Gold', 'd0a03a', 'metal', .22, 1., wear='ffeab0', dirt=.5); card = mat('Card', 'f4efe2', 'paint', .45, wear='d8ccb0', dirt=.3); back = mat('CardBack', 'b3202c', 'paint', .45, wear='ffb0a8', dirt=.3); glow = mat('Luck', '05301c', 'metal', .3, .3, emit=('35f0a0', 4.2)); red = mat('Pip', 'c8202c', 'paint', .4, dirt=.1); hair = mat('Hair', '150f0d', 'leather', .85, var=.25, wear='30231c', dirt=.1); tipm = mat('HairTip', '1b8a5e', 'leather', .8, var=.3, wear='5cf0b0', dirt=.1); shoe = mat('Shoe', '4a1d12', 'leather', .35, wear='b8694a', dirt=.5)
    p = shell(B, 'Trousers', lambda c, i: ank + .01 < c.z < waist + .03 and leg(B, i) > .3, lambda c, i: .012 + .012 * max(0, min(1, (waist - .05 - c.z) / .3)), 5, hems=8); drape(B, p, 11, .014, lambda c: 1 if c.z > waist - .05 or c.z < ank + .06 else 0, bend=1.3, stiff=10); finish(B, p, trs, .005, .3, .005)
    sl = shell(B, 'Shirt', lambda c, i: waist - .03 < c.z < neck + .02 and abs(c.x) < elbow + .03 and headw(B, i) < .5, lambda c, i: .012 + .014 * max(0, min(1, (abs(c.x) - sh) / .1)), 5, hems=8); drape(B, sl, 11, .016, lambda c: 1 if abs(c.x) > elbow - .01 or c.z < waist + .03 or c.z > neck - .03 else 0, bend=1.1, stiff=8); finish(B, sl, shirt, .005, .3, .004)
    vt = shell(B, 'Waistcoat', lambda c, i: waist - .03 < c.z < neck - .05 and abs(c.x) < sh - .035 and not armw(B, i) > .35 and not (c.y < 0 and abs(c.x) < .075 * max(0, (c.z - waist - .17) / .2)), .03, 5, hems=8); finish(B, vt, vest, .006, .3, .005, trim=(gold, .004))
    # the house coat: never put on properly, never falls off
    coat = mat('HouseCoat', '0b2a20', 'cloth', .75, var=.25, wear='2f7a5c', dirt=.5, fab='cotton_jersey', bump=1.4); lin = mat('CoatSilk', '8e1a24', 'cloth', .35, wear='ff8a80', dirt=.2, fab='cotton_jersey', bump=.5)
    cape(B, coat, neck - .02, 6, 174, lambda f: .3, [.02, .05, .0, .04, .01], .235, .15, .165, thick=.012); cape(B, lin, neck - .035, 9, 171, lambda f: .31, [.02, .05, .0, .04, .01], .2, .11, .118)
    lay = Lay(tree_of(B, [vt, sl])); f = lambda x, z, k: (lay.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.15, z)) + V3(0, -k, 0)
    [rigid(B, blob('Button', f(0, waist + .03 + .05 * k, .004), (.009, .006, .009), 2, seg=12, rows=6), 'spine_01' if k < 2 else 'spine_02', gold) for k in range(4)]
    for sx in (1, -1): flat(rigid(B, shard('Bow', V3(0, f(0, neck - .01, .01).y, neck - .005), V3(sx * .075, f(0, neck - .01, .0).y, neck + .0), .026, .012, (0, 0, 1), .8), 'neck_01', sat)); flat(rigid(B, shard('Collar', V3(sx * .02, f(0, neck, .0).y + .01, neck + .01), V3(sx * .07, f(0, neck, .0).y + .012, neck - .035), .022, .006, (1, 0, 0), .4), 'neck_01', shirt))
    roll(B, 'CollarBand', ((.064, .0), (.07, .035), (.074, .03), (.072, .0)), .012, shirt, neck + .008, .2, .2); rigid(B, blob('Knot', V3(0, f(0, neck - .01, .016).y, neck - .005), (.014, .012, .014), 2.4, seg=12, rows=8), 'neck_01', sat)
    rigid(B, tube('Chain', smoothpath([f(.0, waist + .08, .006), f(.05, waist + .035, .008), f(.1, waist + .03, .008), f(.13, waist + .06, .006)], 5), .0038, 6), 'spine_01', gold); belt(B, girdle(B, waist + .0, .05, .016, [p, vt]), .034, .01, shoe); rigid(B, box('Buckle', f(0, waist, .02), (.045, .012, .036), bevel=.005), 'pelvis', gold)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]; strap(B, limb_ring(a, e, .97, .1), .05, shirt, [sl], .006, .012, True, reach=.1); strap(B, limb_ring(a, e, .55, .1), .022, sat, [sl], .004, .006, True, reach=.1); strap(B, limb_ring(a, e, .55, .1), .006, gold, [sl], .01, .004, True, reach=.1)
        boot(B, s, shoe, sat, gold, .07, .98, 4); ring = bone['ring_01_' + s]; rigid(B, tube('Ring', [ring[0].lerp(ring[1], .5) + V3(0, math.cos(t) * .012, math.sin(t) * .012) for t in [2 * math.pi * k / 12 for k in range(12)]], .003, 6, True), 'ring_01_' + s, gold)
        for k in range(3): q = e.lerp(w, .35 + .2 * k); rigid(B, box('Tucked', q + V3(0, -.0, .05), (.05, .034, .003), bevel=.001), 'lowerarm_' + s, card if k % 2 else back)
        strap(B, limb_ring(e, w, .45, .09), .014, sat, [], .008, .005, True, reach=.08)
    # a fan of cards in the left hand and a few that decided to orbit
    g0, U, L, N = held(B, 'l'); import random
    r = random.Random(11)
    def cardp(c, u, v, bn, k):
        n = u.cross(v).normalized(); R = Matrix((u, v, n)).transposed(); rigid(B, box('Card', c, (.062, .092, .003), R, .001), bn, card); rigid(B, box('CardBack', c - n * .0022, (.054, .084, .002), R, .0008), bn, back); flat(rigid(B, shard('Pip', c + n * .002 - v * .018, c + n * .002 + v * .018, .011, .0015, u, .5), bn, red if k % 2 else sat))
    for k in range(5): t = math.radians(-44 + 22 * k); v = (L * math.cos(t) + U * math.sin(t)).normalized(); cardp(g0 + v * .085 + N * (.004 * k), v.cross(N).normalized(), v, 'hand_l', k)
    for k in range(7):
        t = 2 * math.pi * k / 7 + .4; c = V3(math.cos(t) * .42, .05 + math.sin(t) * .34, waist + .12 + .22 * math.sin(t * 2)); c.y = max(c.y, -.02) if abs(c.x) < .2 else c.y; u = V3(-math.sin(t), math.cos(t), .3 * r.uniform(-1, 1)).normalized(); v = (Z + V3(r.uniform(-.4, .4), r.uniform(-.4, .4), 0)).normalized(); v = (v - u * v.dot(u)).normalized(); cardp(c, u, v, 'spine_01', k)
    hairdo(B, c0, lambda d: d.z > .0 - .55 * max(0, d.y) and not (d.y < -.55 and d.z < .5) and not (abs(d.x) > .86 and d.y < .1 and d.z < .15), 460, lambda q, w: V3(q.x * 8 + 1.2 * math.sin(q.z * 40 + w * 5), q.y * 6 + 1.2 * math.cos(q.x * 37 + w * 4), .6 * math.sin(q.y * 29 + w * 6) + .5), lambda d: .1 + .05 * max(0, d.z), .0165, (hair, tipm, .2), 7, .014, 9, 1.)
    rigid(B, tube('Coin', [V3(.0, 0, 0) + bone['hand_r'][0].lerp(bone['middle_01_r'][0], .9) + V3(0, -.0, .06), bone['hand_r'][0].lerp(bone['middle_01_r'][0], .9) + V3(0, -.0, .066)], .019, 20), 'hand_r', gold); rigid(B, tube('EarRing', [hd + V3(.083, .0 + .012 * math.cos(t), .045 + .012 * math.sin(t)) for t in [2 * math.pi * k / 14 for k in range(14)]], .0024, 6, True), 'Head', gold)
    B.obj.name = 'Body'; B.scale = {}; return B


def farid():
    """Combat engineer, Ghost Unit Twelve. Turns empty rooms into fortresses or traps, and enjoys the second one more than he should."""
    B = Body('dark', dict(arm=.016, fore=.014, torso=.024, leg=.014, soft=2)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '120d0b'); add_hair(B, 'Hair_Beard', '17110e')
    snow = mat('SnowShell', 'd6dbde', 'cloth', .9, var=.3, wear='8f9aa0', dirt=1.2, dust=.3, fab='denim_fabric', bump=1.4); grey = mat('Grey', '5d666c', 'cloth', .9, wear='a8b2b8', dirt=.9, fab='denim_fabric', bump=1.3); plate = mat('Carrier', '3a4247', 'cloth', .8, wear='8d989e', dirt=.9, fab='fabric_leather_02', bump=1.5); gun = mat('Gunmetal', '24282b', 'metal', .4, .9, wear='b4bbc2', dirt=.9); red = mat('RedTape', 'b81f22', 'paint', .55, wear='ffa89a', dirt=.9); led = mat('Led', '3a0404', 'metal', .3, .3, emit=('ff2a24', 5.)); amber = mat('Lens', '3a1e04', 'metal', .06, .3, emit=('ff9a2a', 1.5)); clay = mat('Clay', 'c8bda0', 'paint', .8, wear='efe6cc', dirt=.8); wirem = mat('Wire', 'd02a2a', 'leather', .5); hide = mat('Glove', '2b2622', 'leather', .6, wear='8a7866', dirt=.8, fab='fabric_leather_02', bump=1.2); wool = mat('Wool', '7c1f20', 'cloth', .95, var=.3, wear='d0746c', dirt=.5, fab='rough_linen', bump=2.)
    p = shell(B, 'Trousers', lambda c, i: ank + .03 < c.z < waist + .03 and leg(B, i) > .3, lambda c, i: .018 + .02 * max(0, min(1, (waist - .1 - c.z) / .3)), 5, hems=8); drape(B, p, 11, .018, lambda c: 1 if c.z > waist - .05 or c.z < ank + .1 else 0, bend=1.3, stiff=10); finish(B, p, snow, .006, .3, .005)
    jk = shell(B, 'Smock', lambda c, i: waist - .03 < c.z < neck + .07 and abs(c.x) < wrist - .02 and headw(B, i) < .4, lambda c, i: .022 + .014 * max(0, min(1, (neck - .1 - c.z) / .3)), 5, hems=8); drape(B, jk, 12, .018, lambda c: 1 if c.z < waist + .03 or abs(c.x) > wrist - .08 else 0, bend=1.3, stiff=10); finish(B, jk, snow, .007, .3, .005, trim=(grey, .005))
    skirt(B, 'SmockTail', snow, waist + .04, -62, 242, lambda q: waist - .19 + .015 * math.sin(q * 13), .09, (.0, .03, .01), clear=.045, folds=18, wave=.016)
    plates(B, 'Vest', lambda c, i: waist + .08 < c.z < neck - .05 and abs(c.x) < sh - .03 and not armw(B, i) > .4, .05, [V3(0, -.2, neck - .2), V3(0, .2, neck - .2)], plate, 6, gap=.012, thick=.026, bev=.008)
    lay = Lay(tree_of(B, [jk])); f = lambda x, z, k: (lay.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.18, z)) + V3(0, -k, 0)
    for k in range(4): c = f(-.12 + .08 * k, neck - .32, .055); rigid(B, box('Charge', c, (.062, .038, .1), bevel=.008), 'spine_02', clay); rigid(B, box('Tape', c, (.066, .042, .022), bevel=.004), 'spine_02', red); rigid(B, blob('Led', c + V3(.0, -.022, .034), (.006, .005, .006), 2, seg=10, rows=6), 'spine_02', led)
    rigid(B, tube('Fuse', smoothpath([f(-.12, neck - .27, .07), f(-.06, neck - .22, .075), f(0, neck - .26, .08), f(.07, neck - .2, .075), f(.13, neck - .12, .06)], 5), .0045, 6), 'spine_02', wirem)
    rigid(B, box('Panel', f(.09, neck - .15, .05), (.1, .026, .075), bevel=.008), 'spine_03', gun); rigid(B, box('Screen', f(.09, neck - .15, .064), (.075, .006, .048), bevel=.003), 'spine_03', amber); rigid(B, box('Patch', f(-.09, neck - .14, .05), (.075, .008, .045), bevel=.003), 'spine_03', red)
    belt(B, girdle(B, waist + .02, .08, .026, [jk, p]), .055, .014, hide)
    for x in (-.17, -.1, .1, .17): rigid(B, box('Pouch', f(x, waist - .01, .05), (.06, .046, .09), bevel=.011), 'pelvis', grey); rigid(B, box('Flap', f(x, waist + .03, .054), (.064, .05, .03), bevel=.009), 'pelvis', plate)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; kn, ft = bone['calf_' + s][0], bone['foot_' + s][0]; a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        plates(B, 'Knee', lambda c, i, sg=sg: c.x * sg > 0 and kn.z - .08 < c.z < kn.z + .09 and c.y < kn.y + .0 and leg(B, i) > .5, .07, [V3(kn.x, -.1, kn.z + z) for z in (-.04, .05)], gun, 4, gap=.007, thick=.018, bev=.005); plates(B, 'Elbow', lambda c, i, sg=sg: elbow - .05 < c.x * sg < elbow + .06 and c.z < e.z + .03 and armw(B, i) > .5, .066, [e - Z * .1], gun, 4, gap=.007, thick=.014, bev=.005)
        g = shell(B, 'Glove', lambda c, i, sg=sg: c.x * sg > wrist - .03 and armw(B, i) > .5, .01, 2, cover=True, hems=5); finish(B, g, hide, .004, .16, .003, 0); boot(B, s, grey, gun, plate, .2, 1.14, 6); lame(B, a + V3(sg * .01, 0, .03), sg, .125, .12, 'upperarm_' + s, plate, None, 104, .02, .03, .006); rigid(B, box('ArmTape', a + V3(sg * .075, .0, .135), (.05, .07, .008), bevel=.002), 'upperarm_' + s, red)
    # the pack: everything he needs to leave nothing standing
    bk = V3(0, .22, neck - .2); rigid(B, box('Pack', bk, (.32, .17, .4), bevel=.035), 'spine_03', grey); rigid(B, box('PackTop', bk + Z * .21, (.33, .19, .08), bevel=.03), 'spine_03', snow); rigid(B, tube('Drum', [bk + V3(x, .05, -.25) for x in (-.15, -.145, .145, .15)], .07, 20), 'spine_03', gun); rigid(B, tube('DrumWire', [bk + V3(-.1 + .2 * k / 40, .05 + .074 * math.cos(k * 1.5), -.25 + .074 * math.sin(k * 1.5)) for k in range(41)], .0055, 5), 'spine_03', wirem)
    for sx in (1, -1): c = bk + V3(sx * .2, .0, -.02); rigid(B, tube('Mine', [c - X * sx * .02, c + X * sx * .035], .088, 24), 'spine_03', gun); rigid(B, tube('MineRim', [c + X * sx * .036 + V3(0, math.cos(t) * .07, math.sin(t) * .07) for t in [2 * math.pi * k / 24 for k in range(24)]], .007, 6, True), 'spine_03', red); rigid(B, blob('MineLed', c + X * sx * .04, (.012, .022, .022), 2, seg=14, rows=8), 'spine_03', led)
    rigid(B, tube('Aerial', [bk + V3(-.12, .0, .2), bk + V3(-.14, .03, .5), bk + V3(-.17, .08, .72)], lambda q: .006 * (1 - .6 * q), 6), 'spine_03', gun)
    roll(B, 'Scarf', ((.084, .05), (.112, .06), (.126, .01), (.108, -.03)), .03, wool, neck + .0, 1., 1.)
    helm = shell(B, 'Helmet', lambda c, i: headw(B, i) > .4 and c.z > hd.z + .152 - .1 * max(0, min(1, (c.y - hd.y + .07) / .1)), .03, 6, hems=8); finish(B, helm, snow, .012, .2, .006, trim=(gun, .006)); ht = Lay(tree_of(B, [helm])); q0 = (ht.ray_cast(V3(0, -1, hd.z + .2), Y)[0] or V3(0, -.13, hd.z + .2)); rigid(B, box('Mount', q0 + V3(0, -.012, .005), (.045, .03, .04), bevel=.006), 'Head', gun)
    for sx in (1, -1): q = q0 + V3(sx * .03, -.03, .035); rigid(B, tube('Optic', [q + V3(0, .02, 0), q + V3(0, -.055, .012)], .0215, 18), 'Head', gun); rigid(B, blob('OpticGlass', q + V3(0, -.056, .012), (.017, .005, .017), 2, seg=16, rows=6), 'Head', amber); rigid(B, blob('EarCup', hd + V3(sx * .1, .0, .07), (.028, .042, .05), 2.6, seg=18, rows=10), 'Head', gun)
    # the clacker lives in his right hand
    g0, U, L, N = held(B, 'r'); R = Matrix((U, L, N)).transposed(); rigid(B, box('Clacker', g0 + N * .03, (.038, .05, .13), R, .01), 'hand_r', gun); rigid(B, box('Trigger', g0 + N * .1 + L * .02, (.03, .07, .016), R, .005), 'hand_r', red); rigid(B, blob('ClackLed', g0 + N * .08 - L * .026, (.007, .007, .007), 2, seg=10, rows=6), 'hand_r', led)
    B.obj.name = 'Body'; B.scale = {}; return B


def architect():
    """Gaunt, patient, certain. A suit of living circuitry and a visor full of code; he has notes on your reality."""
    B = Body('light', dict(arm=-.012, fore=-.01, torso=-.016, leg=-.012, soft=2)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09)
    for o in B.face: D.objects.remove(o)
    B.face = []
    suit = mat('Board', '0c1f1c', 'leather', .45, .2, wear='3f7a6c', dirt=.4, fab='fabric_leather_02', bump=.9, cracks=(26, .014, '2affc8', 2.6, None)); coat = mat('Coat', 'e3e6e2', 'cloth', .55, var=.1, wear='ffffff', dirt=.5, fab='cotton_jersey', bump=.7); lin = mat('CoatLining', '10302a', 'cloth', .6, emit=('18b890', .25), fab='cotton_jersey'); blk = mat('Chip', '121415', 'metal', .35, .6, wear='8a9492', dirt=.5); gold = mat('Trace', 'c89b3c', 'metal', .25, 1., wear='ffe6a8', dirt=.3); code = mat('Code', '03241c', 'metal', .2, .2, emit=('38ffce', 5.)); err = mat('Error', '2c0418', 'metal', .2, .2, emit=('ff3c8c', 5.)); glass = mat('Visor', '04100e', 'metal', .04, .9, emit=('0c5a48', .4), wear='ffffff', dirt=.1)
    sk = shell(B, 'Suit', lambda c, i: ank - .07 < c.z < neck + .05 and headw(B, i) < .6, .005, 2, cover=True, hems=6); finish(B, sk, suit, .003, .24, .003, 0); hdsh = shell(B, 'Skull', lambda c, i: headw(B, i) > .3, .014, 7, hems=6); finish(B, hdsh, blk, .006, .2, .004)
    B.obj.data.materials.clear(); B.obj.data.materials.append(suit)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; kn, ft = bone['calf_' + s][0], bone['foot_' + s][0]; a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        boot(B, s, blk, blk, gold, .16, .9, 0)
        for k in range(5): q = e.lerp(w, .12 + .18 * k); rigid(B, box('Chip', q + V3(0, .0, .05), (.05, .05 + .01 * (k % 2), .014), bevel=.003), 'lowerarm_' + s, blk); [rigid(B, tube('Pin', [q + V3(x, sy * .03, .052), q + V3(x, sy * .043, .04)], .0022, 5), 'lowerarm_' + s, gold) for x in (-.016, 0, .016) for sy in (1, -1)]; rigid(B, box('ChipLit', q + V3(0, 0, .059), (.02, .02, .003), bevel=.001), 'lowerarm_' + s, err if k == 3 else code)
        for n_ in ('index', 'middle', 'ring', 'pinky', 'thumb'):
            t_ = f'{n_}_03_{s}'
            if t_ in bone: p0, p1 = bone[t_][0], bone[t_][1]; d = (p1 - p0).normalized(); rigid(B, tube('Stylus', [p0 - d * .005, p1 + d * .035, p1 + d * .05], lambda q: .009 * (1 - .8 * q), 9), t_, blk); rigid(B, blob('Nib', p1 + d * .05, (.0035, .0035, .0035), 2, seg=8, rows=6), t_, code)
        for k in range(3): strap(B, limb_ring(kn, ft, .2 + .25 * k, .1), .007, gold, [sk], .003, .003, True, reach=.08)
    ct = shell(B, 'Coat', lambda c, i: waist + .0 < c.z < neck + .0 and abs(c.x) < wrist - .1 and headw(B, i) < .4 and not (c.y < 0 and abs(c.x) < .05 + .05 * max(0, (c.z - waist) / .4)), lambda c, i: .03, 6, hems=10); finish(B, ct, coat, .008, .3, .006, trim=(gold, .004))
    for nm, a0, a1 in (('TailL', -58, 88), ('TailR', 92, 238)): skirt(B, nm, coat, waist + .05, a0, a1, lambda q: ank + .16, .15, (.0, .01, .0), clear=.062, folds=8, wave=.012, thick=.014); skirt(B, nm + 'In', lin, waist + .04, a0, a1, lambda q: ank + .2, .09, (.0, .01, .0), clear=.008, folds=8, wave=.012, thick=.01)
    lay = Lay(tree_of(B, [sk, ct])); f = lambda x, z, k: (lay.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.13, z)) + V3(0, -k, 0)
    for k in range(6): z = neck - .06 - .062 * k; rigid(B, box('Spine', f(0, z, .006), (.05 - .004 * k, .016, .04), bevel=.005), 'spine_03' if k < 3 else 'spine_02' if k < 5 else 'spine_01', blk); rigid(B, box('SpineLit', f(0, z, .015), (.026 - .002 * k, .004, .012), bevel=.001), 'spine_03' if k < 3 else 'spine_02' if k < 5 else 'spine_01', code)
    for sx in (1, -1):
        for k in range(4): z = neck - .1 - .07 * k; strap(B, [f(sx * (.028 + .05 * t), z - .02 * (t > .5), .004) for t in (0, .25, .5, .75, 1.)], .005, gold, [sk], .004, .003, bone='spine_02', reach=.2)
        flat(rigid(B, blade('Collar', [(.03, .0), (.1, .03), (.13, .2), (.1, .25), (.06, .12)], V3(0, .05, neck - .02), X * sx, Z, Y, .008, .005), 'spine_03', coat))
    # the visor: one sheet of black glass with rows of code running down it
    R = lambda t, z, k=0.: c0 + V3(math.sin(t) * (.1 + k), -math.cos(t) * (.125 + k), z); W = 26; zs = [-.075, -.04, .0, .045, .085]; vv = [R(-1.25 + 2.5 * j / W, z * (1 - .12 * abs(-1.25 + 2.5 * j / W))) for z in zs for j in range(W + 1)]; fc = [[r_ * (W + 1) + j, r_ * (W + 1) + j + 1, (r_ + 1) * (W + 1) + j + 1, (r_ + 1) * (W + 1) + j] for r_ in range(len(zs) - 1) for j in range(W)]; o = mesh('Visor', vv, fc); apply(o, 'SOLIDIFY', thickness=.008, offset=-1); rigid(B, o, 'Head', glass)
    import random
    r = random.Random(3)
    for row in range(9):
        t = -1.05
        while t < 1.0:
            ln = r.uniform(.05, .26); z = .068 - .0165 * row
            if r.random() < .72: rigid(B, tube('Line', [R(t + ln * q, z * (1 - .1 * abs(t)), .0035) for q in (0, .5, 1)], .0026, 5), 'Head', err if r.random() < .1 else code)
            t += ln + .05
    for k in range(7): x = (k - 3) * .022; rigid(B, tube('Fin', [c0 + V3(x, .05, .09), c0 + V3(x * 1.15, .09, .13 + .02 * (k % 2))], .0055, 6), 'Head', gold if k % 2 else blk)
    for k in range(6): an = math.radians(200 + 28 * k + (0 if k < 3 else 0)); q = c0 + V3(math.cos(an) * .06, .07, -.02 + math.sin(an) * .03); rigid(B, tube('Cable', smoothpath([q, q + V3((k - 2.5) * .02, .06, -.08), V3((k - 2.5) * .045, .17, neck - .1)], 4), .0085, 7), 'neck_01', blk)
    for k in range(22):  # pieces of a better world, still loading
        a = 2 * math.pi * k / 22 * 2.4; h = k / 22; q = V3(math.cos(a) * (.34 + .1 * r.random()), .12 + math.sin(a) * .3, waist - .1 + .95 * h); q.y = max(q.y, .1); z = .012 + .03 * r.random(); rigid(B, box('Voxel', q, (z, z, z), bevel=z * .08), 'spine_02', (code, blk, coat, blk, err)[k % 5])
    B.obj.name = 'Body'; B.scale = dict(hand_l=1.06, hand_r=1.06); return B


def prism():
    """She feels what the whole room feels and hands it back as light. Cut glass, white cloth, and every colour there is."""
    B = Body('dark', dict(female=1, arm=-.001, fore=-.002, torso=.0, leg=.0, soft=2)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '1a1210', ('ffffff', 2.6))
    white = mat('White', 'e8e6ec', 'cloth', .6, var=.1, wear='ffffff', dirt=.5, fab='cotton_jersey', bump=.9); ink_ = mat('Ink', '1d2036', 'leather', .55, wear='6a72a8', dirt=.4, fab='fabric_leather_02', bump=1.); silver = mat('Silver', 'c4cad8', 'metal', .14, 1., wear='ffffff', dirt=.35); hair = mat('Hair', 'f1eef6', 'leather', .6, var=.12, wear='ffffff', dirt=.05)
    col = ['ff4d6a', 'ff9a3c', 'ffe14d', '4dff9a', '3cc8ff', '7a6cff', 'e85cff']; gl = [mat('Ray%d' % k, c, 'glow', .08, emit=(c, 2.2)) for k, c in enumerate(col)]; clear = mat('Clear', 'd8ecff', 'glass', .04, .1, emit=('a8c8ff', .5), wear='ffffff', dirt=.05)
    sk = shell(B, 'Suit', lambda c, i: ank - .07 < c.z < neck + .03 and headw(B, i) < .5 and not (abs(c.x) > sh + .05 and abs(c.x) < elbow + .02), .005, 2, cover=True, hems=6); finish(B, sk, ink_, .003, .22, .003, 0)
    tp = shell(B, 'Tunic', lambda c, i: waist - .02 < c.z < neck - .02 and abs(c.x) < sh + .01 and not armw(B, i) > .5 and not (c.y < 0 and abs(c.x) < .05 * max(0, (c.z - neck + .16) / .14)), .014, 5, hems=8); finish(B, tp, white, .006, .28, .005, trim=(silver, .004))
    plates(B, 'Breast', lambda c, i: waist + .17 < c.z < neck - .04 and abs(c.x) < sh - .01 and c.y < .02 and not armw(B, i) > .5, .028, [V3(sx * .09, -.2, neck - .1 - .1 * k) for sx in (1, -1) for k in range(1)] if 0 else [V3(0, -.2, neck - .15)], ink_, 7, gap=.004, thick=.008, bev=.004)
    S = lambda nm, m, a0, a1, zb, g, **k: skirt(B, nm, m, waist + .03, a0, a1, lambda q: zb + .02 * math.sin(q * 11), g, (.0, .05, .01), clear=.03, folds=16, wave=.016, thick=.018, **k)
    S('Back', white, 20, 160, ank + .12, .2); S('SideL', white, -40, 14, ank + .34, .13); S('SideR', white, 166, 220, ank + .34, .13); belt(B, girdle(B, waist + .03, .07, .016, [tp]), .04, .012, silver)
    lay = Lay(tree_of(B, [tp])); f = lambda x, z, k: (lay.ray_cast(V3(x, -1, z), Y)[0] or V3(x, -.14, z)) + V3(0, -k, 0)
    for k in range(7): a = math.radians(200 + 23.3 * k); q = V3(math.cos(a) * .17, math.sin(a) * .15, waist - .02); flat(rigid(B, shard('Drop', q + V3(0, -.03, .03), q + V3(math.cos(a) * .05, -.05, -.2 - .06 * math.sin(k * math.pi / 6)), .021, .016, (1, 0, 0), .3), 'pelvis', gl[k]))
    c = f(0, neck - .16, .034); flat(rigid(B, shard('Heart', c + Z * .075, c - Z * .085, .036, .03, (1, 0, 0), .42), 'spine_03', clear)); [flat(rigid(B, shard('Spread', c + V3(0, -.004, 0) + V3(math.cos(t), 0, math.sin(t)) * .045, c + V3(math.cos(t), .1, math.sin(t)) * .13, .0095, .007, (0, 1, 0), .3), 'spine_03', gl[k])) for k, t in enumerate([math.pi * (1.08 + .14 * j) for j in range(7)])]
    for s in 'lr':
        sg = 1 if s == 'l' else -1; kn, ft = bone['calf_' + s][0], bone['foot_' + s][0]; a, e, w = bone['upperarm_' + s][0], bone['lowerarm_' + s][0], bone['hand_' + s][0]
        boot(B, s, white, silver, silver, .2, .94, 0); plates(B, 'Brace', lambda c, i, sg=sg: elbow + .05 < c.x * sg < wrist - .0 and armw(B, i) > .5, .014, [e.lerp(w, .5) + V3(0, y, 0) for y in (-.06, .06)], silver, 4, gap=.006, thick=.008, bev=.003)
        for k in range(5): q = e.lerp(w, .1 + .18 * k); flat(rigid(B, shard('Facet', q + V3(-sg * .02, 0, .035), q + V3(sg * .03, .03, .12 - .012 * k), .018, .014, (0, 1, 0), .35), 'lowerarm_' + s, gl[(k + (0 if sg > 0 else 3)) % 7]))
        for k in range(6): d = V3(sg * (.55 + .12 * k), .12 - .05 * k, 1.1 - .2 * k).normalized(); q = a + V3(sg * (-.01 + .014 * k), .01 * k - .02, .075 - .012 * k); flat(rigid(B, shard('Mantle', q - d * .03, q + d * (.19 - .018 * abs(k - 2)), .027, .02, (0, 1, 0), .35), 'upperarm_' + s, clear if k % 2 else gl[(k + (1 if sg > 0 else 4)) % 7]))
    # a broken ring of colour that follows her around
    hc = hd + V3(0, .17, .1)
    for k in range(21): t = math.radians(-35 + 250 * k / 20); d = V3(math.cos(t), 0, math.sin(t)); L = .1 + .05 * (k % 3 == 0) + .03 * (k % 2); flat(rigid(B, shard('Halo', hc + d * .25, hc + d * (.25 + L), .017, .012, (0, 1, 0), .35), 'spine_03', gl[k % 7] if k % 3 else clear))
    hairdo(B, c0, lambda d: d.z > .02 - .5 * max(0, d.y) and not (d.y < -.6 and d.z < .5) and not (abs(d.x) > .86 and d.y < .1 and d.z < .1), 460, lambda q, w: V3(q.x * 7 + 1.4 * math.sin(w * 9 + q.y * 30), q.y * 6 + .6 + 1.4 * math.cos(w * 8 + q.x * 30), .9 * math.sin(w * 10 + q.x * 22) + .4), lambda d: .085 + .035 * max(0, d.z), .0135, (hair, gl[6], .05), 9, .014, 9, .8)
    for k in range(3): z = hd.z + .075 - .016 * k; h = B.bvh.ray_cast(V3(.05, -1, z), Y)[0]; flat(rigid(B, shard('Mark', h + V3(0, -.002, .006), h + V3(.004, -.002, -.006), .004, .002, (1, 0, 0), .5), 'Head', gl[k * 2]))
    B.obj.name = 'Body'; B.scale = {}; return B


def locs(B, c0, pick, n, flow, length, width, hair, cuff, seed=3, steps=13):
    """Locs: round, rope-like, each rooted on the scalp and resting on the ones below. Some carry a metal cuff."""
    import random
    r = random.Random(seed)
    for k in range(n):
        z = 1 - 2 * (k + .5) / n; a = 2.39996 * k; d = V3(math.cos(a) * math.sqrt(1 - z * z), math.sin(a) * math.sqrt(1 - z * z), z)
        if not pick(d): continue
        q = B.bvh.ray_cast(c0 + d * .4, -d)
        if not q[0]: continue
        p = q[0] - d * .003; L = length(d) * r.uniform(.82, 1.15); dr = (d * .9 + flow(p, 0) * .5).normalized(); pts = []; w = width * r.uniform(.85, 1.2); lay = w * (1.1 + 2.6 * r.random()); ph = r.uniform(0, 6)
        for i in range(steps):
            u = i / (steps - 1); pts.append(p.copy()); g = flow(p, u) + V3(math.sin(ph + u * 4), math.cos(ph * 1.7 + u * 3), 0) * .12; dr = (dr + g.normalized() * .8).normalized(); p = p + dr * L / (steps - 1); x = B.bvh.find_nearest(p); gap = (p - x[0]).dot(x[1]); need = lay * min(1, u * 4) + .003
            if gap < need: p = p + x[1] * (need - gap)
        rigid(B, tube('Loc', smoothpath(pts, 2), lambda q, w=w, ph=ph: w * (1 + .13 * math.sin(q * 46 + ph)) * (1 if q < .9 else 1 - (q - .9) * 4.5), 7), 'Head', hair)
        if k % 5 == 0: m = int(steps * r.uniform(.5, .8)); rigid(B, tube('Cuff', [pts[m], pts[m].lerp(pts[m + 1], .55)], w * 1.35, 9), 'Head', cuff)


def shipking():
    """The owner's own fighter: an admiral drowned with his fleet and crowned for it. Navy and gold, a torn cape, an anchor in one fist, and the wheel of his ship turning behind his head."""
    B = Body('dark', dict(arm=.016, fore=.014, torso=.02, leg=.008)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '120d0b', ('7ff0ff', 3.2)); B.obj.data.materials.clear(); B.obj.data.materials.append(mat('Skin', 'b39587', 'skin', .44, var=.05, bump=1.25, tex=img(f'{TEX}/T_Superhero_Male_Dark.png', size=2048), nor=img(f'{TEX}/T_Superhero_Male_Normal.png', True, 2048)))
    sea = ('46e6ff', 2.4); coat = mat('Coat', '070e20', 'cloth', .62, wear='24365f', dirt=.45, fab='cotton_jersey', bump=1.1); line = mat('Lining', '5a0c18', 'cloth', .5, wear='8f2a36'); gold = mat('Gold', 'c8912f', 'metal', .26, 1., wear='ffe7a4', dirt=.9, bump=1.2); dark = mat('OldGold', '7d5a22', 'metal', .42, .95, wear='e4bd6a', dirt=1.); vest = mat('Vest', 'd8d0bd', 'cloth', .6, wear='ffffff', dirt=.6, fab='rough_linen', bump=1.); hose = mat('Breeches', '17171c', 'cloth', .7, wear='4b4b58', fab='rough_linen', bump=1.3); lea = mat('Boot', '15110f', 'leather', .4, wear='6b5240', dirt=.8, fab='brown_leather', bump=1.3)
    fur = mat('Ermine', 'dcdcdf', 'cloth', .95, var=.35, wear='ffffff', fab='rough_linen', bump=2.); iron = mat('Anchor', '39434c', 'metal', .5, .85, wear='a5b9c4', dirt=1., bump=1.7); sapph = mat('SeaStone', '1ca9c9', 'glow', .15, emit=sea); hair = mat('Hair', '100c0b', 'cloth', .7, var=.3, wear='3a2c26', dirt=.4, bump=1.6)
    a = shell(B, 'Shirt', lambda c, i: waist - .05 < c.z < neck + .03 and headw(B, i) < .5 and armw(B, i) < .6, .006, 3, hems=8); finish(B, a, vest, .004, .3, .003, trim=(gold, .003)); b = shell(B, 'Breeches', lambda c, i: ank + .1 < c.z < waist + .03 and armw(B, i) < .2, .009, 3, hems=6); finish(B, b, hose, .004, .3, .003)
    jk = jacket(B, 'CoatBody', coat, gold, waist, neck, wrist, sh, lambda c: .05 + .06 * max(0, (c.z - waist) / .4), .02, .014); lapels(B, [jk], line, waist + .05, neck - .02, .04, .07, .1, False)
    for nm, a0, a1 in (('CoatL', -56, 88), ('CoatR', 92, 236)): skirt(B, nm, coat, waist + .05, a0, a1, lambda q: ank + .2 + .05 * math.sin(q * 17) + .05 * math.sin(q * 41), .2, clear=.034, folds=18, wave=.03)
    cape(B, mat('Cape', '0c1226', 'cloth', .72, wear='47e0ff', dirt=.4, fab='rough_linen', bump=1.4), neck - .01, 8, 172, lambda q: ank + .06, tuple(.05 + .09 * ((k * 37 % 11) / 11) for k in range(16)), grow=.24)
    for k in range(34): q = math.radians(-22 + 224 * k / 33); d = V3(math.cos(q), math.sin(q) * .86, 0); c = V3(0, hd.y + .03, neck + .012) + d * .155; flat(soft(B, shard('Fur', c - d * .045 + Z * .05, c + d * (.085 + .02 * (k % 3)) - Z * (.035 + .025 * (k % 2)), .062, .046, tuple(d), .45), fur) or o)
    # epaulettes: a gold shell with a fringe of bullion
    for s in 'lr':
        sg = 1 if s == 'l' else -1; p = B.bvh.ray_cast(V3(sg * (sh + .0), 0, 3), -Z)[0] + V3(sg * .012, 0, .035); bn = 'upperarm_' + s
        sharp(rigid(B, blob('Epaulette', p, (.082, .088, .026), 2.4, seg=24, rows=10), bn, gold), 40); rigid(B, tube('EpRim', [p + V3(math.cos(t) * .084, math.sin(t) * .09, -.006) for t in [2 * math.pi * k / 30 for k in range(30)]], .0085, 7, True), bn, dark); flat(rigid(B, blob('EpStone', p + Z * .026, (.018, .018, .012), 1.3, seg=8, rows=6), bn, sapph))
        for k in range(22): t = math.radians(-100 + 200 * k / 21) + (0 if s == 'l' else math.pi); q = p + V3(math.cos(t) * .086, math.sin(t) * .092, -.012); rigid(B, tube('Fringe', [q, q + V3(math.cos(t) * .006, math.sin(t) * .006, -.03), q + V3(math.cos(t) * .002, math.sin(t) * .002, -.062)], .0052, 5), bn, gold)
        for j, (t0, r) in enumerate(((.68, .011), (.8, .0085), (.9, .0085))): rigid(B, tube('Cuff', [q * 1 for q in limb_ring(*bone['lowerarm_' + s], t0, .2)], .001, 4, True), 'lowerarm_' + s, gold) if 0 else None
        a, b = bone['lowerarm_' + s]; d = (b - a).normalized(); u = d.orthogonal().normalized(); v = d.cross(u)
        for t0, r in ((.66, .068), (.78, .064), (.92, .06)): rigid(B, tube('Cuff', [a.lerp(b, t0) + (u * math.cos(q) + v * math.sin(q)) * r for q in [2 * math.pi * k / 26 for k in range(26)]], .0085, 7, True), 'lowerarm_' + s, gold)
        boot(B, s, lea, mat('Sole', '0b0908', 'leather', .7), gold, .3, 1.06, 0, gold)
    # double row of buttons, sash and a belt with the compass on it
    for sg in (1, -1):
        for k in range(5):
            z = waist + .07 + .062 * k; x = sg * (.085 + .012 * k); h = tree_of(B, [jk])[-1].ray_cast(V3(x, -1, z), Y)[0]
            if h: rigid(B, blob('Button', h + V3(0, -.004, 0), (.0135, .008, .0135), 2., seg=12, rows=8), 'spine_02' if k > 1 else 'spine_01', gold)
    belt(B, girdle(B, waist + .03, .046, .012, [a for a in [jk]]), .05, .012, lea); f = B.bvh.ray_cast(V3(0, -1, waist + .03), Y)[0] + V3(0, -.062, 0)
    rigid(B, tube('Compass', [f + V3(math.cos(t) * .046, 0, math.sin(t) * .046) for t in [2 * math.pi * k / 30 for k in range(30)]], .0085, 8, True), 'pelvis', gold); flat(rigid(B, blob('CompassFace', f, (.04, .012, .04), 2., seg=20, rows=8), 'pelvis', dark))
    for k in range(4): t = math.pi * k / 2; d = V3(math.cos(t), 0, math.sin(t)); flat(rigid(B, shard('Needle', f - Y * .012, f - Y * .012 + d * .038, .011, .007, (0, 1, 0), .2), 'pelvis', sapph))
    chain(B, [V3(-sh * .8, -.12, neck - .06), V3(-.06, -.2, neck - .19), V3(.07, -.2, neck - .2), V3(sh * .8, -.12, neck - .07)], .017, gold, [jk], .008, 'spine_03')
    # the crown: a gold band, eight tines shaped like ships' prows, a stone in each
    cz = hd.z + .145; R = .104
    for z, r in ((cz - .012, .0085), (cz + .026, .0075)): rigid(B, tube('Band', [V3(math.cos(t) * R, hd.y + .008 + math.sin(t) * R * 1.12, z + .012 * math.sin(t)) for t in [2 * math.pi * k / 40 for k in range(40)]], r, 8, True), 'Head', gold)
    V = [V3(math.cos(t) * (R - .001), hd.y + .008 + math.sin(t) * (R - .001) * 1.12, cz - .012 + w * .038 + .012 * math.sin(t)) for t in [2 * math.pi * k / 40 for k in range(40)] for w in (0, 1)]; bd = mesh('BandWall', V, [[2 * k, 2 * ((k + 1) % 40), 2 * ((k + 1) % 40) + 1, 2 * k + 1] for k in range(40)]); apply(bd, 'SOLIDIFY', thickness=.006, offset=0); rigid(B, bd, 'Head', dark)
    for k in range(8):
        t = 2 * math.pi * k / 8 - math.pi / 2; d = V3(math.cos(t), math.sin(t) * 1.12, 0); b = V3(0, hd.y + .008, cz + .02 + .012 * math.sin(t)) + d * R; tall = (.17 if k == 0 else .12 if k % 2 == 0 else .075); flat(rigid(B, shard('Prow', b - Z * .02, b + Z * tall + d * .03 * (1 + tall * 3), .034, .014, tuple(Z.cross(d)), .22), 'Head', gold)); flat(rigid(B, blob('CrownStone', b + d * .008 - Z * .002, (.011, .011, .014), 1.3, seg=8, rows=6), 'Head', sapph))
    # the wheel of his ship, standing behind the head
    W = V3(0, hd.y + .23, hd.z + .1); rw = .27; on = lambda t, r: W + V3(math.cos(t) * r, 0, math.sin(t) * r)
    for r, w, m in ((rw, .0155, dark), (rw - .03, .007, gold), (.062, .017, gold), (.03, .012, dark)): rigid(B, tube('Wheel', [on(2 * math.pi * k / 48, r) for k in range(48)], w, 9, True), 'spine_03', m)
    for k in range(8):
        t = math.pi * k / 4 + math.pi / 8; rigid(B, tube('Spoke', [on(t, .05 + (rw + .11 - .05) * j / 14) for j in range(15)], lambda q: .0085 + .007 * max(0, math.sin(q * 14)) * (1 if q > .1 else .3), 8), 'spine_03', dark); flat(rigid(B, shard('Peg', on(t, rw + .095), on(t, rw + .15 + .03 * (k % 2)), .03, .016, (0, 1, 0), .4), 'spine_03', gold)); flat(rigid(B, blob('WheelStone', on(t, rw) - Y * .016, (.014, .01, .014), 1.3, seg=8, rows=6), 'spine_03', sapph))
    flat(rigid(B, blob('Hub', W, (.034, .026, .034), 1.5, seg=12, rows=8), 'spine_03', sapph))
    # the anchor, held by the shank
    g, U, L, N = held(B, 'r'); P = lambda x, y, z: g + U * x + L * y + N * z; bn = 'hand_r'
    rigid(B, tube('Shank', [P(0, -.2 + .9 * k / 12, 0) for k in range(13)], lambda q: .017 + .009 * q, 10), bn, iron); rigid(B, tube('Ring', [P(0, -.25 + .05 * math.cos(t), .05 * math.sin(t)) for t in [2 * math.pi * k / 20 for k in range(20)]], .0095, 7, True), bn, gold); rigid(B, tube('Stock', [P(0, -.13, -.17 + .34 * k / 8) for k in range(9)], lambda q: .016 - .006 * abs(q - .5), 9), bn, iron)
    rigid(B, tube('Arms', [P(0, .7 - .25 * (1 - math.cos(t)), .29 * math.sin(t)) for t in [math.radians(-78 + 156 * k / 20) for k in range(21)]], lambda q: .03 - .018 * abs(2 * q - 1), 10), bn, iron)
    for sg in (1, -1): e = P(0, .7 - .25 * (1 - math.cos(math.radians(78))), sg * .284); flat(rigid(B, shard('Fluke', e + L * .05, e - L * .13 + N * sg * .035, .1, .022, tuple(U), .35), bn, iron)); flat(rigid(B, shard('FlukeEdge', e + L * .01, e - L * .15 + N * sg * .04, .05, .03, tuple(U), .35), bn, sapph))
    flat(rigid(B, shard('Crown', P(0, .66, 0), P(0, .86, 0), .1, .05, tuple(N), .3), bn, iron)); flat(rigid(B, blob('AnchorStone', P(0, .68, 0), (.03, .03, .03), 1.3, seg=10, rows=8), bn, sapph))
    a, b = bone['lowerarm_r']; d = (b - a).normalized(); u = d.orthogonal().normalized(); v = d.cross(u); chain(B, [a.lerp(b, .1 + .5 * k / 40) + (u * math.cos(k * .62) + v * math.sin(k * .62)) * .075 for k in range(41)], .015, iron, [jk], .004, 'lowerarm_r')
    # locs, pulled back under the crown and down past the shoulders
    locs(B, c0, lambda d: d.z > -.42 + .1 * d.y and not (d.y < -.34 and d.z < .6) and not (abs(d.x) > .74 and d.y < .05 and d.z < .28), 250, lambda q, w: V3(q.x * .7, 1.2 * (1 - w) + .12, .3 * (1 - w) - 1.8 * w), lambda d: .34 + .08 * max(0, d.y), .0088, hair, gold)
    B.obj.name = 'Body'; B.scale = dict(hand_r=1.06, hand_l=1.04); return B


def wockee():
    """The owner's second fighter: the best looking man in any room, and he knows what time it is because he decides. A pearl coat lined in violet, two-tone locs, diamonds, a long thin sword, and his own moon."""
    B = Body('dark', dict(arm=.008, fore=.008, torso=.012, leg=.0)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1); c0 = hd + V3(0, -.012, .09); eyes_brows(B, '0d0907', ('c48bff', 2.4)); B.obj.data.materials.clear(); B.obj.data.materials.append(mat('Skin', 'c4a392', 'skin', .36, var=.03, bump=.8, tex=img(f'{TEX}/T_Superhero_Male_Dark.png', size=2048), nor=img(f'{TEX}/T_Superhero_Male_Normal.png', True, 2048)))
    vio = ('a04dff', 2.8); coat = mat('Coat', 'd9d6e2', 'cloth', .6, wear='ffffff', dirt=.35, fab='rough_linen', bump=.8); line = mat('Lining', '3a0f78', 'cloth', .3, wear='8f4df0', bump=.6); chrome = mat('Chrome', 'c9ccd8', 'metal', .1, 1., wear='ffffff', dirt=.35, bump=.5); dark = mat('Gunmetal', '2a2833', 'metal', .26, .95, wear='8d88a5', dirt=.5, bump=.8); silk = mat('Silk', '0d0b14', 'cloth', .26, wear='3b2f5e', dirt=.2, bump=.7); hose = mat('Trousers', '0e0d13', 'cloth', .5, wear='36324a', fab='cotton_jersey', bump=.9); lea = mat('Boot', '0c0b10', 'leather', .2, wear='4c4760', dirt=.3, fab='brown_leather', bump=.9)
    gem = mat('Moonstone', 'b070ff', 'glow', .12, emit=vio); ice = mat('Diamond', 'f4f6ff', 'glow', .05, emit=('e6ddff', 1.5)); moon = mat('Moon', 'e9dcff', 'glow', .4, emit=('c9a2ff', 1.9)); root = mat('Hair', '0e0a0c', 'cloth', .6, var=.3, wear='3a2c30', dirt=.4, bump=1.5); tip = mat('HairTip', 'd8cdea', 'cloth', .5, var=.2, wear='ffffff', dirt=.3, bump=1.4); steel = mat('Blade', 'd6d4ea', 'metal', .08, 1., wear='ffffff', dirt=.2, bump=.3)
    a = shell(B, 'Shirt', lambda c, i: waist - .05 < c.z < neck - .02 and headw(B, i) < .5 and armw(B, i) < .6 and not (c.y < -.02 and abs(c.x) < .012 + .3 * max(0, c.z - (neck - .2))), .006, 3, hems=8); finish(B, a, silk, .004, .3, .003, trim=(chrome, .0024)); b = shell(B, 'Breeches', lambda c, i: ank + .1 < c.z < waist + .03 and armw(B, i) < .2, .008, 3, hems=6); finish(B, b, hose, .004, .3, .003)
    jk = jacket(B, 'CoatBody', coat, chrome, waist, neck, wrist, sh, lambda c: .075 + .07 * max(0, (c.z - waist) / .4), .016, .012); lapels(B, [jk], line, waist + .05, neck - .02, .035, .085, .12, False)
    for nm, a0, a1 in (('CoatL', -62, 86), ('CoatR', 94, 242)): co = skirt(B, nm, coat, waist + .05, a0, a1, lambda q: ank + .07 + .05 * max(0, math.cos(q * 1.0)), .17, clear=.03, folds=12, wave=.022); zb = min(v.co.z for v in co.data.vertices); B.post.append((co, gem, [(zb + .105, zb + .112), (zb + .15, zb + .153)])); skirt(B, nm + 'In', line, waist + .04, a0 + 4, a1 - 4, lambda q: ank + .1, .16, clear=.018, folds=12, wave=.02)
    # a collar worn up, lined in violet, open at the throat
    for nm, m, off, top in (('Collar', coat, .012, .135), ('CollarIn', line, .0, .128)):
        V = []; n = 40
        for k in range(n + 1):
            t = math.radians(-58 + 296 * k / n); d = V3(math.cos(t), math.sin(t) * .92, 0); up = .55 + .45 * math.sin(max(0, min(1, (k / n if k < n / 2 else 1 - k / n) * 4)) * math.pi / 2)
            for j in range(6): w = j / 5; sdx = abs(d.x); V.append(V3(0, hd.y + .03, neck - .012) + (d * (.172 + off * .5 + .085 * sdx) + Z * (-.05 - .03 * (1 - sdx) - .012 * sdx + off * .6) if j == 0 else d * (.118 + off) + Z * (.004 + off * .3) if j == 1 else d * (.1 + off + .066 * ((w - .2) / .8) ** 1.5) + Z * (top * ((w - .2) / .8 * .96 + .04) * up)))
        c = mesh(nm, V, [[k * 6 + j, (k + 1) * 6 + j, (k + 1) * 6 + j + 1, k * 6 + j + 1] for k in range(n) for j in range(5)]); apply(c, 'SOLIDIFY', thickness=.006, offset=0); rigid(B, c, 'spine_03', m)
        if off: rigid(B, tube('CollarRim', [V[k * 6 + 5] for k in range(n + 1)], .0042, 7), 'spine_03', chrome)
    for s in 'lr':
        sg = 1 if s == 'l' else -1; a, b = bone['lowerarm_' + s]; d = (b - a).normalized(); u = d.orthogonal().normalized(); v = d.cross(u); bn = 'lowerarm_' + s
        for t0, r, m, w in ((.82, .056, chrome, .0055), (.9, .054, gem, .004), (.97, .052, chrome, .0055)): rigid(B, tube('Cuff', [a.lerp(b, t0) + (u * math.cos(q) + v * math.sin(q)) * r for q in [2 * math.pi * k / 30 for k in range(30)]], w, 7, True), bn, m)
        boot(B, s, lea, mat('Sole', '08070a', 'leather', .6), chrome, .3, 1.03, 0, chrome)
        e = B.bvh.ray_cast(hd + V3(sg * .4, .012, .062), V3(-sg, 0, 0))
        if e[0]: flat(rigid(B, blob('Stud', e[0] + V3(sg * .006, -.004, -.012), (.0095, .0095, .0095), 1.3, seg=8, rows=6), 'Head', ice)); flat(rigid(B, shard('Drop', e[0] + V3(sg * .007, -.004, -.02), e[0] + V3(sg * .009, -.004, -.064), .011, .007, (0, 1, 0), .6), 'Head', gem))
    # belt: gunmetal, a moon for a buckle
    belt(B, girdle(B, waist + .03, .042, .01, [jk]), .042, .01, lea); f = B.bvh.ray_cast(V3(0, -1, waist + .03), Y)[0] + V3(0, -.056, 0); rigid(B, tube('Buckle', [f + V3(math.cos(t) * .036, 0, math.sin(t) * .036) for t in [math.radians(40 + 280 * k / 30) for k in range(31)]], lambda q: .002 + .011 * math.sin(math.pi * q), 9), 'pelvis', chrome); flat(rigid(B, blob('BuckleStone', f + V3(.012, -.004, 0), (.012, .01, .012), 1.3, seg=8, rows=6), 'pelvis', gem))
    # two chains and the pendant
    chain(B, [V3(-sh * .5, -.1, neck - .01), V3(-.05, -.18, neck - .11), V3(.05, -.18, neck - .11), V3(sh * .5, -.1, neck - .01)], .013, ice, [a for a in [D.objects.get('Shirt')] if a], .006, 'spine_03'); chain(B, [V3(-sh * .56, -.1, neck - .015), V3(-.06, -.2, neck - .2), V3(.0, -.21, neck - .235), V3(.06, -.2, neck - .2), V3(sh * .56, -.1, neck - .015)], .015, chrome, [a for a in [D.objects.get('Shirt')] if a], .008, 'spine_03')
    h = B.bvh.ray_cast(V3(0, -1, neck - .25), Y)[0]
    if h: q = h + V3(0, -.026, -.012); rigid(B, tube('Pendant', [q + V3(math.cos(t) * .034, 0, math.sin(t) * .034) for t in [math.radians(60 + 250 * k / 26) for k in range(27)]], lambda u: .002 + .01 * math.sin(math.pi * u), 9), 'spine_03', ice); flat(rigid(B, blob('PendantStone', q + V3(.01, 0, .002), (.012, .009, .016), 1.3, seg=8, rows=6), 'spine_03', gem))
    # his own moon, a crescent as tall as his back, a little off centre, with splinters of it drifting
    W = V3(.05, hd.y + .25, hd.z - .0); R = .36; tilt = math.radians(-28); on = lambda a, r, y=0.: W + V3(math.cos(a + tilt) * r, y, math.sin(a + tilt) * r); n = 56; V = []; F = []
    for k in range(n + 1):
        w = k / n; a = math.radians(-116 + 232 * w); o = V3(math.cos(a), 0, math.sin(a)) * R; c1 = V3(-.115, 0, 0); r2 = .318; b0 = math.radians(-148 + 296 * w); inn = c1 * -1 * -1 + V3(math.cos(a * 1.02), 0, math.sin(a * 1.02)) * r2; thick = max(.0015, .03 * math.sin(math.pi * w)); mid = (o + inn) / 2
        for q, y in ((o, 0), (mid, -thick), (inn, 0), (mid, thick)): V.append(W + V3(q.x * math.cos(tilt) - q.z * math.sin(tilt), y, q.x * math.sin(tilt) + q.z * math.cos(tilt)))
    for k in range(n): F += [[k * 4 + j, k * 4 + (j + 1) % 4, (k + 1) * 4 + (j + 1) % 4, (k + 1) * 4 + j] for j in range(4)]
    flat(rigid(B, mesh('Moon', V, F), 'spine_03', moon)); rigid(B, tube('MoonRim', [V[k * 4] for k in range(n + 1)], lambda q: .002 + .0075 * math.sin(math.pi * q), 7), 'spine_03', gem)
    for k, (an, r, L) in enumerate(((150, .3, .075), (172, .36, .05), (196, .29, .09), (214, .37, .045), (134, .38, .05))): q = on(math.radians(an), r, .01 * (k % 3)); dd = V3(math.cos(math.radians(an + 70)), 0, math.sin(math.radians(an + 70))); flat(rigid(B, shard('Splinter', q - dd * L * .5, q + dd * L * .5, .022, .014, (0, 1, 0), .45), 'spine_03', moon if k % 2 else gem))
    # the sword: thin, longer than it should be, lit along the edge
    g, U, L, N = held(B, 'r'); P = lambda x, y, z: g + U * x + L * y + N * z; bn = 'hand_r'; n = 34; V = []; E = []
    for k in range(n + 1):
        w = k / n; y = .1 + 1.02 * w; x = -.055 * w * w; wd = .021 * (1 if w < .9 else max(.04, (1 - w) / .1) ** .7); th = .0052 * (1 if w < .94 else max(.1, (1 - w) / .06)); V += [P(x + wd, y, 0), P(x, y, th), P(x - wd, y, 0), P(x, y, -th)]; E.append(P(x + wd * 1.02, y, 0))
    bl = mesh('Blade', V, [[k * 4 + j, k * 4 + (j + 1) % 4, (k + 1) * 4 + (j + 1) % 4, (k + 1) * 4 + j] for k in range(n) for j in range(4)]); flat(rigid(B, bl, bn, steel)); rigid(B, tube('Edge', E, lambda q: .0034 * (1 if q < .93 else (1 - q) / .07 + .1), 6), bn, gem)
    rigid(B, tube('Grip', [P(0, -.17 + .26 * k / 12, 0) for k in range(13)], lambda q: .0135 + .0016 * math.sin(q * 60), 9), bn, lea); rigid(B, tube('Guard', [P(.052 * math.cos(t), .093, .036 * math.sin(t)) for t in [math.radians(30 + 300 * k / 26) for k in range(27)]], lambda q: .003 + .007 * math.sin(math.pi * q), 8), bn, chrome); flat(rigid(B, blob('Pommel', P(0, -.18, 0), (.018, .018, .018), 1.3, seg=8, rows=6), bn, gem))
    rigid(B, tube('Tassel', [P(0, -.19 - .018 * k, .006 * math.sin(k)) + Z * -.004 * k * k * .4 for k in range(9)], lambda q: .005 - .003 * q, 6), bn, tip)
    # locs to the jaw, parted on one side, dark at the root and platinum from halfway down
    import random
    r = random.Random(11); n = 230
    for k in range(n):
        z = 1 - 2 * (k + .5) / n; t = 2.39996 * k; d = V3(math.cos(t) * math.sqrt(1 - z * z), math.sin(t) * math.sqrt(1 - z * z), z)
        if not (d.z > -.3 + .12 * d.y and not (d.y < -.42 and d.z < .58) and not (abs(d.x) > .74 and d.y < -.02 and d.z < .25)): continue
        q = B.bvh.ray_cast(c0 + d * .4, -d)
        if not q[0]: continue
        part = .32; sd = 1 if d.x > part * max(0, -d.y + .2) - .02 else -1; fr = max(0, -d.y); p = q[0] - d * .003; ln = (.15 + .05 * (1 - d.z) + (.035 if sd < 0 and fr > .2 else 0)) * r.uniform(.85, 1.12); dr = (d + V3(sd * .5, .1, .5)).normalized(); w = .0084 * r.uniform(.85, 1.2); lay = w * (1.3 + 3. * r.random()); ph = r.uniform(0, 6); pts = []; steps = 12
        for i in range(steps):
            u = i / (steps - 1); pts.append(p.copy()); gv = V3(sd * (1.0 - .75 * u) * (.5 + fr), .55 * (1 - u) - .1 * fr, .45 * (1 - u) ** 2 - 1.7 * u) + V3(math.sin(ph + u * 4), math.cos(ph * 1.7 + u * 3), 0) * .14; dr = (dr + gv.normalized() * .75).normalized(); p = p + dr * ln / (steps - 1); x = B.bvh.find_nearest(p); gap = (p - x[0]).dot(x[1]); need = lay * min(1, u * 4) + .003
            if gap < need: p = p + x[1] * (need - gap)
        pp = smoothpath(pts, 2); cut = int(len(pp) * r.uniform(.34, .5)); rad = lambda q, w=w, ph=ph: w * (1 + .13 * math.sin(q * 46 + ph)) * (1 if q < .88 else 1 - (q - .88) * 4)
        rigid(B, tube('Loc', pp[:cut + 1], lambda q, w=w, ph=ph: w * (1 + .12 * math.sin(q * 22 + ph)), 7), 'Head', root); rigid(B, tube('LocTip', pp[cut:], rad, 7), 'Head', tip)
        if k % 9 == 0: m = cut; rigid(B, tube('Cuff', [pp[m], pp[m].lerp(pp[m + 1], .8)], w * 1.4, 9), 'Head', chrome)
    B.obj.name = 'Body'; B.scale = dict(hand_r=1., hand_l=1.); return B


# ------------------------------------------------------------------ run
for name in ONLY:
    bpy.ops.wm.read_factory_settings(use_empty=True); D = bpy.data
    B = {'rook': rook, 'cable': cable, 'forge': forge, 'cipher': cipher, 'king': king, 'volt': volt, 'halfsword': halfsword, 'coldforge': coldforge, 'epochus': epochus, 'lavaeyes': lavaeyes, 'skullbash': skullbash, 'cassian': cassian, 'silhouette': silhouette, 'widow': widow, 'shipking': shipking, 'wockee': wockee, 'vex': vex, 'gunner': gunner, 'echo': echo, 'marcus': marcus, 'reflect': reflect, 'atomic': atomic, 'oblivion': oblivion, 'ante': ante, 'farid': farid, 'architect': architect, 'prism': prism, 'gravity': gravity, 'voidbane': voidbane, 'spinover': spinover, 'og': forge_og, 'au': forge_au, 'sup': forge_sup, 'f88': forge_88, 'f666': forge_666, 'robo': forge_robo, 'prime': forge_prime, 'weak': forge_weak}[name]()
    strip_covered(B)
    count = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    cloth = [o for o in D.objects if o.type == 'MESH' and count(o) > 2500 and o is not B.obj and o.name not in ('Eyes', 'Brows') and not o.name.startswith('Sigil')]; total = sum(count(o) for o in cloth); rest = 34000 / max(1, total)
    for o in cloth:
        if rest < 1: [o.modifiers.remove(m) for m in list(o.modifiers)]; apply(o, 'DECIMATE', ratio=max(rest, 1200 / count(o)), use_collapse_triangulate=True); o.modifiers.new('arm', 'ARMATURE').object = B.arm
    for a in B.post: stripe(*a)
    for o in [o for o in D.objects if o.type == 'MESH']:
        if o.data.color_attributes: [o.data.color_attributes.remove(o.data.color_attributes[a]) for a in [a.name for a in o.data.color_attributes]]
        if not any(m.type == 'ARMATURE' for m in o.modifiers): o.modifiers.new('arm', 'ARMATURE').object = B.arm
        o.parent = B.arm
    print('PARTS', ', '.join(f'{o.name}:{count(o)}' for o in sorted((o for o in D.objects if o.type == 'MESH'), key=count)[::-1][:12]))
    bake_atlas(name, B.arm); fl = [o for o in D.objects if o.type == 'MESH' and o.data.materials[0].get('keep')]
    if len(fl) > 1:
        with bpy.context.temp_override(active_object=fl[0], object=fl[0], selected_objects=fl, selected_editable_objects=fl): bpy.ops.object.join()
    if fl:
        fl[0].name = fl[0].data.name = 'Flame'; m = D.materials.new('Flame'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (1, .35, .06, 1); b.inputs['Emission Color'].default_value = (1, .32, .04, 1); b.inputs['Emission Strength'].default_value = 4; fl[0].data.materials.clear(); fl[0].data.materials.append(m)
    B.arm.data.pose_position = 'POSE'; B.arm['fighter_scale'] = ','.join(f'{k}:{v}' for k, v in B.scale.items()); print('SCALE', name, B.arm['fighter_scale'])
    tris = sum(count(o) for o in D.objects if o.type == 'MESH'); path = f'{OUT}/{name}_raw.glb'
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=False, export_image_format='WEBP', export_image_quality=84, export_yup=True, export_skins=True, export_all_influences=False, export_def_bones=False, export_attributes=True, export_tangents=False)
    bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/{name}.blend'); print('BUILT', name, tris, 'tris', os.path.getsize(path) // 1024, 'KB')
