from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv
from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

try:
    from pypdf import PdfReader, PdfWriter
except ImportError:  # PDF parsing is optional until the dependency is installed.
    PdfReader = PdfWriter = None

try:
    from sarvamai import SarvamAI
except ImportError:
    SarvamAI = None

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")
API_KEY = os.getenv("SARVAM_API_KEY", "").strip()
DB_PATH = Path(os.getenv("DATABASE_PATH", str(ROOT / "data" / "clariv.sqlite3")))
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", str(ROOT / "data" / "uploads")))
TOKEN_SECRET = os.getenv("TOKEN_SECRET", "local-clariv-secret-change-this-before-deploying").encode()
MAX_UPLOAD_BYTES = 100 * 1024 * 1024
MAX_PDF_PAGES = 500
LANGUAGES = {
    "English": "en-IN", "Assamese": "as-IN", "Bengali": "bn-IN", "Bodo": "brx-IN", "Dogri": "doi-IN",
    "Gujarati": "gu-IN", "Hindi": "hi-IN", "Kannada": "kn-IN", "Kashmiri": "ks-IN", "Konkani": "kok-IN",
    "Maithili": "mai-IN", "Malayalam": "ml-IN", "Manipuri": "mni-IN", "Marathi": "mr-IN", "Nepali": "ne-IN",
    "Odia": "od-IN", "Punjabi": "pa-IN", "Sanskrit": "sa-IN", "Santali": "sat-IN", "Sindhi": "sd-IN",
    "Tamil": "ta-IN", "Telugu": "te-IN", "Urdu": "ur-IN",
}
MAYURA_LANGS = {"English", "Bengali", "Gujarati", "Hindi", "Kannada", "Malayalam", "Marathi", "Odia", "Punjabi", "Tamil", "Telugu"}
TTS_LANGS = MAYURA_LANGS

app = FastAPI(title="Clariv API", version="1.0.0", description="Reading, learning and Sarvam AI services")
origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


def connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_PATH, timeout=15)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def init_db() -> None:
    with connect() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
          salt TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tokens (
          token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS progress (
          user_id TEXT NOT NULL, book_id TEXT NOT NULL, percent REAL NOT NULL DEFAULT 0,
          position INTEGER NOT NULL DEFAULT 0, minutes INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL, PRIMARY KEY(user_id, book_id)
        );
        CREATE TABLE IF NOT EXISTS bookmarks (
          id TEXT PRIMARY KEY, user_id TEXT NOT NULL, book_id TEXT NOT NULL,
          anchor TEXT NOT NULL, passage TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS documents (
          id TEXT PRIMARY KEY, user_id TEXT, filename TEXT NOT NULL, file_path TEXT NOT NULL,
          status TEXT NOT NULL, page_count INTEGER NOT NULL DEFAULT 1, completed_pages INTEGER NOT NULL DEFAULT 0,
          cloud_job_id TEXT, content TEXT NOT NULL DEFAULT '', error TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS debates (
          id TEXT PRIMARY KEY, user_id TEXT, title TEXT NOT NULL, passage TEXT NOT NULL,
          transcript TEXT NOT NULL, evaluation TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS stories (
          id TEXT PRIMARY KEY, user_id TEXT, title TEXT NOT NULL, genre TEXT NOT NULL,
          prompt TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS reading_days (
          user_id TEXT NOT NULL, day TEXT NOT NULL, minutes INTEGER NOT NULL DEFAULT 0,
          xp INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, day)
        );
        """)


@app.on_event("startup")
def startup() -> None:
    init_db()


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def public_user(row: sqlite3.Row) -> dict[str, str]:
    return {"id": row["id"], "name": row["name"], "email": row["email"]}


def password_hash(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 310_000).hex()


def issue_token(user_id: str) -> str:
    secret = secrets.token_urlsafe(36)
    signed = hmac.new(TOKEN_SECRET, f"{user_id}.{secret}".encode(), hashlib.sha256).hexdigest()
    token = f"{user_id}.{secret}.{signed}"
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    with connect() as db:
        db.execute("INSERT INTO tokens(token_hash,user_id,created_at) VALUES(?,?,?)", (token_hash, user_id, now()))
    return token


def current_user(authorization: str | None = Header(default=None)) -> dict[str, str] | None:
    if not authorization:
        return None
    if not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Use a Bearer access token")
    token = authorization[7:].strip()
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    with connect() as db:
        row = db.execute("SELECT u.* FROM users u JOIN tokens t ON t.user_id=u.id WHERE t.token_hash=?", (token_hash,)).fetchone()
    if not row:
        raise HTTPException(401, "Session expired. Sign in again.")
    return public_user(row)


def required_user(user: dict[str, str] | None = Depends(current_user)) -> dict[str, str]:
    if not user:
        raise HTTPException(401, "Sign in to save this to your library")
    return user


class Credentials(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=200)
    name: str | None = Field(default=None, max_length=80)


class AssistRequest(BaseModel):
    task: str = Field(min_length=1, max_length=24)
    text: str = Field(min_length=1, max_length=14000)
    question: str = Field(default="", max_length=3000)
    language: str = "English"


class DebateRequest(BaseModel):
    passage: str = Field(min_length=20, max_length=7000)
    title: str = Field(default="Reading debate", max_length=160)
    author: str = Field(default="the author", max_length=120)
    messages: list[dict[str, str]] = Field(default_factory=list, max_length=20)
    message: str = Field(min_length=1, max_length=3000)


class EvaluationRequest(BaseModel):
    title: str = Field(default="Reading debate", max_length=160)
    passage: str = Field(min_length=20, max_length=7000)
    transcript: list[dict[str, str]] = Field(min_length=1, max_length=40)


class TranslateRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    target_language: str = "Hindi"
    source_language: str = "English"
    style: str = "formal"


class TransliterateRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    source_language: str = "Hindi"
    target_language: str = "English"


class LanguageRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


class SpeechRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2500)
    language: str = "English"
    speaker: str = "ishita"
    pace: float = Field(default=1, ge=0.5, le=2)


class StoryRequest(BaseModel):
    idea: str = Field(min_length=3, max_length=2500)
    genre: str = Field(default="Literary fiction", max_length=80)
    characters: str = Field(default="", max_length=1000)
    instruction: str = Field(default="Create an opening chapter", max_length=1200)


class SavedStoryRequest(BaseModel):
    idea: str = Field(min_length=3, max_length=2500)
    genre: str = Field(default="Literary fiction", max_length=80)
    content: str = Field(min_length=1, max_length=60000)


class DebateSaveRequest(BaseModel):
    title: str = Field(default="Reading debate", max_length=160)
    passage: str = Field(min_length=20, max_length=7000)
    transcript: list[dict[str, str]] = Field(min_length=1, max_length=40)
    evaluation: str = Field(default="", max_length=18000)


class ProgressRequest(BaseModel):
    book_id: str = Field(min_length=1, max_length=100)
    percent: float = Field(ge=0, le=100)
    position: int = Field(default=0, ge=0)
    minutes: int = Field(default=0, ge=0, le=600)


class BookmarkRequest(BaseModel):
    book_id: str = Field(min_length=1, max_length=100)
    anchor: str = Field(min_length=1, max_length=100)
    passage: str = Field(min_length=1, max_length=4000)
    note: str = Field(default="", max_length=1000)


def sarvam_configured() -> None:
    if not API_KEY:
        raise HTTPException(503, "Sarvam AI is not configured. Add SARVAM_API_KEY to backend/.env and restart the API.")


async def post_sarvam(path: str, payload: dict[str, Any], timeout: float = 75) -> dict[str, Any]:
    sarvam_configured()
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.post(
            f"https://api.sarvam.ai{path}",
            headers={"api-subscription-key": API_KEY, "Content-Type": "application/json"},
            json=payload,
        )
    if response.is_error:
        try:
            detail = response.json().get("error", {}).get("message") or response.json().get("message")
        except Exception:
            detail = "Sarvam AI returned an error"
        raise HTTPException(502, f"Sarvam request failed ({response.status_code}): {detail or 'Please try again.'}")
    return response.json()


async def chat_completion(messages: list[dict[str, str]], max_tokens: int = 1200) -> str:
    result = await post_sarvam("/v2/chat/completions", {
        "model": "sarvam-105b", "messages": messages, "max_tokens": max_tokens,
    })
    try:
        return result["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise HTTPException(502, "Sarvam returned an unexpected chat response") from exc


@app.get("/")
def home() -> dict[str, str]:
    return {"name": "Clariv API", "status": "ready", "docs": "/docs"}


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ready", "sarvam_key_configured": bool(API_KEY),
        "integrations": {
            "sarvam_105b": bool(API_KEY), "sarvam_prism": bool(API_KEY),
            "bulbul_v3": bool(API_KEY), "saaras_v4": bool(API_KEY),
            "mayura": bool(API_KEY), "document_ai": bool(API_KEY),
        },
    }


@app.post("/api/auth/register")
def register(request: Credentials) -> dict[str, Any]:
    email = request.email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(422, "Enter a valid email address")
    salt = secrets.token_hex(16)
    user_id = secrets.token_urlsafe(12)
    name = (request.name or email.split("@")[0]).strip() or "Reader"
    try:
        with connect() as db:
            db.execute("INSERT INTO users(id,email,name,salt,password_hash,created_at) VALUES(?,?,?,?,?,?)",
                       (user_id, email, name, salt, password_hash(request.password, salt), now()))
    except sqlite3.IntegrityError as exc:
        raise HTTPException(409, "An account with that email already exists") from exc
    user = {"id": user_id, "email": email, "name": name}
    return {"user": user, "token": issue_token(user_id)}


@app.post("/api/auth/login")
def login(request: Credentials) -> dict[str, Any]:
    with connect() as db:
        row = db.execute("SELECT * FROM users WHERE email=?", (request.email.strip().lower(),)).fetchone()
    if not row or not hmac.compare_digest(password_hash(request.password, row["salt"]), row["password_hash"]):
        raise HTTPException(401, "Email or password is incorrect")
    return {"user": public_user(row), "token": issue_token(row["id"])}


@app.get("/api/auth/me")
def me(user: dict[str, str] = Depends(required_user)) -> dict[str, Any]:
    return {"user": user}


@app.post("/api/auth/logout")
def logout(authorization: str | None = Header(default=None), user: dict[str, str] = Depends(required_user)) -> dict[str, bool]:
    token = authorization[7:].strip() if authorization and authorization.lower().startswith("bearer ") else ""
    if token:
        with connect() as db:
            db.execute("DELETE FROM tokens WHERE token_hash=? AND user_id=?", (hashlib.sha256(token.encode()).hexdigest(), user["id"]))
    return {"signed_out": True}


PUBLIC_BOOKS = [
    {"id": "pride-and-prejudice", "title": "Pride and Prejudice", "author": "Jane Austen", "year": 1813, "category": "Fiction", "minutes": 18, "cover": "rose", "source": "Project Gutenberg", "url": "https://www.gutenberg.org/ebooks/1342"},
    {"id": "the-time-machine", "title": "The Time Machine", "author": "H. G. Wells", "year": 1895, "category": "Science fiction", "minutes": 12, "cover": "ink", "source": "Project Gutenberg", "url": "https://www.gutenberg.org/ebooks/35"},
    {"id": "walden", "title": "Walden", "author": "Henry David Thoreau", "year": 1854, "category": "Essays", "minutes": 22, "cover": "moss", "source": "Project Gutenberg", "url": "https://www.gutenberg.org/ebooks/205"},
    {"id": "the-yellow-wallpaper", "title": "The Yellow Wallpaper", "author": "Charlotte Perkins Gilman", "year": 1892, "category": "Short stories", "minutes": 9, "cover": "cobalt", "source": "Project Gutenberg", "url": "https://www.gutenberg.org/ebooks/1952"},
    {"id": "the-art-of-war", "title": "The Art of War", "author": "Sun Tzu", "year": -500, "category": "Philosophy", "minutes": 21, "cover": "olive", "source": "Project Gutenberg", "url": "https://www.gutenberg.org/ebooks/132"},
    {"id": "little-women", "title": "Little Women", "author": "Louisa May Alcott", "year": 1868, "category": "Fiction", "minutes": 30, "cover": "clay", "source": "Project Gutenberg", "url": "https://www.gutenberg.org/ebooks/514"},
]


@app.get("/api/library")
def library(user: dict[str, str] | None = Depends(current_user)) -> dict[str, Any]:
    progress: dict[str, dict[str, Any]] = {}
    if user:
        with connect() as db:
            rows = db.execute("SELECT * FROM progress WHERE user_id=?", (user["id"],)).fetchall()
        progress = {row["book_id"]: {"percent": row["percent"], "minutes": row["minutes"], "position": row["position"]} for row in rows}
    return {"books": PUBLIC_BOOKS, "progress": progress, "license_note": "Catalogue records link to public-domain editions hosted by Project Gutenberg."}


@app.post("/api/progress")
def save_progress(request: ProgressRequest, user: dict[str, str] = Depends(required_user)) -> dict[str, Any]:
    day = datetime.now().date().isoformat()
    with connect() as db:
        db.execute("""INSERT INTO progress(user_id,book_id,percent,position,minutes,updated_at) VALUES(?,?,?,?,?,?)
          ON CONFLICT(user_id,book_id) DO UPDATE SET percent=excluded.percent,position=excluded.position,
          minutes=progress.minutes+excluded.minutes,updated_at=excluded.updated_at""",
          (user["id"], request.book_id, request.percent, request.position, request.minutes, now()))
        db.execute("""INSERT INTO reading_days(user_id,day,minutes,xp) VALUES(?,?,?,?)
          ON CONFLICT(user_id,day) DO UPDATE SET minutes=reading_days.minutes+excluded.minutes,xp=reading_days.xp+excluded.xp""",
          (user["id"], day, request.minutes, request.minutes * 5))
    return {"saved": True, "xp_earned": request.minutes * 5}


@app.get("/api/progress")
def get_progress(user: dict[str, str] = Depends(required_user)) -> dict[str, Any]:
    with connect() as db:
        rows = db.execute("SELECT * FROM progress WHERE user_id=?", (user["id"],)).fetchall()
        days = db.execute("SELECT * FROM reading_days WHERE user_id=? ORDER BY day DESC", (user["id"],)).fetchall()
    return {"books": [dict(row) for row in rows], "days": [dict(row) for row in days]}


@app.post("/api/bookmarks")
def create_bookmark(request: BookmarkRequest, user: dict[str, str] = Depends(required_user)) -> dict[str, Any]:
    bookmark_id = secrets.token_urlsafe(10)
    with connect() as db:
        db.execute("INSERT INTO bookmarks(id,user_id,book_id,anchor,passage,note,created_at) VALUES(?,?,?,?,?,?,?)",
                   (bookmark_id, user["id"], request.book_id, request.anchor, request.passage, request.note, now()))
    return {"id": bookmark_id, "saved": True}


@app.get("/api/bookmarks")
def bookmarks(user: dict[str, str] = Depends(required_user)) -> dict[str, Any]:
    with connect() as db:
        rows = db.execute("SELECT * FROM bookmarks WHERE user_id=? ORDER BY created_at DESC", (user["id"],)).fetchall()
    return {"bookmarks": [dict(row) for row in rows]}


@app.post("/api/ai/assist")
async def assist(request: AssistRequest) -> dict[str, str]:
    task_prompts = {
        "simplify": "Rewrite the supplied passage in clear, plain language while preserving its meaning. Follow with one short note about what changed.",
        "explain": "Explain the supplied passage to a curious reader. Define difficult terms and refer only to information supported by the passage.",
        "question": "Answer the reader's question using the supplied passage as the primary source. Quote only short phrases and clearly mark any inference.",
        "vocabulary": "Explain the word in the context of the supplied passage, give a plain definition, pronunciation guide, and one new example sentence.",
    }
    if request.task not in task_prompts:
        raise HTTPException(422, "Unknown reading-assistance task")
    answer = await chat_completion([
        {"role": "system", "content": f"You are Clariv, a careful reading companion. {task_prompts[request.task]} Respond in {request.language} unless asked otherwise. Never claim you have access to material outside the provided text."},
        {"role": "user", "content": f"PASSAGE:\n{request.text}\n\nREADER QUESTION / WORD:\n{request.question or 'Please help me understand this.'}"},
    ], 1100)
    return {"answer": answer, "model": "sarvam-105b"}


@app.post("/api/debate/reply")
async def debate_reply(request: DebateRequest) -> dict[str, str]:
    history = [{"role": item.get("role", "user"), "content": item.get("content", "")[:3000]}
               for item in request.messages[-12:] if item.get("role") in {"user", "assistant"}]
    messages = [
        {"role": "system", "content": f"You are the Clariv debate partner representing {request.author}'s documented viewpoint as far as the quoted passage supports it. The attached passage is your primary and only evidence about this author's position. Defend the strongest argument it actually makes, challenge weak reasoning, and be intellectually fair rather than agreeable. Never invent a citation, biography, intention, or argument absent from the passage. Label your reading as an interpretation when the text is ambiguous. Quote only brief phrases. Reply in 1-3 paragraphs."},
        {"role": "user", "content": f"TITLE: {request.title}\nPASSAGE:\n{request.passage}"},
        *history,
        {"role": "user", "content": request.message},
    ]
    answer = await chat_completion(messages, 900)
    return {"answer": answer, "model": "sarvam-105b"}


@app.post("/api/debate/evaluate")
async def evaluate_debate(request: EvaluationRequest) -> dict[str, Any]:
    transcript = "\n\n".join(f"{m.get('role', 'reader').title()}: {m.get('content', '')[:1800]}" for m in request.transcript)
    report_task = chat_completion([
        {"role": "system", "content": "Evaluate this debate as a rigorous but constructive critical-thinking coach. Return exactly these headings: Strongest arguments, Weakest arguments, Missed opportunities, Possible fallacies, Evidence quality, A stronger next question, Overall assessment. Cite claims to the supplied passage by brief quotation or say when a point is inference. Do not invent fallacies."},
        {"role": "user", "content": f"PASSAGE:\n{request.passage}\n\nDEBATE:\n{transcript}"},
    ], 1500)
    prism_task = post_sarvam("/v2/systemone", {
        "model": "sarvam-prism",
        "state": {"passage": request.passage, "debate": transcript},
        "questions": {
            "evidence": {"type": "score", "instructions": "How well does the reader support claims with evidence from the passage?", "criteria": {"0": "Mostly unsupported", "1": "Some support, often vague", "2": "Usually grounded in the passage", "3": "Specific and consistently grounded"}},
            "reasoning": {"type": "score", "instructions": "How coherent and logically careful is the reader's reasoning?", "criteria": {"0": "Hard to follow or inconsistent", "1": "Some sound points with gaps", "2": "Clear and mostly consistent", "3": "Precise, coherent, and nuanced"}},
            "engagement": {"type": "score", "instructions": "How directly does the reader engage the author's actual argument?", "criteria": {"0": "Mostly off topic", "1": "Touches the claim but misses key parts", "2": "Engages the central claim", "3": "Tests the central claim from several angles"}},
        },
    })
    report, prism = await asyncio.gather(report_task, prism_task, return_exceptions=True)
    scoring: dict[str, Any] | None = None
    if not isinstance(prism, Exception):
        scoring = prism.get("answers", {})
    result = {"report": report if not isinstance(report, Exception) else "Evaluation text could not be generated. Retry when Sarvam AI is available.", "scores": scoring, "scoring_model": "sarvam-prism" if scoring else None, "reasoning_model": "sarvam-105b" if not isinstance(report, Exception) else None}
    return result


@app.post("/api/debates")
def save_debate(request: DebateSaveRequest, user: dict[str, str] = Depends(required_user)) -> dict[str, Any]:
    debate_id = secrets.token_urlsafe(10)
    with connect() as db:
        db.execute("INSERT INTO debates(id,user_id,title,passage,transcript,evaluation,created_at) VALUES(?,?,?,?,?,?,?)",
                   (debate_id, user["id"], request.title, request.passage, json.dumps(request.transcript), request.evaluation, now()))
    return {"id": debate_id, "saved": True}


@app.get("/api/debates")
def list_debates(user: dict[str, str] = Depends(required_user)) -> dict[str, Any]:
    with connect() as db:
        rows = db.execute("SELECT id,title,passage,transcript,evaluation,created_at FROM debates WHERE user_id=? ORDER BY created_at DESC", (user["id"],)).fetchall()
    return {"debates": [{**dict(row), "transcript": json.loads(row["transcript"])} for row in rows]}


@app.post("/api/translate")
async def translate(request: TranslateRequest) -> dict[str, Any]:
    target_code = LANGUAGES.get(request.target_language)
    if not target_code:
        raise HTTPException(422, "Choose a supported language")
    source_code = LANGUAGES.get(request.source_language)
    if not source_code:
        raise HTTPException(422, "Choose a supported source language")
    model = "mayura:v1" if request.target_language in MAYURA_LANGS and request.source_language in MAYURA_LANGS else "sarvam-translate:v1"
    limit = 1000 if model == "mayura:v1" else 2000
    chunks: list[str] = []
    remaining = request.text.strip()
    while len(remaining) > limit:
        cut = max(remaining.rfind("\n", 0, limit + 1), remaining.rfind(" ", 0, limit + 1))
        if cut < limit // 2:
            cut = limit
        chunks.append(remaining[:cut].strip())
        remaining = remaining[cut:].strip()
    if remaining:
        chunks.append(remaining)

    async def translate_chunk(chunk: str) -> dict[str, Any]:
        payload: dict[str, Any] = {"input": chunk, "source_language_code": source_code, "target_language_code": target_code, "model": model}
        if model == "mayura:v1" and request.style in {"formal", "modern-colloquial", "classic-colloquial", "code-mixed"}:
            payload["mode"] = request.style
        return await post_sarvam("/translate", payload)

    results = await asyncio.gather(*(translate_chunk(chunk) for chunk in chunks))
    translated = " ".join(result.get("translated_text", "").strip() for result in results).strip()
    return {"text": translated, "source_language": results[0].get("source_language_code") if results else source_code, "target_language": target_code, "model": model}


@app.post("/api/language/detect")
async def detect_language(request: LanguageRequest) -> dict[str, Any]:
    result = await post_sarvam("/text-lid", {"input": request.text})
    return {"language_code": result.get("language_code"), "script_code": result.get("script_code"), "model": "Sarvam Language Identification"}


@app.post("/api/transliterate")
async def transliterate(request: TransliterateRequest) -> dict[str, Any]:
    source_code = LANGUAGES.get(request.source_language)
    target_code = LANGUAGES.get(request.target_language)
    if request.source_language not in MAYURA_LANGS or request.target_language not in MAYURA_LANGS or not source_code or not target_code:
        raise HTTPException(422, "Transliteration supports English, Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil and Telugu")
    result = await post_sarvam("/transliterate", {"input": request.text, "source_language_code": source_code, "target_language_code": target_code})
    return {"text": result.get("transliterated_text", ""), "source_language": result.get("source_language_code"), "target_language": target_code, "model": "Mayura transliteration"}


@app.post("/api/audio/speech")
async def speak(request: SpeechRequest) -> Response:
    language = LANGUAGES.get(request.language)
    if not language or request.language not in TTS_LANGS:
        raise HTTPException(422, "Bulbul does not support that language")
    result = await post_sarvam("/text-to-speech", {
        "text": request.text, "language_code": language, "model": "bulbul:v3",
        "speaker": request.speaker, "pace": request.pace, "output_audio_codec": "mp3",
    })
    audios = result.get("audios") or []
    if not audios:
        raise HTTPException(502, "Bulbul returned no audio")
    try:
        audio = base64.b64decode(audios[0], validate=True)
    except Exception as exc:
        raise HTTPException(502, "Bulbul returned an invalid audio payload") from exc
    return Response(audio, media_type="audio/mpeg", headers={"Cache-Control": "no-store"})


@app.post("/api/audio/transcribe")
async def transcribe(file: UploadFile = File(...)) -> dict[str, Any]:
    sarvam_configured()
    data = await file.read(25 * 1024 * 1024 + 1)
    if not data:
        raise HTTPException(422, "Choose an audio recording first")
    if len(data) > 25 * 1024 * 1024:
        raise HTTPException(413, "Voice practice clips must be under 25 MB")
    mime = file.content_type or "audio/webm"
    async with httpx.AsyncClient(timeout=50) as client:
        response = await client.post("https://api.sarvam.ai/speech-to-text", headers={"api-subscription-key": API_KEY},
            data={"model": "saaras:v4", "mode": "transcribe", "timestamp_granularity": "word"},
            files={"file": (file.filename or "reading.webm", data, mime)})
    if response.is_error:
        raise HTTPException(502, "Saaras transcription failed. Check the clip is 30 seconds or shorter, then try again.")
    payload = response.json()
    return {"transcript": payload.get("transcript", ""), "words": payload.get("words", []), "language_code": payload.get("language_code"), "model": "saaras:v4"}


@app.post("/api/stories/generate")
async def generate_story(request: StoryRequest) -> dict[str, Any]:
    answer = await chat_completion([
        {"role": "system", "content": "You are Clariv's literary story partner. Write vivid, coherent original fiction with a strong scene, character choice, and forward momentum. Avoid imitating any living author. Start with a concise title on its own line."},
        {"role": "user", "content": f"Genre: {request.genre}\nPremise and ideas: {request.idea}\nCharacters: {request.characters or 'Invent a memorable protagonist.'}\nTask: {request.instruction}\nWrite 700-1000 words."},
    ], 1600)
    title = next((line.strip(" #*") for line in answer.splitlines() if line.strip()), "A story in progress")[:160]
    return {"title": title, "content": answer, "model": "sarvam-105b"}


@app.post("/api/stories")
def save_story(story: SavedStoryRequest, user: dict[str, str] = Depends(required_user)) -> dict[str, Any]:
    content = story.content
    title = next((line.strip(" #*") for line in content.splitlines() if line.strip()), story.genre)[:160]
    story_id = secrets.token_urlsafe(10)
    with connect() as db:
        db.execute("INSERT INTO stories(id,user_id,title,genre,prompt,content,created_at) VALUES(?,?,?,?,?,?,?)",
                   (story_id, user["id"], title, story.genre, story.idea, content, now()))
    return {"id": story_id, "saved": True}


@app.get("/api/stories")
def list_stories(user: dict[str, str] = Depends(required_user)) -> dict[str, Any]:
    with connect() as db:
        rows = db.execute("SELECT id,title,genre,prompt,content,created_at FROM stories WHERE user_id=? ORDER BY created_at DESC", (user["id"],)).fetchall()
    return {"stories": [dict(row) for row in rows]}


def doc_status(doc_id: str, **fields: Any) -> None:
    allowed = {"status", "completed_pages", "cloud_job_id", "content", "error"}
    updates = {k: v for k, v in fields.items() if k in allowed}
    if not updates:
        return
    query = ",".join(f"{k}=?" for k in updates)
    with connect() as db:
        db.execute(f"UPDATE documents SET {query} WHERE id=?", (*updates.values(), doc_id))


def extract_zip_text(zip_bytes: bytes) -> str:
    pieces: list[str] = []
    import io
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as archive:
        for info in archive.infolist():
            if info.is_dir() or not info.filename.lower().endswith((".md", ".markdown", ".txt", ".html", ".json")):
                continue
            if Path(info.filename).name != info.filename:
                continue
            raw = archive.read(info)
            try:
                pieces.append(raw.decode("utf-8"))
            except UnicodeDecodeError:
                pieces.append(raw.decode("utf-8", errors="replace"))
    return "\n\n".join(pieces).strip()


def process_parse_chunk(file_path: Path, start_page: int, end_page: int, language: str) -> str:
    if SarvamAI is None:
        raise RuntimeError("Install the sarvamai Python SDK to process documents")
    if not API_KEY:
        raise RuntimeError("SARVAM_API_KEY is not configured")
    client = SarvamAI(api_subscription_key=API_KEY, timeout=60.0)
    with file_path.open("rb") as stream:
        mime = {".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".tif": "image/tiff", ".tiff": "image/tiff"}.get(file_path.suffix.lower(), "application/octet-stream")
        job = client.doc_ai.parse(file=[(file_path.name, stream, mime)], language=language, output_format="md")
    doc_status(file_path.parent.name, cloud_job_id=job.job_id, status="processing")
    terminal = {"completed", "partially_completed", "failed", "rejected"}
    deadline = time.time() + 900
    while time.time() < deadline:
        status = client.doc_ai.get_status(job_id=job.job_id)
        state = getattr(status, "status", "")
        if state in terminal:
            if state not in {"completed", "partially_completed"}:
                raise RuntimeError(f"Document AI job ended with status {state}")
            download = client.doc_ai.get_download_url(job_id=job.job_id)
            with httpx.Client(timeout=90) as http:
                response = http.get(download.url)
                response.raise_for_status()
            text = extract_zip_text(response.content)
            return f"\n\n## Source pages {start_page}–{end_page}\n\n{text}" if text else ""
        time.sleep(4)
    raise RuntimeError("Document AI job took longer than 15 minutes")


def process_document(doc_id: str, language: str) -> None:
    with connect() as db:
        row = db.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    if not row:
        return
    path = Path(row["file_path"])
    try:
        suffix = path.suffix.lower()
        chunks: list[tuple[Path, int, int]] = []
        if suffix == ".pdf" and PdfReader and PdfWriter:
            pdf = PdfReader(str(path))
            if len(pdf.pages) > MAX_PDF_PAGES:
                raise RuntimeError("PDFs can contain up to 500 pages")
            for first in range(0, len(pdf.pages), 20):
                writer = PdfWriter()
                for page in pdf.pages[first:first + 20]:
                    writer.add_page(page)
                chunk_path = path.parent / f"part-{first + 1:04d}.pdf"
                with chunk_path.open("wb") as output:
                    writer.write(output)
                chunks.append((chunk_path, first + 1, min(first + 20, len(pdf.pages))))
        else:
            chunks.append((path, 1, 1))
        total_pages = row["page_count"]
        collected: list[str] = []
        completed = 0
        for chunk_path, first, last in chunks:
            collected.append(process_parse_chunk(chunk_path, first, last, language))
            completed = last
            doc_status(doc_id, completed_pages=completed, content="\n".join(collected), status="processing")
        doc_status(doc_id, completed_pages=total_pages, content="\n".join(collected), status="completed", error="")
    except Exception as exc:
        doc_status(doc_id, status="failed", error=str(exc)[:500])
    finally:
        if path.exists():
            path.unlink()
        for part in path.parent.glob("part-*.pdf"):
            part.unlink(missing_ok=True)


@app.post("/api/documents/upload")
async def upload_document(background_tasks: BackgroundTasks, file: UploadFile = File(...),
                          language: str = Form(default="en-IN"),
                          user: dict[str, str] | None = Depends(current_user)) -> dict[str, Any]:
    filename = Path(file.filename or "document").name
    suffix = Path(filename).suffix.lower()
    if suffix not in {".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff"}:
        raise HTTPException(415, "Upload a PDF, JPEG, PNG or TIFF file")
    if language not in LANGUAGES.values():
        raise HTTPException(422, "Choose a supported document language")
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Each source file must be 100 MB or smaller")
    if not data:
        raise HTTPException(422, "The selected file is empty")
    document_id = secrets.token_urlsafe(12)
    document_dir = UPLOAD_DIR / document_id
    document_dir.mkdir(parents=True, exist_ok=True)
    stored_path = document_dir / f"source{suffix}"
    stored_path.write_bytes(data)
    pages = 1
    if suffix == ".pdf" and PdfReader:
        try:
            pages = len(PdfReader(str(stored_path)).pages)
        except Exception as exc:
            stored_path.unlink(missing_ok=True)
            raise HTTPException(422, "The PDF could not be read. Check that it is not damaged or encrypted.") from exc
        if pages > MAX_PDF_PAGES:
            stored_path.unlink(missing_ok=True)
            raise HTTPException(413, "PDFs can contain up to 500 pages")
    status = "processing" if API_KEY else "needs_api_key"
    with connect() as db:
        db.execute("INSERT INTO documents(id,user_id,filename,file_path,status,page_count,created_at) VALUES(?,?,?,?,?,?,?)",
                   (document_id, user["id"] if user else None, filename, str(stored_path), status, pages, now()))
    if API_KEY:
        background_tasks.add_task(process_document, document_id, language)
    else:
        stored_path.unlink(missing_ok=True)
        doc_status(document_id, file_path="", error="Add SARVAM_API_KEY to backend/.env to run Document AI.")
    return {"id": document_id, "filename": filename, "pages": pages, "status": status, "message": "Document AI is processing the file." if API_KEY else "File received. Add a Sarvam API key to run OCR."}


@app.get("/api/documents/{document_id}")
def get_document(document_id: str, user: dict[str, str] | None = Depends(current_user)) -> dict[str, Any]:
    with connect() as db:
        row = db.execute("SELECT * FROM documents WHERE id=?", (document_id,)).fetchone()
    if not row or (row["user_id"] and (not user or row["user_id"] != user["id"])):
        raise HTTPException(404, "Document not found")
    return {"id": row["id"], "filename": row["filename"], "status": row["status"], "pages": row["page_count"],
            "completed_pages": row["completed_pages"], "content": row["content"], "error": row["error"]}


@app.delete("/api/documents/{document_id}")
def delete_document(document_id: str, user: dict[str, str] = Depends(required_user)) -> dict[str, bool]:
    with connect() as db:
        row = db.execute("SELECT file_path FROM documents WHERE id=? AND user_id=?", (document_id, user["id"])).fetchone()
        if not row:
            raise HTTPException(404, "Document not found")
        db.execute("DELETE FROM documents WHERE id=?", (document_id,))
    path = Path(row["file_path"]) if row["file_path"] else None
    if path:
        path.unlink(missing_ok=True)
        try:
            path.parent.rmdir()
        except OSError:
            pass
    return {"deleted": True}
