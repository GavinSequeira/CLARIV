import os, re, json, time, uuid, hashlib, secrets, sqlite3, datetime
import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Depends, Header, UploadFile, File, Form, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

load_dotenv()
KEY = os.getenv("SARVAM_API_KEY", "")
API = "https://api.sarvam.ai"
app = FastAPI(title="Clariv API")
app.add_middleware(CORSMiddleware, allow_origins=[os.getenv("WEB_ORIGIN", "http://localhost:5173")],
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?", allow_methods=["*"], allow_headers=["*"])

def q(sql, *a):
    c = sqlite3.connect("clariv.db", timeout=20)
    with c: rows = c.execute(sql, a).fetchall()
    c.close()
    return rows

for s in ["users(id TEXT PRIMARY KEY,email TEXT UNIQUE,salt BLOB,pw BLOB)", "sessions(token TEXT PRIMARY KEY,uid TEXT)",
          "docs(id TEXT PRIMARY KEY,uid TEXT,title TEXT,status TEXT,pages TEXT,pos INTEGER DEFAULT 0)",
          "items(uid TEXT,kind TEXT,data TEXT,xp INTEGER,day TEXT)"]:
    q("CREATE TABLE IF NOT EXISTS " + s)

def log(uid, kind, data, xp):
    q("INSERT INTO items VALUES(?,?,?,?,?)", uid, kind, json.dumps(data), xp, str(datetime.date.today()))

def user(authorization: str = Header("")):
    r = q("SELECT uid FROM sessions WHERE token=?", authorization[7:])
    if not r: raise HTTPException(401, "Please sign in")
    return r[0][0]

def sarvam(method, path, **kw):
    if not KEY: raise HTTPException(503, "Set SARVAM_API_KEY in backend/.env")
    r = httpx.request(method, API + path, headers={"api-subscription-key": KEY}, timeout=180, **kw)
    if r.is_error: raise HTTPException(502, f"Sarvam {r.status_code}: {r.text[:300]}")
    return r.json()

def llm(system, messages):
    r = sarvam("POST", "/v2/chat/completions", json={"model": "sarvam-105b", "max_tokens": 4096,
        "messages": [{"role": "system", "content": system}, *messages]})
    out = r["choices"][0]["message"].get("content")
    if not out: raise HTTPException(502, "Sarvam 105B returned no answer. Try again.")
    return out

class Auth(BaseModel):
    email: str
    password: str

@app.post("/api/auth/{mode}")
def auth(mode: str, a: Auth):
    email = a.email.strip().lower()
    hashpw = lambda s: hashlib.scrypt(a.password.encode(), salt=s, n=16384, r=8, p=1)
    if mode == "register":
        if "@" not in email or len(a.password) < 8: raise HTTPException(400, "Use a valid email and 8+ character password")
        uid, salt = uuid.uuid4().hex, os.urandom(16)
        try: q("INSERT INTO users VALUES(?,?,?,?)", uid, email, salt, hashpw(salt))
        except sqlite3.IntegrityError: raise HTTPException(409, "Account already exists")
    else:
        r = q("SELECT id,salt,pw FROM users WHERE email=?", email)
        if not r or not secrets.compare_digest(hashpw(r[0][1]), r[0][2]): raise HTTPException(401, "Wrong email or password")
        uid = r[0][0]
    token = secrets.token_urlsafe(32)
    q("INSERT INTO sessions VALUES(?,?)", token, uid)
    return {"token": token}

def paginate(text, size=1600):
    pages, cur = [], ""
    for p in re.split(r"\n\s*\n", text):
        p = " ".join(p.split())
        if cur and len(cur) + len(p) > size: pages.append(cur); cur = ""
        cur += p + "\n\n"
    return pages + [cur] if cur.strip() else pages

def add_doc(uid, title, status="ready", pages=()):
    i = uuid.uuid4().hex
    q("INSERT INTO docs(id,uid,title,status,pages) VALUES(?,?,?,?,?)", i, uid, title, status, json.dumps(list(pages)))
    return i

# Five free, public-domain titles per shelf, all from Project Gutenberg.
SHELVES = {
    "Classics": {1342: "Pride and Prejudice · Jane Austen", 84: "Frankenstein · Mary Shelley", 205: "Walden · H. D. Thoreau",
                 34901: "On Liberty · J. S. Mill", 1497: "The Republic · Plato"},
    "Autobiography": {20203: "Autobiography · Benjamin Franklin", 2397: "The Story of My Life · Helen Keller",
                      2376: "Up from Slavery · Booker T. Washington", 23: "Narrative of the Life · Frederick Douglass",
                      2010: "Autobiography · Charles Darwin"},
    "Biography": {1827: "Life of Charlotte Brontë, Vol. 1 · Elizabeth Gaskell", 2447: "Eminent Victorians · Lytton Strachey",
                  1265: "Queen Victoria · Lytton Strachey", 674: "Plutarch's Lives · Plutarch", 6400: "The Twelve Caesars · Suetonius"},
    "Newspapers": {15358: "The Great Round World · 4 March 1897", 15386: "The Great Round World · 11 March 1897",
                   15404: "The Great Round World · 18 March 1897", 15457: "The Great Round World · 15 April 1897",
                   15919: "The Great Round World · 26 August 1897"},
    "Magazines": {8498: "The Atlantic Monthly · November 1857", 17216: "Punch, Volume 1 · 1841",
                  36745: "McClure's Magazine · Vol. 1, No. 1", 22621: "The New England Magazine · January 1886",
                  29626: "Our Young Folks · Vol. 1, No. 1"},
}
BOOKS = {i: t for shelf in SHELVES.values() for i, t in shelf.items()}

@app.get("/api/library")
def library(uid=Depends(user)):
    return {"shelves": SHELVES, "docs": [dict(zip(["id", "title", "status", "pos", "total"], r)) for r in
            q("SELECT id,title,status,pos,json_array_length(pages) FROM docs WHERE uid=?", uid)]}

@app.post("/api/import/{gid}")
def import_book(gid: int, uid=Depends(user)):
    if gid not in BOOKS: raise HTTPException(404, "Unknown book")
    r = httpx.get(f"https://www.gutenberg.org/cache/epub/{gid}/pg{gid}.txt", follow_redirects=True, timeout=60)
    if r.is_error: raise HTTPException(502, "Project Gutenberg is unavailable")
    body = re.split(r"\*\*\* ?(?:START|END) OF.*?\*\*\*", r.text.replace("\r", ""))
    return {"id": add_doc(uid, BOOKS[gid], pages=paginate(body[1] if len(body) > 1 else body[0]))}

def digitise(doc, name, data, mime, lang):
    try:
        job = sarvam("POST", "/doc-ai/v1/job/parse", files={"file": (name, data, mime)}, data={"language": lang, "output_format": "md"})["job_id"]
        for _ in range(720):
            s = sarvam("GET", f"/doc-ai/v1/job/{job}/status")["status"]
            if s in ("completed", "partially_completed", "failed", "rejected"): break
            time.sleep(5)
        if s not in ("completed", "partially_completed"): raise ValueError(s)
        res = sarvam("GET", f"/doc-ai/v1/job/{job}/results")
        pages = ["\n\n".join(b.get("text") or "" for b in sorted(p.get("blocks") or [], key=lambda b: b.get("reading_order") or 0))
                 for d in res["documents"] for p in d.get("pages") or []]
        q("UPDATE docs SET status=?,pages=? WHERE id=?", "ready" if s == "completed" else "partial", json.dumps(pages), doc)
    except Exception as e:
        q("UPDATE docs SET status=? WHERE id=?", f"failed: {getattr(e, 'detail', e)}"[:300], doc)

@app.post("/api/upload")
def upload(bg: BackgroundTasks, file: UploadFile = File(...), language: str = Form("en-IN"), uid=Depends(user)):
    data = file.file.read(100_000_001)
    if len(data) > 100_000_000: raise HTTPException(413, "File is over 100 MB")
    doc = add_doc(uid, file.filename, "processing")
    bg.add_task(digitise, doc, file.filename, data, file.content_type, language)
    return {"id": doc}

def page_of(uid, doc, n):
    r = q("SELECT title,pages FROM docs WHERE id=? AND uid=?", doc, uid)
    pages = json.loads(r[0][1]) if r else []
    if not 0 <= n < len(pages): raise HTTPException(404, "Page not found")
    return r[0][0], pages[n], len(pages)

@app.get("/api/docs/{doc}/{n}")
def read(doc: str, n: int, uid=Depends(user)):
    title, text, total = page_of(uid, doc, n)
    q("UPDATE docs SET pos=? WHERE id=?", n, doc)
    if not q("SELECT 1 FROM items WHERE uid=? AND kind='read' AND data=?", uid, json.dumps([doc, n])):
        log(uid, "read", [doc, n], 10)
    return {"title": title, "text": text, "total": total}

PROMPTS = {"explain": "Explain this passage simply, with one example.", "simplify": "Rewrite this in plain language, keeping every idea.",
  "vocab": "List the difficult words with meaning, syllables and pronunciation.", "quiz": "Write 3 recall questions, then the answers at the end.",
  "story": "Write the requested story or chapter. Original work only. Follow the genre, characters and any rewrite or ending request."}

class AI(BaseModel):
    task: str
    text: str
    language: str = "English"

@app.post("/api/ai")
def ai(b: AI, uid=Depends(user)):
    if b.task not in PROMPTS: raise HTTPException(400, "Unknown task")
    out = llm(f"{PROMPTS[b.task]} Reply in {b.language}. Plain text.", [{"role": "user", "content": b.text[:24000]}])
    log(uid, b.task, {"input": b.text[:200], "output": out}, 5)
    return {"text": out}

def chunks(t, n):
    out = [""]
    for w in t.split():
        if len(out[-1]) + len(w) >= n: out.append("")
        out[-1] += w + " "
    return out

class Speak(BaseModel):
    text: str
    target: str = "en-IN"
    speaker: str = "priya"
    pace: float = 1.0

@app.post("/api/translate")
def translate(b: Speak, uid=Depends(user)):
    return {"text": " ".join(sarvam("POST", "/translate", json={"input": c, "source_language_code": "auto",
        "target_language_code": b.target, "model": "sarvam-translate:v1"})["translated_text"] for c in chunks(b.text[:8000], 1900))}

@app.post("/api/tts")
def tts(b: Speak, uid=Depends(user)):
    return {"audios": [sarvam("POST", "/text-to-speech", json={"text": c, "language_code": b.target, "model": "bulbul:v3",
        "speaker": b.speaker, "pace": b.pace})["audios"][0] for c in chunks(b.text[:5000], 2400)]}

@app.post("/api/stt")
def stt(file: UploadFile = File(...), language: str = Form("en-IN"), uid=Depends(user)):
    r = sarvam("POST", "/speech-to-text", files={"file": ("a.webm", file.file.read(), "audio/webm")},
               data={"model": "saaras:v3", "mode": "transcribe", "language_code": language})
    return {"text": r["transcript"]}

class Debate(BaseModel):
    doc: str
    page: int
    history: list[dict]
    language: str = "English"
    voice: bool = False

def transcript(b):
    return [{"role": "assistant" if m.get("role") == "assistant" else "user", "content": str(m.get("content", ""))[:3000]} for m in b.history[-20:]]

@app.post("/api/debate")
def debate(b: Debate, uid=Depends(user)):
    title, text, _ = page_of(uid, b.doc, b.page)
    system = ("You argue for the position of the author of the passage below, as an AI interpretation, not as the real person. Do not simply agree. "
      "Defend the argument, challenge weak counterarguments, name logical inconsistencies and quote the passage briefly. "
      "For fiction, do not treat a character's words as the author's view. "
      + ("This is a spoken conversation: answer in under 70 words of natural speech, with no labels, lists or symbols, and end by inviting a reply. "
         if b.voice else "Label claims [From the text] or [Interpretation]. Under 180 words. ")
      + f"Reply in {b.language}.\n"
      f"Work: {title}, page {b.page + 1}\nPASSAGE:\n{text[:8000]}")
    reply = llm(system, transcript(b))
    log(uid, "debate", {"doc": b.doc, "page": b.page, "history": transcript(b), "reply": reply}, 15)
    return {"text": reply}

@app.post("/api/score")
def score(b: Debate, uid=Depends(user)):
    title, text, _ = page_of(uid, b.doc, b.page)
    state = f"PASSAGE:\n{text[:6000]}\n\nDEBATE:\n" + "\n".join(f"{m['role']}: {m['content']}" for m in transcript(b))[-20000:]
    levels = ["very weak", "weak", "fair", "strong", "excellent"]
    names = {"evidence": "evidence quality", "logic": "logical soundness", "critical": "critical thinking", "overall": "overall performance"}
    prism = sarvam("POST", "/v2/systemone", json={"model": "sarvam-prism", "state": state, "questions":
        {k: {"type": "score", "instructions": f"Rate the user's {v} in this debate.", "criteria": levels} for k, v in names.items()}})
    report = llm("Coach the user (not the assistant). Give: strongest arguments, weakest arguments, missed opportunities, logical fallacies (only real ones), "
                 "and where they could have challenged the AI. Plain text.", [{"role": "user", "content": state}])
    out = {"scores": {k: prism["answers"][k] for k in names}, "report": report}
    log(uid, "score", out, 25)
    return out

class Item(BaseModel):
    kind: str
    data: dict

@app.post("/api/items")
def save(b: Item, uid=Depends(user)):
    if b.kind not in ("highlight", "bookmark", "saved_story", "read_aloud"): raise HTTPException(400, "Unknown kind")
    log(uid, b.kind, b.data, 2)
    return {}

@app.get("/api/stats")
def stats(uid=Depends(user)):
    days = {r[0] for r in q("SELECT day FROM items WHERE uid=?", uid)}
    d, streak = datetime.date.today(), 0
    if str(d) not in days: d -= datetime.timedelta(1)
    while str(d) in days: streak += 1; d -= datetime.timedelta(1)
    xp = q("SELECT COALESCE(SUM(xp),0) FROM items WHERE uid=?", uid)[0][0]
    week = str(datetime.date.today() - datetime.timedelta(6))
    return {"xp": xp, "level": 1 + xp // 200, "streak": streak,
            "weekPages": q("SELECT COUNT(*) FROM items WHERE uid=? AND kind='read' AND day>=?", uid, week)[0][0],
            "saved": [{"kind": k, "data": json.loads(v)} for k, v in q("SELECT kind,data FROM items WHERE uid=? AND kind IN ('highlight','bookmark','saved_story','score') ORDER BY rowid DESC LIMIT 30", uid)]}
