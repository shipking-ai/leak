# Build CIPHER as a real skinned GLB in headless Blender (scripts/blender-setup.sh gives the binary).
#
#   .blender/bl.sh -b -P scripts/blender/cipher_build.py
#   .blender/bl.sh -b -P scripts/blender/cipher_build.py -- --no-bake     (fast geometry-only run)
#
# What it does:
#  1. Imports the credited Quaternius base body GLB (CC0, already in the repo) only for its 65-bone
#     skeleton and its fabric / leather normal maps; the body meshes are replaced by CIPHER's own.
#  2. Modells CIPHER in bmesh: fitted under-suit torso, pants, tall boots, forearm gloves with thumbs,
#     open long coat with shell thickness, stand collar, sleeves, four split coat tails with an inner
#     lining, crossed chest straps, belt, smooth mask with brow ridge and neck, one slit eye and one
#     cracked X eye, two floating forearm blades and two shoulder shard rings.
#  3. Bakes the coat atlas with Cycles CPU (base colour, emission mask, tangent normal) from procedural
#     shaders: cloth weave, crack network on the character's LEFT side (+X, viewer's right in front,
#     as the sheet shows), glyph lining on the inner faces.
#  4. Skins every mesh with explicit weights (height / limb chains) to the Quaternius bones, adds the
#     armature modifier, bone-parents the shard empties (cipherBladeL/R, cipherOrbit, cipherOrbit2).
#  5. Exports public/assets/chars/cipher.glb with WebP textures, no animations (clips.glb is shared).
#
# The palette (green P1 / magenta P2) is applied at runtime in src/game/characters.ts by material
# name: cp_* materials. The textures here are neutral so one texture serves both sides.
import bpy, bmesh, math, os, sys, time
from mathutils import Vector, Matrix, Euler

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DONOR = os.path.join(ROOT, 'public/assets/chars/blastforge.glb')
OUT = os.path.join(ROOT, 'public/assets/chars/cipher.glb')
CACHE = os.environ.get('LEAK_BLENDER_CACHE', os.path.join(ROOT, '.blender'))
WORK = os.path.join(CACHE, 'work')
os.makedirs(WORK, exist_ok=True)
NO_BAKE = '--no-bake' in sys.argv
T0 = time.perf_counter()
def log(*a): print('[cipher %6.1fs]' % (time.perf_counter() - T0), *a, flush=True)

def lerp(a, b, t): return a + (b - a) * t

# ----------------------------------------------------------------------------- scene + skeleton from the donor
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=DONOR)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
arm.name = 'Armature'
img_by_name = {im.name: im for im in bpy.data.images}
outfit_n = next((im for n, im in img_by_name.items() if 'outfit_normal' in n), None)
hands_n = next((im for n, im in img_by_name.items() if 'hands_normal' in n), None)
for o in list(bpy.data.objects):
    if o != arm:
        bpy.data.objects.remove(o, do_unlink=True)
log('skeleton imported: %d bones' % len(arm.data.bones))

# ----------------------------------------------------------------------------- materials
def new_mat(name, base=(0.5, 0.5, 0.5), rough=0.6, metal=0.0, emit=None, estr=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*base, 1.0)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if emit is not None:
        p.inputs['Emission Color'].default_value = (*emit, 1.0)
        p.inputs['Emission Strength'].default_value = estr
    return m

def add_normal(m, img, strength=1.0):
    if img is None: return
    nt = m.node_tree; p = nt.nodes['Principled BSDF']
    n = nt.nodes.new('ShaderNodeNormalMap'); n.inputs['Strength'].default_value = strength
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
    nt.links.new(t.outputs['Color'], n.inputs['Color']); nt.links.new(n.outputs['Normal'], p.inputs['Normal'])

GREEN = (0.10, 1.0, 0.42)
M_SUIT    = new_mat('cp_suit', (0.018, 0.020, 0.019), rough=0.84, metal=0.0); add_normal(M_SUIT, outfit_n, 0.85)
M_LEATHER = new_mat('cp_leather', (0.010, 0.010, 0.012), rough=0.40, metal=0.10); add_normal(M_LEATHER, hands_n, 0.9)
M_MASK    = new_mat('cp_mask', (0.007, 0.008, 0.010), rough=0.46, metal=0.05)
M_METAL   = new_mat('cp_metal', (0.050, 0.055, 0.060), rough=0.34, metal=0.92)
M_GLASS   = new_mat('cp_glass', (0.03, 0.10, 0.05), rough=0.08, metal=0.0, emit=GREEN, estr=1.5)
M_CORE    = new_mat('cp_glass_core', (0.20, 0.55, 0.30), rough=0.06, metal=0.0, emit=GREEN, estr=2.6)
M_EYE     = new_mat('cp_eye', (0.25, 0.60, 0.35), rough=0.05, metal=0.0, emit=GREEN, estr=3.2)

# ----------------------------------------------------------------------------- geometry helpers
def mk_obj(name, verts, faces, mats, smooth=True, recalc=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    if recalc:
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scn.collection.objects.link(ob)
    for m in mats: me.materials.append(m)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return ob

def bridge(rings, closed=True, cap_start=False, cap_end=False):
    n = len(rings[0]); verts = []; faces = []
    for r in rings: verts.extend(r)
    for i in range(len(rings) - 1):
        for j in range(n - 1 + (1 if closed else 0)):
            a = i * n + j; b = i * n + (j + 1) % n
            faces.append((a, b, b + n, a + n))
    if cap_start:
        c = len(verts); verts.append(tuple(sum(p[k] for p in rings[0]) / n for k in range(3)))
        for j in range(n if closed else n - 1): faces.append((c, (j + 1) % n, j))
    if cap_end:
        o = (len(rings) - 1) * n; c = len(verts); verts.append(tuple(sum(p[k] for p in rings[-1]) / n for k in range(3)))
        for j in range(n if closed else n - 1): faces.append((c, o + j, o + (j + 1) % n))
    return verts, faces

def ring_xy(cx, cy, z, rx, ry, n, a0=-90.0, a1=270.0, closed=True):
    ra = math.radians
    m = n if closed else n
    pts = []
    for j in range(n):
        t = j / n if closed else j / (n - 1)
        a = ra(lerp(a0, a1, t))
        pts.append((cx + rx * math.cos(a), cy + ry * math.sin(a), z))
    return pts

def ring_yz(cx, cy, cz, ry, rz, n, sx=1.0):
    return [(sx * cx, cy + ry * math.cos(2 * math.pi * j / n), cz + rz * math.sin(2 * math.pi * j / n)) for j in range(n)]

def tube_yz_x(xs, cy, cz, rys, rzs, n=12, side=1):
    return [ring_yz(x, cy, cz, ry, rz, n, side) for x, ry, rz in zip(xs, rys, rzs)]

def apply_mods(ob):
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.selected_objects: o.select_set(False)
    ob.select_set(True)
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    old = ob.data; ob.data = me; ob.modifiers.clear()
    if old.users == 0: bpy.data.meshes.remove(old)

def join_ob(obs, name):
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active; ob.name = name; ob.data.name = name
    return ob

def solidify_sub(ob, thick=0.012, sub=1, mat_off=0, rim_off=0):
    s = ob.modifiers.new('Solidify', 'SOLIDIFY')
    s.thickness = thick; s.offset = 0.0; s.use_even_offset = True
    s.material_offset = mat_off; s.material_offset_rim = rim_off
    if sub:
        u = ob.modifiers.new('Subsurf', 'SUBSURF'); u.levels = sub; u.render_levels = sub
    apply_mods(ob)

def sub(ob, lv=1):
    u = ob.modifiers.new('Subsurf', 'SUBSURF'); u.levels = lv; u.render_levels = lv; apply_mods(ob)

def bevel_box(ob, width=0.004, segs=2):
    b = ob.modifiers.new('Bevel', 'BEVEL'); b.width = width; b.segments = segs; b.limit_method = 'ANGLE'
    apply_mods(ob)

# ----------------------------------------------------------------------------- coat body
FRONT = -90.0
COAT = [  # z, rx, ry, cy, front gap deg
    (1.515, 0.106, 0.090, 0.024, 108),
    (1.480, 0.162, 0.128, 0.026, 94),
    (1.440, 0.186, 0.146, 0.028, 76),
    (1.360, 0.196, 0.152, 0.030, 54),
    (1.265, 0.184, 0.142, 0.032, 36),
    (1.170, 0.164, 0.130, 0.034, 18),
    (1.085, 0.158, 0.124, 0.036, 10),
    (1.035, 0.168, 0.132, 0.036, 16),
]
def gap_at(z):
    if z >= COAT[0][0]: return COAT[0][4]
    if z <= COAT[-1][0]: return COAT[-1][4]
    for i in range(len(COAT) - 1):
        a, b = COAT[i], COAT[i + 1]
        if b[0] <= z <= a[0]:
            t = (a[0] - z) / (a[0] - b[0]); return lerp(a[4], b[4], t)
    return COAT[-1][4]
def coat_at(z):
    if z >= COAT[0][0]: return COAT[0][1:4]
    if z <= COAT[-1][0]: return COAT[-1][1:4]
    for i in range(len(COAT) - 1):
        a, b = COAT[i], COAT[i + 1]
        if b[0] <= z <= a[0]:
            t = (a[0] - z) / (a[0] - b[0])
            return (lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t))
    return COAT[-1][1:4]

rings = [ring_xy(0, cy, z, rx, ry, 25, FRONT + gap / 2, FRONT + 360 - gap / 2, closed=False) for (z, rx, ry, cy, gap) in COAT]
v, f = bridge(rings, closed=False)
coat = mk_obj('CoatBody', v, f, [M_SUIT], recalc=False)
solidify_sub(coat, 0.012, 1, 0, 0)

def lapel(s):
    stations = []
    for i in range(13):
        z = lerp(1.500, 1.095, i / 12)
        rx, ry, cy = coat_at(z)
        a = math.radians(FRONT + s * (gap_at(z) / 2 - 5.0))
        n = Vector((math.cos(a) * ry, math.sin(a) * rx, 0.0)).normalized()
        p = Vector(((rx + 0.010) * math.cos(a), cy + (ry + 0.010) * math.sin(a), z))
        tan = Vector((-math.sin(a), math.cos(a), 0.0))
        w = 0.024 if z > 1.20 else 0.017
        th = 0.005
        stations.append([tuple(p + tan * w + n * th), tuple(p - tan * w + n * th), tuple(p - tan * w - n * th), tuple(p + tan * w - n * th)])
    v, f = bridge(stations, closed=True)
    return mk_obj('Lapel' + ('L' if s > 0 else 'R'), v, f, [M_SUIT], recalc=True)
lapels = [lapel(1), lapel(-1)]

# ----------------------------------------------------------------------------- stand collar
COL = [(1.488, 0.094, 0.088, 0.026, 104), (1.535, 0.100, 0.094, 0.028, 94), (1.580, 0.108, 0.102, 0.030, 82), (1.612, 0.114, 0.108, 0.031, 72)]
rings = [ring_xy(0, cy, z, rx, ry, 21, FRONT + gap / 2, FRONT + 360 - gap / 2, closed=False) for (z, rx, ry, cy, gap) in COL]
v, f = bridge(rings, closed=False)
collar = mk_obj('Collar', v, f, [M_SUIT], recalc=False)
solidify_sub(collar, 0.010, 0, 0, 0)

# ----------------------------------------------------------------------------- sleeves (T-pose arms along X)
def sleeve(s):
    prof = [(0.158, 0.090), (0.240, 0.080), (0.330, 0.072), (0.425, 0.066), (0.515, 0.062), (0.600, 0.064), (0.650, 0.074)]
    rs = [ring_yz(x, 0.066, 1.456, r, r, 14, s) for x, r in prof]
    v, f = bridge(rs, closed=True)
    ob = mk_obj('Sleeve' + ('L' if s > 0 else 'R'), v, f, [M_SUIT])
    solidify_sub(ob, 0.008, 0, 0, 0)
    return ob
sleeves = [sleeve(1), sleeve(-1)]

# ----------------------------------------------------------------------------- split coat tails
JAG_A = [0.03, -0.06, 0.05, -0.11, 0.00, -0.15, 0.04, -0.08, 0.07]
JAG_B = [0.06, -0.09, 0.02, -0.13, 0.05, -0.05, -0.16, 0.03, 0.06]
def tail(name, top, bot, w_top, w_bot, back, jag, cols=8, rows=7):
    verts = []; faces = []
    for i in range(rows + 1):
        t = i / rows
        cx = lerp(top[0], bot[0], t); cy = lerp(top[1], bot[1], t)
        z = lerp(top[2], bot[2], t)
        w = lerp(w_top, w_bot, t)
        cy += (-0.030 if back == 0 else 0.040) * math.sin(math.pi * t)
        for j in range(cols + 1):
            u = j / cols * 2 - 1
            x = cx + u * w / 2
            y = (cy - 0.048 * u * u) if back else (cy + 0.040 * u * u)
            zz = z + (jag[(j + (0 if back else 3)) % len(jag)] if i == rows else 0.0)
            verts.append((x, y, zz))
    for i in range(rows):
        for j in range(cols):
            a = i * (cols + 1) + j
            faces.append((a, a + 1, a + cols + 2, a + cols + 1))
    out_y = 1.0 if back else -1.0
    fixed = []
    for fc in faces:
        a, b, c = Vector(verts[fc[0]]), Vector(verts[fc[1]]), Vector(verts[fc[2]])
        nrm = (b - a).cross(c - a)
        fixed.append(fc if nrm.y * out_y >= 0 else (fc[0], fc[3], fc[2], fc[1]))
    ob = mk_obj(name, verts, fixed, [M_SUIT, M_LEATHER], recalc=False)
    solidify_sub(ob, 0.010, 1, 1, 1)
    return ob

tails = [
    tail('TailFL', (0.072, -0.144, 1.040), (0.148, -0.196, 0.36), 0.098, 0.195, 0, JAG_B),   # cracked side (character's left)
    tail('TailFR', (-0.072, -0.144, 1.040), (-0.138, -0.190, 0.43), 0.094, 0.175, 0, JAG_A),
    tail('TailBL', (0.066, 0.178, 1.040), (0.148, 0.238, 0.30), 0.118, 0.235, 1, JAG_A),
    tail('TailBR', (-0.066, 0.178, 1.040), (-0.148, 0.242, 0.36), 0.112, 0.210, 1, JAG_B),
]

# ----------------------------------------------------------------------------- mask, neck, brow
def ellipsoid(cx, cy, cz, rx, ry, rz, segs=26, rings=16, shape=None):
    verts = []; faces = []
    def pt(th, ph):
        cph, sph = math.cos(ph), math.sin(ph); cth, sth = math.cos(th), math.sin(th)
        # superellipsoid (power 0.80) -> flatter face planes and a squarer helmet silhouette
        def sp(v, p=0.80): return math.copysign(abs(v) ** p, v)
        x = rx * sp(cph) * sp(cth); y = ry * sp(cph) * sp(sth); z = rz * sp(sph)
        if shape: x, y, z = shape(x, y, z)
        return (cx + x, cy + y, cz + z)
    top = len(verts); verts.append(pt(0, math.pi / 2))
    for i in range(1, rings):
        ph = lerp(math.pi / 2, -math.pi / 2, i / rings)
        for j in range(segs): verts.append(pt(2 * math.pi * j / segs, ph))
    bot = len(verts); verts.append(pt(0, -math.pi / 2))
    for j in range(segs):
        faces.append((top, 1 + j, 1 + (j + 1) % segs))
        b0 = top + 1 + (rings - 2) * segs
        faces.append((bot, b0 + (j + 1) % segs, b0 + j))
    for i in range(rings - 2):
        a = 1 + i * segs; b = a + segs
        for j in range(segs):
            faces.append((a + j, b + j, b + (j + 1) % segs, a + (j + 1) % segs))
    return verts, faces

MASK_C = (0.0, 0.008, 1.722); MASK_R = (0.100, 0.120, 0.140)
def mask_shape(x, y, z):
    s = z / MASK_R[2]
    if y < 0:
        # slightly flatter face plane so it reads as a mask, not an egg
        y *= 0.90
    if s > 0:
        x *= 1 - 0.16 * (s ** 1.6)
    if s < 0:
        k = (-s) ** 1.45
        x *= 1 - 0.36 * k
        front = max(0.0, -y / MASK_R[1])
        y -= 0.024 * (-s) ** 2 * front
    if y > 0: y *= 0.95
    return x, y, z
v, f = ellipsoid(*MASK_C, *MASK_R, 26, 16, mask_shape)
mask = mk_obj('Mask', v, f, [M_MASK])
def mask_front_y(x, z):
    q = 1 - (x / MASK_R[0]) ** 2 - ((z - MASK_C[2]) / MASK_R[2]) ** 2
    return MASK_C[1] - MASK_R[1] * 0.90 * math.sqrt(max(0.0, q))

nrings = [ring_xy(0, 0.022, z, r, r * 0.94, 14) for z, r in ((1.485, 0.066), (1.530, 0.059), (1.580, 0.055), (1.640, 0.059))]
v, f = bridge(nrings, closed=True)
neck = mk_obj('Neck', v, f, [M_MASK])

MCV = Vector(MASK_C)
# centre crest ridge: forehead -> crown -> back of the helmet
crest_rings = []
for j in range(15):
    ph = math.radians(lerp(58, 128, j / 14))   # polar angle in the sagittal plane (front -> back)
    px = 0.0; py = MASK_R[1] * (math.copysign(abs(math.cos(ph)) ** 0.80, math.cos(ph))) * 0.96
    pz = MASK_R[2] * (math.copysign(abs(math.sin(ph)) ** 0.80, math.sin(ph)))
    if py < 0: py *= 0.90
    if pz > 0: px = 0.0
    n = Vector((0.0, py / MASK_R[1] ** 2, pz / MASK_R[2] ** 2)).normalized()
    c = Vector((px, py, pz)) + n * 0.003
    sidev = Vector((1, 0, 0)); upv = sidev.cross(n).normalized()
    crest_rings.append([tuple(MCV + c + sidev * 0.009 + n * 0.005), tuple(MCV + c - sidev * 0.009 + n * 0.005),
                        tuple(MCV + c - sidev * 0.009 - n * 0.004), tuple(MCV + c + sidev * 0.009 - n * 0.004)])
v, f = bridge(crest_rings, closed=True)
crest = mk_obj('Crest', v, f, [M_MASK])
solidify_sub(crest, 0.004, 0, 0, 0)

# ----------------------------------------------------------------------------- eyes
def box_mesh(sx, sy, sz, rot_y, loc):
    vs = [(-sx/2, -sy/2, -sz/2), (sx/2, -sy/2, -sz/2), (sx/2, sy/2, -sz/2), (-sx/2, sy/2, -sz/2),
          (-sx/2, -sy/2, sz/2), (sx/2, -sy/2, sz/2), (sx/2, sy/2, sz/2), (-sx/2, sy/2, sz/2)]
    fs = [(0,1,2,3),(4,7,6,5),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
    M = Matrix.Translation(loc) @ Euler((0, rot_y, 0)).to_matrix().to_4x4()
    return [tuple(M @ Vector(p)) for p in vs], fs
def merge(parts):
    V = []; F = []
    for vs, fs in parts:
        o = len(V); V.extend(vs); F.extend([tuple(i + o for i in fc) for fc in fs])
    return V, F
EZ = 1.728; EX = 0.042
eyes = []
eyes.append(box_mesh(0.052, 0.014, 0.0115, math.radians(-13), (EX, mask_front_y(EX, EZ) - 0.002, EZ)))
ey = mask_front_y(-EX, EZ) - 0.002
eyes.append(box_mesh(0.054, 0.014, 0.0105, math.radians(42), (-EX, ey, EZ)))
eyes.append(box_mesh(0.054, 0.014, 0.0105, math.radians(-42), (-EX, ey, EZ)))
v, f = merge(eyes)
eyes_ob = mk_obj('Eyes', v, f, [M_EYE], smooth=False)
bevel_box(eyes_ob, 0.003, 2)

# ----------------------------------------------------------------------------- harness
def coat_pt(theta_deg, z, out=0.014):
    rx, ry, cy = coat_at(z)
    a = math.radians(theta_deg)
    return Vector(((rx + out) * math.cos(a), cy + (ry + out) * math.sin(a), z))
def strap(a_from, z_from, a_to, z_to, name):
    stations = []
    for i in range(15):
        t = i / 14
        p = coat_pt(lerp(a_from, a_to, t), lerp(z_from, z_to, t) + 0.02 * math.sin(math.pi * t), 0.014)
        rx, ry, cy = coat_at(p.z)
        n = Vector((p.x / (rx * rx), (p.y - cy) / (ry * ry), 0.0)).normalized()
        up = Vector((0, 0, 1))
        w = 0.015; th = 0.0035
        stations.append([tuple(p + up * w + n * th), tuple(p - up * w + n * th), tuple(p - up * w - n * th), tuple(p + up * w - n * th)])
    v, f = bridge(stations, closed=True)
    return mk_obj(name, v, f, [M_LEATHER], recalc=True)
straps = [strap(-48, 1.450, -136, 1.090, 'StrapA'), strap(-132, 1.450, -44, 1.090, 'StrapB')]

b_verts = []; b_faces = []
for ri, z in enumerate((1.044, 1.053, 1.084, 1.094)):
    out = 0.016 + (0.003 if ri in (0, 3) else 0.0)
    for j in range(44):
        a = 2 * math.pi * j / 44
        rx, ry, cy = coat_at(z)
        b_verts.append(((rx + out) * math.cos(a), cy + (ry + out) * math.sin(a), z))
for ri in range(3):
    for j in range(44):
        a = ri * 44 + j; b = ri * 44 + (j + 1) % 44
        b_faces.append((a, b, b + 44, a + 44))
belt = mk_obj('Belt', b_verts, b_faces, [M_LEATHER])

def buckle(name, theta, z, sx, sz, out=0.026):
    c = coat_pt(theta, z, out)
    vs, fs = box_mesh(sx, 0.012, sz, 0.0, c)
    ob = mk_obj(name, vs, fs, [M_METAL], smooth=True); bevel_box(ob, 0.0035, 2)
    return ob
buckles = [buckle('BuckleChest', -90, 1.268, 0.046, 0.042), buckle('BuckleBelt', -90, 1.069, 0.056, 0.044, 0.030)]

# ----------------------------------------------------------------------------- under-suit: torso, legs, boots, arms
TORSO = [(0.940, 0.150, 0.118, 0.034), (1.020, 0.148, 0.116, 0.036), (1.120, 0.134, 0.106, 0.036), (1.240, 0.154, 0.120, 0.032),
         (1.350, 0.170, 0.130, 0.030), (1.440, 0.168, 0.124, 0.028), (1.485, 0.134, 0.106, 0.026), (1.515, 0.086, 0.078, 0.024)]
rings = [ring_xy(0, cy, z, rx, ry, 24) for (z, rx, ry, cy) in TORSO]
v, f = bridge(rings, closed=True, cap_start=True, cap_end=True)
torso = mk_obj('TorsoSuit', v, f, [M_SUIT])

def leg(s):
    prof = [(0.985, 0.090, 0.036), (0.860, 0.082, 0.038), (0.720, 0.070, 0.040), (0.600, 0.060, 0.044), (0.540, 0.058, 0.046), (0.420, 0.054, 0.052), (0.300, 0.050, 0.056)]
    rings = [ring_xy(s * 0.091, cy, z, r, r, 14) for (z, r, cy) in prof]
    v, f = bridge(rings, closed=True, cap_start=True)
    return mk_obj('Leg' + ('L' if s > 0 else 'R'), v, f, [M_SUIT])

def boot(s):
    parts = []
    shaft = [(0.365, 0.070, 0.060), (0.300, 0.063, 0.062), (0.200, 0.056, 0.064), (0.110, 0.052, 0.060), (0.060, 0.052, 0.058)]
    rings = [ring_xy(s * 0.091, cy, z, r, r, 14) for (z, r, cy) in shaft]
    v, f = bridge(rings, closed=True, cap_start=False, cap_end=False)
    parts.append(mk_obj('BootShaft', v, f, [M_LEATHER]))
    # foot: rings along Y in the XZ plane (heel -> toe)
    fp = [(0.080, 0.040, 0.042, 0.060), (0.020, 0.058, 0.050, 0.056), (-0.060, 0.062, 0.045, 0.050), (-0.130, 0.054, 0.035, 0.040), (-0.190, 0.030, 0.022, 0.028)]
    frings = []
    for (y, hw, hh, zc) in fp:
        frings.append([(s * 0.091 + hw * math.cos(2 * math.pi * j / 12), y, max(0.004, zc + hh * math.sin(2 * math.pi * j / 12))) for j in range(12)])
    v, f = bridge(frings, closed=True, cap_start=True, cap_end=True)
    parts.append(mk_obj('BootFoot', v, f, [M_LEATHER]))
    ob = join_ob(parts, 'Boot' + ('L' if s > 0 else 'R'))
    return ob

def arm_mesh(s):
    parts = []
    # forearm glove (elbow -> wrist) + hand (mitten) as elliptical rings along X
    prof = [(0.425, 0.060, 0.060), (0.500, 0.056, 0.056), (0.580, 0.050, 0.049), (0.650, 0.044, 0.042), (0.688, 0.042, 0.038),
            (0.712, 0.046, 0.027), (0.752, 0.052, 0.029), (0.792, 0.049, 0.025), (0.824, 0.040, 0.019), (0.840, 0.022, 0.010)]
    rs = [ring_yz(x, 0.066, 1.456, ry, rz, 12, s) for (x, ry, rz) in prof]
    v, f = bridge(rs, closed=True, cap_start=True, cap_end=True)
    parts.append(mk_obj('ArmGlove', v, f, [M_LEATHER]))
    # thumb tube
    tprof = [((0.722, 0.034, 1.452), 0.016), ((0.748, 0.006, 1.446), 0.013), ((0.768, -0.020, 1.440), 0.009), ((0.778, -0.036, 1.437), 0.004)]
    trings = []
    for (c, r) in tprof:
        c = Vector((s * c[0], c[1], c[2]))
        trings.append([tuple(c + Vector((0, r * math.cos(2 * math.pi * j / 8), r * math.sin(2 * math.pi * j / 8)))) for j in range(8)])
    v, f = bridge(trings, closed=True, cap_start=True, cap_end=True)
    parts.append(mk_obj('Thumb', v, f, [M_LEATHER]))
    return join_ob(parts, 'CipherArm' + ('L' if s > 0 else 'R'))

legs = [leg(1), leg(-1)]
boots = [boot(1), boot(-1)]
arms_ob = [arm_mesh(1), arm_mesh(-1)]

# ----------------------------------------------------------------------------- coat atlas bake
log('geometry built')
IMG_W = 1024
img_base = bpy.data.images.new('cipher_coat_base', IMG_W, IMG_W, alpha=False)
img_emit = bpy.data.images.new('cipher_coat_emit', IMG_W, IMG_W, alpha=False)
img_norm = bpy.data.images.new('cipher_coat_normal', IMG_W, IMG_W, alpha=False)
img_norm.colorspace_settings.name = 'Non-Color'
img_base.colorspace_settings.name = 'sRGB'; img_emit.colorspace_settings.name = 'sRGB'

def bake_targets(nt):
    tg = {}
    for key, im in (('base', img_base), ('emit', img_emit), ('norm', img_norm)):
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = im; n.name = 'bake_' + key; tg[key] = n
    return tg

def proc_cloth_material():
    m = bpy.data.materials.new('cp_cloth'); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']; L = nt.links.new
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); L(tc.outputs['Object'], sep.inputs['Vector'])
    def cracks(scale, width, gain):
        vor = nt.nodes.new('ShaderNodeTexVoronoi'); vor.feature = 'DISTANCE_TO_EDGE'; vor.inputs['Scale'].default_value = scale
        vor.inputs['Randomness'].default_value = 1.0; L(tc.outputs['Object'], vor.inputs['Vector'])
        edge = nt.nodes.new('ShaderNodeMapRange'); edge.inputs['From Min'].default_value = 0.0; edge.inputs['From Max'].default_value = width
        edge.inputs['To Min'].default_value = gain; edge.inputs['To Max'].default_value = 0.0; L(vor.outputs['Distance'], edge.inputs['Value'])
        return edge.outputs['Result']
    big = cracks(5.5, 0.016, 1.0)
    small = cracks(15.0, 0.020, 0.75)
    cr_max = nt.nodes.new('ShaderNodeMath'); cr_max.operation = 'MAXIMUM'; L(big, cr_max.inputs[0]); L(small, cr_max.inputs[1])
    cov = nt.nodes.new('ShaderNodeTexNoise'); cov.inputs['Scale'].default_value = 4.2; cov.inputs['Detail'].default_value = 3.0; L(tc.outputs['Object'], cov.inputs['Vector'])
    covr = nt.nodes.new('ShaderNodeMapRange'); covr.inputs['From Min'].default_value = 0.46; covr.inputs['From Max'].default_value = 0.56; L(cov.outputs['Factor'], covr.inputs['Value'])
    side = nt.nodes.new('ShaderNodeMapRange'); side.inputs['From Min'].default_value = -0.02; side.inputs['From Max'].default_value = 0.06; L(sep.outputs['X'], side.inputs['Value'])
    by = nt.nodes.new('ShaderNodeMapRange'); by.inputs['From Min'].default_value = 0.05; by.inputs['From Max'].default_value = 0.14; L(sep.outputs['Y'], by.inputs['Value'])
    bx = nt.nodes.new('ShaderNodeMapRange'); bx.inputs['From Min'].default_value = -0.20; bx.inputs['From Max'].default_value = -0.06; L(sep.outputs['X'], bx.inputs['Value'])
    bspread = nt.nodes.new('ShaderNodeMath'); bspread.operation = 'MULTIPLY'; L(by.outputs['Result'], bspread.inputs[0]); L(bx.outputs['Result'], bspread.inputs[1])
    bspread2 = nt.nodes.new('ShaderNodeMath'); bspread2.operation = 'MULTIPLY'; L(bspread.outputs[0], bspread2.inputs[0]); bspread2.inputs[1].default_value = 0.5
    mask = nt.nodes.new('ShaderNodeMath'); mask.operation = 'MAXIMUM'; L(side.outputs['Result'], mask.inputs[0]); L(bspread2.outputs[0], mask.inputs[1])
    top = nt.nodes.new('ShaderNodeMapRange'); top.inputs['From Min'].default_value = 1.58; top.inputs['From Max'].default_value = 1.46
    top.inputs['To Min'].default_value = 0.15; top.inputs['To Max'].default_value = 1.0; L(sep.outputs['Z'], top.inputs['Value'])
    m1 = nt.nodes.new('ShaderNodeMath'); m1.operation = 'MULTIPLY'; L(cr_max.outputs[0], m1.inputs[0]); L(covr.outputs['Result'], m1.inputs[1])
    m2 = nt.nodes.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'; L(m1.outputs[0], m2.inputs[0]); L(mask.outputs[0], m2.inputs[1])
    m3 = nt.nodes.new('ShaderNodeMath'); m3.operation = 'MULTIPLY'; L(m2.outputs[0], m3.inputs[0]); L(top.outputs['Result'], m3.inputs[1])
    em = nt.nodes.new('ShaderNodeMath'); em.operation = 'MINIMUM'; L(m3.outputs[0], em.inputs[0]); em.inputs[1].default_value = 1.0
    emit_mask = em.outputs[0]
    wv = nt.nodes.new('ShaderNodeTexNoise'); wv.inputs['Scale'].default_value = 150.0; wv.inputs['Detail'].default_value = 2.0; wv.inputs['Roughness'].default_value = 0.55; L(tc.outputs['Object'], wv.inputs['Vector'])
    wv2 = nt.nodes.new('ShaderNodeTexNoise'); wv2.inputs['Scale'].default_value = 9.0; wv2.inputs['Detail'].default_value = 4.0; L(tc.outputs['Object'], wv2.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = 0.32; ramp.color_ramp.elements[0].color = (0.0045, 0.0052, 0.0048, 1)
    ramp.color_ramp.elements[1].position = 0.74; ramp.color_ramp.elements[1].color = (0.017, 0.019, 0.018, 1); L(wv2.outputs['Factor'], ramp.inputs['Factor'])
    weave = nt.nodes.new('ShaderNodeMapRange'); weave.inputs['From Min'].default_value = 0.25; weave.inputs['From Max'].default_value = 0.75
    weave.inputs['To Min'].default_value = 0.70; weave.inputs['To Max'].default_value = 1.32; L(wv.outputs['Factor'], weave.inputs['Value'])
    base_mul = nt.nodes.new('ShaderNodeMixRGB'); base_mul.blend_type = 'MULTIPLY'; base_mul.inputs['Fac'].default_value = 1.0
    L(ramp.outputs['Color'], base_mul.inputs['Color1']); L(weave.outputs['Result'], base_mul.inputs['Color2'])
    cr_ramp = nt.nodes.new('ShaderNodeValToRGB'); cr_ramp.color_ramp.elements[0].position = 0.0; cr_ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    cr_ramp.color_ramp.elements[1].position = 1.0; cr_ramp.color_ramp.elements[1].color = (0.030, 0.042, 0.035, 1); L(emit_mask, cr_ramp.inputs['Factor'])
    base_add = nt.nodes.new('ShaderNodeMixRGB'); base_add.blend_type = 'ADD'; base_add.inputs['Fac'].default_value = 0.35
    L(base_mul.outputs['Color'], base_add.inputs['Color1']); L(cr_ramp.outputs['Color'], base_add.inputs['Color2'])
    L(base_add.outputs['Color'], p.inputs['Base Color'])
    em_col = nt.nodes.new('ShaderNodeMixRGB'); em_col.blend_type = 'MIX'
    em_col.inputs['Color1'].default_value = (0, 0, 0, 1); em_col.inputs['Color2'].default_value = (1, 1, 1, 1); L(emit_mask, em_col.inputs['Fac'])
    L(em_col.outputs['Color'], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = 1.0
    hneg = nt.nodes.new('ShaderNodeMath'); hneg.operation = 'MULTIPLY'; L(emit_mask, hneg.inputs[0]); hneg.inputs[1].default_value = -1.35
    hadd = nt.nodes.new('ShaderNodeMath'); hadd.operation = 'ADD'; L(weave.outputs['Result'], hadd.inputs[0]); L(hneg.outputs[0], hadd.inputs[1])
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.36; bump.inputs['Distance'].default_value = 0.003; L(hadd.outputs[0], bump.inputs['Height'])
    L(bump.outputs['Normal'], p.inputs['Normal'])
    p.inputs['Roughness'].default_value = 0.82; p.inputs['Metallic'].default_value = 0.02
    return m, bake_targets(nt)

def proc_lining_material():
    m = bpy.data.materials.new('cp_lining'); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']; L = nt.links.new
    tc = nt.nodes.new('ShaderNodeTexCoord')
    brick = nt.nodes.new('ShaderNodeTexBrick'); brick.inputs['Scale'].default_value = 46.0
    brick.inputs['Mortar Size'].default_value = 0.22; brick.inputs['Brick Width'].default_value = 0.55; brick.inputs['Row Height'].default_value = 0.20
    brick.inputs['Color1'].default_value = (1, 1, 1, 1); brick.inputs['Color2'].default_value = (1, 1, 1, 1); brick.inputs['Mortar'].default_value = (0, 0, 0, 1)
    brick.offset = 0.5; L(tc.outputs['Object'], brick.inputs['Vector'])
    cov = nt.nodes.new('ShaderNodeTexNoise'); cov.inputs['Scale'].default_value = 14.0; cov.inputs['Detail'].default_value = 1.0; L(tc.outputs['Object'], cov.inputs['Vector'])
    covr = nt.nodes.new('ShaderNodeMapRange'); covr.inputs['From Min'].default_value = 0.44; covr.inputs['From Max'].default_value = 0.52; L(cov.outputs['Factor'], covr.inputs['Value'])
    cell = nt.nodes.new('ShaderNodeMapRange'); cell.inputs['From Min'].default_value = 0.35; cell.inputs['From Max'].default_value = 0.5; L(brick.outputs['Fac'], cell.inputs['Value'])
    cell2 = nt.nodes.new('ShaderNodeMath'); cell2.operation = 'SUBTRACT'; cell2.inputs[0].default_value = 1.0; L(cell.outputs['Result'], cell2.inputs[1])
    mm = nt.nodes.new('ShaderNodeMath'); mm.operation = 'MULTIPLY'; L(cell2.outputs[0], mm.inputs[0]); L(covr.outputs['Result'], mm.inputs[1])
    em = mm.outputs[0]
    p.inputs['Base Color'].default_value = (0.014, 0.016, 0.015, 1.0)
    emc = nt.nodes.new('ShaderNodeMixRGB'); emc.inputs['Color1'].default_value = (0, 0, 0, 1); emc.inputs['Color2'].default_value = (1, 1, 1, 1); L(em, emc.inputs['Fac']); L(emc.outputs['Color'], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = 1.0
    p.inputs['Roughness'].default_value = 0.6
    return m, bake_targets(nt)

M_CLOTH, TG_CLOTH = proc_cloth_material()
M_LINING, TG_LINING = proc_lining_material()
for ob in [coat, collar] + lapels + sleeves + tails:
    for slot in ob.material_slots:
        if slot.material == M_SUIT: slot.material = M_CLOTH
        elif slot.material == M_LEATHER: slot.material = M_LINING
coat_ob = join_ob([coat, collar] + lapels + sleeves + tails, 'CipherCoat')
log('coat joined: %d verts, %d polys, slots %s' % (len(coat_ob.data.vertices), len(coat_ob.data.polygons), [s.material.name for s in coat_ob.material_slots]))

for o in bpy.context.selected_objects: o.select_set(False)
bpy.context.view_layer.objects.active = coat_ob; coat_ob.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.004, area_weight=0.0)
bpy.ops.object.mode_set(mode='OBJECT')
log('UV atlas done: %d loops' % len(coat_ob.data.loops))

def bake_all():
    scn.render.engine = 'CYCLES'; scn.cycles.device = 'CPU'; scn.cycles.samples = 1
    scn.render.bake.margin = 6; scn.render.bake.use_clear = True
    for o in bpy.context.selected_objects: o.select_set(False)
    bpy.context.view_layer.objects.active = coat_ob; coat_ob.select_set(True)
    tmap = {'cp_cloth': TG_CLOTH, 'cp_lining': TG_LINING}
    for kind, btype, extra in (('base', 'DIFFUSE', {'pass_filter': {'COLOR'}}), ('emit', 'EMIT', {}), ('norm', 'NORMAL', {'normal_space': 'TANGENT'})):
        for mat in coat_ob.data.materials:
            nt = mat.node_tree
            for n in nt.nodes: n.select = False
            nt.nodes.active = tmap[mat.name][kind]; tmap[mat.name][kind].select = True
        t0 = time.perf_counter()
        bpy.ops.object.bake(type=btype, margin=6, use_clear=True, **extra)
        log('bake %s: %.1fs' % (kind, time.perf_counter() - t0))
    for im, nm in ((img_base, 'cipher_coat_base'), (img_emit, 'cipher_coat_emit'), (img_norm, 'cipher_coat_normal')):
        im.filepath_raw = os.path.join(WORK, nm + '.png'); im.file_format = 'PNG'; im.save()

if not NO_BAKE:
    bake_all()
    log('baked maps saved to ' + WORK)
else:
    for im, c in ((img_base, (0.06, 0.065, 0.06, 1)), (img_emit, (0, 0, 0, 1)), (img_norm, (0.5, 0.5, 1.0, 1))):
        im.pixels.foreach_set(list(c) * (IMG_W * IMG_W)); im.update()

def finalize_material(mat, rough, metal):
    nt = mat.node_tree; p = nt.nodes['Principled BSDF']
    for l in list(nt.links):
        if l.to_node == p: nt.links.remove(l)
    for n in list(nt.nodes):
        if n != p and n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
    L = nt.links.new
    tb = nt.nodes.new('ShaderNodeTexImage'); tb.image = img_base
    te = nt.nodes.new('ShaderNodeTexImage'); te.image = img_emit
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img_norm
    nm = nt.nodes.new('ShaderNodeNormalMap')
    L(tb.outputs['Color'], p.inputs['Base Color'])
    L(te.outputs['Color'], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = 1.0
    L(tn.outputs['Color'], nm.inputs['Color']); L(nm.outputs['Normal'], p.inputs['Normal'])
    p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
finalize_material(M_CLOTH, 0.82, 0.02)
finalize_material(M_LINING, 0.55, 0.0)

# ----------------------------------------------------------------------------- explicit skin weights
def blend_chain(val, centers):
    """centers: [(bone, value)] sorted ascending by value -> {bone: weight}"""
    if val <= centers[0][1]: return {centers[0][0]: 1.0}
    if val >= centers[-1][1]: return {centers[-1][0]: 1.0}
    for i in range(len(centers) - 1):
        a, b = centers[i], centers[i + 1]
        if a[1] <= val <= b[1]:
            t = (val - a[1]) / (b[1] - a[1])
            t = t * t * (3 - 2 * t)
            return {a[0]: 1 - t, b[0]: t}
    return {centers[-1][0]: 1.0}

TORSO_CHAIN = [('pelvis', 0.97), ('spine_01', 1.10), ('spine_02', 1.24), ('spine_03', 1.40), ('neck_01', 1.55)]
def w_torso(co): return blend_chain(co.z, TORSO_CHAIN)
def w_collar(co): return blend_chain(co.z + 0.06, TORSO_CHAIN[-3:])   # collar follows the neck a bit more
def w_head(co): return blend_chain(co.z, [('spine_03', 1.46), ('neck_01', 1.555), ('Head', 1.655)])
def w_arm(co):
    s = 'l' if co.x > 0 else 'r'; x = abs(co.x)
    return blend_chain(x, [('spine_03', 0.10), ('upperarm_' + s, 0.20), ('lowerarm_' + s, 0.45), ('hand_' + s, 0.705)])
def w_leg(co):
    s = 'l' if co.x > 0 else 'r'
    return blend_chain(co.z, [('foot_' + s, 0.03), ('calf_' + s, 0.12), ('calf_' + s, 0.30)] if False else [('foot_' + s, 0.05), ('calf_' + s, 0.14), ('thigh_' + s, 0.56), ('thigh_' + s, 0.93), ('pelvis', 0.99)][:1] + [('calf_' + s, 0.14), ('thigh_' + s, 0.56), ('pelvis', 1.00)])
def w_tail(co):
    s = 'l' if co.x > 0 else 'r'
    return blend_chain(co.z, [('calf_' + s, 0.30), ('calf_' + s, 0.46), ('thigh_' + s, 0.62), ('pelvis', 1.02)])
def w_boot(co):
    s = 'l' if co.x > 0 else 'r'
    w = blend_chain(co.z, [('foot_' + s, 0.045), ('calf_' + s, 0.16)])
    return w
def w_eye(co): return {'Head': 1.0}

def skin(ob, wfn):
    groups = {}
    for vert in ob.data.vertices:
        w = wfn(vert.co)
        tot = sum(max(0.0, v) for v in w.values()) or 1.0
        for b, val in w.items():
            if val <= 1e-4 or b not in arm.data.bones: continue
            g = groups.get(b)
            if g is None: g = ob.vertex_groups.new(name=b); groups[b] = g
            g.add([vert.index], val / tot, 'REPLACE')
    am = ob.modifiers.new('Armature', 'ARMATURE'); am.object = arm
    ob.parent = arm; ob.matrix_parent_inverse = arm.matrix_world.inverted()

mask_ob = join_ob([mask, neck, crest], 'CipherMask')
harness_ob = join_ob(straps + [belt] + buckles, 'CipherHarness')
skin(coat_ob, w_torso); skin(mask_ob, w_head); skin(eyes_ob, w_eye); skin(harness_ob, w_torso)
skin(torso, w_torso)
for ob in legs: skin(ob, w_leg)
for ob in boots: skin(ob, w_boot)
for ob in arms_ob: skin(ob, w_arm)
log('skinned all meshes')

# ----------------------------------------------------------------------------- shards: forearm blades + shoulder orbits
def crystal(verts, faces, mat_idx, L, r, sides, M, taper=0.55):
    prof = [(-0.50, 0.02), (-0.20, taper), (0.12, 1.0), (0.30, 0.58)]
    base = len(verts)
    for (y, rr) in prof:
        for k in range(sides):
            a = 2 * math.pi * k / sides + 0.3
            verts.append(tuple(M @ Vector((math.cos(a) * r * rr, y * L, math.sin(a) * r * rr))))
    tip = len(verts); verts.append(tuple(M @ Vector((0, 0.5 * L, 0))))
    for i in range(len(prof) - 1):
        for k in range(sides):
            a = base + i * sides + k; b = base + i * sides + (k + 1) % sides
            faces.append((a, b, b + sides, a + sides, mat_idx))
    for k in range(sides):
        faces.append((base + (len(prof) - 1) * sides + k, base + (len(prof) - 1) * sides + (k + 1) % sides, tip, mat_idx))
    verts.append(tuple(M @ Vector((0, -0.5 * L, 0)))); bi = len(verts) - 1
    for k in range(sides):
        faces.append((bi, base + (k + 1) % sides, base + k, mat_idx))

def shard_object(name, parts, mats, parent):
    V = []; F = []
    for (mat_idx, L, r, sides, M) in parts:
        sub_v = []; sub_f = []
        crystal(sub_v, sub_f, mat_idx, L, r, sides, M)
        o = len(V); V.extend(sub_v)
        F.extend([tuple([i + o for i in fc[:-1]] + [fc[-1]]) for fc in sub_f])
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], [fc[:-1] for fc in F]); me.update()
    for m in mats: me.materials.append(m)
    for p, fc in zip(me.polygons, F): p.material_index = fc[-1]; p.use_smooth = False
    ob = bpy.data.objects.new(name, me); scn.collection.objects.link(ob)
    ob.parent = parent; ob.matrix_parent_inverse = Matrix.Identity(4)
    return ob

def empty_at(name, world):
    e = bpy.data.objects.new(name, None); scn.collection.objects.link(e); e.empty_display_size = 0.08; e.matrix_world = world
    return e
def T(x, y, z): return Matrix.Translation((x, y, z))
def rot_from_y(y_dir):
    return Vector((0, 1, 0)).rotation_difference(Vector(y_dir).normalized()).to_matrix().to_4x4()

blade_objs = []
for s, nm, L in ((1, 'cipherBladeL', 0.44), (-1, 'cipherBladeR', 0.50)):
    e = empty_at(nm, T(s * 0.60, -0.066, 1.495) @ rot_from_y((-s * 0.90, -0.10, 0.42)))
    parts = [
        (0, L, 0.036, 6, T(0, L * 0.08, 0)),
        (1, L * 0.58, 0.014, 5, T(0, L * 0.06, 0)),
        (0, 0.12, 0.016, 5, T(s * 0.060, -0.15, 0.03) @ Euler((0.3, 0.5, s * 0.5)).to_matrix().to_4x4()),
        (0, 0.09, 0.012, 5, T(-s * 0.04, 0.20, 0.04) @ Euler((0.2, 0.1, -s * 0.4)).to_matrix().to_4x4()),
        (0, 0.07, 0.011, 5, T(s * 0.03, -0.25, -0.03) @ Euler((0.4, 0.8, s * 0.9)).to_matrix().to_4x4()),
    ]
    shard_object(nm + 'Mesh', parts, [M_GLASS, M_CORE], e)
    blade_objs.append((e, nm, 'lowerarm_l' if s > 0 else 'lowerarm_r'))

def orbit_shards(name, center, rad, defs):
    e = empty_at(name, T(*center))
    parts = []
    for (ang, yy, ln, tilt) in defs:
        px = math.cos(ang) * rad; pz3 = math.sin(ang) * rad * 0.62 - 0.02
        M = T(px, -pz3, yy) @ Euler((0.30 + tilt * 0.45, 0.18 * math.sin(ang), -ang + 0.5)).to_matrix().to_4x4()
        parts.append((0, ln, ln * 0.17, 6, M))
        parts.append((1, ln * 0.60, ln * 0.075, 5, M))
    shard_object(name + 'Shards', parts, [M_GLASS, M_CORE], e)
    return e

orb1 = orbit_shards('cipherOrbit', (0.0, 0.053, 1.418), 0.31, [[0.4, 0.14, 0.15, 0.5], [1.45, 0.04, 0.11, 0.9], [2.5, 0.16, 0.14, 0.35], [3.6, 0.06, 0.10, 0.75], [4.7, 0.14, 0.13, 0.55]])
orb2 = orbit_shards('cipherOrbit2', (0.0, 0.063, 1.468), 0.24, [[0.9, 0.18, 0.09, 0.8], [2.8, 0.22, 0.08, 0.6], [4.2, 0.18, 0.10, 0.9]])

def bone_parent(obj, bone, world):
    obj.parent = arm; obj.parent_type = 'BONE'; obj.parent_bone = bone
    bpy.context.view_layer.update()
    obj.matrix_world = world
    bpy.context.view_layer.update()
for (e, nm, bone) in blade_objs:
    bone_parent(e, bone, e.matrix_world.copy())
bone_parent(orb1, 'spine_03', orb1.matrix_world.copy())
bone_parent(orb2, 'spine_03', orb2.matrix_world.copy())
log('shards built and bone-parented')

# ----------------------------------------------------------------------------- export
for o in bpy.context.selected_objects: o.select_set(False)
skinned = [coat_ob, mask_ob, eyes_ob, harness_ob, torso] + legs + boots + arms_ob
exports = list(skinned) + [x for x in bpy.data.objects if x.type == 'MESH' and x.parent and x.parent.type == 'EMPTY'] + [x for x in bpy.data.objects if x.type == 'EMPTY'] + [arm]
for o in exports: o.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, 'cipher.blend'))
t0 = time.perf_counter()
RAW = os.path.join(WORK, 'cipher_raw.glb')
bpy.ops.export_scene.gltf(filepath=RAW, export_format='GLB', use_selection=True, export_apply=False,
                          export_animations=False, export_skins=True, export_image_format='WEBP', export_image_quality=80,
                          export_yup=True, export_extras=False)
# Blender re-derives joint rest frames on export; clips.glb tracks are authored for the donor
# skeleton's original glTF joint frames, so re-base the joint block onto blastforge.glb's.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cipher_rebase
cipher_rebase.rebase(RAW, os.path.join(ROOT, 'public/assets/chars/blastforge.glb'), OUT)
log('exported %s: %d bytes in %.1fs' % (OUT, os.path.getsize(OUT), time.perf_counter() - t0))
tris = 0
for o in exports:
    if o.type == 'MESH':
        t = sum(len(p.vertices) - 2 for p in o.data.polygons); tris += t
        print('  MESH %-22s tris %6d  verts %6d  mats %s' % (o.name, t, len(o.data.vertices), [m.name for m in o.data.materials]), flush=True)
print('TOTAL_TRIS', tris, 'GLB_BYTES', os.path.getsize(OUT), flush=True)
