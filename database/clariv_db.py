"""Everything the Clariv backend needs from MongoDB.

    from clariv_db import ClarivDB
    store = ClarivDB()          # reads MONGODB_URI from the environment or .env
"""
import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from pymongo import MongoClient, ReturnDocument
from pymongo.errors import DuplicateKeyError

load_dotenv()
TZ = ZoneInfo(os.getenv("APP_TIMEZONE", "Asia/Kolkata"))  # decides when a "day" starts
CHUNK = 200_000  # characters per stored piece of an uploaded document


def now():
    return datetime.now(timezone.utc).isoformat()


def today():
    return datetime.now(TZ).date()


def _hash(password, salt):  # same scheme as the existing Clariv backend
    return hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 310_000).hex()


def _public(user):
    return {"id": user["_id"], "name": user["name"], "email": user["email"]}


class ClarivDB:
    def __init__(self, uri=None, name=None, client=None):
        self.client = client or MongoClient(uri or os.environ["MONGODB_URI"])
        self.db = self.client[name or os.getenv("MONGODB_DB", "clariv")]

    # ---------- accounts ----------
    def create_user(self, email, password, name=None):
        email = email.strip().lower()
        if "@" not in email or len(password) < 8:
            raise ValueError("Enter a valid email and a password of at least 8 characters")
        salt = secrets.token_hex(16)
        user = {"_id": secrets.token_urlsafe(12), "email": email,
                "name": (name or email.split("@")[0]).strip() or "Reader",
                "salt": salt, "password_hash": _hash(password, salt), "created_at": now(),
                "last_login_day": None, "current_login_streak": 0, "longest_login_streak": 0}
        try:
            self.db.users.insert_one(user)
        except DuplicateKeyError:
            raise ValueError("An account with that email already exists") from None
        return _public(user)

    def verify_user(self, email, password):
        """Return the user if the email and password match, otherwise None."""
        user = self.db.users.find_one({"email": email.strip().lower()})
        if not user or not hmac.compare_digest(_hash(password, user["salt"]), user["password_hash"]):
            return None
        self.record_login(user["_id"])
        return _public(user)

    def create_token(self, user_id):
        token = secrets.token_urlsafe(36)
        self.db.tokens.insert_one({"_id": hashlib.sha256(token.encode()).hexdigest(),
                                   "user_id": user_id, "created_at": now()})
        return token

    def user_from_token(self, token):
        """Call on every page load: a returning signed-in visit also counts for the streak."""
        row = self.db.tokens.find_one({"_id": hashlib.sha256(token.encode()).hexdigest()})
        user = row and self.db.users.find_one({"_id": row["user_id"]})
        if not user:
            return None
        self.record_login(user["_id"])
        return _public(user)

    def delete_token(self, token):
        self.db.tokens.delete_one({"_id": hashlib.sha256(token.encode()).hexdigest()})

    # ---------- login streak ----------
    def record_login(self, user_id):
        day = today().isoformat()
        yesterday = (today() - timedelta(days=1)).isoformat()
        self.db.login_days.update_one({"user_id": user_id, "day": day},
                                      {"$setOnInsert": {"first_at": now()}}, upsert=True)
        # One atomic update, so two tabs opening together can't count a day twice.
        self.db.users.update_one({"_id": user_id, "last_login_day": {"$ne": day}}, [
            {"$set": {"current_login_streak": {"$cond": [
                {"$eq": ["$last_login_day", yesterday]}, {"$add": ["$current_login_streak", 1]}, 1]},
                "last_login_day": day}},
            {"$set": {"longest_login_streak": {"$max": ["$longest_login_streak", "$current_login_streak"]}}},
        ])

    # ---------- reading time ----------
    def record_reading(self, user_id, book_id, minutes, percent=0, position=0):
        minutes = max(0, min(int(minutes), 600))
        self.db.reading_days.update_one({"user_id": user_id, "day": today().isoformat()},
                                        {"$inc": {"minutes": minutes, "xp": minutes * 5}}, upsert=True)
        self.db.progress.update_one({"user_id": user_id, "book_id": book_id},
                                    {"$set": {"percent": float(percent), "position": int(position), "updated_at": now()},
                                     "$inc": {"minutes": minutes}}, upsert=True)

    def dashboard_stats(self, user_id):
        """Login streak, minutes this week and the last seven days, ready to display."""
        user = self.db.users.find_one({"_id": user_id})
        rows = {r["day"]: r for r in self.db.reading_days.find({"user_id": user_id})}
        week = []
        for back in range(6, -1, -1):
            d = today() - timedelta(days=back)
            week.append({"day": d.isoformat(), "weekday": d.strftime("%a"),
                         "minutes": rows.get(d.isoformat(), {}).get("minutes", 0),
                         "logged_in": bool(self.db.login_days.find_one({"user_id": user_id, "day": d.isoformat()}))})
        alive = user["last_login_day"] in (today().isoformat(), (today() - timedelta(days=1)).isoformat())
        return {"login_streak": user["current_login_streak"] if alive else 0,
                "longest_login_streak": user["longest_login_streak"],
                "minutes_this_week": sum(d["minutes"] for d in week), "last_7_days": week,
                "total_minutes": sum(r["minutes"] for r in rows.values()),
                "xp": sum(r["xp"] for r in rows.values())}

    # ---------- library ----------
    def list_books(self, category=None):
        return list(self.db.books.find({"category": category} if category else {}).sort("title"))

    def get_section(self, book_id, order=0):
        """Load one chapter or part at a time, so pages stay fast."""
        return self.db.book_sections.find_one({"book_id": book_id, "order": order})

    # ---------- uploaded documents: extracted text only, never the file ----------
    def create_document(self, user_id, filename, page_count=1):
        doc_id = secrets.token_urlsafe(12)
        self.db.documents.insert_one({"_id": doc_id, "user_id": user_id, "filename": filename,
                                      "status": "processing", "page_count": int(page_count),
                                      "completed_pages": 0, "error": "", "created_at": now()})
        return doc_id

    def save_document_text(self, doc_id, text):
        if not text.strip():
            return self.fail_document(doc_id, "No readable text was found in this document")
        self.db.document_chunks.delete_many({"document_id": doc_id})
        self.db.document_chunks.insert_many([
            {"document_id": doc_id, "order": n, "text": text[i:i + CHUNK]}
            for n, i in enumerate(range(0, len(text), CHUNK))])
        doc = self.db.documents.find_one({"_id": doc_id})
        self.db.documents.update_one({"_id": doc_id}, {"$set": {
            "status": "completed", "completed_pages": doc["page_count"], "characters": len(text), "error": ""}})

    def fail_document(self, doc_id, error):
        self.db.documents.update_one({"_id": doc_id}, {"$set": {"status": "failed", "error": str(error)[:500]}})

    def list_documents(self, user_id):
        return list(self.db.documents.find({"user_id": user_id}).sort("created_at", -1))

    def get_document(self, user_id, doc_id):
        doc = self.db.documents.find_one({"_id": doc_id, "user_id": user_id})
        if doc:
            doc["content"] = "".join(c["text"] for c in
                                     self.db.document_chunks.find({"document_id": doc_id}).sort("order"))
        return doc

    def delete_document(self, user_id, doc_id):
        if self.db.documents.delete_one({"_id": doc_id, "user_id": user_id}).deleted_count:
            self.db.document_chunks.delete_many({"document_id": doc_id})
            return True
        return False

    # ---------- bookmarks, stories, debates ----------
    def _add(self, collection, user_id, **fields):
        key = secrets.token_urlsafe(10)
        self.db[collection].insert_one({"_id": key, "user_id": user_id, "created_at": now(), **fields})
        return key

    def add_bookmark(self, user_id, book_id, anchor, passage, note=""):
        return self._add("bookmarks", user_id, book_id=book_id, anchor=anchor, passage=passage, note=note)

    def save_story(self, user_id, title, genre, prompt, content):
        return self._add("stories", user_id, title=title, genre=genre, prompt=prompt, content=content)

    def save_debate(self, user_id, title, passage, transcript, evaluation=""):
        return self._add("debates", user_id, title=title, passage=passage,
                         transcript=transcript, evaluation=evaluation)

    def saved(self, collection, user_id):  # "bookmarks", "stories" or "debates"
        return list(self.db[collection].find({"user_id": user_id}).sort("created_at", -1))
