# Clariv database (MongoDB Atlas)

## Set up
1. In Atlas, create a free cluster, a database user, and add your IP under Network Access.
2. Copy `.env.example` to `.env` and paste your connection string.
3. Run:

       pip install -r requirements.txt
       python setup_database.py     # collections, rules, 71 books
       python fetch_news.py         # past 30 days of news; run daily to stay current

## Collections
| Collection | Holds |
|---|---|
| users | email, name, salted password hash, login streak |
| tokens | signed-in sessions (only a hash of each token) |
| login_days | one row per user per day signed in |
| reading_days | minutes and XP per user per day |
| progress | place in each book |
| books / book_sections | library details / full text by chapter or part |
| documents / document_chunks | upload details / extracted text only |
| bookmarks, stories, debates | saved work |

## Connecting the website (not done yet)
The site still uses its own SQLite database. `clariv_db.py` has a function for each thing it
saves, and passwords and tokens are handled on the server only. Still to do in the site:
call these functions from `backend/main.py`, add book-reading routes, show `dashboard_stats()`
on the home page, and after Document AI finishes call `save_document_text()` then delete the file.

Never put the connection string in the React code.

## Rights
Books come from Standard Ebooks and Project Gutenberg and are public domain in the US.
Most authors and translators are also out of copyright in India (life + 60 years), but check
each one before publishing the app widely. See BOOKS.md.
