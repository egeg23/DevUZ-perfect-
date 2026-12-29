"""Спуск по скважине и керн под лампой: 3D кодом (Blender Cycles, пакет bpy).

python shaft.py d|m <куда> [первый] [последний] [шаг]   # спуск, 260 кадров
python shaft.py core <куда>                             # ящик керна: white.png и uv.png

Шеелит (руда Саутбая) светится голубым под коротковолновым ультрафиолетом:
USGS, SOURCES.md. Поэтому свет лампы гаснет, и дальше ведёт сама руда, а в
забое прожилка складывается в их знак, контур логотипа как есть (mark.json).
"""
import bpy, math, os, sys, time, random
from mathutils import Vector, noise
HERE = os.path.dirname(os.path.abspath(__file__)); KIND, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
N = 260
W, H = {"d": (1088, 612), "m": (612, 1088), "core": (2000, 1125)}[KIND]
if os.environ.get("HALF"): W, H = W // 2, H // 2
random.seed(74)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; S.render.engine = "CYCLES"; C = S.cycles; C.device = "CPU"
C.samples = int(os.environ.get("SAMPLES", "20")); C.use_denoising = True; C.max_bounces = 1; C.diffuse_bounces = 1; C.glossy_bounces = 1; C.transparent_max_bounces = 6
C.use_adaptive_sampling = True; C.adaptive_threshold = .05; C.denoising_prefilter = "FAST"; C.caustics_reflective = C.caustics_refractive = False
S.render.resolution_x, S.render.resolution_y = W, H; S.render.use_persistent_data = True
S.view_settings.view_transform = "AgX"
try: S.view_settings.look = "AgX - Medium High Contrast"
except Exception: pass
S.render.image_settings.file_format = "JPEG"; S.render.image_settings.quality = 95
w = bpy.data.worlds.new("w"); S.world = w; w.use_nodes = True; BG = w.node_tree.nodes["Background"]; BG.inputs[0].default_value = (.01, .02, .05, 1); BG.inputs[1].default_value = .15

def link(o): S.collection.objects.link(o); return o
def mesh(name, v, f, m, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update(); me.materials.append(m)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return link(bpy.data.objects.new(name, me))

UVS = []   # узлы яркости свечения: ставим по кадру
def rock(name, bands, axis, scale=1., veins=1., polish=.75, glow_from=None):
    """Порода: слои по глубине, зерно, прожилки шеелита. Свечение прожилок = UVS."""
    m = bpy.data.materials.new(name); m.use_nodes = True; m.cycles.emission_sampling = "NONE"; nt = m.node_tree; L = nt.links.new; b = nt.nodes["Principled BSDF"]
    def nd(t, **k):
        n = nt.nodes.new("ShaderNode" + t)
        for a, x in k.items():
            if a in n.inputs: n.inputs[a].default_value = x
            else: setattr(n, a, x)
        return n
    co = nd("TexCoord"); P = co.outputs["Object"]; sx = nd("SeparateXYZ"); L(P, sx.inputs[0])
    big = nd("TexNoise", Scale=.55 * scale, Detail=2.); L(P, big.inputs["Vector"])
    fine = nd("TexNoise", Scale=9. * scale, Detail=4., Roughness=.72); L(P, fine.inputs["Vector"])
    pos = nd("Math", operation="MULTIPLY_ADD"); L(big.outputs[0], pos.inputs[0]); pos.inputs[1].default_value = 7. / scale; L(sx.outputs[axis], pos.inputs[2])
    lay = nd("MapRange"); lay.inputs["From Min"].default_value = bands[0]; lay.inputs["From Max"].default_value = bands[1]; L(pos.outputs[0], lay.inputs[0])
    r = nd("ValToRGB"); el = r.color_ramp.elements; cols = bands[2]
    while len(el) < len(cols): el.new(.5)
    for i, (p, c) in enumerate(cols): el[i].position = p; el[i].color = (*c, 1)
    L(lay.outputs[0], r.inputs[0])
    gr = nd("ValToRGB"); gr.color_ramp.elements[0].position = .3; gr.color_ramp.elements[0].color = (.32, .32, .34, 1); gr.color_ramp.elements[1].position = .72; gr.color_ramp.elements[1].color = (1.35, 1.32, 1.28, 1); L(fine.outputs[0], gr.inputs[0])
    mx = nd("MixRGB", blend_type="MULTIPLY"); mx.inputs[0].default_value = 1; L(r.outputs[0], mx.inputs[1]); L(gr.outputs[0], mx.inputs[2])
    # прожилки: тонкая полоса около середины искажённого шума, порванная вторым шумом, плюс зёрна
    wv = nd("TexNoise", Scale=.8 * scale, Detail=3.5, Distortion=1.6); L(P, wv.inputs["Vector"])
    a1 = nd("Math", operation="SUBTRACT"); L(wv.outputs[0], a1.inputs[0]); a1.inputs[1].default_value = .5
    a2 = nd("Math", operation="ABSOLUTE"); L(a1.outputs[0], a2.inputs[0])
    a3 = nd("MapRange", interpolation_type="SMOOTHSTEP"); a3.inputs["From Min"].default_value = .017 * veins; a3.inputs["From Max"].default_value = .001; L(a2.outputs[0], a3.inputs[0])
    br = nd("TexNoise", Scale=2.6 * scale, Detail=2.); L(P, br.inputs["Vector"]); b3 = nd("MapRange", interpolation_type="SMOOTHSTEP"); b3.inputs["From Min"].default_value = .47; b3.inputs["From Max"].default_value = .62; L(br.outputs[0], b3.inputs[0])
    vm = nd("Math", operation="MULTIPLY"); L(a3.outputs[0], vm.inputs[0]); L(b3.outputs[0], vm.inputs[1])
    vo = nd("TexVoronoi", Scale=7.5 * scale); L(P, vo.inputs["Vector"]); g1 = nd("MapRange", interpolation_type="SMOOTHSTEP"); g1.inputs["From Min"].default_value = .17; g1.inputs["From Max"].default_value = .05; L(vo.outputs["Distance"], g1.inputs[0])
    sp = nd("TexNoise", Scale=1.1 * scale, Detail=1.); L(P, sp.inputs["Vector"]); g2 = nd("MapRange", interpolation_type="SMOOTHSTEP"); g2.inputs["From Min"].default_value = .55; g2.inputs["From Max"].default_value = .7; L(sp.outputs[0], g2.inputs[0])
    g3 = nd("Math", operation="MULTIPLY"); L(g1.outputs[0], g3.inputs[0]); L(g2.outputs[0], g3.inputs[1])
    ore = nd("Math", operation="MAXIMUM"); L(vm.outputs[0], ore.inputs[0]); L(g3.outputs[0], ore.inputs[1]); O = ore.outputs[0]
    if glow_from:
        z = nd("MapRange", interpolation_type="SMOOTHSTEP"); z.inputs["From Min"].default_value, z.inputs["From Max"].default_value = glow_from; L(sx.outputs[axis], z.inputs[0])
        q = nd("Math", operation="MULTIPLY"); L(O, q.inputs[0]); L(z.outputs[0], q.inputs[1]); O = q.outputs[0]
    pale = nd("MixRGB"); L(O, pale.inputs[0]); L(mx.outputs[0], pale.inputs[1]); pale.inputs[2].default_value = (.50, .47, .41, 1); L(pale.outputs[0], b.inputs["Base Color"])
    es = nd("Math", operation="MULTIPLY"); L(O, es.inputs[0]); es.inputs[1].default_value = 0; UVS.append(es.inputs[1])
    b.inputs["Emission Color"].default_value = (.12, .42, 1, 1); L(es.outputs[0], b.inputs["Emission Strength"])
    b.inputs["Roughness"].default_value = polish
    bp = nd("Bump", Strength=.55, Distance=.09 / scale); L(fine.outputs[0], bp.inputs["Height"]); L(bp.outputs[0], b.inputs["Normal"])
    return m

def lamp(kind, loc, energy, col, size=.3):
    l = bpy.data.lights.new("l", kind); l.energy = energy; l.color = col; o = link(bpy.data.objects.new("l", l)); o.location = loc
    if kind == "AREA": l.size = size
    else: l.shadow_soft_size = size
    return o
cam = link(bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))); S.camera = cam
def look(o, to): o.rotation_euler = (Vector(to) - o.location).to_track_quat("-Z", "Y").to_euler()
def ss(a, b, x): x = max(0, min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x)

if KIND == "core":
    # Керн: пять рядов цилиндров в ящике, сколы между кусками. Белый свет и ультрафиолет из одной точки.
    m = rock("core", (-9, 9, [(0, (.14, .15, .15)), (.3, (.075, .10, .085)), (.52, (.17, .13, .11)), (.75, (.09, .095, .10)), (1, (.19, .185, .17))]), 0, 1.5, 1.5, .42)
    wood = bpy.data.materials.new("box"); wood.use_nodes = True; q = wood.node_tree.nodes["Principled BSDF"]; q.inputs["Base Color"].default_value = (.035, .037, .042, 1); q.inputs["Roughness"].default_value = .6
    R = .62
    for row in range(-3, 4):
        x = -10 + random.random() * -2
        while x < 10:
            ln = random.uniform(1.1, 4.6); n = max(6, int(ln * 9)); seg = 72; v, f = [], []; s0 = random.random() * 90; ta, tb = random.uniform(-.28, .28), random.uniform(-.28, .28)
            for i in range(n + 1):
                for k in range(seg):
                    a = 2 * math.pi * k / seg; y, z = math.cos(a), math.sin(a); t = i / n; xx = x + ln * t + (ta * y * (1 - t) + tb * y * t) * .5
                    if i in (0, n): xx += noise.noise(Vector((y * 3, z * 3, s0))) * .08
                    rr = R * (1 + .006 * noise.noise(Vector((xx * 4, y * 4, z * 4)))) * (.965 if i in (0, n) else 1); v.append((xx, row * 1.42 + rr * y, rr * z))
            for i in range(n):
                for k in range(seg): f.append((i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k))
            f += [tuple(range(seg)), tuple(range((n + 1) * seg - 1, n * seg - 1, -1))]
            o = mesh("c", v, f, m); 
            for p in o.data.polygons: p.use_smooth = len(p.vertices) == 4
            x += ln + random.uniform(.03, .10)
        mesh("d", [(a, row * 1.42 + .71 + b, c) for a in (-13, 13) for b in (-.05, .05) for c in (-.7, .22)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3), (0, 2, 6, 4)], wood)
    mesh("b", [(-13, -7, -.66), (13, -7, -.66), (13, 7, -.66), (-13, 7, -.66)], [(0, 1, 2, 3)], wood)
    cam.data.lens = 50; cam.location = (0, -2.1, 17); look(cam, (0, 0, 0)); S.render.image_settings.file_format = "PNG"; C.samples = int(os.environ.get("SAMPLES", "96"))
    k = lamp("AREA", (-7, 6, 8), 1500, (1, .95, .87), 3); look(k, (0, 0, 0)); r = lamp("AREA", (9, -5, 6), 420, (.72, .83, 1), 4); look(r, (0, 0, 0))
    S.render.filepath = os.path.join(OUT, "white.png"); bpy.ops.render.render(write_still=True)
    k.data.energy = 60; k.data.color = (.16, .10, 1); r.data.energy = 40; r.data.color = (.10, .12, 1); BG.inputs[1].default_value = 0
    for u in UVS: u.default_value = 9
    S.render.filepath = os.path.join(OUT, "uv.png"); bpy.ops.render.render(write_still=True); sys.exit()

# ── Ствол вдоль Y: 0 устье, 70 забой со знаком ────────────────────
END = 62.
def rad(y): return 1.25 + 2.9 * ss(END - 9, END + 5, y)
FACE = END + 8.
SEG, RINGS = 170, 900; Y0, Y1 = -6., FACE + .6; v, f = [], []
for i in range(RINGS):
    y = Y0 + (Y1 - Y0) * i / (RINGS - 1); R = rad(y); op = ss(END - 8, END + 2, y)
    for k in range(SEG):
        a = 2 * math.pi * k / SEG; p = Vector((math.cos(a) * R, y, math.sin(a) * R))
        d = noise.fractal(p * .9, 1., 2., 5) * .13 + abs(noise.noise(p * .35)) * .22
        d += op * (noise.fractal(p * .5, 1., 2., 6) * .55 + noise.cell(p * .9) * .12)
        q = R + d + .03 * math.sin(y * 9 + a) * (1 - op); v.append((math.cos(a) * q, y, math.sin(a) * q))
for i in range(RINGS - 1):
    for k in range(SEG): f.append((i * SEG + k, (i + 1) * SEG + k, (i + 1) * SEG + (k + 1) % SEG, i * SEG + (k + 1) % SEG))
ROCK = rock("rock", (0, 46, [(0, (.40, .27, .16)), (.16, (.52, .37, .23)), (.24, (.27, .18, .12)), (.40, (.36, .27, .20)), (.50, (.14, .13, .13)), (.72, (.09, .10, .105)), (1, (.055, .062, .07))]), 1, 1., 1.25, .72, (22, 34))
mesh("shaft", v, f, ROCK, True)
# Забой: сколотая порода, прожилок мало, чтобы читался знак
G = 150; hw = 5.6; fv = []
def face(px, pz): q = Vector((px, 0, pz)); return FACE + noise.fractal(q * 1.1, 1., 2., 6) * .16 + noise.cell(q * 1.4 + Vector((noise.noise(q) * 2, 0, 0))) * .07 - .10 * (px * px + pz * pz) / 9
for i in range(G + 1):
    for k in range(G + 1): px, pz = -hw + 2 * hw * i / G, -hw + 2 * hw * k / G; fv.append((px, face(px, pz), pz))
WALL = rock("wall", (0, 90, [(0, (.05, .055, .065)), (.5, (.065, .07, .08)), (1, (.045, .05, .06))]), 1, 1.2, .38, .6)
mesh("face", fv, [(i * (G + 1) + k, (i + 1) * (G + 1) + k, (i + 1) * (G + 1) + k + 1, i * (G + 1) + k + 1) for i in range(G) for k in range(G)], WALL, True)

# ── Знак: контур логотипа маской в самой породе (MASK рисует gen-команда из README), край рваный, как у прожилки ──
K = .092; nt = WALL.node_tree; L = nt.links.new; q = nt.nodes["Principled BSDF"]
def nn(t, **k):
    n = nt.nodes.new("ShaderNode" + t)
    for a, x in k.items():
        if a in n.inputs: n.inputs[a].default_value = x
        else: setattr(n, a, x)
    return n
tc = nn("TexCoord"); dn = nn("TexNoise", Scale=5.5, Detail=6.); L(tc.outputs["Object"], dn.inputs["Vector"])
of = nn("VectorMath", operation="SUBTRACT"); L(dn.outputs["Color"], of.inputs[0]); of.inputs[1].default_value = (.5, .5, .5)
sc = nn("VectorMath", operation="SCALE"); L(of.outputs[0], sc.inputs[0]); sc.inputs["Scale"].default_value = .05
ad = nn("VectorMath", operation="ADD"); L(tc.outputs["Object"], ad.inputs[0]); L(sc.outputs[0], ad.inputs[1]); sp = nn("SeparateXYZ"); L(ad.outputs[0], sp.inputs[0])
def lin(o, k, c): m = nn("Math", operation="MULTIPLY_ADD"); L(o, m.inputs[0]); m.inputs[1].default_value = k; m.inputs[2].default_value = c; return m.outputs[0]
cb = nn("CombineXYZ"); L(lin(sp.outputs[0], 1 / (40.6 * K), 20.3 / 40.6), cb.inputs[0]); L(lin(sp.outputs[2], 1 / (40.6 * K), 1 - 18.6 / 40.6), cb.inputs[1])
im = nn("TexImage", extension="CLIP"); im.image = bpy.data.images.load(os.environ["MASK"]); im.image.colorspace_settings.name = "Non-Color"; L(cb.outputs[0], im.inputs[0])
br = nn("TexNoise", Scale=4., Detail=8., Roughness=.7); L(tc.outputs["Object"], br.inputs["Vector"]); mr = nn("MapRange"); mr.inputs["From Min"].default_value = .36; mr.inputs["From Max"].default_value = .62; mr.inputs["To Min"].default_value = .08; L(br.outputs[0], mr.inputs[0])
mu = nn("Math", operation="MULTIPLY"); L(im.outputs[0], mu.inputs[0]); L(mr.outputs[0], mu.inputs[1]); ms = nn("Math", operation="MULTIPLY"); L(mu.outputs[0], ms.inputs[0]); ms.inputs[1].default_value = 0; eS = ms.inputs[1]
old = q.inputs["Emission Strength"].links[0].from_socket; su = nn("Math", operation="ADD"); L(old, su.inputs[0]); L(ms.outputs[0], su.inputs[1]); L(su.outputs[0], q.inputs["Emission Strength"])

head = lamp("POINT", (0, 0, 0), 0, (1, .86, .68), .12); uvl = lamp("POINT", (0, 0, 0), 0, (.22, .12, 1), .2); core = lamp("POINT", (0, FACE - 2.2, .3), 0, (.18, .45, 1), .8)
cam.data.lens = 24 if KIND == "d" else 30; cam.data.clip_end = 200; cam.data.sensor_fit = "HORIZONTAL" if KIND == "d" else "VERTICAL"
STOP = FACE - (6.2 if KIND == "d" else 8.6)
a, b, st = (int(x) for x in (sys.argv[3:6] + ["0", str(N - 1), "1"][len(sys.argv[3:6]):]))
for n in range(a, b + 1, st):
    fp = os.path.join(OUT, f"{n:04d}.jpg")
    if os.path.exists(fp): continue
    p = n / (N - 1); e = .62 * p + .38 * ss(0, 1, p); e = e if p < .8 else e
    y = -4 + (STOP + 4) * (1 - (1 - e) ** 1.25)
    sw = 1 - ss(.6, .95, p); cam.location = (.22 * sw * math.sin(p * 9), y, .18 * sw * math.cos(p * 7)); look(cam, (0, y + 6, 0)); cam.rotation_euler.rotate_axis("Z", .55 * math.sin(p * 4.2) * (1 - ss(.55, .9, p)))
    uv = ss(.44, .58, p); sg = ss(.62, .9, p); day = 1 - ss(0, .2, p)
    head.location = (.3, y + .5, .4); head.data.energy = (150 + 260 * day) * (1 - ss(.36, .5, p)); uvl.location = (-.2, y + 1, .1); uvl.data.energy = 26 * uv
    for u in UVS: u.default_value = 4.2 * uv
    eS.default_value = 5.5 * sg; core.data.energy = 26 * sg
    S.render.filepath = fp; t0 = time.time(); bpy.ops.render.render(write_still=True); print('КАДР', n, round(time.time() - t0, 1), flush=True)
