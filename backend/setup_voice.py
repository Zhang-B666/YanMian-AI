"""Install verified, optional offline SenseVoice resources on a new machine."""

import hashlib
from pathlib import Path
from tempfile import NamedTemporaryFile

import httpx


ROOT = Path(__file__).resolve().parent / "models" / "sensevoice"
REPO = "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17"
SOURCES = (
    f"https://modelscope.cn/models/WEAAEW/{REPO}/resolve/master/",
    f"https://huggingface.co/csukuangfj/{REPO}/resolve/main/",
)
FILES = {
    "tokens.txt": (315894, "f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc"),
    "model.int8.onnx": (239233841, "c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51"),
}


def valid(path, size, checksum):
    if not path.exists() or path.stat().st_size != size:
        return False
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest() == checksum


def install(name, size, checksum):
    dest = ROOT / name
    if valid(dest, size, checksum):
        print(f"Verified {name}")
        return
    for prefix in SOURCES:
        print(f"Downloading {prefix}{name}", flush=True)
        with NamedTemporaryFile(dir=ROOT, delete=False) as f:
            temp = Path(f.name)
        try:
            with httpx.stream("GET", prefix + name, follow_redirects=True, timeout=60) as r:
                r.raise_for_status()
                with temp.open("wb") as stream:
                    for chunk in r.iter_bytes(1024 * 256):
                        if stream.tell() + len(chunk) > size:
                            raise ValueError("unexpected file size")
                        stream.write(chunk)
            if not valid(temp, size, checksum):
                raise ValueError("checksum mismatch")
            temp.replace(dest)
            print(f"Installed {name}")
            return
        except (httpx.HTTPError, ValueError) as exc:
            print(f"Download failed ({type(exc).__name__})")
        finally:
            temp.unlink(missing_ok=True)
    raise SystemExit(f"Could not verify {name}. Please check your connection and retry.")


if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    for filename, meta in FILES.items():
        install(filename, *meta)
