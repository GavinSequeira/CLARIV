import { useEffect, useState } from 'react';
import type { ReadingArticle } from './data';

const KEY = 'clariv.token';
const token = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
async function api(path: string, body?: unknown) {
  const r = await fetch(`/api/data${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? 'The server could not be reached.');
  return j;
}
/* Save activity to the account; does nothing when signed out. */
export const track = (kind: string, details: object) => { if (token()) void api('/me/save', { kind, ...details }).catch((e) => console.warn(e.message)); };

export function Account({ fallbackStreak }: { fallbackStreak: number }) {
  const [user, setUser] = useState<{ name: string; email: string; streak?: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState('');
  const load = () => { if (token()) void api('/auth/me').then(setUser).catch(() => setUser(null)); };
  useEffect(load, []);
  return <div className="x-account">
    <span className="x-streak" title="Days in a row">🔥 Day {user?.streak || fallbackStreak}</span>
    <button type="button" className="x-signin" aria-expanded={open} onClick={() => setOpen(!open)}>{user ? user.name : 'Sign in'}</button>
    {open && <div className="x-panel">
      {user ? <><p>Signed in as <b>{user.email}</b></p><button onClick={() => { void api('/auth/logout', {}).catch(() => {}); localStorage.removeItem(KEY); setUser(null); window.dispatchEvent(new Event('clariv-account-updated')); }}>Sign out</button></>
        : <form onSubmit={async (e) => { e.preventDefault(); setError(''); try { const r = await api(signup ? '/auth/signup' : '/auth/login', Object.fromEntries(new FormData(e.currentTarget))); localStorage.setItem(KEY, r.token); setUser(r); load(); window.dispatchEvent(new Event('clariv-account-updated')); } catch (x) { setError((x as Error).message); } }}>
          <p>You are not signed in.</p>
          {signup && <input name="name" placeholder="Your name" aria-label="Your name" />}
          <input name="email" type="email" required placeholder="Email" aria-label="Email" />
          <input name="password" type="password" required minLength={8} placeholder="Password (8+ characters)" aria-label="Password" />
          <button>{signup ? 'Create account' : 'Sign in'}</button>
          <button type="button" onClick={() => setSignup(!signup)}>{signup ? 'I have an account' : 'Add account'}</button>
          {error && <p role="alert" className="x-error">{error}</p>}
        </form>}
    </div>}
  </div>;
}

export function BookShelf({ onOpen }: { onOpen: (bookId: string, chapter: number) => void }) {
  const [books, setBooks] = useState<{ _id: string; title: string; author: string }[]>([]);
  useEffect(() => { void api('/books').then(setBooks).catch(() => {}); }, []);
  return books.length ? <section><h2>Books ({books.length})</h2><div className="x-books">{books.map((b) => <button key={b._id} onClick={() => onOpen(b._id, 0)}><b>{b.title}</b><small>{b.author}</small></button>)}</div></section> : null;
}
export async function loadChapter(bookId: string, chapter: number): Promise<ReadingArticle> {
  const c = await api(`/books/${bookId}/${chapter}`);
  return { id: `db~${bookId}~${chapter}~${c.chapters}`, title: c.title, author: c.author, category: c.category, language: 'en-IN', minutes: Math.max(1, Math.round(c.paragraphs.join(' ').split(/\s+/).length / 200)), paragraphs: c.paragraphs };
}
/* Group paragraphs into book pages of about 180 words. */
export function paginate(paragraphs: string[]) {
  const pages: number[][] = []; let words = 0;
  paragraphs.forEach((p, i) => { const n = p.split(/\s+/).length; if (!pages.length || words + n > 180) { pages.push([]); words = 0; } pages[pages.length - 1].push(i); words += n; });
  return pages;
}
