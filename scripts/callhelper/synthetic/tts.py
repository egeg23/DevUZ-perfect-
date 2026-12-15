import sys, asyncio, certifi
certifi.where = lambda: "/root/.ccr/ca-bundle.crt"
import edge_tts
async def main(voice, text, out):
    await edge_tts.Communicate(text, voice).save(out)
asyncio.run(main(sys.argv[1], sys.argv[2], sys.argv[3]))
