import hashlib
import os
import time
import json
import sqlite3
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from jose import JWTError, jwt
import uvicorn

# ---------- config ----------
DB_PATH = os.environ.get("DB_PATH", "/workspace/data/aibm.db")
JWT_SECRET = os.environ.get("JWT_SECRET", "aibm-dev-secret-change-in-production")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_HOURS = 72

# ---------- db ----------
def get_db() -> sqlite3.Connection:
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn

def init_db():
    db = get_db()
    db.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id         TEXT PRIMARY KEY,
            username   TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS folders (
            id         TEXT PRIMARY KEY,
            user_id    TEXT NOT NULL REFERENCES users(id),
            name       TEXT NOT NULL,
            parent_id  TEXT,
            color      TEXT DEFAULT '',
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS bookmarks (
            id         TEXT PRIMARY KEY,
            user_id    TEXT NOT NULL REFERENCES users(id),
            url        TEXT NOT NULL,
            title      TEXT DEFAULT '',
            folder_id  TEXT,
            click_count INTEGER DEFAULT 0,
            added_at   INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_bookmarks_user ON bookmarks(user_id);
        CREATE INDEX IF NOT EXISTS idx_folders_user ON folders(user_id);
    """)
    db.commit()
    db.close()

# ---------- auth ----------
def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode()).hexdigest()

def create_token(user_id: str, username: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRE_HOURS)
    payload = {"sub": user_id, "usr": username, "exp": expire}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

def verify_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return payload
    except JWTError:
        raise HTTPException(status_code=401, detail="invalid token")

# ---------- app ----------
@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield

app = FastAPI(title="AI Cloud Bookmarks API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------- models ----------
class AuthRequest(BaseModel):
    username: str
    password: str

class SyncBookmark(BaseModel):
    id: str
    url: str
    title: str = ""
    folder_id: Optional[str] = None
    folder: str = ""       # extension-side folder name
    click_count: int = 0
    added_at: int = 0

class SyncFolder(BaseModel):
    id: str
    name: str
    parent_id: Optional[str] = None
    color: str = ""
    created_at: int = 0

class SyncRequest(BaseModel):
    bookmarks: list[SyncBookmark] = []
    folders: list[SyncFolder] = []

class SyncResponse(BaseModel):
    bookmarks: list[dict]
    folders: list[dict]

class TokenResponse(BaseModel):
    token: str
    user_id: str
    username: str

# ---------- helpers ----------
def get_user_id(request: Request) -> str:
    auth = request.headers.get("authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="missing token")
    payload = verify_token(auth[7:])
    return payload["sub"]

def gen_id() -> str:
    return str(uuid.uuid4())

# ---------- routes ----------
@app.get("/api/health")
def health():
    return {"ok": True, "time": int(time.time() * 1000)}

@app.post("/api/auth/register", response_model=TokenResponse)
def register(req: AuthRequest):
    db = get_db()
    try:
        if len(req.username) < 2:
            raise HTTPException(400, "username too short")
        if len(req.password) < 4:
            raise HTTPException(400, "password too short")

        existing = db.execute("SELECT id FROM users WHERE username=?", (req.username,)).fetchone()
        if existing:
            raise HTTPException(409, "username already exists")

        uid = gen_id()
        ph = hash_password(req.password)
        now = int(time.time() * 1000)
        db.execute("INSERT INTO users (id, username, password_hash, created_at) VALUES (?,?,?,?)",
                   (uid, req.username, ph, now))
        db.commit()

        token = create_token(uid, req.username)
        return {"token": token, "user_id": uid, "username": req.username}
    finally:
        db.close()

@app.post("/api/auth/login", response_model=TokenResponse)
def login(req: AuthRequest):
    db = get_db()
    try:
        row = db.execute("SELECT id, username, password_hash FROM users WHERE username=?",
                         (req.username,)).fetchone()
        if not row:
            raise HTTPException(401, "invalid credentials")
        if row["password_hash"] != hash_password(req.password):
            raise HTTPException(401, "invalid credentials")

        token = create_token(row["id"], row["username"])
        return {"token": token, "user_id": row["id"], "username": row["username"]}
    finally:
        db.close()

@app.post("/api/sync", response_model=SyncResponse)
def sync(req: SyncRequest, request: Request):
    uid = get_user_id(request)
    db = get_db()
    try:
        # --- folders ---
        existing_folders = {
            r["id"]: dict(r) for r in
            db.execute("SELECT id, name, parent_id, color, created_at FROM folders WHERE user_id=?", (uid,)).fetchall()
        }
        req_folder_names = {f.name: f for f in req.folders if f.name}

        # Merge folders: add new, skip duplicates by name
        for f in req.folders:
            if f.id in existing_folders:
                continue
            # Check if folder with same name exists
            dup = db.execute("SELECT id FROM folders WHERE user_id=? AND name=?", (uid, f.name)).fetchone()
            if dup:
                continue
            fid = f.id or gen_id()
            db.execute("INSERT INTO folders (id, user_id, name, parent_id, color, created_at) VALUES (?,?,?,?,?,?)",
                       (fid, uid, f.name, f.parent_id, f.color, f.created_at or int(time.time()*1000)))
            existing_folders[fid] = {"id": fid, "name": f.name, "parent_id": f.parent_id,
                                      "color": f.color, "created_at": f.created_at}

        # --- bookmarks ---
        existing_urls = set()
        for r in db.execute("SELECT url FROM bookmarks WHERE user_id=?", (uid,)).fetchall():
            existing_urls.add(r["url"])

        # Build folder name→id map for extension bookmarks
        fd_name_map = {r["name"]: r["id"] for r in existing_folders.values()}

        for b in req.bookmarks:
            if b.url in existing_urls:
                continue
            fid = b.folder_id
            if not fid and b.folder and b.folder in fd_name_map:
                fid = fd_name_map[b.folder]
            bid = b.id or gen_id()
            db.execute("INSERT INTO bookmarks (id, user_id, url, title, folder_id, click_count, added_at) VALUES (?,?,?,?,?,?,?)",
                       (bid, uid, b.url, b.title, fid, b.click_count, b.added_at or int(time.time()*1000)))
            existing_urls.add(b.url)

        db.commit()

        # Return merged result
        all_folders = [dict(r) for r in
                       db.execute("SELECT id, name, parent_id, color, created_at FROM folders WHERE user_id=?", (uid,)).fetchall()]
        all_bm = [dict(r) for r in
                  db.execute("SELECT id, url, title, folder_id, click_count, added_at FROM bookmarks WHERE user_id=?", (uid,)).fetchall()]

        return {"bookmarks": all_bm, "folders": all_folders}
    finally:
        db.close()

@app.get("/api/data")
def get_data(request: Request):
    uid = get_user_id(request)
    db = get_db()
    try:
        folders = [dict(r) for r in
                   db.execute("SELECT id, name, parent_id, color, created_at FROM folders WHERE user_id=?", (uid,)).fetchall()]
        bookmarks = [dict(r) for r in
                     db.execute("SELECT id, url, title, folder_id, click_count, added_at FROM bookmarks WHERE user_id=?", (uid,)).fetchall()]
        return {"bookmarks": bookmarks, "folders": folders}
    finally:
        db.close()

# Serve static frontend files (must be after all API routes)
import os as _os
_STATIC = _os.environ.get("STATIC_DIR", "/workspace")
app.mount("/", StaticFiles(directory=_STATIC, html=True), name="static")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=3001)
