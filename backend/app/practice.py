"""Local review queue. Rebuild from reports and attempts, with no shadow profile."""

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from time import time

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from .db import db, reports, retries, sessions, turns

router = APIRouter(prefix="/api/practice")
ZONE = timezone(timedelta(hours=8))
DELAYS = (1, 3, 7)


def day(timestamp):
    return datetime.fromtimestamp(timestamp, ZONE).date()


def schedule(start, attempts, today):
    """Only passes on or after the due day advance the interval."""
    due, level = day(start), 0
    for attempt in attempts:
        when = day(attempt["created"])
        if not attempt["passed"]:
            due, level = when, 0
        elif due is not None and when >= due:
            due = when + timedelta(days=DELAYS[level]) if level < len(DELAYS) else None
            level += 1
    return {
        "status": "done" if due is None else "due" if due <= today else "later",
        "next_date": due,
        "attempts": len(attempts),
        "passed": attempts[-1]["passed"] if attempts else None,
    }


def cards(sid, school, major, ended, report, history, attempts, today):
    plans = {x["turn_index"]: x for x in report.get("practice_plan", [])}
    for diag in report.get("turn_diagnostics", []):
        i = diag["turn_index"]
        if not 1 <= i <= len(history):
            continue
        tid, answered = history[i - 1]
        if not answered:
            continue
        previous = attempts.get((sid, tid), [])
        if i not in plans and diag["tag"] == "green" and not previous:
            continue
        plan = plans.get(i, {})
        yield {
            "session_id": sid,
            "school": school,
            "major": major,
            "turn_index": i,
            "ended": ended,
            "topic": diag.get("topic") or diag["short_verdict"],
            "task": plan.get("task") or diag["short_verdict"],
            "criterion": plan.get("criterion", ""),
            "priority": list(plans).index(i) if i in plans else len(plans),
            **schedule(ended, previous, today),
        }


async def rubric(sid, index):
    async with db.connect() as con:
        report = await con.scalar(
            select(reports.c.data).where(
                reports.c.sid == sid, reports.c.status == "READY"
            )
        )
    if not report:
        return {}
    plan = next(
        (x for x in report.get("practice_plan", []) if x["turn_index"] == index), {}
    )
    diag = next(
        (x for x in report.get("turn_diagnostics", []) if x["turn_index"] == index), {}
    )
    return {
        "task": plan.get("task"),
        "criterion": plan.get("criterion"),
        "checkpoints": diag.get("checkpoints", []),
    }


@router.get("")
async def queue():
    today = day(time())
    history, attempts = defaultdict(list), defaultdict(list)
    async with db.connect() as con:
        ready = sessions.join(reports, sessions.c.id == reports.c.sid)
        criteria = (sessions.c.status == "FINISHED", reports.c.status == "READY")
        rows = (
            await con.execute(
                select(
                    sessions.c.id,
                    sessions.c.target["school"].as_string(),
                    sessions.c.target["major"].as_string(),
                    sessions.c.ended,
                    reports.c.data,
                )
                .select_from(ready)
                .where(*criteria)
            )
        ).all()
        for sid, tid, answered in await con.execute(
            select(
                turns.c.sid,
                turns.c.data["id"].as_string(),
                turns.c.data["answer"].as_string().is_not(None),
            )
            .select_from(ready.join(turns, turns.c.sid == sessions.c.id))
            .where(*criteria)
            .order_by(turns.c.seq)
        ):
            history[sid].append((tid, answered))
        for sid, tid, passed, created in await con.execute(
            select(
                retries.c.sid,
                retries.c.data["turn_id"].as_string(),
                retries.c.data["passed"].as_boolean(),
                retries.c.data["created"].as_float(),
            ).order_by(retries.c.seq)
        ):
            attempts[sid, tid].append({"passed": passed, "created": created})
    items = [
        item for row in rows for item in cards(*row, history[row[0]], attempts, today)
    ]
    items.sort(
        key=lambda x: (
            x["next_date"] is None,
            x["next_date"],
            x["passed"] is not False,
            x["priority"],
            -x["ended"],
            x["turn_index"],
        )
    )
    return {"today": today, "items": items}


@router.get("/{sid}/{turn_id}")
async def attempts_for_turn(sid: str, turn_id: str):
    async with db.connect() as con:
        valid = await con.scalar(
            select(turns.c.seq)
            .join(sessions, sessions.c.id == turns.c.sid)
            .where(
                turns.c.sid == sid,
                turns.c.data["id"].as_string() == turn_id,
                sessions.c.status == "FINISHED",
                turns.c.data["answer"].as_string().is_not(None),
            )
        )
        if valid is None:
            raise HTTPException(404, "未找到已作答的题目。")
        records = (
            await con.execute(
                select(retries.c.data)
                .where(
                    retries.c.sid == sid,
                    retries.c.data["turn_id"].as_string() == turn_id,
                )
                .order_by(retries.c.seq.desc())
            )
        ).scalars()
        return [
            {k: r[k] for k in ("created", "passed", "answer", "coach_feedback")}
            for r in records
        ]
