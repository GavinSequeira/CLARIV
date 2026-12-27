"""Adds the last 30 days of Mongabay India as one "newspaper edition" per day.

Mongabay publishes under a Creative Commons licence (check its current terms);
keep the author, link and licence line with each article and don't alter the text.
It is an environment and science news outlet, not a general daily paper.
"""
import html
import sys
from collections import defaultdict
from datetime import datetime, timedelta

import httpx
from bs4 import BeautifulSoup

from clariv_db import TZ, ClarivDB

SITE = "https://india.mongabay.com"
HEADERS = {"User-Agent": "ClarivReader/1.0 (student reading app)"}


def plain(fragment):
    soup = BeautifulSoup(fragment, "html.parser")
    for tag in soup(["script", "style", "figure", "iframe"]):
        tag.decompose()
    blocks = [b.get_text(" ", strip=True) for b in soup.find_all(["p", "h2", "h3", "li"])]
    return "\n\n".join(b for b in blocks if b)


def from_api(http, since):
    page = 1
    while True:
        r = http.get(f"{SITE}/wp-json/wp/v2/posts", params={
            "after": since.strftime("%Y-%m-%dT00:00:00"), "per_page": 50, "page": page,
            "_fields": "date,link,title,content"})
        r.raise_for_status()
        for p in r.json():
            yield p["date"][:10], html.unescape(p["title"]["rendered"]), p["link"], plain(p["content"]["rendered"])
        if page >= int(r.headers.get("X-WP-TotalPages", 1)):
            return
        page += 1


def from_feed(http, since):
    for page in range(1, 31):
        r = http.get(f"{SITE}/feed/", params={"paged": page})
        if r.status_code == 404:
            return
        r.raise_for_status()
        items = BeautifulSoup(r.content, "xml").find_all("item")
        for item in items:
            day = datetime.strptime(item.pubDate.text, "%a, %d %b %Y %H:%M:%S %z").astimezone(TZ).date()
            if day < since:
                return
            body = item.find("encoded") or item.find("description")
            yield day.isoformat(), item.title.text, item.link.text, plain(body.text)
        if not items:
            return


def collect(http, since):
    for source in (from_api, from_feed):
        try:
            found = [a for a in source(http, since) if a[3]]
            if found:
                return found
        except Exception as exc:
            print(f"{source.__name__} failed: {exc}")
    return []


def store_editions(db, articles, since):
    days = defaultdict(list)
    for day, title, link, text in articles:
        if day >= since.isoformat():
            days[day].append((title, f"{text}\n\nSource: Mongabay India, {link}"))
    for day, items in days.items():
        book_id = f"news-{day}"
        words = sum(len(t.split()) for _, t in items)
        db.book_sections.delete_many({"book_id": book_id})
        db.book_sections.insert_many([
            {"_id": f"{book_id}:{n:04d}", "book_id": book_id, "order": n, "title": title, "text": text}
            for n, (title, text) in enumerate(items)])
        db.books.replace_one({"_id": book_id}, {
            "_id": book_id, "title": f"Mongabay India, {day}", "author": "Mongabay India", "year": day[:4],
            "category": "Newspaper", "cover": "ink", "word_count": words, "pages": max(1, round(words / 250)),
            "minutes": max(1, round(words / 220)), "section_count": len(items), "selection": False,
            "source": "Mongabay India", "url": SITE, "note": f"News published on {day}."}, upsert=True)
    # keep only the past month
    old = [b["_id"] for b in db.books.find({"category": "Newspaper", "_id": {"$lt": f"news-{since.isoformat()}"}})]
    db.book_sections.delete_many({"book_id": {"$in": old}})
    db.books.delete_many({"_id": {"$in": old}})
    return len(days)


if __name__ == "__main__":
    since = datetime.now(TZ).date() - timedelta(days=30)
    with httpx.Client(timeout=40, headers=HEADERS, follow_redirects=True) as http:
        articles = collect(http, since)
    if not articles:
        sys.exit("No articles downloaded. Nothing was changed.")
    print(f"Saved {store_editions(ClarivDB().db, articles, since)} daily editions.")
