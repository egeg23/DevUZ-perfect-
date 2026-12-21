import os, sys, asyncio

# Свой корневой сертификат (прокси песочницы) — только если задан явно: TTS_CA_BUNDLE=/путь/к/ca.crt.
ca = os.environ.get("TTS_CA_BUNDLE")
if ca:
    import certifi
    certifi.where = lambda: ca
import edge_tts


async def main(voice, text, out):
    await edge_tts.Communicate(text, voice).save(out)


asyncio.run(main(sys.argv[1], sys.argv[2], sys.argv[3]))
