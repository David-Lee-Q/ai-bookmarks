import hashlib
import os
import time
import sqlite3
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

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
            created_at INTEGER NOT NULL,
            updated_at INTEGER DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS bookmarks (
            id         TEXT PRIMARY KEY,
            user_id    TEXT NOT NULL REFERENCES users(id),
            url        TEXT NOT NULL,
            title      TEXT DEFAULT '',
            folder_id  TEXT,
            click_count INTEGER DEFAULT 0,
            added_at   INTEGER NOT NULL,
            updated_at INTEGER DEFAULT 0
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
    folder_id: str | None = None
    folder: str = ""
    click_count: int = 0
    added_at: int = 0
    updated_at: int = 0

class SyncFolder(BaseModel):
    id: str
    name: str
    parent_id: str | None = None
    color: str = ""
    created_at: int = 0
    updated_at: int = 0

class SyncRequest(BaseModel):
    bookmarks: list[SyncBookmark] = []
    folders: list[SyncFolder] = []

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

now_ms = lambda: int(time.time() * 1000)

# ---------- routes ----------
@app.get("/api/health")
def health():
    return {"ok": True, "time": now_ms()}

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
        db.execute("INSERT INTO users (id, username, password_hash, created_at) VALUES (?,?,?,?)",
                   (uid, req.username, ph, now_ms()))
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
        if not row or row["password_hash"] != hash_password(req.password):
            raise HTTPException(401, "invalid credentials")
        token = create_token(row["id"], row["username"])
        return {"token": token, "user_id": row["id"], "username": row["username"]}
    finally:
        db.close()

@app.post("/api/sync")
def sync(req: SyncRequest, request: Request):
    uid = get_user_id(request)
    db = get_db()
    try:
        # --- merge folders: last-write-wins ---
        server_folders = {r["id"]: dict(r) for r in
            db.execute("SELECT id,name,parent_id,color,created_at,COALESCE(updated_at,0) as updated_at FROM folders WHERE user_id=?", (uid,)).fetchall()}
        req_folder_ids = set()
        fd_name_map = {r["name"]: r["id"] for r in server_folders.values()}
        for f in req.folders:
            req_folder_ids.add(f.id)
            uat = f.updated_at or now_ms()
            existing = server_folders.get(f.id)
            if existing and existing["updated_at"] >= uat:
                continue
            db.execute("INSERT INTO folders (id,user_id,name,parent_id,color,created_at,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET user_id=?,name=?,parent_id=?,color=?,updated_at=?,created_at=? WHERE folders.updated_at < ?",
                       (f.id, uid, f.name, f.parent_id, f.color, f.created_at or uat, uat, uid, f.name, f.parent_id, f.color, uat, f.created_at or uat, uat))
        for fid in list(server_folders.keys()):
            if fid not in req_folder_ids:
                db.execute("DELETE FROM folders WHERE id=? AND user_id=?", (fid, uid))
        fd_name_map = {r["name"]: r["id"] for r in
            db.execute("SELECT id,name FROM folders WHERE user_id=?", (uid,)).fetchall()}

        # --- merge bookmarks: last-write-wins ---
        server_bms = {r["id"]: dict(r) for r in
            db.execute("SELECT id,url,title,folder_id,click_count,added_at,COALESCE(updated_at,0) as updated_at FROM bookmarks WHERE user_id=?", (uid,)).fetchall()}
        req_bm_ids = set()
        for b in req.bookmarks:
            req_bm_ids.add(b.id)
            fid = b.folder_id
            if not fid and b.folder and b.folder in fd_name_map:
                fid = fd_name_map[b.folder]
            uat = b.updated_at or now_ms()
            existing = server_bms.get(b.id)
            if existing and existing["updated_at"] >= uat:
                continue
            db.execute("INSERT INTO bookmarks (id,user_id,url,title,folder_id,click_count,added_at,updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET user_id=?,url=?,title=?,folder_id=?,click_count=?,updated_at=?,added_at=? WHERE bookmarks.updated_at < ?",
                       (b.id, uid, b.url, b.title, fid, b.click_count, b.added_at or uat, uat, uid, b.url, b.title, fid, b.click_count, uat, b.added_at or uat, uat))
        for bid in list(server_bms.keys()):
            if bid not in req_bm_ids:
                db.execute("DELETE FROM bookmarks WHERE id=? AND user_id=?", (bid, uid))

        db.commit()
        return {
            "folders": [dict(r) for r in db.execute("SELECT id,name,parent_id,color,created_at,COALESCE(updated_at,0) as updated_at FROM folders WHERE user_id=?", (uid,)).fetchall()],
            "bookmarks": [dict(r) for r in db.execute("SELECT id,url,title,folder_id,click_count,added_at,COALESCE(updated_at,0) as updated_at FROM bookmarks WHERE user_id=?", (uid,)).fetchall()]
        }
    finally:
        db.close()

@app.get("/api/data")
def get_data(request: Request):
    uid = get_user_id(request)
    db = get_db()
    try:
        return {
            "folders": [dict(r) for r in db.execute("SELECT id,name,parent_id,color,created_at,COALESCE(updated_at,0) as updated_at FROM folders WHERE user_id=?", (uid,)).fetchall()],
            "bookmarks": [dict(r) for r in db.execute("SELECT id,url,title,folder_id,click_count,added_at,COALESCE(updated_at,0) as updated_at FROM bookmarks WHERE user_id=?", (uid,)).fetchall()]
        }
    finally:
        db.close()

# Serve static frontend files (must be after all API routes)
_STATIC = os.environ.get("STATIC_DIR", "/workspace")
app.mount("/", StaticFiles(directory=_STATIC, html=True), name="static")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=3001)
