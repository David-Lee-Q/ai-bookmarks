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
    db.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id         TEXT PRIMARY KEY,
            username   TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at INTEGER NOT NULL
        )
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

app = FastAPI(title="AI Cloud Bookmarks Auth", lifespan=lifespan)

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

# Serve static frontend files (must be after all API routes)
_STATIC = os.environ.get("STATIC_DIR", "/workspace")
app.mount("/", StaticFiles(directory=_STATIC, html=True), name="static")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=3001)
