import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Brain,
  Clock,
  LayoutDashboard,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import type { FocusMode, LlmStatus, PopupState, VerdictResult } from '../shared/types';

const SPRING = { type: 'spring' as const, stiffness: 700, damping: 47 };
const FOCUS_BLOCK_SECONDS = 50 * 60; // ring fills over a 50-minute block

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

export default function App() {
  const [state, setState] = useState<PopupState | null>(null);
  const [tabVerdict, setTabVerdict] = useState<VerdictResult | null>(null);
  const [tabUrl, setTabUrl] = useState('');
  const [now, setNow] = useState(Date.now());

  const refresh = useCallback(async () => {
    const res = (await chrome.runtime.sendMessage({ type: 'GET_POPUP_STATE' })) as {
      ok: boolean;
      state?: PopupState;
    };
    if (res.ok && res.state) setState(res.state);

    // Current-tab verdict for the AI status area.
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

  // 1s ticker for the session timer.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const setMode = useCallback(async (mode: FocusMode | null) => {
    await chrome.runtime.sendMessage({ type: 'SET_FOCUS_MODE', mode });
    await refresh();
  }, [refresh]);

  const openDashboard = useCallback(() => {
    void chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
    window.close();
  }, []);

  const session = state?.session ?? null;
  const elapsed = session ? Math.max(0, Math.floor((now - session.startedAt) / 1000)) : 0;
  const ringProgress = session ? Math.min(1, (elapsed % FOCUS_BLOCK_SECONDS) / FOCUS_BLOCK_SECONDS) : 0;
  const R = 78;
  const CIRC = 2 * Math.PI * R;

  const llm: LlmStatus = state?.llmStatus ?? { provider: 'auto', reachable: null, lastChecked: 0 };
  const aiClass =
    llm.reachable === true ? 'ai-live' : llm.reachable === false ? 'ai-offline' : 'ai-heuristic';
  const aiLabel =
    llm.reachable === true
      ? `AI live · ${llm.provider === 'gemini' ? 'Gemini' : 'Ollama'}`
      : llm.reachable === false
        ? 'AI offline · heuristics'
        : 'Checking AI…';

  return (
    <>
      <div className="popup-header">
        <div className="popup-logo">
          <BookOpen size={24} />
        </div>
        <div>
          <h1 className="popup-title">StudySlicer</h1>
          <p className="popup-subtitle">SAT &amp; GAT focus companion</p>
        </div>
      </div>

      <div className="popup-scroll">
        {/* Focus mode selector */}
        <div className="card">
          <div className="pill-segmented">
            {(['gat', 'sat', 'both'] as FocusMode[]).map((m) => (
              <button
                key={m}
                className={`seg-btn ${session?.mode === m ? 'active' : ''}`}
                onClick={() => void setMode(m)}
              >
                {m.toUpperCase()}
              </button>
            ))}
          </div>
          {session ? (
            <button
              className="btn btn-outline"
              style={{ width: '100%', marginTop: 12 }}
              onClick={() => void setMode(null)}
            >
              End session
            </button>
          ) : (
            <p className="muted" style={{ fontSize: 12, margin: '10px 4px 0', textAlign: 'center' }}>
              Pick a focus mode to start blocking distractions.
            </p>
          )}
        </div>

        {/* Timer */}
        <div className="card timer-wrap">
          <div className="timer-ring">
            <svg width="180" height="180" viewBox="0 0 180 180">
              <circle
                cx="90" cy="90" r={R}
                fill="none"
                stroke="var(--md-surface-container-highest, #e6e0e9)"
                strokeWidth="10"
              />
              <motion.circle
                cx="90" cy="90" r={R}
                fill="none"
                stroke="var(--md-primary, #6750a4)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={CIRC}
                animate={{ strokeDashoffset: CIRC * (1 - ringProgress) }}
                transition={SPRING}
              />
            </svg>
            <div className="timer-center">
              <div className="timer-value mono">{session ? fmt(elapsed) : '00:00'}</div>
              <div className="timer-label">{session ? 'session' : 'idle'}</div>
            </div>
          </div>
          {session && (
            <span className="chip chip-primary timer-mode">
              <Clock size={12} /> {session.mode.toUpperCase()} mode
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
            <div className="stat-value mono">{state?.todayStats.searches ?? 0}</div>
            <div className="stat-label">Searches today</div>
          </div>
          <div className="stat-card">
            <div className="stat-value mono">{state?.todayStats.blocked ?? 0}</div>
            <div className="stat-label">Blocked</div>
          </div>
          <div className="stat-card">
            <div className="stat-value mono">{fmtHMS(state?.todayStats.allowedSeconds ?? 0)}</div>
            <div className="stat-label">Studied</div>
          </div>
          <div className="stat-card">
            <div className="stat-value mono">{fmtHMS(state?.todayStats.blockedSeconds ?? 0)}</div>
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
