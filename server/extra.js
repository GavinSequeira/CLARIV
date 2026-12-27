import express from 'express';
import { callSarvam, complete, requireKey, SarvamError } from './sarvam.js';
import languages from '../shared/languages.json' with { type: 'json' };

export const extra = express.Router();
extra.use(express.json({ limit: '12mb' }));
const name = (code) => languages.find((l) => l.code === code)?.label ?? 'English';
const cut = (v, n = 6000) => String(v ?? '').slice(0, n);
const route = (path, fn) => extra.post(path, async (req, res, next) => { try { res.json(await fn(req.body ?? {})); } catch (e) { next(e); } });
const file = (data, type) => new Blob([Buffer.from(String(data ?? ''), 'base64')], { type });

async function sarvamFetch(path, init = {}) {
  const r = await fetch(`https://api.sarvam.ai${path}`, { ...init, headers: { 'api-subscription-key': requireKey() }, signal: AbortSignal.timeout(45000) });
  if (!r.ok) { console.error(path, r.status, await r.text()); throw new SarvamError('Sarvam could not process that file.'); }
  return r.json();
}

route('/story', async ({ genre, characters, wish, language }) => {
  const out = await complete([
    { role: 'system', content: `Write an original, kind, age-appropriate story in ${name(language)} of about 350 words. Easy words and short sentences, written as flowing book paragraphs of 4 to 6 sentences each, with a blank line between paragraphs. Never put each sentence on its own line. First line is the title only.` },
    { role: 'user', content: `Genre: ${cut(genre, 60)}\nCharacters: ${cut(characters, 400)}\nAlso include: ${cut(wish, 600)}` },
  ], 1600);
  const [title, ...rest] = out.split(/\n+/);
  // Join short lines into book-like paragraphs of at least about 60 words.
  const paragraphs = [];
  for (const line of rest.map((l) => l.trim()).filter(Boolean)) {
    const last = paragraphs.length - 1;
    if (last >= 0 && paragraphs[last].split(/\s+/).length < 60) paragraphs[last] += ` ${line}`;
    else paragraphs.push(line);
  }
  return { title: title.replace(/[#*]/g, '').trim(), paragraphs };
});

route('/sign', async ({ frames, language }) => {
  if (!Array.isArray(frames) || frames.length < 3 || frames.length > 8) throw new SarvamError('Capture a short sequence of 3 to 8 sign frames.', 400);
  const images = frames.map((frame) => {
    const value = String(frame ?? '');
    if (value.length > 1_500_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new SarvamError('A camera frame was not valid. Try again with the camera in view.', 400);
    return { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${value}` } };
  });
  const languageName = name(language);
  const text = await complete([{ role: 'user', content: [
    { type: 'text', text: `These images are ordered snapshots from one short sign-language message. Interpret the sequence as signing, not as a request to caption the images. Identify a plausible plain-language transcript across common sign languages if possible. Do not infer a message from context or invent signs. Return only the signed message in ${languageName}. If there is not enough clear sign information, return exactly [UNCLEAR].` },
    ...images,
  ] }], 180, 'mimo-v2.6-flash');
  return { text: text.trim() };
});

route('/debate', async ({ context, history = [], language }) => {
  const turns = history.slice(-11).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: cut(m.content, 700) }));
  while (turns[0]?.role === 'assistant') turns.shift();
  return { answer: await complete([{ role: 'system', content: `This is debate practice. Speak as a simulation of the author of the text below, in ${name(language)}. Defend the text's ideas politely, admit when the text does not say something, and end with one short challenge question. Under 90 words.\n\nTEXT:\n${cut(context)}` }, ...turns], 500).catch(() => complete([{ role: 'system', content: `Speak as the author of this text, in ${name(language)}, under 90 words.\n${cut(context)}` }, ...turns], 500, 'gemma4')) };
});

route('/score', async ({ history = [], language }) => {
  const talk = history.map((m) => `${m.role === 'user' ? 'Student' : 'Opponent'}: ${cut(m.content, 700)}`).join('\n');
  const out = await complete([
    { role: 'system', content: `Judge only the Student as a debate coach. Reply with JSON only: {"score":0-100,"summary":"","good":[""],"improve":[{"point":"","how":""}]}. Write the text values in ${name(language)}.` },
    { role: 'user', content: cut(talk, 8000) },
  ], 900);
  let feedback;
  try { feedback = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); } catch { throw new SarvamError('The score could not be read. Please try again.'); }
  // Sarvam Prism gives the probability that each debating skill was shown; their average is the score.
  const skills = { 'Clear position': 'Did the Student state a clear position?', Reasons: 'Did the Student support claims with reasons or examples?', Rebuttal: 'Did the Student answer the Opponent’s points?', Respect: 'Was the Student respectful and on topic?' };
  try {
    const { answers } = await callSarvam('/v2/systemone', { model: 'sarvam-prism', state: cut(talk, 8000), questions: Object.fromEntries(Object.entries(skills).map(([key, instructions]) => [key, { type: 'noul', instructions }])) });
    const marks = Object.keys(skills).map((skill) => ({ skill, percent: Math.round(answers[skill].noul * 100) }));
    return { ...feedback, skills: marks, score: Math.round(marks.reduce((sum, m) => sum + m.percent, 0) / marks.length) };
  } catch (error) { console.error('Prism unavailable:', error.message); return feedback; }
});

route('/romanize', async ({ text, language }) => {
  const words = cut(text, 4000).match(/[\s\S]{1,900}(\s|$)/g) ?? [cut(text, 900)];
  const out = [];
  for (const input of words) out.push((await callSarvam('/transliterate', { input, source_language_code: language, target_language_code: 'en-IN' })).transliterated_text);
  return { text: out.join(' ') };
});

route('/stt', async ({ audio, type, language }) => {
  const form = new FormData();
  form.append('file', file(audio, type), 'speech.webm');
  form.append('model', 'saaras:v4');
  form.append('language_code', language);
  return { text: (await sarvamFetch('/speech-to-text', { method: 'POST', body: form })).transcript };
});

route('/ocr', async ({ data, type, language }) => {
  if (!['image/jpeg', 'image/png'].includes(type)) throw new SarvamError('Upload a JPG or PNG photo.', 400);
  const form = new FormData();
  form.append('file', file(data, type), type === 'image/png' ? 'page.png' : 'page.jpg');
  form.append('language', language);
  form.append('output_format', 'md');
  const { job_id } = await sarvamFetch('/doc-ai/v1/job/parse', { method: 'POST', body: form });
  for (let i = 0; i < 40; i += 1) {
    await new Promise((done) => setTimeout(done, 2000));
    const { status } = await sarvamFetch(`/doc-ai/v1/job/${job_id}/status`);
    if (['failed', 'rejected'].includes(status)) break;
    if (!['completed', 'partially_completed'].includes(status)) continue;
    const result = await sarvamFetch(`/doc-ai/v1/job/${job_id}/results`);
    const paragraphs = result.documents.flatMap((d) => d.pages ?? []).flatMap((p) => p.blocks ?? []).map((b) => (b.text ?? b.content ?? '').replace(/[#*|]/g, '').trim()).filter(Boolean);
    if (!paragraphs.length) break;
    const lid = await callSarvam('/text-lid', { input: paragraphs.join(' ').slice(0, 900) }).catch(() => ({}));
    return { paragraphs, language: languages.some((l) => l.code === lid.language_code) ? lid.language_code : language };
  }
  throw new SarvamError('No text could be read from that photo. Try a clearer one.');
});

route('/dictate', async ({ audio, language }) => {
  const form = new FormData();
  form.append('file', file(audio, 'audio/webm'), 'speech.webm');
  form.append('language_code', language);
  return { text: (await sarvamFetch('/v2/dictate', { method: 'POST', body: form })).text };
});

route('/clone', async ({ text, language, sample, type, consent }) => {
  if (consent !== true) throw new SarvamError('Confirm that the speaker agreed to have their voice copied.', 400);
  const form = new FormData();
  form.append('text', cut(text, 1000));
  form.append('language_code', language);
  form.append('ref_audio', file(sample, type), 'voice.webm');
  form.append('output_audio_codec', 'wav');
  const result = await sarvamFetch('/voices/clone', { method: 'POST', body: form });
  return { audio: result.audio_b64 ?? result.audio };
});
