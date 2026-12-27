"""Run once: creates the collections and loads the library. Running again is safe."""
import gzip
import json
from pathlib import Path

from pymongo import ReplaceOne

from clariv_db import ClarivDB
from schema import apply_schema

HERE = Path(__file__).parent


def load(db):
    for name in ("books", "book_sections"):
        batch = []
        with gzip.open(HERE / "data" / f"{name}.jsonl.gz", "rt", encoding="utf-8") as lines:
            for line in lines:
                row = json.loads(line)
                batch.append(ReplaceOne({"_id": row["_id"]}, row, upsert=True))
                if len(batch) == 100:
                    db[name].bulk_write(batch)
                    batch = []
        if batch:
            db[name].bulk_write(batch)
        print(f"{name}: {db[name].count_documents({})}")


if __name__ == "__main__":
    store = ClarivDB()
    store.client.admin.command("ping")
    apply_schema(store.db)
    load(store.db)
    print("Database is ready. Users start empty.")
