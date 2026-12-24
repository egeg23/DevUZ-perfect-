"""Сцена первого экрана CZECHFARM — ролик на каждый этап, 60 кадров в секунду.

SCENE_KEY=<64 hex> RIFE=<папка rife-ncnn-vulkan> python3 -I scene-clips.py <d|m> <1..5>

Владелец DevUz, 24.12.2026: «сделай плавную скролл анимацию а не как сейчас».
Один свайп проигрывает один этап, но телефон не играл ролик, а перематывал его
по кадру (currentTime) — рывками. Теперь у этапа свой ролик, вперёд (f) и назад
(r), и страница его просто проигрывает (hero-clips.js). 60 к/с — потому что
экраны 60 и 120 Гц: 48 к/с на них ложатся неровно.

Исходное — то же, что у scene-video.py: кадры сцены в seq/ под шифром (телефону
m.bin, 24 к/с; компьютеру d/fNNN.bin, 12 к/с). RIFE v4.6 дорисовывает между
ними столько, что шаг меньше пикселя-двух, и из этой густой ленты берутся кадры
по кривой хода: мягкий разгон, ровный ход, мягкое торможение. Кривая внутри
ролика, страница скоростью не управляет.

Пишем public/protos/chechfarm/clips/<набор><этап><f|r>.bin (H.264, AES-256-GCM:
12 байт nonce + шифр, ключ сцены) и part-<набор><этап>.json. Запускает задача
«CZECHFARM: ролики сцены» по одному этапу на машину; ключ в журнал не печатается.
"""
import io, json, os, shutil, subprocess, sys, tempfile
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from PIL import Image, ImageChops, ImageStat

KIND, CLIP = sys.argv[1], int(sys.argv[2])
assert KIND in ("d", "m") and 1 <= CLIP <= 5
KEY = bytes.fromhex(os.environ["SCENE_KEY"])
assert len(KEY) == 32, "ключ — 32 байта"
RIFE = os.environ["RIFE"]
HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(HERE, "../../../public/protos/chechfarm")
SEQ = os.path.join(PUB, "seq")
OUT = os.environ.get("OUT", os.path.join(PUB, "clips"))
FPS = 60
FRAMES = 205  # 3,4 с на этап: столько же, сколько он шёл раньше
DENSE = 1152  # шагов густой ленты на этап
CRF = {"d": 21, "m": 23}
SIZE = {"d": (1280, 720), "m": (720, 1280)}
UP, DOWN = 0.18, 0.30  # доля времени на разгон и на торможение


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def opened(path):
    b = open(path, "rb").read()
    return AESGCM(KEY).decrypt(b[:12], b[12:], None)


def run(cmd):
    subprocess.run(cmd, check=True)


def ease(t):
    """Путь 0..1: скорость растёт за UP, держится, спадает за DOWN."""
    v = 1 / (1 - UP / 2 - DOWN / 2)
    if t < UP:
        return v * t * t / (2 * UP)
    if t <= 1 - DOWN:
        return v * (t - UP / 2)
    r = 1 - t
    return 1 - v * r * r / (2 * DOWN)


def source(into):
    """Кадры этого этапа, ключевые с обоих краёв включительно."""
    if KIND == "d":
        names = sorted(f for f in os.listdir(os.path.join(SEQ, "d")) if f.endswith(".bin"))
        step = (len(names) - 1) // 5
        for i, f in enumerate(names[(CLIP - 1) * step:CLIP * step + 1]):
            Image.open(io.BytesIO(opened(os.path.join(SEQ, "d", f)))).convert("RGB").save(os.path.join(into, f"{i:08d}.png"))
        return step + 1
    all_ = tempfile.mkdtemp()
    mp4 = os.path.join(all_, "m.mp4")
    open(mp4, "wb").write(opened(os.path.join(SEQ, "m.bin")))
    run(["ffmpeg", "-v", "error", "-y", "-i", mp4, "-fps_mode", "passthrough", os.path.join(all_, "%08d.png")])
    files = sorted(f for f in os.listdir(all_) if f.endswith(".png"))
    step = (len(files) - 1) // 5
    for i, f in enumerate(files[(CLIP - 1) * step:CLIP * step + 1]):
        shutil.move(os.path.join(all_, f), os.path.join(into, f"{i:08d}.png"))
    shutil.rmtree(all_)
    return step + 1


def widen(src):
    """RIFE на процессоре рвёт кадр полосами, если ширина не кратна 64
    (телефон, 720): дополняем отражением краёв, при сжатии срезаем."""
    files = sorted(os.listdir(src))
    w, h = Image.open(os.path.join(src, files[0])).size
    pad = (-w) % 64
    if not pad:
        return 0
    left = pad // 2
    for f in files:
        im = Image.open(os.path.join(src, f)).convert("RGB")
        out = Image.new("RGB", (w + pad, h))
        out.paste(im, (left, 0))
        out.paste(im.crop((0, 0, left, h)).transpose(Image.FLIP_LEFT_RIGHT), (0, 0))
        out.paste(im.crop((w - (pad - left), 0, w, h)).transpose(Image.FLIP_LEFT_RIGHT), (left + w, 0))
        out.save(os.path.join(src, f))
    return left


def dense(src, dst, n0):
    """n = кадров × k: тогда кадр i густой ленты стоит ровно на i/k исходного."""
    k = DENSE // (n0 - 1)
    run([os.path.join(RIFE, "rife-ncnn-vulkan"), "-i", src, "-o", dst, "-n", str(n0 * k),
         "-m", os.path.join(RIFE, "rife-v4.6"), "-g", "-1", "-j", "2:4:2"])
    names = sorted(f for f in os.listdir(dst) if f.endswith(".png"))
    if len(names) != n0 * k:
        raise RuntimeError(f"RIFE дал {len(names)} кадров вместо {n0 * k}")
    # Сверка: на месте исходного кадра должен стоять он сам, а не сосед.
    for j in (0, (n0 - 1) // 2, n0 - 1):
        a = Image.open(os.path.join(src, f"{j:08d}.png")).convert("RGB")
        b = Image.open(os.path.join(dst, names[j * k])).convert("RGB")
        diff = max(ImageStat.Stat(ImageChops.difference(a, b)).mean)
        log("сверка", j, round(diff, 2))
        if diff > 2.5:
            raise RuntimeError(f"лента сдвинута: кадр {j} не на своём месте ({diff:.2f})")
    return [os.path.join(dst, f) for f in names[:(n0 - 1) * k + 1]]


def encode(tape, back, left, work):
    w, h = SIZE[KIND]
    seq = os.path.join(work, "pick")
    shutil.rmtree(seq, ignore_errors=True)
    os.makedirs(seq)
    last = len(tape) - 1
    for i in range(FRAMES):
        at = round(ease(i / (FRAMES - 1)) * last)
        os.link(tape[last - at if back else at], os.path.join(seq, f"{i:08d}.png"))
    mp4 = os.path.join(work, "out.mp4")
    cut = f"crop={w}:{h}:{left}:0," if left else ""
    # Цвет помечен явно: без пометок плеер читает 720p как BT.709, а ffmpeg
    # пишет BT.601, и ролик отличался бы оттенком от постера под ним.
    run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", os.path.join(seq, "%08d.png"),
         "-vf", f"{cut}scale={w}:{h}:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p",
         "-c:v", "libx264", "-preset", "slow", "-tune", "film", "-crf", str(CRF[KIND]), "-g", str(FPS * 2),
         "-profile:v", "high", "-level", "4.1", "-colorspace", "bt709", "-color_primaries", "bt709",
         "-color_trc", "iec61966-2-1", "-color_range", "tv", "-movflags", "+faststart", "-an", mp4])
    return open(mp4, "rb").read()


def main():
    os.makedirs(OUT, exist_ok=True)
    work = tempfile.mkdtemp()
    src, dst = os.path.join(work, "src"), os.path.join(work, "dst")
    os.makedirs(src)
    os.makedirs(dst)
    n0 = source(src)
    left = widen(src)
    tape = dense(src, dst, n0)
    part = {}
    for way in ("f", "r"):
        data = encode(tape, way == "r", left, work)
        nonce = os.urandom(12)
        name = f"{KIND}{CLIP}{way}"
        with open(os.path.join(OUT, name + ".bin"), "wb") as f:
            f.write(nonce + AESGCM(KEY).encrypt(nonce, data, None))
        part[name] = len(data) + 28
        log(name, round(len(data) / 1048576, 2), "МБ")
    json.dump({"fps": FPS, "frames": FRAMES, "from": n0, "bytes": part}, open(os.path.join(OUT, f"part-{KIND}{CLIP}.json"), "w"))
    # Для проверки глазом: шесть дорисованных кадров подряд с самого быстрого места.
    w, h = SIZE[KIND]
    sheet = Image.new("RGB", (6 * w // 3, h // 3))
    for j in range(6):
        im = Image.open(tape[len(tape) // 2 + j * 7 + 3]).convert("RGB").crop((left, 0, left + w, h))
        sheet.paste(im.resize((w // 3, h // 3)), (j * w // 3, 0))
    sheet.save(os.path.join(OUT, f"peek-{KIND}{CLIP}.jpg"), quality=85)
    shutil.rmtree(work)


main()
