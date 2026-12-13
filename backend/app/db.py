import os
from contextvars import ContextVar
from time import time
from uuid import uuid4

from sqlalchemy import JSON, Column, Float, Integer, MetaData, String, Table, select
from sqlalchemy.ext.asyncio import create_async_engine

from .agents import ROOT

# The hosted entry point binds a separate engine to each signed-in account.
# No default engine in hosted mode: a missing account must never open local data.
account_db = ContextVar("account_db")


class AccountDatabase:
    def begin(self):
        return account_db.get().begin()

    def connect(self):
        return account_db.get().connect()

    async def dispose(self):
        await account_db.get().dispose()


db = (
    AccountDatabase()
    if os.getenv("YANMIAN_DATA")
    else create_async_engine(
        os.getenv("DATABASE_URL", f"sqlite+aiosqlite:///{ROOT / 'interview.db'}"),
        hide_parameters=True,
    )
)
metadata = MetaData()
sessions = Table(
    "sessions",
    metadata,
    Column("id", String, primary_key=True),
    Column("status", String),
    Column("target", JSON),
    Column("state", JSON),
    Column("basics", JSON),
    Column("created", Float, default=time),
    Column("started", Float),
    Column("ended", Float),
    Column("closing", String),
)


def log_table(name):
    return Table(
        name,
        metadata,
        Column("seq", Integer, primary_key=True),
        Column("sid", String, index=True),
        Column("data", JSON),
    )


chunks = log_table("material_chunks")
turns = log_table("turns")
retries = log_table("retry_attempts")
drills = log_table("independent_drills")
reports = Table(
    "reports",
    metadata,
    Column("sid", String, primary_key=True),
    Column("status", String),
    Column("data", JSON),
)


def uid():
    return uuid4().hex


async def read(sid):
    async with db.connect() as conn:
        row = (
            (await conn.execute(select(sessions).where(sessions.c.id == sid)))
            .mappings()
            .first()
        )
        if not row:
            from fastapi import HTTPException

            raise HTTPException(404, "找不到该场面试，可能已被删除。")

        async def log(t):
            return list(
                (
                    await conn.execute(
                        select(t.c.data).where(t.c.sid == sid).order_by(t.c.seq)
                    )
                ).scalars()
            )

        return dict(row), await log(chunks), await log(turns)


def public(material):
    return [
        {
            k: v
            for k, v in x.items()
            if k not in ("suggestions", "priority", "project", "aspect")
        }
        for x in material
    ]


def public_session(row):
    safe = {k: v for k, v in row.items() if k != "basics"}
    safe["target"] = {k: v for k, v in row["target"].items() if k != "school_profile"}
    return safe


def view(s, material, history):
    return dict(
        **public_session(s),
        chunks=public(material),
        turns=history,
        now=time(),
    )
