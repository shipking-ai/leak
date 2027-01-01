"""Build LEAK's fighters in Blender from CC0 parts.

    blender -b -P scripts/blender/fighters_build.py -- <ubc dir> <fabric dir> <out dir> [rook cable forge cipher king volt]

Bodies, faces and hair: Quaternius Universal Base Characters (CC0). Fabric and leather: Poly Haven (CC0).
Every surface is a procedural material (weave, wear on edges, dirt in recesses, cracks, scars) that Cycles bakes into
one atlas per fighter: base colour, occlusion/roughness/metal, tangent normal and emission. Everything is weighted
to the 65-bone skeleton, so clips.glb plays on all of them.
"""
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

UBC, FAB, OUT, *ONLY = sys.argv[sys.argv.index('--') + 1:]
ONLY = ONLY or ['rook', 'cable', 'forge', 'cipher', 'king', 'volt']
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


def mat(name, color, kind='cloth', rough=.8, metal=0., wear=None, dirt=.75, dust=0., fab=None, bump=1., tex=None, nor=None, emit=None, cracks=None, double=False, var=.22):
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
    L.new(col, b.inputs['Base Color']); L.new(r, b.inputs['Roughness']); L.new(me, b.inputs['Metallic']); L.new(em, b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = es
    if nrm: L.new(nrm, b.inputs['Normal'])
    m['es'] = es if (emit or cracks) else 0.
    o = n('CombineColor'); o.name = 'ORM'; L.new(math_('ADD', math_('MULTIPLY', occ, .8), .2), o.inputs[0]); L.new(math_('MAXIMUM', math_('MINIMUM', r, 1.), .06), o.inputs[1]); L.new(me, o.inputs[2]); return m


# ------------------------------------------------------------------ body access
class Body:
    def __init__(self, skin, build, scars=None):
        """build: metres to push torso, arms and legs along the surface (negative = leaner)."""
        female = False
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
        self.obj.data.materials.append(mat('Skin', 'ffffff', 'skin', .5, cracks=scars, var=.06, bump=1.25, tex=img(f'{TEX}/{t}', size=2048), nor=img(f'{TEX}/T_Superhero_{sx}_Normal.png', True, 2048)))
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
        if len(lp) > 8: t = tube('Piping', [c + n * thick * .6 for c, n in lp], trim[1], 6, True); weights_from(B, t); box_uv(t, .1); bind(B, t, trim[0])
    if thick: apply(ob, 'SOLIDIFY', thickness=thick, offset=1, use_rim=True)
    box_uv(ob, uv); bind(B, ob, material)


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


def forge():
    """A furnace spirit in the shape of a titan: cooling-lava flesh, blackened plate bolted over it, a head of live fire."""
    B = Body('dark', dict(arm=.026, fore=.022, torso=.03, leg=.018)); bone, sh, elbow, wrist, waist, ank, neck, hd = marks(B); X, Y, Z = V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)
    for o in B.face: D.objects.remove(o)
    B.face = []; lava = mat('Magma', '1b1614', 'rock', .85, wear='4a3a30', cracks=(8.5, .045, 'ff5a0a', 7., None)); B.obj.data.materials.clear(); B.obj.data.materials.append(lava)
    iron = mat('Iron', '2c2c31', 'metal', .52, .85, wear='9a9ca3', dirt=.9); brass = mat('Brass', '8a5a24', 'metal', .42, .9, wear='e9b765', dirt=.95); hot = mat('Hot', 'ffb060', 'glow', .5, emit=('ff6a14', 9.)); black = mat('Soot', '131214', 'metal', .7, .5, wear='55504e'); lea = mat('Leather', '33211a', 'leather', .7, wear='7d5a44', fab='brown_leather', bump=1.5)
    flame = mat('Flame', 'ff9a2a', 'glow', .6, emit=('ff7a14', 5.)); flame['keep'] = 1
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
        hn = [c0 + V3(sx * x, y, z) for x, y, z in ((.082, .0, .058), (.125, .012, .085), (.158, .02, .135), (.165, .0, .195), (.145, -.035, .245))]; hn = [hn[0].lerp(hn[1], q) for q in (0, .5)] + [.25 * hn[i] + .5 * (hn[i].lerp(hn[i + 1], .5)) + .25 * hn[i + 1] for i in range(1, 4)] + [hn[4]]; rigid(B, tube('Horn', hn, lambda u: .027 * (1 - u) ** .75 + .0015, 12), 'Head', black)
        for q in (1, 2): rigid(B, tube('HornBand', [hn[q] + V3(math.cos(a) * 0, math.sin(a) * .026 * (1 - q * .12), math.cos(a) * .026 * (1 - q * .12)) for a in [2 * math.pi * k / 16 for k in range(16)]], .004, 6, True), 'Head', brass)
    rigid(B, tube('CrownRing', [c0 + V3(math.cos(a) * .09, math.sin(a) * .102, .1) for a in [2 * math.pi * k / 32 for k in range(32)]], .008, 8, True), 'Head', brass)
    import random
    r = random.Random(5)
    for k in range(26):  # hair of fire, swept back, thin curling tongues
        a = 2.39996 * k; q = math.sqrt((k + .5) / 26); base = c0 + V3(math.cos(a) * .078 * q, math.sin(a) * .09 * q, .088); L = (.3 - .13 * q) * r.uniform(.75, 1.25); w = .027 - .008 * q; ph = r.uniform(0, 6)
        pts = [base + V3(math.cos(a) * .045 * q * math.sin(t * 2.4) + .02 * t * math.sin(t * 6 + ph), math.sin(a) * .03 * q * math.sin(t * 2.4) + .2 * t ** 1.6 + .015 * t * math.cos(t * 5 + ph), L * (t - .22 * t * t)) for t in [j / 11 for j in range(12)]]; rigid(B, tube('Fire', pts, lambda t, w=w: max(.0008, w * (1 - t) ** 1.1 * (.55 + 1.9 * t)), 7), 'Head', flame)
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


# ------------------------------------------------------------------ run
for name in ONLY:
    bpy.ops.wm.read_factory_settings(use_empty=True); D = bpy.data
    B = {'rook': rook, 'cable': cable, 'forge': forge, 'cipher': cipher, 'king': king, 'volt': volt}[name]()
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
