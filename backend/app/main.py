import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from time import time
from weakref import WeakValueDictionary

import httpx
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from openai import APIConnectionError, APITimeoutError
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, update
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import agents, engine, practice, schools, voice
from .db import (
    chunks,
    db,
    drills,
    metadata,
    public,
    public_session,
    read,
    reports,
    retries,
    sessions,
    turns,
    uid,
    view,
)
from .files import parse_file
from .materials import Source, mask, split

log = logging.getLogger("uvicorn.error")
locks = WeakValueDictionary()
tasks = set()


def lock(sid):
    return locks.setdefault(sid, asyncio.Lock())


def spawn(coro):
    task = asyncio.create_task(coro)
    tasks.add(task)
    task.add_done_callback(tasks.discard)


@asynccontextmanager
async def lifespan(app):
    async with db.begin() as con:
        await con.run_sync(metadata.create_all)
        await con.execute(
            update(reports)
            .where(reports.c.status == "GENERATING")
            .values(status="FAILED")
        )
    job = asyncio.create_task(watch())
    yield
    job.cancel()
    for task in tasks:
        task.cancel()
    await db.dispose()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(voice.router)
app.include_router(practice.router)
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"]
)


@app.middleware("http")
async def origin(req: Request, call_next):
    allowed = {None, "http://localhost:3000", "http://127.0.0.1:3000"}
    if req.url.path in ("/api/voice/speak", "/api/voice/transcribe"):
        allowed.update({"http://localhost:3001", "http://127.0.0.1:3001"})
    if os.getenv("YANMIAN_DATA"):
        allowed = {None, os.environ["YANMIAN_ORIGIN"]}
    if (
        req.headers.get("sec-fetch-site") == "cross-site"
        or req.headers.get("origin") not in allowed
    ):
        return JSONResponse({"detail": "仅限本机访问"}, 403)
    if int(req.headers.get("content-length", "0")) > 11 * 1024**2:
        return JSONResponse({"detail": "文件过大，请上传 10 MB 以内的文件。"}, 413)
    response = await call_next(req)
    response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def invalid(req, exc):
    return JSONResponse({"detail": "请检查必填项、材料格式及字数。"}, 422)


def service_error(exc):
    from .budget import DailyLimit

    if isinstance(exc, DailyLimit):
        return "今日模型调用次数已达上限，请在北京时间零点后重试。"
    status = getattr(exc, "status_code", None)
    cause = exc.__cause__
    log.warning(
        "AI request failed (%s, status=%s, cause=%s)",
        type(exc).__name__,
        status,
        type(cause).__name__,
    )
    if isinstance(exc, (TimeoutError, APITimeoutError)) or isinstance(
        cause, httpx.TimeoutException
    ):
        return "模型响应超时，请检查网络后重试。"
    if isinstance(exc, APIConnectionError):
        return "无法连接模型服务，请检查网络或代理是否能访问 RayinAI，再重试。"
    if isinstance(exc, (FileNotFoundError, KeyError)) or status == 401:
        return "模型授权失败，请检查服务端密钥配置。"
    if status == 403:
        return "服务商拒绝访问，请检查账号和模型权限。"
    if status == 402:
        return "模型账户额度不足，请检查服务商余额。"
    if status == 429:
        return "模型请求受限，请检查额度或稍后重试。"
    if status == 404:
        return "未找到模型或接口，请检查服务端配置。"
    if isinstance(exc, ValueError):
        return "模型返回的内容不完整，请重新生成。"
    return "模型服务暂时不可用，请稍后重试。"


class Action(BaseModel):
    session_id: str = Field(pattern="^[a-f0-9]{32}$")


class Turn(Action):
    turn_id: str
    user_answer: str = Field(min_length=1, max_length=3000)


class Retry(Action):
    target_turn_id: str
    new_user_answer: str = Field(min_length=1, max_length=3000)


@app.get("/api/health")
async def health():
    return {"ok": True, "service": "yanmian"}


@app.post("/api/model-check")
async def model_check():
    # Only send a fixed probe to the configured provider, never a student draft.
    async with lock("model-check"):
        try:
            async with asyncio.timeout(32):
                reply = await agents.completion(
                    model=os.getenv("MODEL_PRECHECK", agents.MODEL),
                    messages=[{"role": "user", "content": "请只回复 OK"}],
                )
                if not reply.choices or not reply.choices[0].message.content:
                    raise ValueError("Empty reply")
        except Exception as exc:
            raise HTTPException(502, service_error(exc))
    return {"ok": True}


@app.get("/api/schools")
async def school_directory():
    return {"schools": schools.rows, "sources": schools.sources}


@app.post("/api/material")
async def parse(
    source: Source = Form(),
    file: UploadFile | None = File(None),
    text: str = Form("", max_length=60000),
):
    if file:
        data = await file.read(10 * 1024**2 + 1)
        if len(data) > 10 * 1024**2:
            raise HTTPException(400, "单个文件请控制在 10 MB 以内。")
        try:
            parts = await asyncio.to_thread(
                parse_file, file.filename or "", data, source
            )
        except Exception:
            raise HTTPException(
                400,
                "文件解析失败，请检查文件格式、加密状态或图片清晰度，也可以直接粘贴文字。",
            )
    else:
        parts = split(text, source)
    if len(parts) > 1000:
        raise HTTPException(400, "材料过长，请选取关键章节。")
    if not parts:
        raise HTTPException(400, "没有读到文字，扫描件请改用粘贴文本。")
    return parts


@app.post("/api/precheck")
async def precheck(data: engine.Prep):
    return await prepare(data)


@app.post("/api/precheck/stream")
async def prepare_stream(data: engine.Prep):
    async def updates():
        queue = asyncio.Queue()

        def notify(stage, completed):
            queue.put_nowait(
                (
                    "progress",
                    {"stage": stage, "completed": completed, "total": len(data.chunks)},
                )
            )

        async def worker():
            try:
                result = await prepare(data, notify)
                queue.put_nowait(("done", result))
            except HTTPException as exc:
                queue.put_nowait(("error", {"message": exc.detail}))
            except Exception as exc:
                service_error(exc)
                queue.put_nowait(
                    ("error", {"message": "未能保存预审单，材料仍在，请重试。"})
                )

        job = asyncio.create_task(worker())
        try:
            while True:
                try:
                    kind, payload = await asyncio.wait_for(queue.get(), timeout=10)
                except TimeoutError:
                    yield ": keep-alive\n\n"
                    continue
                yield event(kind, payload)
                if kind in ("done", "error"):
                    break
        finally:
            job.cancel()
            await asyncio.gather(job, return_exceptions=True)

    return StreamingResponse(
        updates(),
        media_type="text/event-stream",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-store, no-transform"},
    )


async def prepare(data, notify=None):
    count = 0
    if notify:
        notify("verify", 0)

    def reviewed(amount):
        nonlocal count
        count += amount
        notify("reading", count)

    material = [
        dict(
            id=f"chk_{i:02}",
            source=x.source,
            page=x.page,
            title=mask(x.title),
            content=mask(x.content),
        )
        for i, x in enumerate(data.chunks, 1)
    ]
    if any(not x["content"] for x in material):
        raise HTTPException(400, "请移除空白材料。")
    target = {k: mask(v) for k, v in data.target.model_dump().items()}
    target = schools.enrich(target)
    if notify:
        notify("reading", 0)
    try:
        async with asyncio.timeout(160):
            basics = (
                await agents.precheck(target, material, on_batch=reviewed)
                if notify
                else await agents.precheck(target, material)
            )
    except Exception as exc:
        raise HTTPException(502, service_error(exc))
    if notify:
        notify("planning", count)
    state = engine.initial()
    sid = uid()
    if notify:
        notify("saving", count)
    async with db.begin() as con:
        await con.execute(
            sessions.insert().values(
                id=sid,
                status="PRE_CHECK",
                target=target,
                state=state,
                basics=basics,
            )
        )
        await con.execute(chunks.insert(), [dict(sid=sid, data=x) for x in material])
    return {"id": sid, "chunks": public(material)}


def question(state, text):
    return dict(
        id=uid(),
        **{k: state[k] for k in ("phase", "role", "anchor", "layer")},
        question=text,
        answer=None,
        created=time(),
    )


@app.post("/api/start")
async def start(data: Action):
    sid = data.session_id
    async with lock(sid):
        s, _, _ = await read(sid)
        if s["status"] == "PRE_CHECK":
            state = engine.initial()
            async with db.begin() as con:
                await con.execute(
                    update(sessions)
                    .where(sessions.c.id == sid)
                    .values(status="IN_PROGRESS", started=time(), state=state)
                )
                await con.execute(
                    turns.insert().values(
                        sid=sid, data=question(state, engine.opening())
                    )
                )
    return {"id": sid}


async def generate(sid):
    try:
        s, m, h = await read(sid)
        async with asyncio.timeout(180):
            data = await agents.report(s, public(m), h)
        status = "READY"
    except Exception as exc:
        service_error(exc)
        status, data = "FAILED", None
    async with db.begin() as con:
        await con.execute(
            update(reports).where(reports.c.sid == sid).values(status=status, data=data)
        )


async def complete(s, m, h, closing, answered=False):
    sid = s["id"]
    s.update(status="FINISHED", ended=time(), closing=closing)
    async with db.begin() as con:
        if answered:
            await save_answer(con, sid, h[-1])
        await con.execute(update(sessions).where(sessions.c.id == sid).values(**s))
        await con.execute(
            reports.insert().values(
                sid=sid, status="GENERATING" if any(t["answer"] for t in h) else "EMPTY"
            )
        )
    if any(t["answer"] for t in h):
        spawn(generate(sid))
    return view(s, m, h)


async def save_answer(con, sid, t):
    seq = (
        select(turns.c.seq)
        .where(turns.c.sid == sid)
        .order_by(turns.c.seq.desc())
        .limit(1)
        .scalar_subquery()
    )
    await con.execute(update(turns).where(turns.c.seq == seq).values(data=t))


async def finish(sid, manual=False):
    async with lock(sid):
        s, m, h = await read(sid)
        if s["status"] == "IN_PROGRESS" and (
            manual or engine.expired(s["started"], time(), s["target"])
        ):
            return await complete(
                s,
                m,
                h,
                "本场模拟面试已结束。" if manual else "面试时间已到，本场面试结束。",
            )
        return view(s, m, h)


async def watch():
    while True:
        await asyncio.sleep(3)
        async with db.connect() as con:
            ids = (
                (
                    await con.execute(
                        select(sessions.c.id).where(
                            sessions.c.status == "IN_PROGRESS",
                            sessions.c.started <= time() - 950,
                        )
                    )
                )
                .scalars()
                .all()
            )
        for sid in ids:
            try:
                await finish(sid)
            except HTTPException:
                pass


@app.post("/api/finish")
async def end(data: Action):
    return await finish(data.session_id, True)


@app.get("/api/session/{sid}")
async def get(sid: str):
    return await finish(sid)


@app.get("/api/history")
async def history():
    async with db.connect() as con:
        records = (
            (
                await con.execute(
                    select(
                        sessions.c.id,
                        sessions.c.status,
                        sessions.c.created,
                        sessions.c.target,
                        sessions.c.started,
                    ).order_by(sessions.c.created.desc())
                )
            )
            .mappings()
            .all()
        )
        return [public_session(r) for r in records]


@app.delete("/api/session/{sid}")
async def remove(sid: str):
    async with lock(sid), db.begin() as con:
        for table in [chunks, turns, reports, retries]:
            await con.execute(delete(table).where(table.c.sid == sid))
        await con.execute(delete(sessions).where(sessions.c.id == sid))
    return {"ok": True}


def event(kind, data):
    return f"event: {kind}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


async def stream(data):
    sid = data.session_id
    async with lock(sid):
        s, m, h = await read(sid)
        if s["status"] != "IN_PROGRESS" or h[-1]["id"] != data.turn_id:
            yield event("done", view(s, m, h))
            return
        if engine.expired(s["started"], time(), s["target"]):
            yield event("done", await complete(s, m, h, "时间已到，本场面试结束。"))
            return
        t = h[-1]
        t["answer"] = mask(data.user_answer)
        try:
            async with asyncio.timeout(
                min(
                    75,
                    max(0.1, engine.budget(s["target"]) + 50 - (time() - s["started"])),
                )
            ):
                c = t["critique"] = await agents.judge(
                    t, t["answer"], m, target=s["target"], prior=h[:-1]
                )
                state, instruction = engine.decide(
                    s["state"],
                    c,
                    m,
                    s["basics"],
                    time() - s["started"],
                    len(h),
                    s["target"],
                )
                c.pop("followup_chunk_id", None)
                c.pop("next_focus", None)
                s["state"] = state
                t["action"] = state["action"]
                yield event("meta", dict(state=state, critique=c))
                text = ""
                if state["action"] != "END":
                    async for token in agents.speak(
                        state, instruction, s["target"], m, h
                    ):
                        text += token
                        yield event("token", {"text": token})
                    if not text.strip():
                        raise ValueError("Empty completion")
        except Exception as exc:
            if engine.expired(s["started"], time(), s["target"]):
                # The answer arrived on time. A late model response must not discard it.
                t["action"] = "END"
                yield event(
                    "done",
                    await complete(s, m, h, "时间已到，最后一轮回答已保存。", True),
                )
                return
            yield event("error", {"message": service_error(exc)})
            return
        if state["action"] in ("END", "CLOSE") or engine.expired(
            s["started"], time(), s["target"]
        ):
            yield event(
                "done",
                await complete(
                    s,
                    m,
                    h,
                    text if state["action"] == "CLOSE" else "本场面试到此结束。",
                    True,
                ),
            )
            return
        new = question(state, text)
        async with db.begin() as con:
            await save_answer(con, sid, t)
            await con.execute(turns.insert().values(sid=sid, data=new))
            await con.execute(
                update(sessions).where(sessions.c.id == sid).values(state=state)
            )
        yield event("done", view(s, m, h + [new]))


@app.post("/api/interview/turn")
async def respond(data: Turn):
    if not data.user_answer.strip():
        raise HTTPException(400, "请先填写回答。")
    await read(data.session_id)
    return StreamingResponse(
        stream(data),
        media_type="text/event-stream",
        headers={"X-Accel-Buffering": "no"},
    )


@app.get("/api/report/{sid}")
async def report(sid: str):
    async with db.connect() as con:
        r = (
            (await con.execute(select(reports).where(reports.c.sid == sid)))
            .mappings()
            .first()
        )
        if not r:
            raise HTTPException(404, "请先结束面试。")
        return r


@app.post("/api/regenerate")
async def regenerate(data: Action):
    sid = data.session_id
    async with db.begin() as con:
        changed = await con.execute(
            update(reports)
            .where(reports.c.sid == sid, reports.c.status == "FAILED")
            .values(status="GENERATING")
        )
    if changed.rowcount:
        spawn(generate(sid))
    return {"ok": True}


@app.post("/api/interview/retry-turn")
async def retry(data: Retry):
    sid = data.session_id
    async with lock(sid):
        s, m, h = await read(sid)
        t = next((t for t in h if t["id"] == data.target_turn_id and t["answer"]), None)
        answer = mask(data.new_user_answer.strip())
        if not answer or not t or s["status"] != "FINISHED":
            raise HTTPException(400, "请从已结束的面试中选择一道答过的题目。")
        index = h.index(t)
        rubric = await practice.rubric(sid, index + 1)
        try:
            c = await agents.judge(
                t, answer, m, True, target=s["target"], prior=h[:index], rubric=rubric
            )
        except Exception as exc:
            raise HTTPException(502, service_error(exc))
        result = dict(
            passed=c["quality"] in ("solid", "honest_limit")
            and not c["bluff_detected"]
            and c["criterion_met"],
            coach_feedback=c["retry_feedback"] or c["critique_note"],
        )
        async with db.begin() as con:
            await con.execute(
                retries.insert().values(
                    sid=sid,
                    data=dict(
                        **result,
                        critique=c,
                        answer=answer,
                        turn_id=t["id"],
                        created=time(),
                    ),
                )
            )
        return result


class DrillAnswer(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    answer: str = Field(min_length=1, max_length=3000)
    category: str = Field(min_length=1, max_length=20)


@app.post("/api/practice/drills")
async def submit_drill(data: DrillAnswer):
    # Standalone practice never opens an interview or changes its score.
    phase = {
        "自我介绍": 1,
        "专业基础": 2,
        "英语表达": 3,
        "报考动机": 5,
        "自选题目": 2,
    }.get(data.category)
    question = mask(data.question.strip())
    answer = mask(data.answer.strip())
    if not phase or not question or not answer:
        raise HTTPException(400, "请选择练习方向并填写题目和回答。")
    task = dict(question=question, phase=phase, layer=0, anchor=None)
    try:
        async with asyncio.timeout(75):
            critique = await agents.judge(
                task,
                answer,
                [],
                retry=True,
                rubric={
                    "task": data.category,
                    "criterion": "回应题目核心要求，结合具体事实、例子或推理说明。自我介绍只需简洁清楚，英文题用英语。不要求有科研经历。",
                },
            )
    except Exception as exc:
        raise HTTPException(502, service_error(exc))
    record = dict(
        id=uid(),
        category=data.category,
        question=question,
        answer=answer,
        created=time(),
        passed=critique["criterion_met"]
        and critique["quality"] in ("solid", "honest_limit")
        and not critique["bluff_detected"],
        feedback=critique["retry_feedback"] or critique["critique_note"],
    )
    async with db.begin() as con:
        await con.execute(drills.insert().values(sid=record["id"], data=record))
    return record


@app.get("/api/practice/drills")
async def drill_history(offset: int = 0):
    async with db.connect() as con:
        rows = await con.scalars(
            select(drills.c.data)
            .order_by(drills.c.seq.desc())
            .limit(21)
            .offset(max(0, offset))
        )
        items = rows.all()
    return {"items": items[:20], "more": len(items) > 20}


@app.delete("/api/practice/drills/{record_id}")
async def remove_drill(record_id: str):
    async with db.begin() as con:
        await con.execute(drills.delete().where(drills.c.sid == record_id))
    return {"ok": True}
