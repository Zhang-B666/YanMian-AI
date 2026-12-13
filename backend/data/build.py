"""Rebuild from the three public snapshots listed in sources.json. Run at repo root."""

import json
import re
from collections import defaultdict
from pathlib import Path

import pymupdf
import xlrd
from pypinyin import lazy_pinyin

ROOT = Path(__file__).parent
SRC = Path("output/sources")
C9 = set(
    "北京大学 清华大学 哈尔滨工业大学 复旦大学 上海交通大学 南京大学 浙江大学 中国科学技术大学 西安交通大学".split()
)
P985 = set(
    "北京大学 中国人民大学 清华大学 北京航空航天大学 北京理工大学 中国农业大学 北京师范大学 中央民族大学 南开大学 天津大学 大连理工大学 东北大学 吉林大学 哈尔滨工业大学 复旦大学 同济大学 上海交通大学 华东师范大学 南京大学 东南大学 浙江大学 中国科学技术大学 厦门大学 山东大学 中国海洋大学 武汉大学 华中科技大学 湖南大学 中南大学 国防科技大学 中山大学 华南理工大学 四川大学 电子科技大学 重庆大学 西安交通大学 西北工业大学 西北农林科技大学 兰州大学".split()
)
# Institutions in the 2022 discipline list outside the former Project 211.
NEW = set(
    "北京协和医学院 首都师范大学 外交学院 中国人民公安大学 中国音乐学院 中央美术学院 中央戏剧学院 天津工业大学 天津中医药大学 山西大学 上海海洋大学 上海中医药大学 上海体育大学 上海音乐学院 南京邮电大学 南京林业大学 南京信息工程大学 南京医科大学 南京中医药大学 中国美术学院 河南大学 湘潭大学 华南农业大学 广州医科大学 广州中医药大学 西南石油大学 成都理工大学 成都中医药大学 宁波大学 南方科技大学 上海科技大学 中国科学院大学".split()
)
GRADES = "A+ A A- B+ B B- C+ C C-".split()
EXTRA = {
    "国防科技大学": ("长沙市", "湖南省", "中央军委"),
    "海军军医大学": ("上海市", "上海市", "海军"),
    "空军军医大学": ("西安市", "陕西省", "空军"),
}
RENAME = {
    "上海体育学院": "上海体育大学",
    "第二军医大学": "海军军医大学",
    "第四军医大学": "空军军医大学",
    "国防科学技术大学": "国防科技大学",
    "中国地质大学": "中国地质大学（武汉）",
}


def load():
    schools = {}
    sheet = xlrd.open_workbook(str(SRC / "uni.xls")).sheet_by_index(0)
    for i in range(3, sheet.nrows):
        idx, name, code, org, city, level, _ = sheet.row_values(i)
        if not name:
            province = idx.split("（")[0].strip()
        elif level == "本科":
            schools[str(int(code))[-5:]] = (name, city, province, org)

    disciplines = {}
    for line in (SRC / "moe.txt").read_text("utf8").splitlines()[3:]:
        if "：" in line:
            key, part = line.split("：", 1)
            key = RENAME.get(key, key)
            disciplines[key] = part
        else:
            disciplines[key] += line
    grades = defaultdict(list)
    unknown = set()
    for p in pymupdf.open(SRC / "4.pdf"):
        lines = p.get_text().splitlines()
        subject = next(line.split()[-1] for line in lines if "一级学科代码" in line)
        for i, line in enumerate(lines):
            match = re.match(r"^(\d{5}) (.+)", line)
            if not match:
                continue
            code, title = match.groups()
            if lines[i + 1] in GRADES:
                grade = lines[i + 1]
            name = RENAME.get(title, title)
            if code in schools:
                current = schools[code][0]
                if current != name:
                    print("Historical name:", name, "->", current)
                name = current
            if name not in EXTRA and name not in (s[0] for s in schools.values()):
                unknown.add(name)
                continue
            grades[name].append((GRADES.index(grade), subject))
    print("Not linked:", sorted(unknown))
    records = {s[0]: s[1:] for s in schools.values()} | EXTRA
    print("Unmatched double first-class:", set(disciplines) - records.keys())
    assert len(disciplines) == 147 and len(P985) == 39 and NEW <= disciplines.keys()
    result = []
    for name in dict.fromkeys([*disciplines, *sorted(grades)]):
        if name not in records:
            continue
        city, province, org = records[name]
        grade = sorted(grades[name])
        sy = disciplines.get(name, "")
        strong = [] if not sy or "自主确定" in sy else sy.split("、")
        top = [s for rank, s in grade if rank <= max(2, grade[0][0])]
        tags = []
        if name in C9:
            tags += ["C9"]
        if name in P985:
            tags += ["985"]
        if name in disciplines:
            if name not in NEW:
                tags += ["211"]
            tags += ["双一流"]
        spell = lazy_pinyin(name.replace("重庆", "崇庆"))
        result.append(
            dict(
                name=name,
                city=city,
                province=province,
                authority=org,
                tags=tags,
                disciplines=strong,
                featured=top,
                search=["".join(spell), "".join(x[0] for x in spell)],
            )
        )
    return result


if __name__ == "__main__":
    rows = load()
    print(
        len(rows),
        {t: sum(t in s["tags"] for s in rows) for t in ["985", "211", "双一流"]},
    )
    (ROOT / "schools.json").write_text(
        json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf8"
    )
