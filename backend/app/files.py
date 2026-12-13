import base64
import os
import re
import subprocess
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from defusedxml.ElementTree import fromstring

from .materials import pdf, split


def office(data, kind, source):
    with ZipFile(BytesIO(data)) as archive:
        if (
            len(archive.infolist()) > 3000
            or sum(item.file_size for item in archive.infolist()) > 80 * 1024**2
        ):
            raise ValueError()

        def read(path):
            if archive.getinfo(path).file_size > 10 * 1024**2:
                raise ValueError()
            return fromstring(archive.read(path))

        def txt(node):
            return "".join(t.text or "" for t in node.iterfind(".//{*}t"))

        if kind == ".docx":
            tree = read("word/document.xml")
            return split("\n".join(txt(p) for p in tree.iterfind(".//{*}p")), source)
        pattern = (
            r"ppt/slides/slide(\d+)\.xml"
            if kind == ".pptx"
            else r"xl/worksheets/sheet(\d+)\.xml"
        )
        entries = sorted(
            (int(m[1]), path)
            for path in archive.namelist()
            if (m := re.fullmatch(pattern, path))
        )
        if len(entries) > 60:
            raise ValueError()
        strings = (
            [txt(s) for s in read("xl/sharedStrings.xml")]
            if "xl/sharedStrings.xml" in archive.namelist()
            else []
        )
        parts = []
        for page, (_, path) in enumerate(entries, 1):
            tree = read(path)
            lines = []
            if kind == ".xlsx":
                for row in tree.iterfind(".//{*}row"):
                    if row.get("hidden") == "1":
                        continue
                    values = []
                    for c in row.iterfind("{*}c"):
                        value = c.findtext("{*}v") or txt(c)
                        values.append(
                            strings[int(value)] if c.get("t") == "s" else value
                        )
                    lines.append("  ".join(values))
            else:
                lines = [txt(p) for p in tree.iterfind(".//{*}p")]
            parts.extend(split("\n".join(lines), source, page))
        return parts


def parse_file(name, data, source):
    ext = Path(name).suffix.lower()
    if ext == ".pdf" and b"%PDF-" in data[:1024]:
        return pdf(data, source)
    if ext in (".docx", ".pptx", ".xlsx"):
        return office(data, ext, source)
    if ext in (".txt", ".md", ".csv"):
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = data.decode("gb18030")
        if len(text) > 100000:
            raise ValueError()
        return split(text, source)
    if ext in (".jpg", ".jpeg", ".png") and os.name == "nt":
        program = (
            Path(os.environ["SystemRoot"])
            / "System32/WindowsPowerShell/v1.0/powershell.exe"
        )
        proc = subprocess.run(
            [
                str(program),
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(Path(__file__).with_name("ocr.ps1")),
            ],
            input=base64.b64encode(data),
            capture_output=True,
            check=True,
            timeout=25,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        return split(proc.stdout.decode("utf-8-sig"), source)
    raise ValueError()
