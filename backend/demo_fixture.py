"""Build the interactive example by exercising the app against an isolated database."""

import json
import os
import time
from pathlib import Path
from unittest.mock import patch

os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
from app import agents
from app.db import db
from app.main import app
from fastapi.testclient import TestClient

TARGET = dict(
    school="复旦大学",
    major="自然语言处理",
    kind="预推免",
    persona="学术严谨",
    advisor="长文本理解与大语言模型推理",
    weakness="",
    minutes="15",
)
# Paraphrased public academic CV and paper. No interview response is attributed to the author.
MATERIALS = [
    (
        "简历",
        "本科履历 · 公开资料节选\n大连理工大学人工智能专业，曾在校内信息检索实验室从事研究。本科阶段以第一作者在 ACL 2026 主会发表长文，研究大语言模型对民事文本中争议焦点的利用。",
    ),
    (
        "论文",
        "FocalLaw 语料 · 表 1 与第 3 节\n覆盖六类案由的 1,000 个民事案件。将原始文本抽取为十个结构化字段，由模型初步抽取、人工复核。争议焦点、已认定事实与判决类别分开保存。",
    ),
    (
        "论文",
        "两种输入条件 · 第 5.1 至 5.4 节\n在原始案情上提供争议焦点，多数模型表现小幅改善。分开事实认定与后续推理任务后，直接提供焦点在部分任务上反而有害，模型容易复述主张，缺少证据判断。",
    ),
    (
        "论文",
        "FocalJudge · 算法 1\n逐个焦点整理双方主张与无争议事实，结合证据生成事实。后续按焦点评估事实对主张的支持关系，再汇总推理与三分类预测。",
    ),
    (
        "论文",
        "三分类实验 · 表 6\nClaude-3.5 的宏平均 F1 为 63.82，比基线高 11.30 分。准确率为 79.37%，比基线低 1.24 个百分点。表中未提供每类的混淆矩阵。",
    ),
]
PAGES = [1, 4, 6, 7, 8]
ASPECTS = ["背景", "边界", "问题", "方法", "实验"]
FIX = "我会做一个两因素实验。第一项是焦点是否与案件对应，第二项是使用逐焦点分解还是等预算的整案推理。四组都用同一批案件、同一模型和相同的推理预算。若只有正确焦点配合分解才提高少数类的 F1，才支持两者有交互作用；若打乱焦点效果不变，提升更可能来自分解或计算量。"
CLOSE = "先从固定预算的对照做起，注意把案件级的划分和评测口径写清楚。今天的模拟面试到这里，谢谢。"
# Topic, question, simulated answer, verdict, assessment, rubric, model answer or extension, next examiner.
ROWS = [
    (
        "自我介绍",
        "",
        "老师好，我的专业方向是自然语言处理，平时比较关注长文本推理。读这篇论文时，我想知道模型拿到争议焦点后，究竟会核验证据还是只复述双方观点。我用论文的三分类实验说明这个区别。",
        "切入具体研究问题",
        "从专业兴趣自然过渡到具体问题，给后面的追问留下了清晰的切入点。",
        "说清学习方向|用例子说明自己的兴趣",
        "可以保留对阅读兴趣的具体描述，再用一句话解释为什么想继续钻研这个方向。",
        "主审",
    ),
    (
        "研究假设",
        "你提到模型可能只是在复述双方观点。结合论文里对争议焦点的讨论，能举个例子说明为什么文本相似不代表模型判断对了事实吗？",
        "例如证据否定了某项主张，模型却照抄主张。词面重合度很高，支持方向却反了。我会单独标注证据与该主张的关系，再检查支持、反驳或信息不足。",
        "反例区分了任务",
        "用同一文本里的极性翻转说明了词面指标的局限。",
        "构造反例|定义可观察的判别标签",
        "可再保留同一主张、只替换证据，测试预测是否随证据翻转。",
        "理论",
    ),
    (
        "注意力归一化",
        "设一个注意力头中，证据词和焦点词的打分都是 2，其余词暂时忽略。复制一次焦点词且保持打分不变，证据的注意力权重怎么变？这能说明模型一定忽略证据吗？",
        "原来是二分之一，加入相同打分后是三分之一，因为 softmax 分母增加了一个 exp(2)。单头权重下降不等于模型忽略证据，还有值向量、其他头和残差路径。",
        "推导与边界完整",
        "计算过程正确，也控制了从单头权重推断整体行为的范围。",
        "写出归一化分母|说明单头解释的限制",
        "可以继续推导焦点打分不相等时的表达式，并对比上下文改变后的实际行为。",
        "理论",
    ),
    (
        "分类损失",
        "假设三分类中一个类别只占一成，你用逆频率加权的交叉熵训练。对这个类别的样本，梯度会怎样变化？为什么宏平均 F1 不一定随之升高？",
        "少数类样本的损失变大，训练会更重视它。宏平均 F1 也会变好吧。",
        "结论缺少条件",
        "说出了优化方向，却把损失权重和最终指标直接等同。",
        "描述梯度缩放|解释误报与召回的权衡",
        "对单样本，梯度是类别权重乘以预测概率与真实独热向量之差。权重提高可能带来更多误报，精确率下降会抵消召回收益，所以要在独立验证集比较各类 F1。",
        "理论",
    ),
    (
        "英文论证",
        "In the paper, a model may summarize both sides without deciding which claim the evidence supports. How would you design a minimal pair to detect that behavior while keeping the dispute focus unchanged?",
        "I would keep the claims and focus fixed and reverse one decisive piece of evidence. A grounded model should change its prediction. I would check both the predicted label and the cited evidence.",
        "对照设置清楚",
        "回答同时交代了固定条件、干预和可观测结果。",
        "Fix the claims and focus|Change one piece of evidence|Check the prediction",
        "Add a negative control by changing an irrelevant sentence instead.",
        "实验",
    ),
    (
        "归因设计",
        "算法 1 比直接提示多了逐焦点分解，也多用了推理计算。若要把提升归因于争议焦点本身，你会怎样拆开这两个因素？",
        "我会把完整方法和直接提示各跑一次，看最后哪边的宏平均 F1 更高。",
        "两个因素同时变化",
        "两组同时改变了焦点信息、推理结构和计算量。总分差异无法单独解释焦点的贡献。",
        "独立改变焦点与分解|固定模型、案件与预算|给出推翻假设的结果",
        FIX,
        "理论",
    ),
    (
        "交叉追问",
        "沿着你刚才的两组比较，假设把争议焦点换成等长的无关句子，结构和调用次数不变，性能也没变。你还能坚持原来的解释吗？",
        "不能。可能只是分解过程有用，还可能模型忽略了焦点。我会增加真实焦点和打乱焦点两组，在同一结构下比较，但暂时不能区分所有机制。",
        "能修正原有解释",
        "承认了替代解释，但没有验证焦点与分解之间是否存在交互。",
        "明确反证条件|比较结构与焦点的交互",
        "在整案和分解两种结构中各比较真实与打乱焦点的差，再比较两组差值。若两种结构的差相近，就没有观察到明显的交互。",
        "实验",
    ),
    (
        "误差传递",
        "算法 1 区分了生成事实与后续判断所用事实。如果复现实验时把已认定事实替换成上游生成的事实，怎样判断最终误差来自哪个环节？",
        "固定下游模型，对同一批案件分别输入人工认定事实和生成事实。记录哪些样本从对变错，再回查这些样本的事实遗漏或极性错误。这个差值也含分布变化，不能全算作上游错误。",
        "能区分误差来源",
        "用配对对照拆解误差，主动限定结论。",
        "保持下游不变|追踪同案预测翻转|考虑输入分布变化",
        "再加入人工修正一条生成事实的条件，观察能否恢复正确预测。",
        "主审",
    ),
    (
        "共享证据",
        "逐焦点分析隐含了可分解性。假设同一条证据同时影响两个焦点，模型在两个分支里得出了相互矛盾的结论，你会怎样改汇总步骤？",
        "让每个分支输出证据编号和支持关系。汇总前按证据编号检查对同一事实的相反断言，把冲突送回原文复核。不同主张下同一证据的作用可能不同，不能机械去重。",
        "给出有效失效条件",
        "区分事实冲突与同一证据的不同作用，给出了实现路径。",
        "识别跨分支依赖|定义冲突与复核条件",
        "补上人工标注冲突子集，比较复核前后的矛盾率。",
        "实验",
    ),
    (
        "指标解读",
        "表 6 中 Claude-3.5 的宏平均 F1 提高了 11.30 分，准确率却低了 1.24 个百分点。结合三分类任务，能直接断定少数类召回率提高了吗？",
        "可以，宏平均更重视少数类，所以它的召回率肯定提高了。",
        "把可能解释当成结论",
        "宏平均给予每类相同权重。单类 F1 也可能仅因精确率提高而改善，两个汇总值无法确定召回变化。",
        "说清宏平均的分母|区分 F1 与召回率|指出所需的分类统计",
        "不能。三类 F1 相加除以三，每类的 F1 同时取决于精确率和召回率。举例说，某类有 10 个正例，两次都找对 6 个，召回率都是 60%。如果误报从 6 个降到 2 个，F1 就从 12/22 约 54.5% 升到 12/18 约 66.7%。仅凭两个汇总指标无法反推出哪一类的召回变了。我需要同一测试集上两套预测的混淆矩阵。",
        "理论",
    ),
    (
        "混淆矩阵",
        "那就固定某一类的 10 个正例。新旧模型都找对 6 个，误报从 6 个降到 2 个。请算出该类两次的 F1，并重新判断刚才的结论。",
        "两次漏报都是 4。F1 是 2TP 除以 2TP 加 FP 加 FN，所以从 12/22 变为 12/18，约 0.545 到 0.667。召回率一直是 0.6。我的结论过强了。",
        "用反例纠正判断",
        "保持召回不变，通过减少误报提高了该类 F1。",
        "算出漏报数|代入 F1 公式|修正原命题",
        "还可以把这一类放回完整的三分类混淆矩阵，检查另外两类受到的影响。",
        "实验",
    ),
    (
        "配对评测",
        "六类案由的样本难度可能差异很大。用同一批案件比较两个系统时，应该怎样抽样来估计宏平均 F1 差值的不确定性？",
        "每次在各案由内按案件有放回抽样，同一个案件编号同时取两套预测。重新算两次宏平均 F1 的差，重复后报告差值区间。稀有类别缺失时要事先规定处理方式。",
        "保留了配对关系",
        "按案由分层并保留同案配对，评估对象是指标差值。",
        "案件级配对|分层重采样|每次重算非线性指标",
        "若存在同源重复案件，应以案件组为抽样单位，避免低估不确定性。",
        "主审",
    ),
    (
        "输入边界",
        "论文里只有部分条件允许输入已认定事实。若你把同一份裁判文书用来构建预测前的输入和最终标签，最容易从哪儿泄漏答案？",
        "抽取出的事实可能残留裁判结果或法院的判断措辞。我会给每个任务列出可用字段，回查抽取片段的来源和时间，按案号分组划分数据，并抽检是否包含结果性句子。",
        "指出了泄漏路径",
        "不仅检查字段名，还检查了文本内部可能泄漏结果的语言。",
        "区分输入时点|核对文本来源|按案件隔离",
        "还可比较遮盖结果性表述前后的指标，估计泄漏对评测的影响。",
        "实验",
    ),
    (
        "跨域验证",
        "假设换到一种没出现过的案由后，模型表现变差。怎样区分模型不适应新的叙述风格，还是逐焦点分解本身失效？",
        "我会把新旧领域的数据混合起来重新训练，再观察分数。",
        "没有分离两种变化",
        "混合重训同时改变训练分布和模型参数，解释不了原来为什么退化。",
        "保持模型固定|分别操作文风与推理结构|比较组间差异",
        "先固定模型，用人工核验的同义改写构造风格对照，保留证据关系。再在两种文风下分别运行整案和逐焦点推理，比较分解带来的增益是否随文风改变。",
        "主审",
    ),
    (
        "研究计划",
        "如果只给你两周，怎样把今天讨论的交互效应做成一个最小实验？提前说清楚什么样的结果会让你放弃假设。",
        "我会先选两种案由，固定模型和预算，比较真实或打乱的焦点与整案或逐焦点两种结构。以配对宏平均 F1 差的差为主指标。如果两种结构的焦点收益相近，且区间足够窄，我会放弃分解增强焦点利用的假设。",
        "假设可以被推翻",
        "具体说明两因素对照、主指标与推翻条件。",
        "定义最小样本范围|提出交互效应|说明否证判据",
        "在实验前约定多小的差异可视为实际等效，避免把没有显著性当成没有效果。",
        "主审",
    ),
]
ROWS.insert(
    14,
    (
        "域偏移",
        "刚才你计划混合重训。现在假设不能更新任何参数，只允许修改输入，同一条证据的表述变化怎样才能成为有效的对照？",
        "我会保持事实、标签和证据次序不变，请标注者把同一条证据分别改成日常口语和书面表达，复核两者蕴含关系一致后，再比较同一模型的输出变化。",
        "提出最小输入干预",
        "保留了关键语义和标签，给出人工复核步骤。",
        "同案改写|复核语义一致性|固定模型参数",
        "同时记录文本长度和关键句位置，防止把长度变化误判为文风影响。",
        "主审",
    ),
)
WEAK = {4, 6, 10, 14}
PARTIAL = {7}
PLAN = [
    dict(
        turn_index=6,
        task="画出四组对照，解释哪一个差值能检验焦点的作用。",
        criterion="固定案件和预算，能说清打乱焦点后哪种结果会推翻假设。",
    ),
    dict(
        turn_index=10,
        task="用同一类的 10 个正例构造反例，重新解读表 6。",
        criterion="召回率保持不变，算出两组不同的 F1，并说明还缺哪些数据。",
    ),
    dict(
        turn_index=14,
        task="把换案由后的性能下降拆成两种可检验的解释。",
        criterion="不用重训，同时给出文风和推理结构各自的对照条件。",
    ),
]
SUMMARY = "你能从注意力权重和输入字段解释模型行为，也能在追问后用反例修正判断。最值得补的是实验归因。第 6 轮同时改变焦点与计算量，第 14 轮又引入重训，两个比较都很难说明究竟是什么起作用。下次先说清要固定哪些条件，再提出能推翻自己解释的结果。"


def generate():
    assert db.url.database == ":memory:"
    n = 0

    async def scripted(name, schema, prompt, validate=lambda d: True, **inputs):
        if name == "PRECHECK":
            result = dict(
                basics_topics=["注意力权重的归一化", "不均衡分类的交叉熵损失"],
                chunk_audits=[
                    dict(
                        chunk_id=c["id"],
                        aspect=ASPECTS[i],
                        is_high_risk=i in (0, 4),
                        priority_score=[3, 7, 8, 10, 9][i],
                        suspicious_reason="第一作者信息未说明个人承担的具体环节，请区分个人工作和团队成果。"
                        if i == 0
                        else "两项指标变化方向相反。准备解释汇总指标无法确定的分类表现。"
                        if i == 4
                        else "",
                        suggested_l1="",
                        suggested_l2="",
                        suggested_l3="",
                    )
                    for i, c in enumerate(inputs["material_chunks"])
                ],
            )
        elif name == "CRITIQUE":
            retry = inputs["candidate_answer"] == FIX
            if retry:
                assert inputs["review_rubric"]["criterion"]
            weak = n + 1 in WEAK and not retry
            result = dict(
                quality="vague" if weak else "solid",
                followup_chunk_id="chk_03" if n == 0 else "",
                **({"criterion_met": True} if retry else {}),
                bluff_detected=False,
                evidence_gap=ROWS[n][4] if weak else "无",
                critique_note=ROWS[n][3] if not retry else "已说明控制变量",
                next_focus=ROWS[n][7],
                retry_feedback="你把焦点内容和分解方式拆成两个因素，给出了固定预算和反证条件。下一步可补上按案件配对的区间估计。"
                if retry
                else "",
            )
        elif name == "REPORT":
            result = dict(
                scores=dict(
                    academic_foundation=81,
                    research_depth=72,
                    academic_honesty=88,
                    pressure_resilience=79,
                    overall_score=80,
                ),
                material_summary="简历中的论文条目只有发表信息。建议补一句研究问题与比较方法，让老师在面试前就能看出你的研究方向。",
                advisor_truth_summary=SUMMARY,
                practice_plan=PLAN,
                turn_diagnostics=[
                    dict(
                        turn_index=i,
                        topic=row[0],
                        tag="red"
                        if i in WEAK
                        else "neutral"
                        if i in PARTIAL
                        else "green",
                        short_verdict=row[3],
                        original_answer_excerpt=row[2][:42],
                        assessment=row[4],
                        checkpoints=row[5].split("|"),
                        star_l_rewrite=row[6],
                    )
                    for i, row in enumerate(ROWS, 1)
                ],
                resume_fixes=[
                    dict(
                        chunk_id="chk_01",
                        issue="只列出了论文身份，读者难以判断研究问题和工作范围。",
                        rewrite_suggestion="以第一作者发表 ACL 2026 长文，研究大语言模型如何在长文本推理中使用争议焦点，比较直接提示和逐焦点分解在事实生成与三分类任务中的表现。",
                    )
                ],
            )
        else:
            raise AssertionError(name)
        result = schema.model_validate(result).model_dump()
        assert validate(result)
        return result

    async def speak(state, *args):
        yield CLOSE if state["action"] == "CLOSE" else ROWS[n + 1][1]

    with (
        patch.object(agents, "structured", scripted),
        patch.object(agents, "speak", speak),
        patch.object(agents, "client", side_effect=AssertionError("Offline only")),
        TestClient(app) as c,
    ):

        def post(path, **kwargs):
            return c.post("/api/" + path, **kwargs).raise_for_status()

        chunks = [
            x
            for source, text in MATERIALS
            for x in post("material", data=dict(source=source, text=text)).json()
        ]
        assert len(chunks) == len(PAGES)
        for x, page in zip(chunks, PAGES):
            x["page"] = page
        prep = post("precheck", json=dict(target=TARGET, chunks=chunks)).json()
        sid = prep["id"]
        body = dict(session_id=sid)
        post("start", json=body)
        s = c.get("/api/session/" + sid).raise_for_status().json()
        states = []
        for n, (_, _, answer, *_) in enumerate(ROWS):
            assert s["status"] == "IN_PROGRESS"
            states.append(s["state"])
            resp = post(
                "interview/turn",
                json=dict(**body, turn_id=s["turns"][-1]["id"], user_answer=answer),
            )
            assert "event: done" in resp.text
            s = c.get("/api/session/" + sid).raise_for_status().json()
        assert s["status"] == "FINISHED" and s["closing"] == CLOSE
        assert states[6]["action"] == "PROBE_DEEPER_SAME_LAYER"
        for _ in range(50):
            report = c.get("/api/report/" + sid).raise_for_status().json()
            if report["status"] == "READY":
                break
            time.sleep(0.02)
        assert report["status"] == "READY"
        retry = post(
            "interview/retry-turn",
            json=dict(**body, target_turn_id=s["turns"][5]["id"], new_user_answer=FIX),
        ).json()
        assert retry["passed"] and report == c.get("/api/report/" + sid).json()
        snapshot = c.get("/api/practice").raise_for_status().json()
        assert any(x["turn_index"] == 6 and x["passed"] for x in snapshot["items"])
        # Replace the accelerated test clock with a stable illustrative timeline.
        start = 1797123600
        s.update(
            id="example",
            created=start - 60,
            started=start,
            ended=start + 828,
            now=start + 828,
        )
        for i, t in enumerate(s["turns"]):
            t.update(id=f"turn-{i + 1}", created=start + i * 50)
        catalog = c.get("/api/schools").raise_for_status().json()
        catalog["schools"] = [
            school
            for school in catalog["schools"]
            if school["name"] == TARGET["school"]
        ]
        return dict(
            catalog=catalog,
            session=s,
            practice=[
                dict(
                    item,
                    session_id="example",
                    ended=s["ended"],
                    next_date="2026-12-14" if item["passed"] else "2026-12-13",
                )
                for item in snapshot["items"]
            ],
            states=states,
            report=report["data"],
            retry=dict(answer=FIX, **retry),
        )


if __name__ == "__main__":
    dest = Path(__file__).resolve().parents[1] / "frontend/preview/demo.json"
    dest.write_text(
        json.dumps(generate(), ensure_ascii=False, indent=2) + "\n", encoding="utf8"
    )
    print("Demo rebuilt from an isolated interview.")
