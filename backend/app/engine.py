from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from .materials import Chunk


class Target(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    minutes: Literal["15", "25"] = "15"
    school: str = Field(min_length=2, max_length=80)
    major: str = Field(min_length=1, max_length=80)
    kind: Literal["夏令营", "预推免", "九推"]
    advisor: str = Field("", max_length=600)
    weakness: str = Field("", max_length=600)
    persona: Literal["温和启发", "学术严谨", "高压挑刺"]


class Prep(BaseModel):
    target: Target
    chunks: list[Chunk] = Field(min_length=1, max_length=60)


class Audit(BaseModel):
    chunk_id: str
    is_high_risk: bool
    priority_score: int = Field(ge=1, le=10)
    suspicious_reason: str
    aspect: Literal["背景", "问题", "方法", "实验", "边界"] = "问题"
    suggested_l1: str
    suggested_l2: str
    suggested_l3: str


class Check(BaseModel):
    chunk_audits: list[Audit]
    basics_topics: list[str] = Field(min_length=2, max_length=3)


class Critique(BaseModel):
    quality: Literal["solid", "vague", "bluffing", "honest_limit"]
    bluff_detected: bool
    evidence_gap: str
    critique_note: str
    followup_chunk_id: str = ""
    next_focus: Literal["主审", "理论", "实验", "评审"] = "主审"
    retry_feedback: str


class RetryCritique(Critique):
    criterion_met: bool


class Scores(BaseModel):
    academic_foundation: int = Field(ge=0, le=100)
    research_depth: int = Field(ge=0, le=100)
    academic_honesty: int = Field(ge=0, le=100)
    pressure_resilience: int = Field(ge=0, le=100)
    overall_score: int = Field(ge=0, le=100)


class Diagnosis(BaseModel):
    turn_index: int
    tag: Literal["red", "green", "neutral"]
    topic: str = ""
    assessment: str = ""
    checkpoints: list[str] = Field(default_factory=list, max_length=4)
    short_verdict: str
    original_answer_excerpt: str
    star_l_rewrite: str = Field(min_length=1)


class Fix(BaseModel):
    chunk_id: str
    issue: str
    rewrite_suggestion: str


class Drill(BaseModel):
    turn_index: int = Field(ge=1)
    task: str = Field(min_length=1)
    criterion: str = Field(min_length=1)


class Report(BaseModel):
    practice_plan: list[Drill] = Field(default_factory=list, max_length=3)
    scores: Scores
    material_summary: str = ""
    advisor_truth_summary: str
    turn_diagnostics: list[Diagnosis]
    resume_fixes: list[Fix]


EXAMINER = "陈教授"
FOCUSES = ("科研主审", "专业理论", "学术英语", "实验方法", "论文评审")


def opening():
    return "同学你好，请进行一个简短的自我介绍。"


def initial():
    return dict(
        phase=1,
        count=1,
        role=EXAMINER,
        focus=FOCUSES[0],
        layer=0,
        anchor=None,
        visited=[],
        topic_turns=0,
        honest=0,
        bluff=0,
        action="OPEN",
    )


def budget(target):
    return 1500 if target.get("minutes") == "25" else 900


def expired(start, now, target=None):
    return bool(start and now - start >= budget(target or {}) + 50)


def decide(prev, c, chunks, basics, elapsed, total, target=None):
    target = target or {}
    duration = budget(target)
    s = prev.copy()
    q = "bluffing" if c["bluff_detected"] else c["quality"]
    s["honest"] += int(q == "honest_limit")
    s["bluff"] += int(q == "bluffing")
    p, n = s["phase"], s["count"]
    projects = [
        x
        for x in chunks
        if x.get("project", True)
        and x.get("aspect") != "背景"
        and x["source"] != "成绩单"
    ]
    pool = projects or [x for x in chunks if x["source"] != "成绩单"] or chunks

    def pick(aspects=(), skip=()):
        choices = [x for x in pool if x["id"] not in skip] or pool
        return max(
            choices,
            key=lambda x: (
                x.get("aspect") in aspects,
                x["priority"],
                x["risk"],
                x["source"] == "论文",
            ),
        )["id"]

    first = pick(("问题", "方法"))
    proposed = {"主审": 0, "理论": 1, "实验": 3, "评审": 4}.get(c.get("next_focus"))

    def move(phase, action, instruction, anchor=None, layer=0, role=0):
        s.update(
            phase=phase,
            count=n + 1 if phase == prev["phase"] else 1,
            role=EXAMINER,
            focus=FOCUSES[role],
            layer=layer,
            anchor=anchor,
            action=action,
        )
        return s, instruction

    if elapsed >= duration + 50 or total >= 18:
        return move(5, "END", "")
    if p == 5:
        return move(
            5,
            "CLOSE",
            "针对最后回答给一句具体建议，自然宣布模拟面试结束。禁止再提问或给录取判断。",
        )
    if elapsed >= duration - 120 or total >= 17:
        p = 5
    if p == 1 and n == 1:
        selected = next(
            (x for x in chunks if x["id"] == c.get("followup_chunk_id")), None
        )
        if selected is None:
            selected = max(
                chunks,
                key=lambda x: (
                    x["source"] != "论文",
                    x.get("aspect") != "背景",
                    x["priority"],
                ),
            )
        return move(
            1,
            "HOOK",
            "先承接刚才自我介绍中的具体内容，联系所选材料里的一个事实，自然提出一个问题。课程、实习、阅读、自学和兴趣都可作为起点。若介绍过短或两者无直接关联，先就材料里的一个具体细节请考生确认或举例。不要强行关联，不追问未提及的项目、论文或实验。",
            selected["id"],
            role=proposed or 0,
        )
    if p == 1 or (p == 2 and n == 1):
        return move(
            2,
            "BASICS",
            basics[int(p == 2)],
            first if p == 1 else pick(("实验", "方法")),
            role=1,
        )
    if p == 2:
        return move(
            3,
            "ENGLISH",
            "用英文请对方解释前面谈到的一项知识、方法或现象，沿用已确认的背景。",
            first,
            role=2,
        )
    if p == 3 and n == 1 and q != "solid":
        return move(
            3,
            "EASY",
            "用简明英文缩小到刚才未解释的一个技术细节，保留原有专业要求。",
            first,
            role=2,
        )

    # The interviewer follows three research threads. A weak answer gets a repair question
    # without spending the next method or validity slot.
    depth = 9 if target.get("persona") == "高压挑刺" or duration > 900 else 8
    if p == 3 or (p == 4 and n < min(10, depth + s.get("extra", 0))):
        role = proposed if proposed is not None else (3 if n % 2 else 1)
        if p == 4:
            if q in ("vague", "bluffing") and s["action"] not in (
                "PROBE_DEEPER_SAME_LAYER",
                "CHALLENGE_BLUFF",
            ):
                s["extra"] = min(2, s.get("extra", 0) + 1)
                return move(
                    4,
                    "CHALLENGE_BLUFF" if q == "bluffing" else "PROBE_DEEPER_SAME_LAYER",
                    "沿用上一题的设定，针对原回答中缺失的证据或矛盾追问一个可核验步骤，换用小例子或反例。",
                    s["anchor"],
                    s["layer"],
                    role,
                )
            if s["layer"] < 3 and q != "honest_limit":
                layer = s["layer"] + 1
                s["topic_turns"] += 1
                return move(
                    4,
                    "ADVANCE_LAYER",
                    "引入竞争方法或控制变量，要求说明如何区分两种机制并预测可观察差异。"
                    if layer == 2
                    else "改变前提或输入分布，考查结论何时失效、如何证伪或补救。",
                    s["anchor"],
                    layer,
                    role,
                )
        stage = len(s["visited"])
        aspects = [("方法",), ("实验",), ("边界", "问题")][min(stage, 2)]
        key = pick(aspects, s["visited"])
        if p == 3:
            role = 3
        elif stage == 1:
            role = 4
        s.update(visited=s["visited"] + [key], topic_turns=1)
        return move(
            4,
            "NEW_TOPIC",
            [
                "请考生还原核心方法的输入、中间步骤和输出，追问一个决定结果的技术选择。",
                "核查实验、推导或论据的可复核性，给出现有结果的一种竞争解释，让考生设计区分办法。",
                "从外部有效性、迁移或反例切入，要求说明已知结论的适用条件和验证方式。",
            ][min(stage, 2)],
            key,
            1,
            role,
        )

    return move(
        5,
        "PLAN",
        "从此前未解决的学术分歧出发，要求提出读研后的一个可证伪假设和最小验证方案。自然提问，不评价录取。",
        first,
    )
