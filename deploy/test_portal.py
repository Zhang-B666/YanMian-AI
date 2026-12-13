"""Run in a fresh interpreter, never against a production account store."""

import hashlib
import os
import re
import sys
import tempfile
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
origin = "https://127.0.0.1"
head = {"origin": origin}
work = tempfile.TemporaryDirectory()
os.environ.update(
    YANMIAN_DATA=work.name,
    YANMIAN_ORIGIN=origin,
    AI_API_KEY="dummy",
    ADMIN_INVITE_SHA256=hashlib.sha256(b"bootstrap").hexdigest(),
)
import hosted
from app import agents


def test():
    with TestClient(hosted.app, base_url=origin, follow_redirects=False) as a:
        assert a.get("/login").status_code == 200
        assert a.get("/api/history").status_code == 401
        assert a.get("/_session").status_code == 303
        assert a.post("/api/model-check", headers=head).status_code == 401

        def join(code, user):
            return a.post(
                "/join",
                headers=head,
                data={"code": code, "name": user, "password": "test-example-123"},
            )

        first = join("bootstrap", "owner")
        assert first.status_code == 303, first.text
        assert (
            "Secure" in first.headers["set-cookie"]
            and "HttpOnly" in first.headers["set-cookie"]
        )
        admin = a.cookies.get(hosted.COOKIE)
        assert a.get("/_session").status_code == 204
        assert a.post("/account", data={"action": "invite"}).status_code == 403
        page = a.post("/account", headers=head, data={"action": "invite"})
        code = re.search(r"<code>([^<]+)</code>", page.text)[1]
        assert (
            a.post(
                "/api/model-check", headers={"origin": "https://wrong.example"}
            ).status_code
            == 403
        )
        payload = {
            "target": {
                "school": "浙江大学",
                "major": "计算机",
                "kind": "夏令营",
                "persona": "学术严谨",
            },
            "chunks": [
                {
                    "title": "课程",
                    "content": "我曾经学习数据库原理并完成课程设计。",
                    "source": "简历",
                    "page": 1,
                }
            ],
        }
        with patch.object(agents, "precheck", AsyncMock(return_value=["课程", "项目"])):
            r = a.post("/api/precheck", headers=head, json=payload)
            assert r.status_code == 200, r.text
        sid = r.json()["id"]
        assert a.get("/api/history").json()[0]["id"] == sid
        with patch.object(
            agents,
            "judge",
            AsyncMock(
                return_value={
                    "quality": "solid",
                    "criterion_met": True,
                    "bluff_detected": False,
                    "retry_feedback": "反馈",
                }
            ),
        ):
            result = a.post(
                "/api/practice/drills",
                headers=head,
                json={"question": "问题", "category": "自选题目", "answer": "回答"},
            )
            assert result.status_code == 200, result.text
            attempt_id = result.json()["id"]
        a.cookies.clear()
        assert join(code, "student").status_code == 303
        assert a.get("/api/history").json() == []
        assert a.get("/api/session/" + sid).status_code == 404
        assert (
            a.post("/api/start", headers=head, json={"session_id": sid}).status_code
            == 404
        )
        assert a.get("/api/report/" + sid).status_code == 404
        assert a.get("/api/practice").json()["items"] == []
        assert a.get("/api/practice/drills").json()["items"] == []
        a.delete("/api/practice/drills/" + attempt_id, headers=head)
        a.delete("/api/session/" + sid, headers=head)
        assert (
            a.post("/account", headers=head, data={"action": "invite"}).status_code
            == 403
        )
        student = a.cookies.get(hosted.COOKIE)
        a.cookies.clear()
        assert join(code, "again").status_code == 200 and not a.cookies
        assert join("bootstrap", "other").status_code == 200 and not a.cookies
        a.cookies.set(hosted.COOKIE, admin)
        assert a.get("/api/practice/drills").json()["items"][0]["id"] == attempt_id
        assert a.get("/api/history").json()[0]["id"] == sid
        a.post("/account", headers=head, data={"action": "disable", "uid": 2})
        a.cookies.clear()
        a.cookies.set(hosted.COOKIE, student)
        assert a.get("/api/history").status_code == 401
        a.cookies.clear()
        assert (
            a.post(
                "/login",
                headers=head,
                data={"name": "owner", "password": "test-example-123"},
            ).status_code
            == 303
        )
        assert a.get("/api/history").json()[0]["id"] == sid
        a.post("/logout", headers=head)
        assert a.get("/api/history").status_code == 401
    print(
        "OK: bootstrap, single-use invites, CSRF, authentication, history, report, session, deletion, practice, revocation, logout"
    )


if __name__ == "__main__":
    test()
