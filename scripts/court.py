"""Bakes Shuttl's court textures in Blender (pip install bpy pillow numpy). Usage: python court.py mat|grain|floor OUT_DIR
mat    whole court mat, neutral grey shading (128 = no change): the game tints it, so one file serves every court colour
grain  tileable normal map of the vinyl's fine pebble, 0.5 m square
floor  tileable maple boards, 3.75 m square, in colour
"""
import bpy, sys, math, random
import numpy as np
from PIL import Image

what, out = sys.argv[1], sys.argv[2]
W, L, HW, SL = 3.05, 6.7, 2.59, 1.98            # COURT in src/sim/physics.ts
MAT_W, MAT_L = W * 2 + 2.4, L * 2 + 3.2         # MAT_W, MAT_L in src/render/textures.ts
random.seed(4)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples, sc.cycles.use_denoising = {'mat': 20, 'floor': 48, 'grain': 16}[what], what == 'mat'
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format = 'PNG'

def camera(w, h, px):
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(w, h)
    o = bpy.data.objects.new('c', cam); o.location = (0, 0, 5); sc.collection.objects.link(o); sc.camera = o
    sc.render.resolution_x, sc.render.resolution_y = round(w * px), round(h * px)

def lights(sun, sky, tilt):
    s = bpy.data.lights.new('s', 'SUN'); s.energy = sun; s.angle = 0.35
    o = bpy.data.objects.new('s', s); o.rotation_euler = (math.radians(-tilt), math.radians(-tilt * .6), 0); sc.collection.objects.link(o)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = sky

class Mat:
    """A few node helpers, to keep the materials readable."""
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.t.nodes.clear()
    def n(s, kind, props={}, **inp):
        nd = s.t.nodes.new(kind)
        for k, v in props.items(): setattr(nd, k, v)
        for k, v in inp.items():
            i = nd.inputs[int(k[1:])] if k[0] == '_' and k[1:].isdigit() else nd.inputs[k.replace('_', ' ')]
            if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, i)
            else: i.default_value = v
        return nd
    def math(s, op, a, b=0.0, c=0.0): return s.n('ShaderNodeMath', {'operation': op}, _0=a, _1=b, _2=c).outputs[0]
    def out(s, sh): s.n('ShaderNodeOutputMaterial', Surface=sh)
    def pos(s): return s.n('ShaderNodeNewGeometry').outputs['Position']

def box(x0, x1, y0, y1, z0, z1, mat, bevel=0.0, pid=None):
    me = bpy.data.meshes.new('b')
    v = [(x, y, z) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    me.from_pydata(v, [], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    me.materials.append(mat)
    o = bpy.data.objects.new('b', me); sc.collection.objects.link(o)
    if bevel:
        b = o.modifiers.new('v', 'BEVEL'); b.width = bevel; b.segments = 3
        me.polygons.foreach_set('use_smooth', [True] * 6)
        o.modifiers.new('w', 'WEIGHTED_NORMAL')
    if pid is not None: o['ox'], o['oy'], o['tone'], o['seed'] = pid
    return o

def render(name):
    p = f'{out}/{name}-raw.png'; sc.render.filepath = p; bpy.ops.render.render(write_still=True)
    return Image.open(p).convert('RGB')

if what == 'mat':
    camera(MAT_W, MAT_L, 160); lights(1.6, .55, 40)
    m = Mat('vinyl'); p = m.pos()
    # Broad, quiet unevenness in the vinyl, and a slightly paler patch where players stand most.
    broad = m.n('ShaderNodeTexNoise', Vector=p, Scale=.55, Detail=3.0).outputs[0]
    mid = m.n('ShaderNodeTexNoise', Vector=p, Scale=5.0, Detail=4.0).outputs[0]
    v = m.math('MULTIPLY_ADD', broad, .15, .5 - .075)
    v = m.math('ADD', v, m.math('MULTIPLY_ADD', mid, .035, -.0175))
    for y in (-3.3, 3.3):
        d = m.n('ShaderNodeVectorMath', {'operation': 'MULTIPLY'}, _0=m.n('ShaderNodeVectorMath', {'operation': 'SUBTRACT'}, _0=p, _1=(0, y, 0)).outputs[0], _1=(.5, .38, 0)).outputs[0]
        r = m.n('ShaderNodeVectorMath', {'operation': 'LENGTH'}, _0=d).outputs['Value']
        v = m.math('ADD', v, m.math('MULTIPLY', m.n('ShaderNodeMapRange', {'interpolation_type': 'SMOOTHERSTEP'}, Value=r, _1=0.0, _2=1.0, _3=1.0, _4=0.0).outputs[0], .05))
    # Pebbled vinyl, coarse enough to read from the match camera: raised beads with darker creases.
    cell = m.n('ShaderNodeTexVoronoi', {'feature': 'SMOOTH_F1'}, Vector=p, Scale=30.0, Smoothness=.5).outputs['Distance']
    v = m.math('SUBTRACT', v, m.math('MULTIPLY_ADD', cell, .22, -.1))
    col = m.n('ShaderNodeCombineColor', _0=v, _1=v, _2=v).outputs[0]
    bump = m.n('ShaderNodeBump', Strength=.5, Distance=.012, Height=m.math('SUBTRACT', 1.0, cell)).outputs[0]
    m.out(m.n('ShaderNodeBsdfDiffuse', Color=col, Normal=bump).outputs[0])
    # The mat comes as rolls laid across the court, their edges rounded where they meet.
    ends = [-MAT_L / 2, -4.4, 0, 4.4, MAT_L / 2]
    for a, b in zip(ends, ends[1:]): box(-MAT_W / 2, MAT_W / 2, a, b, -.03, 0, m.m, .004)
    # Painted lines stand just proud of the vinyl.
    h = .02
    bars = [(x - h, x + h, -L - h, L + h) for x in (-W, -HW, HW, W)]
    bars += [(-W - h, W + h, y - h, y + h) for y in (-L, L, -SL, SL, -(L - .76), L - .76)]
    bars += [(-h, h, -L, -SL), (-h, h, SL, L)]
    # Each a hair higher than the last, so crossing lines don't share a face.
    for i, b in enumerate(bars): box(*b, -.01, .004 + i * .0001, m.m, .003)
    # Shoe scuffs: short faint arcs, thickest where players push off and at the front of the court.
    for k in range(150):
        side = random.choice((-1, 1)); front = random.random() < .3
        cx, cy = random.gauss(0, 1.25), side * (random.gauss(2.3, .35) if front else random.gauss(3.9, 1.1))
        rad, wd, a0, sweep = random.uniform(.15, .5), random.uniform(.005, .016), random.uniform(0, 6.28), random.uniform(.3, 1.1)
        if k == 0: shades = [Mat('scuff%d' % i) for i in (0, 1)]
        if k == 0:
            for sh, g in zip(shades, (.2, .85)):
                mix = sh.n('ShaderNodeMixShader', Fac=.2)
                sh.t.links.new(sh.n('ShaderNodeBsdfTransparent').outputs[0], mix.inputs[1])
                sh.t.links.new(sh.n('ShaderNodeBsdfDiffuse', Color=(g, g, g, 1)).outputs[0], mix.inputs[2]); sh.out(mix.outputs[0])
            scuffs = shades
        vs, N = [], 14
        for i in range(N + 1):
            t = a0 + sweep * i / N; w = wd * math.sin(math.pi * i / N) + .0005
            vs += [(cx + (rad + d) * math.cos(t), cy + (rad + d) * math.sin(t), .012 + k * .00005) for d in (-w, w)]
        me = bpy.data.meshes.new('s'); me.from_pydata(vs, [], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(N)])
        me.materials.append(scuffs[random.random() < .4].m); sc.collection.objects.link(bpy.data.objects.new('s', me))
    a = np.asarray(render('mat'), np.float32)[..., 0]
    a = 128 + (a - np.median(a)) * .8
    # The rim falls away softly to the floor.
    h_, w_ = a.shape; y, x = np.mgrid[0:h_, 0:w_]
    e = np.minimum(np.minimum(x, w_ - 1 - x), np.minimum(y, h_ - 1 - y)) / 160
    a -= 26 * np.exp(-e / .07)
    Image.fromarray(np.clip(a, 40, 215).astype(np.uint8)).save(f'{out}/mat.webp', quality=80, method=6)

if what == 'grain':
    S = .5; camera(S, S, 1024); sc.render.image_settings.color_depth = '16'
    me = bpy.data.meshes.new('p'); s = S
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    o = bpy.data.objects.new('p', me); sc.collection.objects.link(o)
    m = Mat('pebble'); me.materials.append(m.m); xyz = m.n('ShaderNodeSeparateXYZ', Vector=m.pos())
    # Wrapping the square round a flat torus in 4D makes the pattern tile without a seam.
    k = 2 * math.pi / S; R = S / (2 * math.pi)
    c = [m.math('MULTIPLY', m.math(f, m.math('MULTIPLY', xyz.outputs[i], k)), R) for i, f in ((0, 'COSINE'), (0, 'SINE'), (1, 'COSINE'), (1, 'SINE'))]
    q = m.n('ShaderNodeCombineXYZ', X=c[0], Y=c[1], Z=c[2]).outputs[0]
    cell = m.n('ShaderNodeTexVoronoi', {'voronoi_dimensions': '4D', 'feature': 'SMOOTH_F1'}, Vector=q, W=c[3], Scale=95.0, Smoothness=.6).outputs['Distance']
    ht = m.math('SUBTRACT', 1.0, cell)
    m.out(m.n('ShaderNodeEmission', Color=m.n('ShaderNodeCombineColor', _0=ht, _1=ht, _2=ht).outputs[0]).outputs[0])
    sc.view_settings.view_transform = 'Raw'
    sc.render.image_settings.color_mode = 'BW'
    sc.render.filepath = f'{out}/grain-raw.png'; bpy.ops.render.render(write_still=True)
    a = np.asarray(Image.open(sc.render.filepath)).astype(np.float32) / 65535
    print('height', a.min(), a.mean(), a.max(), a.std())
    a = (a - a.mean()) / a.std()
    # Slopes of the height, wrapping round the edges, packed as a normal map.
    dx, dy = (np.roll(a, -1, 1) - np.roll(a, 1, 1)) * .35, (np.roll(a, 1, 0) - np.roll(a, -1, 0)) * .35
    n = np.stack([-dx, -dy, np.ones_like(a)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    Image.fromarray(((n * .5 + .5) * 255).round().astype(np.uint8)).save(f'{out}/grain.webp', quality=88, method=6)

if what == 'floor':
    S, N = 3.75, 16; camera(S, S, 1024 / S); lights(1.5, .55, 35)
    m = Mat('maple')
    at = lambda k: m.n('ShaderNodeAttribute', {'attribute_name': k, 'attribute_type': 'OBJECT'}).outputs['Fac']
    # Grain is measured from each board's own corner, so a board cut by the tile's edge carries on over it.
    loc = m.n('ShaderNodeVectorMath', {'operation': 'SUBTRACT'}, _0=m.pos(), _1=m.n('ShaderNodeCombineXYZ', X=at('ox'), Y=at('oy'), Z=m.math('MULTIPLY', at('seed'), -7.0)).outputs[0]).outputs[0]
    g1 = m.n('ShaderNodeTexNoise', Vector=m.n('ShaderNodeVectorMath', {'operation': 'MULTIPLY'}, _0=loc, _1=(22, 1.1, 1)).outputs[0], Scale=1.0, Detail=5.0, Distortion=.6).outputs[0]
    g2 = m.n('ShaderNodeTexNoise', Vector=m.n('ShaderNodeVectorMath', {'operation': 'MULTIPLY'}, _0=loc, _1=(120, 4, 1)).outputs[0], Scale=1.0, Detail=2.0).outputs[0]
    f = m.math('ADD', m.math('MULTIPLY', g1, .75), m.math('MULTIPLY', g2, .25))
    f = m.math('MULTIPLY_ADD', f, 1.7, -.35)
    f = m.math('ADD', f, at('tone'))
    ramp = m.n('ShaderNodeValToRGB', Fac=f)
    lin = lambda h: tuple(((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (0, 2, 4)) + (1,)
    e = ramp.color_ramp.elements; e[0].position, e[0].color = .25, lin('d9a271'); e[1].position, e[1].color = .75, lin('f6d6b0')
    m.out(m.n('ShaderNodeBsdfDiffuse', Color=ramp.outputs[0]).outputs[0])
    dark = Mat('gap'); dark.out(dark.n('ShaderNodeBsdfDiffuse', Color=lin('a8744a')).outputs[0])
    box(-9, 9, -9, 9, -.05, -.012, dark.m)
    bw = S / N; seed = 0
    for i in range(N):
        off = (i * 7 % N) / N * S
        for j, (a, b) in enumerate(((0, .54 * S), (.54 * S, S))):
            seed += 1; tone = random.uniform(-.13, .13)
            for dx in (-S, 0, S):
                for dy in (-S, 0, S):
                    x, y = -S / 2 + i * bw + dx, -S / 2 + off + a + dy
                    if x > S / 2 + .3 or x + bw < -S / 2 - .3 or y > S / 2 + .3 or y + b - a < -S / 2 - .3: continue
                    box(x + .001, x + bw - .001, y + .001, y + b - a - .001, -.03, 0, m.m, .004, (x, y, tone, float(seed)))
    a = np.asarray(render('floor'), np.float32)
    a *= np.array([0xef, 0xc7, 0x9d], np.float32) / a.reshape(-1, 3).mean(0)   # keep the hall's present overall tone
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'{out}/floor.webp', quality=84, method=6)
