"""Build a clean, versioned deployment tree. Never archive the working directory."""

import json
import re
import shutil
import tarfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
out = ROOT / "output" / "releases"
stage = out / datetime.now().strftime("ym-%Y%m%d%H%M%S")
stage.mkdir(parents=True, exist_ok=False)


def copy(path, changes=None):
    source = ROOT / path
    if (
        source.is_symlink()
        or not source.is_file()
        or not source.resolve().is_relative_to(ROOT)
    ):
        raise ValueError(path)
    dest = stage / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    if changes is None:
        shutil.copyfile(source, dest)
    else:
        data = source.read_text(encoding="utf-8")
        for old, new in changes.items():
            data = data.replace(old, new)
        dest.write_text(data, encoding="utf-8", newline="\n")


for f in [
    "hosted.py",
    "account.html",
    "requirements-lock.txt",
    "setup_examiner.py",
    "setup_voice.py",
    "data/schools.json",
    "data/sources.json",
]:
    copy("backend/" + f, {})
for f in (ROOT / "backend/app").glob("*.py"):
    copy(
        f.relative_to(ROOT),
        {
            "本机语音暂不可用，请检查语音包": "考官语音暂不可用，请先使用文字面试",
            "本机转写": "服务器转写",
            "num_threads=4": "num_threads=2",
            "num_threads=3": "num_threads=2",
        },
    )

with (stage / "backend/requirements-lock.txt").open("a", encoding="utf8", newline="\n") as deps:
    deps.write("\nJinja2==3.1.6\nMarkupSafe==3.0.4\n")

for f in [
    "package.json",
    "package-lock.json",
    "next.config.mjs",
    "tsconfig.json",
    "postcss.config.mjs",
]:
    copy("frontend/" + f, {})
pkg = stage / "frontend/package.json"
config = json.loads(pkg.read_text(encoding="utf8"))
config["scripts"] = {
    k: v for k, v in config["scripts"].items() if k in ("build", "start", "check")
}
assert config["scripts"]["build"] == "next build"
config["scripts"]["postbuild"] = "node generate-webp.cjs"
(stage / "frontend/generate-webp.cjs").write_text(
    """const sharp = require("sharp");
Promise.all(["campus", "examiner"].map(file =>
    sharp("public/" + file + ".png").webp({quality: 84}).toFile("public/" + file + ".webp")
)).catch(error => { console.error(error); process.exitCode = 1; });
""",
    encoding="utf8",
)
pkg.write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf8")
# API routing is owned by Caddy. Do not retain a second route to the local API.
(stage / "frontend/next.config.mjs").write_text(
    "export default { poweredByHeader: false, devIndicators: false, experimental: { cpus: 1 } };\n",
    encoding="utf8",
)
for f in (ROOT / "frontend/public").rglob("*"):
    if f.is_file() and f.suffix in (".svg", ".png", ".js", ".webp", ".jpg", ".woff2"):
        copy(f.relative_to(ROOT))
for f in (ROOT / "frontend/src").rglob("*"):
    if f.is_file() and f.suffix in (".ts", ".tsx", ".css", ".svg", ".json"):
        if "demo" in f.relative_to(ROOT).parts or f.name == "demo.json":
            continue
        copy(
            f.relative_to(ROOT),
            {
                "本机转写": "香港服务器转写",
                "本机服务": "网络连接",
                "记录保存在本机": "记录保存在香港服务器",
                "本机保存的材料": "服务器保存的材料",
                "文件在本机解析": "文件上传至香港服务器解析",
                'aria-label="个人面试记录"': 'aria-label="我的账号" title="我的账号与退出登录"',
                'location.assign("/history")': 'location.assign("/account")'
                if f.name == "ui.tsx"
                else 'location.assign("/history")',
                "if (!res.ok)\n": 'if (res.status === 401) window.location.replace("/login");\n  if (!res.ok)\n',
                "扫描件可上传重点页图片。": "扫描件请先识别文字，再粘贴到此处。",
                ",.png,.jpg,.jpeg": "",
                "XLSX、图片、TXT": "XLSX、TXT",
            },
        )
assert 'location.assign("/account")' in (stage / "frontend/src/ui.tsx").read_text(
    encoding="utf8"
)
assert not any(
    re.search(r"(\.env|\.db|\.pem|\.sqlite|/preview/|/demo/)", f.as_posix())
    for f in stage.rglob("*")
)
for f in (ROOT / "deploy").iterdir():
    if f.suffix in {".sh", ".service", ".timer", ".conf"}:
        copy(f.relative_to(ROOT), {})
archive = stage.with_suffix(".tar.gz")


def permissions(info):
    info.mode = 0o755 if info.isdir() else 0o644
    return info


with tarfile.open(archive, "w:gz") as tar:
    tar.add(stage, arcname=stage.name, filter=permissions)
print(archive)
