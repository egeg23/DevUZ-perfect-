"""Свет в окне аэропорта вспыхивал за один кадр (462 → 463). Разгорается за 28 кадров.
Карта света = размытое отношение кадра 463 к 462; кадры до скачка получают её по нарастающей.

python light.py <кадры, 480 шт.> <куда сложить исправленные> [кадр скачка]
"""
import os, sys, numpy as np
from PIL import Image
src, out = sys.argv[1:3]; J = int(sys.argv[3]) if len(sys.argv) > 3 else 463; LEN = 28
os.makedirs(out, exist_ok=True)
load = lambda i: Image.open(f"{src}/{i:04d}.jpg").convert("RGB")
def soft(i):
    im = load(i); w, h = im.size; k = 24
    return np.asarray(im.convert("L").resize((w // k, h // k), Image.BOX)).astype(np.float32) + 8
g = np.clip(soft(J) / soft(J - 1), .9, 1.8)  # по яркости: по каналам пол розовел
for i in range(J - LEN, J):
    im = load(i); t = (i - (J - LEN) + 1) / (LEN + 1); s = t * t * (3 - 2 * t)
    m = np.asarray(Image.fromarray(g ** s).resize(im.size, Image.BICUBIC))[..., None]
    Image.fromarray(np.clip(np.asarray(im).astype(np.float32) * m, 0, 255).astype(np.uint8)).save(f"{out}/{i:04d}.jpg", quality=95, subsampling=0)
