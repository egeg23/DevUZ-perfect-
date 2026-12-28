"""Вступление пролёта: продюсер, наезд в глаз, имя продакшена в зрачке, часы.

Владелец, 28.12.2026: «начинается Хиро секция с продюсера, камера
приближается к глазу и затем в ней появляются часы… Когда идет приближение к
глазу в нем перед часами название их продакшена должно быть».

python eye.py <d|m> <портрет> <iris.png> <папка шрифтов> <первый кадр часов> <куда> [от до]

Лицо не генерируется и не перерисовывается: это их снимок с trinadon.ru
(640×640), кадр только приближается. Радужка макро — отдельный рисунок GPT без
лица, она проявляется, когда у снимка кончаются пиксели. 144 кадра (два на
шаг t), дальше идут кадры watch.py.
"""
import sys, os, cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont
K, PH, IR, FN, FW, OUT = sys.argv[1:7]; A, Z = (int(sys.argv[7]), int(sys.argv[8])) if len(sys.argv) > 8 else (0, 143)
W, H = (1280, 720) if K == "d" else (720, 1280); N = 72
E = (269.0, 156.5); RI = 6.5; PUP = .412            # глаз на снимке, радиус радужки, доля зрачка
BG = np.array([5, 7, 10], np.float32)
load = lambda p: np.asarray(Image.open(p).convert("RGB")).astype(np.float32)
photo = load(PH); h, w = photo.shape[:2]; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
sst = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
fade = sst(0, 26, yy) * (1 - sst(352, 424, yy)) * sst(0, 70, xx) * (1 - sst(570, 639, xx))
photo = photo * np.array([.93, .95, .99], np.float32); photo = np.clip((photo - 6) * 1.03, 0, 255)
photo = photo * fade[..., None] + BG * (1 - fade[..., None])
soft = [photo, cv2.GaussianBlur(photo, (0, 0), .7), cv2.GaussianBlur(photo, (0, 0), 1.15)]
iris = load(IR); iris = iris * .72 + iris.mean(2, keepdims=True) * .28 * np.array([.97, 1., 1.05], np.float32); ih, iw = iris.shape[:2]; IC = (621.5, 625.0); IR_ = 594.0
clock = cv2.resize(load(FW), (W, H), interpolation=cv2.INTER_AREA); WC = (826., 372.) if K == "d" else (360., 742.); WR = 332. if K == "d" else 352.

def curve(ts, vs):
    ts, vs = np.array(ts, float), np.array(vs, float); d = np.diff(vs) / np.diff(ts); m = np.zeros(len(vs))
    for i in range(1, len(vs) - 1): m[i] = 0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])
    m[0], m[-1] = d[0] * .3, d[-1]
    def f(t):
        i = int(np.clip(np.searchsorted(ts, t) - 1, 0, len(ts) - 2)); q = ts[i + 1] - ts[i]; u = (t - ts[i]) / q
        return (2*u**3 - 3*u**2 + 1)*vs[i] + (u**3 - 2*u**2 + u)*q*m[i] + (-2*u**3 + 3*u**2)*vs[i+1] + (u**3 - u**2)*q*m[i+1]
    return f
s0, e0, mid = (1.55, (837., 312.), (640., 360.)) if K == "d" else (1.6, (294., 592.), (360., 600.))
LS = curve([0, 8, 26, 44, 58, 72], np.log([s0, s0 * 1.05, 8.5, 92, 122, 470]))
PX = curve([0, 10, 40, 58, 72], [0, .06, 1, 1, 1]); QX = curve([0, 57, 71, 72], [0, 0, 1, 1])
sm1 = lambda a, b, t: float(sst(a, b, np.float32(t)))
Y, X = np.mgrid[0:H, 0:W].astype(np.float32)

def word(size, tr, txt, wt):
    f = ImageFont.truetype(os.path.join(FN, f"golos{wt}.ttf"), size); ws = [f.getlength(c) for c in txt]; full = sum(ws) + tr * (len(txt) - 1)
    im = Image.new("L", (int(full) + 8, int(size * 1.3)), 0); d = ImageDraw.Draw(im); x = 4
    for c, a in zip(txt, ws): d.text((x, 0), c, font=f, fill=255); x += a + tr
    return im.crop(im.getbbox())
def name_plate():
    P = Image.new("L", (1400, 700), 0); a, b = word(210, -2, "TRINADON", 900), word(64, 44, "PRODUCTION", 700)
    a = a.resize((1200, int(a.height * 1200 / a.width))); P.paste(a, (100, 330 - a.height)); P.paste(b.resize((1200, int(b.height * 1200 / b.width))), (100, 400)); return np.asarray(P).astype(np.float32) / 255
PLATE = name_plate(); ph, pw = PLATE.shape; g = np.linspace(0, 1, ph)[:, None]
GOLD = (np.array([246, 226, 184], np.float32) * (1 - g[..., None]) + np.array([186, 142, 78], np.float32) * g[..., None])
def aff(img, sc, cx, cy, tx, ty, inter=cv2.INTER_CUBIC, bv=0, bm=cv2.BORDER_CONSTANT): return cv2.warpAffine(img, np.float32([[sc, 0, tx - sc * cx], [0, sc, ty - sc * cy]]), (W, H), flags=inter, borderMode=bm, borderValue=bv)

def shot(t):
    s = float(np.exp(LS(t))); p, q = PX(t), QX(t)
    cx = e0[0] + (mid[0] - e0[0]) * p + (WC[0] - mid[0]) * q; cy = e0[1] + (mid[1] - e0[1]) * p + (WC[1] - mid[1]) * q
    k = np.clip((np.log(s) - np.log(3)) / np.log(5), 0, 1) * 2; i = min(1, int(k)); src = soft[i] * (1 - (k - i)) + soft[i + 1] * (k - i)
    img = aff(src, s, *E, cx, cy, bv=tuple(float(v) for v in BG)); img = np.clip(img, 0, 255)
    r = RI * s; dx, dy = (X - cx) / r, (Y - cy) / r; rad = np.sqrt(dx * dx + dy * dy)
    al = sm1(np.log(5), np.log(15), np.log(s)); far = 1 - sm1(np.log(14), np.log(95), np.log(s)); r = r * (1 - .15 * far * al); dx, dy = (X - cx) / r, (Y - cy) / r; rad = np.sqrt(dx * dx + dy * dy)
    if al > 0:
        ir = aff(iris, r / IR_, *IC, cx, cy, cv2.INTER_AREA if r < IR_ else cv2.INTER_CUBIC)
        gain = .92 + .46 * (1 - far)   # издали глаз темнее и прикрыт веком, как на снимке
        ed = .34 + .10 * far; lt = -1.05 + .47 * far
        if far > .06: ir = cv2.GaussianBlur(ir, (0, 0), max(.4, r * .03 * far))
        lid = sst(lt, lt + ed, dy + .20 * dx * dx) * (1 - sst(.84, 1.0, dy - .10 * dx * dx) * far); shade = gain * (.30 + .70 * sst(lt, lt + .85, dy + .12 * dx * dx))
        cl = np.exp(-(((dx + .33) / .085) ** 4 + ((dy + .62) / .05) ** 4)) * .55 * (1 - sm1(50, 60, t))
        ir = ir * shade[..., None] + 235 * cl[..., None]
        m = (al * (1 - sst(.93, 1.02, rad)) * lid)[..., None]; img = img * (1 - m) + ir * m
        img *= (1 - .35 * al * sst(1.0, 2.2, rad))[..., None]
    pm = (1 - sst(PUP * .955, PUP * 1.0, rad))[..., None] * al
    ins = np.zeros((H, W, 3), np.float32) + np.array([2, 3, 5], np.float32)
    a = sm1(56, 64, t)
    if a > 0:
        sw = .50 + .50 * sm1(55, 71.5, t); c = aff(clock, sw, *WC, cx, cy, cv2.INTER_AREA, bm=cv2.BORDER_REPLICATE); rr = np.hypot(X - cx, Y - cy); R = WR * sw + 1400 * sm1(65, 72, t) ** 2
        ins = ins * (1 - a) + a * (c * (1 - sst(R * .86, R * 1.04, rr))[..., None] + ins * sst(R * .86, R * 1.04, rr)[..., None])
    ta = sm1(43.5, 47.5, t) * (1 - sm1(57.5, 63, t))
    if ta > 0:
        sc = 1.52 * PUP * RI * (122 if t > 58 else s) / 1200 * (1 + 2.4 * sm1(57, 66, t) ** 1.6)
        pl = aff(PLATE, sc, pw / 2, 338, cx, cy, cv2.INTER_AREA); gc = aff(np.broadcast_to(GOLD, (ph, pw, 3)).copy(), sc, pw / 2, 338, cx, cy, cv2.INTER_LINEAR)
        sweep = sst(0, .22, sm1(43, 50, t) * 1.5 - (X - (cx - 600 * sc)) / (1200 * sc)); bl = max(.01, 5 * (1 - sm1(43, 48, t)) + 9 * sm1(58, 63, t))
        pl = cv2.GaussianBlur(pl * sweep, (0, 0), bl) if bl > .3 else pl * sweep; glow = cv2.GaussianBlur(pl, (0, 0), 16)
        ins = ins + (gc * pl[..., None] + np.array([201, 150, 80], np.float32) * glow[..., None] * .30) * ta
        lw = 600 * sc * sm1(44, 51, t); ln = ((np.abs(X - cx) < lw) & (np.abs(Y - (cy + 26 * sc)) < max(1., 5 * sc))).astype(np.float32); ins = ins * (1 - (ln * ta)[..., None]) + np.array([207, 64, 55], np.float32) * (ln * ta)[..., None]
    return img * (1 - pm) + ins * pm

rng = np.random.default_rng(7); os.makedirs(OUT, exist_ok=True)
for i in range(A, Z + 1):
    f = i / 2; n = 6 if 8 < f < 72 else 2; im = sum(shot(f + .3 * j / n) for j in range(n)) / n
    im += cv2.GaussianBlur(rng.normal(0, 1, (H, W)).astype(np.float32), (0, 0), .7)[..., None] * 3.2 * (1 - sm1(56, 70, f))
    Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(os.path.join(OUT, f"{i:04d}.jpg"), quality=95, subsampling=0)
