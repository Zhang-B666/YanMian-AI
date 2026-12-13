"""Install the local bilingual examiner voice and prepare the public opening phrase."""

from pathlib import Path
import tarfile
from tempfile import TemporaryDirectory
import httpx

from app import voice
from setup_voice import valid

NAME = "kokoro-multi-lang-v1_1"
SIZE = 364855331
SHA = "b78e1ac42b852e839cceaafbe88f66806bf5860992d1d7b9a3f2ad1198427aed"
URL = (
    f"https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/{NAME}.tar.bz2"
)
FILES = {
    "LICENSE",
    "model.onnx",
    "tokens.txt",
    "voices.bin",
    "lexicon-us-en.txt",
    "lexicon-zh.txt",
    "number-zh.fst",
}


def install():
    dest = voice.voice_dir
    dest.mkdir(parents=True, exist_ok=True)
    if not all((dest / f).is_file() for f in FILES):
        with TemporaryDirectory(dir=dest.parent) as temp:
            archive = Path(temp) / "model.tar.bz2"
            with httpx.stream(
                "GET", URL, follow_redirects=True, timeout=90
            ) as response:
                response.raise_for_status()
                with archive.open("wb") as out:
                    for chunk in response.iter_bytes(262144):
                        if out.tell() + len(chunk) > SIZE:
                            raise ValueError("Unexpected model size")
                        out.write(chunk)
            if not valid(archive, SIZE, SHA):
                raise ValueError("Voice pack checksum mismatch")
            with tarfile.open(archive, "r:bz2") as bundle:
                for member in bundle:
                    if member.isfile() and member.name in {
                        f"{NAME}/{f}" for f in FILES
                    }:
                        bundle.extract(member, temp, filter="data")
            for name in FILES:
                (Path(temp) / NAME / name).replace(dest / name)
    greeting = voice.neural_audio(voice.opening())
    (dest / f"intro-{voice.speaker_id}.wav").write_bytes(greeting)
    print("Local examiner voice ready.")


if __name__ == "__main__":
    install()
