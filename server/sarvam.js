import { createRequire } from 'node:module';

const API_ROOT = 'https://api.sarvam.ai';
const languages = createRequire(import.meta.url)('../shared/languages.json');
const LANGUAGE_BY_CODE = new Map(languages.map((language) => [language.code, language]));
const MAYURA_LANGUAGES = new Set(languages.filter((language) => language.translationModel === 'mayura:v1').map((language) => language.code));
const TTS_LANGUAGES = new Set(languages.filter((language) => language.speechModel === 'bulbul:v3').map((language) => language.code));
const LANGUAGE_NAMES = new Map(languages.map((language) => [language.code, language.label]));

export class SarvamError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

export function requireKey() {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new SarvamError('The service is not connected yet. Add the API key to .env to enable live AI.', 503);
  return key;
}

const RETRYABLE_STATUSES = new Set([429, 502, 503]);

function retryDelayMs(response) {
  const retryAfter = response.headers.get('retry-after');
  if (!retryAfter) return response.status === 429 ? 700 : 300;
  const seconds = Number(retryAfter);
  const requestedDelay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - Date.now();
  return Math.max(100, Math.min(3000, Number.isFinite(requestedDelay) ? requestedDelay : 700));
}

export async function callSarvam(path, body) {
  const key = requireKey();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response;
    try {
      response = await fetch(`${API_ROOT}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'api-subscription-key': key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45_000),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError') throw new SarvamError('The service took too long to respond. Please try again.', 504);
      throw new SarvamError('Could not reach the service. Check your connection and try again.', 502);
    }

    if (response.ok) {
      try {
        return await response.json();
      } catch {
        throw new SarvamError('The service returned an unreadable response. Please try again.', 502);
      }
    }

    if (attempt === 0 && RETRYABLE_STATUSES.has(response.status)) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs(response)));
      continue;
    }

    const status = response.status === 429 ? 429 : response.status === 402 ? 402 : response.status === 401 || response.status === 403 ? 503 : 502;
    const message = response.status === 429
      ? 'The service is busy right now. Please wait a moment and try again.'
      : response.status === 402
        ? 'The service account has no available credits. Check its billing dashboard.'
        : response.status === 401 || response.status === 403
          ? 'The service did not accept this API key. Check the API key in .env.'
          : 'The service could not complete that request. Please try again.';
    console.error(`Sarvam ${path} returned HTTP ${response.status}`);
    throw new SarvamError(message, status);
  }
  throw new SarvamError('The service could not complete that request. Please try again.', 502);
}

export async function complete(messages, maxTokens = 450, model = 'sarvam-105b') {
  const result = await callSarvam('/v2/chat/completions', {
    model,
    messages,
    temperature: 0.25,
    reasoning_effort: 'none',
    max_tokens: maxTokens,
  });
  const choice = result?.choices?.[0];
  const answer = choice?.message?.content;
  if (choice?.finish_reason === 'length') throw new SarvamError('The service reached its response limit before completing the answer. Try a shorter passage.', 502);
  if (choice?.finish_reason === 'content_filter') throw new SarvamError('The service could not return an answer for that passage.', 502);
  if (typeof answer !== 'string' || !answer.trim()) throw new SarvamError('The service returned an empty answer. Please try again.', 502);
  return answer.trim();
}

export async function understandText(text, action, language = 'en-IN') {
  const instruction = {
    explain: 'Explain the selected passage in clear, friendly language. Preserve the author’s meaning. Add a short contextual example only if it helps.',
    simplify: 'Rewrite the passage in simpler, natural language without removing important ideas or changing its meaning. Return only the rewritten passage.',
    vocabulary: 'The user message contains either a selected word or phrase followed by its surrounding reading context, or a passage with no selected word. When a selected term is given, explain that exact term as it is used in the supplied context; do not say that no text was selected. Give a concise simple contextual meaning and one example that fits the passage without inventing facts. If no term was selected, identify one potentially unfamiliar word from the passage and explain it.',
    summarize: 'Summarize the provided reading section in a few short, accessible sentences. Keep the author’s main points and do not add claims that are not in the text.',
    define: 'Give a concise dictionary-style definition for the supplied word or phrase. Include its part of speech and one short plain-language example. Use the supplied context only to choose the relevant sense; do not describe the whole passage.',
  }[action];
  const languageName = LANGUAGE_NAMES.get(language);
  if (!instruction) throw new SarvamError('Choose a supported reading action.', 400);
  if (!languageName) throw new SarvamError('Choose a supported response language.', 400);
  return complete([
    { role: 'system', content: `${instruction} Reply in ${languageName}. Be concise. If the text does not support an answer, say so rather than guessing.` },
    { role: 'user', content: text },
  ]);
}

export async function askAboutReading(context, question, history, language = 'en-IN') {
  const languageName = LANGUAGE_NAMES.get(language);
  if (!languageName) throw new SarvamError('Choose a supported response language.', 400);
  const messages = [
    {
      role: 'system',
      content: `You are Clariv, a calm and encouraging reading companion. Answer using the supplied reading passage as your source. Clearly distinguish an inference from something stated in the passage. If the passage does not contain the answer, say that and offer a useful way to think about it. Keep answers short, accessible, and non-judgmental. The reader may request a simpler explanation. Reply in ${languageName}.\n\nCURRENT READING:\n${context}`,
    },
    ...history,
    { role: 'user', content: question },
  ];
  return complete(messages, 550);
}

function splitTranslation(text, limit = 900) {
  const parts = [];
  let remaining = text.trim();
  while (remaining.length > limit) {
    let end = remaining.lastIndexOf(' ', limit);
    if (end < Math.floor(limit * 0.55)) end = limit;
    parts.push(remaining.slice(0, end).trim());
    remaining = remaining.slice(end).trim();
  }
  if (remaining) parts.push(remaining);
  return parts;
}

export async function translateText(text, targetLanguage) {
  if (text.length > 20_000) throw new SarvamError('This passage is too large for one translation request. Select a shorter section.', 413);
  if (!MAYURA_LANGUAGES.has(targetLanguage)) throw new SarvamError('Choose a language supported for translation.', 400);
  const paragraphs = text.split(/\n{2,}/).map((paragraph) => paragraph.trim()).filter(Boolean);
  const output = [];
  let sourceLanguage = 'unknown';
  for (const paragraph of paragraphs) {
    const translatedParts = [];
    for (const part of splitTranslation(paragraph)) {
      const result = await callSarvam('/translate', {
        input: part,
        source_language_code: 'auto',
        target_language_code: targetLanguage,
        model: LANGUAGE_BY_CODE.get(targetLanguage).translationModel,
        mode: 'modern-colloquial',
        output_script: 'fully-native',
      });
      if (typeof result?.translated_text !== 'string' || !result.translated_text.trim()) {
        throw new SarvamError('The service returned an empty translation. Please try again.', 502);
      }
      translatedParts.push(result.translated_text.trim());
      if (sourceLanguage === 'unknown' && result.source_language_code) sourceLanguage = result.source_language_code;
    }
    output.push(translatedParts.join(' '));
  }
  const target = LANGUAGE_BY_CODE.get(targetLanguage);
  return {
    translatedText: output.join('\n\n'),
    sourceLanguage,
    sourceLanguageCode: sourceLanguage,
    targetLanguage: target.label,
    targetLanguageCode: targetLanguage,
  };
}

export async function textToSpeech(text, language, pace) {
  const voice = LANGUAGE_BY_CODE.get(language);
  if (!TTS_LANGUAGES.has(language) || voice?.speechModel !== 'bulbul:v3') throw new SarvamError('Narration does not support that narration language yet.', 400);
  if (!text || text.length > 2500) throw new SarvamError('Select a sentence of 2,500 characters or fewer to narrate.', 400);
  const result = await callSarvam('/text-to-speech', {
    text,
    language_code: language,
    model: voice.speechModel,
    speaker: voice.speaker,
    pace: Math.max(0.5, Math.min(2, Number(pace) || 1)),
    output_audio_codec: 'wav',
  });
  const audio = result?.audios?.[0];
  if (typeof audio !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio) || audio.length % 4 !== 0) {
    throw new SarvamError('Narration returned invalid audio data. Please try again.', 502);
  }
  const wav = Buffer.from(audio, 'base64');
  if (wav.length < 12 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new SarvamError('Narration returned an invalid WAV audio file. Please try again.', 502);
  }
  return { audio, mimeType: 'audio/wav', languageCode: language, speaker: voice.speaker };
}
