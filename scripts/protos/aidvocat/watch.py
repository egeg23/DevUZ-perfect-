"""Пролёт первого экрана: часы 16/52/32 настоящей 3D-моделью (Blender Cycles).

python watch.py <d|m> <папка кадров> [первый] [последний] [шаг]   # нужен пакет bpy
PLATES=<папка: road/, office/, airport/ — кадры роликов jpg>  SAMPLES=32

Почему модель, а не видео нейросети: на циферблате ровно 16 секторов и 52
отметки (правило их фильма), нейросеть счёт не держит. Камера: циферблат →
стрелки разгоняются → 16 секторов раскрываются лепестками → механизм → три
сцены, каждая раскрывается теми же 16 секторами. Логотипа марки часов нет.
"""
import bpy, math, os, sys, random
from mathutils import Vector
KIND, OUT = sys.argv[1], sys.argv[2]
N = 336
DIAL = os.environ.get("DIAL"); NS, NT = (12, 60) if DIAL == "12" else (16, 52)
A = int(sys.argv[3]) if len(sys.argv) > 3 else 0
B = int(sys.argv[4]) if len(sys.argv) > 4 else N - 1
ST = int(sys.argv[5]) if len(sys.argv) > 5 else 1
PL = os.environ.get("PLATES", "")
W, H = (1280, 720) if KIND == "d" else (720, 1280)
if os.environ.get("HALF"): W, H = W // 2, H // 2
random.seed(1652)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.engine = "CYCLES"; S.cycles.device = "CPU"
S.cycles.samples = int(os.environ.get("SAMPLES", "32")); S.cycles.use_denoising = True
S.cycles.max_bounces = 4; S.cycles.glossy_bounces = 3; S.cycles.diffuse_bounces = 1; S.cycles.use_adaptive_sampling = True; S.cycles.adaptive_threshold = .06; S.cycles.adaptive_min_samples = 6; S.cycles.denoising_prefilter = "FAST"; S.cycles.transparent_max_bounces = 12; S.cycles.caustics_reflective = False; S.cycles.caustics_refractive = False
S.render.resolution_x, S.render.resolution_y = W, H
S.render.use_persistent_data = True
S.render.use_motion_blur = True; S.render.motion_blur_shutter = .4
S.view_settings.view_transform = "AgX"; S.view_settings.exposure = .25
try: S.view_settings.look = "AgX - Medium High Contrast"
except Exception: pass
S.render.image_settings.file_format = "JPEG"; S.render.image_settings.quality = 95
S.frame_start, S.frame_end = 0, N - 1

# ── материалы ────────────────────────────────────────────────────────
def mat(name, col, metal=1., rough=.3, emit=None, es=0., noise=0., aniso=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Metallic"].default_value = metal; b.inputs["Roughness"].default_value = rough
    if aniso: b.inputs["Anisotropic"].default_value = aniso
    if emit: b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = es
    if noise:
        n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 18; n.inputs["Detail"].default_value = 8
        r = nt.nodes.new("ShaderNodeMapRange"); r.inputs["To Min"].default_value = max(.03, rough - noise); r.inputs["To Max"].default_value = rough + noise
        nt.links.new(n.outputs[0], r.inputs["Value"]); nt.links.new(r.outputs[0], b.inputs["Roughness"])
        bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = .04; nt.links.new(n.outputs[0], bp.inputs["Height"]); nt.links.new(bp.outputs[0], b.inputs["Normal"])
    return m
STEEL = mat("steel", (.42, .43, .46), 1, .24, noise=.12)
DARK = mat("dark", (.05, .052, .06), 1, .34, noise=.14)
BRASS = mat("brass", (.78, .5, .2), 1, .24, noise=.1)
GOLD = mat("gold", (.95, .66, .3), 1, .16)
FACE = mat("face", (.010, .011, .014), .55, .36, noise=.1, aniso=.5)
INK = mat("ink", (.95, .74, .42), .2, .4, (1., .7, .35), .55)
RED = mat("red", (.75, .02, .02), .1, .25, (1, .03, .02), .5)
RUBY = mat("ruby", (.55, .005, .03), .0, .06, (.8, .0, .04), .25)
STONE = mat("stone", (.010, .011, .014), 0, .42, noise=.12)
HAND = mat("hand", (.95, .7, .36), .7, .25, (1., .68, .32), .5)
def glass():
    m = bpy.data.materials.new("glass"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial"); t = nt.nodes.new("ShaderNodeBsdfTransparent"); g = nt.nodes.new("ShaderNodeBsdfGlossy"); g.inputs["Roughness"].default_value = .015
    f = nt.nodes.new("ShaderNodeFresnel"); f.inputs[0].default_value = 1.12; x = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(f.outputs[0], x.inputs[0]); nt.links.new(t.outputs[0], x.inputs[1]); nt.links.new(g.outputs[0], x.inputs[2]); nt.links.new(x.outputs[0], o.inputs[0]); return m
GLASS = glass()

# ── геометрия ────────────────────────────────────────────────────────
def mesh(name, v, f, m, smooth=False, parent=None):
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update(); o = bpy.data.objects.new(name, me); S.collection.objects.link(o)
    if m: me.materials.append(m)
    if smooth:
        for p in me.polygons: p.use_smooth = True
        try: me.set_sharp_from_angle(angle=math.radians(32))
        except Exception: pass
    if parent: o.parent = parent
    return o
def lathe(name, prof, m, seg=192, flute=0, fd=0.):
    v, f = [], []; k = len(prof)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        for r, z in prof:
            rr = r + (fd * (1 if (i * flute // seg * 2) % 2 == 0 else 0) if flute else 0); v.append((rr * math.cos(a), rr * math.sin(a), z))
    for i in range(seg):
        for j in range(k): f.append((i * k + j, ((i + 1) % seg) * k + j, ((i + 1) % seg) * k + (j + 1) % k, i * k + (j + 1) % k))
    return mesh(name, v, f, m, True)
def bevel(o, w=.008, s=2):
    b = o.modifiers.new("b", "BEVEL"); b.width = w; b.segments = s; b.limit_method = "ANGLE"; return o
def prism(name, pts, z0, z1, m, parent=None, bw=.006):
    n = len(pts); v = [(x, y, z1) for x, y in pts] + [(x, y, z0) for x, y in pts]
    f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    o = mesh(name, v, f, m, parent=parent); return bevel(o, bw) if bw else o
def gear(name, r, teeth, th, m, spokes=5, hub=.16, rim=.2, inner=False):
    """Колесо с прорезями: обод зубчатый, спицы, втулка. inner — кольцо без спиц."""
    td = 2 * math.pi * r / teeth * .55
    outl = []
    for i in range(teeth):
        for da, rr in ((0, r), (.22, r + td), (.42, r + td), (.64, r)):
            a = 2 * math.pi * (i + da) / teeth; outl.append((rr, a))
    n = len(outl); ri = r - rim; v, f = [], []
    for z in (th / 2, -th / 2):
        for rr, a in outl: v.append((rr * math.cos(a), rr * math.sin(a), z))
        for _, a in outl: v.append((ri * math.cos(a), ri * math.sin(a), z))
    for i in range(n):
        j = (i + 1) % n
        f += [(i, j, n + j, n + i), (2 * n + j, 2 * n + i, 3 * n + i, 3 * n + j), (j, i, 2 * n + i, 2 * n + j), (n + i, n + j, 3 * n + j, 3 * n + i)]
    o = bevel(mesh(name, v, f, m), .006)
    if not inner:
        c = lathe(name + "h", [(.045, -th * .8), (hub, -th * .8), (hub, th * .8), (.045, th * .8)], m, 48); c.parent = o
        j = lathe(name + "j", [(.0, -th), (.07, -th), (.07, th * .9), (.0, th * 1.05)], RUBY, 32); j.parent = o
        for s in range(spokes):
            a = 2 * math.pi * s / spokes; ca, sa = math.cos(a), math.sin(a); p = []
            for x, y in ((hub * .8, -.07), (ri + .03, -.045), (ri + .03, .045), (hub * .8, .07)): p.append((x * ca - y * sa, x * sa + y * ca))
            prism(name + f"s{s}", p, -th / 2, th / 2, m, o)
    return o
def text(s, size, loc, m, rot=0, parent=None, depth=.012):
    c = bpy.data.curves.new("t" + s, "FONT"); c.body = s; c.size = size; c.align_x = "CENTER"; c.align_y = "CENTER"; c.extrude = depth; c.bevel_depth = .002
    if os.environ.get("FONT"): c.font = bpy.data.fonts.load(os.environ["FONT"], check_existing=True)
    o = bpy.data.objects.new("t" + s, c); S.collection.objects.link(o); o.location = loc; o.rotation_euler[2] = rot; c.materials.append(m)
    if parent: o.parent = parent
    return o
TAU = 2 * math.pi
def ang(i, n): return math.pi / 2 - TAU * i / n

# корпус, безель, стекло, отметки 52
lathe("case", [(2.02, .16), (2.12, .22), (2.34, .2), (2.42, .05), (2.42, -.42), (2.3, -.52), (1.98, -.52), (1.98, .05)], STEEL)
lathe("bezel", [(1.98, .16), (2.0, .27), (2.1, .29), (2.17, .22), (2.17, .15)], GOLD)
ring52 = lathe("chapter", [(1.70, .015), (1.70, .05), (1.99, .14), (1.99, .0)], DARK)
for i in range(NT):
    a = ang(i, NT); big = i % (NT // 4) == 0; r0, r1, w = 1.735, 1.87 if big else 1.83, .017 if big else .008
    p = [(r0, -w), (r1, -w), (r1, w), (r0, w)]
    o = prism("m52", [(x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)) for x, y in p], 0, .012, INK, bw=0); o.location[2] = .072
    o.rotation_euler = (0, 0, 0)
crystal = lathe("crystal", [(.0, .47), (.7, .455), (1.3, .41), (1.8, .33), (2.0, .26)], GLASS, 128)
crown = gear("crown", .2, 28, .26, GOLD, inner=True, rim=.12); crown.rotation_euler = (0, math.pi / 2, 0); crown.location = (2.6, 0, -.18)
c2 = lathe("crownc", [(.0, -.1), (.13, -.1), (.13, .14), (.0, .15)], GOLD, 48); c2.rotation_euler = (0, math.pi / 2, 0); c2.location = (2.6, 0, -.18)
for sx in (-1, 1):
    for sy in (-1, 1):
        l = prism("lug", [(-.17, 0), (.17, 0), (.15, .75), (-.15, .75)], -.46, .02, STEEL, bw=.05); l.location = (sx * 1.15, sy * 1.98, 0)
        if sy < 0: l.rotation_euler[2] = math.pi
LEATHER = mat("leather", (.018, .012, .010), 0, .55, noise=.2)
for sy in (-1, 1):
    st = prism("strap", [(-.95, 2.3), (.95, 2.3), (.9, 7), (-.9, 7)], -.42, -.12, LEATHER, bw=.07)
    if sy < 0: st.rotation_euler[2] = math.pi
stone = lathe("stone", [(2.25, -.55), (30, -.55), (30, -.6), (2.25, -.6)], STONE, 96)

def kf(o, path, pairs, idx=-1, ip="BEZIER"):
    for f, v in pairs:
        if idx < 0: setattr(o, path, v)
        else: getattr(o, path)[idx] = v
        o.keyframe_insert(path, index=idx, frame=f)

# ── 16 лепестков ─────────────────────────────────────────────────────
def hinge(a, r, z):
    e = bpy.data.objects.new("h", None); S.collection.objects.link(e); e.location = (r * math.cos(a), r * math.sin(a), z); e.rotation_mode = "XYZ"; e.rotation_euler = (0, 0, a); return e
def opening(e, a, f0, f1, delay):
    q0 = e.rotation_euler.copy(); e.rotation_mode = "QUATERNION"
    from mathutils import Quaternion
    base = Quaternion((0, 0, 1), a); down = base @ Quaternion((0, 1, 0), -math.radians(97))
    for f, q in ((f0 + delay, base), (f1 + delay, down)): e.rotation_quaternion = q; e.keyframe_insert("rotation_quaternion", frame=f)
DO0, DO1 = 72, 97
R1, R0 = 1.71, .13
for i in range(NS):
    a = ang(i, NS); h = hinge(a, R1, 0)
    k = 14; g = .004; arc = TAU / NS / 2
    o1 = [(R1 * math.cos(t) - R1, R1 * math.sin(t)) for t in [-arc + g + (2 * arc - 2 * g) * j / k for j in range(k + 1)]]
    o0 = [(R0 * math.cos(t) - R1, R0 * math.sin(t)) for t in [arc - g * 6, 0, -arc + g * 6]]
    prism("sec", o1 + o0, -.03, 0, FACE, h, bw=.003)
    text(str(i or NS), .235, (-.42, 0, .004), INK, math.pi / 2 - a - math.pi / 2, h)
    prism("mk", [(-.17, -.014 - .012 * (i % 4 == 0)), (-.04, -.014 - .012 * (i % 4 == 0)), (-.04, .014 + .012 * (i % 4 == 0)), (-.17, .014 + .012 * (i % 4 == 0))], .0, .014, INK, h, bw=0)
    prism("gl", [(-.70, -.0035), (-1.42, -.0015), (-1.42, .0015), (-.70, .0035)][::-1], .0, .004, BRASS, h, bw=0)
    opening(h, a, DO0, DO1, (i * 7 % 16) * .35)
plate = text("1652", .2, (0, -.56, .006), INK, 0, None, .008); 
kf(plate, "scale", [(DO0, (1, 1, 1)), (DO0 + 1, (0, 0, 0))])

# стрелки: идут, разгоняются в «Режиме 32», замирают
def hand(name, L, w, tail, z, m):
    p = [(-w * .5, -tail), (w * .5, -tail), (w, L * .62), (0, L), (-w, L * .62)]
    return prism(name, p, z, z + .018, m, bw=.004)
hh, hm, hs = hand("hh", .92, .05, .18, .055, HAND), hand("hm", 1.46, .036, .22, .085, HAND), hand("hsec", 1.58, .010, .42, .115, RED)
hub = lathe("hub", [(0, -.6), (.045, -.6), (.045, .04), (.085, .05), (.085, .145), (.0, .16)], GOLD, 48)
import bisect
# Разгон с потолком: минутная до 4 градусов за кадр, секундная до 12. Раньше секундная
# проскакивала 70 градусов, и пролёт казался рваным, сколько кадров ни добавь (владелец, 28.12.2026).
def turn(f): x = max(0, f - 26); return .07 * (x - 30 * (1 - math.exp(-x / 30)))
for f in range(0, 130, 1):
    t = turn(f); tick = math.floor(f / 6) * TAU / 52
    for o, base, k in ((hh, 1.05, 1 / 16), (hm, -.75, 1), (hs, .4, 3.1)):
        o.rotation_euler[2] = base - t * k - (tick if o is hs else 0); o.keyframe_insert("rotation_euler", index=2, frame=f)

# ── механизм ─────────────────────────────────────────────────────────
well = lathe("well", [(1.99, -.5), (1.99, -7.4), (2.2, -7.4), (2.2, -.5)], DARK, 128)
for z in [-.9 - .55 * i for i in range(13)]:
    lathe("rib", [(1.90, z), (1.90, z - .07), (2.0, z - .07), (2.0, z)], BRASS if int(z * 100) % 2 else STEEL, 128)
GEARS = [(1.02, 52, 1.55, .35, -2.1, BRASS, 1), (.92, 44, 1.6, 2.35, -2.35, STEEL, -1.2), (1.1, 60, 1.72, 4.2, -2.6, BRASS, .9), (.66, 32, 1.38, 5.35, -2.95, GOLD, -1.7), (1.18, 64, 1.78, 1.35, -3.4, STEEL, .8), (.86, 40, 1.5, 3.25, -3.7, BRASS, -1.3), (.98, 48, 1.62, 5.0, -4.1, BRASS, 1.1), (.7, 32, 1.42, .3, -4.5, GOLD, -1.6), (1.08, 56, 1.7, 2.3, -4.9, STEEL, .9)]
for i, (r, t, d, a, z, m, sp) in enumerate(GEARS):
    g = gear(f"g{i}", r, t, .1, m, 5 + i % 2); g.location = (d * math.cos(a), d * math.sin(a), z)
    kf(g, "rotation_euler", [(70, 0), (240, sp * 3.4)], 2)
    for c in range(3):
        an = a + (c - 1) * .9; j = lathe("jw", [(0, 0), (.08, 0), (.1, .03), (.1, .06), (.0, .05)], RUBY if c == 1 else GOLD, 24); j.location = (1.72 * math.cos(an), 1.72 * math.sin(an), z + .28)
bal = gear("balance", 1.25, 16, .16, GOLD, inner=True, rim=.16); bal.location[2] = -5.9
for f in range(90, 230, 8): bal.rotation_euler[2] = .9 * (1 if (f // 8) % 2 else -1); bal.keyframe_insert("rotation_euler", index=2, frame=f)
cu = bpy.data.curves.new("hair", "CURVE"); cu.dimensions = "3D"; sp = cu.splines.new("POLY"); pts = 420; sp.points.add(pts - 1)
for i in range(pts):
    t = i / pts; a = t * TAU * 5; r = .70 + .36 * t; sp.points[i].co = (r * math.cos(a), r * math.sin(a), 0, 1)
cu.bevel_depth = .009; ho = bpy.data.objects.new("hair", cu); S.collection.objects.link(ho); cu.materials.append(STEEL); ho.location[2] = -5.75

# ── сцены-лепестки ───────────────────────────────────────────────────
PLAYS = []
def picture(name, i0, i1, fall):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial"); e = nt.nodes.new("ShaderNodeEmission"); nt.links.new(e.outputs[0], o.inputs[0])
    d = os.path.join(PL, name); fs = sorted(os.listdir(d)) if PL and os.path.isdir(d) else []
    if fs:
        t = nt.nodes.new("ShaderNodeTexImage"); im = bpy.data.images.load(os.path.join(d, fs[0])); t.image = im; t.extension = "EXTEND"; t.interpolation = "Cubic"
        PLAYS.append((im, d, fs, i0, i1)); nt.links.new(t.outputs[0], e.inputs[0])
    else: e.inputs[0].default_value = (*fall, 1)
    # Кадр снят «как есть»: тон-маппинг AgX его гасит, поэтому свет сцены выше единицы.
    e.inputs[1].default_value = float(os.environ.get("PGAIN", "1.7")); return m
def pic(name, z, hw, hh_, f0, f1, i0, i1, fall, order=None):
    """Картинка 16:9, разрезанная на 16 секторов; раскрывается от центра."""
    m = picture(name, i0, i1, fall)
    def edge(a):
        c, s = math.cos(a), math.sin(a); k = min(hw / abs(c) if abs(c) > 1e-6 else 1e9, hh_ / abs(s) if abs(s) > 1e-6 else 1e9); return (c * k, s * k)
    ca = math.atan2(hh_, hw); corners = [ca, math.pi - ca, math.pi + ca, TAU - ca]
    for i in range(16):
        a0 = TAU * i / 16 + .0001; a1 = a0 + TAU / 16; mid = (a0 + a1) / 2; P = [(0, 0), edge(a0)] + [edge(c) for c in corners if a0 < c < a1] + [edge(a1)]
        er = math.hypot(*edge(mid)); h = hinge(mid, er, z); cm, sm = math.cos(-mid), math.sin(-mid); v = []
        for x, y in P: x2, y2 = x - er * math.cos(mid), y - er * math.sin(mid); v.append((x2 * cm - y2 * sm, x2 * sm + y2 * cm, 0))
        o = mesh(name + str(i), v, [tuple(range(len(v)))], m, parent=h)
        uv = o.data.uv_layers.new()
        for li, l in enumerate(o.data.loops): x, y = P[l.vertex_index]; uv.data[li].uv = (.5 + x / hw / 2, .5 + y / hh_ / 2)
        if f0 is not None: opening(h, mid, f0, f1, order(i))
GATE = mat("gate", (.035, .036, .042), 1, .22, noise=.08)
def gate(z, top, r):
    """Кадровое окно: тёмный металлический тоннель ровно по кадру, свет картинки ложится на стенки."""
    a, b = HW + .004, HH + .004
    for i, (p, q) in enumerate((((-a, -b), (a, -b)), ((a, -b), (a, b)), ((a, b), (-a, b)), ((-a, b), (-a, -b)))):
        mesh("gate", [(*p, z), (*q, z), (*q, top), (*p, top)], [(0, 1, 2, 3)], GATE)
        n = 7
        for j in range(1, n):
            zz = z + (top - z) * j / n; e = .05; k = 1 - e / a
            mesh("gr", [(*p, zz), (*q, zz), (q[0] * (1 - e / a), q[1] * (1 - e / b), zz), (p[0] * (1 - e / a), p[1] * (1 - e / b), zz)], [(0, 1, 2, 3)], BRASS)
    lathe("wall", [(r * .84, top), (9, top), (9, top - .06), (r * .84, top - .06)], DARK, 128)
def frame_ring(z, r):
    gate(z - TOP, z - .35, r)
    a = gear("fr", r, 72, .16, BRASS, inner=True, rim=.22); a.location[2] = z; kf(a, "rotation_euler", [(110, 0), (N, 3.2)], 2)
    b = gear("fr2", r * 1.22, 96, .12, STEEL, inner=True, rim=.2); b.location[2] = z - .3; kf(b, "rotation_euler", [(110, 0), (N, -2.4)], 2)
    for i in range(16):
        t = ang(i, 16); q = prism("ft", [(r * .80, -.012), (r * .86, -.012), (r * .86, .012), (r * .80, .012)], 0, .03, INK, bw=0); q.rotation_euler[2] = t; q.location[2] = z + .02
HW, HH = 3.2, 1.8
P = KIND == "m"; FOVV = math.radians(52 if P else 34); asp = W / H
def fit(k=1.): # расстояние, на котором картинка 3.2×1.8 закрывает весь экран
    th = math.tan(FOVV / 2); return min(HH / th, HW / (th * asp)) * k
f1 = fit(.96); f2 = fit(.72); GAP = f1 + 5.2
Z1 = -7.6 - f1 - .8; Z2 = Z1 - GAP; Z3 = Z2 - GAP
pic("office", Z1, HW, HH, 196, 210, 120, 212, (.25, .13, .05), lambda i: ((3 - i) % 16) * .8); TOP = f1 + .7; frame_ring(Z1 + TOP, 1.5)
pic("road", Z2, HW, HH, 260, 271, 196, 272, (.05, .08, .16), lambda i: (i * 5 % 16) * .15); TOP = f1 + 1.1; frame_ring(Z2 + TOP, 1.35)
pic("airport", Z3, HW, HH, None, None, 254, N, (.9, .6, .4)); frame_ring(Z3 + TOP, 1.35)

# ── камера ───────────────────────────────────────────────────────────
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); S.collection.objects.link(cam); S.camera = cam
cam.data.sensor_fit = "VERTICAL"; cam.data.lens_unit = "FOV"; cam.data.angle = FOVV; cam.data.clip_start = .02
far = 1.0 if not P else 1.28
KEYS = [ # кадр, глаз, куда смотрит, крен
 (0, (-1.0, -6.2, 5.2) if not P else (0, -6.3, 6.4), (-1.15, -.1, 0) if not P else (0, 1.15, 0), .0),
 (36, (-.5, -3.6, 6.2) if not P else (0, -3.4, 7.4), (-.55, 0, 0) if not P else (0, .5, 0), .06), (64, (.06, -.5, 5.6 if not P else 6.8), (0, 0, 0), .16),
 (92, (.34, -.24, 2.7), (.10, -.05, -2), .34), (110, (.30, -.22, .1), (.05, -.02, -4), .55), (134, (.02, 0, -3.1), (0, 0, -8), .62), (152, (0, 0, -6.6), (0, 0, -11), .08),
 (172, (0, 0, Z1 + f1), (0, 0, Z1), .0), (202, (0, 0, Z1 + f2), (0, 0, Z1), .0),
 (222, (0, 0, Z1 - 1.4), (0, 0, Z2), .0), (238, (0, 0, Z2 + f1), (0, 0, Z2), .0), (262, (0, 0, Z2 + f2), (0, 0, Z2), .0),
 (284, (0, 0, Z2 - 1.4), (0, 0, Z3), .0), (300, (0, 0, Z3 + f1), (0, 0, Z3), .0), (N - 1, (0, 0, Z3 + f2 * 1.06), (0, 0, Z3), .0)]
def herm(xs, ys, x):
    """Монотонная кубика: без перелётов на остановках у картинок."""
    n = len(xs); d = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(n - 1)]
    m = [d[0]] + [0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) for i in range(1, n - 1)] + [d[-1] * .3]
    i = max(0, min(n - 2, bisect.bisect_right(xs, x) - 1)); h = xs[i + 1] - xs[i]; t = (x - xs[i]) / h
    return (2 * t**3 - 3 * t**2 + 1) * ys[i] + (t**3 - 2 * t**2 + t) * h * m[i] + (-2 * t**3 + 3 * t**2) * ys[i + 1] + (t**3 - t**2) * h * m[i + 1]
xs = [k[0] for k in KEYS]; cam.rotation_mode = "QUATERNION"; lq = None
for f in range(0, N):
    e = Vector([herm(xs, [k[1][j] for k in KEYS], f) for j in range(3)]); t = Vector([herm(xs, [k[2][j] for k in KEYS], f) for j in range(3)])
    dr = (t - e).normalized(); up = Vector((0, 1, 0)) if abs(dr.z) > .3 else Vector((0, 0, 1)); right = dr.cross(up).normalized(); u = right.cross(dr)
    from mathutils import Matrix
    M = Matrix((right, u, -dr)).transposed(); q = M.to_quaternion() @ __import__("mathutils").Quaternion((0, 0, 1), herm(xs, [k[3] for k in KEYS], f))
    if lq and q.dot(lq) < 0: q.negate()
    lq = q.copy(); cam.location = e; cam.rotation_quaternion = q; cam.keyframe_insert("location", frame=f); cam.keyframe_insert("rotation_quaternion", frame=f)
cam.data.dof.use_dof = True; fo = bpy.data.objects.new("focus", None); S.collection.objects.link(fo); cam.data.dof.focus_object = fo
kf(fo, "location", [(0, (.1, -.8, .05)), (60, (0, 0, 0)), (100, (.2, 0, -1.6)), (128, (0, .5, -4.6)), (150, (0, 0, Z1)), (206, (0, 0, Z1)), (226, (0, 0, Z2)), (264, (0, 0, Z2)), (284, (0, 0, Z3))])
cam.data.dof.aperture_fstop = 1; kf(cam.data.dof, "aperture_fstop", [(0, .30), (60, .5), (104, 1.3), (134, 1.3), (160, 2.4)])
kf(crystal, "hide_render", [(0, False), (90, True)])
kf(stone, "hide_render", [(0, False), (104, True)])

# ── свет ─────────────────────────────────────────────────────────────
wd = bpy.data.worlds.new("w"); S.world = wd; wd.use_nodes = True; wd.node_tree.nodes["Background"].inputs[0].default_value = (.010, .014, .024, 1); wd.node_tree.nodes["Background"].inputs[1].default_value = 1
def area(loc, tgt, size, power, col, sy=None):
    l = bpy.data.lights.new("a", "AREA"); l.energy = power;  l.color = col; l.size = size
    if sy: l.shape = "RECTANGLE"; l.size_y = sy
    o = bpy.data.objects.new("a", l); S.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); return o
warm, cold, red = (1, .72, .42), (.38, .58, 1), (1, .1, .06)
k = area((-4.5, 3.5, 3.2), (0, 0, 0), .8, 330, warm, 5); kf(k, "location", [(0, (-5.5, 1.5, 2.2)), (70, (-2.5, 5, 3.4))], ip="LINEAR")
area((5.5, 2.2, 2.6), (0, 0, 0), .6, 260, cold, 5); area((0, -2, 7.5), (0, 0, 0), 2.2, 60, (1, .9, .8)); area((4.5, -3, .5), (0, 0, 0), .5, 40, red, 3)
def pt(loc, p, col, r=.12):
    l = bpy.data.lights.new("p", "POINT"); l.energy = p; l.color = col; l.shadow_soft_size = r; o = bpy.data.objects.new("p", l); S.collection.objects.link(o); o.location = loc; LAMPS.append((o, loc[2])); return o
LAMPS = []
for i, z in enumerate((-1.3, -2.8, -4.3, -5.4, -6.8)): pt((.75 * math.cos(i * 2.1), .75 * math.sin(i * 2.1), z), 34, warm if i % 2 == 0 else cold)
for z in (Z1 + f1 + 1.8, Z2 + f1 + 2.6, Z3 + f1 + 2.6):
    for i in range(3): pt((1.9 * math.cos(i * 2.1 + z), 1.9 * math.sin(i * 2.1 + z), z), 46, (warm, cold, warm)[i])

if DIAL:
    # Снимок головы часов сверху без стрелок, фон прозрачный: стрелки на сайте идут кодом.
    S.frame_set(0); S.render.film_transparent = True; S.render.resolution_x = S.render.resolution_y = 1400; S.render.image_settings.file_format = "PNG"; S.render.image_settings.color_mode = "RGBA"
    for o in (hh, hm, hs, hub, stone): o.hide_render = True; o.animation_data_clear()
    crystal.animation_data_clear(); crystal.hide_render = True
    cam.animation_data_clear(); cam.data.animation_data_clear(); cam.data.dof.use_dof = False; cam.data.type = "ORTHO"; cam.data.sensor_fit = "AUTO"; cam.data.ortho_scale = 6.2; cam.location = (0, 0, 12); cam.rotation_mode = "QUATERNION"; cam.rotation_quaternion = (1, 0, 0, 0)
    S.render.use_motion_blur = False; S.render.filepath = OUT; bpy.ops.render.render(write_still=True); sys.exit(0)
os.makedirs(OUT, exist_ok=True)
for f in range(A, B + 1, ST):
    p = os.path.join(OUT, f"{f:04d}.jpg")
    if os.path.exists(p): continue
    for im, d, fs, i0, i1 in PLAYS:
        if i0 - 2 <= f <= i1 + 14:
            im.filepath = os.path.join(d, fs[max(0, min(len(fs) - 1, round((f - i0) / (i1 - i0) * (len(fs) - 1))))]); im.reload()
    S.frame_set(f); cz = cam.location.z
    for o, z in LAMPS: o.hide_render = not (cz - 9 < z < cz + 2.5)   # дальние лампы не светят в кадр, а время съедают
    S.render.filepath = p; bpy.ops.render.render(write_still=True)
