"""Original street pieces for the plaza: three cars, two trees, a bronze Blood King, traffic lights, bollards, parasols.
   blender -b -P plaza_build.py -- <bloodking.glb> <font.ttf> <out.glb>"""
import bpy, bmesh, math, random, sys
from mathutils import Vector as V, Matrix
from mathutils.bvhtree import BVHTree
KING, FONT, OUT = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True); D = bpy.data; C = bpy.context; pi = math.pi
MATS = {}
def mat(n, col=(1, 1, 1), rough=.5, metal=0., emit=None, vc=False):
    if n in MATS: return MATS[n]
    m = D.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; m.use_backface_culling = True
    if vc: a = m.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'; m.node_tree.links.new(a.outputs[0], b.inputs['Base Color'])
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = 1
    MATS[n] = m; return m
for a in (('paint', (1, 1, 1), .28, .25), ('carglass', (.012, .015, .018), .05, .2), ('rubber', (.018, .018, .02), .85), ('alloy', (.45, .46, .48), .32, .9), ('trim', (.02, .021, .024), .5), ('chrome', (.6, .61, .63), .16, 1.), ('headlamp', (.8, .82, .85), .12, .1), ('taillamp', (.32, .012, .01), .18), ('plate', (.72, .7, .6), .5), ('iron', (.028, .032, .034), .5, .7), ('canvas', (1, 1, 1), .9), ('wood', (.2, .11, .055), .75), ('red', (.25, .01, .008), .3), ('amber', (.25, .1, .005), .3), ('green', (.01, .16, .07), .3), ('bronze2', (.32, .2, .09), .36, .9)): mat(*a)
mat('bark', rough=.95, vc=True); mat('leaf', rough=.8, vc=True).use_backface_culling = False; mat('bronze', rough=.42, metal=.8, vc=True)
def obj(name, vs, fs, m, smooth=True):
    me = D.meshes.new(name); me.from_pydata([tuple(v) for v in vs], [], fs); me.materials.append(mat(m)); o = D.objects.new(name, me); C.collection.objects.link(o); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = smooth
    return o
def join(name, obs, angle=38):
    with C.temp_override(active_object=obs[0], object=obs[0], selected_objects=obs, selected_editable_objects=obs): bpy.ops.object.join()
    o = obs[0]; o.name = o.data.name = name
    with C.temp_override(active_object=o, object=o, selected_objects=[o], selected_editable_objects=[o]): bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    return o
def box(c, s, m, r=0, bevel=.006):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=s, verts=bm.verts)
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(s) * .4), segments=1, affect='EDGES', profile=.5)
    if r: bmesh.ops.rotate(bm, matrix=Matrix.Rotation(r, 3, 'X'), verts=bm.verts)
    bmesh.ops.translate(bm, vec=c, verts=bm.verts); me = D.meshes.new('b'); bm.to_mesh(me); bm.free(); me.materials.append(mat(m)); o = D.objects.new('b', me); C.collection.objects.link(o); return o
def lathe(prof, m, seg=16, at=(0, 0, 0), axis='Z'):
    vs = []; fs = []; n = len(prof)
    for i in range(seg):
        a = 2 * pi * i / seg
        for r, z in prof: p = V((r * math.cos(a), r * math.sin(a), z)); vs.append((p if axis == 'Z' else V((p.z, p.x, p.y))) + V(at))
    for i in range(seg):
        for k in range(n - 1): a, b = i * n + k, ((i + 1) % seg) * n + k; fs.append((a, b, b + 1, a + 1))
    return obj('l', vs, fs, m)
def lerp(a, b, t): return a + (b - a) * t
def curve(pts):
    def f(x):
        if x <= pts[0][0]: return pts[0][1]
        for (a, p), (b, q) in zip(pts, pts[1:]):
            if x <= b: t = (x - a) / (b - a); t = t * t * (3 - 2 * t); return lerp(p, q, t)
        return pts[-1][1]
    return f

# ------------------------------------------------------------------ cars (nose towards -Y)
def car(name, L, top, wid, roofz, base, roof, hw, wheels, R=.325, doors=(), belt=.93, ex=5.5, crown=.05):
    top, wid = curve(top), curve(wid); h = L / 2; ob = []
    ys = sorted({*[-h + L * i / 46 for i in range(47)], -h + .03, h - .03, -h + .09, h - .09}); prof = []
    def section(y):
        e = max(0, (abs(y) - h + .32) / .32) ** 2; w, t, b = wid(y), top(y), .2 + .13 * e
        return [(0, b), (w * .84, b), (w * .955, b + .075), (w * .985, .42), (w, .56), (w * .992, lerp(.56, t, .55)), (w * .965, t - .055), (w * .9, t - .012), (w * .72, t + .012), (w * .38, t + .026), (0, t + .03)]
    vs = []; fs = []; n = 11
    for y in ys: s = section(y); vs += [V((x, y, z)) for x, z in s] + [V((-x, y, z)) for x, z in s]
    for i in range(len(ys) - 1):
        for k in range(n - 1):
            for o in (0, n): a = i * 2 * n + o + k; b = a + 2 * n; fs.append((a, b, b + 1, a + 1))
    for e in (0, len(ys) - 1): fs += [(e * 2 * n + k, e * 2 * n + k + 1, e * 2 * n + n + k + 1, e * 2 * n + n + k) for k in range(n - 1)]
    body = obj('body', vs, fs, 'paint'); cut = []
    for y in wheels:
        for s in (-1, 1): c = lathe([(0, -.17), (R + .055, -.17), (R + .055, .17), (0, .17)], 'trim', 28, (s * (wid(y) - .1), y, R - .005), 'X'); cut.append(c)
    with C.temp_override(active_object=cut[0], object=cut[0], selected_objects=cut, selected_editable_objects=cut): bpy.ops.object.join()
    md = body.modifiers.new('b', 'BOOLEAN'); md.object = cut[0]; md.operation = 'DIFFERENCE'; md.solver = 'EXACT'; body.data.materials.append(mat('trim')); me = D.meshes.new_from_object(body.evaluated_get(C.evaluated_depsgraph_get())); body.modifiers.clear(); body.data = me; D.objects.remove(cut[0]); ob.append(body)
    # cabin: a superellipse that leans in as it rises
    def G(a, t, out=0.):
        f, r, w = lerp(base[0], roof[0], t ** .92), lerp(base[1], roof[1], t ** 1.05), lerp(hw[0], hw[1], t ** 1.25); c, s = math.cos(a), math.sin(a); p = 2 / ex
        x = math.copysign(abs(c) ** p, c) * (w + out); y = (f + r) / 2 + math.copysign(abs(s) ** p, s) * ((r - f) / 2 + out); return V((x, y, lerp(belt - .03, roofz, t)))
    N = 72; vs = []; fs = []; ts = [0, .12, .3, .5, .7, .86, .95, 1]
    for t in ts: vs += [G(2 * pi * i / N, t) for i in range(N)]
    c0 = V((0, (roof[0] + roof[1]) / 2, roofz)); K = len(ts)
    for k, (s, z) in enumerate(((.965, .018), (.88, .032), (.6, crown * .86), (.25, crown))): vs += [c0 + V(((p.x) * s, (p.y - c0.y) * s, z)) for p in (G(2 * pi * i / N, 1) for i in range(N))]
    for k in range(K + 3): fs += [(k * N + i, k * N + (i + 1) % N, (k + 1) * N + (i + 1) % N, (k + 1) * N + i) for i in range(N)]
    fs.append(tuple((K + 3) * N + i for i in range(N))); ob.append(obj('cabin', vs, fs, 'paint'))
    def pane(a0, a1, t0, t1, out=.005, m='carglass', na=12, nt=5):
        v = [G(lerp(a0, a1, i / na), lerp(t0, t1, j / nt), out) for j in range(nt + 1) for i in range(na + 1)]; f = [(j * (na + 1) + i, j * (na + 1) + i + 1, (j + 1) * (na + 1) + i + 1, (j + 1) * (na + 1) + i) for j in range(nt) for i in range(na)]; o = obj('pane', v, f, m)
        if m == 'carglass': pass
        ob.append(o)
    def ang(y, t):  # angle on the side wall where the cabin crosses y
        best = min((abs(G(-pi / 2 + pi * i / 400, t).y - y), -pi / 2 + pi * i / 400) for i in range(401)); return best[1]
    q = 1.02; pane(-pi / 2 - q, -pi / 2 + q, .1, .92, .006); pane(pi / 2 - q, pi / 2 + q, .16, .88, .006)
    for s in (0, 1):
        for y0, y1 in doors:
            m = (lambda a: a) if not s else (lambda a: pi - a); nA, nT = 8, 5; v = []
            for j in range(nT + 1):
                t = lerp(.12, .88, j / nT); a0, a1 = ang(max(y0, G(-pi / 2 + .62, t).y + .035), t), ang(min(y1, G(pi / 2 - .62, t).y - .035), t); v += [G(m(lerp(a0, a1, i / nA)), t, .006) for i in range(nA + 1)]
            ob.append(obj('side', v, [(j * (nA + 1) + i, j * (nA + 1) + i + 1, (j + 1) * (nA + 1) + i + 1, (j + 1) * (nA + 1) + i) for j in range(nT) for i in range(nA)], 'carglass'))
    # panel gaps, handles, sills
    def side(y, z):
        s = section(y); 
        for (x0, z0), (x1, z1) in zip(s[1:], s[2:]):
            if z0 <= z <= z1: return lerp(x0, x1, (z - z0) / max(1e-6, z1 - z0))
        return s[4][0]
    cuts = sorted({y for d in doors for y in d}); cuts = [cuts[0] - .06] + [(doors[i][1] + doors[i + 1][0]) / 2 for i in range(len(doors) - 1)] + [cuts[-1] + .02]
    for s in (-1, 1):
        for y in cuts:
            if any(abs(y - w) < R + .1 for w in wheels): zs = [.62 + (belt - .07 - .62) * k / 5 for k in range(6)]
            else: zs = [.33 + (belt - .06 - .33) * k / 8 for k in range(9)]
            v = []; [v.extend((V((s * (side(y, z) + .0015), y - .005, z)), V((s * (side(y, z) + .0015), y + .005, z)))) for z in zs]; ob.append(obj('gap', v, [(2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2) for k in range(len(zs) - 1)], 'trim'))
        for y in cuts[1:]: ob.append(box((s * (side(y - .14, belt - .14) + .012), y - .14, belt - .14), (.022, .15, .022), 'paint', 0, .008))
        ob.append(box((s * (wid(0) * .985), (wheels[0] + wheels[1]) / 2, .285), (.03, wheels[1] - wheels[0] - 2 * R - .16, .07), 'trim'))
        ob.append(box((s * (hw[0] + .1), base[0] + .33, belt + .07), (.17, .09, .12), 'paint', 0, .03)); ob.append(box((s * (hw[0] + .1), base[0] + .378, belt + .07), (.13, .012, .085), 'carglass', 0, .004))
        # lamps wrap the corners
        zf, zr = top(-h + .16) - .13, top(h - .12) - .14
        def lamp(y0, y1, z0, z1, m, inner):
            v = []; ny = 6
            for k in range(ny + 1): y = lerp(y0, y1, k / ny); v += [V((s * (side(y, z0) + .014), y, z0)), V((s * (side(y, z1) + .014), y, z1))]
            e = math.copysign(1, y0); yy = y0 + e * .016; v += [V((s * inner, yy, z0)), V((s * inner, yy, z1))]; f = [(2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2) for k in range(ny)]; f.append((2 * ny + 2, 2 * ny + 3, 1, 0)); ob.append(obj('lamp', v, f, m, False))
        lamp(-h + .0, -h + .34, zf - .055, zf + .055, 'headlamp', wid(-h) * .52); lamp(h - .0, h - .28, zr - .08, zr + .08, 'taillamp', wid(h) * .5)
    zf, zr = top(-h + .16) - .13, top(h - .12) - .14
    ob += [box((0, -h - .004, zf), (wid(-h) * .98, .02, .1), 'trim'), box((0, -h - .016, zf + .035), (wid(-h) * .9, .012, .012), 'chrome', 0, .003), box((0, -h - .016, zf), (.09, .02, .055), 'chrome', 0, .01), box((0, -h - .012, .4), (wid(-h) * 1.72, .05, .13), 'trim', 0, .02), box((0, h + .01, .4), (wid(h) * 1.76, .05, .15), 'trim', 0, .02), box((0, h + .012, zr - .02), (.5, .014, .115), 'plate', 0, .004), box((0, -h - .045, .41), (.5, .012, .11), 'plate', 0, .004), box((.42, h + .0, .24), (.09, .2, .05), 'chrome', 0, .015)]
    for y in wheels:
        for s in (-1, 1):
            x = s * (wid(y) - .115); ob.append(lathe([(R * .62, -.1), (R * .9, -.108), (R * .985, -.085), (R, -.05), (R, .05), (R * .985, .085), (R * .9, .108), (R * .62, .1)], 'rubber', 28, (x, y, R), 'X')); f = s * .085
            ob.append(lathe([(R * .64, f), (R * .6, f * .9), (R * .56, f * .35), (R * .2, f * .2), (0, f * .2)] if s > 0 else [(0, f * .2), (R * .2, f * .2), (R * .56, f * .35), (R * .6, f * .9), (R * .64, f)], 'trim', 24, (x, y, R), 'X')); ob.append(lathe([(R * .66, f * 1.05), (R * .58, f * 1.12), (R * .56, f * .8)], 'alloy', 28, (x, y, R), 'X')); ob.append(lathe([(.001, f * 1.0), (.05, f * .95), (.055, f * .6)], 'alloy', 12, (x, y, R), 'X'))
            for k in range(5):
                a = 2 * pi * k / 5 + .3; sp = box((0, 0, 0), (.022, .05, R * .56), 'alloy', 0, .006); sp.data.transform(Matrix.Translation(V((x + f * .85, y, R))) @ Matrix.Rotation(a, 4, 'X') @ Matrix.Translation(V((0, 0, R * .3)))); ob.append(sp)
    for s in (-1, 1): ob.append(box((s * .3, base[0] + .0, belt + .02), (.5, .012, .012), 'trim'))
    return join(name, ob)
car('sedan', 4.55, [(-2.28, .60), (-2.1, .74), (-1.6, .84), (-.95, .92), (0, .93), (1.4, .95), (1.95, .945), (2.17, .88), (2.28, .74)], [(-2.28, .72), (-2.12, .82), (-1.6, .885), (-.4, .905), (1.1, .905), (1.9, .87), (2.17, .82), (2.28, .74)], 1.40, (-1.02, 1.62), (-.12, .86), (.80, .585), (-1.36, 1.36), doors=((-.62, .2), (.29, 1.0)))
car('hatch', 3.95, [(-1.98, .62), (-1.82, .77), (-1.4, .87), (-.85, .95), (0, .955), (1.5, .97), (1.86, .95), (1.98, .82)], [(-1.98, .7), (-1.82, .8), (-1.3, .865), (0, .88), (1.1, .88), (1.75, .845), (1.98, .76)], 1.46, (-1.05, 1.9), (-.2, 1.42), (.79, .6), (-1.2, 1.24), .31, doors=((-.66, .24), (.33, 1.18)), belt=.955)
car('van', 4.7, [(-2.35, .7), (-2.2, .88), (-1.8, 1.02), (-1.35, 1.1), (0, 1.1), (2.2, 1.1), (2.35, 1.02)], [(-2.35, .76), (-2.18, .88), (-1.7, .94), (0, .95), (2.1, .95), (2.35, .9)], 1.95, (-1.82, 2.34), (-1.0, 2.26), (.92, .8), (-1.55, 1.45), .34, doors=((-1.35, -.45),), belt=1.1, ex=9, crown=.04)

# ------------------------------------------------------------------ street trees, most of the leaves already down
def tree(name, seed, H, leaves):
    R = random.Random(seed); vs = []; fs = []; cols = []; tips = []
    def limb(p, d, r, L, depth):
        seg = 5 if depth == 0 else 4 if depth < 3 else 2; n = 9 if depth == 0 else 6 if depth < 2 else 4 if depth < 4 else 3; prev = None; pts = [p.copy()]; d = d.normalized()
        for k in range(seg + 1):
            t = k / seg; rr = r * lerp(1.0, .62, t) * (1 + (.55 * (1 - t * 5) if depth == 0 and t < .2 else 0)); u = d.orthogonal().normalized(); w = d.cross(u); base = len(vs)
            for i in range(n): a = 2 * pi * i / n; vs.append(p + (u * math.cos(a) + w * math.sin(a)) * rr * (1 + (.09 * math.sin(a * 3 + k) if depth < 2 else 0))); g = R.uniform(.75, 1.1) * lerp(1, .72, depth / 5); cols.append((.105 * g, .088 * g, .07 * g))
            if prev is not None: fs.extend((prev + i, prev + (i + 1) % n, base + (i + 1) % n, base + i) for i in range(n))
            prev = base
            if k < seg: bend = .07 if depth == 0 else .2; d = (d + V((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-.35, .75 if depth else .4))) * bend).normalized(); p = p + d * (L / seg); pts.append(p.copy())
        if depth >= 3: tips.extend(pts[1:])
        if depth >= 5: return
        m = 4 if depth == 0 else 3 if depth < 4 else 2
        for i in range(m):
            q = pts[-1] if i < 2 else pts[-1 - min(len(pts) - 2, R.choice((1, 1, 2)))]; az = 2 * pi * (i / m) + R.uniform(-.6, .6); u = d.orthogonal().normalized(); w = d.cross(u); sp = R.uniform(.42, .85); limb(q, d * math.cos(sp) + (u * math.cos(az) + w * math.sin(az)) * math.sin(sp) + V((0, 0, .12)), r * .62 * R.uniform(.72, 1), L * R.uniform(.6, .8), depth + 1)
    limb(V((0, 0, -.05)), V((0, 0, 1)), .115, H, 0); b = obj('wood', vs, fs, 'bark'); lv = []; lf = []; lc = []; pal = ((.36, .13, .03), (.42, .2, .035), (.27, .075, .02), (.3, .23, .05), (.16, .15, .05))
    for _ in range(leaves):
        c = R.choice(tips) + V((R.gauss(0, .07), R.gauss(0, .07), R.gauss(-.04, .07))); a = V((R.gauss(0, 1), R.gauss(0, 1), R.gauss(-.7, .6))).normalized(); s = a.orthogonal().normalized(); s = Matrix.Rotation(R.uniform(0, 6), 3, a) @ s; z = R.uniform(.05, .095); k = len(lv); lv += [c, c + a * z * .55 + s * z * .36, c + a * z * 1.2, c + a * z * .55 - s * z * .36]; lf.append((k, k + 1, k + 2, k + 3)); g = R.uniform(.7, 1.25); lc += [tuple(x * g for x in R.choice(pal))] * 4
    me = D.meshes.new('lv'); me.from_pydata([tuple(v) for v in lv], [], lf); me.materials.append(mat('leaf')); l = D.objects.new('lv', me); C.collection.objects.link(l)
    # colours after the weld in obj(): nearest original vertex is the same index order because nothing was merged
    for o, cc in ((b, cols), (l, lc)):
        at = o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        for i, e in enumerate(at.data): e.color = (*cc[min(i, len(cc) - 1)], 1)
    return join(name, [b, l], 80)
tree('treeA', 11, 2.35, 1500); tree('treeB', 29, 2.15, 1150)

# ------------------------------------------------------------------ iron and canvas
bol = [(0, 0), (.095, 0), (.095, .06), (.07, .1), (.062, .16), (.055, .7), (.066, .72), (.066, .75), (.052, .77), (.058, .83), (.05, .89), (.028, .93), (0, .945)]; join('bollard', [lathe(bol, 'iron', 14)])
ob = [lathe([(0, 0), (.15, 0), (.15, .05), (.085, .12), (.075, .5), (.052, .6), (.045, 3.5), (0, 3.5)], 'iron', 12)]
for k, (y, z, n) in enumerate(((0, 3.15, 3),)):
    ob.append(box((0, -.16, z), (.29, .2, .92), 'trim', 0, .03)); ob.append(box((0, -.05, z - .25), (.05, .12, .05), 'iron')); ob.append(box((0, -.05, z + .25), (.05, .12, .05), 'iron'))
    for i, c in enumerate(('red', 'amber', 'green')):
        zz = z + .29 - .29 * i; l = lathe([(0, .02), (.06, .015), (.1, 0)], c, 18); l.data.transform(Matrix.Translation(V((0, -.262, zz))) @ Matrix.Rotation(pi / 2, 4, 'X')); ob.append(l); v = []; f = []
        for j in range(13): a = -.35 + (pi + .7) * j / 12; v += [V((math.cos(a) * .115, -.26, zz + math.sin(a) * .115)), V((math.cos(a) * .115, -.26 - .15 * (.55 + .45 * math.sin(max(0, min(pi, a)))), zz + math.sin(a) * .115))]
        ho = obj('hood', v, [(2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2) for j in range(12)], 'trim'); ho.data.materials[0].use_backface_culling = False; ob.append(ho)
ob += [box((0, -.09, 1.1), (.12, .06, .17), 'amber', 0, .01), box((.3, 0, 2.45), (.6, .012, .16), 'plate', 0, .003)]; join('signal', ob)
v = [V((0, 0, 2.62))]; f = []; n = 8
for r, z in ((.55, 2.48), (1.1, 2.3), (1.55, 2.12)): v += [V((math.cos(2 * pi * i / 16) * r * (1 if i % 2 == 0 else .945), math.sin(2 * pi * i / 16) * r * (1 if i % 2 == 0 else .945), z + (0 if i % 2 == 0 else -.035 * r))) for i in range(16)]
v += [p + V((0, 0, -.17)) for p in v[33:49]]; f = [(0, 1 + i, 1 + (i + 1) % 16) for i in range(16)] + [(1 + k * 16 + i, 1 + k * 16 + (i + 1) % 16, 17 + k * 16 + (i + 1) % 16, 17 + k * 16 + i) for k in range(3) for i in range(16)]; cv = obj('cv', v, f, 'canvas', False); cv.data.materials[0].use_backface_culling = False
ob = [cv, lathe([(0, 0), (.27, 0), (.27, .05), (.05, .09), (.05, .3), (.021, .32), (.021, 2.68), (.035, 2.7), (0, 2.76)], 'iron', 12)]
for i in range(8): a = 2 * pi * i / 8; p, q = V((0, 0, 2.6)), V((math.cos(a) * 1.54, math.sin(a) * 1.54, 2.1)); d = q - p; b = box((0, 0, 0), (.014, .014, d.length), 'wood', 0, 0); b.data.transform(Matrix.Translation((p + q) / 2 - V((0, 0, .02))) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()); ob.append(b)
join('parasol', ob)
join('grate', [lathe([(.17, .02), (.2, .026), (.62, .026), (.64, 0)], 'iron', 24)] + [box((math.cos(a) * .41, math.sin(a) * .41, .028), (.012, .012, .012), 'iron') for a in (0,)])

# ------------------------------------------------------------------ the monument
before = set(D.objects); bpy.ops.import_scene.gltf(filepath=KING); new = [o for o in D.objects if o not in before]; A = next(o for o in new if o.type == 'ARMATURE'); C.view_layer.update()
def turn(bone, ax, deg):
    b = A.pose.bones[bone]; m = A.matrix_world @ b.matrix; p = m.translation.copy(); b.matrix = A.matrix_world.inverted() @ Matrix.Translation(p) @ Matrix.Rotation(math.radians(deg), 4, ax) @ Matrix.Translation(-p) @ m; C.view_layer.update()
turn('upperarm_l', 'Y', 40); turn('upperarm_r', 'Y', -62); turn('lowerarm_l', 'Y', 78); turn('lowerarm_l', 'X', -18); turn('lowerarm_r', 'X', -30); turn('thigh_l', 'Y', -7); turn('thigh_r', 'Y', 9); turn('spine_03', 'Z', 8); turn('Head', 'Z', -14); turn('Head', 'X', 8)
dg = C.evaluated_depsgraph_get(); vs = []; fs = []
for o in new:
    if o.type != 'MESH' or o.name.startswith('Icosphere'): continue
    e = o.evaluated_get(dg); me = e.to_mesh(); k = len(vs); vs += [o.matrix_world @ v.co for v in me.vertices]; fs += [tuple(i + k for i in p.vertices) for p in me.polygons]; e.to_mesh_clear()
for o in new: D.objects.remove(o)
o = obj('king', vs, fs, 'bronze'); nf = len(o.data.polygons); md = o.modifiers.new('d', 'DECIMATE'); md.ratio = min(1, 15000 / nf); o.data = D.meshes.new_from_object(o.evaluated_get(C.evaluated_depsgraph_get())); o.modifiers.clear(); lo = min(v.co.z for v in o.data.vertices); o.data.transform(Matrix.Scale(1.62, 4) @ Matrix.Translation(V((0, 0, -lo)))); o.data.update()
bm = bmesh.new(); bm.from_mesh(o.data); T = BVHTree.FromBMesh(bm); bm.free(); R = random.Random(4); dirs = [V((R.gauss(0, 1), R.gauss(0, 1), R.gauss(0, 1))).normalized() for _ in range(26)]; at = o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
for v, e in zip(o.data.vertices, at.data):
    p = v.co + v.normal * .012; hit = tot = 0
    for d in dirs:
        if d.dot(v.normal) > .1: tot += 1; hit += T.ray_cast(p, d, .55)[0] is not None
    ao = 1 - hit / max(1, tot); run = max(0, v.normal.z) * .5 + .5 * (1 - ao) + .18 * math.sin(v.co.x * 23) * math.sin(v.co.z * 5); g = max(0, min(1, (run - .28) * 1.7)); br, pt = V((.2, .12, .055)), V((.1, .24, .19)); c = br.lerp(pt, g) * (.3 + .7 * ao); e.color = (*c, 1)
o.data.transform(Matrix.Translation(V((0, 0, 1.55)))); fo = D.fonts.load(FONT); cu = D.curves.new('t', 'FONT'); cu.body = 'LEAK'; cu.font = fo; cu.size = .62; cu.extrude = .025; cu.bevel_depth = .006; cu.align_x = 'CENTER'; cu.space_character = 1.12; t = D.objects.new('t', cu); C.collection.objects.link(t); C.view_layer.update(); me = D.meshes.new_from_object(t.evaluated_get(C.evaluated_depsgraph_get())); D.objects.remove(t); me.transform(Matrix.Translation(V((0, -1.105, .52))) @ Matrix.Rotation(pi / 2, 4, 'X')); me.materials.clear(); me.materials.append(mat('bronze2')); t = D.objects.new('t', me); C.collection.objects.link(t); join('statue', [o], 60); t.name = 'plaque'; t.data.name = 'plaque'
for o in D.objects: print('PART', o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), [round(x, 2) for x in o.dimensions])
bpy.ops.wm.save_as_mainfile(filepath=OUT.replace('.glb', '.blend')); bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_animations=False, export_apply=True, export_vertex_color='MATERIAL')
