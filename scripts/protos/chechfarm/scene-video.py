"""Сцена первого экрана CZECHFARM — видео 48 кадров в секунду, без прокрутки.

SCENE_KEY=<64 hex> RIFE=<папка rife-ncnn-vulkan> python3 -I scene-video.py

Владелец DevUz, 12.12.2026: «Для CZECHFARM: замени скролл анимацию на видео
40-50 кадров в секунду. Не нравится им прокрутка. Но не удаляй, просто
архивируй в текущем положении её»; «Делаем у них на сервере». Сцена по
прокрутке (scene.py, seq/) остаётся как есть: её включает CF_HERO=scroll в
gen.mjs, макет по-прежнему на ней.

Исходников Kling в репозитории нет, поэтому видео собирается из того, что
уже лежит в seq/ шифром:
- телефон: m.bin — все 721 кадр подряд, 24 к/с, 720×1280;
- компьютер: d/fNNN.bin — каждый второй кадр, 361 кадр WebP 1280×720 (12 к/с).
Недостающие кадры дорисовывает RIFE v4.6 (rife-ncnn-vulkan, на процессоре:
-g -1): телефону ×2, компьютеру ×4, у обоих выходит 1441 кадр, 48 к/с, те же
30 секунд, ключевые кадры на тех же долях (j/5). RIFE не запустился —
ffmpeg minterpolate (хуже на быстром полёте над трассой), какой путь — в
video.json.

Пишем public/protos/chechfarm/vid/d.bin и m.bin (H.264, 48 к/с, AES-256-GCM:
12 байт nonce + шифр, ключ тот же, что у сцены — SCENE_KEY_CHECHFARM) и
scripts/protos/chechfarm/video.json. Запускает задача «CZECHFARM: видео
сцены» (.github/workflows/czechfarm-scene-video.yml): ключ есть только в
секретах GitHub, в журнал он не печатается.
"""
import io, json, os, shutil, subprocess, sys, tempfile
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from PIL import Image

KEY = bytes.fromhex(os.environ["SCENE_KEY"])
assert len(KEY) == 32, "ключ — 32 байта"
RIFE = os.environ.get("RIFE", "")
HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(HERE, "../../../public/protos/chechfarm")
SEQ = os.path.join(PUB, "seq")
OUT = os.path.join(PUB, "vid")
FPS = 48
SRC_FPS = 24
PEEK = os.environ.get("PEEK", os.path.join(tempfile.gettempdir(), "cf-peek"))
MAX_MB = {"d": 20, "m": 18}
CRF = {"d": 21, "m": 23}
SIZE = {"d": (1280, 720), "m": (720, 1280)}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def opened(path):
    b = open(path, "rb").read()
    return AESGCM(KEY).decrypt(b[:12], b[12:], None)


def seal(data, path):
    nonce = os.urandom(12)
    with open(path, "wb") as f:
        f.write(nonce + AESGCM(KEY).encrypt(nonce, data, None))


def run(cmd):
    subprocess.run(cmd, check=True)


def source(kind, into):
    """Кадры сцены как PNG по порядку; число кадров."""
    if kind == "d":
        names = sorted(f for f in os.listdir(os.path.join(SEQ, "d")) if f.endswith(".bin"))
        for i, f in enumerate(names):
            Image.open(io.BytesIO(opened(os.path.join(SEQ, "d", f)))).convert("RGB").save(os.path.join(into, f"{i:08d}.png"))
        return len(names)
    mp4 = os.path.join(into, "..", "m-src.mp4")
    open(mp4, "wb").write(opened(os.path.join(SEQ, "m.bin")))
    run(["ffmpeg", "-v", "error", "-y", "-i", mp4, "-fps_mode", "passthrough", os.path.join(into, "%08d.png")])
    os.remove(mp4)
    files = sorted(os.listdir(into))
    for i, f in enumerate(files):  # ffmpeg считает с 1, RIFE и мы — с 0
        os.rename(os.path.join(into, f), os.path.join(into, f"{i:08d}.png"))
    return len(files)


def widen(src):
    """RIFE на процессоре рвёт кадр полосами, если ширина не кратна 64
    (телефон, 720: 12.12.2026 так вышли все кадры телефона). Дополняем
    ширину отражением краёв до кратной 64, при сжатии срезаем обратно."""
    files = sorted(f for f in os.listdir(src) if f.endswith(".png"))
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


def by_rife(src, dst, n):
    if not RIFE:
        raise RuntimeError("RIFE не задан")
    exe = os.path.join(RIFE, "rife-ncnn-vulkan")
    run([exe, "-i", src, "-o", dst, "-n", str(n), "-m", os.path.join(RIFE, "rife-v4.6"), "-g", "-1", "-j", "2:4:2"])
    got = sorted(f for f in os.listdir(dst) if f.endswith(".png"))
    if len(got) != n:
        raise RuntimeError(f"RIFE дал {len(got)} кадров вместо {n}")
    for i, f in enumerate(got):
        os.rename(os.path.join(dst, f), os.path.join(dst, f"t{i:08d}.png"))
    for i in range(n):
        os.rename(os.path.join(dst, f"t{i:08d}.png"), os.path.join(dst, f"{i:08d}.png"))


def by_ffmpeg(src, dst, rate):
    run(["ffmpeg", "-v", "error", "-y", "-framerate", str(rate), "-i", os.path.join(src, "%08d.png"),
         "-vf", f"minterpolate=fps={FPS}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1", "-start_number", "0", os.path.join(dst, "%08d.png")])


def encode(frames, kind, left):
    w, h = SIZE[kind]
    mp4 = os.path.join(frames, "..", f"{kind}.mp4")
    crf = CRF[kind]
    cut = f"crop={w}:{h}:{left}:0," if left else ""
    while True:
        run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", os.path.join(frames, "%08d.png"),
             "-vf", f"{cut}scale={w}:{h}:flags=lanczos", "-c:v", "libx264", "-preset", "slow", "-tune", "film", "-crf", str(crf),
             "-g", str(FPS * 2), "-pix_fmt", "yuv420p", "-profile:v", "high", "-level", "4.1", "-movflags", "+faststart", "-an", mp4])
        mb = os.path.getsize(mp4) / 1048576
        log(kind, "crf", crf, round(mb, 1), "МБ")
        if mb <= MAX_MB[kind] or crf >= 30:
            return mp4, crf
        crf += 1


def peek(frames, kind, n, left):
    """Четыре кадра поменьше для проверки глазом (артефакт задачи): середины
    между исходными кадрами там, где движение быстрее всего — полёт и полка."""
    os.makedirs(PEEK, exist_ok=True)
    for k in (0.55, 0.7, 0.8, 0.9):
        i = round(k * (n - 1)) | 1
        im = Image.open(os.path.join(frames, f"{i:08d}.png")).convert("RGB")
        im = im.crop((left, 0, left + SIZE[kind][0], SIZE[kind][1]))
        im.thumbnail((640, 640))
        im.save(os.path.join(PEEK, f"{kind}-{i:04d}.jpg"), quality=82)


def main():
    os.makedirs(OUT, exist_ok=True)
    meta = {"fps": FPS, "made": {}, "bytes": {}}
    for kind in ("d", "m"):
        work = tempfile.mkdtemp()
        src, dst = os.path.join(work, "src"), os.path.join(work, "dst")
        os.makedirs(src)
        os.makedirs(dst)
        n0 = source(kind, src)
        rate = (n0 - 1) / ((721 - 1) / SRC_FPS)  # те же 30 секунд у обоих
        n = round((n0 - 1) * FPS / rate) + 1
        log(kind, "кадров", n0, "→", n)
        left = 0
        try:
            left = widen(src)
            by_rife(src, dst, n)
            how = "rife-v4.6"
        except Exception as e:  # noqa: BLE001 — запасной путь, причина в журнале
            log(kind, "RIFE не сработал:", e)
            shutil.rmtree(dst)
            os.makedirs(dst)
            by_ffmpeg(src, dst, rate)
            how = "minterpolate"
        frames = len([f for f in os.listdir(dst) if f.endswith(".png")])
        peek(dst, kind, frames, left)
        mp4, crf = encode(dst, kind, left)
        seal(open(mp4, "rb").read(), os.path.join(OUT, f"{kind}.bin"))
        meta["made"][kind] = {"how": how, "from": n0, "frames": frames, "crf": crf}
        meta["bytes"][kind] = os.path.getsize(os.path.join(OUT, f"{kind}.bin"))
        meta["dur"] = round(frames / FPS, 3)
        shutil.rmtree(work)
    json.dump(meta, open(os.path.join(HERE, "video.json"), "w"))
    log(meta)


main()
