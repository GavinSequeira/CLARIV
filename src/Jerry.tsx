import { useEffect, useRef, useState } from 'react';
import './jerry.css';

export const envs = [['', 'Plain'], ['library-nook', 'Library Nook'], ['forest-reading', 'Forest Reading'], ['sky-clouds', 'Sky & Clouds'], ['lakeside-calm', 'Lakeside Calm'], ['night-reading', 'Night Reading'], ['dreamy-hills', 'Dreamy Hills']];
export type StoryOrder = { characters?: string; genre?: string; wish?: string; submit?: boolean };
export const storyOrder: { next?: StoryOrder } = {};
type Actions = { go: (view: string) => void; listen: () => void; stop: () => void; setEnv: (env: string) => void };

export function JerryArt({ mood = 'idle', mouth = true }: { mood?: string; mouth?: boolean }) {
  const [blink, setBlink] = useState(false);
  const [habit, setHabit] = useState('idle');
  useEffect(() => { const t = setInterval(() => { setBlink(true); setHabit(['idle', 'tilt', 'hop', 'sniff'][Math.floor(Math.random() * 4)]); setTimeout(() => setBlink(false), 160); }, 3600); return () => clearInterval(t); }, []);
  const file = mood === 'sleep' || blink ? 'jerry-blink' : mouth ? 'jerry' : 'jerry-closed';
  return <span className={`jerry-art ${mood === 'idle' ? habit : mood}`}><img src={`/${file}.png`} alt="Jerry" draggable={false} />{mood === 'write' && <i className="jerry-pen">✏️</i>}{mood === 'sleep' && <i className="jerry-zzz">z z z</i>}</span>;
}

/** Opens the mouth only while narration is audible. */
function useMouth() {
  const [state, setState] = useState({ talking: false, open: false });
  useEffect(() => {
    let ctx: AudioContext | undefined, analyser: AnalyserNode | undefined, source = '', flap = false;
    const timer = setInterval(() => {
      const audio = document.querySelector('audio') as (HTMLAudioElement & { captureStream?: () => MediaStream }) | null;
      const playing = !!audio && !audio.paused && !audio.ended;
      const device = !!window.speechSynthesis?.speaking && !window.speechSynthesis.paused;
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

export default function Jerry({ actions, view }: { actions: Actions; view: string }) {
  const [big, setBig] = useState(false);
  const [on, setOn] = useState(false);
  const [heard, setHeard] = useState('');
  const [mood, setMood] = useState('idle');
  const mouth = useMouth();
  const act = useRef(actions); act.current = actions;
  const where = useRef(view); where.current = view;
  const rec = useRef<any>(null), wanted = useRef(false), idle = useRef(0), self = useRef<HTMLButtonElement>(null);
  const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

  useEffect(() => {
    const onMood = (e: Event) => { const m = (e as CustomEvent).detail; setMood(m); if (m === 'sleep') setTimeout(() => setMood('idle'), 7000); };
    window.addEventListener('jerry:mood', onMood);
    return () => { window.removeEventListener('jerry:mood', onMood); wanted.current = false; rec.current?.abort(); };
  }, []);

  const off = () => { wanted.current = false; rec.current?.abort(); clearTimeout(idle.current); setOn(false); setBig(false); };
  const keepAlive = () => { clearTimeout(idle.current); idle.current = window.setTimeout(off, 15000); };

  /** Magic pencil flies to whatever Jerry is using. */
  const touch = (label: string) => {
    const el = [...document.querySelectorAll<HTMLElement>('.app-sidebar button, button')].find((b) => b.offsetParent && b.innerText.toLowerCase().includes(label));
    const from = self.current?.getBoundingClientRect(), to = el?.getBoundingClientRect();
    if (!el || !from || !to) return el;
    const s = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'jerry-spark', textContent: '✏️✨' }));
    s.animate([{ transform: `translate(${from.left + from.width / 2}px,${from.top}px)` }, { transform: `translate(${to.left + to.width / 2}px,${to.top}px)` }], { duration: 180, fill: 'forwards' }).onfinish = () => s.remove();
    el.animate([{ boxShadow: '0 0 0 0 #ffc93c' }, { boxShadow: '0 0 0 14px #ffc93c00' }], { duration: 450 });
    return el;
  };

  const run = (said: string) => {
    const t = said.toLowerCase().replace(/[.!?,]/g, '').replace(/\b(hey |ok |okay )?jerry\b|\bplease\b/g, '').trim();
    if (!t) return;
    const speaking = window.speechSynthesis?.speaking || [...document.querySelectorAll('audio')].some((a) => !a.paused);
    if (speaking && !/^(stop|pause)/.test(t)) return; // don't obey the narration itself
    setHeard(said); keepAlive(); setBig(true);
    const a = act.current;
    const done = (ms = 350) => setTimeout(() => { setBig(false); setHeard(''); }, ms);
    const env = envs.find(([id, name]) => id && (t.replace(' and ', ' ').includes(name.toLowerCase().replace(' &', '')) || t.includes(id.split('-')[0] + ' theme')));
    const character = t.match(/characters?(?: name)?(?: is| are| as| named| called)?\s+(.+?)(?= and (?:then )?(?:create|make)| then |$)/)?.[1];
    const about = t.match(/(?:story about|about) (.+)$/)?.[1];
    const wantsStory = /\b(create|make|write|generate)\b( me)?( a| the| my)? story\b/.test(t.replace(/\b(open|go to|show)( the)? create( a)? story/, ''));
    const submit = wantsStory && !!(character || about || where.current === 'story');
    if (/^(stop listening|bye|goodbye|go back|thank you)/.test(t)) return off();
    if (/^(stop|pause)/.test(t)) { a.stop(); return done(); }
    if (env) { a.setEnv(env[0]); return done(); }
    if (character || about || /story/.test(t) && !/sign/.test(t)) {
      touch('create story'); a.go('story');
      storyOrder.next = { characters: character?.replace(/\b\w/g, (c) => c.toUpperCase()), wish: about, genre: ['Adventure', 'Fantasy', 'Mystery', 'Funny', 'Science fiction', 'Friendship', 'Folk tale'].find((g) => t.includes(g.toLowerCase())), submit };
      setTimeout(() => window.dispatchEvent(new Event('jerry:story')), 40);
      return done(character ? 900 : 350);
    }
    if (/\b(listen|read (it|this|aloud|to me|the))/.test(t)) { a.go('reader'); setTimeout(() => act.current.listen(), 80); return done(); }
    const pages: [RegExp, string, string][] = [[/home/, 'home', 'home'], [/library/, 'library', 'my library'], [/reader|reading/, 'reader', 'reader'], [/explore/, 'explore', 'explore'], [/progress/, 'progress', 'progress'], [/sign(?! (in|up|out))/, 'sign', 'sign story'], [/setting/, 'settings', 'settings'], [/companion|debate/, 'companion', 'companion']];
    const page = pages.find(([r]) => r.test(t));
    if (page) { touch(page[2]); a.go(page[1]); return done(); }
    const scroll = t.match(/scroll (up|down)/);
    if (scroll) { window.scrollBy({ top: scroll[1] === 'up' ? -500 : 500, behavior: 'smooth' }); return done(); }
    const label = t.replace(/^(click|press|tap|open|select)( on)?( the)? /, '');
    const button = label.length > 2 ? touch(label) : undefined;
    if (button) { button.click(); return done(); }
    setHeard(`I didn't catch a command in “${said}”. Try “open library”.`);
  };

  const wake = () => {
    if (big) return off();
    setBig(true); setOn(true); setMood('idle'); setHeard(''); keepAlive();
    if (!Speech) return setHeard('Voice needs Chrome, Edge or Safari. You can type instead.');
    wanted.current = true; rec.current?.abort();
    const r = new Speech(); rec.current = r; r.lang = 'en-IN'; r.continuous = true; r.interimResults = true;
    r.onresult = (e: any) => { const x = e.results[e.results.length - 1]; if (x.isFinal) run(x[0].transcript); else if (!window.speechSynthesis?.speaking) setHeard(x[0].transcript); };
    r.onerror = (e: any) => { if (e.error === 'not-allowed') { wanted.current = false; setOn(false); setHeard('Allow the microphone, or type below.'); } };
    r.onend = () => { if (wanted.current && rec.current === r) { try { r.start(); } catch { /* already running */ } } };
    r.start();
  };

  const shown = mouth.talking ? 'talk' : mood;
  return <>
    {big && <div className="jerry-veil" onClick={off} />}
    <div className={`jerry ${big ? 'big' : mouth.talking ? 'reading' : ''} ${on ? 'on' : ''} on-${view}`}>
      {big && <div className="jerry-say" role="status">{heard || 'I’m listening…'}
        <input aria-label="Type a command for Jerry" placeholder="or type a command" onKeyDown={(e) => { if (e.key === 'Enter') { run(e.currentTarget.value); e.currentTarget.value = ''; } }} /></div>}
      <button ref={self} type="button" onClick={wake} aria-label="Talk to Jerry" aria-pressed={on}><JerryArt mood={shown} mouth={mouth.talking ? mouth.open : true} /></button>
    </div>
  </>;
}
