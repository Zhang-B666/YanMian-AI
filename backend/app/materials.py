import re
from typing import Literal

import pymupdf
from pydantic import BaseModel, Field

Source = Literal[
    "简历",
    "论文",
    "成绩单",
    "个人陈述",
    "研究计划",
    "项目经历",
    "竞赛获奖",
    "实习经历",
    "其他材料",
]
HEAD = re.compile(
    r"^(教育背景|教育经历|本科经历|科研经历|科研项目|科研成果|项目经历|实习经历|竞赛经历|竞赛项目|论文发表|学术成果|获奖情况|专业技能|个人简介|研究方向|摘要|引言|结论|[Aa]bstract|[Pp]rojects|[Ee]ducation|[Rr]esearch [Ee]xperience)"
)
PHONE = re.compile(r"(?<!\d)(?:\+?86[- ]?)?1[3-9]\d[- ]?\d{4}[- ]?\d{4}(?!\d)")


def mask(t):
    t = re.sub(r"(?<!\d)\d{17}[\dXx](?!\d)", "[ID_CARD]", t)
    t = re.sub(r"[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}", "[EMAIL]", t, flags=re.ASCII)
    return PHONE.sub("[PHONE]", t).replace("\x00", "").strip()


class Chunk(BaseModel):
    source: Source
    page: int = Field(1, ge=1, le=60)
    title: str = Field(max_length=60)
    content: str = Field(min_length=1, max_length=400)


def split(text, source, page=1):
    parts = []
    title = source
    buf = ""

    def flush():
        nonlocal buf
        while buf:
            end = len(buf)
            if end > 350:
                end = max(buf.rfind(c, 160, 350) for c in "\n。；.， ") + 1 or 320
            parts.append(
                dict(title=title, page=page, content=buf[:end].strip(), source=source)
            )
            buf = buf[end:].strip()

    for line in mask(text).splitlines():
        line = line.strip()
        match = HEAD.match(line)
        if (
            match
            or (not line and len(buf) >= 100)
            or (len(buf) >= 100 and len(buf) + len(line) > 349)
        ):
            flush()
        if match:
            title = match[0]
        if line:
            buf = (buf + "\n" + line).strip()
    flush()
    return parts


def ordered(blocks, width):
    # A full-width caption ends one two-column region and starts another.
    # Group words with nearly equal baselines so that table cells stay in a row.
    def columns(group):
        left = [b for b in group if b[2] <= width * 0.52]
        right = [b for b in group if b[2] > width * 0.52]
        if (
            left
            and right
            and (
                len({round(b[0]) for b in group}) == 2
                or (
                    max(len(b[4]) for b in left) > 24
                    and max(len(b[4]) for b in right) > 24
                )
            )
        ):
            return left + right
        return group

    result = []
    region = []
    rows = []
    for line in sorted(blocks, key=lambda b: b[1]):
        if not rows or line[1] - rows[-1][0][1] > 2:
            rows.append([])
        rows[-1].append(line)
    for row in rows:
        row.sort(key=lambda b: b[0])
        if any(b[0] < width * 0.48 and b[2] > width * 0.52 for b in row):
            result.extend(columns(region))
            result.extend(row)
            region = []
        else:
            region.extend(row)
    return result + columns(region)


def pdf(data, source):
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        if doc.needs_pass or len(doc) > 60:
            raise ValueError()
        out = []
        for page in doc:
            w, h = page.rect.width, page.rect.height
            # At equal heights MuPDF may merge two columns into one block.
            # Preserve line geometry before deciding which blocks span the gutter.
            blocks = []
            layout = page.get_text(
                "dict", flags=pymupdf.TEXTFLAGS_DICT & ~pymupdf.TEXT_PRESERVE_IMAGES
            )
            for block in layout["blocks"]:
                if block["type"] != 0:
                    continue
                for line in block["lines"]:
                    x0, y0, x1, y1 = line["bbox"]
                    text = "".join(span["text"] for span in line["spans"]).strip()
                    if text and y0 >= 0.05 * h and y1 <= 0.95 * h:
                        blocks.append((x0, y0, x1, y1, text))
            out.extend(
                split(
                    "\n".join(b[4].strip() for b in ordered(blocks, w)),
                    source,
                    page.number + 1,
                )
            )
            if len(out) > 1000:
                raise ValueError()
        return out
