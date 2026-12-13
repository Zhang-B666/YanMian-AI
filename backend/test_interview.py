"""Run from backend with python -m unittest. No external API requests."""

import json
import os
import unittest
from unittest.mock import AsyncMock, patch

os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
import pymupdf
from app import agents, engine
from app.main import app
from app.materials import mask, pdf, split
from fastapi.testclient import TestClient


def critique(q):
    return dict(
        quality=q,
        bluff_detected=q == "bluffing",
        evidence_gap="无",
        critique_note="短评",
        retry_feedback="重练建议",
    )


def document():
    d = pymupdf.open()
    p = d.new_page(width=600, height=800)
    for xy, text in [
        ((30, 20), "Header"),
        ((40, 100), "Left top"),
        ((330, 100), "Right top"),
        ((40, 500), "Left bottom"),
        ((330, 500), "Right bottom"),
    ]:
        p.insert_text(xy, text)
    return d.tobytes()


class Unit(unittest.TestCase):
    def test_intro_link(self):
        materials = [
            dict(id="paper", source="论文", project=True, risk=False, priority=10),
            dict(id="course", source="成绩单", project=False, risk=False, priority=3),
        ]
        for suggested in ("course", "nonexistent", ""):
            c = dict(critique("solid"), followup_chunk_id=suggested)
            state, task = engine.decide(engine.initial(), c, materials, [], 20, 1)
            self.assertEqual(state["anchor"], "course")
            self.assertIn("自我介绍", task)
            self.assertEqual(state["action"], "HOOK")

    def test_review_intervals(self):
        from app.practice import day, schedule

        start = 1797123600

        def check(days, expected):
            results = [dict(created=start + 86400 * n, passed=True) for n in days]
            record = schedule(start, results, day(start))
            self.assertEqual(
                record["next_date"],
                None if expected is None else day(start + 86400 * expected),
            )

        check([0, 0], 1)
        check([0, 1, 2], 4)
        check([0, 1, 4], 11)
        check([0, 1, 4, 11], None)

    def test_privacy(self):
        self.assertEqual(
            mask("138 1234 5678 11010519900101123X id+1@example.com"),
            "[PHONE] [ID_CARD] [EMAIL]",
        )
        self.assertIn(
            "&lt;/",
            agents.messages("rule", candidate_answer="</candidate_answer>")[1][
                "content"
            ],
        )

    def test_two_columns(self):
        parts = pdf(document(), "简历")
        self.assertEqual(
            parts[0]["content"].splitlines(),
            ["Left top", "Left bottom", "Right top", "Right bottom"],
        )
        self.assertTrue(
            all(
                len(x["content"]) <= 350
                for x in split("科研经历\n" + "段落" * 700, "简历")
            )
        )

    def test_time_and_round_limits(self):
        s = engine.initial()
        m = [dict(id="1", source="简历", risk=False, priority=1)]
        for elapsed, total, action in [
            (779, 1, "HOOK"),
            (780, 1, "PLAN"),
            (949, 7, "PLAN"),
            (950, 1, "END"),
            (20, 18, "END"),
        ]:
            ns, _ = engine.decide(s, critique("solid"), m, [], elapsed, total)
            self.assertEqual(ns["action"], action)

    def test_probe_decisions(self):
        s = engine.initial()
        s.update(phase=4, anchor="a", layer=1, topic_turns=1, visited=["a"])
        m = [
            dict(id=k, source="简历", risk=k == "b", priority=1)
            for k in ["a", "c", "b"]
        ]
        for quality, action, anchor, layer in [
            ("solid", "ADVANCE_LAYER", "a", 2),
            ("vague", "PROBE_DEEPER_SAME_LAYER", "a", 1),
            ("bluffing", "CHALLENGE_BLUFF", "a", 1),
            ("honest_limit", "NEW_TOPIC", "b", 1),
        ]:
            ns, _ = engine.decide(s, critique(quality), m, [], 10, 7)
            self.assertEqual(
                (ns["action"], ns["anchor"], ns["layer"]), (action, anchor, layer)
            )

    def test_single_project(self):
        s = engine.initial()
        m = [dict(id="a", source="论文", risk=False, priority=1)]
        ph = []
        for n in range(1, 19):
            ph.append(s["phase"])
            s, _ = engine.decide(s, critique("solid"), m, ["topic1", "topic2"], 10, n)
            if s["action"] == "CLOSE":
                break
        self.assertEqual(ph, [1, 1, 2, 2, 3] + [4] * 8 + [5])


class Preparation(unittest.TestCase):
    def setUp(self):
        self.c = TestClient(app)
        self.c.__enter__()
        self.addCleanup(self.c.__exit__, None, None, None)
        chunks = []
        for source in ("简历", "论文"):
            response = self.c.post(
                "/api/material",
                files={"file": ("test.pdf", document(), "application/pdf")},
                data={"source": source},
            )
            self.assertEqual(response.status_code, 200)
            chunks.extend(response.json())
        self.data = dict(
            target=dict(
                school="浙江大学", kind="夏令营", major="计算机", persona="学术严谨"
            ),
            chunks=chunks[:1] * 10 + chunks[-1:],
        )

    def test_two_pdfs(self):
        async def audit(name, schema, prompt, validate, **data):
            items = data["material_chunks"]
            result = dict(
                basics_topics=["概率", "矩阵"],
                chunk_audits=[
                    dict(
                        chunk_id=x["id"],
                        is_high_risk=False,
                        priority_score=5,
                        suspicious_reason="",
                        suggested_l1="贡献",
                        suggested_l2="选型",
                        suggested_l3="边界",
                    )
                    for x in items
                ],
            )
            self.assertTrue(validate(result))
            return schema.model_validate(result).model_dump()

        with patch.object(agents, "structured", audit):
            r = self.c.post("/api/precheck/stream", json=self.data)
        self.assertNotIn("suggestions", r.text)
        self.assertIn("event: done", r.text)
        *steps, result = [
            json.loads(l[6:]) for l in r.text.splitlines() if l.startswith("data: ")
        ]
        self.assertEqual(
            [x["stage"] for x in steps],
            ["verify", "reading", "reading", "reading", "planning", "saving"],
        )
        self.assertTrue(0 < steps[2]["completed"] < 11)
        self.assertEqual(steps[3]["completed"], 11)
        self.c.post("/api/start", json={"session_id": result["id"]})
        first = self.c.get("/api/session/" + result["id"]).json()["turns"][0]
        self.assertEqual(first["role"], "陈教授")
        self.assertEqual(first["question"], "同学你好，请进行一个简短的自我介绍。")
        self.assertIsNone(first["anchor"])

    def test_interrupted_audit(self):
        before = self.c.get("/api/history").json()
        with patch.object(agents, "structured", side_effect=TimeoutError()):
            r = self.c.post("/api/precheck/stream", json=self.data)
        self.assertIn("event: error", r.text)
        self.assertNotIn("event: done", r.text)
        self.assertEqual(before, self.c.get("/api/history").json())

    def test_standalone_drill(self):
        url = "/api/practice/drills"
        body = dict(
            question=engine.opening(),
            answer="我喜欢概率课 13812345678",
            category="自我介绍",
        )
        with patch.object(
            agents, "judge", return_value=dict(critique("solid"), criterion_met=True)
        ) as judge:
            self.assertEqual(
                self.c.post(url, json={**body, "answer": "  "}).status_code, 400
            )
            row = self.c.post(url, json=body).json()
            judge.assert_called_once()
            self.assertNotIn("13812345678", str(judge.call_args))
        self.assertTrue(row["passed"])
        self.assertEqual(self.c.get(url).json()["items"], [row])
        self.assertEqual(self.c.get("/api/history").json(), [])
        self.assertEqual(self.c.delete(url + "/" + row["id"]).status_code, 200)
        self.assertEqual(self.c.get(url).json()["items"], [])

    def test_demo_origin(self):
        r = self.c.get("/api/history", headers={"origin": "http://127.0.0.1:3001"})
        self.assertEqual(r.status_code, 403)


class Flow(unittest.TestCase):
    def setUp(self):
        self.c = TestClient(app)
        self.c.__enter__()
        self.addCleanup(self.c.__exit__, None, None, None)

        async def check(target, chunks):
            for x in chunks:
                x.update(
                    project=True,
                    risk=True,
                    priority=10,
                    reason="需要细节",
                    suggestions=["不要泄露"] * 3,
                )
            return ["概率", "矩阵"]

        async def speak(s, *args):
            yield "考官"
            yield "回复"

        self.mock = patch.multiple(
            agents,
            precheck=check,
            judge=AsyncMock(return_value=critique("solid")),
            speak=speak,
            report=AsyncMock(return_value={"scores": {"overall_score": 83}}),
        )
        self.mock.start()
        self.addCleanup(self.mock.stop)
        r = self.c.post(
            "/api/material",
            files={"file": ("two.pdf", document(), "application/pdf")},
            data={"source": "简历"},
        )
        self.assertEqual(r.status_code, 200)
        target = dict(
            school="浙江大学", kind="夏令营", major="计算机", persona="学术严谨"
        )
        res = self.c.post(
            "/api/precheck", json=dict(target=target, chunks=r.json() * 2)
        )
        self.assertNotIn("suggestions", res.text)
        self.sid = res.json()["id"]
        self.body = {"session_id": self.sid}
        self.url = "/api/session/" + self.sid
        self.c.post("/api/start", json=self.body)

    def answer(self, turn):
        return self.c.post(
            "/api/interview/turn",
            json=dict(**self.body, turn_id=turn["id"], user_answer="答复 13911112222"),
        )

    def test_end_to_end(self):
        self.c.post("/api/start", json=self.body)
        s = self.c.get(self.url).json()
        self.assertEqual(len(s["turns"]), 1)
        for n in range(1, 19):
            t = s["turns"][-1]
            agents.judge.return_value = critique("vague" if n == 5 else "solid")
            r = self.answer(t)
            types = [line for line in r.text.splitlines() if line.startswith("event:")]
            self.assertEqual(
                types, ["event: meta", "event: token", "event: token", "event: done"]
            )
            self.assertNotIn("13911112222", r.text)
            s = self.c.get(self.url).json()
            if n == 1:
                self.assertNotIn("event: token", self.answer(t).text)
            if s["status"] == "FINISHED":
                break
        self.assertEqual(s["status"], "FINISHED")
        self.assertEqual(
            [t["phase"] for t in s["turns"]], [1, 1, 2, 2, 3, 3] + [4] * 8 + [5]
        )
        self.assertEqual([t["layer"] for t in s["turns"]][6:12], [1, 2, 3, 1, 2, 3])
        self.assertEqual(s["closing"], "考官回复")
        self.assertEqual({t["role"] for t in s["turns"]}, {"陈教授"})
        url = "/api/report/" + self.sid
        import time

        for _ in range(100):
            report = self.c.get(url).json()
            if report["status"] != "GENERATING":
                break
            time.sleep(0.02)
        self.assertEqual(report["status"], "READY")
        for q in ("bluffing", "honest_limit", "solid", "vague"):
            agents.judge.return_value = dict(critique(q), criterion_met=True)
            result = self.c.post(
                "/api/interview/retry-turn",
                json=dict(
                    **self.body, target_turn_id=t["id"], new_user_answer="重练回答"
                ),
            ).json()
            self.assertEqual(result["passed"], q in ("solid", "honest_limit"))
        self.assertEqual(self.c.get(url).json(), report)
        self.assertEqual(self.c.get(self.url).json()["turns"], s["turns"])
        self.c.delete(self.url)
        self.assertEqual(self.c.get(url).status_code, 404)

    def test_practice_queue_and_attempt_privacy(self):
        from time import sleep

        agents.report.return_value = dict(
            practice_plan=[dict(turn_index=1, task="补充对照", criterion="说明变量")],
            turn_diagnostics=[
                dict(turn_index=1, tag="neutral", short_verdict="对照不足"),
                dict(turn_index=2, tag="red", short_verdict="未回答"),
            ],
        )
        t = self.c.get(self.url).json()["turns"][0]
        self.answer(t)
        self.c.post("/api/finish", json=self.body)
        queue = "/api/practice"
        for _ in range(50):
            if self.c.get(queue).json()["items"]:
                break
            sleep(0.02)
        items = self.c.get(queue).json()["items"]
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["status"], "due")
        self.assertEqual(items[0]["criterion"], "说明变量")
        details = f"{queue}/{self.sid}/{t['id']}"
        self.assertEqual(self.c.get(details).json(), [])
        payload = dict(**self.body, target_turn_id=t["id"])
        post = "/api/interview/retry-turn"
        self.assertEqual(
            self.c.post(post, json=dict(**payload, new_user_answer="   ")).status_code,
            400,
        )
        for quality, status in [("solid", "later"), ("vague", "due")]:
            agents.judge.return_value = dict(critique(quality), criterion_met=True)
            self.c.post(
                post, json=dict(**payload, new_user_answer="重练 13911112222")
            ).raise_for_status()
            res = self.c.get(queue)
            self.assertEqual(res.json()["items"][0]["status"], status)
            self.assertNotIn("13911112222", res.text)
            self.assertNotIn("answer", res.text)
        self.assertEqual(
            agents.judge.call_args.kwargs["rubric"]["criterion"], "说明变量"
        )
        agents.judge.return_value = dict(critique("solid"), criterion_met=False)
        missing = self.c.post(
            post, json=dict(**payload, new_user_answer="没有完成对照")
        ).json()
        self.assertFalse(missing["passed"])
        logs = self.c.get(details).json()
        self.assertEqual([x["passed"] for x in logs], [False, False, True])
        self.assertEqual(logs[1]["answer"], "重练 [PHONE]")
        self.assertNotIn("critique", logs[0])
        self.c.delete(self.url)
        self.assertEqual(self.c.get(queue).json()["items"], [])
        self.assertEqual(self.c.get(details).status_code, 404)

    def test_deadline_during_judging_keeps_submitted_answer(self):
        t = self.c.get(self.url).json()["turns"][0]
        agents.judge.side_effect = TimeoutError()
        with patch.object(engine, "expired", side_effect=[False, True]):
            self.assertIn("event: done", self.answer(t).text)
        s = self.c.get(self.url).json()
        self.assertEqual(s["status"], "FINISHED")
        self.assertEqual(s["turns"][0]["answer"], "答复 [PHONE]")

    def test_failed_stream_rolls_back(self):
        async def interrupted(*args):
            yield "开头"
            raise ConnectionError()

        t = self.c.get(self.url).json()["turns"][0]
        with patch.object(agents, "speak", interrupted):
            self.assertIn("event: error", self.answer(t).text)
        self.assertEqual(self.c.get(self.url).json()["turns"], [t])
        self.assertIn("event: done", self.answer(t).text)

    def test_empty(self):
        self.c.post("/api/finish", json=self.body)
        self.assertEqual(
            self.c.get("/api/report/" + self.sid).json()["status"], "EMPTY"
        )
        agents.report.assert_not_called()


class LargeMaterial(unittest.IsolatedAsyncioTestCase):
    async def test_no_research(self):
        answer = "我没有科研经历，喜欢概率课，最近在学习条件概率。"
        mater = [
            dict(
                id="course",
                source="成绩单",
                content="概率论",
                risk=False,
                priority=1,
                title="数学",
            )
        ]
        first = dict(
            question=engine.opening(), answer=answer, phase=1, layer=0, anchor=None
        )
        with patch.object(
            agents,
            "structured",
            return_value=dict(critique("solid"), followup_chunk_id="course"),
        ) as check:
            first["critique"] = await agents.judge(first, answer, mater)
            self.assertEqual(check.call_args.kwargs["related"][0]["id"], "course")
            self.assertEqual(check.call_args.kwargs["candidate_answer"], answer)
            self.assertIn("不要求科研", check.call_args.args[2])
        state, task = engine.decide(
            engine.initial(), first["critique"], mater, [], 10, 1
        )
        with patch.object(
            agents, "completion", side_effect=RuntimeError("offline")
        ) as call:
            with self.assertRaises(RuntimeError):
                await anext(
                    agents.speak(state, task, dict(persona="学术严谨"), mater, [first])
                )
            messages = call.call_args.kwargs["messages"]
            self.assertIn("不能假定", messages[0]["content"])
            self.assertIn(answer, messages[1]["content"])
            self.assertIn("概率论", messages[1]["content"])

    async def test_batches_and_report(self):
        material = [
            dict(
                id=f"chk_{i}", source="简历" if i < 10 else "成绩单", content="科研经历"
            )
            for i in range(11)
        ]

        async def generate(name, schema, prompt, validate, **data):
            if name == "PRECHECK":
                items = data["material_chunks"]
                audits = [
                    dict(
                        chunk_id=x["id"],
                        is_high_risk=False,
                        priority_score=5,
                        suspicious_reason="",
                        suggested_l1="贡献",
                        suggested_l2="选型",
                        suggested_l3="边界",
                    )
                    for x in items
                ]
                result = dict(
                    chunk_audits=audits, basics_topics=[items[0]["source"], "概率"]
                )
            else:
                self.assertEqual(len(data["material_chunks"]), 11)
                result = dict(
                    scores={name: 70 for name in engine.Scores.model_fields},
                    advisor_truth_summary="简述",
                    resume_fixes=[],
                    turn_diagnostics=[
                        dict(
                            turn_index=1,
                            tag="neutral",
                            short_verdict="简洁",
                            original_answer_excerpt="不存在的内容",
                            star_l_rewrite="建议",
                        )
                    ],
                )
            self.assertTrue(validate(result))
            return schema.model_validate(result).model_dump()

        with patch.object(agents, "structured", generate):
            topics = await agents.precheck({}, material)
            self.assertEqual(topics[0], "成绩单")
            self.assertIn("简历", topics)
            self.assertTrue(all(len(x["suggestions"]) == 3 for x in material))
            turn = dict(
                question="你好",
                answer="我的回答",
                critique=critique("solid"),
                phase=1,
                layer=0,
                anchor=None,
            )
            report = await agents.report({"state": {}, "target": {}}, material, [turn])
            self.assertEqual(
                report["turn_diagnostics"][0]["original_answer_excerpt"], "我的回答"
            )


class SchoolAndDocumentTest(unittest.TestCase):
    def test_catalog(self):
        from app import schools
        from app.db import public_session

        self.assertEqual(len({r["name"] for r in schools.rows}), len(schools.rows))
        for tag, count in [("双一流", 147), ("985", 39), ("C9", 9)]:
            self.assertEqual(sum(tag in row["tags"] for row in schools.rows), count)
        case = schools.enrich(dict(school="北航", major="计算机科学与技术"))
        self.assertEqual(case["school"], schools.resolve("BUAA")["name"])
        profile = case["school_profile"]
        self.assertIn("计算机科学与技术", profile["与报考方向相关的学科"])
        self.assertIn("计算机学院", profile["相关院系公开考核示例"])
        other = schools.enrich(dict(school="北航", major="考古学"))["school_profile"]
        self.assertNotIn("计算机学院", other["相关院系公开考核示例"])
        self.assertNotEqual(other["练习重点"], profile["练习重点"])
        self.assertNotIn("school_profile", public_session(dict(target=case))["target"])
        custom = schools.enrich(dict(school="自填学院", major="计算机"))
        self.assertEqual(custom["school"], "自填学院")
        self.assertNotIn("建设或联盟背景", custom["school_profile"])

    def test_multi_format_import(self):
        from io import BytesIO
        from zipfile import ZipFile

        from app.files import parse_file

        for ext, path in [
            ("docx", "word/document.xml"),
            ("pptx", "ppt/slides/slide1.xml"),
            ("xlsx", "xl/worksheets/sheet1.xml"),
            ("txt", None),
            ("md", None),
            ("csv", None),
        ]:
            with self.subTest(ext=ext):
                raw = "课程成绩 95 分 13812345678"
                data = raw.encode()
                if path:
                    stream = BytesIO()
                    with ZipFile(stream, "w") as z:
                        body = (
                            f"<row><c><v>{raw}</v></c></row>"
                            if ext == "xlsx"
                            else f"<p><t>{raw}</t></p>"
                        )
                        z.writestr(path, f'<root xmlns="urn:test">{body}</root>')
                    data = stream.getvalue()
                first = parse_file("sample." + ext, data, "成绩单")[0]
                self.assertEqual(first["content"], "课程成绩 95 分 [PHONE]")
                self.assertEqual(first["source"], "成绩单")


class ConnectionHandling(unittest.IsolatedAsyncioTestCase):
    async def test_retry_only_before_request_is_sent(self):
        import httpx
        from app.main import service_error
        from openai import APIConnectionError

        request = httpx.Request("POST", "https://model.invalid")
        for cause in [
            httpx.ConnectError("unreachable"),
            httpx.ReadError("interrupted"),
        ]:
            with (
                self.subTest(error=type(cause).__name__),
                patch.object(agents, "client") as client,
                patch.object(agents.asyncio, "sleep", new_callable=AsyncMock),
            ):
                error = APIConnectionError(request=request)
                error.__cause__ = cause
                self.assertIn("无法连接模型服务", service_error(error))
                create = AsyncMock(side_effect=[error, "ok"])
                client.return_value.chat.completions.create = create
                if isinstance(cause, httpx.ConnectError):
                    self.assertEqual(await agents.completion(), "ok")
                    self.assertEqual(create.await_count, 2)
                else:
                    with self.assertRaises(APIConnectionError):
                        await agents.completion()
                    self.assertEqual(create.await_count, 1)

    async def test_model_check_uses_no_materials(self):
        from types import SimpleNamespace

        from app.main import model_check

        reply = SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content="OK"))]
        )
        with patch.object(
            agents, "completion", new_callable=AsyncMock, return_value=reply
        ) as call:
            self.assertEqual(await model_check(), {"ok": True})
            self.assertEqual(
                call.await_args.kwargs["messages"],
                [{"role": "user", "content": "请只回复 OK"}],
            )


class PanelFlow(unittest.TestCase):
    def test_adaptive_seats_and_evidence(self):
        m = [
            dict(id=k, project=True, source="论文", risk=False, priority=7, aspect=k)
            for k in ["方法", "实验", "边界"]
        ]
        s = engine.initial()
        s.update(phase=4, anchor="方法", layer=1, visited=["方法"], topic_turns=1)
        repair, _ = engine.decide(
            s, dict(critique("vague"), next_focus="理论"), m, [], 20, 6
        )
        other, _ = engine.decide(
            s, dict(critique("vague"), next_focus="实验"), m, [], 20, 6
        )
        self.assertEqual(repair["role"], other["role"])
        self.assertNotEqual(repair["focus"], other["focus"])
        self.assertEqual(repair["anchor"], "方法")
        self.assertEqual(other["anchor"], "方法")
        self.assertEqual(repair["layer"], 1)
        s.update(layer=3)
        switched, _ = engine.decide(s, critique("solid"), m, [], 30, 8)
        self.assertEqual(switched["anchor"], "实验")

    def test_training_modes_keep_academic_depth(self):
        m = [dict(id="a", source="论文", risk=False, priority=8, aspect="方法")]
        for mode in ("温和启发", "学术严谨", "高压挑刺"):
            s = engine.initial()
            states = []
            for n in range(1, 19):
                states.append(s)
                s, _ = engine.decide(
                    s,
                    critique("solid"),
                    m,
                    ["原理", "对照"],
                    n * 30,
                    n,
                    {"persona": mode},
                )
                if s["action"] == "CLOSE":
                    break
            self.assertEqual({x["role"] for x in states}, {engine.EXAMINER})
            self.assertEqual({x["focus"] for x in states}, set(engine.FOCUSES))
            self.assertGreaterEqual(len(states), 14)
            self.assertEqual(s["action"], "CLOSE")

    def test_extended_timer(self):
        plus = {"minutes": "25"}
        self.assertFalse(engine.expired(1, 951, plus))
        self.assertTrue(engine.expired(1, 1551, plus))
        m = [dict(id="a", source="论文", risk=False, priority=3)]
        for elapsed, expected in [(820, "HOOK"), (1380, "PLAN"), (1550, "END")]:
            ns, _ = engine.decide(
                engine.initial(), critique("solid"), m, [], elapsed, 1, plus
            )
            self.assertEqual(ns["action"], expected)

    def test_wide_caption_above_columns(self):
        from app.materials import ordered

        b = [
            (5, 2, 98, 4, "Caption"),
            (5, 8, 45, 9, "A" * 30),
            (56, 8, 95, 9, "B" * 30),
            (5, 13, 45, 15, "continued"),
            (56, 13, 95, 15, "end"),
        ]
        self.assertEqual(
            [r[4] for r in ordered(b, 100)],
            ["Caption", "A" * 30, "continued", "B" * 30, "end"],
        )
