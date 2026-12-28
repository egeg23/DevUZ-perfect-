"""Картинки макета «AIДВОКАТ» и шифр сцены.

python media.py stills <папка картинок с сайта> <фото автора> <dial16.png> <dial12.png> <dawn.mp4>
SCENE_KEY=<64 hex> python media.py seq <кадры d> <кадры m>      # пролёт: watch.py → seq/
SCENE_KEY=<64 hex> python media.py seal <dawn.mp4> <голос mp3>  # рассвет и голос шифром

Кадры проекта взяты с aidvocat.ru как есть (412×307), лица не трогаем: только
раскадровка подрезана по кадру, чтобы убрать подписи и значок их интерфейса.
"""
import io, json, os, subprocess, sys, tempfile
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); PUB = os.path.join(HERE, "../../../public/protos/aidvocat"); os.makedirs(PUB, exist_ok=True)
FPS = 24

def seal(data, path):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    key = bytes.fromhex(os.environ["SCENE_KEY"]); assert len(key) == 32
    os.makedirs(os.path.dirname(path), exist_ok=True); n = os.urandom(12); open(path, "wb").write(n + AESGCM(key).encrypt(n, data, None))
def webp(im, q): b = io.BytesIO(); im.save(b, "WEBP", quality=q, method=6); return b.getvalue()

cmd = sys.argv[1]
if cmd == "stills":
    src, author, d16, d12, dawn = sys.argv[2:7]
    for i in range(12): Image.open(os.path.join(src, f"{30 + i:03d}.jpeg")).convert("RGB").save(f"{PUB}/f{i + 1:02d}.webp", quality=90, method=6)
    for i in range(8):
        im = Image.open(os.path.join(src, f"{42 + i:03d}.jpeg")).convert("RGB"); im.crop((76, 29, 307, 147)).save(f"{PUB}/s{i + 1}.webp", quality=92, method=6)
    Image.open(author).convert("RGB").save(f"{PUB}/author.webp", quality=88, method=6)
    for n, p in (("dial16", d16), ("dial12", d12)): Image.open(p).resize((1100, 1100), Image.LANCZOS).save(f"{PUB}/{n}.webp", quality=88, method=6)
    t = tempfile.mkdtemp()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-sseof", "-0.1", "-i", dawn, "-frames:v", "1", f"{t}/z.png"], check=True)
    z = Image.open(f"{t}/z.png").convert("RGB"); z.resize((1920, 1080), Image.LANCZOS).save(f"{PUB}/dawn-16.webp", quality=82, method=6)
    w = round(z.height * 9 / 16); x = (z.width - w) // 2; z.crop((x, 0, x + w, z.height)).resize((720, 1280), Image.LANCZOS).save(f"{PUB}/dawn-9.webp", quality=80, method=6)
elif cmd == "places":
    # Места глав и последний кадр пролёта под фразой: python media.py places <папка: court/out.png, ...> <последний кадр d> <последний кадр m>
    def both(im, name, q=78):
        im.resize((1600, 900), Image.LANCZOS).save(f"{PUB}/{name}-16.webp", quality=q, method=6)
        if name in ("pl-office", "pl-home"): im = im.crop((0, round(im.height * .22), im.width, im.height))   # лампа под барабаном глав мешала цифрам
        w = round(im.height * 9 / 16); x = round((im.width - w) * CX.get(name, .5)); im.crop((x, 0, x + w, im.height)).resize((720, 1280), Image.LANCZOS).save(f"{PUB}/{name}-9.webp", quality=q - 4, method=6)
    CX = {"pl-city": .04, "pl-court": .12, "pl-flat": .06, "pl-home": .12, "pl-park": .06, "pl-ward": .04}   # у этих мест предмет слева
    for n in sorted(os.listdir(sys.argv[2])):
        f = os.path.join(sys.argv[2], n, "out.png")
        if os.path.exists(f): both(Image.open(f).convert("RGB"), "pl-" + n)
    Image.open(sys.argv[3]).convert("RGB").resize((1280, 720), Image.LANCZOS).save(f"{PUB}/air-16.webp", quality=88, method=6)
    Image.open(sys.argv[4]).convert("RGB").resize((720, 1280), Image.LANCZOS).save(f"{PUB}/air-9.webp", quality=86, method=6)
elif cmd == "seq":
    out = {}
    for k, folder, size, q in (("d", sys.argv[2], (1280, 720), 70), ("m", sys.argv[3], (720, 1280), 60)):
        fs = sorted(f for f in os.listdir(folder) if f.endswith(".jpg")); out[k] = [os.path.join(folder, f) for f in fs]
        d = f"{PUB}/seq/{k}"; os.makedirs(d, exist_ok=True)
        for f in os.listdir(d): os.remove(os.path.join(d, f))
        pick = out[k][::2] if len(fs) > 600 else out[k]
        if pick[-1] != out[k][-1]: pick.append(out[k][-1])
        for i, f in enumerate(pick): seal(webp(Image.open(f).convert("RGB").resize(size, Image.LANCZOS), q), f"{d}/f{i:03d}.bin")
        out[k + "n"] = len(pick); Image.open(pick[0]).convert("RGB").resize(size, Image.LANCZOS).save(f"{PUB}/poster-{'16' if k == 'd' else '9'}.webp", quality=86, method=6)
    assert out["dn"] == out["mn"], (out["dn"], out["mn"])
    t = tempfile.mkdtemp()
    for i, f in enumerate(out["m"]): os.symlink(os.path.abspath(f), f"{t}/{i:05d}.jpg")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", f"{t}/%05d.jpg", "-vf", "scale=720:1280:flags=lanczos", "-c:v", "libx264", "-preset", "slow", "-tune", "film", "-crf", "28", "-g", "3", "-keyint_min", "1", "-bf", "0", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart", "-an", f"{t}/m.mp4"], check=True)
    seal(open(f"{t}/m.mp4", "rb").read(), f"{PUB}/seq/m.bin"); json.dump({"n": out["dn"], "vn": len(out["m"]), "fps": FPS}, open(os.path.join(HERE, "scene.json"), "w")); print(out["dn"], len(out["m"]), os.path.getsize(f"{t}/m.mp4") // 1024, "КБ")
elif cmd == "seal":
    t = tempfile.mkdtemp()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", sys.argv[2], "-vf", "scale=1600:-2", "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", f"{t}/d.mp4"], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", sys.argv[3], "-ac", "1", "-c:a", "libmp3lame", "-b:a", "64k", "-map_metadata", "-1", f"{t}/v.mp3"], check=True)
    seal(open(f"{t}/d.mp4", "rb").read(), f"{PUB}/dawn.bin"); seal(open(f"{t}/v.mp3", "rb").read(), f"{PUB}/voice.bin"); print([os.path.getsize(f"{t}/{x}") // 1024 for x in ("d.mp4", "v.mp3")], "КБ")
