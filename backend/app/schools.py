"""School facts are imported separately from program-specific notices and simulation rules."""

import json
import re
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data"
sources = json.loads((DATA / "sources.json").read_text("utf8"))
rows = json.loads((DATA / "schools.json").read_text("utf8"))
aliases = """
北京大学 北大 PKU
清华大学 清华 THU
复旦大学 复旦 FDU
上海交通大学 上海交大 上交大 上交 SJTU
浙江大学 浙大 ZJU
南京大学 南大 NJU
中国科学技术大学 中科大 中国科大 USTC
西安交通大学 西交 西交大 西安交大 XJTU
哈尔滨工业大学 哈工大 HIT
北京航空航天大学 北航 BUAA
中国科学院大学 国科大 中科院大学 UCAS
北京理工大学 北理工 北理 BIT
武汉大学 武大 WHU
中国人民大学 人大 中国人大 RUC
同济大学 同济 TONGJI
华中科技大学 华科 华科大 华中大 HUST
中山大学 中大 SYSU
四川大学 川大 SCU
北京师范大学 北师大 BNU
北京邮电大学 北邮 BUPT
北京交通大学 北交大 北交 BJTU
北京科技大学 北科大 USTB
北京工业大学 北工大 BJUT
中国农业大学 中农 中国农大 CAU
东南大学 东大 SEU
厦门大学 厦大 XMU
天津大学 天大 TJU
南开大学 南开 NKU
吉林大学 吉大 JLU
山东大学 山大 SDU
南方科技大学 南科大 SUSTECH
上海科技大学 上科大 SHANGHAITECH
电子科技大学 成电 电子科大 UESTC
西安电子科技大学 西电 XIDIAN
西北工业大学 西工大 NWPU
大连理工大学 大工 大连理工 DUT
华南理工大学 华工 华南理工 SCUT
华东师范大学 华东师大 华师大 ECNU
华中师范大学 华中师大 华师 CCNU
东北大学 东大 NEU
中南大学 中南 CSU
重庆大学 重大 CQU
湖南大学 湖大 HNU
兰州大学 兰大 LZU
中国海洋大学 海大 中国海大 OUC
上海财经大学 上财 SUFE
中央财经大学 央财 中财 CUFE
西南财经大学 西财 SWUFE
对外经济贸易大学 对外经贸 贸大 UIBE
中国政法大学 法大 中政 CUPL
华东理工大学 华理 ECUST
南京航空航天大学 南航 NUAA
南京理工大学 南理工 NJUST
南京邮电大学 南邮 NJUPT
西北农林科技大学 西农 NWAFU
哈尔滨工程大学 哈工程 HEU
国防科技大学 国防科大 NUDT
苏州大学 苏大 SUDA
深圳大学 深大 SZU
广州大学 广大 GZHU
上海大学 上大 SHU
上海体育大学 上海体育学院 上体
北京协和医学院 协和 PUMC
中国地质大学（武汉） 地大 武汉地大 CUG
中国地质大学（北京） 地大 北京地大 CUGB
中国石油大学（北京） 中石大 CUP
中国石油大学（华东） 中石大 UPC
中国矿业大学 矿大 CUMT
中国矿业大学（北京） 矿大 CUMTB
"""
names = {
    name: rest for name, *rest in [x.split() for x in aliases.strip().splitlines()]
}
# Each notice describes only its named unit and intake.
notices = [
    (
        "北京大学",
        "校本部",
        ".+",
        2027,
        "须取得本科院校推免资格。选拔关注创新、实践和专业能力，具体要求以报考院系为准。",
        "https://amr.pku.edu.cn/docs/2026-11/12a2af6228fe4d40a90ba5216bb72c99.pdf",
    ),
    (
        "清华大学",
        "校级报名通知",
        ".+",
        2027,
        "要求取得推免资格，重视研究兴趣和创新能力。外校申请人需准备自述、外语证明、两封专家推荐信和含排名证明的成绩单等。",
        "https://yz.tsinghua.edu.cn/info/1008/3233.htm",
    ),
    (
        "武汉大学",
        "新闻与传播学院",
        "新闻|传播",
        2027,
        "综合面试涵盖英语听说、专业知识、读研动机与研究计划，直博申请另有英语要求。",
        "https://journal.whu.edu.cn/graduate/notice/20260918whfl",
    ),
    (
        "南京大学",
        "建筑与城市规划学院",
        "建筑|城乡规划|城市规划",
        2027,
        "不同建筑学方向的本科专业要求有差异，部分方向允许跨专业申请，城乡规划也可跨专业申请。",
        "https://arch.nju.edu.cn/rcpy/yjs/pyfa/20260803/i406983.html",
    ),
    (
        "中山大学",
        "计算机学院",
        "计算机|软件",
        2027,
        "申请材料包括英语水平证明。复试关注外语应用、专业知识和实践能力，硕士推免面试至少 20 分钟，本产品为缩时练习。",
        "https://cse.sysu.edu.cn/article/3587",
    ),
    (
        "浙江大学",
        "材料学院",
        "材料|高分子",
        2027,
        "需具备推免资格与扎实的专业基础，重视科研或实践创新能力，直博申请另有要求。",
        "https://mse.zju.edu.cn/2026/0909/c51673a3200251/page.htm",
    ),
    (
        "复旦大学",
        "实验动物中心 · 第二轮",
        "实验动物|动物学",
        2027,
        "审核成绩单、外语水平、科研与获奖证明、简历等材料，通过初审后参加线上面试。",
        "https://labanimal.fudan.edu.cn/17/ec/c26510a792556/page.htm",
    ),
    (
        "中国科学院大学",
        "计算机科学与技术学院",
        "计算机|人工智能|软件|数据科学",
        2026,
        "考查英语实际运用、专业知识、应用技能与培养潜力。",
        "https://scce.ucas.edu.cn/index.php/en/tzgg/3602-2026-3",
    ),
    (
        "上海交通大学",
        "生命科学技术学院",
        "生物|生命科学",
        2027,
        "个人自述可介绍学习科研经历、专长与研究计划，可结合演示文稿汇报。",
        "https://life.sjtu.edu.cn/En/Data/View/8875",
    ),
    (
        "华中师范大学",
        "计算机学院",
        "计算机|人工智能|软件",
        2026,
        "准备约三分钟个人展示，介绍学习科研与读研规划，另有专业提问与英语考核。",
        "https://cs.ccnu.edu.cn/info/1056/8186.htm",
    ),
    (
        "上海大学",
        "计算机工程与科学学院",
        "计算机|软件",
        2026,
        "考查专业综合能力和外语水平，专业面试占七成，外语占三成。",
        "https://cs.shu.edu.cn/info/1381/50331.htm",
    ),
    (
        "西安交通大学",
        "经济与金融学院",
        "经济|金融|经贸",
        2027,
        "面向理工、经济、管理类专业背景，要求相应英语水平证明。考查专业知识、科研潜力和英语表达。",
        "https://sef.xjtu.edu.cn/info/1423/33724.htm",
    ),
    (
        "北京航空航天大学",
        "计算机学院",
        "计算机|软件",
        2026,
        "综合考查专业背景、逻辑表达和对学科热点的理解。另含上机考核，本系统只模拟面试。",
        "https://scse.buaa.edu.cn/__local/F/FD/5F/0504D2E6F11E4B3BB7D259402E2_3BE369BE_636D1.pdf",
    ),
]
index = {}
for row in rows:
    name = row["name"]
    row["aliases"] = names.get(name, [])
    row["notices"] = [
        dict(unit=u, year=y, description=d, url=l)
        for n, u, _, y, d, l in notices
        if n == name
    ]
    index[name] = row


def resolve(school):
    if school in index:
        return index[school]
    exact = [
        row for row in rows if school.lower() in (a.lower() for a in row["aliases"])
    ]
    return exact[0] if len(exact) == 1 else None


domains = [
    (
        "计算机|机器学习|人工智能|软件|深度学习|视觉|大模型|自然语言|算法|人工智慧|^AI$|NLP|数据科学",
        "计算机科学与技术 软件工程 控制科学与工程 信息与通信工程 数学 统计学",
    ),
    (
        "经管|金融|经济|管理|会计|贸易",
        "应用经济学 理论经济学 工商管理 管理科学与工程 统计学",
    ),
    (
        "生物|农学|植物|作物|生态|遗传",
        "生物学 生态学 作物学 农业资源与环境 生物医学工程 林学",
    ),
    (
        "医学|临床|公共卫生|药学",
        "临床医学 基础医学 公共卫生与预防医学 生物医学工程 药学",
    ),
    (
        "通信|电子|芯片|电路|微电|自动化|机器人",
        "电子科学与技术 信息与通信工程 控制科学与工程 电气工程 机械工程",
    ),
    ("中文|文学|语言|新闻|传播", "中国语言文学 外国语言文学 新闻传播学"),
    ("法学|法律", "法学"),
    ("建筑|规划|土木", "建筑学 城乡规划学 土木工程"),
]


def enrich(target):
    row = resolve(target["school"])
    if not row:
        return dict(
            target,
            school_profile={
                "来源": "考生手填，未匹配。只依据报考方向与材料，不推断学校背景。"
            },
        )
    major = target["major"]
    related = [
        s
        for pattern, topics in domains
        if re.search(pattern, major, re.I)
        for s in topics.split()
    ]
    fields = list(dict.fromkeys(row["disciplines"] + row["featured"]))
    direct = [d for d in fields if d in major or (len(major) > 1 and major in d)]
    matched = list(dict.fromkeys(direct + [s for s in related if s in fields]))
    focus = next(
        (
            f"{y}年{u}：{d}"
            for n, u, r, y, d, _ in notices
            if n == row["name"] and re.search(r, major)
        ),
        None,
    )
    profile = {
        "所在地": row["city"],
        "主管部门": row["authority"],
        "建设或联盟背景": row["tags"],
        "学科参考": fields[:10],
        "与报考方向相关的学科": matched[:5],
        "相关院系公开考核示例": focus or "无匹配细则",
        "练习重点": "可从概念深入到前沿方法比较、反例和研究假设的可验证性"
        if matched and ("985" in row["tags"] or row["name"] == "中国科学院大学")
        else "结合匹配学科考查原理的应用、方法比较与局限"
        if matched
        else "以报考方向的基础和应用为主，不强行跨学科",
    }
    return dict(target, school=row["name"], school_profile=profile)
