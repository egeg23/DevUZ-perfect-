"""Картинки макета K-TUNGSTEN и сцена шифром.

python media.py stills <рисунки GPT> <снимки с их сайта>
python media.py join <снимок field.jpg> <кадры shaft.py d> <кадры m> <куда>     # снимок с дрона -> устье -> спуск
SCENE_KEY=<64 hex> python media.py seq <кадры d> <кадры m>
"""
import io, json, math, os, subprocess, sys, tempfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__)); PUB = os.path.join(HERE, "../../../public/protos/ktungsten"); os.makedirs(PUB, exist_ok=True)
FPS, N, LEAD, SHAFT = 24, 300, 40, 260
RIG = (.792, .735)   # устье: основание ближней буровой на field.jpg (координаты: GPT)
def ss(a, b, x): x = max(0., min(1., (x - a) / (b - a))); return x * x * (3 - 2 * x)
def shaft(folder, i, size):
    for k in range(6):       # нечётные кадры могли ещё не досчитаться
        for j in (i - k, i + k):
            p = f"{folder}/{j:04d}.jpg"
            if os.path.exists(p):
                try: im = Image.open(p).convert("RGB").resize(size, Image.LANCZOS); break
                except OSError: continue
        else: continue
        break
    a = np.asarray(im, np.float32) / 255; u = ss(.44, .6, i / (SHAFT - 1))
    if u:   # свечение: ореол вокруг руды и сдвиг белого в голубой
        g = np.asarray(im.filter(ImageFilter.GaussianBlur(size[1] / 40)), np.float32) / 255; g2 = np.asarray(im.filter(ImageFilter.GaussianBlur(size[1] / 160)), np.float32) / 255
        b = a * np.array([.72, .93, 1.06], np.float32) + (g * .55 + g2 * .35) * np.array([.22, .62, 1.], np.float32); a = a * (1 - u) + b * u
    return np.clip(a, 0, 1)
def frame(args):
    n, kind, field, folder, out = args; W, H = (1280, 720) if kind == "d" else (720, 1280); fp = f"{out}/{n:04d}.jpg"
    ph = None; e = n / 76
    if e < 1:
        src = Image.open(field).convert("RGB"); sw, sh = src.size; z = math.exp(1.65 * ss(0, 1, e * .93) if e > 0 else 0); ar = W / H
        h0 = sh if ar <= sw / sh else sw / ar; h = h0 / z; ww = h * ar; c0 = (.5, .5) if kind == "d" else (.70, .5); m = ss(0, .75, e)
        cx = sw * (c0[0] + (RIG[0] - c0[0]) * m); cy = sh * (c0[1] + (RIG[1] - c0[1]) * m); cx = min(max(cx, ww / 2), sw - ww / 2); cy = min(max(cy, h / 2), sh - h / 2)
        ph = np.asarray(src.transform((W, H), Image.AFFINE, (ww / W, 0, cx - ww / 2, 0, h / H, cy - h / 2), Image.BICUBIC), np.float32) / 255; hx, hy = (RIG[0] * sw - cx + ww / 2) * W / ww, (RIG[1] * sh - cy + h / 2) * H / h
    if n < LEAD - 12: a = ph
    else:
        i = max(0, n - LEAD); s = shaft(folder, i, (W, H))
        if ph is None: a = s
        else:   # устье раскрывается под буровой: внутри уже виден ствол
            k = (n - (LEAD - 12)) / (76 - LEAD + 12); r = 6 * math.exp(k * math.log(math.hypot(W, H) * 1.25 / 6)); sc = min(1., max(.02, 2.1 * r / min(W, H))); sq = .5 + .5 * ss(.1, .75, k)
            t = 1 - ss(.55, .95, k); ox, oy = hx * t + W / 2 * (1 - t), hy * t + H / 2 * (1 - t)
            im = Image.fromarray((np.pad(s, ((H, H), (W, W), (0, 0)), mode="reflect") * 255).astype(np.uint8)); im = np.asarray(im.transform((W, H), Image.AFFINE, (1 / sc, 0, W * 1.5 - ox / sc, 0, 1 / sc / sq, H * 1.5 - oy / sc / sq), Image.BICUBIC), np.float32) / 255
            Y, X = np.mgrid[0:H, 0:W].astype(np.float32); q = np.hypot(X - ox, (Y - oy) / sq) / r
            # обсадная труба (рисунок GPT, img/collar.webp): отверстие 360 px, центр 624, 623
            f = max(1, int(360 / max(r, 1) / 1.5)); cs = Image.open(os.path.join(HERE, "img/collar.webp")).convert("RGB"); cs = cs.resize((1254 // f, 1254 // f), Image.LANCZOS) if f > 1 else cs; g = cs.width / 1254; z = 360 * g / r
            co = np.asarray(cs.transform((W, H), Image.AFFINE, (z, 0, 624 * g - ox * z, 0, z / sq, 623 * g - oy * z / sq), Image.BICUBIC), np.float32) / 255 * np.array([1.06, 1.04, 1.02], np.float32)
            cm = np.clip((1.62 - q) / .36, 0, 1)[..., None]; cm = cm * cm * (3 - 2 * cm) * min(1., k * 6); mk = np.clip((1.005 - q) / max(.012, 1.2 / r), 0, 1)[..., None]
            im = im * (1 - np.clip((q - .8) / .2, 0, 1)[..., None] * .75 * (1 - ss(.6, .95, k))); a = ph * (1 - cm) + co * cm; a = a * (1 - mk) + im * mk
    v = np.random.default_rng(n).normal(0, .008, (H, W, 1)).astype(np.float32); Image.fromarray((np.clip(a + v, 0, 1) * 255).astype(np.uint8)).save(fp, quality=94); return n
def seal(data, path):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    key = bytes.fromhex(os.environ["SCENE_KEY"]); assert len(key) == 32
    os.makedirs(os.path.dirname(path), exist_ok=True); n = os.urandom(12); open(path, "wb").write(n + AESGCM(key).encrypt(n, data, None))
def webp(im, q): b = io.BytesIO(); im.save(b, "WEBP", quality=q, method=5); return b.getvalue()
def enc(a): f, q, dst = a; seal(webp(Image.open(f).convert("RGB"), q), dst)
if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "stills":
        g, s = sys.argv[2:4]
        for n, q in (("core-day", 86), ("core-uv", 86), ("skarn", 84), ("bit", 88), ("mill", 88), ("blade", 88), ("ingot", 88), ("powder", 86)): Image.open(f"{g}/{n}.png").convert("RGB").save(f"{PUB}/{n}.webp", quality=q, method=6)
        Image.open(f"{s}/camp.png").convert("RGB").save(f"{PUB}/camp.webp", quality=88, method=6); Image.open(f"{s}/field.jpg").convert("RGB").save(f"{PUB}/field.webp", quality=88, method=6)
        rows = [(6, 53), (64, 111), (119, 166), (173, 220), (228, 275)]     # ряды ящика на 281 px высоты
        for k in ("day", "uv"):
            im = Image.open(f"{g}/core-{k}.png").convert("RGB"); f = im.height / 281; L = Image.new("RGB", (6200, 168), (5, 8, 13))
            for i, (a, b) in enumerate(rows): L.paste(im.crop((22, round(a * f), im.width - 22, round(b * f))).resize((1238, 168) if False else (1236, 168), Image.LANCZOS), (i * 1240 + 2, 0))
            L.save(f"{PUB}/line-{k}.webp", quality=84, method=6)
    elif cmd == "join":
        field, d, m, out = sys.argv[2:6]
        for k, f in (("d", d), ("m", m)):
            os.makedirs(f"{out}/{k}", exist_ok=True)
            with ProcessPoolExecutor(4) as ex: list(ex.map(frame, [(n, k, field, f, f"{out}/{k}") for n in range(N)], chunksize=5))
    elif cmd == "seq":
        for k, folder, q in (("d", sys.argv[2], 74), ("m", sys.argv[3], 62)):
            fs = [f"{folder}/{i:04d}.jpg" for i in range(N)]; os.makedirs(f"{PUB}/seq/{k}", exist_ok=True)
            with ProcessPoolExecutor(4) as ex: list(ex.map(enc, [(f, q, f"{PUB}/seq/{k}/f{i:03d}.bin") for i, f in enumerate(fs)], chunksize=8))
            Image.open(fs[0]).save(f"{PUB}/poster-{'16' if k == 'd' else '9'}.webp", quality=88, method=6)
        t = tempfile.mkdtemp(); subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", f"{sys.argv[3]}/%04d.jpg", "-c:v", "libx264", "-preset", "slow", "-tune", "film", "-crf", "26", "-g", "3", "-keyint_min", "1", "-bf", "0", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart", "-an", f"{t}/m.mp4"], check=True)
        seal(open(f"{t}/m.mp4", "rb").read(), f"{PUB}/seq/m.bin"); json.dump({"n": N, "vn": N, "fps": FPS}, open(os.path.join(HERE, "scene.json"), "w")); print(os.path.getsize(f"{t}/m.mp4") // 1024, "КБ видео")
