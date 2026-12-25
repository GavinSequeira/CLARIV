import { useEffect, useRef, useState } from "react";
import { api, useTask } from "./App.jsx";

const PHASE = { starting: ["🎙", "Starting the microphone…"], listening: ["👂", "Listening. Speak, then pause."], thinking: ["💭", "Thinking…"], speaking: ["🔊", "The author is replying"] };

export default function Debate({ doc, page, title, lang, language, speaker, pace, hush }) {
  const [history, setHistory] = useState([]), [text, setText] = useState(""), [result, setResult] = useState(null);
  const [phase, setPhase] = useState(""), [problem, setProblem] = useState("");
  const [run, status, busy] = useTask();
  const log = useRef([]), call = useRef(null), orb = useRef(null), player = useRef(null);

  const reply = async (content, voice) => {
    const h = [...log.current, { role: "user", content }];
    const r = await api("/debate", { doc, page, history: h, language, voice });
    log.current = [...h, { role: "assistant", content: r.text }]; setHistory(log.current);
    return r.text;
  };

  // Play every audio part in turn. Resolves when finished, skipped or ended.
  const say = async (words, alive = () => true) => {
    const { audios } = await api("/tts", { text: words.slice(0, 4800), target: lang, speaker, pace });
    const a = player.current || (player.current = new Audio());
    for (const data of audios) {
      if (!alive()) return;
      a.src = "data:audio/wav;base64," + data;
      const over = new Promise(ok => { a.onended = a.onpause = a.onerror = ok; });
      await a.play();
      await over;
      if (!a.ended) return; // skipped
    }
  };

  // Record one turn: stops after a pause in speech, or after 28 seconds.
  const hear = c => new Promise(ok => {
    const rec = c.rec = new MediaRecorder(c.stream), data = [], samples = new Float32Array(c.analyser.fftSize);
    let spoke = false, loud = 0, quiet = 0, floor = .01;
    const start = Date.now();
    rec.ondataavailable = e => data.push(e.data);
    const timer = setInterval(() => {
      c.analyser.getFloatTimeDomainData(samples);
      const level = Math.sqrt(samples.reduce((n, v) => n + v * v, 0) / samples.length);
      if (orb.current) orb.current.style.transform = `scale(${1 + Math.min(level * 4, .35)})`;
      const talking = level > Math.max(.02, floor * 3);
      if (!talking) floor = floor * .9 + level * .1;
      loud = talking ? loud + 1 : 0;
      if (loud > 2) spoke = true;
      quiet = talking ? 0 : quiet + 100;
      const age = Date.now() - start;
      if ((spoke && quiet > 1600) || age > 28000 || (!spoke && age > 12000)) rec.stop();
    }, 100);
    rec.onstop = () => { clearInterval(timer); if (orb.current) orb.current.style.transform = ""; ok(spoke || c.sent ? new Blob(data, { type: rec.mimeType }) : null); };
    c.sent = false; rec.start();
  });

  const end = () => {
    const c = call.current; if (!c) return;
    call.current = null; c.on = false;
    if (c.rec?.state === "recording") c.rec.stop();
    c.stream?.getTracks().forEach(t => t.stop());
    c.ctx?.close();
    player.current?.pause();
    setPhase("");
  };
  useEffect(() => () => { end(); player.current?.pause(); }, []);

  const talk = async () => {
    hush(); setProblem(""); setPhase("starting");
    const c = call.current = { on: true }, alive = () => c.on;
    // created during the click so the browser allows audio later
    c.ctx = new AudioContext(); player.current = new Audio();
    try {
      c.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (!c.on) return c.stream.getTracks().forEach(t => t.stop());
      c.analyser = c.ctx.createAnalyser(); c.ctx.createMediaStreamSource(c.stream).connect(c.analyser);
      await c.ctx.resume();
      while (c.on) {
        setPhase("listening");
        const sound = await hear(c);
        if (!c.on) break;
        if (!sound) continue;
        setPhase("thinking");
        const b = new FormData(); b.append("file", sound); b.append("language", lang);
        const heard = (await api("/stt", b)).text.trim();
        if (!c.on) break;
        if (!heard) continue;
        const answer = await reply(heard, true);
        if (!c.on) break;
        setPhase("speaking");
        await say(answer, alive);
      }
    } catch (e) {
      if (c.on) { end(); setProblem(e.name === "NotAllowedError" ? "Microphone access is blocked. Allow it in your browser’s address bar, then try again." : e.message); }
    }
  };

  const send = () => run("The author’s case is forming", async () => { await reply(text, false); setText(""); });
  const [icon, label] = PHASE[phase] || [];
  return <section id="debate" className="debate"><h2>Debate this page</h2><small>An AI interpretation of the author’s position, grounded in the text.</small>
    <button className="start" disabled={busy} onClick={talk}>🎙 Start voice debate</button>
    <div className="talk">
      {problem && <p className="err" role="alert">{problem}</p>}
      {history.map((m, i) => <p key={i} className={m.role}>{m.content}{m.role === "assistant" && <button onClick={() => run("Voicing", () => say(m.content))}>Hear it</button>}</p>)}
      <textarea value={text} onChange={e => setText(e.target.value)} placeholder="Or type here: what do you disagree with?" />
      <button className="solid" disabled={busy || !text.trim()} onClick={send}>Argue</button>
      <button disabled={busy || history.length < 2} onClick={() => run("Sarvam Prism is scoring", async () => setResult(await api("/score", { doc, page, history })))}>Evaluate me</button>
      {status}
      {result && <>{Object.entries(result.scores).map(([k, s]) => { const max = Object.keys(s.legend).length - 1, low = Math.min(...Object.keys(s.legend).map(Number));
        return <label key={k}>{k}<meter min="0" max={max} value={s.score - low} /></label>; })}<p>{result.report}</p></>}
    </div>
    {phase && <div className="call" role="dialog" aria-modal="true" aria-label="Voice debate">
      <h2>{title}</h2>
      <div ref={orb} className={"orb " + phase}>{icon}</div>
      <p role="status"><b>{label}</b></p>
      <div className="caption">{history.slice(-2).map((m, i) => <p key={i}><small>{m.role === "user" ? "You" : "Author (AI)"}</small><br />{m.content}</p>)}</div>
      <div>
        {phase === "listening" && <button onClick={() => { const c = call.current; if (c?.rec?.state === "recording") { c.sent = true; c.rec.stop(); } }}>I’m done speaking</button>}
        {phase === "speaking" && <button onClick={() => player.current?.pause()}>Skip and reply</button>}
        <button className="end" autoFocus onClick={end}>End conversation</button>
      </div>
    </div>}
  </section>;
}
