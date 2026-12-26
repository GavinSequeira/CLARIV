# Clariv

Clariv is a reading and learning workspace for the web. It brings an accessible reading room, source-aware AI assistance, voice practice, document OCR, translation, debate and progress tracking into one calm, editorial interface.

## What is included

- **Reading room:** public-domain sample text, adjustable type and spacing, focus mode, highlights, bookmarks, vocabulary help and translation.
- **Library:** six curated public-domain titles with source links. The embedded reader includes a short *Pride and Prejudice* excerpt; other full editions open at Project Gutenberg.
- **Read aloud and voice practice:** Bulbul speech generation in 11 languages, plus microphone practice with Saaras transcription and word timestamps. Browser live captions are shown when Web Speech is available.
- **Scan and study:** async Document AI Parse for PDF, JPEG, PNG and TIFF, up to 500 PDF pages. Large PDFs are sent in 20-page chunks to match the Parse API limit.
- **Language tools:** translation, language identification and transliteration.
- **Debate and story studio:** passage-grounded debate, Prism scoring, and original story generation.
- **Accounts and persistence:** email/password accounts, revocable bearer sessions, SQLite-backed bookmarks, saved stories, debates and reading history.

Sarvam calls are made by the backend. The browser never receives the API key. Requests use Sarvam 105B for reading assistance, debates and stories; Prism for debate scores; Bulbul v3 for multilingual speech; Saaras v4 for transcription; Mayura or Sarvam Translate for translation; and Sarvam Document AI Parse for OCR.

## Requirements

- Node.js 20.19+ or 22.12+
- Python 3.11+
- A Sarvam AI API key for AI, speech and Document AI features

## Run locally on Windows

Open two PowerShell windows from the Clariv folder.

### 1. Configure and start the backend

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
notepad .env
```

Put your key in `SARVAM_API_KEY` inside `backend/.env`, save the file, then start the API:

```powershell
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

The API docs are at <http://127.0.0.1:8000/docs>. SQLite and temporary upload files are created under `backend/data/`.

### 2. Start the web app

From the project root in the other PowerShell window:

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open the Vite URL shown in the terminal (normally <http://localhost:5173>). `VITE_API_BASE` can point the UI to a different backend URL in `.env.local`.

## API routes

- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
- `GET /api/library`, `GET/POST /api/progress`, `GET/POST /api/bookmarks`
- `POST /api/ai/assist`, `POST /api/debate/reply`, `POST /api/debate/evaluate`
- `POST /api/translate`, `POST /api/language/detect`, `POST /api/transliterate`
- `POST /api/audio/speech`, `POST /api/audio/transcribe`
- `POST /api/documents/upload`, `GET/DELETE /api/documents/{id}`
- `POST/GET /api/stories`, `POST /api/stories/generate`, `POST/GET /api/debates`
- `GET /api/health`

## Data and deployment notes

The included database is SQLite, intended for local and single-instance hackathon use. For a multi-instance deployment, move persistence to PostgreSQL and uploaded documents to private object storage, configure HTTPS and production CORS origins, set a strong `TOKEN_SECRET`, add rate limits, and use a production identity/session policy. The local account flow is functional but is not a complete production identity service.

Uploaded files are processed from a local temporary directory and removed after OCR finishes. The extracted text stays in the local SQLite database until the app data is removed. Document AI and model calls use your Sarvam account and may consume its credits. Do not upload sensitive documents unless your organization has approved the service and retention settings.

Never place `SARVAM_API_KEY` in a `VITE_*` variable or frontend source. Keep the populated `backend/.env` out of version control and share only the blank `.env.example`.
