"""Sample CC0 mesh2motion / Quaternius human animations to JSON (run inside Blender).

blender -b -P scripts/anim/sample_clips.py -- <rigs/human dir> <out.json> key=relative/path ...

Every deform bone is sampled in armature space together with its rest matrix, so the retarget step
(scripts/anim/build_clips.mjs) does not depend on bone roll or on the control rig.
"""
import bpy, sys, json, os

src, out, *jobs = sys.argv[sys.argv.index('--') + 1:]
FPS = 30
result = {}
for job in jobs:
    key, rel = job.split('=')
    bpy.ops.wm.open_mainfile(filepath=os.path.join(src, rel + '.blend'), load_ui=False)
    sc = bpy.context.scene
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE' and 'pelvis' in o.data.bones and o.animation_data and o.animation_data.action)
    if arm.name not in sc.collection.all_objects: sc.collection.objects.link(arm)
    act = arm.animation_data.action
    f0, f1 = act.frame_range
    names = [b.name for b in arm.data.bones if b.use_deform]
    fps = sc.render.fps / sc.render.fps_base
    dur = (f1 - f0) / fps
    n = max(2, round(dur * FPS) + 1)
    rest = {b: [list(r) for r in arm.data.bones[b].matrix_local] for b in names}
    frames = []
    for i in range(n):
        t = f0 + (f1 - f0) * i / (n - 1)
        sc.frame_set(int(t), subframe=t - int(t))
        ev = arm.evaluated_get(bpy.context.evaluated_depsgraph_get())
        fr = {}
        for b in names:
            m = ev.pose.bones[b].matrix
            q = m.to_quaternion(); p = m.to_translation()
            fr[b] = [round(v, 5) for v in (q.x, q.y, q.z, q.w, p.x, p.y, p.z)]
        frames.append(fr)
    result[key] = dict(dur=dur, rest=rest, frames=frames)
    print('SAMPLED', key, act.name, round(dur, 2), n, flush=True)
json.dump(result, open(out, 'w'))
