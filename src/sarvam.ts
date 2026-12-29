export type ApiStatus = {
  configured: boolean;
  models: { chat: string; translation: string; speech: string };
};

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    const timeout = AbortSignal.timeout(100_000);
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new Error('This AI request took too long. Please try again.');
    }
    throw new Error('Clariv could not reach its AI service. Check the server connection and try again.');
  }

  const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (!response.ok) {
    const message = typeof payload?.error === 'string' ? payload.error : 'The request could not be completed.';
    const error = new Error(message) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Clariv received an invalid response from its AI service. Please try again.');
  return payload as T;
}

export async function getApiStatus() {
  let response: Response;
  try {
    response = await fetch('/api/status', { signal: AbortSignal.timeout(8_000) });
  } catch {
    throw new Error('Could not check the AI connection.');
  }
  if (!response.ok) throw new Error('Could not check the AI connection.');
  const payload = await response.json().catch(() => null) as Partial<ApiStatus> | null;
  if (typeof payload?.configured !== 'boolean' || !payload.models || typeof payload.models.chat !== 'string' || typeof payload.models.translation !== 'string' || typeof payload.models.speech !== 'string') {
    throw new Error('The AI status response was invalid.');
  }
  return payload as ApiStatus;
}

export async function understand(text: string, action: 'explain' | 'simplify' | 'vocabulary' | 'summarize' | 'define', language: string) {
  const payload = await post<{ answer?: unknown }>('/api/ai/understand', { text, action, language });
  if (typeof payload.answer !== 'string' || !payload.answer.trim()) throw new Error('The service returned an empty answer. Please try again.');
  return { answer: payload.answer.trim() };
}

export async function translate(text: string, targetLanguage: string, signal?: AbortSignal) {
  const payload = await post<{ translatedText?: unknown; sourceLanguageCode?: unknown; targetLanguageCode?: unknown }>('/api/ai/translate', { text, targetLanguage }, signal);
  if (typeof payload.translatedText !== 'string' || !payload.translatedText.trim()) throw new Error('The service returned an empty translation. Please try again.');
  if (payload.targetLanguageCode !== targetLanguage) throw new Error('Clariv received a translation for a different language. Please retry.');
  return {
    translatedText: payload.translatedText.trim(),
    sourceLanguage: typeof payload.sourceLanguageCode === 'string' ? payload.sourceLanguageCode : 'unknown',
    targetLanguageCode: payload.targetLanguageCode,
  };
}

export async function askCompanion(context: string, question: string, history: { role: 'user' | 'assistant'; content: string }[], language: string) {
  const payload = await post<{ answer?: unknown }>('/api/ai/companion', { context, question, history, language });
  if (typeof payload.answer !== 'string' || !payload.answer.trim()) throw new Error('The service returned an empty answer. Please try again.');
  return { answer: payload.answer.trim() };
}

export async function narrate(text: string, language: string, pace: number, signal?: AbortSignal) {
  const payload = await post<{ audio?: unknown; mimeType?: unknown; languageCode?: unknown; speaker?: unknown }>('/api/ai/speech', { text, language, pace }, signal);
  if (typeof payload.audio !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload.audio) || payload.audio.length % 4 !== 0) {
    throw new Error('Narration returned invalid audio data. Please try again.');
  }
  if (payload.mimeType !== 'audio/wav') throw new Error('Narration returned an unsupported audio format. Please try again.');
  if (payload.languageCode !== language || typeof payload.speaker !== 'string' || !payload.speaker) {
    throw new Error('Narration audio language did not match the requested text language. Please retry.');
  }
  return { audio: payload.audio, mimeType: payload.mimeType, languageCode: payload.languageCode, speaker: payload.speaker };
}
