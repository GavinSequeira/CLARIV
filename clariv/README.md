# Clariv
Read More. Understand Deeper. Remember Longer.

## Run
    cd backend
    python -m venv .venv
    .venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
    pip install -r requirements.txt
    copy .env.example .env           # macOS/Linux: cp; add SARVAM_API_KEY
    uvicorn main:app --reload

Second terminal, project root: `npm install` then `npm run dev`, open http://localhost:5173

## Background picture
Save it as `public/background.jpg`.

## Sarvam in the product
| Product | Used for | Endpoint |
|---|---|---|
| Sarvam 105B | explain, simplify, vocabulary, quiz, stories, debate, coaching | /v2/chat/completions |
| Bulbul v3 | listening, spoken debate | /text-to-speech |
| Saaras v3 | read-aloud tracking | /speech-to-text |
| Sarvam Translate | translation | /translate |
| Document AI | PDF and photo extraction | /doc-ai/v1/job/parse |
| Sarvam Prism | debate scoring | /v2/systemone |

Request shapes follow the `sarvamai` SDK in your original project. Not yet run against the live API.

## Demo path
Upload a page > explain > translate > listen > read aloud > debate > evaluate.

## Current limits
- SQLite and local processing; PostgreSQL, object storage and a job queue are not included. A restart interrupts running uploads.
- Listening highlights are timed estimates; read-aloud updates every 7 seconds and may miss words at chunk edges.
- 500-page PDFs are not verified against Document AI limits.
- Library has five public-domain Project Gutenberg titles in each of Classics, Autobiography, Biography, Newspapers and Magazines. Newspapers and magazines are historical issues, not current news.
- Voice debate is turn-based: it listens until you pause, then the AI replies aloud. It needs microphone permission.
- No transliteration, separate analysis/profile pages, achievements or daily challenges yet.
