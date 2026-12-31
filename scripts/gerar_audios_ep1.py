import asyncio
from pathlib import Path
import edge_tts

OUT_DIR = Path("public/assets/ep1/audio")
OUT_DIR.mkdir(parents=True, exist_ok=True)

CLIPS = [
    {
        "file": "ep1_call_marcos.mp3",
        "voice": "pt-BR-AntonioNeural",
        "rate": "+8%",
        "pitch": "+2Hz",
        "text": (
            "Oi, finalmente... Não fala alto. Eu subi pra ver um barulho de batida, "
            "mas a luz do quarto andar caiu do nada e tem alguém aqui no corredor. "
            "A porta corta-fogo travou por fora e eu larguei o rádio lá embaixo na pressa. "
            "Tô atrás do balcão de serviço... se eu acender a lanterna ou subir o brilho da tela, "
            "a luz me entrega. Te mandei uma foto no escuro do painel elétrico que tirei de raspão. "
            "Passa o realce de luz aí e pega o código da trava manual pra mim. "
            "Vai rápido... ele tá testando as portas."
        ),
    },
    {
        "file": "ep1_call_reject.mp3",
        "voice": "pt-BR-AntonioNeural",
        "rate": "+12%",
        "pitch": "+4Hz",
        "text": "Não desliga! Eu tô ouvindo passos aqui fora, só você consegue enxergar essa foto!",
    },
    {
        "file": "ep1_timeout_voz.mp3",
        "voice": "pt-BR-AntonioNeural",
        "rate": "-12%",
        "pitch": "-16Hz",
        "text": "Você atrasou três minutos, Marcos.",
    },
]


async def main():
    for clip in CLIPS:
        out_path = OUT_DIR / clip["file"]
        communicate = edge_tts.Communicate(
            text=clip["text"],
            voice=clip["voice"],
            rate=clip["rate"],
            pitch=clip["pitch"],
        )
        await communicate.save(str(out_path))
        print(f"Gerado: {out_path}")


if __name__ == "__main__":
    asyncio.run(main())