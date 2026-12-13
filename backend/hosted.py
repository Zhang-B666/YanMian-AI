"""Single-process entry point for a private, invite-only deployment."""

import asyncio
import hashlib
import os
import re
import secrets
import sqlite3
from collections import OrderedDict, deque
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path
from time import time

from app import budget, main
from app.db import AccountDatabase, account_db, db
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response
from jinja2 import Environment, FileSystemLoader, select_autoescape
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool
from starlette.middleware.trustedhost import TrustedHostMiddleware

ROOT = Path(os.environ["YANMIAN_DATA"]).resolve()
ORIGIN = os.environ["YANMIAN_ORIGIN"]
if not re.fullmatch(r"https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?", ORIGIN) or not isinstance(
    db, AccountDatabase
):
    raise RuntimeError("Hosted mode requires HTTPS and an isolated data directory")
COOKIE = "__Host-yanmian"
LIFE = 7 * 86400
template = Environment(
    loader=FileSystemLoader(Path(__file__).parent), autoescape=select_autoescape()
).get_template("account.html")
connect = budget.connect


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def password_hash(password, salt):
    return hashlib.scrypt(
        password.encode(), salt=salt, n=2**15, r=8, p=3, maxmem=67108864
    )


def initialize():
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    with connect() as c:
        c.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, salt BLOB, password BLOB,
            admin INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1);
        CREATE TABLE IF NOT EXISTS invitations (
            token TEXT PRIMARY KEY, admin INTEGER, expires INTEGER);
        CREATE TABLE IF NOT EXISTS logins (
            token TEXT PRIMARY KEY, uid INTEGER, expires INTEGER);
        CREATE TABLE IF NOT EXISTS usage (
            day INTEGER, uid INTEGER, calls INTEGER, PRIMARY KEY(day,uid));
        """)
        c.execute("DELETE FROM logins WHERE expires <= ?", (time(),))
        c.execute("DELETE FROM invitations WHERE expires <= ?", (time(),))
        if not c.execute("SELECT 1 FROM users WHERE admin=1").fetchone():
            h = os.environ["ADMIN_INVITE_SHA256"]
            if not re.fullmatch("[a-f0-9]{64}", h):
                raise ValueError("Invalid bootstrap code hash")
            c.execute("DELETE FROM invitations WHERE admin=1 AND token != ?", (h,))
            c.execute(
                "INSERT OR IGNORE INTO invitations VALUES(?,1,?)",
                (h, float(os.environ.get("ADMIN_INVITE_EXPIRES", time() + 2 * 86400))),
            )
        return [r[0] for r in c.execute("SELECT id FROM users")]


def authenticate(token):
    if not token:
        return None
    with connect() as c:
        return c.execute(
            "SELECT u.id,u.name,u.admin FROM logins l JOIN users u ON l.uid=u.id "
            "WHERE l.token=? AND l.expires>? AND u.active=1",
            (digest(token), time()),
        ).fetchone()


def authorize(name, password, invite):
    if not re.fullmatch(r"[\w.-]{3,32}", name) or not 10 <= len(password) <= 128:
        return None
    with connect() as c:
        if invite is not None:
            row = c.execute(
                "SELECT admin FROM invitations WHERE token=? AND expires>?",
                (digest(invite), time()),
            ).fetchone()
            if not row:
                return None
            salt = secrets.token_bytes(16)
            hashed = password_hash(password, salt)
            c.execute("BEGIN IMMEDIATE")
            if (
                c.execute(
                    "DELETE FROM invitations WHERE token=? AND expires>?",
                    (digest(invite), time()),
                ).rowcount
                != 1
            ):
                return None
            uid = c.execute(
                "INSERT INTO users(name,salt,password,admin) VALUES(?,?,?,?)",
                (name, salt, hashed, row[0]),
            ).lastrowid
        else:
            row = c.execute(
                "SELECT id,salt,password FROM users WHERE name=? AND active=1", (name,)
            ).fetchone()
            hashed = password_hash(password, row[1] if row else bytes(16))
            if not row or not secrets.compare_digest(hashed, row[2]):
                return None
            uid = row[0]
        token = secrets.token_urlsafe(32)
        c.execute("DELETE FROM logins WHERE expires <= ?", (time(),))
        c.execute(
            "INSERT INTO logins VALUES(?,?,?)", (digest(token), uid, time() + LIFE)
        )
        return uid, token


def manage(action, uid):
    with connect() as c:
        invitation = None
        if action == "invite":
            invitation = secrets.token_urlsafe(16)
            c.execute(
                "INSERT INTO invitations VALUES(?,0,?)",
                (digest(invitation), time() + 2 * 86400),
            )
        if action == "revoke":
            c.execute("DELETE FROM invitations WHERE admin=0")
        if (
            action in ("enable", "disable")
            and c.execute(
                "UPDATE users SET active=? WHERE id=? AND admin=0",
                (int(action == "enable"), uid),
            ).rowcount
        ):
            c.execute("DELETE FROM logins WHERE uid=?", (uid,))
        rows = c.execute(
            "SELECT u.id,name,admin,active,COALESCE(calls,0) FROM users u "
            "LEFT JOIN usage a ON a.day=? AND u.id=a.uid ORDER BY u.id",
            (int((time() + 28800) // 86400),),
        ).fetchall()
        return {"code": invitation, "rows": rows}


@asynccontextmanager
async def lifespan(app):
    app.state.engines = {}
    app.state.init_lock = asyncio.Lock()
    app.state.login_gate = asyncio.Semaphore(2)
    async with AsyncExitStack() as stack:
        app.state.stack = stack
        for uid in initialize():
            await open_account(uid)
        yield


async def open_account(uid):
    async with app.state.init_lock:
        if uid not in app.state.engines:
            engine = create_async_engine(
                f"sqlite+aiosqlite:///{ROOT / f'user-{int(uid)}.sqlite'}",
                poolclass=NullPool,
                hide_parameters=True,
            )
            token = account_db.set(engine)
            who = budget.account.set(uid)
            try:
                # Each timer and the report tasks it spawns inherit this account.
                await app.state.stack.enter_async_context(main.lifespan(main.app))
                app.state.engines[uid] = engine
                app.state.stack.callback(bind_account, uid)
            finally:
                account_db.reset(token)
                budget.account.reset(who)
        return app.state.engines[uid]


def bind_account(uid):
    account_db.set(app.state.engines[uid])
    budget.account.set(uid)


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])
recent = OrderedDict()


def limited(key, maximum, seconds):
    now = time()
    times = recent.setdefault(key, deque())
    recent.move_to_end(key)
    if len(recent) > 4096:
        recent.popitem(last=False)
    while times and times[0] <= now - seconds:
        times.popleft()
    if len(times) >= maximum:
        return True
    times.append(now)
    return False


@app.middleware("http")
async def check(request: Request, call_next):
    path = request.url.path
    if request.headers.get("host", "").split(":")[0] not in ("localhost", "127.0.0.1"):
        return Response(status_code=400)
    if request.method not in ("GET", "HEAD") and (
        request.headers.get("origin") != ORIGIN
        or request.headers.get("sec-fetch-site", "same-origin")
        not in ("same-origin", "none")
    ):
        return JSONResponse({"detail": "请在本站提交。"}, status_code=403)
    if path in ("/login", "/join") and request.method == "POST":
        if limited(("login", request.client.host), 15, 60):
            return page(error="尝试过于频繁，请一分钟后再试。", join=path == "/join")
    if path.startswith("/api/") and path != "/api/health":
        user = await asyncio.to_thread(authenticate, request.cookies.get(COOKIE))
        if not user:
            return JSONResponse({"detail": "请重新登录。"}, status_code=401)
        if request.method == "POST" and limited(("submit", user[0]), 45, 60):
            return JSONResponse({"detail": "提交过于频繁，请稍后重试。"}, status_code=429)
        await open_account(user[0])
        bind_account(user[0])
    response = await call_next(request)
    response.headers["Cache-Control"] = "private, no-store"
    return response


@app.get("/_session")
async def session(request: Request):
    if await asyncio.to_thread(authenticate, request.cookies.get(COOKIE)):
        return Response(status_code=204)
    return RedirectResponse("/login", 303)


def page(**kw):
    return HTMLResponse(template.render(**kw))


@app.api_route("/login", methods=["GET", "POST"])
@app.api_route("/join", methods=["GET", "POST"])
async def login(request: Request):
    joining = request.url.path == "/join"
    if request.method == "GET":
        if await asyncio.to_thread(authenticate, request.cookies.get(COOKIE)):
            return RedirectResponse("/account", 303)
        return page(join=joining)
    form = await request.form(max_fields=5, max_files=0)
    name = str(form.get("name", "")).strip().casefold()
    password = str(form.get("password", ""))
    invite = str(form.get("code", "")).strip() if joining else None
    async with app.state.login_gate:
        try:
            result = await asyncio.to_thread(authorize, name, password, invite)
        except sqlite3.IntegrityError:
            result = None
    if not result:
        return page(
            join=joining,
            name=name[:32],
            error="请检查邀请码和账号名，邀请码仅可使用一次。"
            if joining
            else "账号或密码有误，或账号已停用。",
        )
    uid, token = result
    await open_account(uid)
    response = RedirectResponse("/account" if joining else "/", 303)
    response.set_cookie(
        COOKIE, token, max_age=LIFE, secure=True, httponly=True, samesite="lax"
    )
    response.headers["Clear-Site-Data"] = '"storage"'
    return response


@app.api_route("/account", methods=["GET", "POST"])
async def account(request: Request):
    user = await asyncio.to_thread(authenticate, request.cookies.get(COOKIE))
    if not user:
        return RedirectResponse("/login", 303)
    if not user[2]:
        return (
            Response(status_code=403) if request.method == "POST" else page(user=user)
        )
    form = (
        await request.form(max_fields=3, max_files=0)
        if request.method == "POST"
        else {}
    )
    info = await asyncio.to_thread(
        manage, str(form.get("action", "")), str(form.get("uid", ""))
    )
    return page(user=user, **info)


@app.post("/logout")
async def logout(request: Request):
    with connect() as c:
        c.execute(
            "DELETE FROM logins WHERE token=?",
            (digest(request.cookies.get(COOKIE, "")),),
        )
    response = RedirectResponse("/login", 303)
    response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="lax")
    response.headers["Clear-Site-Data"] = '"storage", "cache"'
    return response


app.mount("/", main.app)
