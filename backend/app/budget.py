"""Bound provider usage, including streamed answers and automatic reports."""

import asyncio
import os
import sqlite3
from contextlib import closing, contextmanager
from contextvars import ContextVar
from pathlib import Path
from time import time

account = ContextVar("account")


class DailyLimit(Exception):
    pass


@contextmanager
def connect():
    with (
        closing(
            sqlite3.connect(
                Path(os.environ["YANMIAN_DATA"]) / "access.sqlite", timeout=8
            )
        ) as connection,
        connection,
    ):
        yield connection


def charge(user):
    day = int((time() + 8 * 3600) // 86400)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        used, total = db.execute(
            "SELECT coalesce(sum(case when uid=? then calls else 0 end),0),"
            "coalesce(sum(calls),0) FROM usage WHERE day=?",
            (user, day),
        ).fetchone()
        user_max = int(os.getenv("USER_DAILY", "0"))
        site_max = int(os.getenv("SITE_DAILY", "0"))
        if (user_max and used >= user_max) or (site_max and total >= site_max):
            raise DailyLimit()
        db.execute(
            "INSERT INTO usage(day,uid,calls) VALUES(?,?,1) "
            "ON CONFLICT(day,uid) DO UPDATE SET calls=calls+1",
            (day, user),
        )


async def before_request():
    if os.getenv("YANMIAN_DATA"):
        if not os.getenv("AI_API_KEY") and not os.getenv("AI_KEY_FILE"):
            raise RuntimeError("Model disabled")
        await asyncio.to_thread(charge, account.get())
