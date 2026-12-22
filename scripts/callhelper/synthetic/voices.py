# Голоса для niches.json, без интернета и лимитов: python3 voices.py <папка звука> <папка голосов>.
# Голоса — открытые русские модели Piper (denis, dmitri, irina, ruslan: ru_<имя>.onnx и .json,
# huggingface.co/rhasspy/piper-voices). Пишет <ниша>-NN.pcm: 16 кГц, 16 бит, один канал.
# У каждой второй ниши клиент звучит как по телефонной линии: полоса 300-3400 Гц и лёгкий шум.
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

from piper import PiperVoice, SynthesisConfig

OUT, MODELS = sys.argv[1], sys.argv[2]
CLIENTS = [("irina", 0.95), ("dmitri", 0.9), ("ruslan", 1.0), ("irina", 0.85), ("ruslan", 0.9), ("dmitri", 1.0)]
PHONE = "highpass=f=300,lowpass=f=3400,aresample=8000,volume=0.8"

os.makedirs(OUT, exist_ok=True)
voices = {n: PiperVoice.load(os.path.join(MODELS, f"ru_{n}.onnx")) for n in ("denis", "dmitri", "irina", "ruslan")}
calls = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "niches.json"), encoding="utf8"))


def one(job):
    text, name, speed, phone, path = job
    if os.path.exists(path):
        return 0
    chunks = list(voices[name].synthesize(text, SynthesisConfig(length_scale=speed)))
    raw = b"".join(c.audio_int16_bytes for c in chunks)
    cmd = ["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(chunks[0].sample_rate), "-ac", "1", "-i", "-"]
    if phone:
        cmd += ["-filter_complex", f"[0]{PHONE}[a];anoisesrc=a=0.004:c=pink:r=8000[n];[a][n]amix=inputs=2:duration=first:normalize=0"]
    subprocess.run(cmd + ["-ac", "1", "-ar", "16000", "-f", "s16le", path], input=raw, check=True)
    return 1


jobs = []
for n, call in enumerate(calls):
    client, speed = CLIENTS[n % len(CLIENTS)]
    operator = "irina" if client != "irina" and n % 2 else "denis"
    for i, turn in enumerate(call["turns"]):
        who = turn[0]
        jobs.append((turn[1], operator if who == "o" else client, 0.9 if who == "o" else speed, who == "c" and n % 2 == 1, os.path.join(OUT, f"{call['niche']}-{i:02d}.pcm")))
with ThreadPoolExecutor(4) as pool:
    print("озвучено:", sum(pool.map(one, jobs)), "из", len(jobs))
