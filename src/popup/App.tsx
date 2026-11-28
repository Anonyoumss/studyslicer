import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Brain,
  Clock,
  Layers,
  LayoutDashboard,
  Lock,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { MODE_LABELS } from '../shared/knowledge';
import { getLiveSummary, getSettings } from '../shared/settings';
import type {
  LiveSummary,
  LlmStatus,
  PopupState,
  SessionMode,
  Settings,
  VerdictResult,
} from '../shared/types';

const SPRING = { type: 'spring' as const, stiffness: 700, damping: 47 };
const FOCUS_BLOCK_SECONDS = 50 * 60;

const MODES: { id: SessionMode; icon: typeof BookOpen }[] = [
  { id: 'sat', icon: BookOpen },
  { id: 'gat', icon: ShieldCheck },
  { id: 'both', icon: Layers },
  { id: 'custom', icon: Sparkles },
];

function fmt(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function fmtHMS(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** Synchronous-ish first paint: read the pre-computed liveSummary from storage. */
function useLiveSummary(): LiveSummary | null {
  const [summary, setSummary] = useState<LiveSummary | null>(null);
  useEffect(() => {
    void getLiveSummary().then(setSummary);
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes.liveSummary) {
        setSummary(changes.liveSummary.newValue as LiveSummary);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);
  return summary;
}

export default function App() {
  const summary = useLiveSummary();
  const [state, setState] = useState<PopupState | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [tabVerdict, setTabVerdict] = useState<VerdictResult | null>(null);
  const [tabUrl, setTabUrl] = useState('');
  const [now, setNow] = useState(Date.now());

  // Instant render path: liveSummary is already in storage — paint immediately.
  useEffect(() => {
    if (summary) {
      setState((prev) =>
        prev
          ? {
              ...prev,
              session: summary.session,
              elapsedSeconds: summary.elapsedSeconds,
              todayStats: summary.todayStats,
              llmStatus: summary.llmStatus,
            }
          : {
              session: summary.session,
              elapsedSeconds: summary.elapsedSeconds,
              todayStats: summary.todayStats,
              llmStatus: summary.llmStatus,
            },
      );
    }
  }, [summary]);

  const refresh = useCallback(async () => {
    const res = (await chrome.runtime.sendMessage({ type: 'GET_POPUP_STATE' })) as {
      ok: boolean;
      state?: PopupState;
    };
    if (res.ok && res.state) setState(res.state);
    const st = await getSettings();
    setSettings(st);

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id && tab.url?.startsWith('http')) {
        setTabUrl(tab.url);
        const v = (await chrome.runtime.sendMessage({
          type: 'GET_VERDICT_STATE',
          tabId: tab.id,
        })) as { ok: boolean; verdict?: VerdictResult | null };
        setTabVerdict(v.verdict ?? null);
      } else {
        setTabUrl('');
        setTabVerdict(null);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 5000);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const startMode = useCallback(
    async (mode: SessionMode) => {
      const topics =
        mode === 'custom' ? (settings?.customTopics ?? []) : undefined;
      await chrome.runtime.sendMessage({ type: 'SET_FOCUS_MODE', mode, topics });
      await refresh();
    },
    [refresh, settings],
  );

  const openDashboard = useCallback(() => {
    void chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
    window.close();
  }, []);

  const session = state?.session ?? null;
  const elapsedBase = state?.elapsedSeconds ?? summary?.elapsedSeconds ?? 0;
  // elapsedSeconds is refreshed every 5s; tick locally between refreshes.
  const elapsed = session
    ? elapsedBase + Math.floor((now - (summary?.updatedAt ?? now)) / 1000)
    : 0;
  const ringProgress = session ? Math.min(1, (elapsed % FOCUS_BLOCK_SECONDS) / FOCUS_BLOCK_SECONDS) : 0;
  const R = 78;
  const CIRC = 2 * Math.PI * R;

  const llm: LlmStatus = state?.llmStatus ?? summary?.llmStatus ?? { provider: 'auto', reachable: null, lastChecked: 0 };
  const aiClass =
    llm.reachable === true ? 'ai-live' : llm.reachable === false ? 'ai-offline' : 'ai-heuristic';
  const aiLabel =
    llm.reachable === true
      ? `AI live · ${llm.provider}`
      : llm.reachable === false
        ? 'AI offline · heuristics'
        : 'Checking AI…';

  const customTopics = settings?.customTopics ?? [];
  const customReady = customTopics.length > 0;

  return (
    <>
      <div className="popup-header">
        <div className="popup-logo">
          <BookOpen size={24} />
        </div>
        <div>
          <h1 className="popup-title">StudySlicer</h1>
          <p className="popup-subtitle">Focus sessions · SAT · GAT · custom topics</p>
        </div>
        {session && <Lock size={16} className="muted" style={{ marginLeft: 'auto' }} />}
      </div>

      <div className="popup-scroll">
        {/* Session presets */}
        <div className="card">
          <div className="mode-grid">
            {MODES.map(({ id, icon: Icon }) => {
              const active = session?.mode === id;
              const disabled = id === 'custom' && !customReady && !active;
              return (
                <motion.button
                  key={id}
                  className={`mode-btn ${active ? 'active' : ''} ${disabled ? 'disabled' : ''}`}
                  whileTap={disabled ? undefined : { scale: 0.94 }}
                  transition={SPRING}
                  onClick={() => !disabled && void startMode(id)}
                  title={
                    id === 'custom' && !customReady
                      ? 'Add custom topics in Dashboard → Settings first'
                      : MODE_LABELS[id]
                  }
                >
                  <Icon size={18} />
                  <span>{MODE_LABELS[id]}</span>
                </motion.button>
              );
            })}
          </div>
          {session ? (
            <p className="session-locked-note">
              <Lock size={12} /> Session locked — end it in Dashboard → Settings.
              {session.mode === 'custom' && session.topics?.length ? (
                <span className="session-topics"> · {session.topics.slice(0, 3).join(', ')}{session.topics.length > 3 ? '…' : ''}</span>
              ) : null}
            </p>
          ) : (
            <p className="muted" style={{ fontSize: 12, margin: '10px 4px 0', textAlign: 'center' }}>
              Every page is checked against your session topics.
            </p>
          )}
        </div>

        {/* Timer */}
        <div className="card timer-wrap">
          <div className="timer-ring">
            <svg width="180" height="180" viewBox="0 0 180 180">
              <circle cx="90" cy="90" r={R} fill="none"
                stroke="var(--md-surface-container-highest, #e6e0e9)" strokeWidth="10" />
              <motion.circle cx="90" cy="90" r={R} fill="none"
                stroke="var(--md-primary, #6750a4)" strokeWidth="10" strokeLinecap="round"
                strokeDasharray={CIRC}
                animate={{ strokeDashoffset: CIRC * (1 - ringProgress) }}
                transition={SPRING} />
            </svg>
            <div className="timer-center">
              <div className="timer-value mono">{session ? fmt(elapsed) : '00:00'}</div>
              <div className="timer-label">{session ? 'engaged' : 'idle'}</div>
            </div>
          </div>
          {session && (
            <span className="chip chip-primary timer-mode">
              <Clock size={12} /> {MODE_LABELS[session.mode]} · counts only while you're active
            </span>
          )}
        </div>

        {/* AI status */}
        <div className={`ai-pill ${aiClass}`}>
          {llm.reachable === false ? <WifiOff size={14} /> : llm.reachable === true ? <Brain size={14} /> : <ShieldCheck size={14} />}
          <span>{aiLabel}</span>
          {llm.model && <span style={{ opacity: 0.7, fontWeight: 500 }}>· {llm.model}</span>}
        </div>

        {/* Current page verdict */}
        {tabUrl && (
          <div className="current-verdict">
            {tabVerdict ? (
              <span className={`chip ${tabVerdict.verdict === 'ALLOWED' ? 'chip-allowed' : 'chip-blocked'}`}>
                {tabVerdict.verdict}
              </span>
            ) : (
              <span className="chip chip-neutral">…</span>
            )}
            <span className="url">{tabUrl}</span>
          </div>
        )}

        {/* Quick stats */}
        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-value mono">{state?.todayStats.searches ?? summary?.todayStats.searches ?? 0}</div>
            <div className="stat-label">Searches today</div>
          </div>
          <div className="stat-card">
            <div className="stat-value mono">{state?.todayStats.blocked ?? summary?.todayStats.blocked ?? 0}</div>
            <div className="stat-label">Blocked</div>
          </div>
          <div className="stat-card">
            <div className="stat-value mono">{fmtHMS(state?.todayStats.allowedSeconds ?? summary?.todayStats.allowedSeconds ?? 0)}</div>
            <div className="stat-label">Studied</div>
          </div>
          <div className="stat-card">
            <div className="stat-value mono">{fmtHMS(state?.todayStats.blockedSeconds ?? summary?.todayStats.blockedSeconds ?? 0)}</div>
            <div className="stat-label">Distracted</div>
          </div>
        </div>
      </div>

      <div className="popup-footer">
        <button className="btn btn-tonal" onClick={openDashboard}>
          <LayoutDashboard size={15} /> Open dashboard
        </button>
      </div>
    </>
  );
}
