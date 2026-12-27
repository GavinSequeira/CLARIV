# Clariv

**Read in the way that works for you. Understand what you read. Build a habit that lasts.**

Clariv is an adaptive, multilingual reading companion for people who want a more comfortable way into a page—whether they are learning a language, meeting an unfamiliar idea, or simply trying to make reading part of the day.

## The demo journey

1. Start at Home, continue the saved reading, choose a sample from Explore, or open a local `.txt` from Library.
2. Read in the original interface, then open reader settings for presets and optional typography, spacing, contrast, width, focus, and page tone controls.
3. Open Translate, choose a language, and translate a passage or the whole document. Switch between original, translated, and parallel reading without replacing the source text.
4. Listen sentence-by-sentence with Sarvam Bulbul when a key is configured, or explicitly use the browser/device voice in sample mode. Pause/resume and sentence highlighting are built into the reader.
5. Select text to explain or simplify it, or open the collapsible companion for questions grounded in the current reading. Save a bookmark and find your reading rhythm and custom timer in Progress.

## What is included

- **Comfortable reader:** Standard, Focus, Comfortable, and Dyslexia-friendly presets set real starting preferences. The reader toolbar has matching controls for font size, font family, focus, narration, and speed from 0.5× to 2.0×. Dyslexia mode applies across the app and breaks longer words with alternating separators. These are configurable reading supports, not medical treatment.
- **Library:** Browse the bundled book catalog by genre, starting with Fiction. Covers show book titles and authors; newspaper covers show the edition date. Search readings by title, author, or genre. Import validated plain-text `.txt` files up to 2 MB; empty, unreadable, and unsupported files report an error. Source text is not replaced by AI output.
- **Narration:** Sarvam Bulbul `POST /text-to-speech` (Bulbul v3) synthesizes sentence-sized audio with adjustable pace. The matching sentence is highlighted during playback. When no key is configured, narration uses the browser’s speech engine and is labelled as device/demo voice.
- **Translation:** Mayura v1 translates a selected passage or the complete document into Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Odia, or English. Paragraphs are translated progressively, completed paragraphs are cached for recovery, and original-only, translated-only, and parallel views preserve the original and reading position.
- **Understanding and companion:** Sarvam-105B explains, simplifies, defines, or contextualizes vocabulary, and answers short questions grounded in the current paragraph. A floating dictionary lookup accepts pasted words. Saved vocabulary can be expanded in Library and syncs to a signed-in account when the database is configured.
- **Debate and sign input:** The reader can run a voice debate or open a camera sign mode. Sign mode samples up to eight local camera frames when the reader sends a turn, asks the configured multimodal Sarvam model to interpret them, then speaks the author's reply. Camera snapshots are sent to the AI service only after the reader presses Send signed thought; results can vary by sign language and clarity.
- **Continuity and statistics:** Reading position (restored to the saved paragraph), bookmarks, saved vocabulary, reader preferences, imported text, daily/weekly goals, daily reading time, contextual reader sessions, and custom timer history are saved in this browser’s local storage. Signed-in accounts can also sync saved vocabulary when MongoDB is configured. Statistics includes time/session charts, streaks, document/language/mode/listening breakdowns, and goal history. Older installs retain daily time totals, while session-level breakdowns begin when the updated tracker is first used; unavailable history is shown as unavailable, not zero.

## Run locally

Requires Node.js 20 or newer.

```powershell
npm.cmd install
Copy-Item .env.example .env
# Edit .env and add your Sarvam key to SARVAM_API_KEY
npm.cmd run dev
```

Open the Vite URL, normally `http://localhost:5173/`. The Express API listens on `http://localhost:3001`; Vite proxies `/api` requests to it. Stop the development servers with `Ctrl+C`.

To build and run the production app:

```powershell
npm.cmd run build
npm.cmd start
```

The production server serves `dist/` and the same API from port 3001. If you change `PORT`, also change the Vite proxy in `vite.config.ts` for development.

## Sarvam setup and service boundary

Create an API subscription key in the [Sarvam dashboard](https://dashboard.sarvam.ai/), then set it in the server-only `.env` file:

```env
SARVAM_API_KEY=your_real_key_here
PORT=3001
```

Never commit `.env` or expose the key through a `VITE_` variable. `.env.example` contains placeholders only. The browser talks to Clariv’s Express routes; the backend attaches `api-subscription-key` and makes the provider request. `/api/status` reports only whether a key is present, not its value.

Live model routes, verified against Sarvam’s current API reference:

| Clariv feature | Sarvam API | Notes |
| --- | --- | --- |
| Explain, simplify, vocabulary, companion | [`POST /v2/chat/completions`](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2) · `sarvam-105b` | New V2 OpenAI-compatible chat API; short, passage-grounded replies. `reasoning_effort: "none"` reserves the bounded token budget for user-facing answers; empty or truncated responses are rejected. |
| Translate | [`POST /translate`](https://docs.sarvam.ai/api-reference/text/translate-text) · `mayura:v1` | Mayura limit is 1,000 characters per request; Clariv chunks longer passages while preserving paragraph breaks, up to 20,000 characters per API call. Completed document paragraphs remain cached if a later request fails. |
| Narrate | [`POST /text-to-speech`](https://docs.sarvam.ai/api-reference/text-to-speech/convert) · `bulbul:v3` | WAV response, 2,500-character limit per sentence, `pace` 0.5–2.0. Bulbul v3 is chosen for its documented `shubh` speaker across the supported TTS languages. WAV headers are checked server-side; the browser caches a bounded number of recent sentences and aborts pending requests when playback stops or the reader closes. |

Sarvam requests only occur when a key is configured. Calls have a 45-second provider timeout and one bounded retry for rate limits or transient gateway/service errors; invalid provider responses are rejected rather than presented as successful. Without a key, the sample library, local preferences/progress, and clearly labelled device-voice narration still work; live text explanation, translation, companion answers, and Bulbul narration report that setup is needed instead of returning fabricated AI results. Provider errors, invalid keys, timeouts, and rate limits are surfaced as actionable messages.

Reading excerpts and companion questions are sent to Sarvam when you use a live AI action. Clariv itself does not upload or sync your library. Imported text and saved progress remain in this browser’s local storage.

## Architecture

- `src/` — React + TypeScript responsive reader, accessibility preferences, browser persistence, and a small client API layer.
- `server/index.js` — Express routes, payload validation, live-configuration status, and production static serving.
- `server/sarvam.js` — server-only Sarvam request/service layer for chat, translation, and speech.
- `vite.config.ts` — local `/api` proxy to Express.

## Intentional MVP boundaries

- Text import currently supports `.txt`; there is no PDF/EPUB parser. Account sync depends on a configured MongoDB database.
- Progress and timer records remain local to this browser. The timer supports custom hours/minutes/seconds, count-up, countdown, pause/resume, and optional breaks.
- Bulbul narration is sentence-aligned by requesting one sentence at a time; playback has a short synthesis pause between sentences rather than using audio word timestamps.
- Voice questions (Saaras speech-to-text) and real-time streaming narration are not included in this focused MVP. Text questions and typed interaction are the reliable path today.
- If you adjust the Sarvam model or language set, update the server allowlists and the UI together.
