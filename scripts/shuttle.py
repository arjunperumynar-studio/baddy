"""Builds src/render/shuttle.glb: python scripts/shuttle.py OUT_DIR, then copy OUT_DIR/shuttle.glb over it.
Needs `pip install bpy pillow` and takes about a minute and a half. The model holds: vane, quill, thread, cork and band, in centimetres, y up the shuttle, each feather
standing on its foot. Feather and cork detail is modelled at full size here and baked into small maps."""
import bpy, math, random, sys, os
import numpy as np
from PIL import Image
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
CLOSED = math.radians(21.2); START, END = 3.05, 9.45; LENGTH = END - START; BARE = .42; H = LENGTH * (1 - BARE)
RISE, BEND = .15, 1.25      # a barb climbs RISE of the vane's height by the texture's edge: feather.ts dyes along the same line
TW, TH, N = 512, 1536, 2    # one feather's map, and how many different feathers
rnd = random.Random(7)
S = bpy.context.scene

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global S; S = bpy.context.scene
    S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.view_settings.view_transform = 'Raw'
    S.world = bpy.data.worlds.new('w')
def mesh(name, v, f, mat=None, smooth=True):
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(map(float, p)) for p in v], [], f); m.update()
    if smooth: m.shade_smooth()
    o = bpy.data.objects.new(name, m); S.collection.objects.link(o)
    if mat: m.materials.append(mat)
    return o
def emit(name, fill):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    e, o = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(e.outputs[0], o.inputs[0])
    fill(t, e.inputs[0]); return m

def half(v, side):
    """Half the vane's width: a trimmed feather, a touch narrower on its leading side."""
    tip = math.sqrt(max(0, 1 - ((v - .84) / .155) ** 2)) if v > .84 else 1
    return .71 * min(1, max(0, v) / .17) ** .55 * (.84 + .16 * v) * tip * (.95 if side < 0 else 1)

# ---------- 1. the feather, barb by barb, photographed flat from above ----------
def feather_maps():
    clear()
    v, f, tone = [], [], []
    for k in range(N):
        cx = (k - (N - 1) / 2) * 1.6
        for side in (-1, 1):
            count = 165
            splits = sorted(rnd.sample(range(30, 125), 2 if k else 1))
            group = [0.] * 260; shade = [0.] * 260; z0 = [0.] * 260
            g = s = z = 0; left = 0
            for i in range(260):
                if left == 0: left = rnd.randint(5, 15); g = rnd.uniform(-.012, .012); s = rnd.uniform(-.035, .02); z = rnd.uniform(-.006, .006)
                left -= 1; group[i], shade[i], z0[i] = g, s, z
            for i in range(-34, count + 2):
                base = i / count
                # Barbs either side of a split lean apart towards the edge.
                part = sum(.013 * math.exp(-abs(i + .5 - q) / 2.5) * (1 if i >= q else -1) for q in splits)
                pts = []; steps = 26
                trim = .03     # overruns; the outline is cut clean below
                for j in range(steps + 1):
                    a = j / steps
                    x = a * .8
                    y = base + RISE * a ** BEND + (group[i] * .35 + part) * a ** 2.2
                    w = half(y, side) + trim
                    if j and (x > w or y > .994): 
                        # stop exactly at the trimmed edge
                        px, py = pts[-1][:2]
                        lo, hi = 0., 1.
                        for _ in range(12):
                            m = (lo + hi) / 2; xx = px + (x - px) * m; yy = py + (y - py) * m
                            if xx > half(yy, side) + trim or yy > .994: hi = m
                            else: lo = m
                        pts.append((px + (x - px) * lo, py + (y - py) * lo, a)); break
                    pts.append((x, y, a))
                if pts[0][1] < 0:
                    pts = [p for p in pts if p[1] >= 0.004]
                if len(pts) < 2: continue
                wide = .62 / count * H * 1.06; t = .955 + shade[i] + rnd.uniform(-.035, .035); lift = rnd.uniform(0, .004)
                b0 = len(v)
                for j, (x, y, a) in enumerate(pts):
                    x1, y1 = pts[min(j + 1, len(pts) - 1)][:2]; x2, y2 = pts[max(j - 1, 0)][:2]
                    tx, ty = x1 - x2, (y1 - y2) * H; l = math.hypot(tx, ty) or 1; nx, ny = -ty / l, tx / l
                    zz = z0[i] * a + lift + .02 * math.sin(base * 23 + k * 2 + side) * a * a
                    thin = 1 - .25 * a
                    for q, h in ((-1, 0), (-.55, .75), (0, 1), (.55, .75), (1, 0)):
                        v.append((cx + side * (x + nx * q * wide), y * H + ny * q * wide * 1, zz + h * .0095 * thin)); tone.append(t - .03 * (1 - h))
                    if j:
                        for q in range(4):
                            p = b0 + (j - 1) * 5 + q; quad = (p, p + 1, p + 6, p + 5); f.append(quad if side > 0 else quad[::-1])
    o = mesh('barbs', v, f)
    c = o.data.color_attributes.new('tone', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.repeat(np.array(tone)[:, None], 4, 1).astype('f4').ravel())
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera = cam
    cam.data.type = 'ORTHO'; cam.location = (0, H / 2, 5); 
    S.render.resolution_x, S.render.resolution_y = TW * N, TH
    # Pixels are not square on the vane: 0.8 cm across is TW/2, H cm up is TH.
    S.render.pixel_aspect_x = 1; S.render.pixel_aspect_y = 1
    o.scale = (TW / 1.6 * .001, TH / H * .001, 1); o.location = (0, H / 2 - TH / 2 * .001, 0)
    cam.data.ortho_scale = max(TW * N, TH) * .001
    S.render.film_transparent = True; S.cycles.filter_width = 1.2
    def shot(path, mat, samples):
        o.data.materials.clear(); o.data.materials.append(mat); S.cycles.samples = samples; S.cycles.use_denoising = False
        S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'; S.render.filepath = path; bpy.ops.render.render(write_still=True)
    def normal(t, out):
        a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'n'; t.links.new(a.outputs['Color'], out)
    def ao(t, out):
        a, n, m = t.nodes.new('ShaderNodeAttribute'), t.nodes.new('ShaderNodeAmbientOcclusion'), t.nodes.new('ShaderNodeMix')
        a.attribute_name = 'tone'; n.inputs['Distance'].default_value = .05; n.samples = 8
        p = t.nodes.new('ShaderNodeMath'); p.operation = 'MULTIPLY'
        t.links.new(a.outputs['Fac'], p.inputs[0]); t.links.new(n.outputs['AO'], p.inputs[1]); t.links.new(p.outputs[0], out)
    # True normals, from the unsquashed shape.
    nn = np.empty(len(v) * 3, 'f4'); o.data.vertex_normals.foreach_get('vector', nn); nn = nn.reshape(-1, 3); nn[nn[:, 2] < 0] *= -1
    c = o.data.color_attributes.new('n', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.c_[nn * .5 + .5, np.ones(len(nn))].astype('f4').ravel())
    shot(OUT + '/f_n.png', emit('n', normal), 16); shot(OUT + '/f_s.png', emit('s', ao), 24)

def cut():
    """The trimmed outline, barely uneven, as real ones are cut with a hot wire."""
    rows = []
    for y in range(TH):
        t = 1 - (y + .5) / TH; x = (np.arange(TW) + .5) / TW * 1.6 - .8; wob = .004 * math.sin(t * 61) + .003 * math.sin(t * 173 + 1)
        w = np.array([half(t, -1), half(t, 1)]) + (wob if t > .02 else 0)
        rows.append(np.clip((np.where(x < 0, w[0], w[1]) - np.abs(x)) / (1.6 / TW) + .5, 0, 1))
    return np.tile(np.array(rows), (1, N))

# ---------- 2. the light parts the game draws ----------
def tube(path, r, sides=5, squash=None):
    """A thin tube along points, for thread."""
    path = np.array(path, float); v, f = [], []
    for i, p in enumerate(path):
        t = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]; t /= np.linalg.norm(t)
        a = np.cross(t, (0.13, 0.99, 0.05)); a /= np.linalg.norm(a); b = np.cross(t, a)
        for q in range(sides): w = q / sides * math.tau; v.append(p + (a * math.cos(w) + b * math.sin(w)) * r)
        if i:
            for q in range(sides): j = (i - 1) * sides; f.append((j + q, j + (q + 1) % sides, j + sides + (q + 1) % sides, j + sides + q))
    return v, f
def join(parts):
    v, f = [], []
    for a, b in parts: f += [tuple(i + len(v) for i in q) for q in b]; v += list(a)
    return v, f
def uvs(o, uv):
    l = o.data.uv_layers.new(name='UVMap'); idx = np.empty(len(o.data.loops), 'i4'); o.data.loops.foreach_get('vertex_index', idx)
    l.data.foreach_set('uv', np.array(uv, 'f4')[idx].ravel())
def paint(o, cols):
    c = o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.c_[np.array(cols), np.ones(len(cols))].astype('f4').ravel())
def face_out(o, test):
    """Flip the whole mesh if its faces point inwards."""
    s = sum(p.area * test(p.center, p.normal) for p in o.data.polygons)
    if s < 0: o.data.flip_normals()

bow = lambda v: -.1 * v * v + .02
def parts():
    rows, cols = 40, 10; v, f, uv = [], [], []
    for r in range(rows + 1):
        t = r / rows
        w = max(half(min(t, .955), 1), .3) + .03 if t < .9 else half(.9, 1) + .03
        for c in range(cols + 1):
            u = c / cols * 2 - 1
            v.append((u * w, t * H, -.12 * u * u * w + bow(t) + .018 * math.sin(t * 9 + 1) * u * abs(u))); uv.append((.5 + u * w / 1.6, t))
    for r in range(rows):
        for c in range(cols): a = r * (cols + 1) + c; f.append((a, a + 1, a + cols + 2, a + cols + 1))
    vane = mesh('vane', v, f); uvs(vane, uv); face_out(vane, lambda c, n: n.z)
    # Quill: a round bare stem that becomes a flat-topped, ever finer shaft following the vane's bow.
    v, f, col = [], [], []; sides = 10; up = 26
    for i in range(up + 1):
        t = i / up; y = t * LENGTH * .985; k = max(0, (y - LENGTH * BARE) / H); r = .082 * (1 - t) ** .8 + .014
        for q in range(sides):
            a = q / sides * math.tau; x, z = math.cos(a), math.sin(a)
            flat = min(1, k * 6); z = z * (1 - .25 * flat); x = math.copysign(abs(x) ** (1 - .35 * flat), x)
            v.append((x * r, y, z * r * .95 + (bow(k) if k else .02) + .012 * flat))
        horn, white = np.array((.80, .64, .49)), np.array((.97, .92, .86)); m = min(1, max(0, (t - .16) / .4)); m = m * m * (3 - 2 * m); col += [horn + (white - horn) * m] * sides
        if i:
            for q in range(sides): j = (i - 1) * sides; f.append((j + q, j + sides + q, j + sides + (q + 1) % sides, j + (q + 1) % sides))
    quill = mesh('quill', v, f); paint(quill, col); face_out(quill, lambda c, n: n.x * c.x + n.z * (c.z - .02))
    # Thread: a two-ply cord from quill to quill, and turns of it round each one.
    bits = []
    for y in (.95, 1.75):
        span = (START + y) * math.tau / 16 * math.sin(CLOSED) * 1.03; r = .082 * (1 - y / LENGTH) ** .8 + .014
        for row, dy in enumerate((-.035, .035)):
            for ply in (0, math.pi):
                p = []
                for i in range(18):
                    a = i / 17; x = (a - .5) * span; w = a * math.tau * 3 + ply
                    over = math.exp(-(x / .13) ** 2)     # it rides up over the quill
                    p.append((x, y + dy + math.sin(w) * .017 + .03 * math.sin(a * math.tau) * (1 if row else -1), .012 + over * (r + .03) + math.cos(w) * .017))
                bits.append(tube(p, .021, 5))
        turns = 3; p = []
        for i in range(turns * 7 + 1):
            a = i / 7 * math.tau; p.append((math.cos(a) * (r + .012), y - .1 + .2 * i / (turns * 7), .02 + math.sin(a) * (r + .012)))
        bits.append(tube(p, .024, 5))
    thread = mesh('thread', *join(bits))
    bpy.context.view_layer.objects.active = thread; thread.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT'); thread.select_set(False)
    # Cork: a full dome, a slight waist where the band sits, a rolled shoulder and a shallow dished top.
    side = [(math.sin(a) * 1.3, -1.05 - math.cos(a) * 1.25) for a in np.linspace(0, math.pi / 2, 20)]
    side += [(1.302, -.8), (1.3, -.55), (1.296, -.42), (1.285, -.4), (1.283, -.1), (1.296, -.08), (1.292, .04)]
    side += [(1.292 - .13 * (1 - math.cos(a)), .04 + .17 * math.sin(a)) for a in np.linspace(.3, math.pi / 2, 6)] + [(1.02, .2)]
    seg = 56; arc = np.r_[0, np.cumsum(np.hypot(*np.diff(np.array(side), axis=0).T))]; arc /= arc[-1]
    def lathe(name, side, arc, mid=(.25, .5), size=(.247, .494)):
        v, f, uv = [], [], []
        for i, (r, y) in enumerate(side):
            for q in range(seg): a = q / seg * math.tau; v.append((math.sin(a) * r, y, math.cos(a) * r)); uv.append((mid[0] + math.sin(a) * arc[i] * size[0], mid[1] + math.cos(a) * arc[i] * size[1]))
            if i:
                for q in range(seg): j = (i - 1) * seg; f.append((j + q, j + (q + 1) % seg, j + seg + (q + 1) % seg, j + seg + q))
        o = mesh(name, v, f); uvs(o, uv); return o
    cork = lathe('cork', side, arc)
    # The dished top is a disc of its own beside the dome's in the picture, so the grain doesn't pinch in the middle.
    top = [(.001, .16), (.4, .16), (.86, .17), (1.02, .2)]; lid = lathe('lid', top, np.array([p[0] for p in top]) / 1.02, (.75, .5))
    face_out(lid, lambda c, n: n.y)
    for o in (cork, lid): o.select_set(True)
    bpy.context.view_layer.objects.active = cork; face_out(cork, lambda c, n: n.dot(c)); bpy.ops.object.join(); cork.select_set(False)
    ribbon = [(1.284, -.402), (1.306, -.405), (1.318, -.392), (1.314, -.372), (1.311, -.25), (1.314, -.128), (1.318, -.108), (1.306, -.095), (1.284, -.098)]
    band = lathe('band', ribbon, np.linspace(.2, 1, len(ribbon))); band.data.uv_layers.remove(band.data.uv_layers[0]); face_out(band, lambda c, n: n.x * c.x + n.z * c.z)
    return vane, quill, thread, cork, band

# ---------- 3. bake: leather grain and quill sockets into the cork, soft shade where the parts meet ----------
def place(o, k, seat=False):
    from mathutils import Matrix
    a = k / 16 * math.tau; s, c, sl, cl = math.sin(a), math.cos(a), math.sin(CLOSED), math.cos(CLOSED)
    m = Matrix(((c, s * sl, s * cl, s * sl * START), (0, cl, -sl, cl * START), (-s, c * sl, c * cl, c * sl * START), (0, 0, 0, 1)))
    if seat: m = m @ Matrix.Translation((0, LENGTH * BARE, 0)) @ Matrix.Rotation(.17, 4, 'Y')
    o.matrix_world = m
def bake(o, kind, w, h, samples, build=None, **kw):
    for x in S.objects: x.select_set(x is o)
    bpy.context.view_layer.objects.active = o
    img = bpy.data.images.new('b', w, h, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('b'); m.use_nodes = True; t = m.node_tree; n = t.nodes.new('ShaderNodeTexImage'); n.image = img; t.nodes.active = n
    if build: build(t, t.nodes['Principled BSDF'].inputs['Normal'])
    o.data.materials.clear(); o.data.materials.append(m); S.cycles.samples = samples
    bpy.ops.object.bake(type=kind, margin=8, **kw)
    a = np.empty(w * h * 4, 'f4'); img.pixels.foreach_get(a); o.data.materials.clear(); return a.reshape(h, w, 4)[::-1, :, :3]
PEBBLES = 11     # to a centimetre
def creases(t, out):
    """How deep the colour sits: darker in the creases, and no two pebbles quite alike."""
    co = t.nodes.new('ShaderNodeTexCoord'); edge, cell = t.nodes.new('ShaderNodeTexVoronoi'), t.nodes.new('ShaderNodeTexVoronoi')
    edge.feature = 'DISTANCE_TO_EDGE'
    for x in (edge, cell): x.inputs['Scale'].default_value = PEBBLES; t.links.new(co.outputs['Object'], x.inputs['Vector'])
    ramp, tone, mul = t.nodes.new('ShaderNodeMapRange'), t.nodes.new('ShaderNodeMapRange'), t.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
    ramp.interpolation_type = 'SMOOTHSTEP'
    for n, top, lo, hi in ((ramp, .14, .72, 1), (tone, 1, .88, 1)): n.inputs['From Max'].default_value = top; n.inputs['To Min'].default_value = lo; n.inputs['To Max'].default_value = hi
    t.links.new(edge.outputs['Distance'], ramp.inputs['Value']); t.links.new(cell.outputs['Color'], tone.inputs['Value'])
    t.links.new(ramp.outputs[0], mul.inputs[0]); t.links.new(tone.outputs[0], mul.inputs[1])
    e = t.nodes.new('ShaderNodeEmission'); t.links.new(mul.outputs[0], e.inputs['Color'])
    t.links.new(e.outputs[0], next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
def grain(t, out):
    """Pebbled leather: rounded pebbles with creases between them, finer grain on top, and a slow unevenness."""
    N_ = t.nodes.new; co = N_('ShaderNodeTexCoord'); prev = None
    for kind, scale, dist, strength in (('v', PEBBLES, .035, .85), ('v', 30, .008, .4), ('n', 3.2, .03, .25)):
        x = N_('ShaderNodeTexVoronoi' if kind == 'v' else 'ShaderNodeTexNoise'); x.inputs['Scale'].default_value = scale
        if kind == 'v': x.feature = 'SMOOTH_F1'; x.inputs['Smoothness'].default_value = .35
        else: x.inputs['Detail'].default_value = 5
        t.links.new(co.outputs['Object'], x.inputs['Vector'])
        b = N_('ShaderNodeBump'); b.inputs['Distance'].default_value = dist; b.inputs['Strength'].default_value = strength; b.invert = kind == 'v'
        t.links.new(x.outputs[0], b.inputs['Height'])
        if prev: t.links.new(prev.outputs[0], b.inputs['Normal'])
        prev = b
    t.links.new(prev.outputs[0], out)
def save(a, path, size=None, **kw):
    i = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')); i = i.resize(size, Image.LANCZOS) if size else i; i.save(path, **kw); return i

def main():
    feather_maps(); clear()
    vane, quill, thread, cork, band = parts()
    print('triangles', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in (vane, quill, thread, cork, band)})
    cork.location.y = band.location.y = math.cos(CLOSED) * START
    copies = []
    for k in range(16):
        for o in (vane, quill, thread):
            if k == 0: place(o, 0, o is vane); continue
            d = o.copy(); S.collection.objects.link(d); place(d, k, o is vane); copies.append(d)
    bpy.context.view_layer.update()
    S.world.light_settings.distance = 1.6
    for d in copies:                      # shared meshes must not be baked at once with their original
        d.data = d.data.copy()
    shade_v = bake(vane, 'AO', 256, 768, 200); S.world.light_settings.distance = .7; shade_c = bake(cork, 'AO', 512, 256, 200)
    nrm = bake(cork, 'NORMAL', 2048, 1024, 16, grain, normal_space='TANGENT')
    skin = bake(cork, 'EMIT', 2048, 1024, 16, creases)
    from PIL import ImageFilter
    soft = np.asarray(save(shade_v, OUT + '/ao_v.png').filter(ImageFilter.GaussianBlur(4)).resize((TW, TH), Image.LANCZOS), 'f4')[..., 0] / 255
    print('vane shade', soft.min(), soft.max(), np.median(soft)); soft = np.clip(soft / np.percentile(soft, 85), 0, 1)
    s = np.asarray(Image.open(OUT + '/f_s.png'), 'f4') / 255; al = s[..., 3] * cut(); g = np.where(al > 0, s[..., 0] / np.maximum(al, 1e-3), 1)
    g = np.clip(g / np.percentile(g[al > .9], 80), 0, 1); g = 1 - (1 - g) * .5
    shade = g * (1 - (1 - np.tile(soft, (1, N))) * .28)
    # Spread the colour past the edge so small mipmaps don't pick up a dark fringe.
    fill = np.where(al > .5, shade, .9); cream = np.array((1, .982, .955)); warm = np.array((.93, .80, .72))
    rgb = fill[..., None] * cream + (1 - fill[..., None]) * warm * .72
    save(np.dstack([rgb, al]), OUT + '/feather.png')
    n = np.asarray(Image.open(OUT + '/f_n.png'), 'f4') / 255; a = n[..., 3:]; n = np.where(a > .02, n[..., :3] / np.maximum(a, 1e-3), (.5, .5, 1))
    save(np.where(a > .5, n, (.5, .5, 1)), OUT + '/feather_n.png')
    c = shade_c[..., 0]; c = np.clip(c / np.percentile(c, 90), 0, 1); c = np.asarray(Image.fromarray((c * 255).astype('u1')).resize((2048, 1024), Image.BICUBIC), 'f4') / 255; save((1 - (1 - c) * .7)[..., None] * skin, OUT + '/cork.png', (1536, 768)); save(nrm, OUT + '/cork_n.png', (1536, 768))
    # ---------- 4. export ----------
    for d in copies: bpy.data.objects.remove(d)
    for o in (vane, quill, thread, cork, band): o.matrix_world.identity(); o.location = (0, 0, 0)
    def mat(name, base=None, normal=None):
        m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']
        for path, data in ((base, False), (normal, True)):
            if not path: continue
            x = t.nodes.new('ShaderNodeTexImage'); x.image = bpy.data.images.load(OUT + '/' + path)
            if data: x.image.colorspace_settings.name = 'Non-Color'; q = t.nodes.new('ShaderNodeNormalMap'); t.links.new(x.outputs[0], q.inputs['Color']); t.links.new(q.outputs[0], b.inputs['Normal'])
            else: t.links.new(x.outputs[0], b.inputs['Base Color'])
            if path == 'feather.png': t.links.new(x.outputs['Alpha'], b.inputs['Alpha'])
        return m
    vane.data.materials.append(mat('vane', 'feather.png', 'feather_n.png')); cork.data.materials.append(mat('cork', 'cork.png', 'cork_n.png'))
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=OUT + '/shuttle.glb', export_format='GLB', use_selection=True, export_yup=False, export_image_format='WEBP', export_image_quality=80,
        export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_animations=False, export_tangents=False)
    print(os.path.getsize(OUT + '/shuttle.glb'))
main()
