import { useEffect, useMemo, useRef, useState } from 'react';

type DayRange = '7d' | '30d' | '90d' | 'all';
type ChartMetric = 'time' | 'sessions';
type Breakdown = 'documents' | 'languages' | 'modes' | 'audio';
type TimerMode = 'countdown' | 'countup';
type TimerPhase = 'reading' | 'break' | 'finished';
type TimerRecord = { id: string; at: string; seconds: number; kind: 'reading' | 'break' };
type TimerState = {
  mode: TimerMode;
  hours: number;
  minutes: number;
  seconds: number;
  targetSeconds: number;
  elapsedSeconds: number;
  runningSince: number | null;
  breakEnabled: boolean;
  breakMinutes: number;
  phase: TimerPhase;
  history: TimerRecord[];
};
export type ReadingSessionRecord = {
  id: string;
  sessionId: string;
  startedAt: string;
  date: string;
  seconds: number;
  articleId: string;
  title: string;
  language: string;
  mode: 'original' | 'translated' | 'parallel';
  listened: boolean;
};
type DayPoint = { key: string; label: string; seconds: number; sessions: number };

const TIMER_KEY = 'clariv.timer.v1';
const TIMER_INITIAL: TimerState = {
  mode: 'countdown', hours: 0, minutes: 20, seconds: 0, targetSeconds: 1200,
  elapsedSeconds: 0, runningSince: null, breakEnabled: false, breakMinutes: 5,
  phase: 'reading', history: [],
};

function loadTimer(): TimerState {
  try {
    const value = localStorage.getItem(TIMER_KEY);
    return value ? { ...TIMER_INITIAL, ...JSON.parse(value) } as TimerState : TIMER_INITIAL;
  } catch {
    return TIMER_INITIAL;
  }
}

function keyFor(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dateFor(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function shiftDay(key: string, amount: number) {
  const date = dateFor(key);
  date.setDate(date.getDate() + amount);
  return keyFor(date);
}

function mondayFor(key: string) {
  const date = dateFor(key);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return keyFor(date);
}

function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m`;
  return seconds ? `${seconds}s` : '0m';
}

function formatClock(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function formatDayLabel(key: string, range: DayRange) {
  const date = dateFor(key);
  return range === '7d'
    ? date.toLocaleDateString(undefined, { weekday: 'short' })
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatRangeLabel(range: DayRange) {
  return range === '7d' ? 'Last 7 days' : range === '30d' ? 'Last 30 days' : range === '90d' ? 'Last 90 days' : 'All tracked time';
}

function streakStats(secondsByDay: Record<string, number>, today: string) {
  const activeDays = new Set(Object.entries(secondsByDay).filter(([, seconds]) => seconds >= 60).map(([key]) => key));
  let current = 0;
  let cursor = activeDays.has(today) ? today : shiftDay(today, -1);
  while (activeDays.has(cursor)) {
    current += 1;
    cursor = shiftDay(cursor, -1);
  }
  let longest = 0;
  let run = 0;
  const days = [...activeDays].sort();
  let previous = '';
  for (const key of days) {
    run = previous && shiftDay(previous, 1) === key ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = key;
  }
  return { current, longest, activeDays };
}

export type ProgressPanelProps = {
  open: boolean;
  onClose: () => void;
  daySeconds: Record<string, number>;
  sessions: ReadingSessionRecord[];
  trackingStartedAt: string;
  sessionTrackingStartedAt: string;
  liveSeconds: number;
  dailyGoalMinutes: number;
  weeklyGoalMinutes: number;
  onDailyGoalChange: (minutes: number) => void;
  onWeeklyGoalChange: (minutes: number) => void;
};

export default function ProgressPanel({
  open, onClose, daySeconds, sessions, trackingStartedAt, sessionTrackingStartedAt, liveSeconds,
  dailyGoalMinutes, weeklyGoalMinutes, onDailyGoalChange, onWeeklyGoalChange,
}: ProgressPanelProps) {
  const [range, setRange] = useState<DayRange>('30d');
  const [metric, setMetric] = useState<ChartMetric>('time');
  const [breakdown, setBreakdown] = useState<Breakdown>('documents');
  const [timer, setTimer] = useState<TimerState>(loadTimer);
  const [now, setNow] = useState(Date.now());
  const [hoveredPoint, setHoveredPoint] = useState('');
  const [timerNotice, setTimerNotice] = useState('');
  const handledTimerFinish = useRef('');
  const today = keyFor(new Date());
  const totalByDay = useMemo(() => ({ ...daySeconds, [today]: (daySeconds[today] ?? 0) + liveSeconds }), [daySeconds, liveSeconds, today]);
  const firstDay = Object.keys(totalByDay).filter((key) => totalByDay[key] > 0).sort()[0];
  const trackedFrom = firstDay && firstDay < trackingStartedAt ? firstDay : trackingStartedAt;
  const trackedTotalSeconds = Object.entries(totalByDay).reduce((total, [key, seconds]) => total + (key >= trackedFrom && key <= today ? Math.max(0, seconds) : 0), 0);
  const { current: currentStreak, longest: longestStreak, activeDays: allActiveDays } = useMemo(() => streakStats(totalByDay, today), [totalByDay, today]);
  const sessionGroups = useMemo(() => {
    const groups = new Map<string, number>();
    for (const session of sessions) groups.set(session.sessionId, (groups.get(session.sessionId) ?? 0) + session.seconds);
    return [...groups.values()];
  }, [sessions]);
  const sessionCount = sessionGroups.length;
  const averageSessionSeconds = sessionCount ? Math.round(sessionGroups.reduce((sum, seconds) => sum + seconds, 0) / sessionCount) : 0;
  const liveWeekStart = mondayFor(today);
  const currentWeekSeconds = Object.entries(totalByDay).reduce((sum, [key, seconds]) => sum + (key >= liveWeekStart && key <= today ? seconds : 0), 0);
  const dailyPercent = Math.min(100, Math.round(((totalByDay[today] ?? 0) / (dailyGoalMinutes * 60 || 1)) * 100));
  const weeklyPercent = Math.min(100, Math.round((currentWeekSeconds / (weeklyGoalMinutes * 60 || 1)) * 100));
  const activeSessionDates = useMemo(() => {
    const counts = new Map<string, Set<string>>();
    for (const session of sessions) {
      const set = counts.get(session.date) ?? new Set<string>();
      set.add(session.sessionId);
      counts.set(session.date, set);
    }
    return counts;
  }, [sessions]);

  const requestedRangeStart = range === 'all'
    ? trackedFrom
    : shiftDay(today, -(range === '7d' ? 6 : range === '30d' ? 29 : 89));
  const timeRangeStart = requestedRangeStart < trackedFrom ? trackedFrom : requestedRangeStart;
  const sessionRangeStart = requestedRangeStart < sessionTrackingStartedAt ? sessionTrackingStartedAt : requestedRangeStart;
  const selectedPeriodStart = timeRangeStart;
  const chartData = useMemo(() => {
    const coverageStart = metric === 'time' ? trackedFrom : sessionTrackingStartedAt;
    const start = range === 'all' ? coverageStart : requestedRangeStart;
    const effectiveStart = start < coverageStart ? coverageStart : start;
    const dates: string[] = [];
    for (let key = effectiveStart; key <= today; key = shiftDay(key, 1)) dates.push(key);
    if (range === 'all') {
      const byMonth = new Map<string, DayPoint>();
      for (const key of dates) {
        const monthKey = key.slice(0, 7);
        const point = byMonth.get(monthKey) ?? { key, label: dateFor(key).toLocaleDateString(undefined, { month: 'short', year: dates.length > 370 ? '2-digit' : undefined }), seconds: 0, sessions: 0 };
        point.seconds += totalByDay[key] ?? 0;
        point.sessions += activeSessionDates.get(key)?.size ?? 0;
        byMonth.set(monthKey, point);
      }
      return [...byMonth.values()];
    }
    return dates.map((key) => ({
      key,
      label: formatDayLabel(key, range),
      seconds: totalByDay[key] ?? 0,
      sessions: activeSessionDates.get(key)?.size ?? 0,
    }));
  }, [activeSessionDates, metric, range, requestedRangeStart, sessionTrackingStartedAt, today, totalByDay, trackedFrom]);

  const chartMax = Math.max(1, ...chartData.map((point) => metric === 'time' ? point.seconds : point.sessions));
  const periodSeconds = Object.entries(totalByDay).reduce((sum, [key, seconds]) => sum + (key >= timeRangeStart && key <= today ? seconds : 0), 0);
  const periodSessionIds = useMemo(() => new Set(sessions.filter((session) => session.date >= sessionRangeStart && session.date <= today).map((session) => session.sessionId)), [sessionRangeStart, sessions, today]);
  const periodSessionCount = periodSessionIds.size;
  const periodDays = Math.max(1, Math.floor((dateFor(today).getTime() - dateFor(timeRangeStart).getTime()) / 86_400_000) + 1);
  const averageDailySeconds = Math.round(periodSeconds / periodDays);
  const selectedActiveDays = Object.entries(totalByDay).filter(([key, seconds]) => key >= timeRangeStart && key <= today && seconds >= 60).length;
  const bestDay = Object.entries(totalByDay).reduce<DayPoint | null>((best, [key, seconds]) => key >= timeRangeStart && key <= today && seconds > (best?.seconds ?? 0) ? { key, label: formatDayLabel(key, range), seconds, sessions: activeSessionDates.get(key)?.size ?? 0 } : best, null);
  const comparisonDays = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : 0;
  const previousStart = comparisonDays ? shiftDay(requestedRangeStart, -comparisonDays) : '';
  const comparisonCoverageStart = metric === 'time' ? trackedFrom : sessionTrackingStartedAt;
  const hasComparableRange = Boolean(comparisonDays && previousStart >= comparisonCoverageStart);
  const previousSeconds = hasComparableRange
    ? Array.from({ length: comparisonDays }, (_, index) => totalByDay[shiftDay(previousStart, index)] ?? 0).reduce((sum, seconds) => sum + seconds, 0)
    : 0;
  const deltaSeconds = periodSeconds - previousSeconds;
  const previousSessionIds = hasComparableRange
    ? new Set(sessions.filter((session) => session.date >= previousStart && session.date < requestedRangeStart).map((session) => session.sessionId))
    : new Set<string>();
  const deltaSessions = periodSessionCount - previousSessionIds.size;
  const periodChange = metric === 'time'
    ? `${deltaSeconds > 0 ? '+' : deltaSeconds < 0 ? '−' : ''}${formatDuration(Math.abs(deltaSeconds))} vs previous period`
    : `${deltaSessions > 0 ? '+' : deltaSessions < 0 ? '−' : ''}${Math.abs(deltaSessions)} ${Math.abs(deltaSessions) === 1 ? 'session' : 'sessions'} vs previous period`;

  const breakdownRows = useMemo(() => {
    const totals = new Map<string, { label: string; seconds: number }>();
    for (const session of sessions) {
      if (session.date < selectedPeriodStart || session.date > today) continue;
      const label = breakdown === 'documents'
        ? session.title
        : breakdown === 'languages'
          ? (session.language || 'Unknown language')
          : breakdown === 'audio'
            ? session.listened ? 'Listening' : 'Silent reading'
            : session.mode === 'original' ? 'Original reading' : session.mode === 'translated' ? 'Translated reading' : 'Parallel reading';
      const key = breakdown === 'documents' ? session.articleId : label;
      const value = totals.get(key) ?? { label, seconds: 0 };
      value.seconds += session.seconds;
      totals.set(key, value);
    }
    const rows = [...totals.values()].sort((a, b) => b.seconds - a.seconds).slice(0, 5);
    const max = Math.max(1, ...rows.map((row) => row.seconds));
    return rows.map((row) => ({ ...row, percent: Math.round(row.seconds / max * 100) }));
  }, [breakdown, selectedPeriodStart, sessions, today]);

  const weekdayRows = useMemo(() => {
    const sums = Array.from({ length: 7 }, () => 0);
    for (const [key, seconds] of Object.entries(totalByDay)) {
      if (key < selectedPeriodStart || key > today) continue;
      const weekday = (dateFor(key).getDay() + 6) % 7;
      sums[weekday] += seconds;
    }
    const max = Math.max(1, ...sums);
    return sums.map((seconds, index) => ({
      label: new Date(2024, 0, 1 + index).toLocaleDateString(undefined, { weekday: 'short' }),
      seconds,
      percent: Math.round(seconds / max * 100),
    }));
  }, [selectedPeriodStart, today, totalByDay]);

  const weeklyGoalHistory = useMemo(() => Array.from({ length: 6 }, (_, index) => {
    const start = shiftDay(liveWeekStart, -7 * (5 - index));
    const days = Array.from({ length: 7 }, (_, day) => shiftDay(start, day));
    const seconds = days.reduce((sum, key) => sum + (totalByDay[key] ?? 0), 0);
    const knownDays = days.filter((key) => key >= trackedFrom && key <= today).length;
    return { key: start, label: dateFor(start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), seconds, knownDays, complete: seconds >= weeklyGoalMinutes * 60 };
  }), [liveWeekStart, today, totalByDay, trackedFrom, weeklyGoalMinutes]);

  const timerElapsed = timer.elapsedSeconds + (timer.runningSince ? Math.max(0, Math.floor((now - timer.runningSince) / 1000)) : 0);
  const timerRemaining = timer.mode === 'countdown' ? Math.max(0, timer.targetSeconds - timerElapsed) : timerElapsed;
  const timerRunning = timer.runningSince !== null;
  const recentTimerSessions = timer.history.slice(0, 5);

  useEffect(() => {
    try { localStorage.setItem(TIMER_KEY, JSON.stringify(timer)); } catch { /* Keep the timer usable when storage is unavailable. */ }
  }, [timer]);
  useEffect(() => {
    if (!timerRunning) return;
    const interval = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(interval);
  }, [timerRunning]);
  useEffect(() => {
    if (!timerRunning || timer.mode !== 'countdown' || timerRemaining > 0) return;
    const finishId = `${timer.runningSince}-${timer.phase}`;
    if (handledTimerFinish.current === finishId) return;
    handledTimerFinish.current = finishId;
    const record: TimerRecord = { id: finishId, at: new Date().toISOString(), seconds: timer.targetSeconds, kind: timer.phase === 'break' ? 'break' : 'reading' };
    setTimer((previous) => ({
      ...previous,
      history: [record, ...previous.history].slice(0, 40),
      elapsedSeconds: previous.targetSeconds,
      runningSince: null,
      phase: previous.phase === 'break' ? 'finished' : previous.breakEnabled ? 'break' : 'finished',
    }));
    setTimerNotice(timer.phase === 'break' ? 'Break complete.' : 'Reading timer complete. Your time remains separate from active reading analytics.');
  }, [timer.mode, timer.phase, timerRemaining, timer.runningSince, timer.targetSeconds, timer.breakEnabled, timerRunning]);

  // A timer session is kept separate from reading analytics to avoid double-counting reading time.
  function persistTimer(next: TimerState) {
    setTimer(next);
    try { localStorage.setItem(TIMER_KEY, JSON.stringify(next)); } catch { /* Keep the timer usable when storage is unavailable. */ }
  }


  function startTimer() {
    const requested = Math.max(0, timer.hours) * 3600 + Math.max(0, timer.minutes) * 60 + Math.max(0, timer.seconds);
    const duration = timer.phase === 'break' ? Math.max(1, timer.breakMinutes) * 60 : requested;
    if (timer.mode === 'countdown' && duration < 1) return;
    handledTimerFinish.current = '';
    persistTimer({ ...timer, targetSeconds: duration, elapsedSeconds: 0, runningSince: Date.now(), phase: timer.phase === 'break' ? 'break' : 'reading', mode: timer.phase === 'break' ? 'countdown' : timer.mode });
    setTimerNotice('');
  }

  function pauseTimer() {
    persistTimer({ ...timer, elapsedSeconds: timerElapsed, runningSince: null });
  }

  function finishManually() {
    const seconds = timerElapsed;
    if (seconds > 0) {
      const record: TimerRecord = { id: `${Date.now()}`, at: new Date().toISOString(), seconds, kind: timer.phase === 'break' ? 'break' : 'reading' };
      persistTimer({ ...timer, history: [record, ...timer.history].slice(0, 40), phase: 'finished', elapsedSeconds: seconds, runningSince: null });
      setTimerNotice('Timer session saved separately from reading analytics.');
    } else {
      persistTimer({ ...timer, runningSince: null });
    }
  }

  const noActivity = trackedTotalSeconds < 60 && sessions.length === 0;
  const chartLabel = metric === 'time' ? 'Reading time' : 'Sessions';
  const hasChartActivity = chartData.some((point) => metric === 'time' ? point.seconds > 0 : point.sessions > 0);
  const chartEmptyCopy = metric === 'sessions' && trackedTotalSeconds > 0
    ? `Session details are available from ${dateFor(sessionTrackingStartedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}. Earlier saved reading time did not include individual session records.`
    : 'No reading activity in this period. Try another range or keep reading to create your first point.';

  const showTickEvery = Math.max(1, Math.ceil(chartData.length / 6));

  return (
    <main className={`statistics-page ${open ? 'open' : ''}`} aria-label="Reading statistics" hidden={!open}>
      <div className="statistics-page-inner">
        <header className="statistics-header">
          <div><span className="statistics-eyebrow">YOUR READING PRACTICE</span><h1>Statistics</h1><p>Time is counted only while the Reader is open and visible. We don’t estimate words or pages.</p></div>
          <button type="button" className="statistics-close" onClick={onClose} aria-label="Close Statistics">× <span>Back to reading</span></button>
        </header>

        <div className="statistics-overview-row">
          <label className="statistics-overview-select"><span>Overview</span><select value={range} onChange={(event) => setRange(event.target.value as DayRange)} aria-label="Statistics period"><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option><option value="all">All tracked time</option></select></label>
          <span className="statistics-data-note">{noActivity ? 'Tracking begins with your first reading session.' : `Time since ${dateFor(trackedFrom).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} · Session detail since ${dateFor(sessionTrackingStartedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`}</span>
        </div>

        {noActivity ? <section className="statistics-empty" aria-live="polite"><span className="statistics-empty-mark">✳</span><span className="statistics-eyebrow">A PAGE AT A TIME</span><h2>Your reading history starts here.</h2><p>As you read in Clariv, we’ll save time by day, session length, and the reading you spent time with. We won’t fill this page with made-up history.</p><button type="button" onClick={onClose}>Return to reading</button></section> : <>
          <section className="statistics-headline-grid" aria-label="Reading overview">
            <article className="statistics-headline-card time-headline"><span className="statistics-eyebrow">TOTAL READING TIME</span><strong>{formatDuration(trackedTotalSeconds)}</strong><span>Across {allActiveDays} active days</span><div className="headline-sparkline" aria-hidden="true">{weekdayRows.map((day, index) => <i key={`${day.label}-${index}`} style={{ height: `${Math.max(5, day.percent)}%` }} />)}</div></article>
            <article className="statistics-headline-card streak-headline"><span className="statistics-eyebrow">CURRENT STREAK</span><strong>{currentStreak}<small> {currentStreak === 1 ? 'day' : 'days'}</small></strong><span>{currentStreak ? 'A steady rhythm, at your own pace.' : 'A new reading day can begin anytime.'}</span><div className="streak-dots" aria-label={`${currentStreak} day current streak`}>{Array.from({ length: 7 }, (_, index) => <i key={index} className={index < Math.min(currentStreak, 7) ? 'active' : ''} />)}</div></article>
          </section>

          <section className="statistics-quick-stats" aria-label="Additional statistics">
            <div><span>Longest streak</span><strong>{longestStreak ? `${longestStreak} days` : '—'}</strong></div>
            <div><span>Reading sessions</span><strong>{sessionCount || '—'}</strong></div>
            <div><span>Average session</span><strong>{sessionCount ? formatDuration(averageSessionSeconds) : '—'}</strong></div>
            <div><span>Words read</span><strong>Not tracked</strong></div>
          </section>

          <section className="statistics-section activity-breakdown">
            <div className="statistics-section-heading"><div><span className="statistics-eyebrow">WHERE THE TIME GOES</span><h2>Reading activity</h2></div><span className="statistics-period-chip">{formatRangeLabel(range)}</span></div>
            <div className="activity-breakdown-grid">
              <section className="weekday-breakdown"><h3>By day of the week</h3><div className="breakdown-list">{weekdayRows.map((day) => <div className="breakdown-row" key={day.label}><span>{day.label}</span><div className="breakdown-track"><i style={{ width: `${day.percent}%` }} /></div><strong>{day.seconds ? formatDuration(day.seconds) : '—'}</strong></div>)}</div></section>
              <section className="dimension-breakdown"><div className="breakdown-tabs" role="tablist" aria-label="Activity breakdown"><button type="button" role="tab" aria-selected={breakdown === 'documents'} onClick={() => setBreakdown('documents')}>Readings</button><button type="button" role="tab" aria-selected={breakdown === 'languages'} onClick={() => setBreakdown('languages')}>Languages</button><button type="button" role="tab" aria-selected={breakdown === 'modes'} onClick={() => setBreakdown('modes')}>Modes</button><button type="button" role="tab" aria-selected={breakdown === 'audio'} onClick={() => setBreakdown('audio')}>Listening</button></div>
                {breakdownRows.length ? <div className="breakdown-list dimension-list">{breakdownRows.map((row) => <div className="breakdown-row dimension-row" key={row.label}><span title={row.label}>{row.label}</span><div className="breakdown-track"><i style={{ width: `${row.percent}%` }} /></div><strong>{formatDuration(row.seconds)}</strong></div>)}</div> : <p className="breakdown-empty">{sessions.length ? 'No activity in this period yet.' : 'This breakdown starts with sessions tracked from now on.'}</p>}
              </section>
            </div>
          </section>

          <section className="statistics-section trend-section">
            <div className="statistics-section-heading trend-heading"><div><span className="statistics-eyebrow">YOUR HISTORY</span><h2>Reading over time</h2></div><div className="chart-metric-switch" role="group" aria-label="Chart measure"><button type="button" aria-pressed={metric === 'time'} onClick={() => { setMetric('time'); setHoveredPoint(''); }}>Time</button><button type="button" aria-pressed={metric === 'sessions'} onClick={() => { setMetric('sessions'); setHoveredPoint(''); }}>Sessions</button></div></div>
            <div className="trend-summary"><span>{chartLabel} · {formatRangeLabel(range)}</span><span>{hasComparableRange ? periodChange : range === 'all' ? 'All available history' : 'More history needed for comparison'}</span></div>
            {hasChartActivity ? <div className="trend-chart-wrap"><div className="trend-y-labels" aria-hidden="true"><span>{metric === 'time' ? formatDuration(chartMax) : chartMax}</span><span>{metric === 'time' ? formatDuration(Math.round(chartMax / 2)) : Math.round(chartMax / 2)}</span><span>0</span></div><div className="trend-chart" role="group" aria-label={`${chartLabel} chart for ${formatRangeLabel(range)}`}>
              <div className="trend-grid-lines" aria-hidden="true"><i /><i /><i /></div>
              {chartData.map((point, index) => {
                const value = metric === 'time' ? point.seconds : point.sessions;
                const height = value ? Math.max(3, value / chartMax * 100) : 0;
                const label = range === 'all' ? point.label : dateFor(point.key).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
                const tooltip = metric === 'time' ? `${label}: ${formatDuration(point.seconds)} read` : `${label}: ${point.sessions} ${point.sessions === 1 ? 'session' : 'sessions'}`;
                const showLabel = index % showTickEvery === 0 || index === chartData.length - 1;
                return <div className={`trend-chart-column ${hoveredPoint === point.key ? 'selected' : ''}`} key={point.key}>
                  <button type="button" className="trend-bar-hit" title={tooltip} aria-label={tooltip} onMouseEnter={() => setHoveredPoint(point.key)} onMouseLeave={() => setHoveredPoint('')} onFocus={() => setHoveredPoint(point.key)} onBlur={() => setHoveredPoint('')}>
                    <span className="trend-bar" style={{ height: `${height}%` }} />
                    {hoveredPoint === point.key && <span className="trend-tooltip" role="status">{tooltip}</span>}
                  </button>
                  {showLabel && <span className="trend-axis-label">{point.label}</span>}
                </div>;
              })}
            </div></div> : <div className="trend-empty">{chartEmptyCopy}</div>}
            <div className="trend-context-row"><div><span>Average per day</span><strong>{formatDuration(averageDailySeconds)}</strong></div><div><span>Best reading day</span><strong>{bestDay?.seconds ? `${formatDayLabel(bestDay.key, range)} · ${formatDuration(bestDay.seconds)}` : 'No reading recorded'}</strong></div><div><span>Sessions in period</span><strong>{periodSessionCount || '—'}</strong></div></div>
            <div className="range-filter" role="group" aria-label="Chart time range">{(['7d', '30d', '90d', 'all'] as DayRange[]).map((value) => <button type="button" key={value} aria-pressed={range === value} onClick={() => { setRange(value); setHoveredPoint(''); }}>{value === 'all' ? 'All time' : value.replace('d', ' days')}</button>)}</div>
          </section>

          <section className="statistics-section goals-section">
            <div className="statistics-section-heading"><div><span className="statistics-eyebrow">GENTLE CONSISTENCY</span><h2>Goals & rhythm</h2></div><span className="statistics-period-chip">Progress, not pressure</span></div>
            <div className="goals-grid">
              <article className="goal-detail"><div className="goal-detail-heading"><div><span>Daily reading goal</span><strong>{formatDuration((totalByDay[today] ?? 0))} <small>of {dailyGoalMinutes} min today</small></strong></div><label><span className="sr-only">Daily goal in minutes</span><input type="number" min="1" max="1440" value={dailyGoalMinutes} onChange={(event) => onDailyGoalChange(Math.min(1440, Math.max(1, Number(event.target.value) || 1)))} aria-label="Daily reading goal in minutes" /><span>min</span></label></div><div className="goal-progress-track"><i style={{ width: `${dailyPercent}%` }} /></div><p>{dailyPercent >= 100 ? 'Your daily intention is complete.' : `${dailyPercent}% of today’s intention. Every minute counts.`}</p>
                <div className="goal-week-dots" aria-label="Daily goal completion this week">{Array.from({ length: 7 }, (_, index) => {
                  const key = shiftDay(today, index - 6);
                  const isKnown = key >= trackedFrom;
                  const done = (totalByDay[key] ?? 0) >= dailyGoalMinutes * 60;
                  return <span key={key} className={`${done ? 'complete' : ''} ${isKnown ? 'known' : 'unknown'}`} title={`${dateFor(key).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}: ${isKnown ? done ? 'goal reached' : (totalByDay[key] ?? 0) ? 'reading logged, goal not reached' : 'no reading logged' : 'not tracked yet'}`} />;
                })}</div>
              </article>
              <article className="goal-detail"><div className="goal-detail-heading"><div><span>Weekly reading goal</span><strong>{formatDuration(currentWeekSeconds)} <small>of {weeklyGoalMinutes} min this week</small></strong></div><label><span className="sr-only">Weekly goal in minutes</span><input type="number" min="1" max="10080" value={weeklyGoalMinutes} onChange={(event) => onWeeklyGoalChange(Math.min(10080, Math.max(1, Number(event.target.value) || 1)))} aria-label="Weekly reading goal in minutes" /><span>min</span></label></div><div className="goal-progress-track"><i style={{ width: `${weeklyPercent}%` }} /></div><p>{weeklyPercent >= 100 ? 'Your weekly intention is complete.' : `${weeklyPercent}% of this week’s intention. There’s room to return.`}</p>
                <div className="weekly-history" aria-label="Recent weekly goal history">{weeklyGoalHistory.map((week) => <div key={week.key} className={`weekly-history-item ${week.complete ? 'complete' : ''} ${week.knownDays === 0 ? 'unknown' : ''}`} title={`${week.label}: ${week.knownDays === 0 ? 'not tracked' : `${formatDuration(week.seconds)} of ${weeklyGoalMinutes} min`}`}><span>{week.label}</span><i><b style={{ height: `${Math.min(100, week.seconds / (weeklyGoalMinutes * 60) * 100)}%` }} /></i></div>)}</div>
              </article>
            </div>
            <div className="consistency-note"><span className="consistency-mark">✳</span><p>{selectedActiveDays} active {selectedActiveDays === 1 ? 'day' : 'days'} in the selected range. A day without logged reading is simply a day with no reading recorded here.</p></div>
          </section>

          <details className="statistics-timer-details"><summary><span><strong>Reading timer</strong><small>Set a focus session; timer time is separate from active reading analytics.</small></span><span className="timer-details-clock">{formatClock(timer.mode === 'countdown' && timer.phase !== 'finished' ? timerRemaining : timerElapsed)}</span></summary>
            <div className="statistics-timer-content">
              <div className="timer-heading"><div><span className="statistics-eyebrow">A QUIET PROMISE TO YOURSELF</span><h3>Reading timer</h3></div><span className="timer-phase-label">{timer.phase === 'break' ? 'Break' : timer.mode === 'countup' ? 'Count up' : 'Countdown'}</span></div>
              <div className="timer-clock" role="timer" aria-live="off">{formatClock(timer.mode === 'countdown' && timer.phase !== 'finished' ? timerRemaining : timerElapsed)}</div>
              {!timerRunning && timer.phase !== 'break' && <><div className="timer-mode-switch" role="group" aria-label="Timer mode"><button type="button" className={timer.mode === 'countdown' ? 'selected' : ''} onClick={() => persistTimer({ ...timer, mode: 'countdown', phase: 'reading' })}>Countdown</button><button type="button" className={timer.mode === 'countup' ? 'selected' : ''} onClick={() => persistTimer({ ...timer, mode: 'countup', phase: 'reading' })}>Count up</button></div><div className="timer-inputs" aria-label="Custom timer duration">{(['hours', 'minutes', 'seconds'] as const).map((part) => <label key={part}><span>{part}</span><input type="number" min="0" max="9999" value={timer[part]} onChange={(event) => persistTimer({ ...timer, [part]: Math.max(0, Number.parseInt(event.target.value || '0', 10) || 0), phase: 'reading' })} aria-label={part} /></label>)}</div></>}
              {timer.breakEnabled && !timerRunning && timer.phase !== 'break' && <label className="break-length">After the timer, pause for <input type="number" min="1" max="120" value={timer.breakMinutes} onChange={(event) => persistTimer({ ...timer, breakMinutes: Math.max(1, Number(event.target.value) || 1) })} /> minutes</label>}
              {timerNotice && <p className="timer-complete" role="status">{timerNotice}</p>}
              <div className="timer-controls">{!timerRunning && timer.phase !== 'break' && <button type="button" className="break-toggle" aria-pressed={timer.breakEnabled} onClick={() => persistTimer({ ...timer, breakEnabled: !timer.breakEnabled })}>{timer.breakEnabled ? '✓' : '+'} Add a gentle break</button>}{!timerRunning && timer.phase === 'break' && timer.elapsedSeconds === 0 ? <button type="button" className="timer-primary" onClick={startTimer}>Start {timer.breakMinutes}-minute break</button> : timerRunning ? <button type="button" className="timer-primary" onClick={pauseTimer}>Pause timer</button> : timer.elapsedSeconds > 0 && timer.phase !== 'finished' ? <button type="button" className="timer-primary" onClick={() => persistTimer({ ...timer, runningSince: Date.now() })}>Resume</button> : <button type="button" className="timer-primary" onClick={startTimer} disabled={timer.mode === 'countdown' && !timer.hours && !timer.minutes && !timer.seconds}>Start reading</button>}{timerRunning && <button type="button" className="timer-secondary" onClick={finishManually}>Finish</button>}{!timerRunning && timer.elapsedSeconds > 0 && <button type="button" className="timer-secondary" onClick={() => persistTimer({ ...timer, elapsedSeconds: 0, runningSince: null, phase: 'reading' })}>Reset</button>}</div>
              {recentTimerSessions.length > 0 && <div className="session-history"><div className="history-heading"><span className="statistics-eyebrow">RECENT TIMER SESSIONS</span><span>{timer.history.length}</span></div>{recentTimerSessions.map((session) => <div className="history-row" key={session.id}><span className={`history-mark ${session.kind}`} /><span>{session.kind === 'break' ? 'Break' : 'Timer session'}</span><time dateTime={session.at}>{new Date(session.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time><strong>{formatClock(session.seconds)}</strong></div>)}</div>}
            </div>
          </details>
        </>}
      </div>
    </main>
  );
}
