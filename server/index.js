import 'dotenv/config';
import express from 'express';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { askAboutReading, SarvamError, textToSpeech, translateText, understandText } from './sarvam.js';
import { extra } from './extra.js';
import { data } from './db.js';

const app = express();
const port = Number(process.env.PORT) || 3001;
const here = dirname(fileURLToPath(import.meta.url));
const distPath = resolve(here, '../dist');

app.use('/api/data', data);
app.use('/api/x', extra);
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (_request, response) => response.json({ status: 'ok' }));
app.get('/api/status', (_request, response) => response.json({
  configured: Boolean(process.env.SARVAM_API_KEY),
  models: { chat: 'sarvam-105b', translation: 'mayura:v1', speech: 'bulbul:v3' },
}));

app.post('/api/ai/understand', async (request, response, next) => {
  try {
    const { text, action, language = 'en-IN' } = request.body ?? {};
    if (typeof text !== 'string' || !text.trim()) return response.status(400).json({ error: 'Select some text first.' });
    if (text.length > 8000) return response.status(413).json({ error: 'Select a shorter passage (up to 8,000 characters).' });
    if (!['explain', 'simplify', 'vocabulary', 'summarize', 'define'].includes(action)) return response.status(400).json({ error: 'Choose a supported reading action.' });
    const answer = await understandText(text.trim(), action, language);
    return response.json({ answer });
  } catch (error) {
    return next(error);
  }
});

app.post('/api/ai/translate', async (request, response, next) => {
  try {
    const { text, targetLanguage } = request.body ?? {};
    if (typeof text !== 'string' || !text.trim()) return response.status(400).json({ error: 'Select a passage to translate.' });
    if (text.length > 20000) return response.status(413).json({ error: 'Choose a shorter passage (up to 20,000 characters).' });
    if (typeof targetLanguage !== 'string') return response.status(400).json({ error: 'Choose a target language.' });
    return response.json(await translateText(text.trim(), targetLanguage));
  } catch (error) {
    return next(error);
  }
});

app.post('/api/ai/companion', async (request, response, next) => {
  try {
    const { context, question, history, language = 'en-IN' } = request.body ?? {};
    if (typeof context !== 'string' || !context.trim()) return response.status(400).json({ error: 'Open a reading passage first.' });
    if (typeof question !== 'string' || !question.trim()) return response.status(400).json({ error: 'Add a question for Clariv.' });
    if (question.length > 700) return response.status(413).json({ error: 'Keep the question under 700 characters.' });
    const safeContext = context.slice(0, 8000);
    const safeHistory = Array.isArray(history)
      ? history.slice(-6).filter((message) => ['user', 'assistant'].includes(message?.role) && typeof message?.content === 'string')
        .map((message) => ({ role: message.role, content: message.content.slice(0, 700) }))
      : [];
    const answer = await askAboutReading(safeContext, question.trim(), safeHistory, language);
    return response.json({ answer });
  } catch (error) {
    return next(error);
  }
});

app.post('/api/ai/speech', async (request, response, next) => {
  try {
    const { text, language, pace } = request.body ?? {};
    if (typeof text !== 'string') return response.status(400).json({ error: 'Add a sentence to narrate.' });
    return response.json(await textToSpeech(text.trim(), language, pace));
  } catch (error) {
    return next(error);
  }
});

app.use((error, _request, response, _next) => {
  if (error instanceof SarvamError) return response.status(error.status).json({ error: error.message });
  if (error?.type === 'entity.too.large') return response.status(413).json({ error: 'That request is too large.' });
  if (error instanceof SyntaxError) return response.status(400).json({ error: 'Request body must be valid JSON.' });
  console.error('Unexpected API error:', error instanceof Error ? error.message : 'Unknown error');
  return response.status(500).json({ error: 'Something went wrong. Please try again.' });
});

if (existsSync(resolve(distPath, 'index.html'))) {
  app.use(express.static(distPath));
  app.get(/.*/, (_request, response) => response.sendFile(resolve(distPath, 'index.html')));
}

app.listen(port, () => console.log(`Clariv API listening on http://localhost:${port}`));
