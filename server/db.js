// Node version of database/clariv_db.py: same collections and password hashing.
import express from 'express';
import { createHash, pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { MongoClient } from 'mongodb';

export const data = express.Router();
data.use(express.json({ limit: '1mb' }));

let connection;
function db() {
  if (!process.env.MONGODB_URI) throw Object.assign(new Error('The database is not connected yet. Add MONGODB_URI to .env.'), { status: 503 });
  connection ??= new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 }).connect().catch((e) => { connection = undefined; throw e; });
  return connection.then((client) => client.db(process.env.MONGODB_DB || 'clariv'));
}
const route = (method, path, fn) => data[method](path, async (req, res) => {
  try { res.json(await fn(req)); } catch (e) { console.error(e.message); res.status(e.status ?? 500).json({ error: e.status ? e.message : 'The database request failed.' }); }
});
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const now = () => new Date().toISOString();
const day = (back = 0) => new Date(Date.now() - back * 864e5).toLocaleDateString('en-CA', { timeZone: process.env.APP_TIMEZONE || 'Asia/Kolkata' });
const id = () => randomBytes(12).toString('base64url');
const sha = (t) => createHash('sha256').update(t).digest('hex');
const hash = (password, salt) => pbkdf2Sync(password, Buffer.from(salt, 'hex'), 310000, 32, 'sha256').toString('hex');
const token = (req) => sha(String(req.headers.authorization ?? '').replace('Bearer ', ''));

async function recordLogin(d, userId) {
  await d.collection('login_days').updateOne({ user_id: userId, day: day() }, { $setOnInsert: { first_at: now() } }, { upsert: true });
  await d.collection('users').updateOne({ _id: userId, last_login_day: { $ne: day() } }, [
    { $set: { current_login_streak: { $cond: [{ $eq: ['$last_login_day', day(1)] }, { $add: ['$current_login_streak', 1] }, 1] }, last_login_day: day() } },
    { $set: { longest_login_streak: { $max: ['$longest_login_streak', '$current_login_streak'] } } },
  ]);
}
async function session(d, user) {
  await recordLogin(d, user._id);
  const value = randomBytes(36).toString('base64url');
  await d.collection('tokens').insertOne({ _id: sha(value), user_id: user._id, created_at: now() });
  return { token: value, name: user.name, email: user.email };
}
async function signedIn(req) {
  const d = await db();
  const row = await d.collection('tokens').findOne({ _id: token(req) });
  const user = row && await d.collection('users').findOne({ _id: row.user_id });
  return user ? { d, user } : fail(401, 'Please sign in.');
}

route('post', '/auth/signup', async ({ body }) => {
  const email = String(body.email ?? '').trim().toLowerCase(), password = String(body.password ?? '');
  if (!email.includes('@') || password.length < 8) fail(400, 'Enter a valid email and a password of at least 8 characters.');
  const salt = randomBytes(16).toString('hex');
  const user = { _id: id(), email, name: String(body.name || email.split('@')[0]).slice(0, 60), salt, password_hash: hash(password, salt), created_at: now(), last_login_day: null, current_login_streak: 0, longest_login_streak: 0 };
  const d = await db();
  await d.collection('users').createIndex({ email: 1 }, { unique: true });
  try { await d.collection('users').insertOne(user); } catch (e) { if (e.code === 11000) fail(409, 'An account with that email already exists.'); throw e; }
  return session(d, user);
});
route('post', '/auth/login', async ({ body }) => {
  const d = await db();
  const user = await d.collection('users').findOne({ email: String(body.email ?? '').trim().toLowerCase() });
  if (!user || !timingSafeEqual(Buffer.from(hash(String(body.password ?? ''), user.salt)), Buffer.from(user.password_hash))) fail(401, 'Wrong email or password.');
  return session(d, user);
});
route('get', '/auth/me', async (req) => {
  const { d, user } = await signedIn(req);
  await recordLogin(d, user._id);
  const fresh = await d.collection('users').findOne({ _id: user._id });
  return { name: fresh.name, email: fresh.email, streak: fresh.current_login_streak };
});
route('post', '/auth/logout', async (req) => { await (await db()).collection('tokens').deleteOne({ _id: token(req) }); return {}; });

route('post', '/me/save', async (req) => {
  const { d, user } = await signedIn(req);
  const b = req.body, text = (v, n = 200000) => String(v ?? '').slice(0, n), base = { _id: id(), user_id: user._id, created_at: now() };
  if (b.kind === 'reading') {
    await d.collection('reading_days').updateOne({ user_id: user._id, day: day() }, { $inc: { minutes: 1, xp: 5 } }, { upsert: true });
    await d.collection('progress').updateOne({ user_id: user._id, book_id: text(b.bookId, 100) }, { $set: { percent: Number(b.percent) || 0, position: Math.round(Number(b.position) || 0), updated_at: now() }, $inc: { minutes: 1 } }, { upsert: true });
  } else if (b.kind === 'story') await d.collection('stories').insertOne({ ...base, title: text(b.title, 200), genre: text(b.genre, 60), prompt: text(b.prompt, 1000), content: text(b.content) });
  else if (b.kind === 'debate') await d.collection('debates').insertOne({ ...base, title: text(b.title, 200), passage: text(b.passage, 8000), transcript: Array.isArray(b.transcript) ? b.transcript : [], evaluation: text(JSON.stringify(b.evaluation), 8000) });
  else if (b.kind === 'bookmark') await d.collection('bookmarks').insertOne({ ...base, book_id: text(b.bookId, 100), anchor: text(b.anchor, 40), passage: text(b.passage, 500), note: '' });
  else if (b.kind === 'document') {
    await d.collection('documents').insertOne({ ...base, filename: text(b.title, 200), status: 'completed', page_count: 1, completed_pages: 1, error: '' });
    await d.collection('document_chunks').insertOne({ _id: id(), document_id: base._id, order: 0, text: text(b.content) });
  }
  return {};
});

route('get', '/me/vocabulary', async (req) => {
  const { d, user } = await signedIn(req);
  const rows = await d.collection('vocabulary').find({ user_id: user._id }).sort({ saved_at: -1 }).toArray();
  return rows.map((row) => ({ id: row.vocabulary_id, articleId: row.article_id, articleTitle: row.article_title, paragraph: row.paragraph, word: row.word, context: row.context, meaning: row.meaning, language: row.language, savedAt: row.saved_at }));
});
route('post', '/me/vocabulary', async (req) => {
  const { d, user } = await signedIn(req);
  const b = req.body ?? {}, text = (value, length) => String(value ?? '').slice(0, length);
  const vocabularyId = text(b.id, 400), word = text(b.word, 160);
  if (!vocabularyId || !word) fail(400, 'A saved word and its identifier are required.');
  const entry = { vocabulary_id: vocabularyId, article_id: text(b.articleId, 100), article_title: text(b.articleTitle, 200), paragraph: Math.max(0, Math.round(Number(b.paragraph) || 0)), word, context: text(b.context, 8000), meaning: text(b.meaning, 3000), language: text(b.language, 24), saved_at: text(b.savedAt, 40) || now() };
  await d.collection('vocabulary').updateOne({ user_id: user._id, vocabulary_id: vocabularyId }, { $set: entry, $setOnInsert: { _id: id(), user_id: user._id } }, { upsert: true });
  return { ...entry, id: vocabularyId };
});
route('delete', '/me/vocabulary/:vocabulary', async (req) => {
  const { d, user } = await signedIn(req);
  await d.collection('vocabulary').deleteOne({ user_id: user._id, vocabulary_id: String(req.params.vocabulary).slice(0, 400) });
  return {};
});

// The library is read from the database files, so books open even before MongoDB is set up.
let library;
function books() {
  if (library) return library;
  const read = (name) => { const path = new URL(`../database/data/${name}.jsonl.gz`, import.meta.url); return existsSync(path) ? gunzipSync(readFileSync(path)).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; };
  return (library = { list: read('books'), sections: new Map(read('book_sections').map((s) => [s._id, s])) });
}
route('get', '/books', () => books().list);
route('get', '/books/:book/:order', ({ params }) => {
  const section = books().sections.get(`${params.book}:${String(Number(params.order)).padStart(4, '0')}`);
  const book = books().list.find((b) => b._id === params.book);
  if (!section || !book) fail(404, 'That chapter was not found.');
  const paragraphs = section.text.split(/\n{2,}/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return { title: book.title, author: book.author, category: book.category, chapters: book.section_count, paragraphs };
});
