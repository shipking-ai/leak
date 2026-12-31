# Render CIPHER QA frames from the exported GLB with Cycles CPU (no GPU needed).
#
#   .blender/bl.sh -b -P scripts/blender/cipher_render.py -- --out /tmp/bl/cipher_renders --views front,back,3q,close --palette p1 --samples 24 --w 480 --h 720
#   .blender/bl.sh -b -P scripts/blender/cipher_render.py -- --out shots --sheet blender-cipher-sheet.png --views front,back,3q,close --poses idle,attack,ko --samples 96 --w 640 --h 960
#
# Imports public/assets/chars/cipher.glb (what the game loads) and public/assets/anim/clips.glb (the shared
# clips), applies the P1 green / P2 magenta palette by material name (same names characters.ts recolours),
# lights the figure like the plaza (cool key, warm rim, green/pink bounce) and renders the requested cameras.
import bpy, os, sys, math, time
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GLB = os.path.join(ROOT, 'public/assets/chars/cipher.glb')
CLIPS = os.path.join(ROOT, 'public/assets/anim/clips.glb')
DONOR = os.path.join(ROOT, 'public/assets/chars/blastforge.glb')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index('--' + name) + 1] if ('--' + name) in argv else default
OUT = arg('out', '/tmp/bl/cipher_renders'); os.makedirs(OUT, exist_ok=True)
PALETTE = arg('palette', 'p1')
SAMPLES = int(arg('samples', '24')); W = int(arg('w', '480')); H = int(arg('h', '720'))
VIEWS = [v for v in arg('views', 'front,back,3q,close').split(',') if v and v != 'none']
POSES = [p for p in arg('poses', '').split(',') if p]
SHEET = arg('sheet', None)
T0 = time.perf_counter()

PAL = {
    'p1': {'glow': (0.12, 1.0, 0.42), 'cloth_tint': (0.96, 1.0, 0.97), 'suit': (0.018, 0.020, 0.019), 'rim': (0.25, 0.9, 0.5)},
    'p2': {'glow': (1.0, 0.14, 0.82), 'cloth_tint': (1.0, 0.88, 1.06), 'suit': (0.020, 0.018, 0.021), 'rim': (0.95, 0.3, 0.85)},
}[PALETTE]

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=GLB)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
print('[render] imported meshes:', sorted(o.name for o in bpy.data.objects if o.type == 'MESH'), flush=True)

# palette by material name (mirrors applyCipherPalette in src/game/characters.ts)
EMIT = {'cp_cloth': (0.92, 1.35), 'cp_lining': (1.0, 1.6), 'cp_glass': (1.0, 1.5), 'cp_glass_core': (1.0, 2.4), 'cp_eye': (1.0, 3.0)}
for m in bpy.data.materials:
    if not m.use_nodes: continue
    p = m.node_tree.nodes.get('Principled BSDF')
    if not p: continue
    if m.name in EMIT:
        nt = m.node_tree; ec = p.inputs['Emission Color']
        if ec.is_linked:
            # texture (crack / glyph mask) multiplied by the palette colour, like three's emissive x emissiveMap
            src = ec.links[0].from_socket; nt.links.remove(ec.links[0])
            mix = nt.nodes.new('ShaderNodeMixRGB'); mix.blend_type = 'MULTIPLY'; mix.inputs['Fac'].default_value = 1.0
            nt.links.new(src, mix.inputs['Color1']); mix.inputs['Color2'].default_value = (*PAL['glow'], 1.0)
            nt.links.new(mix.outputs['Color'], ec)
        else:
            ec.default_value = (*PAL['glow'], 1.0)
        p.inputs['Emission Strength'].default_value = EMIT[m.name][1] * EMIT[m.name][0]
    if m.name == 'cp_suit':
        p.inputs['Base Color'].default_value = (*PAL['suit'], 1.0)
    if m.name == 'cp_cloth':
        # coat base colour stays neutral charcoal; faint side tint
        p.inputs['Base Color'].default_value = (1, 1, 1, 1)

# ---- studio: dark backdrop, floor, three area lights tuned to the night-city palette
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
floor = bpy.context.active_object; floor.name = 'Floor'
fm = bpy.data.materials.new('FloorMat'); fm.use_nodes = True
fp = fm.node_tree.nodes['Principled BSDF']; fp.inputs['Base Color'].default_value = (0.022, 0.026, 0.030, 1); fp.inputs['Roughness'].default_value = 0.42
floor.data.materials.append(fm)
w = bpy.data.worlds.new('W'); scn.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.012, 0.016, 0.022, 1.0) if PALETTE == 'p1' else (0.020, 0.012, 0.020, 1.0)
def area(name, loc, target, energy, color, size):
    ld = bpy.data.lights.new(name, 'AREA'); ld.energy = energy; ld.color = color; ld.size = size
    lo = bpy.data.objects.new(name, ld); scn.collection.objects.link(lo); lo.location = loc
    lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
area('Key', (2.6, -2.8, 3.4), (0, 0, 1.15), 400, (0.88, 0.93, 1.0), 2.4)
area('Fill', (-2.8, -2.2, 1.9), (0, 0, 1.05), 130, (0.62, 0.74, 1.0), 3.2)
area('Rim', (-1.4, 2.6, 2.5), (0, 0, 1.25), 150, PAL['rim'], 1.8)
area('Rim2', (1.9, 2.4, 2.2), (0, 0, 1.1), 130, (1.0, 0.72, 0.42), 1.6)
area('BackDrop', (0.0, 1.2, 3.9), (0, 1.0, 1.0), 240, (0.35, 0.42, 0.62), 3.5)

cam_d = bpy.data.cameras.new('Cam'); cam_d.lens = 50
cam = bpy.data.objects.new('Cam', cam_d); scn.collection.objects.link(cam); scn.camera = cam
def set_cam(loc, target, lens=50):
    cam_d.lens = lens; cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()

scn.render.engine = 'CYCLES'; scn.cycles.device = 'CPU'
scn.cycles.samples = SAMPLES; scn.cycles.use_adaptive_sampling = True; scn.cycles.adaptive_threshold = 0.03
try: scn.cycles.use_denoising = True; scn.cycles.denoiser = 'OPENIMAGEDENOISE'
except Exception as e: print('[render] denoise off:', e, flush=True)
scn.render.resolution_x = W; scn.render.resolution_y = H; scn.render.resolution_percentage = 100
scn.render.image_settings.file_format = 'PNG'; scn.render.film_transparent = False

VIEW_CAMS = {
    'front': ((0.0, -3.15, 1.02), (0.0, 0.0, 0.96), 50),
    'back': ((0.0, 3.15, 1.02), (0.0, 0.0, 0.96), 50),
    '3q': ((2.15, -2.35, 1.22), (0.0, 0.0, 0.96), 50),
    'close': ((0.28, -1.22, 1.585), (0.0, 0.0, 1.56), 62),
}

def shoot(name, loc, target, lens, res_scale=1.0):
    set_cam(loc, target, lens)
    if res_scale != 1.0:
        scn.render.resolution_x = int(W * res_scale); scn.render.resolution_y = int(H * res_scale)
    else:
        scn.render.resolution_x = W; scn.render.resolution_y = H
    t0 = time.perf_counter(); scn.render.filepath = os.path.join(OUT, name + '.png')
    bpy.ops.render.render(write_still=True)
    print('[render] %s %dx%d %d spp: %.1fs' % (name, scn.render.resolution_x, scn.render.resolution_y, SAMPLES, time.perf_counter() - t0), flush=True)

def reset_action():
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
    # put the shard nodes back to their rest pose (clips do not key them; the game animates them in code)
    for nm in ('cipherBladeL', 'cipherBladeR', 'cipherOrbit', 'cipherOrbit2'):
        o = bpy.data.objects.get(nm)
        if o: o.rotation_mode = 'XYZ'

for v in VIEWS:
    loc, tgt, lens = VIEW_CAMS[v]
    shoot('%s-%s' % (PALETTE, v), loc, tgt, lens)

def _glb(path):
    import json, struct
    d = open(path, 'rb').read(); ln, = struct.unpack_from('<I', d, 12); js = json.loads(d[20:20 + ln]); bo = 20 + ln
    bl, = struct.unpack_from('<I', d, bo)
    return js, d[bo + 8:bo + 8 + bl]

def _acc(js, bin_, idx):
    import struct
    a = js['accessors'][idx]; bv = js['bufferViews'][a['bufferView']]
    n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0); stride = bv.get('byteStride', 4 * n)
    return [struct.unpack_from('<%df' % n, bin_, off + i * stride) for i in range(a['count'])]

def _trs(t, q, s):
    from mathutils import Matrix, Quaternion
    return Matrix.Translation(t) @ Quaternion((q[3], q[0], q[1], q[2])).to_matrix().to_4x4() @ Matrix.Diagonal((s[0], s[1], s[2], 1.0))

def _gltf_globals(clip=None, frac=0.0):
    """Joint world matrices (glTF Y-up) for the rest pose (clip=None) or a sampled clip frame.
    Evaluated from the raw glTF data so the pose is exactly what three.js plays in game
    (Blender's own clips.glb import does not convert animation-only joint tracks correctly)."""
    from mathutils import Matrix
    C, CB = _glb(CLIPS); D, DB = _glb(DONOR)
    dn = D['nodes']; cn = C['nodes']
    cpar = {}
    for i, n in enumerate(cn):
        for c in n.get('children', []): cpar[c] = i
    dpar = {}
    for i, n in enumerate(dn):
        for c in n.get('children', []): dpar[c] = i
    drest = {n['name']: (n.get('translation', [0, 0, 0]), n.get('rotation', [0, 0, 0, 1]), n.get('scale', [1, 1, 1])) for n in dn}
    loc = {}
    for i, n in enumerate(cn):
        t, q, s = drest.get(n['name'], ([0, 0, 0], [0, 0, 0, 1], [1, 1, 1]))
        loc[i] = [list(t), list(q), list(s)]
    if clip is not None:
        anim = next((a for a in C.get('animations', []) if a.get('name') == clip), None)
        if anim is None: return None
        for ch in anim['channels']:
            i = ch['target']['node']; path = ch['target']['path']
            if path not in ('translation', 'rotation', 'scale'): continue
            smp = anim['samplers'][ch['sampler']]
            times = [x[0] for x in _acc(C, CB, smp['input'])]; vals = _acc(C, CB, smp['output'])
            t = frac * times[-1]
            k = min(range(len(times)), key=lambda j: abs(times[j] - t))
            loc[i][{'translation': 0, 'rotation': 1, 'scale': 2}[path]] = list(vals[k])
    memo = {}
    def glob(i):
        if i not in memo:
            m = _trs(*loc[i])
            memo[i] = glob(cpar[i]) @ m if i in cpar else m
        return memo[i]
    return {cn[i]['name']: glob(i) for i in range(len(cn))}

def _rest_globals():
    D, DB = _glb(DONOR); dn = D['nodes']
    dpar = {}
    for i, n in enumerate(dn):
        for c in n.get('children', []): dpar[c] = i
    memo = {}
    def glob(i):
        if i not in memo:
            n = dn[i]; m = _trs(n.get('translation', [0, 0, 0]), n.get('rotation', [0, 0, 0, 1]), n.get('scale', [1, 1, 1]))
            memo[i] = glob(dpar[i]) @ m if i in dpar else m
        return memo[i]
    return {dn[i]['name']: glob(i) for i in range(len(dn))}

def apply_clip_pose(clip, frac):
    from mathutils import Matrix
    G = _gltf_globals(clip, frac); R = _rest_globals()
    if G is None: return False
    A = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))   # glTF Y-up -> Blender Z-up
    Ai = A.inverted()
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
    # parents before children
    bones = list(arm.pose.bones)
    depth = {}
    def dep(b):
        if b.name not in depth: depth[b.name] = 0 if b.parent is None else dep(b.parent) + 1
        return depth[b.name]
    for pb in sorted(bones, key=dep):
        if pb.name not in G or pb.name not in R: continue
        P = A @ (G[pb.name] @ R[pb.name].inverted()) @ Ai @ arm.data.bones[pb.name].matrix_local
        pb.matrix = P
        bpy.context.view_layer.update()
    hl = arm.matrix_world @ arm.pose.bones['hand_l'].matrix.translation
    print('[render] pose clip %s frac %.2f hand_l (%.2f, %.2f, %.2f)' % (clip, frac, hl.x, hl.y, hl.z), flush=True)
    return True

if POSES:
    POSE_FRAMES = {'idle': ('idle_ready', 0.35), 'run': ('run', 0.3), 'attack': ('light1', 0.36), 'heavy': ('heavy', 0.42), 'ko': ('ko', 0.55), 'awaken': ('awaken', 0.5), 'block': ('block', 0.5), 'hit': ('hit', 0.4)}
    for pname in POSES:
        clip, frac = POSE_FRAMES[pname]
        if not apply_clip_pose(clip, frac): print('[render] missing clip', clip); continue
        loc, tgt, lens = VIEW_CAMS['3q'] if pname not in ('ko', 'idle') else VIEW_CAMS['front']
        shoot('%s-pose-%s' % (PALETTE, pname), loc, tgt, lens)
    reset_action()

if SHEET:
    # stitch the rendered PNGs into one contact sheet with PIL (system python, run from the caller)
    print('[render] SHEET_FILES ' + ' '.join(sorted(f for f in os.listdir(OUT) if f.endswith('.png'))), flush=True)
print('[render] done in %.1fs' % (time.perf_counter() - T0), flush=True)
