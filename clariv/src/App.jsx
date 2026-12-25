import { useEffect, useRef, useState } from "react";
import "./App.css";
import Landing from "./Landing.jsx";
import Debate from "./Debate.jsx";
const API = import.meta.env.VITE_API_URL || "http://localhost:8000";
const LANGS = { English: "en-IN", Hindi: "hi-IN", Tamil: "ta-IN", Telugu: "te-IN", Kannada: "kn-IN", Malayalam: "ml-IN", Bengali: "bn-IN", Marathi: "mr-IN", Gujarati: "gu-IN", Punjabi: "pa-IN", Odia: "od-IN" };

export async function api(path, body, method) {
  const form = body instanceof FormData;
  const r = await fetch(API + "/api" + path, { method: method || (body ? "POST" : "GET"),
    headers: { Authorization: "Bearer " + (localStorage.token || ""), ...(body && !form && { "Content-Type": "application/json" }) },
    body: body && (form ? body : JSON.stringify(body)) })
    .catch(() => { throw new Error("Can’t reach the Clariv server. Check that the backend is running (uvicorn main:app --reload)."); });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && !path.startsWith("/auth")) { localStorage.removeItem("token"); location.reload(); }
  if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : "Request failed");
  return d;
}
const clean = w => w.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const syllables = w => /^[a-z]+\W*$/i.test(w) ? w.replace(/([aeiouy][^aeiouy\W]?)(?=[^aeiouy\W][aeiouy])/gi, "$1·") : w;

export function useTask() {
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  const run = async (label, fn) => { setBusy(label); setError(""); try { await fn(); } catch (e) { setError(e.message); } setBusy(""); };
  return [run, <p role="status" className={error ? "err" : "busy"}>{error || (busy && busy + "…")}</p>, !!busy];
}

export default function App() {
  const [signed, setSigned] = useState(!!localStorage.token), [view, setView] = useState("Library"), [doc, setDoc] = useState(null), [shelf, setShelf] = useState("Classics");
  if (!signed) return <Landing done={s => { if (s) setShelf(s); setView("Library"); setSigned(true); }} />;
  return <div className="shell">
    <nav><b className="logo">clariv<i>.</i></b>
      {["Library", "Stories", "Progress"].map(v => <button key={v} aria-current={view === v} onClick={() => setView(v)}><span>{{ Library: "▤", Stories: "✎", Progress: "◔" }[v]}</span>{v}</button>)}
      <button onClick={() => { localStorage.removeItem("token"); setSigned(false); }}>Sign out</button></nav>
    {view === "Library" && <Library shelf={shelf} setShelf={setShelf} open={d => { setDoc(d); setView("Reader"); }} />}
    {view === "Reader" && doc && <Reader doc={doc} />}
    {view === "Stories" && <Stories />}
    {view === "Progress" && <Progress />}
  </div>;
}

function Library({ open, shelf, setShelf }) {
  const [lib, setLib] = useState({ shelves: {}, docs: [] }), [find, setFind] = useState(""), [lang, setLang] = useState("en-IN");
  const [run, status, busy] = useTask();
  const load = () => api("/library").then(setLib);
  useEffect(() => { run("Loading", load); const t = setInterval(() => load().catch(() => {}), 6000); return () => clearInterval(t); }, []);
  const match = t => t.toLowerCase().includes(find.toLowerCase());
  return <main>
    <header className="banner"><small>THE LIBRARY</small><h1>What will you<br /><em>understand</em> today?</h1></header>
    <input className="search" placeholder="Search titles and authors" value={find} onChange={e => setFind(e.target.value)} />
    <h2 className="pick"><select aria-label="Choose a shelf" value={shelf} onChange={e => setShelf(e.target.value)}>{Object.keys(lib.shelves).map(k => <option key={k}>{k}</option>)}</select></h2>
    <div className="shelf">{Object.entries(lib.shelves[shelf] || {}).filter(([, t]) => match(t)).map(([id, t], i) =>
      <button key={id} className={"cover c" + i % 3} disabled={busy} onClick={() => run("Fetching from Project Gutenberg", async () => open({ id: (await api("/import/" + id, null, "POST")).id, pos: 0 }))}>
        <span className={t.split(" · ")[0].length > 20 ? "long" : ""}>{t.split(" · ")[0]}</span><small>{t.split(" · ")[1]}</small></button>)}</div>
    <h2>Your shelf</h2>
    {lib.docs.filter(d => match(d.title)).map(d => <button key={d.id} className="row" disabled={!d.total} onClick={() => open(d)}>
      {d.title}<small>{d.total ? `page ${d.pos + 1} of ${d.total}` : d.status}</small></button>)}
    <div className="drop"><h2>Add a page or PDF</h2><p>Choose a language, then a photo or document.</p>
    <select value={lang} onChange={e => setLang(e.target.value)}>{Object.entries(LANGS).map(([n, c]) => <option key={c} value={c}>{n} document</option>)}</select>
    <input type="file" accept="application/pdf,image/*" onChange={e => { const f = e.target.files[0]; if (!f) return; const b = new FormData(); b.append("file", f); b.append("language", lang);
      run("Uploading", async () => { await api("/upload", b); await load(); }); }} />
    </div>{status}
  </main>;
}

function Reader({ doc }) {
  const [n, setN] = useState(doc.pos || 0), [page, setPage] = useState({ text: "", total: 1 });
  const [set, setSet] = useState({ size: 21, line: 1.8, letter: 0, word: 2, font: "Newsreader", theme: "paper", ruler: false, syl: false, focus: false });
  const [at, setAt] = useState(-1), [missed, setMissed] = useState([]), [y, setY] = useState(0), [auto, setAuto] = useState(false);
  const [lang, setLang] = useState("English"), [pace, setPace] = useState(1), [voice, setVoice] = useState("priya");
  const [out, setOut] = useState(""), [listening, setListening] = useState(false);
  const audio = useRef(null), mic = useRef(null), cursor = useRef(0);
  const [run, status, busy] = useTask();
  const words = page.text.split(/\s+/).filter(Boolean);
  const stop = () => { audio.current?.pause(); audio.current = null; mic.current?.(); };
  useEffect(() => { stop(); setAt(-1); setMissed([]); setOut(""); cursor.current = 0;
    run("Turning the page", async () => setPage(await api(`/docs/${doc.id}/${n}`))); return stop; }, [n, doc.id]);
  useEffect(() => { if (auto && page.text) listen(); }, [page.text]);
  const selected = () => String(getSelection()).trim() || page.text;

  const listen = () => run("Bulbul is preparing audio", async () => {
    stop(); setAuto(true);
    const list = page.text.split(/\s+/).filter(Boolean), parts = [""];
    list.forEach(w => { if (parts.at(-1).length + w.length >= 2300) parts.push(""); parts[parts.length - 1] += w + " "; });
    let offset = 0;
    const play = async i => {
      const slice = parts[i].trim().split(" "), start = offset; offset += slice.length;
      const { audios } = await api("/tts", { text: parts[i], target: LANGS[lang], speaker: voice, pace });
      const a = audio.current = new Audio("data:audio/wav;base64," + audios[0]);
      const total = slice.join("").length;
      a.ontimeupdate = () => { let c = a.currentTime / a.duration * total, k = 0; while (k < slice.length - 1 && c > slice[k].length) c -= slice[k++].length; setAt(start + k); };
      a.onended = () => i + 1 < parts.length ? play(i + 1) : n + 1 < page.total ? setN(n + 1) : setAuto(false);
      await a.play();
    };
    await play(0);
  });

  const readAloud = () => run("Starting microphone", async () => {
    stop(); setAuto(false);
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    let on = true, rec, timer;
    const chunk = () => {
      rec = new MediaRecorder(stream); const data = [];
      rec.ondataavailable = e => data.push(e.data);
      rec.onstop = async () => {
        if (on) chunk(); else stream.getTracks().forEach(t => t.stop());
        const b = new FormData(); b.append("file", new Blob(data)); b.append("language", LANGS[lang]);
        try {
          const heard = (await api("/stt", b)).text.split(/\s+/).map(clean).filter(Boolean);
          for (const h of heard) for (let k = cursor.current; k < Math.min(cursor.current + 6, words.length); k++) if (clean(words[k]) === h) {
            const skipped = words.slice(cursor.current, k).map((_, j) => cursor.current + j);
            setMissed(m => [...m, ...skipped]); setAt(k); cursor.current = k + 1; break;
          }
        } catch (e) { setOut(e.message); }
      };
      rec.start(); timer = setTimeout(() => rec.stop(), 7000);
    };
    mic.current = () => { if (!on) return; on = false; clearTimeout(timer); rec.stop(); setListening(false); api("/items", { kind: "read_aloud", data: { doc: doc.id, page: n } }); };
    chunk(); setListening(true);
  });

  const ask = task => run("Sarvam 105B is thinking", async () => setOut((await api("/ai", { task, text: selected(), language: lang })).text));
  const slider = (k, label, min, max, step) => <label>{label}<input type="range" min={min} max={max} step={step} value={set[k]} onChange={e => setSet({ ...set, [k]: +e.target.value })} /></label>;
  return <main className={"reader " + set.theme}>
    <details className="settings"><summary>Aa · Reading comfort</summary><div className="bar">
      {slider("size", "Size", 16, 34, 1)}{slider("line", "Lines", 1.4, 2.6, .1)}{slider("letter", "Letters", 0, 4, .5)}{slider("word", "Words", 0, 16, 1)}
      <select value={set.font} onChange={e => setSet({ ...set, font: e.target.value })}>{["Newsreader", "Lexend", "Verdana", "Comic Sans MS"].map(f => <option key={f}>{f}</option>)}</select>
      <select value={set.theme} onChange={e => setSet({ ...set, theme: e.target.value })}>{["paper", "night", "contrast"].map(f => <option key={f}>{f}</option>)}</select>
      {[["ruler", "Reading ruler"], ["focus", "Word focus"], ["syl", "Syllables"]].map(([k, l]) => <button key={k} aria-pressed={set[k]} onClick={() => setSet({ ...set, [k]: !set[k] })}>{l}</button>)}
      <select value={lang} onChange={e => setLang(e.target.value)}>{Object.keys(LANGS).map(l => <option key={l}>{l}</option>)}</select>
      <select value={voice} onChange={e => setVoice(e.target.value)}>{["priya", "ritu", "shubh", "aditya"].map(l => <option key={l}>{l}</option>)}</select>
      <label>Speed<input type="range" min=".5" max="2" step=".1" value={pace} onChange={e => setPace(+e.target.value)} /></label>
    </div></details>
    <div className="bar dock">
      <button className="solid" disabled={busy} onClick={listen}>▶ Listen</button>
      <button onClick={() => { const a = audio.current; if (a) a.paused ? a.play() : a.pause(); }}>Pause / resume</button>
      <button onClick={listening ? () => mic.current() : readAloud}>{listening ? "■ Stop reading" : "● Read aloud"}</button>
      <button onClick={() => document.getElementById("debate")?.scrollIntoView()}>🎙 Debate</button>
      {["explain", "simplify", "vocab", "quiz"].map(t => <button key={t} disabled={busy} onClick={() => ask(t)}>{t}</button>)}
      <button onClick={() => run("Translating", async () => setOut((await api("/translate", { text: selected(), target: LANGS[lang] })).text))}>translate</button>
      <button onClick={() => run("Saving", () => api("/items", { kind: "highlight", data: { doc: doc.id, page: n + 1, text: selected().slice(0, 500) } }))}>highlight</button>
      <button onClick={() => run("Saving", () => api("/items", { kind: "bookmark", data: { doc: doc.id, title: page.title, page: n + 1 } }))}>bookmark</button>
    </div>
    {status}
    <h2 className="title">{page.title}</h2>
    <div className="track"><i style={{ width: (n + 1) / page.total * 100 + "%" }} /></div>
    <article onMouseMove={e => set.ruler && setY(e.clientY)} style={{ fontSize: set.size, lineHeight: set.line, letterSpacing: set.letter, wordSpacing: set.word, fontFamily: set.font }}>
      {set.ruler && <div className="ruler" style={{ top: y - 24 }} />}
      {words.map((w, i) => <span key={i} className={(i === at ? "now " : set.focus && at >= 0 ? "dim " : "") + (missed.includes(i) ? "miss" : "")} onClick={() => setAt(i)}>{set.syl ? syllables(w) : w} </span>)}
    </article>
    <div className="bar"><button disabled={!n} onClick={() => setN(n - 1)}>← Previous</button><span>Source page {n + 1} / {page.total}</span><button disabled={n + 1 >= page.total} onClick={() => setN(n + 1)}>Next →</button></div>
    {out && <aside className="panel">{out}</aside>}
    <Debate key={doc.id + n} doc={doc.id} page={n} title={page.title} lang={LANGS[lang]} language={lang} speaker={voice} pace={pace} hush={() => { stop(); setAuto(false); }} />
  </main>;
}

function Stories() {
  const [genre, setGenre] = useState("Mystery"), [people, setPeople] = useState(""), [words, setWords] = useState(""), [story, setStory] = useState("");
  const [run, status, busy] = useTask();
  const ready = people.trim() || words.trim();
  const make = next => run("Writing", async () => {
    const r = await api("/ai", { task: "story", text: `Genre: ${genre}\nCharacters: ${people}\nKeywords: ${words}\nRequest: ${next ? "Write only the next chapter" : "Write a story"}\nStory so far:\n${next ? story.slice(-18000) : ""}` });
    setStory(next ? story + "\n\n" + r.text : r.text);
  });
  return <main><h1>Story studio</h1>
    <form className="studio" onSubmit={e => { e.preventDefault(); if (ready && !busy) make(false); }}>
      <label>Genre<select value={genre} onChange={e => setGenre(e.target.value)}>{["Mystery", "Fantasy", "Science fiction", "Romance", "Historical", "Folk tale"].map(g => <option key={g}>{g}</option>)}</select></label>
      <label>Characters<input value={people} onChange={e => setPeople(e.target.value)} placeholder="Meera, an old lighthouse keeper" /></label>
      <label>Keywords<input value={words} onChange={e => setWords(e.target.value)} placeholder="storm, locked room, a silver key" /></label>
      <button className="solid" disabled={busy || !ready}>✨ Generate story</button>
    </form>
    {status}
    {story && <><textarea className="page" aria-label="Your story" value={story} onChange={e => setStory(e.target.value)} />
      <button disabled={busy} onClick={() => make(true)}>+ Next chapter (optional)</button>
      <button className="solid" onClick={() => run("Saving", () => api("/items", { kind: "saved_story", data: { genre, text: story } }))}>Save story</button></>}
  </main>;
}

function Progress() {
  const [s, setS] = useState(null);
  const [run, status] = useTask();
  useEffect(() => { run("Loading", async () => setS(await api("/stats"))); }, []);
  return <main><h1>Your reading life</h1>{status}{s && <>
    <div className="stats">{[["Day streak", s.streak], ["XP", s.xp], ["Level", s.level], ["Pages this week", s.weekPages]].map(([l, v]) => <p key={l}><b>{v}</b>{l}</p>)}</div>
    <div className="goal"><div className="ring" style={{ "--p": Math.min(100, s.weekPages / 30 * 100) + "%" }}><b>{s.weekPages}/30</b></div><p>Weekly page goal<br /><small>{200 - s.xp % 200} XP to level {s.level + 1}</small></p></div>
    <h2>Saved</h2>{s.saved.map((x, i) => <p key={i} className="panel"><small>{x.kind.replace("_", " ")}</small><br />{x.data.text || x.data.report || `${x.data.title}, page ${x.data.page}`}</p>)}</>}</main>;
}
