import { useEffect, useRef, useState } from 'react';
import { translationLanguages } from './data';
import './jerry.css';

export const envs: [string, string, RegExp][] = [['', 'Plain', /plain/], ['lakeside-calm', 'Lakeside Calm', /lake|mountain|sunny/], ['sky-clouds', 'Sky & Clouds', /sky|cloud|hill/], ['forest-reading', 'Forest Reading', /forest|jungle/], ['blossom-garden', 'Blossom Garden', /blossom|garden|flower/], ['library-nook', 'Library Nook', /library|nook/], ['night-reading', 'Night Reading', /night|star/]];
export type StoryOrder = { characters?: string; genre?: string; wish?: string; language?: string; submit?: boolean };
export const storyOrder: { next?: StoryOrder } = {};
type Book = { title: string; author: string; category: string; minutes: number; bookId?: string };
type ReadOptions = { lang?: string; listen?: boolean };
type Actions = { go: (view: string) => void; stop: () => void; setEnv: (env: string) => void; setNight: (on: boolean) => void; books: Book[]; search: (query: string, genre?: string) => void; read: (book: any, options: ReadOptions) => void };

const GENRES = ['Science fiction', 'Autobiography', 'Biography', 'Philosophy', 'Essays', 'Fiction'];
const PAGE = /^(home|(my |the )?library|(the )?reader|reading|explore|progress|settings?|companion|debate|story|stories|create story|sign.*|it|this|that|page|(the |a )?book|aloud|to me)$/;
const norm = (s: string) => s.toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

function findBook(books: Book[], said: string, phrase: string) {
  const padded = ` ${said} `;
  const whole = books.filter((b) => { const n = norm(b.title); return n.length > 2 && !PAGE.test(n) && padded.includes(` ${n} `); }).sort((a, b) => b.title.length - a.title.length)[0];
  if (whole || PAGE.test(phrase)) return whole;
  const words = phrase.split(' ').filter((w) => w.length > 2 && !['the', 'and', 'book', 'story'].includes(w));
  if (!words.length) return undefined;
  const score = (b: Book) => { const title = norm(b.title), all = `${title} ${norm(b.author)}`; return words.every((w) => all.includes(w)) ? (title.includes(phrase) ? 3 : words.every((w) => title.includes(w)) ? 2 : 1) : 0; };
  return books.map((b) => [score(b), b] as const).filter(([s]) => s).sort((a, b) => b[0] - a[0])[0]?.[1];
}

['front', 'closed', 'blink', 'left', 'right', 'up', 'write', 'happy'].forEach((p) => { new Image().src = `/jerry/${p}.webp`; });

/** The mascot: glances around and blinks on its own, reacts when tapped. */
export function JerryArt({ mood = 'idle', mouth = true }: { mood?: string; mouth?: boolean }) {
  const [face, setFace] = useState('front');
  const [hop, setHop] = useState(false);
  const timers = useRef<number[]>([]);
  const play = (steps: [string, number][]) => {
    timers.current.forEach(clearTimeout);
    let at = 0;
    timers.current = [...steps, ['front', 0] as [string, number]].map(([pose, ms]) => { const id = window.setTimeout(() => setFace(pose), at); at += ms; return id; });
  };
  useEffect(() => {
    const t = setInterval(() => { const r = Math.random(); play(r < 0.65 ? [['blink', 160]] : [[r < 0.78 ? 'left' : r < 0.91 ? 'right' : 'up', 1500]]); }, 2800);
    return () => { clearInterval(t); timers.current.forEach(clearTimeout); };
  }, []);
  const react = () => { setHop(true); setTimeout(() => setHop(false), 1400); play([['left', 380], ['right', 380], ['blink', 180], ['happy', 800]]); };
  const pose = mood === 'write' ? 'write' : mood === 'sleep' ? 'happy' : mood === 'think' ? 'up' : mood === 'listen' ? (face === 'blink' ? 'blink' : 'front') : mood === 'talk' ? (face === 'blink' ? 'blink' : mouth ? 'front' : 'closed') : face;
  return <span className={`jerry-art ${mood} ${hop ? 'hop' : ''}`} onClick={react}><img src={`/jerry/${pose}.webp`} alt="Jerry" draggable={false} />{mood === 'sleep' && <i className="jerry-zzz">z z z</i>}</span>;
}

/** Opens the mouth only while narration is audible. */
function useMouth(from?: { current: HTMLAudioElement | null }) {
  const [state, setState] = useState({ talking: false, open: false });
  useEffect(() => {
    let ctx: AudioContext | undefined, analyser: AnalyserNode | undefined, source = '', flap = false;
    const timer = setInterval(() => {
      const audio = (from ? from.current : document.querySelector('audio')) as (HTMLAudioElement & { captureStream?: () => MediaStream }) | null;
      const playing = !!audio && !audio.paused && !audio.ended;
      const device = !from && !!window.speechSynthesis?.speaking && !window.speechSynthesis.paused;
      flap = !flap; let open = device && flap;
      if (playing) {
        if (audio.captureStream && source !== audio.src) {
          try { ctx ??= new AudioContext(); analyser = ctx.createAnalyser(); ctx.createMediaStreamSource(audio.captureStream()).connect(analyser); source = audio.src; } catch { analyser = undefined; }
        }
        if (analyser && ctx?.state === 'running') {
          const d = new Uint8Array(analyser.fftSize); analyser.getByteTimeDomainData(d);
          open = d.reduce((s, v) => s + Math.abs(v - 128), 0) / d.length > 4 && flap;
        } else { void ctx?.resume(); open = flap; }
      }
      const talking = playing || device;
      setState((old) => old.talking === talking && old.open === open ? old : { talking, open });
    }, 110);
    return () => { clearInterval(timer); void ctx?.close(); };
  }, []);
  return state;
}

/** Jerry as the voice-debate partner: listens, thinks, then talks with the reply. */
export function DebateJerry({ state, player, onTap }: { state: string; player: { current: HTMLAudioElement | null }; onTap: () => void }) {
  const mouth = useMouth(player);
  const mood = mouth.talking ? 'talk' : state.startsWith('Thinking') ? 'think' : state.startsWith('Listening') ? 'listen' : 'idle';
  return <button type="button" className={`x-orb debate-jerry ${mood}`} onClick={onTap} aria-label="Talk to Jerry"><JerryArt mood={mood} mouth={mouth.open} /></button>;
}

export default function Jerry({ actions, view }: { actions: Actions; view: string }) {
  const [big, setBig] = useState(false);
  const [on, setOn] = useState(false);
  const [heard, setHeard] = useState('');
  const [mood, setMood] = useState('idle');
  const mouth = useMouth();
  const act = useRef(actions); act.current = actions;
  const where = useRef(view); where.current = view;
  const rec = useRef<any>(null), wanted = useRef(false), idle = useRef(0), shrink = useRef(0), self = useRef<HTMLButtonElement>(null);
  const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

  useEffect(() => {
    const onMood = (e: Event) => { const m = (e as CustomEvent).detail; setMood(m); if (m === 'sleep') setTimeout(() => setMood('idle'), 7000); };
    window.addEventListener('jerry:mood', onMood);
    const onOff = () => off();
    window.addEventListener('jerry:off', onOff);
    return () => { window.removeEventListener('jerry:mood', onMood); window.removeEventListener('jerry:off', onOff); wanted.current = false; rec.current?.abort(); };
  }, []);

  const off = () => { wanted.current = false; rec.current?.abort(); clearTimeout(idle.current); setOn(false); setBig(false); };
  const keepAlive = () => { clearTimeout(idle.current); idle.current = window.setTimeout(off, 20000); };

  /** Magic pencil flies to whatever Jerry is using. */
  const touch = (label: string) => {
    const el = [...document.querySelectorAll<HTMLElement>('.app-sidebar button, button')].find((b) => b.offsetParent && b.innerText.toLowerCase().includes(label));
    const from = self.current?.getBoundingClientRect(), to = el?.getBoundingClientRect();
    if (!el || !from || !to || to.right < 0) return el;
    const s = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'jerry-spark', textContent: '✏️✨' }));
    s.animate([{ transform: `translate(${from.left + from.width / 2}px,${from.top}px)` }, { transform: `translate(${to.left + to.width / 2}px,${to.top}px)` }], { duration: 180, fill: 'forwards' }).onfinish = () => s.remove();
    el.animate([{ boxShadow: '0 0 0 0 #ffc93c' }, { boxShadow: '0 0 0 14px #ffc93c00' }], { duration: 450 });
    return el;
  };

  const run = (said: string) => {
    let t = norm(said).replace(/\b(hey |ok |okay )?jerry\b|\b(please|can you|could you|would you|i want you to|i want to|for me)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t) return;
    const speaking = window.speechSynthesis?.speaking || [...document.querySelectorAll('audio')].some((x) => !x.paused);
    if (speaking && !/^(stop|pause)/.test(t)) return; // don't obey the narration itself
    setHeard(said); keepAlive(); setBig(true); clearTimeout(shrink.current);
    const a = act.current;
    const done = (ms = 900) => { shrink.current = window.setTimeout(() => { setBig(false); setHeard(''); }, ms); };
    if (/^(stop listening|bye|goodbye|thank you|thanks)\b/.test(t)) return off();
    if (/^(stop|pause)\b/.test(t)) { a.stop(); return done(); }

    const langWord = t.match(new RegExp(`\\b(?:in|into|to) (${translationLanguages.map((l) => l.label.toLowerCase()).join('|')}|bangla)\\b`));
    const lang = translationLanguages.find((l) => l.label.toLowerCase() === langWord?.[1].replace('bangla', 'bengali'))?.code;
    if (langWord) t = t.replace(langWord[0], '').trim();

    if (/\b(night|dark) mode\b/.test(t)) { a.setNight(!/\b(off|exit|disable)\b/.test(t)); return done(); }
    if (/\b(day|light) mode\b/.test(t)) { a.setNight(false); return done(); }
    const env = /\b(background|theme|environment|wallpaper|scene)\b/.test(t) && envs.find(([, , words]) => words.test(t));
    if (env) { a.setEnv(env[0]); return done(); }

    // Create story
    const character = t.match(/\bcharacters?(?: names?)?(?: is| are| as| named| called)? (?!(?:tab|field|box|section)\b)(.+?)(?= and (?:then )?(?:create|make|write|generate)\b| then |$)/)?.[1];
    const asksStory = /\b(create|make|write|generate|tell)(?: me)?(?: a| an| the| my| one)?(?: \w+){0,3}? story\b/.test(t.replace(/\b(open|go to|show)(?: the)? create(?: a)? story\b/, ''));
    const dictated = where.current === 'story' && !character && !asksStory ? t.match(/^(?:write|type|add|enter|include)(?: that| about)? (.+)/)?.[1] : undefined;
    if (character || asksStory || dictated || /\b(create story|story (mode|tab|page|maker))\b/.test(t)) {
      const about = t.match(/\bstory (?:about|on|of) (.+?)(?= and (?:then )?(?:create|make|write|read|listen)\b| with characters?\b|$)/)?.[1];
      const cap = (s?: string) => s?.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/ And /g, ' and ');
      storyOrder.next = { characters: cap(character ?? about), wish: dictated ?? (about && `A story about ${said.match(new RegExp(about.split(' ').join('\\W+'), 'i'))?.[0] ?? about}`), language: lang, genre: ['Adventure', 'Fantasy', 'Mystery', 'Funny', 'Science fiction', 'Friendship', 'Folk tale'].find((g) => t.includes(g.toLowerCase())), submit: asksStory && !!(character || about || where.current === 'story') };
      touch('create story'); a.go('story');
      setTimeout(() => window.dispatchEvent(new Event('jerry:story')), 60);
      return done(1400);
    }
    if (/\bsign (language|story|mode)\b|\bsigning\b|\bcamera\b/.test(t)) { touch('sign story'); a.go('sign'); return done(); }

    // Library and books
    const wantsRead = /\b(read|listen|narrate|play)\b/.test(t);
    const wantsOpen = wantsRead || /\bopen (?!(?:up )?(?:the |my )?library\b)/.test(t);
    const genre = /\bshort stor/.test(t) ? 'Short stories' : /\bnewspaper/.test(t) ? 'Newspapers' : GENRES.find((g) => t.includes(g.toLowerCase()));
    const phrase = t.split(/\b(?:open|read|listen to|play|start|show|narrate)\b/).slice(1).map((s) => s.replace(/^(?: me| out| up| the| a| an)*(?: book)?(?: called| named| by)?/, '').replace(/ and( then)?$| aloud$| out loud$/, '').trim()).reverse().find((s) => s.length > 2 && !PAGE.test(s)) ?? '';
    const query = t.replace(/\b(?:open |go to )?(?:the |my )?library\b/g, ' ').replace(/\s+/g, ' ').match(/\b(?:search|find|look up|look for|type)(?: for| in)?(?: the| a)?(?: books?)?(?: called| named| by| about)? (.+)/)?.[1]?.replace(/ (?:and )?(?:then )?(?:open|read|play)\b.*$/, '').trim();
    const book = findBook(a.books, t, query || phrase);
    const random = !book && /\b(random|surprise)\b|\bany (book|story|one)\b|\b(short|quick|small) (book|read|one|story)\b|\b(open|read) (a|an|some) (?:\w+ )?(book|story|essay)\b/.test(t);
    if (random) {
      let pool = a.books.filter((b) => b.bookId && (!genre || b.category === genre));
      if (/\b(short|quick|small)\b/.test(t)) pool = [...pool].sort((x, y) => x.minutes - y.minutes).slice(0, 6);
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (pick) { touch('my library'); a.read(pick, { listen: wantsRead, lang }); return done(); }
    }
    if (genre && !query && (!phrase || phrase.includes(genre.toLowerCase()) || genre.toLowerCase().includes(phrase))) { touch('my library'); a.search('', genre); return done(); }
    if (book && (wantsOpen || !query)) { touch('my library'); a.read(book, { listen: wantsRead, lang }); return done(); }
    if (query) { touch('my library'); a.search(query, book?.category ?? genre); return done(); }
    if (lang || /\b(listen|narrate)\b|\bread( (it|this|aloud|to me|the (page|story|book)))?$|\bread (aloud|to me)\b/.test(t)) { a.read(null, { listen: true, lang }); return done(); }
    if (phrase && /\b(book|read)\b/.test(t)) { a.go('library'); setHeard(`I couldn’t find “${phrase}” in the library.`); return done(2600); }

    const pages: [RegExp, string, string][] = [[/\bhome\b/, 'home', 'home'], [/\blibrary\b/, 'library', 'my library'], [/\b(reader|reading)\b/, 'reader', 'reader'], [/\bexplore\b/, 'explore', 'explore'], [/\b(progress|statistics)\b/, 'progress', 'progress'], [/\bsign\b(?! (in|up|out))/, 'sign', 'sign story'], [/\bsettings?\b/, 'settings', 'settings'], [/\b(companion|debate)\b/, 'companion', 'companion']];
    const page = pages.find(([r]) => r.test(t));
    if (page) { touch(page[2]); a.go(page[1]); return done(); }
    const scroll = t.match(/scroll (up|down)/);
    if (scroll) { window.scrollBy({ top: scroll[1] === 'up' ? -500 : 500, behavior: 'smooth' }); return done(); }
    const label = t.replace(/^(click|press|tap|open|select)( on)?( the)? /, '');
    const button = label.length > 2 ? touch(label) : undefined;
    if (button) { button.click(); return done(); }
    setHeard(`I didn’t catch a command in “${said}”. Try “read the book Summer in Hindi”.`);
  };

  const wake = () => {
    if (big) return off();
    clearTimeout(shrink.current); setBig(true); setOn(true); setMood('idle'); setHeard(''); keepAlive();
    if (!Speech) return setHeard('Voice needs Chrome, Edge or Safari. You can type instead.');
    wanted.current = true; rec.current?.abort();
    const r = new Speech(); rec.current = r; r.lang = 'en-IN'; r.continuous = true; r.interimResults = true;
    r.onresult = (e: any) => { const x = e.results[e.results.length - 1]; if (x.isFinal) run(x[0].transcript); else if (!window.speechSynthesis?.speaking) { setHeard(x[0].transcript); keepAlive(); } };
    r.onerror = (e: any) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { wanted.current = false; setOn(false); setHeard('Allow the microphone, or type below.'); } };
    r.onend = () => { if (wanted.current && rec.current === r) { try { r.start(); } catch { /* already running */ } } };
    r.start();
  };

  return <>
    {big && <div className="jerry-veil" onClick={off} />}
    <div className={`jerry ${big ? 'big' : mouth.talking ? 'reading' : ''} ${on ? 'on' : ''}`}>
      {big && <div className="jerry-say" role="status">{heard || 'I’m listening…'}
        <input aria-label="Type a command for Jerry" placeholder="or type a command" onKeyDown={(e) => { if (e.key === 'Enter') { run(e.currentTarget.value); e.currentTarget.value = ''; } }} /></div>}
      <button ref={self} type="button" onClick={wake} aria-label="Talk to Jerry" aria-pressed={on}><JerryArt mood={mouth.talking ? 'talk' : mood} mouth={mouth.open} /></button>
    </div>
  </>;
}
