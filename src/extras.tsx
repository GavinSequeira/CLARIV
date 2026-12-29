import { DebateJerry, JerryArt, storyOrder } from './Jerry';
import { useEffect, useRef, useState } from 'react';
import { askCompanion, narrate } from './sarvam';
import { translationLanguages, type ReadingArticle } from './data';
import './extras.css';
import { createPortal } from 'react-dom';
import { track } from './account';

const post = async (path: string, body: unknown) => {
  const r = await fetch(`/api/x${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? 'Something went wrong. Try again.');
  return j;
};
const base64 = (blob: Blob) => new Promise<string>((ok) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.readAsDataURL(blob); });
const newArticle = (title: string, paragraphs: string[], language: string, category: string): ReadingArticle =>
  ({ id: `${category}-${Date.now()}`, title, author: 'Clariv AI', category, minutes: Math.max(1, Math.round(paragraphs.join(' ').split(/\s+/).length / 150)), language, paragraphs });

/* Dyslexia mode: break long words into small parts, in any script. */
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export function breakWords(text: string) {
  return text.replace(/[\p{L}\p{M}\u200c\u200d]+/gu, (word) => {
    if (/^[a-z]+$/i.test(word)) {
      if (word.length < 7) return word;
      const parts = word.replace(/[^aeiouy]*[aeiouy]+(?:[^aeiouy]+$|[^aeiouy](?=[^aeiouy]))?/gi, '$&‐').replace(/‐$/, '').split('‐');
      return parts.length < 2 ? word : parts.map((part, index) => `${index ? index % 2 === 0 ? '·' : '‐' : ''}${part}`).join('');
    }
    const parts: string[] = [];
    for (const { segment } of segmenter.segment(word)) {
      if (parts.length && /\p{M}$/u.test(parts[parts.length - 1]) && /[\u094d\u09cd\u0a4d\u0acd\u0b4d\u0bcd\u0c4d\u0ccd\u0d4d]$/.test(parts[parts.length - 1])) parts[parts.length - 1] += segment;
      else parts.push(segment);
    }
    return parts.length < 4 ? word : parts.map((p, i) => (i && i < parts.length - 1 ? `${i % 2 === 0 ? '·' : '‐'}${p}` : p)).join('');
  });
}

/* Record up to 29 seconds from the microphone; press again to stop. */
function useRecorder(onDone: (audio: string) => void, onError: (message: string) => void) {
  const [recording, setRecording] = useState(false);
  const media = useRef<MediaRecorder | null>(null);
  useEffect(() => () => { if (media.current?.state === 'recording') { media.current.onstop = null; media.current.stream.getTracks().forEach((t) => t.stop()); } }, []);
  const toggle = async () => {
    if (media.current?.state === 'recording') { media.current.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = []; const next = new MediaRecorder(stream); media.current = next;
      const limit = setTimeout(() => next.state === 'recording' && next.stop(), 29000);
      next.ondataavailable = (e) => chunks.push(e.data);
      next.onstop = async () => { clearTimeout(limit); setRecording(false); stream.getTracks().forEach((t) => t.stop()); onDone(await base64(new Blob(chunks))); };
      next.start(); setRecording(true);
    } catch { onError('Allow microphone access to record.'); }
  };
  return [recording, toggle] as const;
}

/* Word highlighting inside one sentence, without changing the page markup. */
function mark(el: Element, index: number) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let seen = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (const m of (node.textContent ?? '').matchAll(/\S+/g)) {
      if (seen++ !== index) continue;
      const range = new Range(); range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      (CSS as any).highlights?.set('word', new (window as any).Highlight(range));
      return;
    }
  }
}
const clean = (s: string) => s.replace(/[‐·]/g, '').trim();
const spans = () => [...document.querySelectorAll<HTMLElement>('[data-narration-sentence]')].filter((s) => !s.closest('[hidden]'));
const pageText = () => spans().map((s) => clean(s.textContent ?? '')).join(' ');
const pageLanguage = () => spans()[0]?.closest('[lang]')?.getAttribute('lang') ?? 'en-IN';

export function PageTools({ slot, title }: { slot: HTMLElement | null; title: string }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'' | 'mic'>('');
  const [answer, setAnswer] = useState('');
  const [question, setQuestion] = useState('');
  const [talk, setTalk] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [draft, setDraft] = useState('');
  const [score, setScore] = useState<any>(null);
  const [live, setLive] = useState<'' | 'Listening…' | 'Thinking…' | 'Speaking…' | 'Tap to talk'>('');
  const [signOpen, setSignOpen] = useState(false);
  const [signStatus, setSignStatus] = useState('Sign a short thought, then send it to the debate.');
  const [signFrameCount, setSignFrameCount] = useState(0);
  const session = useRef(0);
  const talkRef = useRef<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const player = useRef<HTMLAudioElement | null>(null);
  const signVideo = useRef<HTMLVideoElement | null>(null);
  const signStream = useRef<MediaStream | null>(null);
  const signFrames = useRef<string[]>([]);
  const stopper = useRef<() => void>(() => {});
  const stop = () => { stopper.current(); stopper.current = () => {}; setMode(''); (CSS as any).highlights?.delete('word'); };
  useEffect(() => () => { stop(); endVoice(); signStream.current?.getTracks().forEach((track) => track.stop()); }, []);
  const current = () => document.querySelector<HTMLElement>('.sentence-focused') ?? spans()[0];
  const run = async (work: () => Promise<void>) => { setError(''); setBusy(true); try { await work(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const audioFor = async (text: string, language: string) => new Audio(`data:audio/wav;base64,${(await narrate(text.slice(0, 2500), language, 1)).audio}`);

  const readAloud = () => {
    stop(); setError('');
    const Recognition = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    const el = current(); if (!el) return;
    if (!Recognition) { setError('Live read-along needs Chrome or Edge.'); return; }
    const norm = (w: string) => clean(w).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
    const words = (el.textContent ?? '').trim().split(/\s+/).map(norm);
    const rec = new Recognition(); rec.lang = pageLanguage(); rec.continuous = true; rec.interimResults = true;
    rec.onresult = (e: any) => {
      let at = 0;
      for (const said of [...e.results].map((r: any) => r[0].transcript).join(' ').split(/\s+/).map(norm)) {
        const hit = words.slice(at, at + 3).indexOf(said);
        if (said && hit >= 0) { at += hit + 1; mark(el, at - 1); }
      }
    };
    rec.onerror = (e: any) => setError(`Microphone: ${e.error}`);
    rec.onend = () => setMode('');
    stopper.current = () => rec.abort();
    rec.start(); setMode('mic');
  };

  const ask = (q: string) => run(async () => { setAnswer((await askCompanion(pageText().slice(0, 8000), q, [], pageLanguage())).answer); setQuestion(''); });
  const reply = async (content: string) => {
    const history = [...talkRef.current, { role: 'user' as const, content }];
    const answer: string = (await post('/debate', { context: pageText(), history, language: pageLanguage() })).answer;
    talkRef.current = [...history, { role: 'assistant', content: answer }]; setTalk(talkRef.current); setScore(null);
    return answer;
  };
  const send = (content: string) => run(async () => { await reply(content); setDraft(''); });
  function endVoice() { session.current += 1; player.current?.pause(); setLive(''); }

  // One turn: listen until the speaker pauses, answer aloud, then listen again.
  const listen = async (id: number) => {
    try {
      setLive('Listening…');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const context = new AudioContext(); const meter = context.createAnalyser(); context.createMediaStreamSource(stream).connect(meter);
      const samples = new Float32Array(meter.fftSize); const chunks: Blob[] = []; const media = new MediaRecorder(stream);
      let heard = 0; const began = Date.now();
      media.ondataavailable = (e) => chunks.push(e.data);
      const watch = setInterval(() => {
        meter.getFloatTimeDomainData(samples);
        if (Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length) > 0.02) heard = Date.now();
        const t = Date.now();
        if (session.current !== id || t - began > 28000 || (heard ? t - heard > 1500 : t - began > 9000)) { clearInterval(watch); media.stop(); }
      }, 100);
      media.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); void context.close();
        if (session.current !== id) return;
        if (!heard) { setLive('Tap to talk'); return; }
        try {
          setLive('Thinking…');
          const { text } = await post('/stt', { audio: await base64(new Blob(chunks)), type: 'audio/webm', language: pageLanguage() });
          if (!text?.trim()) { setLive('Tap to talk'); return; }
          const answer = await reply(text);
          if (session.current !== id) return;
          const audio = await audioFor(answer, pageLanguage());
          if (session.current !== id) return;
          player.current = audio; audio.onended = () => { if (session.current === id) void listen(id); };
          setLive('Speaking…'); await audio.play();
        } catch (e) { setError((e as Error).message); setLive('Tap to talk'); }
      };
      media.start();
    } catch { setError('Allow microphone access to talk.'); setLive(''); }
  };
  const startVoice = () => { window.dispatchEvent(new Event('jerry:off')); setError(''); stop(); player.current?.pause(); session.current += 1; void listen(session.current); };

  const closeSign = () => {
    signStream.current?.getTracks().forEach((track) => track.stop());
    signStream.current = null;
    signFrames.current = [];
    setSignFrameCount(0);
    setSignOpen(false);
  };
  const startSign = async () => {
    endVoice(); stop(); player.current?.pause(); setError(''); setSignStatus('Opening camera…');
    try {
      signStream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      signFrames.current = []; setSignFrameCount(0); setSignOpen(true); setSignStatus('Camera ready. Sign a short thought, then send it.');
    } catch {
      setError('Allow camera access to use sign language. Check that the page is open on localhost or HTTPS.');
      setSignStatus('Camera access was not granted.');
    }
  };
  useEffect(() => {
    if (!signOpen || !signVideo.current || !signStream.current) return;
    const video = signVideo.current;
    video.srcObject = signStream.current;
    void video.play().catch(() => {});
    const canvas = document.createElement('canvas');
    canvas.width = 480; canvas.height = 360;
    const context = canvas.getContext('2d');
    const timer = window.setInterval(() => {
      if (!context || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const frame = canvas.toDataURL('image/jpeg', 0.55).split(',')[1];
      signFrames.current = [...signFrames.current.slice(-7), frame];
      setSignFrameCount(signFrames.current.length);
    }, 450);
    return () => window.clearInterval(timer);
  }, [signOpen]);
  const sendSignThought = () => run(async () => {
    if (signFrames.current.length < 3) throw new Error('Keep the camera open for a moment so Clariv can capture your signs.');
    setSignStatus('Reading your signs…');
    const result = await post('/sign', { frames: signFrames.current, language: pageLanguage(), context: pageText().slice(0, 5000) });
    if (typeof result.text !== 'string' || !result.text.trim() || result.text.trim() === '[UNCLEAR]') {
      setSignStatus('I could not read that sign sequence. Try a shorter phrase with your hands clearly in frame.');
      return;
    }
    setSignStatus('Thinking about your signed thought…');
    const answer = await reply(result.text.trim());
    const audio = await audioFor(answer, pageLanguage());
    player.current = audio;
    audio.onended = () => setSignStatus('Ready for your next signed thought.');
    setSignStatus('Clariv is speaking…');
    await audio.play();
  });

  const top = <div className="x-top">
      <button type="button" className={`reader-command ${mode === 'mic' ? 'selected' : ''}`} aria-pressed={mode === 'mic'} onClick={mode === 'mic' ? stop : readAloud} title="Read aloud and follow your words on the page"><span>Read it myself</span></button>
      {mode === 'mic' && <span className="reader-command-live" role="status">Listening…</span>}
      {error && <span role="alert" className="reader-command-error">{error}</span>}
    </div>;

  return <>{slot && createPortal(top, slot)}
    <div className="x-row">
      {['Summarize this', 'Explain it simply', 'What is the main lesson?', 'Explain the hard words'].map((q) => <button key={q} disabled={busy} onClick={() => ask(q)}>{q}</button>)}
    </div>
    <section className="x-tools">
      <form className="x-row" onSubmit={(e) => { e.preventDefault(); if (question.trim()) void ask(question); }}><input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask about this page" aria-label="Ask about this page" /><button disabled={busy}>Ask</button></form>
      {answer && <p className="x-box">{answer}</p>}
      {busy && <p role="status">Working…</p>}
    </section>
    <section className="x-tools" aria-label="Debate the author">
      <h3>Debate with Jerry</h3>
      <p className="x-hint">Jerry plays the author. These are not the real person’s words.</p>
      {!signOpen && talk.map((m, i) => <p key={i} className={`x-box ${m.role}`}><b>{m.role === 'user' ? 'You' : 'Jerry (AI)'}:</b> {m.content}</p>)}
      <form className="x-row" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void send(draft); }}>
        <button type="button" onClick={() => void startSign()}>Sign language</button>
        <button type="button" onClick={startVoice}>Speak your thought</button>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Your thoughts to debate on" aria-label="Your thoughts to debate on" />
        <button disabled={busy}>Send</button>
      </form>
      {talk.length > 1 && <button disabled={busy} onClick={() => run(async () => { const result = await post('/score', { history: talk, language: pageLanguage() }); setScore(result); track('debate', { title, passage: pageText().slice(0, 8000), transcript: talk, evaluation: result }); })}>End debate and score me</button>}
      {score && <div className="x-box"><div className={`x-score ${score.score >= 60 ? 'good' : 'low'}`}>{score.score}</div><b>{score.score >= 60 ? 'Strong debate' : 'Can be improved'}</b><p>{score.summary}</p>{score.skills?.map((s: any) => <label key={s.skill} className="x-row">{s.skill} <meter min={0} max={100} value={s.percent} /> {s.percent}%</label>)}
        <ul>{score.good?.map((g: string) => <li key={g}>✓ {g}</li>)}{score.improve?.map((p: any) => <li key={p.point}><b>{p.point}</b>: {p.how}</li>)}</ul></div>}
    </section>
    {live && createPortal(<div className="x-voice" role="dialog" aria-label="Voice debate">
      <DebateJerry state={live} player={player} onTap={startVoice} />
      <p role="status">{live}</p><p>{talk[talk.length - 1]?.content}</p>{error && <p role="alert">{error}</p>}
      <button onClick={endVoice}>End voice chat</button></div>, document.body)}
    {signOpen && createPortal(<div className="x-sign" role="dialog" aria-modal="true" aria-label="Sign language debate">
      <div className="x-sign-panel"><div className="x-sign-heading"><div><span className="companion-eyebrow">DEBATE THE AUTHOR</span><h2>Sign your thought</h2></div><button type="button" onClick={closeSign} aria-label="Close sign language mode">×</button></div>
        <video ref={signVideo} autoPlay playsInline muted aria-label="Camera preview for sign language" />
        <p className="x-sign-status" role="status">{signStatus}</p>
        <p className="x-sign-privacy">Camera video stays on this device. When you send, up to 8 snapshots are sent to your configured AI service to interpret the sign sequence. The author’s reply is spoken aloud.</p>
        <div className="x-sign-actions"><span>{signFrameCount} snapshots ready</span><button type="button" onClick={sendSignThought} disabled={busy || signFrameCount < 3}>{busy ? 'Working…' : 'Send signed thought'}</button><button type="button" onClick={closeSign}>End sign mode</button></div>
        {error && <p role="alert" className="x-error">{error}</p>}
      </div></div>, document.body)}
  </>;
}

export function StoryPage({ onSave }: { onSave: (a: ReadingArticle) => void }) {
  const [form, setForm] = useState({ genre: 'Adventure', characters: '', wish: '', language: 'en-IN' });
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [dictating, dictate] = useRecorder(async (audio) => { try { const { text } = await post('/dictate', { audio, language: form.language }); setForm((f) => ({ ...f, wish: `${f.wish} ${text}`.trim() })); } catch (x) { setError((x as Error).message); } }, setError);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    let timer = 0;
    const take = () => {
      const order = storyOrder.next; if (!order) return; storyOrder.next = undefined;
      const { characters, submit, ...rest } = order; let i = 0;
      setForm((f) => ({ ...f, ...(rest.genre && { genre: rest.genre }), ...(rest.wish && { wish: rest.wish }), ...(rest.language && { language: rest.language }) }));
      if (submit && !characters) setForm((f) => f.characters ? f : { ...f, characters: 'Jerry, a curious red panda' });
      const type = () => {
        if (characters && i < characters.length) { const part = characters.slice(0, ++i); setForm((f) => ({ ...f, characters: part })); timer = window.setTimeout(type, 30); }
        else if (submit) timer = window.setTimeout(() => formRef.current?.requestSubmit(), 80);
      };
      type();
    };
    const first = window.setTimeout(take); window.addEventListener('jerry:story', take);
    return () => { window.removeEventListener('jerry:story', take); window.clearTimeout(first); window.clearTimeout(timer); };
  }, []);
  useEffect(() => { if (busy) window.dispatchEvent(new CustomEvent('jerry:mood', { detail: 'write' })); }, [busy]);
  const set = (key: string) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  return <main className="destination-page"><div className="destination-page-heading"><h1>Create your own story</h1><p>Your story opens in the Reader and is saved in your Library.</p></div>
    <div className="story-split"><form ref={formRef} className="x-story" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(''); try { const s = await post('/story', form); track('story', { title: s.title, genre: form.genre, prompt: `${form.characters}. ${form.wish}`, content: s.paragraphs.join('\n\n') }); window.dispatchEvent(new CustomEvent('jerry:mood', { detail: 'sleep' })); onSave(newArticle(s.title, s.paragraphs, form.language, 'My story')); } catch (x) { setError((x as Error).message); setBusy(false); window.dispatchEvent(new CustomEvent('jerry:mood', { detail: 'idle' })); } }}>
      <label>Genre<select value={form.genre} onChange={set('genre')}>{['Adventure', 'Fantasy', 'Mystery', 'Funny', 'Science fiction', 'Friendship', 'Folk tale'].map((g) => <option key={g}>{g}</option>)}</select></label>
      <label>Characters<input required value={form.characters} onChange={set('characters')} placeholder="Meera, a shy robot, a talking parrot" /></label>
      <label>Anything else you want<textarea rows={3} value={form.wish} onChange={set('wish')} placeholder="They find a map under a banyan tree" /></label>
      <button type="button" onClick={dictate}>{dictating ? '⏹ Done' : '🎤 Say it instead'}</button>
      <label>Language<select value={form.language} onChange={set('language')}>{translationLanguages.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select></label>
      <button className="x-primary" disabled={busy}>{busy ? 'Writing…' : 'Create story'}</button>{error && <p role="alert" className="x-error">{error}</p>}
    </form><aside className="story-jerry"><JerryArt mood={busy ? 'write' : 'idle'} /><p>{busy ? 'Jerry is writing your story…' : 'Jerry is waiting for your idea.'}</p></aside></div></main>;
}

export function PhotoUpload({ onSave }: { onSave: (a: ReadingArticle) => void }) {
  const [state, setState] = useState(''); const [language, setLanguage] = useState('en-IN');
  return <div className="x-row x-upload"><label>Add a page from a photo <select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Language of the photo">{translationLanguages.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select></label>
    <input type="file" accept="image/jpeg,image/png" disabled={state === 'Reading your photo…'} onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return;
      if (f.size > 8e6) { setState('Choose a photo under 8 MB.'); return; }
      setState('Reading your photo…');
      try { const r = await post('/ocr', { data: await base64(f), type: f.type, language }); track('document', { title: f.name, content: r.paragraphs.join('\n\n') }); onSave(newArticle(f.name.replace(/\.\w+$/, ''), r.paragraphs, r.language, 'Photo upload')); }
      catch (x) { setState((x as Error).message); } }} /><span role="status">{state}</span></div>;
}

/* Time on the site and daily streak. */
const day = (back = 0) => { const d = new Date(); d.setDate(d.getDate() - back); return d.toLocaleDateString('en-CA'); };
const load = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem('clariv.site') ?? '{}'); } catch { return {}; } };
export function useSiteTime() {
  const [days, setDays] = useState(load);
  useEffect(() => {
    const add = (s: number) => { if (document.hidden) return; const next = load(); next[day()] = (next[day()] ?? 0) + s; try { localStorage.setItem('clariv.site', JSON.stringify(next)); } catch { /* storage full */ } setDays(next); };
    add(1); const timer = setInterval(() => add(5), 5000); return () => clearInterval(timer);
  }, []);
  return days;
}
export function streakDays(days: Record<string, number>) { let n = 0; while (days[day(n)]) n += 1; return Math.max(1, n); }
export function WeekTime({ days }: { days: Record<string, number> }) {
  const week = [6, 5, 4, 3, 2, 1, 0].map((b) => ({ label: new Date(`${day(b)}T12:00`).toLocaleDateString('en', { weekday: 'narrow' }), min: Math.round((days[day(b)] ?? 0) / 60) }));
  const max = Math.max(1, ...week.map((d) => d.min));
  return <div className="x-week" aria-label="Time spent this week"><small>This week · {week[6].min} min on site today</small><div>{week.map((d, i) => <span key={i} title={`${d.min} min`}><i style={{ height: `${(d.min / max) * 40 + 2}px` }} />{d.label}</span>)}</div></div>;
}

const GESTURES: Record<string, [string, string, string?]> = { Thumb_Up: ['👍', 'yes'], Thumb_Down: ['👎', 'no'], Open_Palm: ['✋', 'stop'], Victory: ['✌️', 'peace'], ILoveYou: ['🤟', 'love'], Closed_Fist: ['✊', 'brave'], Pointing_Up: ['☝️', 'sky'],
  good: ['👌', 'good'], friend: ['🤙', 'friend'], magic: ['🤘', 'magic'], water: ['💧', 'water', '3 fingers'], family: ['🏡', 'family', '4 fingers'], look: ['👀', 'look', 'L shape'], small: ['🐭', 'small', 'little finger'], home: ['👇', 'home', 'point down'] };

type Joint = { x: number; y: number; z: number };
const gap = (a: Joint, b: Joint) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const angle = (a: Joint, b: Joint, c: Joint) => { const u = [a.x - b.x, a.y - b.y, a.z - b.z], v = [c.x - b.x, c.y - b.y, c.z - b.z]; return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v))))) * 180 / Math.PI; };

/** The eight extra signs, read from which fingers are straight. w = 3D joints, s = on-screen joints. */
function shapeOf(w: Joint[], s: Joint[]) {
  const palm = gap(w[0], w[9]);
  const up = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]].map(([base, mid, tip]) => angle(w[base], w[mid], w[tip]) > 150 && gap(w[0], w[tip]) > gap(w[0], w[mid]));
  const thumb = angle(w[2], w[3], w[4]) > 145 && gap(w[4], w[9]) > palm * 0.8;
  const fingers = up.map(Number).join('');
  if (gap(w[4], w[8]) < palm * 0.35 && up[1] && up[2] && up[3]) return 'good';
  if (fingers === '0001') return thumb ? 'friend' : 'small';
  if (fingers === '1000') return s[8].y > s[5].y + 0.08 ? 'home' : thumb ? 'look' : '';
  if (thumb) return '';
  return fingers === '1001' ? 'magic' : fingers === '1110' ? 'water' : fingers === '1111' ? 'family' : '';
}

export function SignStory({ onSave }: { onSave: (a: ReadingArticle) => void }) {
  const video = useRef<HTMLVideoElement>(null); const stopCamera = useRef(() => {}); const alive = useRef(true);
  const [camera, setCamera] = useState(false); const [words, setWords] = useState(''); const [seen, setSeen] = useState('');
  const [status, setStatus] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; stopCamera.current(); }; }, []);
  const addWord = (word: string) => setWords((old) => old.split(' ').filter(Boolean).length < 4 ? `${old} ${word}`.trim() : old);
  const start = async () => {
    setBusy(true); setStatus('Loading hand tracking…');
    try {
      const { FilesetResolver, GestureRecognizer } = await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm');
      const hands = await GestureRecognizer.createFromOptions(files, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task' }, runningMode: 'VIDEO' });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      if (!alive.current || !video.current) { stream.getTracks().forEach((t) => t.stop()); hands.close(); return; }
      video.current.srcObject = stream; await video.current.play();
      let current = '', since = 0, added = '';
      const timer = window.setInterval(() => {
        if (!video.current || video.current.readyState < 2) return;
        const found = hands.recognizeForVideo(video.current, performance.now());
        const top = found.gestures[0]?.[0];
        const extra = found.landmarks[0] ? shapeOf(found.worldLandmarks[0], found.landmarks[0]) : '';
        const known = top && top.score > 0.5 && GESTURES[top.categoryName] ? top.categoryName : '';
        const name = known === 'ILoveYou' ? known : extra || known;
        if (name !== current) { current = name; since = performance.now(); setSeen(name); if (!name) added = ''; }
        else if (name && name !== added && performance.now() - since > 550) { added = name; addWord(GESTURES[name][1]); }
      }, 90);
      stopCamera.current = () => { window.clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); hands.close(); };
      setCamera(true); setStatus('Hold a sign for half a second. Lower your hand between words.');
    } catch (e) { setStatus((e as Error).name === 'NotAllowedError' ? 'Allow camera access, then try again.' : `Hand tracking could not start: ${(e as Error).message}`); }
    setBusy(false);
  };
  const create = async () => {
    setBusy(true); setStatus('Jerry is writing your story…');
    try {
      const s = await post('/story', { genre: 'Friendship', characters: 'Choose characters that suit the idea', wish: `A two paragraph story built from these signed words: ${words}`, language: 'en-IN' });
      onSave(newArticle(s.title, s.paragraphs, 'en-IN', 'My story'));
    } catch (e) { setStatus((e as Error).message); setBusy(false); }
  };
  return <main className="destination-page sign-story"><div className="destination-page-heading"><h1>Sign a story</h1><p>Show up to four signs, then turn the words into a story.</p></div>
    <div className="story-split"><div>
      <div className="sign-view"><video ref={video} muted playsInline aria-label="Camera preview" />{seen && <b>{GESTURES[seen][0]} {GESTURES[seen][1]}</b>}</div>
      <div className="x-row">{!camera && <button className="x-primary" disabled={busy} onClick={start}>Turn on camera</button>}
        {Object.values(GESTURES).map(([emoji, word, how]) => <button key={word} type="button" onClick={() => addWord(word)}>{emoji} {word}{how && <small> · {how}</small>}</button>)}</div>
      <input value={words} onChange={(e) => setWords(e.target.value)} placeholder="Your signed words appear here" aria-label="Signed words" />
      <div className="x-row"><button className="x-primary" disabled={busy || !words} onClick={create}>Create story</button><button type="button" disabled={!words} onClick={() => setWords('')}>Clear</button></div>
      <p role="status">{status}</p><small>Your camera video stays on this device.</small></div>
      <aside className="story-jerry"><JerryArt mood={busy && camera ? 'write' : 'idle'} /></aside></div></main>;
}

export function QrShare() {
  const url = import.meta.env.VITE_PUBLIC_URL || window.location.origin;
  const [code, setCode] = useState('');
  useEffect(() => { void import('qrcode').then((qr) => qr.toDataURL(url, { width: 360, margin: 2 })).then(setCode); }, [url]);
  return <div className="qr-share"><strong>Open Clariv on your phone</strong>{code && <img src={code} alt="QR code for this website" />}<a href={url} target="_blank" rel="noreferrer">{url}</a>
    <small>{/localhost|127\.0\.0\.1/.test(url) ? 'This address only works on this computer. Add your live link as VITE_PUBLIC_URL.' : 'Scan it with your phone camera, or open the link.'}</small></div>;
}
