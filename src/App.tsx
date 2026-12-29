import Debate from './Debate';
import type React from 'react';
import { Children, cloneElement, isValidElement, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { samples, translationLanguages, type ReadingArticle } from './data';
import { askCompanion, getApiStatus, narrate, translate, understand, type ApiStatus } from './sarvam';
import ProgressPanel, { type ReadingSessionRecord } from './components/ProgressPanel';

type Preset = 'standard' | 'focus' | 'comfortable' | 'dyslexia' | 'spacious' | 'high-contrast' | 'custom';
type Theme = 'paper' | 'white' | 'night';
type FontFamily = 'serif' | 'sans' | 'dyslexia';
type TranslationMode = 'original' | 'translated' | 'parallel';
type DestinationPanel = 'library' | 'explore' | null;
type AppView = 'home' | 'library' | 'reader' | 'explore' | 'progress' | 'story' | 'sign' | 'debate';
type TranslationEntry = { targetLanguage: string; paragraphs: (string | null)[]; status?: 'partial' | 'complete' };
type PassageTranslation = { original: string; originalLanguage: string; originalLanguageCode: string; translatedText: string; targetLanguage: string; targetLanguageCode: string; sourceLanguageCode: string; status: 'complete' };
type SpeechScope = 'reading' | 'word' | 'assistance' | 'translation';
type OneOffSpeech = { segments: string[]; index: number; language: string; scope: Exclude<SpeechScope, 'reading'> };
type ChatMessage = { role: 'user' | 'assistant'; content: string };
type Insight = { action: string; source: string; answer: string; context?: string };
type ProgressMark = { paragraph: number; updatedAt: string };
type Bookmark = { id: string; articleId: string; paragraph: number; label: string };
type SavedVocabulary = { id: string; articleId: string; articleTitle: string; paragraph: number; word: string; context: string; meaning: string; language: string; savedAt: string };
type StoredState = {
  activeArticleId: string;
  customArticles: ReadingArticle[];
  progress: Record<string, ProgressMark>;
  daySeconds: Record<string, number>;
  readingSessions: ReadingSessionRecord[];
  trackingStartedAt: string;
  sessionTrackingStartedAt: string;
  goalMinutes: number;
  weeklyGoalMinutes: number;
  preset: Preset;
  theme: Theme;
  fontSize: number;
  lineHeight: number;
  readingWidth: number;
  narrationLanguage: string;
  bookmarks: Bookmark[];
  savedVocabulary: SavedVocabulary[];
  translations: Record<string, TranslationEntry>;
  fontFamily: FontFamily;
  letterSpacing: number;
  wordSpacing: number;
  paragraphSpacing: number;
  textAlign: 'left' | 'justify';
  focusMode: 'off' | 'paragraph' | 'sentence' | 'line';
  rulerHeightLines: number;
  highContrast: boolean;
  dyslexicMode: boolean;
  readerIntroSeen: boolean;
  companionLanguage: string;
};
type Sentence = { text: string; paragraph: number };

const STORAGE_KEY = 'clariv.reader.v1';
const DEFAULT_STATE: StoredState = {
  activeArticleId: samples[0].id,
  customArticles: [],
  progress: {},
  daySeconds: {},
  readingSessions: [],
  trackingStartedAt: todayKey(),
  sessionTrackingStartedAt: todayKey(),
  goalMinutes: 10,
  weeklyGoalMinutes: 70,
  preset: 'standard',
  theme: 'paper',
  fontSize: 18,
  lineHeight: 1.8,
  readingWidth: 720,
  narrationLanguage: 'en-IN',
  bookmarks: [],
  savedVocabulary: [],
  translations: {},
  fontFamily: 'sans',
  letterSpacing: 0,
  wordSpacing: 0,
  paragraphSpacing: 23,
  textAlign: 'left',
  focusMode: 'off',
  rulerHeightLines: 3,
  highContrast: false,
  dyslexicMode: false,
  readerIntroSeen: false,
  companionLanguage: 'en-IN',
};

const iconPaths: Record<string, ReactNode> = {
  book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" /><path d="M4 5.5v16M8 7h8M8 11h7" /></>,
  upload: <><path d="M12 16V4m0 0L7 9m5-5 5 5" /><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></>,
  bookmark: <path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-4-6 4z" />,
  settings: <><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" /><path d="m19.4 15 .1.1a1.8 1.8 0 0 1-2.5 2.5l-.2-.1a1.8 1.8 0 0 0-3.1 1.3v.2a1.8 1.8 0 0 1-3.6 0v-.2A1.8 1.8 0 0 0 7 17.5l-.2.1a1.8 1.8 0 0 1-2.5-2.5l.1-.2a1.8 1.8 0 0 0-1.3-3.1h-.2a1.8 1.8 0 0 1 0-3.6h.2A1.8 1.8 0 0 0 4.4 5l-.1-.2a1.8 1.8 0 0 1 2.5-2.5L7 2.4a1.8 1.8 0 0 0 3.1-1.3V1a1.8 1.8 0 0 1 3.6 0v.2A1.8 1.8 0 0 0 16.8 2l.2-.1a1.8 1.8 0 0 1 2.5 2.5l-.1.2a1.8 1.8 0 0 0 1.3 3.1h.2a1.8 1.8 0 0 1 0 3.6h-.2a1.8 1.8 0 0 0-1.3 3.1Z" transform="translate(1 2) scale(.9)" /></>,
  play: <path d="m8 5 11 7-11 7z" fill="currentColor" stroke="none" />,
  pause: <><path d="M8 5h3v14H8zM15 5h3v14h-3z" fill="currentColor" stroke="none" /></>,
  spark: <><path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z" /><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" /></>,
  send: <><path d="m21 3-7.2 18-3.7-7.1L3 10.2 21 3Z" /><path d="M10.1 13.9 21 3" /></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
  volume: <><path d="M4 10v4h4l5 4V6l-5 4z" /><path d="M17 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  chat: <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.8-3.6A7.5 7.5 0 1 1 20 11.5Z" /><path d="M8 11h.01M12 11h.01M16 11h.01" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
  chevron: <path d="m7 10 5 5 5-5" />,
  bookOpen: <><path d="M12 7v14M3 5.5A2.5 2.5 0 0 1 5.5 3H12v18H5.5A2.5 2.5 0 0 0 3 23zM21 5.5A2.5 2.5 0 0 0 18.5 3H12v18h6.5A2.5 2.5 0 0 1 21 23z" transform="translate(0 -2)" /></>,
};

function Icon({ name, size = 18, className = '' }: { name: string; size?: number; className?: string }) {
  return <svg aria-hidden="true" className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{iconPaths[name] ?? iconPaths.spark}</svg>;
}

function loadState(): StoredState {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<StoredState>;
      const daySeconds = parsed.daySeconds ?? {};
      const earliestRecordedDay = Object.keys(daySeconds).sort()[0];
      return {
        ...DEFAULT_STATE,
        ...parsed,
        daySeconds,
        readingSessions: Array.isArray(parsed.readingSessions) ? parsed.readingSessions : [],
        savedVocabulary: Array.isArray(parsed.savedVocabulary) ? parsed.savedVocabulary : [],
        trackingStartedAt: parsed.trackingStartedAt ?? earliestRecordedDay ?? todayKey(),
        sessionTrackingStartedAt: parsed.sessionTrackingStartedAt ?? todayKey(),
        weeklyGoalMinutes: parsed.weeklyGoalMinutes ?? (parsed.goalMinutes ?? DEFAULT_STATE.goalMinutes) * 7,
      } as StoredState;
    }
  } catch {
    // A corrupt local reading state should not block the reader.
  }
  return DEFAULT_STATE;
}

function splitSentences(text: string) {
  const sentences = text.match(/[^.!?।]+[.!?।]+[”’"')\]]*|[^.!?।]+$/g)?.map((part) => part.trim()).filter(Boolean) ?? [text];
  return sentences.flatMap((sentence) => {
    const parts = [];
    let remaining = sentence;
    while (remaining.length > 2200) {
      let splitAt = remaining.lastIndexOf(' ', 2200);
      if (splitAt < 1200) splitAt = 2200;
      parts.push(remaining.slice(0, splitAt).trim());
      remaining = remaining.slice(splitAt).trim();
    }
    if (remaining) parts.push(remaining);
    return parts;
  });
}

function todayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}



import Jerry, { JerryArt, envs } from './Jerry';
import { QrShare, SignStory, PageTools, PhotoUpload, StoryPage, WeekTime, breakWords, streakDays, useSiteTime } from './extras';
import { Account, loadChapter, paginate, track } from './account';

type CatalogBook = { _id: string; title: string; author: string; category: string; year?: string; minutes?: number; section_count?: number };
type LibraryItem = { id: string; title: string; author: string; category: string; minutes: number; date?: string; articleId?: string; bookId?: string };

function libraryCategory(category: string, id = '') {
  if (category === 'Newspaper' || category === 'Newspapers') return 'Newspapers';
  if (category === 'Imported text') return 'My readings';
  if (category === 'My story') return 'Created stories';
  if (category === 'Photo upload') return 'Photo uploads';
  if (id.startsWith('upload-')) return 'My readings';
  return category;
}

function newspaperDate(book: Pick<CatalogBook, '_id' | 'title'>) {
  const iso = book._id.match(/news-(\d{4}-\d{2}-\d{2})/)?.[1] ?? book.title.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  if (!iso) return book.title;
  const date = new Date(`${iso}T12:00:00`);
  const day = date.getDate();
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[day % 10] ?? 'th';
  return `${day}${suffix} ${date.toLocaleDateString(undefined, { month: 'long' })} ${date.getFullYear()}`;
}

function dyslexicWords(node: ReactNode, enabled: boolean): ReactNode {
  if (!enabled) return node;
  if (typeof node === 'string') return breakWords(node);
  if (Array.isArray(node)) return Children.map(node, (child) => dyslexicWords(child, true));
  if (isValidElement<{ children?: ReactNode }>(node) && node.props.children !== undefined) {
    return cloneElement(node, undefined, dyslexicWords(node.props.children, true));
  }
  return node;
}

function accountToken() {
  try { return localStorage.getItem('clariv.token'); } catch { return null; }
}
async function accountVocabularyRequest(path: string, method: 'GET' | 'POST' | 'DELETE', body?: unknown) {
  const token = accountToken();
  if (!token) return null;
  const response = await fetch(`/api/data/me/vocabulary${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!response.ok) throw new Error('Saved vocabulary could not be synced.');
  return response.json().catch(() => null);
}

export default function App() {
  const siteDays = useSiteTime();
  const [toolSlot, setToolSlot] = useState<HTMLDivElement | null>(null);
  const [stored, setStored] = useState<StoredState>(loadState);
  const [catalogBooks, setCatalogBooks] = useState<CatalogBook[]>([]);
  const [catalogError, setCatalogError] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('Fiction');
  const [dictionaryOpen, setDictionaryOpen] = useState(false);
  const [dictionaryTerm, setDictionaryTerm] = useState('');
  const storedRef = useRef(stored);
  storedRef.current = stored;
  const bookmarkCount = useRef<number | null>(null);
  useEffect(() => { const added = stored.bookmarks[stored.bookmarks.length - 1]; if (bookmarkCount.current !== null && stored.bookmarks.length > bookmarkCount.current && added) track('bookmark', { bookId: added.articleId, anchor: String(added.paragraph), passage: added.label }); bookmarkCount.current = stored.bookmarks.length; }, [stored.bookmarks]);
  const trackRef = useRef({ view: '', bookId: '', percent: 0, position: 0 });
  const [apiStatus, setApiStatus] = useState<ApiStatus | null>(null);
  const [apiStatusError, setApiStatusError] = useState('');
  const [activeArticleId, setActiveArticleId] = useState(stored.activeArticleId);
  const [view, setView] = useState<AppView>(() => {
    const destination = window.location.hash.slice(1);
    return ['home', 'library', 'reader', 'explore', 'progress', 'story', 'sign', 'debate'].includes(destination) ? destination as AppView : 'home';
  });
  const [currentParagraph, setCurrentParagraph] = useState(stored.progress[stored.activeArticleId]?.paragraph ?? 0);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [selectionText, setSelectionText] = useState('');
  const [insight, setInsight] = useState<Insight | null>(null);
  const [insightError, setInsightError] = useState('');
  const [thinking, setThinking] = useState(false);
  const [translationResult, setTranslationResult] = useState<PassageTranslation | null>(null);
  const [translationError, setTranslationError] = useState('');
  const [translationBusy, setTranslationBusy] = useState(false);
  const [translationMode, setTranslationMode] = useState<TranslationMode>('original');
  const [translationProgress, setTranslationProgress] = useState<{ done: number; total: number } | null>(null);
  const [translationToolsOpen, setTranslationToolsOpen] = useState(false);
  const [targetLanguage, setTargetLanguage] = useState('hi-IN');
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [chatQuestion, setChatQuestion] = useState('');
  const [chatError, setChatError] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [focusControlsOpen, setFocusControlsOpen] = useState(false);
  const [destinationPanel, setDestinationPanel] = useState<DestinationPanel>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [librarySearch, setLibrarySearch] = useState('');
  const [importError, setImportError] = useState('');
  const [importing, setImporting] = useState(false);
  const progressOpen = view === 'progress';
  const previousView = useRef<AppView>('home');
  const [companionOpen, setCompanionOpen] = useState(false);
  const [focusedSentence, setFocusedSentence] = useState(-1);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  const [recapDismissed, setRecapDismissed] = useState(false);
  const [activeSentence, setActiveSentence] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isGeneratingSpeech, setIsGeneratingSpeech] = useState(false);
  const [speechMode, setSpeechMode] = useState<'sarvam' | 'device' | null>(null);
  const [speechScope, setSpeechScope] = useState<SpeechScope | null>(null);
  const [oneOffSpeechText, setOneOffSpeechText] = useState('');
  const [oneOffSpeechState, setOneOffSpeechState] = useState<OneOffSpeech | null>(null);
  const [speechError, setSpeechError] = useState('');
  const [speechPace, setSpeechPace] = useState(1);
  const [audioUrl, setAudioUrl] = useState('');
  const [audioProgress, setAudioProgress] = useState({ current: 0, duration: 0 });
  const appRoot = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const readingRuler = useRef<HTMLDivElement>(null);
  const articleBody = useRef<HTMLElement>(null);
  const audioElement = useRef<HTMLAudioElement>(null);
  const audioUrlRef = useRef('');
  const speechRequestId = useRef(0);
  const speechController = useRef<AbortController | null>(null);
  const speechCache = useRef(new Map<string, { audio: string; mimeType: string }>());
  const oneOffSpeechRef = useRef<OneOffSpeech | null>(null);
  const shouldContinueSpeech = useRef(false);
  const translationRequestId = useRef(0);
  const translationController = useRef<AbortController | null>(null);
  const translationInFlight = useRef(false);
  const aiActionRequestId = useRef(0);
  const aiActionInFlight = useRef(false);
  const chatRequestId = useRef(0);
  const chatInFlight = useRef(false);

  const activeSentenceRef = useRef(-1);
  const lastPersistedSession = useRef(0);
  const readerSession = useRef<{ sessionId: string; startedAt: string } | null>(null);
  const pendingActivity = useRef<Record<string, Omit<ReadingSessionRecord, 'id' | 'sessionId' | 'startedAt'> & { seconds: number }>>({});
  const readingContext = useRef({ articleId: '', title: '', language: 'en-IN', mode: 'original' as TranslationMode, listened: false });
  const selectionRef = useRef('');

  const articles = useMemo(() => [...samples, ...stored.customArticles], [stored.customArticles]);
  useEffect(() => {
    let cancelled = false;
    void fetch('/api/data/books').then(async (response) => {
      if (!response.ok) throw new Error('The book catalog is unavailable right now.');
      const books = await response.json() as CatalogBook[];
      if (!cancelled) { setCatalogBooks(Array.isArray(books) ? books : []); setCatalogError(''); }
    }).catch((error) => { if (!cancelled) setCatalogError(error instanceof Error ? error.message : 'The book catalog is unavailable right now.'); });
    return () => { cancelled = true; };
  }, []);
  const libraryItems = useMemo<LibraryItem[]>(() => [
    ...catalogBooks.map((book) => {
      const date = book.category === 'Newspaper' ? newspaperDate(book) : undefined;
      return { id: `catalog-${book._id}`, title: date ? `${book.author} · ${date}` : book.title, author: book.author, category: libraryCategory(book.category, book._id), minutes: book.minutes ?? Math.max(1, Math.round((book.section_count ?? 1) * 3)), date, bookId: book._id };
    }),
    ...articles.filter((item) => !item.id.startsWith('db~')).map((item) => ({ id: `article-${item.id}`, title: item.title, author: item.author, category: libraryCategory(item.category, item.id), minutes: item.minutes, articleId: item.id })),
  ], [articles, catalogBooks]);
  const genreOptions = useMemo(() => {
    const preferred = ['Fiction', 'Autobiography', 'Biography', 'Newspapers', 'Short stories', 'Essays', 'Science fiction', 'Philosophy', 'Mind & learning', 'Everyday ideas', 'Created stories', 'My readings', 'Photo uploads'];
    const present = new Set(libraryItems.map((item) => item.category));
    return [...preferred, ...[...present].filter((genre) => !preferred.includes(genre)).sort((a, b) => a.localeCompare(b))];
  }, [libraryItems]);
  const filteredArticles = useMemo(() => {
    const query = librarySearch.trim().toLocaleLowerCase();
    return libraryItems.filter((item) => (query || item.category === selectedGenre) && (!query || `${item.title} ${item.author} ${item.category} ${item.date ?? ''}`.toLocaleLowerCase().includes(query)));
  }, [libraryItems, librarySearch, selectedGenre]);
  const article = articles.find((item) => item.id === activeArticleId) ?? samples[0];
  const paragraphs = article.paragraphs.length ? article.paragraphs : ['This reading has no text yet.'];
  const sentences = useMemo<Sentence[]>(() => article.paragraphs.flatMap((text, paragraph) => splitSentences(text).map((part) => ({ text: part, paragraph }))), [article]);
  const percentRead = Math.round(((currentParagraph + 1) / Math.max(paragraphs.length, 1)) * 100);

  const savedPosition = stored.progress[activeArticleId];
  const translationKey = `${activeArticleId}:${targetLanguage}`;
  const translationEntry = stored.translations[translationKey];
  const translatedCount = translationEntry?.paragraphs.filter(Boolean).length ?? 0;
  const narrationSentences = useMemo<Sentence[]>(() => translationMode === 'original'
    ? sentences
    : (translationEntry?.paragraphs ?? []).flatMap((text, paragraph) => text ? splitSentences(text).map((part) => ({ text: part, paragraph })) : []),
  [sentences, translationEntry, translationMode]);
  const narrationSentenceGroups = useMemo(() => {
    const groups: Array<Array<Sentence & { index: number }>> = Array.from({ length: paragraphs.length }, () => []);
    narrationSentences.forEach((sentence, index) => groups[sentence.paragraph]?.push({ ...sentence, index }));
    return groups;
  }, [narrationSentences, paragraphs.length]);
  const narrationLanguageCode = translationMode === 'original' ? article.language : targetLanguage;
  const narrationLanguageName = translationLanguages.find((language) => language.code === narrationLanguageCode)?.label ?? narrationLanguageCode;
  const showRecap = Boolean(savedPosition && savedPosition.paragraph > 0 && !recapDismissed);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // Keep the reader usable even when browser storage is unavailable or full.
    }
  }, [stored]);

  useEffect(() => {
    let cancelled = false;
    const sync = async () => {
      if (!accountToken()) return;
      try {
        for (const entry of storedRef.current.savedVocabulary) await accountVocabularyRequest('', 'POST', entry);
        const remote = await accountVocabularyRequest('', 'GET') as SavedVocabulary[] | null;
        if (!cancelled && Array.isArray(remote)) setStored((previous) => {
          const merged = new Map(previous.savedVocabulary.map((entry) => [entry.id, entry]));
          for (const entry of remote) if (entry?.id && entry.word) merged.set(entry.id, entry);
          return { ...previous, savedVocabulary: [...merged.values()] };
        });
      } catch { /* The local vocabulary stays available when account sync is offline. */ }
    };
    void sync();
    window.addEventListener('clariv-account-updated', sync);
    return () => { cancelled = true; window.removeEventListener('clariv-account-updated', sync); };
  }, []);

  useEffect(() => {
    const syncDestination = () => {
      const destination = window.location.hash.slice(1);
      setMobileNavOpen(false);
      setSettingsOpen(false);
      setView(['home', 'library', 'reader', 'explore', 'progress', 'story', 'sign', 'debate'].includes(destination) ? destination as AppView : 'home');
    };
    window.addEventListener('popstate', syncDestination);
    return () => window.removeEventListener('popstate', syncDestination);
  }, []);

  useEffect(() => {
    if (window.location.hash === `#${view}`) return;
    window.history.pushState({ clarivDestination: view }, '', `#${view}`);
  }, [view]);

  useEffect(() => {
    let mounted = true;
    getApiStatus().then((status) => { if (mounted) setApiStatus(status); }).catch((error: unknown) => {
      if (mounted) setApiStatusError(error instanceof Error ? error.message : 'AI connection status is unavailable.');
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', updateFullscreen);
    return () => document.removeEventListener('fullscreenchange', updateFullscreen);
  }, []);

  const sourceLanguageName = translationLanguages.find((language) => language.code === article.language)?.label ?? article.language;
  const targetLanguageName = translationLanguages.find((language) => language.code === targetLanguage)?.label ?? targetLanguage;
  const readingLanguage = translationMode === 'original' ? sourceLanguageName : translationMode === 'translated' ? targetLanguageName : `${sourceLanguageName} + ${targetLanguageName}`;
  readingContext.current = { articleId: activeArticleId, title: article.title, language: readingLanguage, mode: translationMode, listened: isPlaying };

  function flushReadingActivity() {
    const activeSession = readerSession.current;
    const entries = Object.entries(pendingActivity.current);
    if (!activeSession || entries.length === 0) return;
    const flushSeconds = entries.reduce((sum, [, entry]) => sum + entry.seconds, 0);
    pendingActivity.current = {};
    lastPersistedSession.current += flushSeconds;
    const previous = storedRef.current;
    const nextDays = { ...previous.daySeconds };
    const nextSessions = [...previous.readingSessions];
    for (const [, entry] of entries) {
      nextDays[entry.date] = (nextDays[entry.date] ?? 0) + entry.seconds;
      const id = `${activeSession.sessionId}:${entry.date}:${entry.articleId}:${entry.mode}:${entry.listened ? 'audio' : 'silent'}`;
      const existingIndex = nextSessions.findIndex((session) => session.id === id);
      if (existingIndex >= 0) nextSessions[existingIndex] = { ...nextSessions[existingIndex], seconds: nextSessions[existingIndex].seconds + entry.seconds };
      else nextSessions.push({ ...entry, id, sessionId: activeSession.sessionId, startedAt: activeSession.startedAt });
    }
    const nextState = { ...previous, daySeconds: nextDays, readingSessions: nextSessions, trackingStartedAt: previous.trackingStartedAt || todayKey() };
    storedRef.current = nextState;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState)); } catch { /* Keep tracking active when browser storage is unavailable. */ }
    setStored(nextState);
  }

  useEffect(() => {
    if (view !== 'reader' || progressOpen) return;
    readerSession.current = { sessionId: `read-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, startedAt: new Date().toISOString() };
    const handlePageHide = () => flushReadingActivity();
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      flushReadingActivity();
      readerSession.current = null;
    };
  }, [view, progressOpen]);

  useEffect(() => {
    if (view !== 'reader' || progressOpen) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setSessionSeconds((seconds) => seconds + 1);
      const context = readingContext.current;
      const date = todayKey();
      const bucketKey = `${date}:${context.articleId}:${context.mode}:${context.listened ? 'audio' : 'silent'}`;
      const existing = pendingActivity.current[bucketKey];
      pendingActivity.current[bucketKey] = existing
        ? { ...existing, seconds: existing.seconds + 1 }
        : { date, seconds: 1, articleId: context.articleId, title: context.title, language: context.language, mode: context.mode, listened: context.listened };
      const pendingSeconds = Object.values(pendingActivity.current).reduce((sum, entry) => sum + entry.seconds, 0);
      if (pendingSeconds >= 15) flushReadingActivity();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [view, progressOpen]);

  useEffect(() => {
    setStored((previous) => ({ ...previous, activeArticleId }));
  }, [activeArticleId]);

  useEffect(() => {
    if (view !== 'reader') return;
    const paragraph = Math.min(Math.max(currentParagraph, 0), Math.max(paragraphs.length - 1, 0));
    const frame = window.requestAnimationFrame(() => {
      if (paragraph > 0) {
        document.getElementById(`paragraph-${activeArticleId}-${paragraph}`)?.scrollIntoView({ behavior: 'instant', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [view, activeArticleId]);

  useEffect(() => {
    if (view !== 'reader') return;
    const node = articleBody.current;
    if (!node || !('IntersectionObserver' in window)) return;
    const handleEntries: IntersectionObserverCallback = (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const index = Number((entry.target as HTMLElement).dataset.paragraph);
        if (!Number.isNaN(index)) {
          setCurrentParagraph(index);
          setStored((previous) => ({ ...previous, progress: { ...previous.progress, [activeArticleId]: { paragraph: index, updatedAt: new Date().toISOString() } } }));
        }
      }
    };
    let observer: IntersectionObserver | null = null;
    const observeWithCurrentViewport = () => {
      observer?.disconnect();
      const height = window.innerHeight;
      const topMargin = Math.round(height * 0.12);
      const bottomMargin = Math.round(height * 0.66);
      observer = new IntersectionObserver(handleEntries, { rootMargin: `-${topMargin}px 0px -${bottomMargin}px 0px`, threshold: 0 });
      node.querySelectorAll('[data-paragraph]').forEach((paragraph) => observer?.observe(paragraph));
    };
    observeWithCurrentViewport();
    window.addEventListener('resize', observeWithCurrentViewport);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', observeWithCurrentViewport);
    };
  }, [activeArticleId, paragraphs.length, view]);

  useEffect(() => {
    if (view !== 'reader' || stored.focusMode !== 'sentence') return;
    if (narrationSentences[focusedSentence]?.paragraph === currentParagraph) return;
    const firstSentence = narrationSentences.findIndex((sentence) => sentence.paragraph === currentParagraph);
    if (firstSentence >= 0) setFocusedSentence(firstSentence);
  }, [currentParagraph, focusedSentence, narrationSentences, stored.focusMode, view]);

  useEffect(() => {
    activeSentenceRef.current = activeSentence;
  }, [activeSentence]);

  useEffect(() => {
    audioUrlRef.current = audioUrl;
    if (!audioElement.current || !audioUrl) return;
    audioElement.current.playbackRate = 1;
    audioElement.current.src = audioUrl;
    audioElement.current.load();
  }, [audioUrl]);

  useEffect(() => {
    if (audioElement.current) audioElement.current.playbackRate = speechMode === 'sarvam' ? 1 : speechPace;
  }, [speechMode, speechPace]);

  useEffect(() => {
    const root = articleBody.current;
    const ruler = readingRuler.current;
    if (!root || !ruler || view !== 'reader' || stored.focusMode !== 'line') {
      if (readingRuler.current) readingRuler.current.hidden = true;
      return;
    }
    const alignRuler = () => {
      const firstInParagraph = narrationSentences.findIndex((sentence) => sentence.paragraph === currentParagraph);
      const sentenceIndex = activeSentence >= 0 ? activeSentence : focusedSentence >= 0 ? focusedSentence : firstInParagraph;
      const target = sentenceIndex >= 0
        ? root.querySelector<HTMLElement>(`[data-narration-sentence="${sentenceIndex}"]`)
        : null;
      const paragraph = root.querySelector<HTMLElement>(`[data-paragraph="${currentParagraph}"]`);
      const anchor = target ?? paragraph;
      if (!anchor) return;
      const rootTop = root.getBoundingClientRect().top;
      const anchorRect = target?.getClientRects()[0] ?? anchor.getBoundingClientRect();
      const lineHeight = stored.fontSize * stored.lineHeight;
      const bandHeight = Math.max(lineHeight, lineHeight * stored.rulerHeightLines);
      ruler.style.height = `${bandHeight}px`;
      ruler.style.top = `${Math.max(0, anchorRect.top - rootTop + Math.min(anchorRect.height / 2, lineHeight / 2) - bandHeight / 2)}px`;
      ruler.hidden = false;
    };
    alignRuler();
    window.addEventListener('resize', alignRuler);
    return () => window.removeEventListener('resize', alignRuler);
  }, [activeSentence, currentParagraph, focusedSentence, narrationSentences, stored.focusMode, stored.fontSize, stored.lineHeight, stored.rulerHeightLines, translationMode, view]);

  useEffect(() => {
    if (view !== 'reader') {
      stopNarration();
      setCompanionOpen(false);
    }
  }, [view]);

  useEffect(() => () => {
    speechRequestId.current += 1;
    speechController.current?.abort();
    speechController.current = null;
    shouldContinueSpeech.current = false;
    audioElement.current?.pause();
    audioElement.current?.removeAttribute('src');
    window.speechSynthesis?.cancel();
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    audioUrlRef.current = '';
  }, []);

  function openProgress() {
    if (view !== 'progress') previousView.current = view;
    setDestinationPanel(null);
    setMobileNavOpen(false);
    setSettingsOpen(false);
    setCompanionOpen(false);
    setView('progress');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function closeProgress() {
    setView(previousView.current === 'progress' ? 'home' : previousView.current);
  }

  const [env, setEnv] = useState(() => { try { return localStorage.getItem('clariv.env2') ?? 'lakeside-calm'; } catch { return 'lakeside-calm'; } });
  useEffect(() => { try { localStorage.setItem('clariv.env2', env); } catch { /* storage blocked */ } }, [env]);
  const shownEnv = stored.theme === 'night' ? 'night-reading' : env;

  const [voicePlan, setVoicePlan] = useState<{ item?: LibraryItem; lang?: string; listen?: boolean; asked?: boolean } | null>(null);
  const modeRef = useRef(translationMode); modeRef.current = translationMode;
  function voiceRead(item: LibraryItem | null, options: { lang?: string; listen?: boolean }) {
    setVoicePlan(null);
    if (!item) { setView('reader'); setVoicePlan(options); return; }
    navigateTo('library'); setSelectedGenre(item.category); setLibrarySearch(item.title);
    window.setTimeout(() => { setLibrarySearch(''); openLibraryItem(item); setVoicePlan({ item, ...options }); }, 800);
  }
  useEffect(() => {
    if (!voicePlan || view !== 'reader') return;
    const { item, lang, listen, asked } = voicePlan;
    if (item && !(item.articleId ? activeArticleId === item.articleId : activeArticleId.startsWith(`db~${item.bookId}~`))) return;
    const timer = window.setTimeout(() => {
      if (lang && lang !== article.language) {
        if (targetLanguage !== lang) { setTargetLanguage(lang); return; }
        if (!translationEntry?.paragraphs[currentParagraph]) {
          if (!asked) { setVoicePlan(apiStatus?.configured ? { ...voicePlan, asked: true } : null); void runTranslation('document'); }
          return;
        }
        if (translationMode !== 'translated') { changeTranslationMode('translated'); return; }
      }
      if (listen && !isPlaying) toggleNarration();
      setVoicePlan(null);
    }, 300);
    return () => window.clearTimeout(timer);
  });

  function navigateTo(destination: Exclude<AppView, 'progress'>) {
    setDestinationPanel(null);
    setMobileNavOpen(false);
    setSettingsOpen(false);
    if (destination !== 'reader') {
      setCompanionOpen(false);
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    setView(destination);
  }

  function openCompanion() {
    setMobileNavOpen(false);
    setDestinationPanel(null);
    setView('reader');
    setCompanionOpen(true);
  }

  function openSettings() {
    setMobileNavOpen(false);
    setSettingsOpen(true);
  }

  function cancelTranslation() {
    translationRequestId.current += 1;
    translationController.current?.abort();
    translationController.current = null;
    const wasInFlight = translationInFlight.current;
    translationInFlight.current = false;
    setTranslationProgress(null);
    setTranslationBusy(false);
    if (wasInFlight) {
      aiActionInFlight.current = false;
      setThinking(false);
    }
  }

  function selectTargetLanguage(languageCode: string) {
    if (languageCode === targetLanguage) return;
    cancelTranslation();
    stopNarration();
    setTargetLanguage(languageCode);
    setTranslationMode('original');
    setFocusedSentence(-1);
    setTranslationResult(null);
    setTranslationError('');
  }

  function openArticle(id: string) {
    stopNarration();
    cancelTranslation();
    aiActionRequestId.current += 1;
    aiActionInFlight.current = false;
    chatRequestId.current += 1;
    chatInFlight.current = false;
    setThinking(false);
    setChatLoading(false);
    setTranslationProgress(null);
    const progress = stored.progress[id];
    setActiveArticleId(id);
    setView('reader');
    setCurrentParagraph(progress?.paragraph ?? 0);
    setRecapDismissed(false);
    setDestinationPanel(null);
    setMobileNavOpen(false);
    setTranslationMode('original');
    setTranslationResult(null);
    setFocusControlsOpen(false);
    setFocusedSentence(-1);
    setSelectionText('');
    selectionRef.current = '';
    window.getSelection()?.removeAllRanges();
    setInsight(null);
    setTranslationResult(null);
    setChat([]);
    setCompanionOpen(false);
  }

  function captureSelection() {
    const selected = window.getSelection()?.toString().trim() ?? '';
    selectionRef.current = selected;
    if (translationResult && selected !== translationResult.original) {
      if (speechScope === 'translation') stopNarration();
      setTranslationResult(null);
    }
    setSelectionText(selected.length > 1 ? selected : '');
  }

  function textForAction() {
    const selected = selectionRef.current || selectionText;
    return selected || paragraphs[currentParagraph] || paragraphs[0];
  }

  async function runUnderstand(action: 'explain' | 'simplify' | 'vocabulary' | 'summarize' | 'define', term = '') {
    if (aiActionInFlight.current) return;
    const source = action === 'define' ? term.trim() : textForAction();
    if (!source.trim()) return;
    const selectedTerm = action === 'define' ? source : selectionRef.current || selectionText;
    const readingContext = paragraphs[currentParagraph] || paragraphs[0] || source;
    const requestText = action === 'vocabulary'
      ? selectedTerm
        ? `Selected word or phrase: “${selectedTerm}”\n\nSurrounding reading context: “${readingContext}”`
        : `No word was selected. Identify one potentially unfamiliar word from this passage and explain it in context:\n\n${source}`
      : action === 'define' ? `Give a concise dictionary definition for the word or phrase “${source}”. Include part of speech and one short plain-language example. Keep the definition general, and use the reading context only to choose the relevant sense.\n\nReading context: “${readingContext}”` : source;
    setInsight(null);
    setInsightError('');
    setThinking(true);
    setCompanionOpen(true);
    if (!apiStatus?.configured) {
      setThinking(false);
      setInsightError(apiStatusError || 'Sample mode · Connect an API key in .env to use live explanations. The sample passage stays available.');
      return;
    }
    aiActionInFlight.current = true;
    const requestId = ++aiActionRequestId.current;
    try {
      const result = await understand(requestText, action, stored.companionLanguage);
      if (requestId === aiActionRequestId.current) setInsight({ action, source: action === 'vocabulary' || action === 'define' ? selectedTerm || source : source, context: action === 'vocabulary' || action === 'define' ? readingContext : source, answer: result.answer });
    } catch (error) {
      if (requestId === aiActionRequestId.current) setInsightError(error instanceof Error ? error.message : 'Clariv could not reach the language service.');
    } finally {
      if (requestId === aiActionRequestId.current) {
        aiActionInFlight.current = false;
        setThinking(false);
      }
    }
  }

  async function runExample() {
    if (aiActionInFlight.current) return;
    const source = textForAction();
    if (!source.trim()) return;
    setInsight(null);
    setInsightError('');
    setThinking(true);
    setCompanionOpen(true);
    if (!apiStatus?.configured) {
      setThinking(false);
      setInsightError(apiStatusError || 'Sample mode · Connect an API key in .env to request an example.');
      return;
    }
    aiActionInFlight.current = true;
    const requestId = ++aiActionRequestId.current;
    const nearby = paragraphs.slice(Math.max(0, currentParagraph - 1), Math.min(paragraphs.length, currentParagraph + 2)).join('\n\n');
    try {
      const result = await askCompanion(`${article.title}\n\nSelected passage:\n${source}\n\nNearby reading context:\n${nearby}`, 'Give one short, concrete example that makes the selected passage easier to understand. Stay grounded in the passage, avoid adding unsupported facts, and use simple language.', [], stored.companionLanguage);
      if (requestId === aiActionRequestId.current) setInsight({ action: 'example', source, context: source, answer: result.answer });
    } catch (error) {
      if (requestId === aiActionRequestId.current) setInsightError(error instanceof Error ? error.message : 'Clariv could not reach the language service.');
    } finally {
      if (requestId === aiActionRequestId.current) {
        aiActionInFlight.current = false;
        setThinking(false);
      }
    }
  }

  async function runTranslation(scope: 'passage' | 'document' = 'passage') {
    if (aiActionInFlight.current || translationInFlight.current) return;
    setTranslationError('');
    setTranslationResult(null);
    if (speechScope === 'translation') stopNarration();
    if (!apiStatus?.configured) {
      setTranslationError(apiStatusError || 'Sample mode · Add an API key to enable translation. Your original passage remains unchanged.');
      setTranslationToolsOpen(true);
      return;
    }

    const targetCode = targetLanguage;
    const targetLabel = translationLanguages.find((language) => language.code === targetCode)?.label ?? targetCode;
    const originalLanguageCode = article.language;
    const originalLanguage = translationLanguages.find((language) => language.code === originalLanguageCode)?.label ?? originalLanguageCode;
    const sourceArticleId = activeArticleId;
    const sourceParagraphs = [...paragraphs];
    const requestId = ++translationRequestId.current;
    const controller = new AbortController();
    translationController.current = controller;
    translationInFlight.current = true;
    aiActionInFlight.current = true;
    setTranslationBusy(true);

    if (scope === 'passage') {
      const original = textForAction();
      setCompanionOpen(true);
      setThinking(true);
      setTranslationBusy(true);
      try {
        const result = await translate(original, targetCode, controller.signal);
        if (requestId === translationRequestId.current) {
          setTranslationResult({
            original,
            originalLanguage,
            originalLanguageCode,
            translatedText: result.translatedText,
            targetLanguage: targetLabel,
            targetLanguageCode: result.targetLanguageCode,
            sourceLanguageCode: result.sourceLanguage,
            status: 'complete',
          });
        }
      } catch (error) {
        if (requestId === translationRequestId.current && !controller.signal.aborted) {
          setTranslationError(error instanceof Error ? error.message : 'Translation could not be completed.');
        }
      } finally {
        if (requestId === translationRequestId.current) {
          translationController.current = null;
          translationInFlight.current = false;
          aiActionInFlight.current = false;
          setTranslationBusy(false);
          setThinking(false);
        }
      }
      return;
    }

    const key = `${sourceArticleId}:${targetCode}`;
    const existing = stored.translations[key];
    const output = existing?.paragraphs.length === sourceParagraphs.length
      ? [...existing.paragraphs]
      : Array<string | null>(sourceParagraphs.length).fill(null);
    const initialDone = output.filter(Boolean).length;
    setTranslationProgress({ done: initialDone, total: sourceParagraphs.length });
    setTranslationToolsOpen(true);
    setStored((previous) => ({ ...previous, translations: { ...previous.translations, [key]: { targetLanguage: targetCode, paragraphs: [...output], status: initialDone === sourceParagraphs.length ? 'complete' : 'partial' } } }));

    let done = initialDone;
    try {
      for (let index = 0; index < sourceParagraphs.length; index += 1) {
        if (requestId !== translationRequestId.current) return;
        if (output[index]) continue;
        const result = await translate(sourceParagraphs[index], targetCode, controller.signal);
        if (requestId !== translationRequestId.current) return;
        output[index] = result.translatedText;
        done += 1;
        setStored((previous) => ({ ...previous, translations: { ...previous.translations, [key]: { targetLanguage: targetCode, paragraphs: [...output], status: done === sourceParagraphs.length ? 'complete' : 'partial' } } }));
        setTranslationProgress({ done, total: sourceParagraphs.length });
      }
      if (requestId === translationRequestId.current) {
        setStored((previous) => ({ ...previous, translations: { ...previous.translations, [key]: { targetLanguage: targetCode, paragraphs: [...output], status: 'complete' } } }));
        if (modeRef.current !== 'translated') changeTranslationMode('translated');
      }
    } catch (error) {
      if (requestId === translationRequestId.current && !controller.signal.aborted) {
        setStored((previous) => ({ ...previous, translations: { ...previous.translations, [key]: { targetLanguage: targetCode, paragraphs: [...output], status: 'partial' } } }));
        changeTranslationMode(done ? 'parallel' : 'original');
        setTranslationError(`${done} of ${sourceParagraphs.length} paragraphs translated. ${error instanceof Error ? error.message : 'Translation paused.'} Retry to continue; completed paragraphs are kept.`);
      }
    } finally {
      if (requestId === translationRequestId.current) {
        translationController.current = null;
        translationInFlight.current = false;
        setTranslationProgress(null);
        setTranslationBusy(false);
        aiActionInFlight.current = false;
      }
    }
  }

  function changeTranslationMode(mode: TranslationMode) {
    if (mode === translationMode) return;
    const changesNarrationLanguage = (mode === 'original') !== (translationMode === 'original');
    if (changesNarrationLanguage) {
      stopNarration();
      setFocusedSentence(-1);
    }
    const anchor = document.getElementById(`paragraph-${activeArticleId}-${currentParagraph}`);
    const previousTop = anchor?.getBoundingClientRect().top;
    setTranslationMode(mode);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const currentAnchor = document.getElementById(`paragraph-${activeArticleId}-${currentParagraph}`);
        if (currentAnchor && previousTop !== undefined) window.scrollBy({ top: currentAnchor.getBoundingClientRect().top - previousTop, behavior: 'instant' });
      });
    });
  }

  async function toggleFullscreen() {
    setFullscreenError('');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (appRoot.current?.requestFullscreen) await appRoot.current.requestFullscreen();
      else setFullscreenError('Full-screen reading is not available in this browser.');
    } catch {
      setFullscreenError('Full-screen reading is not available in this browser.');
    }
  }

  async function sendQuestion(question = chatQuestion) {
    const prompt = question.trim();
    if (!prompt || chatInFlight.current) return;
    chatInFlight.current = true;
    const requestId = ++chatRequestId.current;
    setChatError('');
    setChatQuestion('');
    setCompanionOpen(true);
    const previousChat = chat;
    setChat((messages) => [...messages, { role: 'user', content: prompt }]);
    if (!apiStatus?.configured) {
      setChatError(apiStatusError || 'Sample mode · Add an API key in .env to ask the live reading companion.');
      chatInFlight.current = false;
      return;
    }
    setChatLoading(true);
    try {
      const fullText = paragraphs.join('\n\n');
      const nearbyText = paragraphs.slice(Math.max(0, currentParagraph - 1), Math.min(paragraphs.length, currentParagraph + 2)).join('\n\n');
      const context = `${article.title}\n\n${fullText.length <= 8000 ? fullText : nearbyText}`;
      const result = await askCompanion(context, prompt, previousChat, stored.companionLanguage);
      if (requestId === chatRequestId.current) setChat((messages) => [...messages, { role: 'assistant', content: result.answer }]);
    } catch (error) {
      if (requestId === chatRequestId.current) setChatError(error instanceof Error ? error.message : 'Clariv could not reach the language service.');
    } finally {
      if (requestId === chatRequestId.current) {
        chatInFlight.current = false;
        setChatLoading(false);
      }
    }
  }

  function bytesFromBase64(value: string) {
    const binary = window.atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function deviceVoiceFor(language: string) {
    const voices = window.speechSynthesis?.getVoices() ?? [];
    const normalizedLanguage = language.toLocaleLowerCase();
    const baseLanguage = normalizedLanguage.split('-')[0];
    return voices.find((voice) => voice.lang.toLocaleLowerCase() === normalizedLanguage)
      ?? voices.find((voice) => voice.lang.toLocaleLowerCase().split('-')[0] === baseLanguage);
  }

  function releaseAudioSource() {
    audioElement.current?.pause();
    audioElement.current?.removeAttribute('src');
    audioElement.current?.load();
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    audioUrlRef.current = '';
    setAudioUrl('');
    setAudioProgress({ current: 0, duration: 0 });
  }

  async function getCachedSpeech(text: string, language: string, signal: AbortSignal, pace = speechPace) {
    const cacheKey = `${language}:${pace}:${text}`;
    let result = speechCache.current.get(cacheKey);
    if (result) {
      speechCache.current.delete(cacheKey);
      speechCache.current.set(cacheKey, result);
      return result;
    }
    const generated = await narrate(text, language, pace, signal);
    result = { audio: generated.audio, mimeType: generated.mimeType };
    speechCache.current.set(cacheKey, result);
    while (speechCache.current.size > 12) {
      const oldestKey = speechCache.current.keys().next().value;
      if (oldestKey === undefined) break;
      speechCache.current.delete(oldestKey);
    }
    return result;
  }

  function attachAudio(result: { audio: string; mimeType: string }) {
    const url = URL.createObjectURL(new Blob([bytesFromBase64(result.audio)], { type: result.mimeType }));
    const previousUrl = audioUrlRef.current;
    audioUrlRef.current = url;
    if (previousUrl) URL.revokeObjectURL(previousUrl);
    setAudioUrl(url);
  }

  const requestSarvamSentence = useCallback(async (index: number, pace = speechPace) => {
    const sentence = narrationSentences[index];
    if (!sentence) return;
    speechController.current?.abort();
    shouldContinueSpeech.current = false;
    releaseAudioSource();
    oneOffSpeechRef.current = null;
    setOneOffSpeechState(null);
    const controller = new AbortController();
    speechController.current = controller;
    const requestId = ++speechRequestId.current;
    shouldContinueSpeech.current = true;
    setSpeechError('');
    setSpeechMode('sarvam');
    setSpeechScope('reading');
    setOneOffSpeechText('');
    setActiveSentence(index);
    activeSentenceRef.current = index;
    setFocusedSentence(index);
    setCurrentParagraph(sentence.paragraph);
    setIsPlaying(false);
    setIsGeneratingSpeech(true);
    setAudioProgress({ current: 0, duration: 0 });
    window.requestAnimationFrame(() => document.querySelector(`[data-narration-sentence="${index}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    const language = narrationLanguageCode;
    try {
      const result = await getCachedSpeech(sentence.text, language, controller.signal, pace);
      if (requestId !== speechRequestId.current || !shouldContinueSpeech.current) return;
      attachAudio(result);
    } catch (error) {
      if (requestId !== speechRequestId.current || controller.signal.aborted) return;
      setIsPlaying(false);
      shouldContinueSpeech.current = false;
      setSpeechError(error instanceof Error ? error.message : 'Narration failed.');
    } finally {
      if (requestId === speechRequestId.current) {
        if (speechController.current === controller) speechController.current = null;
        setIsGeneratingSpeech(false);
      }
    }
  }, [narrationLanguageCode, narrationSentences, speechPace]);

  const speakOnDevice = useCallback((index: number, pace = speechPace) => {
    const sentence = narrationSentences[index];
    if (!sentence || !('speechSynthesis' in window)) {
      setSpeechError('This browser does not provide device narration. Try a browser with speech support.');
      return;
    }
    speechController.current?.abort();
    speechController.current = null;
    shouldContinueSpeech.current = false;
    releaseAudioSource();
    oneOffSpeechRef.current = null;
    setOneOffSpeechState(null);
    speechRequestId.current += 1;
    shouldContinueSpeech.current = true;
    setSpeechError('');
    setSpeechMode('device');
    setSpeechScope('reading');
    setOneOffSpeechText('');
    setActiveSentence(index);
    activeSentenceRef.current = index;
    setFocusedSentence(index);
    setCurrentParagraph(sentence.paragraph);
    setIsGeneratingSpeech(false);
    window.requestAnimationFrame(() => document.querySelector(`[data-narration-sentence="${index}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    const voice = deviceVoiceFor(narrationLanguageCode);
    if (!voice) {
      shouldContinueSpeech.current = false;
      setSpeechMode(null);
      setSpeechScope(null);
      setIsPlaying(false);
      setSpeechError(`This device has no ${narrationLanguageCode} voice. Connect live narration or choose a device with a compatible voice.`);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(sentence.text);
    utterance.lang = narrationLanguageCode;
    utterance.voice = voice;
    utterance.rate = pace;
    utterance.onend = () => {
      if (!shouldContinueSpeech.current) return;
      const next = activeSentenceRef.current + 1;
      if (next < narrationSentences.length) speakOnDevice(next);
      else {
        setActiveSentence(-1);
        activeSentenceRef.current = -1;
        setIsPlaying(false);
        shouldContinueSpeech.current = false;
        setSpeechMode(null);
        setSpeechScope(null);
      }
    };
    utterance.onerror = () => {
      shouldContinueSpeech.current = false;
      setIsPlaying(false);
      setSpeechMode(null);
      setSpeechScope(null);
      setSpeechError('Device narration stopped unexpectedly. You can try again.');
    };

    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setIsPlaying(true);
  }, [narrationLanguageCode, narrationSentences, speechPace]);

  async function requestOneOffSpeechSegment(index: number, pace = speechPace) {
    const current = oneOffSpeechRef.current;
    if (!current || index < 0 || index >= current.segments.length) return;
    const job = { ...current, index };
    oneOffSpeechRef.current = job;
    setOneOffSpeechState(job);
    speechController.current?.abort();
    releaseAudioSource();
    const controller = new AbortController();
    speechController.current = controller;
    const requestId = ++speechRequestId.current;
    shouldContinueSpeech.current = true;
    setSpeechError('');
    setSpeechMode('sarvam');
    setSpeechScope(job.scope);
    setActiveSentence(-1);
    activeSentenceRef.current = -1;
    setIsPlaying(false);
    setIsGeneratingSpeech(true);
    try {
      const result = await getCachedSpeech(job.segments[index], job.language, controller.signal, pace);
      if (requestId !== speechRequestId.current || !shouldContinueSpeech.current || oneOffSpeechRef.current?.language !== job.language) return;
      attachAudio(result);
    } catch (error) {
      if (requestId !== speechRequestId.current || controller.signal.aborted) return;
      shouldContinueSpeech.current = false;
      setIsPlaying(false);
      setSpeechMode(null);
      setSpeechScope(null);
      setSpeechError(error instanceof Error ? error.message : 'Clariv could not narrate this passage.');
    } finally {
      if (requestId === speechRequestId.current) {
        if (speechController.current === controller) speechController.current = null;
        setIsGeneratingSpeech(false);
      }
    }
  }

  function finishOneOffSpeech() {
    shouldContinueSpeech.current = false;
    releaseAudioSource();
    setIsPlaying(false);
    setIsGeneratingSpeech(false);
    setSpeechMode(null);
    setSpeechScope(null);
    setActiveSentence(-1);
    activeSentenceRef.current = -1;
    setOneOffSpeechText('');
    setOneOffSpeechState(null);
    oneOffSpeechRef.current = null;
  }

  function startDeviceOneOff(job: OneOffSpeech, pace = speechPace) {
    if (!('speechSynthesis' in window)) {
      setSpeechError('This browser does not provide device narration. Try a browser with speech support.');
      return;
    }
    speechController.current?.abort();
    speechController.current = null;
    releaseAudioSource();
    window.speechSynthesis.cancel();
    const requestId = ++speechRequestId.current;
    oneOffSpeechRef.current = job;
    setOneOffSpeechState(job);
    shouldContinueSpeech.current = true;
    setSpeechError('');
    setSpeechMode('device');
    setSpeechScope(job.scope);
    setIsGeneratingSpeech(false);
    setIsPlaying(true);
    const voice = deviceVoiceFor(job.language);
    if (!voice) {
      shouldContinueSpeech.current = false;
      setSpeechMode(null);
      setSpeechScope(null);
      setIsPlaying(false);
      setSpeechError(`This device has no ${job.language} voice. Connect live narration or choose a device with a compatible voice.`);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(job.segments[job.index]);
    utterance.lang = job.language;
    utterance.voice = voice;
    utterance.rate = pace;
    utterance.onend = () => {
      if (requestId !== speechRequestId.current || !shouldContinueSpeech.current) return;
      const next = job.index + 1;
      if (next < job.segments.length) startDeviceOneOff({ ...job, index: next }, pace);
      else finishOneOffSpeech();
    };
    utterance.onerror = () => {
      if (requestId !== speechRequestId.current) return;
      shouldContinueSpeech.current = false;
      setSpeechMode(null);
      setSpeechScope(null);
      setIsPlaying(false);
      setSpeechError('Device narration stopped unexpectedly. You can try again.');
    };
    window.speechSynthesis.speak(utterance);
  }

  function startOneOffAt(index: number, useDevice = speechMode === 'device') {
    const current = oneOffSpeechRef.current;
    if (!current || index < 0 || index >= current.segments.length) return;
    const job = { ...current, index };
    if (useDevice) startDeviceOneOff(job);
    else void requestOneOffSpeechSegment(index);
  }

  function handleAudioEnded() {
    if (!shouldContinueSpeech.current || speechMode !== 'sarvam') return;
    if (speechScope !== 'reading') {
      const job = oneOffSpeechRef.current;
      const next = (job?.index ?? -1) + 1;
      if (job && next < job.segments.length) void requestOneOffSpeechSegment(next);
      else finishOneOffSpeech();
      return;
    }
    const next = activeSentenceRef.current + 1;
    if (next < narrationSentences.length) void requestSarvamSentence(next);
    else {
      releaseAudioSource();
      setActiveSentence(-1);
      activeSentenceRef.current = -1;
      setIsPlaying(false);
      shouldContinueSpeech.current = false;
      setSpeechMode(null);
      setSpeechScope(null);
    }
  }

  function toggleNarration() {
    if (isGeneratingSpeech) {
      stopNarration();
      return;
    }
    if (isPlaying) {
      if (speechMode === 'device') window.speechSynthesis.pause();
      else audioElement.current?.pause();
      setIsPlaying(false);
      return;
    }
    if (speechMode === 'device' && window.speechSynthesis.paused) {
      shouldContinueSpeech.current = true;
      window.speechSynthesis.resume();
      setIsPlaying(true);
      return;
    }
    if (speechMode === 'sarvam' && audioUrlRef.current && audioElement.current && !audioElement.current.ended) {
      shouldContinueSpeech.current = true;
      void audioElement.current.play().then(() => {
        if (shouldContinueSpeech.current) setIsPlaying(true);
      }).catch(() => {
        if (!shouldContinueSpeech.current) return;
        setIsPlaying(false);
        setSpeechError('Audio could not resume. Try device narration instead.');
      });
      return;
    }
    const startAt = activeSentence >= 0
      ? activeSentence
      : narrationSentences.findIndex((sentence) => sentence.paragraph === currentParagraph);
    if (startAt < 0) {
      setSpeechError(`The ${narrationLanguageName} version of this section is not ready to narrate yet.`);
      return;
    }
    if (apiStatus?.configured) void requestSarvamSentence(startAt);
    else speakOnDevice(startAt);
  }

  function stopNarration() {
    shouldContinueSpeech.current = false;
    speechRequestId.current += 1;
    speechController.current?.abort();
    speechController.current = null;
    releaseAudioSource();
    window.speechSynthesis?.cancel();
    setIsPlaying(false);
    setIsGeneratingSpeech(false);
    setActiveSentence(-1);
    activeSentenceRef.current = -1;
    setSpeechMode(null);
    setSpeechScope(null);
    setOneOffSpeechText('');
    setOneOffSpeechState(null);
    oneOffSpeechRef.current = null;
    setSpeechError('');
  }

  function listenToSelection() {
    if (isPlaying || isGeneratingSpeech || speechMode !== null) {
      toggleNarration();
      return;
    }
    const selected = (selectionRef.current || selectionText).trim().toLocaleLowerCase();
    const sentenceIndex = selected
      ? narrationSentences.findIndex((sentence) => sentence.paragraph === currentParagraph && sentence.text.toLocaleLowerCase().includes(selected))
      : -1;
    const firstCurrentSentence = narrationSentences.findIndex((sentence) => sentence.paragraph === currentParagraph);
    const startAt = sentenceIndex >= 0
      ? sentenceIndex
      : narrationSentences[activeSentence]?.paragraph === currentParagraph
        ? activeSentence
        : stored.focusMode !== 'off' && narrationSentences[focusedSentence]?.paragraph === currentParagraph
          ? focusedSentence
          : firstCurrentSentence;
    if (startAt < 0) {
      setSpeechError(`The ${narrationLanguageName} version of this section is not ready to narrate yet.`);
      return;
    }
    if (apiStatus?.configured) void requestSarvamSentence(startAt);
    else speakOnDevice(startAt);
  }

  function speakOneOff(text: string, scope: Exclude<SpeechScope, 'reading'>, language = narrationLanguageCode, forceDevice = false) {
    const cleanText = text.trim();
    const segments = splitSentences(cleanText);
    if (!segments.length || !cleanText) return;
    stopNarration();
    setOneOffSpeechText(cleanText);
    setSpeechError('');
    const job: OneOffSpeech = { segments, index: 0, language, scope };
    oneOffSpeechRef.current = job;
    setOneOffSpeechState(job);
    if (forceDevice || !apiStatus?.configured) startDeviceOneOff(job);
    else void requestOneOffSpeechSegment(0);
  }

  function listenToPassageTranslation() {
    if (!translationResult) return;
    const activeTranslation = speechScope === 'translation' && oneOffSpeechText === translationResult.translatedText && oneOffSpeechState?.language === translationResult.targetLanguageCode;
    if (activeTranslation && speechMode !== null) {
      toggleNarration();
      return;
    }
    speakOneOff(translationResult.translatedText, 'translation', translationResult.targetLanguageCode);
  }

  function closePassageTranslation() {
    if (speechScope === 'translation') stopNarration();
    setTranslationResult(null);
  }

  function useDeviceVoiceFallback() {
    const job = oneOffSpeechRef.current;
    if (job) speakOneOff(oneOffSpeechText, job.scope, job.language, true);
    else if (activeSentence >= 0) speakOnDevice(activeSentence);
  }

  function stepOneOffSegment(direction: -1 | 1) {
    const job = oneOffSpeechRef.current;
    if (!job) return;
    const next = Math.min(Math.max(job.index + direction, 0), job.segments.length - 1);
    if (next !== job.index) startOneOffAt(next);
  }

  function changeSpeechPace(pace: number) {
    setSpeechPace(pace);
    if (speechMode === 'sarvam') {
      if (speechScope === 'reading' && activeSentence >= 0) void requestSarvamSentence(activeSentence, pace);
      else if (oneOffSpeechRef.current) void requestOneOffSpeechSegment(oneOffSpeechRef.current.index, pace);
    } else if (speechMode === 'device') {
      if (speechScope === 'reading' && activeSentence >= 0) speakOnDevice(activeSentence, pace);
      else if (oneOffSpeechRef.current) startDeviceOneOff(oneOffSpeechRef.current, pace);
    }
  }

  function focusedSentenceIndex() {
    if (!narrationSentences.length) return -1;
    if (focusedSentence >= 0 && narrationSentences[focusedSentence]?.paragraph === currentParagraph) return focusedSentence;
    const firstInParagraph = narrationSentences.findIndex((sentence) => sentence.paragraph === currentParagraph);
    return firstInParagraph >= 0 ? firstInParagraph : 0;
  }

  function focusSentenceAt(index: number) {
    if (!narrationSentences.length) return;
    const safeIndex = Math.min(Math.max(index, 0), narrationSentences.length - 1);
    setFocusedSentence(safeIndex);
    setCurrentParagraph(narrationSentences[safeIndex].paragraph);
    window.requestAnimationFrame(() => document.querySelector(`[data-narration-sentence="${safeIndex}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  }

  function stepSentence(direction: -1 | 1) {
    const current = narrationSentences[activeSentence]?.paragraph === currentParagraph ? activeSentence : focusedSentenceIndex();
    if (current < 0) return;
    const next = Math.min(Math.max(current + direction, 0), narrationSentences.length - 1);
    const continueNarrating = speechScope === 'reading' && speechMode !== null;
    if (speechScope && speechScope !== 'reading') stopNarration();
    focusSentenceAt(next);
    if (continueNarrating) {
      if (speechMode === 'device' || !apiStatus?.configured) speakOnDevice(next);
      else void requestSarvamSentence(next);
    }
  }

  function repeatCurrentSentence() {
    if (speechScope && speechScope !== 'reading' && oneOffSpeechRef.current) {
      startOneOffAt(oneOffSpeechRef.current.index);
      return;
    }
    const current = narrationSentences[activeSentence]?.paragraph === currentParagraph ? activeSentence : focusedSentenceIndex();
    if (current < 0) return;
    focusSentenceAt(current);
    if (speechMode === 'device' || !apiStatus?.configured) speakOnDevice(current);
    else void requestSarvamSentence(current);
  }

  function stepParagraph(direction: -1 | 1) {
    const next = Math.min(Math.max(currentParagraph + direction, 0), paragraphs.length - 1);
    setCurrentParagraph(next);
    const firstSentence = narrationSentences.findIndex((sentence) => sentence.paragraph === next);
    if (stored.focusMode === 'sentence' && firstSentence >= 0) setFocusedSentence(firstSentence);
    window.requestAnimationFrame(() => document.getElementById(`paragraph-${activeArticleId}-${next}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }

  function setFocusMode(mode: StoredState['focusMode']) {
    updateReadingPreference('focusMode', mode);
    if (mode === 'sentence') {
      const firstInParagraph = narrationSentences.findIndex((sentence) => sentence.paragraph === currentParagraph);
      if (firstInParagraph >= 0 && narrationSentences[focusedSentence]?.paragraph !== currentParagraph) setFocusedSentence(firstInParagraph);
    }
  }

  function addBookmark() {
    const id = `${activeArticleId}-${currentParagraph}`;
    const existing = stored.bookmarks.some((bookmark) => bookmark.id === id);
    setStored((previous) => ({
      ...previous,
      bookmarks: existing
        ? previous.bookmarks.filter((bookmark) => bookmark.id !== id)
        : [...previous.bookmarks, { id, articleId: activeArticleId, paragraph: currentParagraph, label: article.paragraphs[currentParagraph]?.slice(0, 52) ?? article.title }],
    }));
  }

  function jumpToParagraph(articleId: string, index: number) {
    if (articleId !== activeArticleId || view !== 'reader') openArticle(articleId);
    window.setTimeout(() => document.getElementById(`paragraph-${articleId}-${index}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
  }

  async function importText(event: FormEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setImportError('');
    if (!file.name.toLocaleLowerCase().endsWith('.txt') && file.type !== 'text/plain') {
      setImportError('Choose a plain-text .txt file.');
      input.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setImportError('This file is larger than the 2 MB limit for local reading files.');
      input.value = '';
      return;
    }

    setImporting(true);
    try {
      const contents = (await file.text()).replace(/\r\n?/g, '\n').trim();
      const paragraphs = contents.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
      if (!paragraphs.length) throw new Error('The file is empty or contains no readable text.');
      const title = file.name.replace(/\.txt$/i, '').replace(/[-_]/g, ' ').trim() || 'Imported reading';
      const newArticle: ReadingArticle = {
        id: `upload-${Date.now()}`,
        title,
        author: 'Your library',
        category: 'Imported text',
        minutes: Math.max(1, Math.ceil(contents.split(/\s+/).length / 220)),
        language: stored.narrationLanguage,
        paragraphs,
      };
      setStored((previous) => ({ ...previous, customArticles: [...previous.customArticles, newArticle] }));
      openArticle(newArticle.id);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'The text file could not be opened. Try another .txt file.');
    } finally {
      setImporting(false);
      input.value = '';
    }
  }

  function saveVocabulary() {
    if (!insight || !['vocabulary', 'define'].includes(insight.action)) return;
    const selected = (selectionRef.current || selectionText || (insight.action === 'define' ? dictionaryTerm : '')).trim();
    if (!selected) return;
    const word = selected;
    const id = `${activeArticleId}:${currentParagraph}:${word.toLocaleLowerCase()}`;
    const entry: SavedVocabulary = { id, articleId: activeArticleId, articleTitle: article.title, paragraph: currentParagraph, word, context: insight.context || insight.source, meaning: insight.answer, language: stored.companionLanguage, savedAt: new Date().toISOString() };
    setStored((previous) => previous.savedVocabulary.some((saved) => saved.id === id) ? previous : { ...previous, savedVocabulary: [...previous.savedVocabulary, entry] });
    void accountVocabularyRequest('', 'POST', entry).catch(() => {});
  }

  function removeVocabulary(id: string) {
    setStored((previous) => ({ ...previous, savedVocabulary: previous.savedVocabulary.filter((entry) => entry.id !== id) }));
    void accountVocabularyRequest(`/${encodeURIComponent(id)}`, 'DELETE').catch(() => {});
  }

  function updateReadingPreference<K extends keyof Omit<StoredState, 'preset'>>(key: K, value: StoredState[K]) {
    setStored((previous) => ({ ...previous, [key]: value, preset: 'custom' } as StoredState));
  }

  function setPreset(preset: Exclude<Preset, 'custom'>) {
    setStored((previous) => {
      const presets: Record<Exclude<Preset, 'custom'>, Pick<StoredState, 'fontSize' | 'lineHeight' | 'fontFamily' | 'letterSpacing' | 'wordSpacing' | 'paragraphSpacing' | 'focusMode' | 'highContrast'>> = {
        standard: { fontSize: 18, lineHeight: 1.8, fontFamily: 'sans', letterSpacing: 0, wordSpacing: 0, paragraphSpacing: 23, focusMode: 'off', highContrast: false },
        focus: { fontSize: 20, lineHeight: 2, fontFamily: 'serif', letterSpacing: 0.01, wordSpacing: 0.03, paragraphSpacing: 26, focusMode: 'paragraph', highContrast: false },
        comfortable: { fontSize: 20, lineHeight: 1.9, fontFamily: 'sans', letterSpacing: 0.01, wordSpacing: 0.02, paragraphSpacing: 28, focusMode: 'off', highContrast: false },
        spacious: { fontSize: 21, lineHeight: 2.05, fontFamily: 'sans', letterSpacing: 0.025, wordSpacing: 0.05, paragraphSpacing: 36, focusMode: 'off', highContrast: false },
        dyslexia: { fontSize: 20, lineHeight: 2, fontFamily: 'dyslexia', letterSpacing: 0.025, wordSpacing: 0.12, paragraphSpacing: 30, focusMode: 'off', highContrast: false },
        'high-contrast': { fontSize: 19, lineHeight: 1.9, fontFamily: 'sans', letterSpacing: 0, wordSpacing: 0, paragraphSpacing: 25, focusMode: 'off', highContrast: true },
      };
      return { ...previous, preset, ...presets[preset] };
    });
  }

  const handleAskSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendQuestion();
  };


  const todayDate = new Date();
  const lastReadDate = savedPosition?.updatedAt ? new Date(savedPosition.updatedAt) : null;
  const lastReadLabel = lastReadDate && lastReadDate.toDateString() !== todayDate.toDateString()
    ? lastReadDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : '';
  const isBookmarked = stored.bookmarks.some((bookmark) => bookmark.id === `${activeArticleId}-${currentParagraph}`);
  const vocabularySelection = (selectionRef.current || selectionText || (insight?.action === 'define' ? dictionaryTerm : '')).trim();
  const isVocabularySaved = Boolean(insight && ['vocabulary', 'define'].includes(insight.action) && vocabularySelection && stored.savedVocabulary.some((entry) => entry.articleId === activeArticleId && entry.paragraph === currentParagraph && entry.word === vocabularySelection));
  const todayReadingSeconds = (stored.daySeconds[todayKey()] ?? 0) + Math.max(0, sessionSeconds - lastPersistedSession.current);
  const todayGoalPercent = Math.min(100, Math.round(todayReadingSeconds / Math.max(stored.goalMinutes * 60, 1) * 100));
  const greeting = todayDate.getHours() < 12 ? 'Good morning' : todayDate.getHours() < 18 ? 'Good afternoon' : 'Good evening';
  const headerTitle = view === 'home' ? 'Home' : view === 'library' ? 'My Library' : view === 'reader' ? 'Reader' : view === 'explore' ? 'Explore' : view === 'story' ? 'Create story' : view === 'sign' ? 'Sign story' : 'Progress';
  const saveArticle = (added: ReadingArticle) => {
    setStored((previous) => ({ ...previous, customArticles: [added, ...previous.customArticles] }));
    openArticle(added.id);
  };
  const pages = paginate(paragraphs);
  const shownParagraph = activeSentence >= 0 ? narrationSentences[activeSentence]?.paragraph ?? currentParagraph : currentParagraph;
  const pageIndex = Math.max(0, pages.findIndex((page) => page.includes(shownParagraph)));
  const [kind, bookId, chapterText, chapterCount] = activeArticleId.split('~');
  const chapter = kind === 'db' ? Number(chapterText) : 0;
  const chapters = kind === 'db' ? Number(chapterCount) : 1;
  trackRef.current = { view, bookId: activeArticleId, percent: percentRead, position: currentParagraph };
  useEffect(() => {
    const timer = setInterval(() => { const { view: now, ...details } = trackRef.current; if (now === 'reader' && !document.hidden) track('reading', details); }, 60000);
    return () => clearInterval(timer);
  }, []);
  async function openChapter(id: string, number: number) {
    try {
      const added = await loadChapter(id, number);
      setStored((previous) => ({ ...previous, customArticles: [added, ...previous.customArticles.filter((item) => !item.id.startsWith(`db~${id}~`))] }));
      openArticle(added.id);
      window.scrollTo({ top: 0 });
    } catch (error) { setImportError((error as Error).message); }
  }
  const openLibraryItem = (item: LibraryItem) => {
    if (item.articleId) openArticle(item.articleId);
    else if (item.bookId) void openChapter(item.bookId, 0);
  };
  const progressForLibraryItem = (item: LibraryItem) => item.articleId
    ? stored.progress[item.articleId]
    : item.bookId ? Object.entries(stored.progress).find(([key]) => key.startsWith(`db~${item.bookId}~`))?.[1] : undefined;
  const turnPage = (step: number) => {
    const next = pages[pageIndex + step];
    if (!next) { void openChapter(bookId, chapter + step); return; }
    stopNarration();
    setCurrentParagraph(next[0]);
    requestAnimationFrame(() => document.getElementById('page-top')?.scrollIntoView({ block: 'center' }));
  };
  const readerFontFamily = stored.fontFamily === 'serif' ? 'Georgia, "Times New Roman", serif' : stored.fontFamily === 'sans' ? 'Arial, sans-serif' : 'OpenDyslexic, "Comic Sans MS", Verdana, sans-serif';

  return dyslexicWords((
    <div ref={appRoot} data-env={shownEnv || undefined} style={shownEnv ? { '--env': `url(/themes/${shownEnv}.webp)` } as React.CSSProperties : undefined} className={`clariv-app min-h-screen theme-${stored.theme} ${stored.highContrast ? 'contrast-high' : ''} ${stored.dyslexicMode ? 'dyslexic-page' : ''} ${fullscreen ? 'reader-fullscreen' : ''}`}>
      <aside className={`app-sidebar ${mobileNavOpen ? 'mobile-open' : ''}`} aria-label="Clariv navigation">
        <a className="brand sidebar-brand" href="#home" aria-label="Clariv home" onClick={(event) => { event.preventDefault(); navigateTo('home'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><img className="x-logo" id="brand-logo" src="/logo.png" alt="Clariv" /></a>
        <div className="sidebar-caption">YOUR READING SPACE</div>
        <nav className="sidebar-navigation" aria-label="Main navigation">
          <button type="button" className={`sidebar-link ${view === 'home' ? 'active' : ''}`} aria-current={view === 'home' ? 'page' : undefined} onClick={() => navigateTo('home')}><Icon name="bookOpen" size={18} /><span>Home</span></button>
          <button type="button" className={`sidebar-link ${view === 'library' ? 'active' : ''}`} aria-current={view === 'library' ? 'page' : undefined} onClick={() => navigateTo('library')}><Icon name="book" size={18} /><span>My Library</span></button>
          <button type="button" className={`sidebar-link ${view === 'reader' ? 'active' : ''}`} aria-current={view === 'reader' ? 'page' : undefined} onClick={() => navigateTo('reader')}><Icon name="bookOpen" size={18} /><span>Reader</span></button>
          <button type="button" className={`sidebar-link ${view === 'story' ? 'active' : ''}`} onClick={() => navigateTo('story')}><Icon name="chat" size={18} /><span>Create story</span></button>
          <button type="button" className={`sidebar-link ${view === 'sign' ? 'active' : ''}`} onClick={() => navigateTo('sign')}><span aria-hidden>🤟</span><span>Sign story</span></button>
          <button type="button" className={`sidebar-link ${view === 'debate' ? 'active' : ''}`} onClick={() => navigateTo('debate')}><Icon name="chat" size={18} /><span>Debate with Jerry</span></button>
          <button type="button" className={`sidebar-link ${view === 'explore' ? 'active' : ''}`} aria-current={view === 'explore' ? 'page' : undefined} onClick={() => navigateTo('explore')}><Icon name="globe" size={18} /><span>Explore</span></button>
          <button type="button" className={`sidebar-link ${view === 'progress' ? 'active' : ''}`} aria-current={view === 'progress' ? 'page' : undefined} onClick={openProgress}><Icon name="clock" size={18} /><span>Progress</span></button>
        </nav>
        <div className="sidebar-bottom-block">
          <button type="button" className={`sidebar-link sidebar-settings-link ${settingsOpen ? 'active' : ''}`} aria-expanded={settingsOpen} onClick={() => settingsOpen ? setSettingsOpen(false) : openSettings()}><Icon name="settings" size={18} /><span>Settings</span></button>
        </div>
      </aside>
      {mobileNavOpen && <button type="button" className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}

      <div className="app-shell-main">
        <header className="app-header">
          <div className="header-brand-group">
            <button type="button" aria-label={mobileNavOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setMobileNavOpen((open) => !open)} className="icon-button mobile-navigation-toggle" aria-expanded={mobileNavOpen}><Icon name="menu" /></button>
            <a className="brand mobile-brand" href="#home" aria-label="Clariv home" onClick={(event) => { event.preventDefault(); navigateTo('home'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><img className="x-logo" src="/logo.png" alt="Clariv" /></a>
            <div className="page-context"><span>{headerTitle}</span><small>{view === 'reader' ? article.title : view === 'home' ? 'A little room for a good page' : view === 'library' ? 'Your books and saved words' : view === 'progress' ? 'Your reading rhythm' : 'Short readings, ready when you are'}</small></div>
          </div>
          <div className="header-utilities">
            <Account fallbackStreak={streakDays(siteDays)} />
            <button type="button" onClick={openCompanion} className="header-companion-button" aria-expanded={companionOpen}><Icon name="spark" size={16} /><span>Companion</span></button>
            <button type="button" onClick={() => setSettingsOpen((open) => !open)} className="icon-button header-settings-button" aria-label="Reader settings" title="Reader settings" aria-expanded={settingsOpen}><Icon name="settings" /></button>
          </div>
        </header>
        <nav className="mobile-destination-nav" aria-label="Main navigation">
          {([['home', 'Home', 'bookOpen'], ['library', 'Library', 'book'], ['reader', 'Reader', 'bookOpen'], ['progress', 'Progress', 'clock'], ['story', 'Story', 'chat']] as [AppView, string, string][]).map(([destination, label, icon]) => <button type="button" key={destination} className={view === destination ? 'current' : ''} aria-label={label} aria-current={view === destination ? 'page' : undefined} onClick={() => destination === 'progress' ? openProgress() : navigateTo(destination)}><Icon name={icon} size={18} /><span>{label}</span></button>)}
          <button type="button" className={mobileNavOpen ? 'current' : ''} aria-label="More destinations" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)}><Icon name="menu" size={18} /><span>More</span></button>
        </nav>

      <div className={`app-layout ${view === 'home' ? 'home-layout' : ''}`}>
        {view === 'home' ? <main className="home-main">
          <section className="home-greeting">
            <div><span className="home-eyebrow">YOUR READING SPACE</span><h1>{greeting}, reader.</h1><p>A good page is never far away. Pick up where you left off.</p></div>
            <button type="button" className="home-secondary home-browse-button" onClick={() => navigateTo('library')}><Icon name="book" size={16} /> Browse library</button>
            <div className="home-hero-jerry"><JerryArt /></div>
          </section>
          <section className="home-dashboard-grid" aria-label="Your reading overview">
            <article className="home-featured-book">
              <span className="home-feature-label"><span className="home-feature-dot" /> CONTINUE READING</span>
              <div className="home-feature-content">
                <div className={`book-cover book-cover-${Math.max(0, articles.findIndex((item) => item.id === activeArticleId)) % 4}`} aria-hidden="true"><span className="cover-imprint">CLARIV · READING</span><span className="cover-ornament">✳</span><strong>{article.title}</strong><small>{article.author}</small></div>
                <div className="home-feature-copy"><span className="home-card-kicker">{article.category} · {article.minutes} min read</span><h2>{article.title}</h2><p>{article.author}</p><div className="home-feature-progress"><div><span>{savedPosition ? `Around paragraph ${(savedPosition.paragraph ?? 0) + 1}` : 'Ready when you are'}</span><strong>{savedPosition ? `${percentRead}%` : 'Not started'}</strong></div><span className="home-progress-line"><span style={{ width: `${savedPosition ? percentRead : 0}%` }} /></span></div><div className="home-actions"><button type="button" className="home-primary" onClick={() => openArticle(activeArticleId)}>Continue reading <Icon name="arrow" size={15} /></button><button type="button" className="home-text-action" onClick={() => navigateTo('library')}>My library</button></div></div>
              </div>
            </article>
            <article className="home-goal-card">
              <div className="home-goal-top"><span className="home-eyebrow">A GENTLE DAILY RHYTHM</span><span className="home-goal-icon"><Icon name="clock" size={17} /></span></div>
              <h2>Today's reading</h2><p>Small moments count.</p>
              <div className="home-goal-numbers"><strong>{Math.floor(todayReadingSeconds / 60)}<small> min</small></strong><span>of {stored.goalMinutes} min goal</span></div>
              <div className="home-goal-track" role="progressbar" aria-label="Today's reading goal" aria-valuenow={Math.min(todayReadingSeconds, stored.goalMinutes * 60)} aria-valuemin={0} aria-valuemax={stored.goalMinutes * 60}><span style={{ width: `${todayGoalPercent}%` }} /></div>
              <WeekTime days={siteDays} />
              <div className="home-goal-footer"><span>{todayGoalPercent >= 100 ? 'You reached your goal today.' : 'At your own pace, whenever it fits.'}</span><button type="button" onClick={openProgress}>Adjust</button></div>
            </article>
          </section>
          <section className="home-section home-library-preview"><div className="home-section-heading"><div><span className="home-eyebrow">A PLACE TO RETURN TO</span><h2>In your library</h2></div><button type="button" onClick={() => navigateTo('library')}>See all readings <Icon name="arrow" size={14} /></button></div>
            <div className="home-reading-grid">{articles.filter((item) => item.id !== activeArticleId).slice(0, 3).map((item, index) => {
              const position = stored.progress[item.id];
              const itemProgress = position ? Math.round((Math.min(position.paragraph + 1, item.paragraphs.length) / Math.max(item.paragraphs.length, 1)) * 100) : 0;
              return <button type="button" key={item.id} className={`home-reading-card home-book-card home-reading-card-${index + 1}`} onClick={() => openArticle(item.id)}><span className={`mini-book-cover book-cover-${(index + 1) % 4}`} aria-hidden="true"><span>CLARIV</span><strong>{item.title}</strong><small>{item.author}</small></span><span className="home-card-kicker">{item.category} · {item.minutes} min</span><strong>{item.title}</strong><span className="home-book-progress"><span><i style={{ width: `${itemProgress}%` }} /></span><small>{position ? `Paragraph ${(position.paragraph ?? 0) + 1}` : 'Not started'}</small></span></button>;
            })}</div>
          </section>
        </main> : view === 'library' ? <main className="destination-page library-destination">
          <div className="destination-page-heading"><span className="home-eyebrow">YOUR READING, ALL IN ONE PLACE</span><h1>Library</h1><PhotoUpload onSave={saveArticle} /><p>Choose a genre, then pick a cover to open your next reading.</p></div>
          <button type="button" className="library-action destination-import" onClick={() => { setImportError(''); fileInput.current?.click(); }} disabled={importing} aria-busy={importing}><Icon name="plus" size={17} /><span>{importing ? 'Opening text…' : 'Open a text file'}</span><Icon name="upload" size={15} /></button>
          <input ref={fileInput} type="file" accept=".txt,text/plain" className="sr-only" onChange={importText} aria-label="Choose a plain text file" />
          {importError && <p className="library-feedback" role="alert">{importError}</p>}
          <label className="library-search"><span>Search your library</span><input type="search" value={librarySearch} onChange={(event) => setLibrarySearch(event.target.value)} placeholder="Title, author, or text" /></label>
          <label className="library-genre-select"><span>Choose your book · genre</span><select value={selectedGenre} onChange={(event) => setSelectedGenre(event.target.value)} aria-label="Choose a book genre">{genreOptions.map((genre) => <option key={genre} value={genre}>{genre}</option>)}</select></label>
          {catalogError && <p className="library-feedback" role="status">{catalogError} Imported readings and samples remain available below in their genres.</p>}
          <div className="destination-section-heading"><h2>{librarySearch.trim() ? 'Search results' : selectedGenre}</h2><span>{filteredArticles.length}</span></div>
          <div className="library-books-grid">{filteredArticles.length ? filteredArticles.map((item, index) => {
            const position = progressForLibraryItem(item);
            const itemProgress = position ? 18 : 0;
            const newspaper = item.category === 'Newspapers';
            return <button key={item.id} type="button" onClick={() => openLibraryItem(item)} className={`library-book-card ${newspaper ? 'newspaper-card' : ''}`}><span className={`library-book-cover book-cover-${index % 4} ${newspaper ? 'book-cover-newspaper' : ''}`} aria-hidden="true"><span className="cover-imprint">{newspaper ? 'CLARIV · EDITION' : 'CLARIV · READING'}</span><span className="cover-ornament">{newspaper ? '◷' : '✳'}</span><strong>{item.date ?? item.title}</strong><small>{newspaper ? item.author : item.author}</small></span><span className="library-book-info"><span className="home-card-kicker">{item.category}</span><strong>{item.title}</strong><small>{item.date ? `${item.date} · ${item.author}` : `${item.author} · ${item.minutes} min`}</small><span className="library-book-progress"><span><i style={{ width: `${itemProgress}%` }} /></span><small>{position ? `Continue · paragraph ${(position.paragraph ?? 0) + 1}` : 'Not started'}</small></span></span></button>;
          }) : <p className="destination-empty library-no-results" role="status">{librarySearch ? `No ${selectedGenre.toLowerCase()} readings match “${librarySearch}”.` : `No ${selectedGenre.toLowerCase()} books are available yet.`} Choose another genre or add a reading.</p>}</div>
          <div className="destination-section-heading"><h2>Saved vocabulary</h2><span>{stored.savedVocabulary.length}</span></div>
          {stored.savedVocabulary.length ? <div className="saved-vocabulary-list">{stored.savedVocabulary.slice().reverse().map((entry) => <details className="saved-vocabulary-item" key={entry.id}><summary className="saved-vocabulary-word">{entry.word}<span>Show meaning</span></summary><div className="saved-vocabulary-detail"><p>{entry.meaning}</p><small>{entry.articleTitle} · paragraph {entry.paragraph + 1}</small><div><button type="button" className="saved-vocabulary-open-reading" onClick={() => jumpToParagraph(entry.articleId, entry.paragraph)}>Open in reading</button><button type="button" className="saved-vocabulary-remove" onClick={() => removeVocabulary(entry.id)} aria-label={`Remove ${entry.word} from saved vocabulary`}>Remove</button></div></div></details>)}</div> : <p className="destination-empty">Save a dictionary definition or word explanation from the Reader to revisit it here.</p>}
          <div className="destination-section-heading"><h2>Bookmarks</h2><span>{stored.bookmarks.length}</span></div>
          {stored.bookmarks.length ? <div className="destination-bookmarks">{stored.bookmarks.slice().reverse().map((bookmark) => <button key={bookmark.id} type="button" className="bookmark-item" onClick={() => jumpToParagraph(bookmark.articleId, bookmark.paragraph)}><Icon name="bookmark" size={14} /><span>{bookmark.label || 'Saved passage'}</span><Icon name="arrow" size={13} /></button>)}</div> : <p className="destination-empty">Saved passages will appear here when you bookmark a place in the Reader.</p>}
        </main> : view === 'explore' ? <main className="destination-page explore-destination">
          <div className="destination-page-heading"><span className="home-eyebrow">A PLACE TO BEGIN</span><h1>Explore</h1><p>Original short readings, ready to open at your own pace.</p></div>
          <div className="home-reading-grid">{samples.map((item, index) => <button type="button" key={item.id} className={`home-reading-card home-reading-card-${index + 1}`} onClick={() => openArticle(item.id)}><span>{item.category} · {item.minutes} min</span><strong>{item.title}</strong><p>{item.paragraphs[0]}</p><span className="home-card-open">Open reading <Icon name="arrow" size={14} /></span></button>)}</div>
        </main> : view === 'debate' ? <Debate /> : view === 'sign' ? <SignStory onSave={saveArticle} /> : view === 'story' ? <StoryPage onSave={saveArticle} /> : view === 'progress' ? <ProgressPanel
          open={true}
          onClose={closeProgress}
          daySeconds={stored.daySeconds}
          sessions={stored.readingSessions}
          trackingStartedAt={stored.trackingStartedAt}
          sessionTrackingStartedAt={stored.sessionTrackingStartedAt}
          liveSeconds={Math.max(0, sessionSeconds - lastPersistedSession.current)}
          dailyGoalMinutes={stored.goalMinutes}
          weeklyGoalMinutes={stored.weeklyGoalMinutes}
          onDailyGoalChange={(minutes) => setStored((previous) => ({ ...previous, goalMinutes: minutes }))}
          onWeeklyGoalChange={(minutes) => setStored((previous) => ({ ...previous, weeklyGoalMinutes: minutes }))}
        /> : <>
        <aside className={`library-sidebar ${destinationPanel ? 'mobile-open' : ''}`} aria-label={destinationPanel === 'explore' ? 'Explore readings' : 'Your library'} aria-hidden={!destinationPanel}>
          <div className="sidebar-topline"><span>{destinationPanel === 'explore' ? 'A PLACE TO BEGIN' : 'YOUR LIBRARY'}</span><button type="button" className="icon-button mobile-close" aria-label="Close panel" onClick={() => setDestinationPanel(null)}><Icon name="close" /></button></div>
          {destinationPanel === 'explore' ? <>
            <h2 className="drawer-title">Find a way in.</h2><p className="drawer-intro">A few short, original readings to explore at your own pace.</p>
            <div className="explore-reading-list">{samples.map((item) => <button key={item.id} type="button" onClick={() => openArticle(item.id)} className="explore-reading-item"><span className="explore-reading-category">{item.category} · {item.minutes} min</span><strong>{item.title}</strong><span>{item.paragraphs[0]}</span><span className="explore-open">Open this reading <Icon name="arrow" size={14} /></span></button>)}</div>
          </> : <>
            <button type="button" className="library-action" onClick={() => { setImportError(''); fileInput.current?.click(); }} disabled={importing} aria-busy={importing}><Icon name="plus" size={17} /><span>{importing ? 'Opening text…' : 'Open a text'}</span><Icon name="upload" size={15} className="ml-auto text-[#9a9b91]" /></button>
            <input ref={fileInput} type="file" accept=".txt,text/plain" className="sr-only" onChange={importText} aria-label="Choose a plain text file" />
            {importError && <p className="library-feedback" role="alert">{importError}</p>}
            <label className="library-search sidebar-library-search"><span>Search readings</span><input type="search" value={librarySearch} onChange={(event) => setLibrarySearch(event.target.value)} placeholder="Title or text" /></label>
            <div className="sidebar-section-label">YOUR READINGS <span>{filteredArticles.length}</span></div>
            <nav className="library-list" aria-label={`${selectedGenre} readings`}>{filteredArticles.length ? filteredArticles.slice(0, 12).map((item) => <button key={item.id} type="button" onClick={() => openLibraryItem(item)} className={`library-item ${(item.articleId === activeArticleId || (item.bookId && activeArticleId.startsWith(`db~${item.bookId}~`))) ? 'selected' : ''}`} aria-current={item.articleId === activeArticleId || (item.bookId && activeArticleId.startsWith(`db~${item.bookId}~`)) ? 'page' : undefined}><span className="library-item-icon"><Icon name="book" size={16} /></span><span className="min-w-0 flex-1"><span className="library-item-title">{item.title}</span><span className="library-item-meta">{item.minutes} min · {item.category}</span></span></button>) : <p className="sidebar-empty">No matching readings.</p>}</nav>
            <div className="sidebar-section-label bookmark-label">BOOKMARKS <span>{stored.bookmarks.length}</span></div>
            {stored.bookmarks.length ? <div className="bookmark-list">{stored.bookmarks.slice(-6).reverse().map((bookmark) => <button key={bookmark.id} type="button" onClick={() => jumpToParagraph(bookmark.articleId, bookmark.paragraph)} className="bookmark-item"><Icon name="bookmark" size={14} /><span>{bookmark.label || 'Saved passage'}</span></button>)}</div> : <p className="sidebar-empty">Save a passage to find it again.</p>}
            <div className="sidebar-bottom"><Icon name="check" size={14} /><span>Your reading stays on this device</span></div>
          </>}
        </aside>

        <main id="reader" className={`reading-main ${companionOpen ? 'with-companion' : ''}`}>
          <div className="reading-column">
            <div className="reader-topline"><button type="button" className="reader-back-link" onClick={() => navigateTo('library')}><Icon name="arrow" size={15} /> My Library</button><span>{`Section ${currentParagraph + 1} of ${paragraphs.length}`}</span></div>
            <div className="reader-kicker"><span>{article.category}</span><span className="kicker-dot">·</span><span>{article.minutes} min read</span><span className="kicker-dot">·</span><span className="sample-label">{article.id.startsWith('upload-') ? 'Your text' : 'Sample reading'}</span></div>
            <div className="reader-heading-row">
              <div>
                <h1 className="article-title">{article.title}</h1>
                <div className="article-author"><span className="author-mark">c</span><span>{article.author}</span><span className="kicker-dot">·</span><span>Original text</span></div>
              </div>

            </div>

            {!stored.readerIntroSeen && <aside className="reader-intro" aria-label="Optional reading tips"><div><strong>Make this reading work for you.</strong><span>Adjust the page, follow one line at a time, listen, or ask for help—only when you want.</span></div><button type="button" onClick={() => setSettingsOpen(true)}>Adjust the page</button><button type="button" className="reader-intro-dismiss" onClick={() => updateReadingPreference('readerIntroSeen', true)} aria-label="Dismiss reading tips"><Icon name="close" size={15} /></button></aside>}

            {showRecap && (
              <div className="recap-banner" role="status">
                <span className="recap-icon"><Icon name="clock" size={16} /></span>
                <p><strong>Welcome back.</strong> {lastReadLabel ? <>Last time, {lastReadLabel}, you were around paragraph {(savedPosition?.paragraph ?? 0) + 1}.</> : <>You were around paragraph {(savedPosition?.paragraph ?? 0) + 1}.</>} Ready to pick it up?</p>
                <button type="button" onClick={() => { jumpToParagraph(activeArticleId, savedPosition?.paragraph ?? 0); setRecapDismissed(true); }}>Continue <Icon name="arrow" size={14} /></button>
                <button type="button" aria-label="Dismiss recap" className="recap-dismiss" onClick={() => setRecapDismissed(true)}><Icon name="close" size={15} /></button>
              </div>
            )}

            <div className="reader-tools">
              <div className="reading-progress"><div className="progress-meta"><span>YOUR PLACE</span><span>{percentRead}%</span></div><div className="progress-track"><span style={{ width: `${percentRead}%` }} /></div></div>
              <div className="reader-command-toolbar" role="group" aria-label="Reading controls" ref={setToolSlot}>
                <button type="button" className="reader-command" onClick={() => updateReadingPreference('fontSize', Math.max(16, stored.fontSize - 1))} aria-label="Decrease text size" title="Decrease text size">−<span className="reader-command-detail">Text</span></button>
                <button type="button" className="reader-command" onClick={() => updateReadingPreference('fontSize', Math.min(32, stored.fontSize + 1))} aria-label="Increase text size" title="Increase text size">+<span className="reader-command-detail">Text</span></button>
                <label className="reader-command reader-font-control"><span>Font</span><select value={stored.fontFamily} onChange={(event) => updateReadingPreference('fontFamily', event.target.value as FontFamily)} aria-label="Reading font"><option value="sans">Sans</option><option value="serif">Serif</option><option value="dyslexia">Dyslexia</option></select></label>
                <button type="button" className={`reader-command ${isPlaying ? 'selected' : ''}`} onClick={listenToSelection} disabled={isGeneratingSpeech} title={`Read this paragraph aloud in ${narrationLanguageName}`} aria-label={isPlaying ? 'Pause narration' : speechMode ? 'Resume narration' : `Read this paragraph aloud in ${narrationLanguageName}`}><Icon name={isPlaying ? 'pause' : 'volume'} size={17} /><span>{isGeneratingSpeech ? 'Preparing…' : isPlaying ? 'Pause' : speechMode ? 'Resume' : 'Listen'}</span></button>
                <button type="button" className={`reader-command ${stored.focusMode !== 'off' ? 'selected' : ''}`} onClick={() => setFocusControlsOpen((open) => !open)} title="Reading focus options" aria-expanded={focusControlsOpen} aria-pressed={stored.focusMode !== 'off'}><Icon name="target" size={17} /><span>Reading focus</span></button>
                <button type="button" className="reader-command" onClick={openCompanion} title="Open reading companion" aria-label="Open AI assistance"><Icon name="chat" size={17} /><span>AI assistance</span></button>
                <button type="button" className={`reader-command ${isBookmarked ? 'selected' : ''}`} onClick={addBookmark} aria-pressed={isBookmarked} title={isBookmarked ? 'Remove bookmark from this section' : 'Bookmark this section'}><Icon name="bookmark" size={17} /><span>{isBookmarked ? 'Saved' : 'Bookmark'}</span></button>
                <label className="reader-command reader-speed-control"><span>Speed</span><select value={speechPace} onChange={(event) => changeSpeechPace(Number(event.target.value))} aria-label="Narration speed">{[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((speed) => <option key={speed} value={speed}>{speed.toFixed(2).replace(/0$/, '')}×</option>)}</select></label>
              </div>
              {focusControlsOpen && <section className="reader-focus-panel" aria-label="Reading focus settings">
                <div className="reader-focus-heading"><strong>Choose a focus tool</strong><button type="button" onClick={() => setFocusControlsOpen(false)} aria-label="Close reading focus settings"><Icon name="close" size={15} /></button></div>
                <div className="reader-focus-options" role="group" aria-label="Focus mode">
                  {([['off', 'Off'], ['line', 'Reading ruler'], ['paragraph', 'Paragraph'], ['sentence', 'Sentence']] as [StoredState['focusMode'], string][]).map(([mode, label]) => <button key={mode} type="button" onClick={() => setFocusMode(mode)} aria-pressed={stored.focusMode === mode}>{label}</button>)}
                </div>
                {stored.focusMode === 'line' && <label className="focus-range"><span>Ruler height</span><span>{stored.rulerHeightLines} lines</span><input type="range" min="1" max="6" step="1" value={stored.rulerHeightLines} onChange={(event) => updateReadingPreference('rulerHeightLines', Number(event.target.value))} aria-label="Reading ruler height in lines" /></label>}
                {stored.focusMode === 'paragraph' && <div className="focus-stepper"><button type="button" onClick={() => stepParagraph(-1)} disabled={currentParagraph <= 0}>Previous paragraph</button><span>Paragraph {currentParagraph + 1} of {paragraphs.length}</span><button type="button" onClick={() => stepParagraph(1)} disabled={currentParagraph >= paragraphs.length - 1}>Next paragraph</button></div>}
                <button type="button" className="focus-fullscreen-button" onClick={() => void toggleFullscreen()}>{fullscreen ? 'Exit full-screen reading' : 'Enter full-screen reading'}</button>
              </section>}
            </div>
            {(speechScope === 'reading' || stored.focusMode === 'sentence') && <div className="reader-sentence-controls" role="group" aria-label="Sentence navigation">
              <button type="button" onClick={() => stepSentence(-1)} disabled={focusedSentenceIndex() <= 0} aria-label="Previous sentence">Previous</button>
              <button type="button" onClick={repeatCurrentSentence} aria-label="Repeat or read the focused sentence">Repeat sentence</button>
              <span>{focusedSentenceIndex() >= 0 ? `Sentence ${focusedSentenceIndex() + 1} of ${narrationSentences.length}` : 'Choose a sentence'}</span>
              <button type="button" onClick={() => stepSentence(1)} disabled={focusedSentenceIndex() >= narrationSentences.length - 1} aria-label="Next sentence">Next</button>
              {speechScope === 'reading' && speechMode === 'sarvam' && audioProgress.duration > 0 && <div className="sentence-audio-progress" role="progressbar" aria-label="Current sentence narration progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(audioProgress.current / audioProgress.duration * 100)}><span style={{ width: `${Math.min(100, audioProgress.current / audioProgress.duration * 100)}%` }} /></div>}
              {speechScope === 'reading' && <button type="button" onClick={stopNarration} className="sentence-stop-button">Stop listening</button>}
            </div>}
            {speechScope !== null && speechScope !== 'reading' && <div className="reader-oneoff-controls" role="status"><span>{speechScope === 'word' ? 'Pronouncing selected text' : speechScope === 'translation' ? `Narrating the ${oneOffSpeechState?.language ?? targetLanguage} translation` : 'Reading the assistance aloud'}</span><button type="button" onClick={stopNarration}>Stop listening</button></div>}
            <div className="narration-note" aria-live="polite">
              {speechError ? <span className="inline-error">{speechError} {apiStatus?.configured && <button type="button" onClick={useDeviceVoiceFallback}>Use device voice instead</button>}</span>
                : speechScope === 'word' ? <span><Icon name="volume" size={13} /> {speechMode === 'sarvam' ? 'Natural pronunciation audio' : 'Browser voice pronunciation'}</span>
                  : speechScope === 'assistance' ? <span><Icon name="volume" size={13} /> {speechMode === 'sarvam' ? 'Natural explanation audio' : 'Browser voice explanation'}</span>
                    : speechMode === 'device' ? <span><Icon name="volume" size={13} /> Device voice demo · Browser narration</span>
                      : speechMode === 'sarvam' ? <span><Icon name="volume" size={13} /> Sentence-following narration</span>
                    : !apiStatus?.configured ? <span><Icon name="volume" size={13} /> Device voice demo · Natural voice available with an API key</span>
                      : <span><Icon name="volume" size={13} /> Natural narration · highlights each sentence as it plays</span>}
            </div>

            <section className={`reading-actions ${selectionText ? 'has-selection' : ''}`} aria-label="Reading actions">
              <div className="reading-action-row">
                <span className="selection-context"><span className="selection-dot" /><span>{selectionText ? `Selected · “${selectionText}”` : 'Select a word or passage to open reading tools'}</span></span>
                {selectionText ? <>
                  <button type="button" className="reading-action-button" onClick={() => void runUnderstand('explain')} disabled={thinking}><Icon name="spark" size={15} />Explain this</button>
                  <button type="button" className="reading-action-button" onClick={() => void runUnderstand('simplify')} disabled={thinking}><span className="action-letter">Aa</span>Simplify</button>
                  <button type="button" className={`reading-action-button ${translationToolsOpen ? 'is-open' : ''}`} onClick={() => setTranslationToolsOpen((open) => !open)} aria-expanded={translationToolsOpen}><Icon name="globe" size={15} />Translate</button>
                  <button type="button" className="reading-action-button" onClick={() => void runUnderstand('vocabulary')} disabled={thinking}><Icon name="book" size={15} />Difficult words</button>
                  <button type="button" className="reading-action-button" onClick={() => { setDictionaryTerm(selectionText); void runUnderstand('define', selectionText); }} disabled={thinking}><Icon name="book" size={15} />Define word</button>
                </> : <>
                  <button type="button" className={`reading-action-button ${translationToolsOpen ? 'is-open' : ''}`} onClick={() => setTranslationToolsOpen((open) => !open)} aria-expanded={translationToolsOpen}><Icon name="globe" size={15} />Translate reading</button>
                </>}
              </div>
              {fullscreenError && <p className="fullscreen-error" role="status">{fullscreenError}</p>}
              {translationToolsOpen && <div className="translation-tools-panel">
                <div className="translation-panel-heading"><div><strong>Keep the original close.</strong><span>Translate a phrase, this paragraph, or the whole reading.</span></div><label>Language<select value={targetLanguage} onChange={(event) => selectTargetLanguage(event.target.value)} aria-label="Translation language">{translationLanguages.map((language) => <option key={language.code} value={language.code}>{language.label}</option>)}</select></label></div>
                <div className="translation-request-actions"><button type="button" onClick={() => void runTranslation('passage')} disabled={thinking || translationBusy || Boolean(translationProgress)}>{translationBusy && !translationProgress ? 'Translating…' : selectionText ? 'Translate selected text' : 'Translate this paragraph'}</button><button type="button" className="primary-translation-request" onClick={() => void runTranslation('document')} disabled={translationBusy || Boolean(translationProgress)}>{translationProgress ? 'Translating…' : translatedCount ? 'Continue full reading' : 'Translate entire reading'}</button></div>
                {translationProgress && <div className="translation-job" role="status"><span>Paragraph {Math.min(translationProgress.done + 1, translationProgress.total)} of {translationProgress.total}</span><span>{translationProgress.done} translated</span><div><span style={{ width: `${Math.round(translationProgress.done / Math.max(translationProgress.total, 1) * 100)}%` }} /></div></div>}
                {translationError && <p className="translation-inline-error" role="alert">{translationError}</p>}


              </div>}
              {translatedCount > 0 && <div className="translation-mode-picker persistent-translation-mode"><span>{translatedCount === paragraphs.length ? `${translationLanguages.find((language) => language.code === targetLanguage)?.label} · complete reading` : `${translatedCount} of ${paragraphs.length} paragraphs ready`}</span><div role="group" aria-label="Reading language display">{(['original', 'translated', 'parallel'] as TranslationMode[]).map((mode) => <button type="button" key={mode} onClick={() => changeTranslationMode(mode)} aria-pressed={translationMode === mode}>{mode === 'original' ? 'Original' : mode === 'translated' ? 'Translation' : 'Side by side'}</button>)}</div></div>}
            </section>
            {selectionText && <details className="more-reading-actions contextual-ai-actions"><summary>More help with this passage</summary><div><button type="button" onClick={runExample} disabled={thinking}>Give an example</button><button type="button" onClick={() => void runUnderstand('summarize')} disabled={thinking}>Summarize this passage</button></div></details>}

            {translationResult && <section className="passage-translation-result" aria-label="Passage translation">
              <div className="passage-translation-heading"><strong>Translation · {translationResult.originalLanguage} → {translationResult.targetLanguage}</strong><button type="button" onClick={closePassageTranslation}>Close</button></div>
              <p className="passage-original"><strong>Original · {translationResult.originalLanguage}</strong><br />{translationResult.original}</p>
              <p className="translation-output" lang={translationResult.targetLanguageCode}><strong>Translated · {translationResult.targetLanguage}</strong><br />{splitSentences(translationResult.translatedText).map((sentence, index, parts) => <span key={`${translationResult.targetLanguageCode}-${index}`} className={`reading-sentence ${speechScope === 'translation' && oneOffSpeechText === translationResult.translatedText && oneOffSpeechState?.index === index ? 'sentence-speaking' : ''}`}>{stored.dyslexicMode ? breakWords(sentence) : sentence}{index < parts.length - 1 ? ' ' : ''}</span>)}</p>
              <div className="translation-audio-controls" role="group" aria-label={`Narration controls for ${translationResult.targetLanguage} translation`}>
                {(() => {
                  const isCurrentAudio = speechScope === 'translation' && oneOffSpeechText === translationResult.translatedText && oneOffSpeechState?.language === translationResult.targetLanguageCode;
                  const currentSegment = isCurrentAudio ? oneOffSpeechState?.index ?? 0 : 0;
                  const segmentCount = isCurrentAudio ? oneOffSpeechState?.segments.length ?? 1 : 1;
                  return <>
                    <button type="button" className="translation-listen-button" onClick={listenToPassageTranslation} disabled={isGeneratingSpeech} aria-label={isCurrentAudio && isPlaying ? `Pause ${translationResult.targetLanguage} narration` : `Listen to ${translationResult.targetLanguage} translation`}><Icon name={isCurrentAudio && isPlaying ? 'pause' : 'volume'} size={15} />{isCurrentAudio && isGeneratingSpeech ? 'Preparing audio…' : isCurrentAudio && isPlaying ? 'Pause' : isCurrentAudio && speechMode ? 'Resume' : `Listen in ${translationResult.targetLanguage}`}</button>
                    <button type="button" onClick={() => speakOneOff(translationResult.translatedText, 'translation', translationResult.targetLanguageCode)} disabled={isGeneratingSpeech}>Replay</button>
                    {isCurrentAudio && isGeneratingSpeech && <button type="button" onClick={stopNarration}>Cancel</button>}
                    {isCurrentAudio && speechMode && !isGeneratingSpeech && <>
                      <button type="button" onClick={() => stepOneOffSegment(-1)} disabled={currentSegment <= 0} aria-label="Previous translated sentence">Previous</button>
                      <span>{`Sentence ${currentSegment + 1} of ${segmentCount}`}</span>
                      <button type="button" onClick={() => stepOneOffSegment(1)} disabled={currentSegment >= segmentCount - 1} aria-label="Next translated sentence">Next</button>
                      <button type="button" onClick={stopNarration}>Stop</button>
                      {speechMode === 'sarvam' && audioProgress.duration > 0 && <div className="sentence-audio-progress" role="progressbar" aria-label="Translated narration progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(audioProgress.current / audioProgress.duration * 100)}><span style={{ width: `${Math.min(100, audioProgress.current / audioProgress.duration * 100)}%` }} /></div>}
                    </>}
                  </>;
                })()}
              </div>
              <small>Original text remains unchanged · detected {translationLanguages.find((language) => language.code === translationResult.sourceLanguageCode)?.label ?? translationResult.sourceLanguageCode}</small>
            </section>}

            <article
              ref={articleBody}
              className={`reading-copy preset-${stored.preset} focus-${stored.focusMode} ${stored.theme === 'night' ? 'night-copy' : ''}`}
              style={{ fontSize: `${stored.fontSize}px`, lineHeight: stored.lineHeight, maxWidth: `${stored.readingWidth}px`, fontFamily: readerFontFamily, letterSpacing: `${stored.letterSpacing}em`, wordSpacing: `${stored.wordSpacing}em`, textAlign: stored.textAlign }}
              onMouseUp={captureSelection}
              onKeyUp={captureSelection}
              aria-label={`Reading: ${article.title}`}
              tabIndex={0}
            >
              <div ref={readingRuler} className="reading-line-ruler" aria-hidden="true" hidden />
              <span id="page-top" />
              {paragraphs.map((paragraph, paragraphIndex) => {
                const sentenceOffset = paragraphs.slice(0, paragraphIndex).reduce((sum, part) => sum + splitSentences(part).length, 0);
                const paragraphSentences = splitSentences(paragraph);
                const translated = translationEntry?.paragraphs[paragraphIndex];
                const activeParagraphSentences = narrationSentenceGroups[paragraphIndex] ?? [];
                const originalContent = paragraphSentences.map((sentence, index) => {
                  const sentenceId = sentenceOffset + index;
                  const narratingOriginal = translationMode === 'original';
                  return <span key={`${sentenceId}-${sentence}`} onClick={() => setFocusedSentence(sentenceId)} className={`reading-sentence ${narratingOriginal && activeSentence === sentenceId ? 'sentence-speaking' : ''} ${narratingOriginal && focusedSentence === sentenceId ? 'sentence-focused' : ''}`} data-narration-sentence={narratingOriginal ? sentenceId : undefined}>{sentence}{index < paragraphSentences.length - 1 ? ' ' : ''}</span>;
                });
                const translatedContent = activeParagraphSentences.map(({ text, index }, sentenceIndex) => <span key={`translation-${index}-${text}`} onClick={() => setFocusedSentence(index)} className={`reading-sentence ${activeSentence === index ? 'sentence-speaking' : ''} ${focusedSentence === index ? 'sentence-focused' : ''}`} data-narration-sentence={index}>{stored.dyslexicMode ? breakWords(text) : text}{sentenceIndex < activeParagraphSentences.length - 1 ? ' ' : ''}</span>);
                const originalParagraph = <p lang={article.language} className={`reading-paragraph ${currentParagraph === paragraphIndex ? 'current-paragraph' : ''}`} style={{ marginBottom: `${stored.paragraphSpacing}px` }}>{originalContent}</p>;
                const translatedParagraph = <p lang={targetLanguage} className={`reading-paragraph translated-reading-paragraph ${currentParagraph === paragraphIndex ? 'current-paragraph' : ''}`} style={{ marginBottom: `${stored.paragraphSpacing}px` }}>{translated ? translatedContent : <span className="translation-not-ready">This paragraph has not been translated yet.</span>}</p>;
                return <div hidden={!pages[pageIndex]?.includes(paragraphIndex)} key={`${activeArticleId}-${paragraphIndex}`} id={`paragraph-${activeArticleId}-${paragraphIndex}`} data-paragraph={paragraphIndex} data-current={currentParagraph === paragraphIndex ? 'true' : 'false'} className={`reading-paragraph-row ${translationMode === 'parallel' ? 'parallel-reading-row' : ''}`} onClick={() => setCurrentParagraph(paragraphIndex)}>{translationMode === 'original' ? originalParagraph : translationMode === 'translated' ? translatedParagraph : <><div className="parallel-reading-column"><span className="parallel-language-label">Original</span>{originalParagraph}</div><div className="parallel-reading-column translated-column"><span className="parallel-language-label">{targetLanguageName}</span>{translatedParagraph}</div></>}</div>;
              })}
              <div className="article-endmark"><span /> <span>End of this reading</span> <span /></div>
            </article>

            <nav className="x-pager" aria-label="Pages">
              <button type="button" disabled={pageIndex === 0 && chapter === 0} onClick={() => turnPage(-1)}>← Previous page</button>
              <span>{chapters > 1 ? `Chapter ${chapter + 1} of ${chapters} · ` : ''}Page {pageIndex + 1} of {pages.length}</span>
              <button type="button" disabled={pageIndex >= pages.length - 1 && chapter >= chapters - 1} onClick={() => turnPage(1)}>Next page →</button>
            </nav>
            <PageTools slot={toolSlot} title={article.title} key={`${activeArticleId}-${translationMode}-${targetLanguage}`} />

            <div className={`dictionary-float ${dictionaryOpen ? 'open' : ''}`}>
              {dictionaryOpen && <form className="dictionary-float-form" onSubmit={(event) => { event.preventDefault(); void runUnderstand('define', dictionaryTerm); }}>
                <label htmlFor="dictionary-term">Dictionary definition</label>
                <div><input id="dictionary-term" value={dictionaryTerm} onChange={(event) => setDictionaryTerm(event.target.value)} placeholder="Paste a word or phrase" maxLength={120} /><button type="submit" disabled={!dictionaryTerm.trim() || thinking}>{thinking ? 'Looking up…' : 'Define'}</button></div>
                <small>Definition is based on the current reading when it helps.</small>
              </form>}
              <button type="button" className="dictionary-float-toggle" onClick={() => setDictionaryOpen((open) => !open)} aria-expanded={dictionaryOpen}><Icon name="book" size={15} /><span>{dictionaryOpen ? 'Close dictionary' : 'Dictionary'}</span></button>
            </div>

            <div className="article-footnote"><span>There is no wrong pace for a good page.</span><button type="button" onClick={() => { setSelectionText(''); window.getSelection()?.removeAllRanges(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Back to beginning ↑</button></div>
          </div>

          <aside className={`companion-column ${companionOpen ? 'open' : ''}`} aria-label="Reading companion" aria-hidden={!companionOpen}>
            <div className="companion-panel-header"><div><span className="companion-eyebrow"><span className="companion-spark">✳</span> WITH THIS READING</span><h2>A thought partner<br />for this page.</h2></div><div className="companion-header-actions"><button type="button" className={`companion-dyslexic-toggle ${stored.dyslexicMode ? 'selected' : ''}`} aria-pressed={stored.dyslexicMode} onClick={() => updateReadingPreference('dyslexicMode', !stored.dyslexicMode)}>Dyslexia {stored.dyslexicMode ? 'on' : 'off'}</button><button type="button" className="icon-button" onClick={() => setCompanionOpen(false)} aria-label="Close companion"><Icon name="close" /></button></div></div>
            <p className="companion-intro">Ask a question, explore a phrase, or take a moment to reflect.</p>
            <label className="companion-language">Reply in<select value={stored.companionLanguage} onChange={(event) => setStored((previous) => ({ ...previous, companionLanguage: event.target.value }))} aria-label="Companion response language">{translationLanguages.map((language) => <option key={language.code} value={language.code}>{language.label}</option>)}</select></label>
            {insight && <section className="insight-card"><div className="insight-top"><span><Icon name="spark" size={14} />{insight.action === 'define' ? 'Dictionary definition' : insight.action === 'vocabulary' ? 'In this context' : insight.action === 'simplify' ? 'A simpler version' : insight.action === 'summarize' ? 'Section summary' : insight.action === 'example' ? 'A simple example' : 'A little clarity'}</span><button type="button" aria-label="Dismiss explanation" onClick={() => setInsight(null)}><Icon name="close" size={14} /></button></div><p className="insight-source"><strong>{insight.action === 'define' ? 'Word or phrase' : 'Original passage'}</strong><br />“{insight.source}”</p><p className="insight-answer">{insight.answer}</p>{['vocabulary', 'define'].includes(insight.action) && <div className="vocabulary-actions"><button type="button" className="save-vocabulary-button" onClick={saveVocabulary} disabled={!vocabularySelection || isVocabularySaved}>{isVocabularySaved ? 'Saved to your vocabulary' : vocabularySelection ? 'Save to vocabulary' : 'Select a word or phrase to save'}</button>{vocabularySelection && <button type="button" className="word-audio-button" onClick={() => speechScope === 'word' && isPlaying ? toggleNarration() : speakOneOff(vocabularySelection, 'word')} aria-label={`Hear pronunciation of ${vocabularySelection}`}>{speechScope === 'word' && isPlaying ? 'Pause word audio' : 'Hear selected word'}</button>}</div>}{!['vocabulary', 'define'].includes(insight.action) && <button type="button" className="insight-audio-button" onClick={() => speechScope === 'assistance' && isPlaying ? toggleNarration() : speakOneOff(insight.answer, 'assistance')}>{speechScope === 'assistance' && isPlaying ? 'Pause explanation' : 'Listen to this explanation'}</button>}<span className="live-answer-label">AI answer</span></section>}
            {thinking && <div className="thinking-row" role="status"><span className="thinking-pulse" /><span>Clariv is with you…</span></div>}
            {insightError && <div className="assistant-error" role="status"><Icon name="spark" size={15} /><p>{insightError}</p><button type="button" aria-label="Dismiss message" onClick={() => setInsightError('')}><Icon name="close" size={13} /></button></div>}
            {chatError && <div className="assistant-error" role="alert"><Icon name="chat" size={15} /><p>{chatError}</p><button type="button" aria-label="Dismiss message" onClick={() => setChatError('')}><Icon name="close" size={13} /></button></div>}
            <p className="companion-context-label">Using {article.title} · around paragraph {currentParagraph + 1}</p>
            <div className="chat-thread" aria-live="polite">
              {chat.length === 0 ? <div className="welcome-chat"><span className="welcome-chat-mark">✳</span><p>What feels unclear, interesting, or worth sitting with?</p><span>Nothing to get right. Just keep exploring.</span></div> : chat.map((message, index) => <div key={`${message.role}-${index}`} className={`chat-message ${message.role}`}>{message.role === 'assistant' && <span className="message-mark">c</span>}<p>{message.content}</p></div>)}
              {chatLoading && <div className="thinking-row chat-thinking" role="status"><span className="thinking-pulse" /><span>Putting a thought together…</span></div>}
            </div>
            <div className="suggestion-list" aria-label="Suggested questions">
              <button type="button" onClick={() => void sendQuestion('What is the main idea of this reading?')}>What’s the main idea? <Icon name="arrow" size={13} /></button>
              <button type="button" onClick={() => void runUnderstand('summarize')}>Summarize this paragraph <Icon name="arrow" size={13} /></button>
              <button type="button" onClick={() => void sendQuestion('Can you ask me one gentle question to help me reflect on this?')}>A moment to reflect <Icon name="arrow" size={13} /></button>
            </div>
            <form className="chat-form" onSubmit={handleAskSubmit}>
              <label className="sr-only" htmlFor="companion-question">Ask about this reading</label>
              <textarea id="companion-question" rows={2} maxLength={700} value={chatQuestion} onChange={(event) => setChatQuestion(event.target.value)} placeholder="Ask about this page…" />
              <button type="submit" aria-label="Send question" disabled={!chatQuestion.trim() || chatLoading}><Icon name="send" size={17} /></button>
              <span className="chat-privacy">Grounded in this reading · Sent only when you ask</span>
            </form>
          </aside>
        </main>
        </>}
      </div>


      {settingsOpen && <>
        <button className="settings-dismiss" type="button" aria-label="Close reader preferences" onClick={() => setSettingsOpen(false)} />
        <section className="settings-popover" aria-labelledby="reader-preferences-title">
          <div className="settings-heading"><div><span>YOUR READING SPACE</span><h2 id="reader-preferences-title">Make it yours.</h2></div><button type="button" onClick={() => setSettingsOpen(false)} aria-label="Close reading preferences"><Icon name="close" size={17} /></button></div>
          <div className="x-settings-account"><span>Account</span><Account fallbackStreak={streakDays(siteDays)} /></div>
          <div className="reader-preference-preview" aria-label="Live reading preview" style={{ fontSize: `${Math.min(stored.fontSize, 22)}px`, lineHeight: stored.lineHeight, fontFamily: readerFontFamily, letterSpacing: `${stored.letterSpacing}em`, wordSpacing: `${stored.wordSpacing}em`, textAlign: stored.textAlign }}><span>LIVE PREVIEW</span><p>A quiet page gives each idea a little room.</p></div>
          <label className="settings-check-row dyslexic-settings-row"><input type="checkbox" checked={stored.dyslexicMode} onChange={(event) => updateReadingPreference('dyslexicMode', event.target.checked)} />Dyslexia mode · break up longer words across the page</label>
          <p className="settings-label">START WITH A PRESET</p>
          <div className="preset-grid">
            {([['standard', 'Standard', 'A simple page'], ['comfortable', 'Comfortable', 'Balanced spacing'], ['spacious', 'Spacious', 'More room to track'], ['high-contrast', 'High contrast', 'Stronger text contrast']] as [Exclude<Preset, 'custom'>, string, string][]).map(([preset, label, detail]) => <button key={preset} type="button" className={`preset-option ${stored.preset === preset ? 'chosen' : ''}`} onClick={() => setPreset(preset)} aria-pressed={stored.preset === preset}><span className={`preset-demo ${preset}`}>Aa</span><span><strong>{label}</strong><small>{detail}</small></span>{stored.preset === preset && <Icon name="check" size={15} />}</button>)}
          </div>
          <div className="quick-reader-settings">
            <label className="range-label"><span>Text size</span><span>{stored.fontSize}px</span><input type="range" min="16" max="28" step="1" value={stored.fontSize} onChange={(event) => updateReadingPreference('fontSize', Number(event.target.value))} /></label>
            <label className="settings-select-row">Font family<select value={stored.fontFamily} onChange={(event) => updateReadingPreference('fontFamily', event.target.value as FontFamily)}><option value="sans">Clean sans</option><option value="serif">Book serif</option><option value="dyslexia">OpenDyslexic (if installed)</option></select></label>
            <div className="settings-bottom"><span>Page tone</span><div className="theme-choices">{(['paper', 'white', 'night'] as Theme[]).map((theme) => <button key={theme} type="button" className={`tone-choice tone-${theme} ${stored.theme === theme ? 'selected' : ''}`} onClick={() => updateReadingPreference('theme', theme)} aria-label={`${theme === 'paper' ? 'Warm' : theme === 'white' ? 'White' : 'Dark'} page tone`} aria-pressed={stored.theme === theme}>{stored.theme === theme && <Icon name="check" size={12} />}</button>)}</div></div>
            <label className="settings-check-row"><input type="checkbox" checked={stored.highContrast} onChange={(event) => updateReadingPreference('highContrast', event.target.checked)} />Higher text contrast</label>
            <div><span>Environment</span><div className="env-grid">{envs.map(([id, name]) => <button key={id} type="button" aria-pressed={env === id} onClick={() => setEnv(id)}><i style={id ? { backgroundImage: `url(/themes/${id}.webp)` } : undefined} />{name}</button>)}</div>{stored.theme === 'night' && <small>Night page tone always shows Night Reading.</small>}</div>
          </div>
          <details className="advanced-reader-settings"><summary>More reading adjustments</summary><div>
            <label className="range-label"><span>Line spacing</span><span>{stored.lineHeight.toFixed(2)}×</span><input type="range" min="1.4" max="2.4" step="0.05" value={stored.lineHeight} onChange={(event) => updateReadingPreference('lineHeight', Number(event.target.value))} /></label>
            <label className="range-label"><span>Reading width</span><span>{stored.readingWidth}px</span><input type="range" min="460" max="920" step="20" value={stored.readingWidth} onChange={(event) => updateReadingPreference('readingWidth', Number(event.target.value))} /></label>
            <label className="range-label"><span>Letter spacing</span><span>{stored.letterSpacing.toFixed(2)}em</span><input type="range" min="-0.03" max="0.12" step="0.01" value={stored.letterSpacing} onChange={(event) => updateReadingPreference('letterSpacing', Number(event.target.value))} /></label>
            <label className="range-label"><span>Word spacing</span><span>{stored.wordSpacing.toFixed(2)}em</span><input type="range" min="0" max="0.5" step="0.025" value={stored.wordSpacing} onChange={(event) => updateReadingPreference('wordSpacing', Number(event.target.value))} /></label>
            <label className="range-label"><span>Paragraph spacing</span><span>{stored.paragraphSpacing}px</span><input type="range" min="12" max="48" step="2" value={stored.paragraphSpacing} onChange={(event) => updateReadingPreference('paragraphSpacing', Number(event.target.value))} /></label>
            <label className="settings-select-row">Text alignment<select value={stored.textAlign} onChange={(event) => updateReadingPreference('textAlign', event.target.value as StoredState['textAlign'])}><option value="left">Left aligned</option><option value="justify">Justified</option></select></label>
            <label className="settings-select-row">Language of imported text<select value={stored.narrationLanguage} onChange={(event) => updateReadingPreference('narrationLanguage', event.target.value)}>{translationLanguages.map((language) => <option key={language.code} value={language.code}>{language.label}</option>)}</select></label>
            {stored.focusMode === 'line' && <label className="range-label"><span>Ruler height</span><span>{stored.rulerHeightLines} lines</span><input type="range" min="1" max="6" step="1" value={stored.rulerHeightLines} onChange={(event) => updateReadingPreference('rulerHeightLines', Number(event.target.value))} /></label>}
          </div></details>
          <details className="reader-quick-guide"><summary>Optional first-time guide</summary><p>Try one adjustment at a time. The ruler follows your focused sentence; sentence controls let you move forward or back. Listen uses a natural voice when connected, otherwise this browser’s voice.</p></details>
          <p className="settings-persist-note"><Icon name="check" size={13} />Preferences save on this device. No font or reading mode is right for everyone.</p>
          <QrShare />
        </section>
      </>}

      {destinationPanel && <button type="button" className="mobile-scrim" aria-label="Close navigation panel" onClick={() => setDestinationPanel(null)} />}
      {companionOpen && <button type="button" className="companion-scrim" aria-label="Close companion" onClick={() => setCompanionOpen(false)} />}
      <Jerry view={view} actions={{
        go: (to) => to === 'progress' ? openProgress() : to === 'settings' ? openSettings() : to === 'companion' ? openCompanion() : navigateTo(to as Exclude<AppView, 'progress'>),
        stop: stopNarration, setEnv, setNight: (on) => updateReadingPreference('theme', on ? 'night' : 'paper'), books: libraryItems, read: voiceRead,
        search: (query, genre) => { navigateTo('library'); if (genre) setSelectedGenre(genre); setLibrarySearch(query); } }} />
      <audio
        ref={audioElement}
        className="sr-only"
        onLoadedMetadata={(event) => setAudioProgress({ current: 0, duration: Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0 })}
        onTimeUpdate={(event) => setAudioProgress({ current: event.currentTarget.currentTime, duration: Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0 })}
        onCanPlayThrough={() => {
          if (!shouldContinueSpeech.current || speechMode !== 'sarvam' || !audioElement.current?.paused) return;
          void audioElement.current.play().then(() => {
            if (shouldContinueSpeech.current) setIsPlaying(true);
          }).catch(() => {
            if (!shouldContinueSpeech.current) return;
            shouldContinueSpeech.current = false;
            setIsPlaying(false);
            releaseAudioSource();
            setSpeechError('Audio could not start. Try device narration instead.');
          });
        }}
        onEnded={handleAudioEnded}
        onPause={() => { if (speechMode === 'sarvam' && shouldContinueSpeech.current) setIsPlaying(false); }}
        onError={() => {
          if (speechMode !== 'sarvam' || !shouldContinueSpeech.current) return;
          shouldContinueSpeech.current = false;
          releaseAudioSource();
          setIsPlaying(false);
          setIsGeneratingSpeech(false);
          setSpeechMode(null);
          setSpeechScope(null);
          setSpeechError('Narration audio could not be played. Try device narration instead.');
        }}
      />
      <div className="sr-only" aria-live="polite">{isPlaying && activeSentence >= 0 ? `Reading sentence ${activeSentence + 1} of ${narrationSentences.length} in ${narrationLanguageName}` : ''}</div>
      </div>
    </div>
  ), stored.dyslexicMode);
}
