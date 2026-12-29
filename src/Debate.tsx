import { useEffect, useRef, useState } from 'react';
import { narrate, translate } from './sarvam';
import L from '../shared/languages.json';
const T='Air pollution|Clean rivers|Cutting trees|Plastic bans|School uniforms|Homework|AI in classrooms|Social media for teens|Electric cars|Nuclear power|Space spending|Work from home|Online learning|Zoos|Junk food tax|Free public transport|Exams|Video games|Water rationing|City expansion|Big dams|Cashless economy|Voting age|Four-day week|Books vs screens'.split('|');
const pick=()=>[...T].sort(()=>Math.random()-.5).slice(0,6);
export default function Debate(){
 const [lang,setLang]=useState('en-IN'),[on,setOn]=useState(false),[topic,setTopic]=useState(''),[msgs,setMsgs]=useState<any[]>([]),[status,setStatus]=useState(''),[opts,setOpts]=useState(pick),[res,setRes]=useState<any>(null),[err,setErr]=useState(''),[typed,setTyped]=useState('');
 const r=useRef<any>({h:[],topic:''});
 const hush=()=>{const s=r.current;s.rec?.abort();s.rec=null;s.audio?.pause();clearTimeout(s.t);};
 useEffect(()=>()=>{r.current.off=true;hush();},[]);
 const play=async(text:string,language:string,done?:()=>void)=>{r.current.audio?.pause();try{const a=new Audio('data:audio/wav;base64,'+(await narrate(text.slice(0,2500),language,1)).audio);if(r.current.off)return;r.current.audio=a;a.onended=()=>done?.();await a.play();}catch{done?.();}};
 const listen=()=>{const S=(window as any).SpeechRecognition??(window as any).webkitSpeechRecognition;hush();if(!S){setStatus('Type below. Voice needs Chrome or Edge.');return;}
  const rec=new S();r.current.rec=rec;rec.lang=lang;rec.continuous=true;rec.interimResults=true;let said='';
  rec.onresult=(e:any)=>{said=[...e.results].map((x:any)=>x[0].transcript).join(' ');setTyped(said);clearTimeout(r.current.t);r.current.t=setTimeout(()=>send(said),2200);};
  rec.onerror=(e:any)=>{if(e.error==='not-allowed'){r.current.rec=null;setErr('Allow microphone access, or type below.');}};
  rec.onend=()=>{if(r.current.rec===rec&&!said)rec.start();};rec.start();setStatus('Microphone on. Speak your point.');};
 const api=async(mode:string)=>{const x=await fetch('/api/x/jerry-debate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode,topic:r.current.topic,history:r.current.h,language:lang})});const j=await x.json();if(!x.ok)throw new Error(j.error);return j;};
 const send=async(text:string)=>{text=text.trim();if(!text||r.current.busy)return;r.current.busy=true;hush();setTyped('');setErr('');
  if(!r.current.topic){r.current.topic=text;setTopic(text);}
  r.current.h.push({role:'user',content:text});setMsgs([...r.current.h]);setStatus('Jerry is thinking…');
  try{const {answer}=await api('turn');if(r.current.off)return;r.current.h.push({role:'assistant',content:answer});setMsgs([...r.current.h]);setStatus('Jerry is speaking…');await play(answer,lang,()=>{if(!r.current.ended)listen();});}
  catch(e:any){r.current.h.pop();setErr(e.message);listen();}finally{r.current.busy=false;}};
 const start=()=>{r.current={h:[],topic:''};setOn(true);setTopic('');setMsgs([]);setRes(null);setErr('');setOpts(pick());setStatus('Jerry is speaking…');play('I am Jerry. Pick a topic, or say your own.',lang==='en-IN'?lang:'en-IN',listen);};
 const end=async()=>{r.current.ended=true;hush();setStatus('Scoring your debate…');setErr('');try{const j=await api('score');setRes({...j,lang,orig:j});setOn(false);}catch(e:any){r.current.ended=false;setErr(e.message);}setStatus('');};
 const change=async(to:string)=>{setStatus('Translating…');try{const o=res.orig,n:any={score:o.score,orig:o,lang:to};for(const k of ['good','flaws','improve'])n[k]=to===lang?o[k]:(await translate(o[k],to)).translatedText;setRes(n);}catch(e:any){setErr(e.message);}setStatus('');};
 const langs=(v:string,f:(c:string)=>void,d=false)=><select aria-label="Choose language" value={v} disabled={d} onChange={e=>f(e.target.value)}>{L.map(l=><option key={l.code} value={l.code}>{l.label}</option>)}</select>;
 return <main className="debate">
  <header><img src="/jerry/front.webp" alt="Jerry"/><div><h1>Debate with Jerry</h1>{langs(lang,setLang,on)} {on?<button onClick={end} disabled={!msgs.length}>End debate</button>:<button onClick={start}>Start debate</button>}<p role="status">{status}</p>{err&&<p role="alert">{err}</p>}</div></header>
  {on&&!topic&&<div className="chips">{opts.map(o=><button key={o} onClick={()=>send(o)}>{o}</button>)}<button onClick={()=>setOpts(pick())}>More topics</button></div>}
  {msgs.map((m,i)=><p key={i} className={m.role}><b>{m.role==='user'?'You':'Jerry'}: </b>{m.content} <button onClick={()=>play(m.content,lang)}>Listen</button></p>)}
  {on&&<div className="say"><input value={typed} onChange={e=>setTyped(e.target.value)} onKeyDown={e=>e.key==='Enter'&&send(typed)} placeholder="Speak, or type here"/><button onClick={()=>send(typed)}>Send</button></div>}
  {res&&<section><h2>Debate score: {res.score}/100</h2><meter min={0} max={100} value={res.score}/><p>Review language {langs(res.lang,change)}</p>
   {[['good','Strengths'],['flaws','Flaws'],['improve','How to improve']].map(([k,h])=><article key={k}><h3>{h}</h3><p>{res[k]}</p><button onClick={()=>play(res[k],res.lang)}>Listen</button></article>)}</section>}
 </main>;
}
