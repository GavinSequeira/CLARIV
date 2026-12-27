"""Collections, validation rules and indexes. Safe to run repeatedly."""
from pymongo import ASCENDING as A, DESCENDING as D
from pymongo.errors import CollectionInvalid

S, I, N = {"bsonType": "string"}, {"bsonType": ["int", "long"]}, {"bsonType": ["int", "long", "double"]}
OS = {"bsonType": ["string", "null"]}

# name: (required fields and their types, [(index keys, options)])
COLLECTIONS = {
    "users": ({"email": S, "name": S, "salt": S, "password_hash": S, "created_at": S,
               "current_login_streak": I, "longest_login_streak": I},
              [([("email", A)], {"unique": True})]),
    "tokens": ({"user_id": S, "created_at": S}, [([("user_id", A)], {})]),
    "login_days": ({"user_id": S, "day": S}, [([("user_id", A), ("day", D)], {"unique": True})]),
    "reading_days": ({"user_id": S, "day": S, "minutes": I, "xp": I},
                     [([("user_id", A), ("day", D)], {"unique": True})]),
    "progress": ({"user_id": S, "book_id": S, "percent": N, "position": I, "minutes": I},
                 [([("user_id", A), ("book_id", A)], {"unique": True})]),
    "bookmarks": ({"user_id": S, "book_id": S, "anchor": S, "passage": S, "created_at": S},
                  [([("user_id", A), ("created_at", D)], {})]),
    "books": ({"title": S, "author": S, "category": S, "word_count": I, "section_count": I},
              [([("category", A), ("title", A)], {})]),
    "book_sections": ({"book_id": S, "order": I, "text": S},
                      [([("book_id", A), ("order", A)], {"unique": True})]),
    "documents": ({"user_id": OS, "filename": S, "status": S, "page_count": I, "created_at": S},
                  [([("user_id", A), ("created_at", D)], {})]),
    "document_chunks": ({"document_id": S, "order": I, "text": S},
                        [([("document_id", A), ("order", A)], {"unique": True})]),
    "debates": ({"user_id": S, "title": S, "passage": S, "transcript": {"bsonType": "array"}},
                [([("user_id", A), ("created_at", D)], {})]),
    "stories": ({"user_id": S, "title": S, "genre": S, "prompt": S, "content": S},
                [([("user_id", A), ("created_at", D)], {})]),
}


def apply_schema(db):
    for name, (fields, indexes) in COLLECTIONS.items():
        rule = {"$jsonSchema": {"bsonType": "object", "required": list(fields), "properties": fields}}
        try:
            db.create_collection(name, validator=rule)
        except CollectionInvalid:
            db.command("collMod", name, validator=rule)
        for keys, options in indexes:
            db[name].create_index(keys, **options)
