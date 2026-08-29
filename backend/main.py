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
            updated_at INTEGER DEFAULT 0,
            deleted_at INTEGER DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS bookmarks (
            id         TEXT PRIMARY KEY,
            user_id    TEXT NOT NULL REFERENCES users(id),
            url        TEXT NOT NULL,
            title      TEXT DEFAULT '',
            folder_id  TEXT,
            click_count INTEGER DEFAULT 0,
            added_at   INTEGER NOT NULL,
            updated_at INTEGER DEFAULT 0,
            deleted_at INTEGER DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_bookmarks_user ON bookmarks(user_id);
        CREATE INDEX IF NOT EXISTS idx_folders_user ON folders(user_id);
    """)
    try:
        db.execute("ALTER TABLE folders ADD COLUMN deleted_at INTEGER DEFAULT 0")
    except sqlite3.OperationalError:
        pass
    try:
        db.execute("ALTER TABLE bookmarks ADD COLUMN deleted_at INTEGER DEFAULT 0")
    except sqlite3.OperationalError:
        pass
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
    deleted_bookmark_ids: list[str] = []
    deleted_folder_ids: list[str] = []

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
    srv_time = now_ms()
    db = get_db()
    try:
        # --- soft-delete folders ---
        if req.deleted_folder_ids:
            placeholders = ','.join('?' for _ in req.deleted_folder_ids)
            db.execute(f"UPDATE folders SET deleted_at=?, updated_at=? WHERE id IN ({placeholders}) AND user_id=? AND deleted_at = 0",
                       [srv_time, srv_time] + req.deleted_folder_ids + [uid])

        # --- upsert folders: insert or update, server timestamp wins ---
        fd_name_map = {r["name"]: r["id"] for r in
            db.execute("SELECT id,name FROM folders WHERE user_id=? AND deleted_at = 0", (uid,)).fetchall()}
        for f in req.folders:
            existing = db.execute("SELECT id, updated_at, deleted_at FROM folders WHERE id=? AND user_id=?", (f.id, uid)).fetchone()
            if existing:
                if existing["deleted_at"] > 0:
                    # stale client copy (older than the deletion) must not resurrect the folder
                    if (f.updated_at or 0) <= existing["deleted_at"]:
                        continue
                    db.execute("UPDATE folders SET name=?, parent_id=?, color=?, created_at=?, updated_at=?, deleted_at=0 WHERE id=? AND user_id=?",
                               (f.name, f.parent_id, f.color, f.created_at or srv_time, srv_time, f.id, uid))
                else:
                    db.execute("UPDATE folders SET name=?, parent_id=?, color=?, updated_at=? WHERE id=? AND user_id=?",
                               (f.name, f.parent_id, f.color, srv_time, f.id, uid))
            else:
                db.execute("INSERT INTO folders (id,user_id,name,parent_id,color,created_at,updated_at,deleted_at) VALUES (?,?,?,?,?,?,?,?)",
                           (f.id, uid, f.name, f.parent_id, f.color, f.created_at or srv_time, srv_time, 0))
        fd_name_map = {r["name"]: r["id"] for r in
            db.execute("SELECT id,name FROM folders WHERE user_id=? AND deleted_at = 0", (uid,)).fetchall()}

        # --- soft-delete bookmarks ---
        if req.deleted_bookmark_ids:
            placeholders = ','.join('?' for _ in req.deleted_bookmark_ids)
            db.execute(f"UPDATE bookmarks SET deleted_at=?, updated_at=? WHERE id IN ({placeholders}) AND user_id=? AND deleted_at = 0",
                       [srv_time, srv_time] + req.deleted_bookmark_ids + [uid])

        # --- upsert bookmarks: insert or update, server timestamp wins ---
        for b in req.bookmarks:
            fid = b.folder_id
            if not fid and b.folder and b.folder in fd_name_map:
                fid = fd_name_map[b.folder]
            existing = db.execute("SELECT id, updated_at, deleted_at FROM bookmarks WHERE id=? AND user_id=?", (b.id, uid)).fetchone()
            if existing:
                if existing["deleted_at"] > 0:
                    # stale client copy (older than the deletion) must not resurrect the bookmark
                    if (b.updated_at or 0) <= existing["deleted_at"]:
                        continue
                    db.execute("UPDATE bookmarks SET url=?, title=?, folder_id=?, click_count=?, added_at=?, updated_at=?, deleted_at=0 WHERE id=? AND user_id=?",
                               (b.url, b.title, fid, b.click_count, b.added_at or srv_time, srv_time, b.id, uid))
                else:
                    db.execute("UPDATE bookmarks SET url=?, title=?, folder_id=?, click_count=?, updated_at=? WHERE id=? AND user_id=?",
                               (b.url, b.title, fid, b.click_count, srv_time, b.id, uid))
            else:
                db.execute("INSERT INTO bookmarks (id,user_id,url,title,folder_id,click_count,added_at,updated_at,deleted_at) VALUES (?,?,?,?,?,?,?,?,?)",
                           (b.id, uid, b.url, b.title, fid, b.click_count, b.added_at or srv_time, srv_time, 0))

        # --- drop dangling references to folders that are deleted or unknown ---
        db.execute("UPDATE folders SET parent_id=NULL WHERE user_id=? AND deleted_at=0 AND parent_id IS NOT NULL "
                   "AND parent_id NOT IN (SELECT id FROM folders WHERE user_id=? AND deleted_at=0)", (uid, uid))
        db.execute("UPDATE bookmarks SET folder_id=NULL WHERE user_id=? AND deleted_at=0 AND folder_id IS NOT NULL "
                   "AND folder_id NOT IN (SELECT id FROM folders WHERE user_id=? AND deleted_at=0)", (uid, uid))

        db.commit()
        return {
            "folders": [dict(r) for r in db.execute("SELECT id,name,parent_id,color,created_at,COALESCE(updated_at,0) as updated_at FROM folders WHERE user_id=? AND deleted_at = 0", (uid,)).fetchall()],
            "bookmarks": [dict(r) for r in db.execute("SELECT id,url,title,folder_id,click_count,added_at,COALESCE(updated_at,0) as updated_at FROM bookmarks WHERE user_id=? AND deleted_at = 0", (uid,)).fetchall()]
        }
    finally:
        db.close()

@app.get("/api/data")
def get_data(request: Request):
    uid = get_user_id(request)
    db = get_db()
    try:
        return {
            "folders": [dict(r) for r in db.execute("SELECT id,name,parent_id,color,created_at,COALESCE(updated_at,0) as updated_at FROM folders WHERE user_id=? AND deleted_at = 0", (uid,)).fetchall()],
            "bookmarks": [dict(r) for r in db.execute("SELECT id,url,title,folder_id,click_count,added_at,COALESCE(updated_at,0) as updated_at FROM bookmarks WHERE user_id=? AND deleted_at = 0", (uid,)).fetchall()]
        }
    finally:
        db.close()

# Serve static frontend files (must be after all API routes)
_STATIC = os.environ.get("STATIC_DIR", "/workspace")
app.mount("/", StaticFiles(directory=_STATIC, html=True), name="static")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=3001)
