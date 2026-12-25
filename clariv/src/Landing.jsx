import { useEffect, useRef, useState } from "react";
import { api, useTask } from "./App.jsx";

const syllables = w => /^[a-z]+\W*$/i.test(w) ? w.replace(/([aeiouy][^aeiouy\W]?)(?=[^aeiouy\W][aeiouy])/gi, "$1·") : w;
const DEMO = "A reader does not simply collect words. A reader questions them, hears them, and slowly makes them part of the way she thinks.".split(" ");

function Demo() {
  const [i, setI] = useState(0), [play, setPlay] = useState(true), [syl, setSyl] = useState(false), [wide, setWide] = useState(false), [night, setNight] = useState(false);
  useEffect(() => { if (!play) return; const t = setInterval(() => setI(x => (x + 1) % DEMO.length), 420); return () => clearInterval(t); }, [play]);
  return <div className={"demo" + (night ? " night" : "")}>
    <small>Try the reading desk</small>
    <p style={wide ? { letterSpacing: 2, wordSpacing: 10, lineHeight: 2.4 } : null}>{DEMO.map((w, k) => <span key={k} className={k === i ? "now" : k < i ? "read" : ""} onClick={() => { setI(k); setPlay(false); }}>{syl ? syllables(w) : w} </span>)}</p>
    <div className="track"><i style={{ width: (i + 1) / DEMO.length * 100 + "%" }} /></div>
    {[[play ? "❚❚ Pause" : "▶ Play", play, setPlay], ["Syllables", syl, setSyl], ["Open spacing", wide, setWide], ["Night", night, setNight]].map(([l, v, f]) => <button key={f === setPlay ? "p" : l} aria-pressed={f !== setPlay && v} onClick={() => f(!v)}>{l}</button>)}
  </div>;
}

// Page 2
const QUARRELS = [
  ["Frankenstein", "Who is the real monster: the creature, or the man who walked away from him?", "Victor’s defence: he feared what he had made. The reply: fear explains running away once. It does not excuse staying away."],
  ["Walden", "If you owned half as much, would you be twice as free?", "Thoreau would nod. Then ask him who can afford a quiet cabin by a pond, and watch the argument begin."],
  ["The Republic", "Should the wisest rule, even if nobody voted for them?", "Plato says yes. Your turn: who decides who is wise, and what happens when they are wrong?"],
];
function Quarrels() {
  const [open, setOpen] = useState(-1);
  return <section className="sheet">
    <h2>Every book is a conversation that <em>stopped halfway.</em></h2>
    <p>The author has made a case. Nobody has answered yet. Tap a question and pick your quarrel.</p>
    <div className="quarrels">{QUARRELS.map(([book, ask, turn], k) =>
      <button key={book} className="quarrel" aria-expanded={open === k} onClick={() => setOpen(open === k ? -1 : k)}>
        <small>{book}</small>{open === k ? <span>{turn}</span> : <strong>{ask}</strong>}<small>{open === k ? "Tap to go back" : "Tap to argue →"}</small></button>)}</div>
  </section>;
}

// Sign-in pop-up
function SignIn({ close, done }) {
  const ref = useRef(null);
  const [mode, setMode] = useState("login"), [email, setEmail] = useState(""), [password, setPassword] = useState(""), [show, setShow] = useState(false);
  const [run, status, busy] = useTask();
  useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
  const submit = e => { e.preventDefault(); run(mode === "login" ? "Opening your library" : "Creating your account", async () => { localStorage.token = (await api("/auth/" + mode, { email, password })).token; done(); }); };
  return <dialog ref={ref} onClose={close} onMouseDown={e => e.target === ref.current && close()} aria-label="Sign in">
    <form onSubmit={submit}>
      <div className="top"><h2>{mode === "login" ? "Welcome back" : "Join clariv"}</h2><button type="button" aria-label="Close" onClick={close}>✕</button></div>
      <div className="tabs">{[["login", "Sign in"], ["register", "Create account"]].map(([m, l]) => <button type="button" key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>{l}</button>)}</div>
      <input type="email" required autoFocus autoComplete="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
      <input type={show ? "text" : "password"} required minLength={mode === "register" ? 8 : undefined} autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={mode === "register" ? "Password (8+ characters)" : "Password"} value={password} onChange={e => setPassword(e.target.value)} />
      <label><input type="checkbox" style={{ width: "auto" }} checked={show} onChange={e => setShow(e.target.checked)} />Show password</label>
      <button className="solid" disabled={busy}>{mode === "login" ? "Sign in" : "Create account"}</button>
      {status}
    </form>
  </dialog>;
}

export default function Landing({ done }) {
  const [ask, setAsk] = useState(null); // null = pop-up closed, otherwise the shelf to open after sign in
  return <div className="landing">
    <header><b className="logo">clariv<i>.</i></b><button className="solid" onClick={() => setAsk("")}>Sign in</button></header>
    <section className="hero"><div><h1>Read more.<br />Understand deeper.<br /><em>Remember longer.</em></h1>
      <p>Hear any page, see it in your language, read it aloud, then argue with its ideas. Powered by Sarvam AI.</p>
      <button className="cta" onClick={() => setAsk("")}>Start reading →</button></div><Demo /></section>
    <Quarrels />
    <section className="sheet">
      <h2>Which shelf will you <em>open first?</em></h2>
      <p>Old arguments, real lives, yesterday’s headlines from 1897. Pull one down.</p>
      <div className="spines">{["Classics", "Autobiography", "Biography", "Newspapers", "Magazines"].map(s => <button key={s} className="spine" onClick={() => setAsk(s)}>{s}</button>)}</div>
    </section>
    {ask !== null && <SignIn close={() => setAsk(null)} done={() => done(ask)} />}
  </div>;
}
