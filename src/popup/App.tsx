import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Brain,
  Clock,
  Flame,
  LayoutDashboard,
  Lock,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { MODE_LABELS } from '../shared/knowledge';
import { getLiveSummary, getSettings } from '../shared/settings';
import { setUiLanguage, t } from '../shared/i18n';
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
  { id: 'saat', icon: BookOpen },
  { id: 'gat', icon: ShieldCheck },
  { id: 'kfupm', icon: ShieldCheck },
  { id: 'step', icon: BookOpen },
  { id: 'ielts', icon: BookOpen },
  { id: 'toefl', icon: BookOpen },
  { id: 'custom', icon: BookOpen },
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
  const [customDraft, setCustomDraft] = useState('');
  const [customTopics, setCustomTopics] = useState<string[]>([]);
  const [customEditorOpen, setCustomEditorOpen] = useState(false);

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
              pomodoro: summary.pomodoro,
            }
          : {
              session: summary.session,
              elapsedSeconds: summary.elapsedSeconds,
              todayStats: summary.todayStats,
              llmStatus: summary.llmStatus,
              pomodoro: summary.pomodoro,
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
    setUiLanguage(st.language);
    setSettings(st);
    setCustomTopics(st.customTopics);

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const isHttp = !!tab?.url?.startsWith('http');
      setTabUrl(isHttp && tab?.url ? tab.url : '');
      if (tab?.id && isHttp && res.state?.session) {
        const v = (await chrome.runtime.sendMessage({
          type: 'GET_VERDICT_STATE',
          tabId: tab.id,
        })) as { ok: boolean; verdict?: VerdictResult | null };
        setTabVerdict(v.verdict ?? null);
      } else {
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
      if (mode === 'custom') {
        // Inline editor: use saved topics if present, else open the quick bar.
        const saved = settings?.customTopics ?? customTopics;
        if (saved.length === 0 && !customEditorOpen) {
          setCustomEditorOpen(true);
          return;
        }
        await chrome.runtime.sendMessage({
          type: 'SET_FOCUS_MODE',
          mode,
          topics: saved.length ? saved : customTopics,
        });
      } else {
        await chrome.runtime.sendMessage({ type: 'SET_FOCUS_MODE', mode });
      }
      await refresh();
    },
    [refresh, settings, customTopics, customEditorOpen],
  );

  const addCustomTopic = useCallback(() => {
    const v = customDraft.trim();
    if (!v) return;
    if (!customTopics.some((t) => t.toLowerCase() === v.toLowerCase())) {
      setCustomTopics([...customTopics, v]);
    }
    setCustomDraft('');
  }, [customDraft, customTopics]);

  const removeCustomTopic = useCallback((v: string) => {
    setCustomTopics((ts) => ts.filter((t) => t !== v));
  }, []);

  const startCustomWithTopics = useCallback(async () => {
    const topics = customTopics.length ? customTopics : settings?.customTopics ?? [];
    if (!topics.length) return;
    // Persist quick-added topics so the dashboard sees them too.
    if (settings && customTopics.length) {
      await chrome.runtime.sendMessage({
        type: 'SET_SETTINGS',
        settings: { customTopics },
      });
    }
    await chrome.runtime.sendMessage({ type: 'SET_FOCUS_MODE', mode: 'custom', topics });
    setCustomEditorOpen(false);
    await refresh();
  }, [customTopics, settings, refresh]);

  const openDashboard = useCallback(() => {
    void chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
    window.close();
  }, []);

  const session = state?.session ?? null;
  const pomodoro = state?.pomodoro ?? summary?.pomodoro ?? { cycleActiveMs: 0, rewardUntil: 0, workTargetMs: 1500000, rewardMs: 300000, rewardWarp: 1, blocksDone: 0 };
  const rewardActive = pomodoro.rewardUntil > now;
  // Adaptive mode warps break display: 3 real minutes render as 05:00.
  const rewardMins = rewardActive
    ? Math.ceil(((pomodoro.rewardUntil - now) * (pomodoro.rewardWarp || 1)) / 60000)
    : 0;

  const elapsedBase = state?.elapsedSeconds ?? summary?.elapsedSeconds ?? 0;
  const elapsed = session
    ? elapsedBase + Math.floor((now - (summary?.updatedAt ?? now)) / 1000)
    : 0;
  const ringProgress = session ? Math.min(1, (elapsed % FOCUS_BLOCK_SECONDS) / FOCUS_BLOCK_SECONDS) : 0;
  const R = 74;
  const CIRC = 2 * Math.PI * R;

  const llm: LlmStatus = state?.llmStatus ?? summary?.llmStatus ?? { provider: 'auto', reachable: null, lastChecked: 0 };
  const aiClass =
    llm.reachable === true ? 'ai-live' : llm.reachable === false ? 'ai-offline' : 'ai-heuristic';
  const aiLabel =
    llm.reachable === true
      ? `AI live · ${llm.provider}`
      : llm.reachable === false
        ? t('aiOffline')
        : t('aiChecking');

  const visibleModes = (settings?.popupPresets ?? ['sat', 'gat', 'saat', 'custom'])
    .map((id) => MODES.find((m) => m.id === id))
    .filter((m): m is (typeof MODES)[number] => !!m)
    .slice(0, 4);

  const customReady = (settings?.customTopics.length ?? 0) > 0 || customTopics.length > 0;

  return (
    <>
      <div className="popup-header">
        <div className="popup-logo">
          <img src={chrome.runtime.getURL('icons/icon48.png')} alt="" />
        </div>
        <div>
          <h1 className="popup-title">StudySlicer</h1>
        </div>
        {session && <Lock size={15} className="muted" style={{ marginInlineStart: 'auto' }} />}
      </div>

      <div className="popup-scroll">
        {/* Session presets */}
        <div className="card">
          <div className="mode-grid">
            {visibleModes.map(({ id, icon: Icon }) => {
              const active = session?.mode === id;
              return (
                <motion.button
                  key={id}
                  className={`mode-btn ${active ? 'active' : ''}`}
                  whileTap={{ scale: 0.95 }}
                  transition={SPRING}
                  onClick={() => void startMode(id)}
                >
                  <Icon size={16} />
                  <span>{MODE_LABELS[id]}</span>
                </motion.button>
              );
            })}
          </div>
          {session ? (
            <p className="session-locked-note">
              <Lock size={12} /> {t('sessionLocked')}
              {session.mode === 'custom' && session.topics?.length ? (
                <span className="session-topics"> · {session.topics.slice(0, 3).join(', ')}{session.topics.length > 3 ? '…' : ''}</span>
              ) : null}
            </p>
          ) : customEditorOpen ? (
            <div className="custom-editor">
              <div className="chip-field">
                {customTopics.map((t) => (
                  <span key={t} className="topic-chip">
                    {t}
                    <button type="button" onClick={() => removeCustomTopic(t)} aria-label={`Remove ${t}`}>
                      <X size={10} strokeWidth={3} />
                    </button>
                  </span>
                ))}
                <input
                  className="chip-input"
                  value={customDraft}
                  placeholder={customTopics.length ? '' : t('addTopicEnter')}
                  onChange={(e) => setCustomDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      addCustomTopic();
                    }
                  }}
                />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1, padding: '8px 0', fontSize: 12 }}
                  disabled={customTopics.length === 0}
                  onClick={() => void startCustomWithTopics()}
                >
                  {t('startCustom')}
                </button>
                <button
                  className="btn btn-tonal"
                  style={{ padding: '8px 14px', fontSize: 12 }}
                  onClick={() => setCustomEditorOpen(false)}
                >
                  {t('cancel')}
                </button>
              </div>
            </div>
          ) : (
            <p className="muted" style={{ fontSize: 12, margin: '10px 2px 0', textAlign: 'center' }}>
              {customReady ? t('customReady') : t('pickTest')}
            </p>
          )}
        </div>

        {/* Timer */}
        <div className="card timer-wrap">
          <div className="timer-ring">
            <svg width="168" height="168" viewBox="0 0 168 168">
              <circle cx="84" cy="84" r={R} fill="none"
                stroke="var(--bg-sunken)" strokeWidth="8" />
              <motion.circle cx="84" cy="84" r={R} fill="none"
                stroke={rewardActive ? 'var(--highlight)' : 'var(--accent)'} strokeWidth="8" strokeLinecap="round"
                strokeDasharray={CIRC}
                animate={{ strokeDashoffset: CIRC * (1 - (rewardActive ? 1 : ringProgress)) }}
                transition={SPRING} />
            </svg>
            <div className="timer-center">
              <div className="timer-value mono"><span className="ds-ltr">{session ? fmt(elapsed) : '00:00'}</span></div>
              <div className="timer-label">{rewardActive ? `reward · ${rewardMins}m` : session ? t('engaged') : t('idle')}</div>
            </div>
          </div>
          {session && !rewardActive && (
            <span className="chip chip-primary timer-mode">
              <Clock size={12} /> {MODE_LABELS[session.mode]}
            </span>
          )}
          {rewardActive && (
            <span className="chip chip-highlight reward-badge">
              <Flame size={12} /> {t('rewardBreak')} · {rewardMins}m {t('left')}
            </span>
          )}
        </div>

        {/* AI status */}
        <div className={`ai-pill ${aiClass}`}>
          {llm.reachable === false ? <WifiOff size={14} /> : llm.reachable === true ? <Brain size={14} /> : <ShieldCheck size={14} />}
          <span>{aiLabel}</span>
          {llm.model && <span className="ds-ltr" style={{ opacity: 0.7, fontWeight: 500 }}>· {llm.model}</span>}
        </div>

        {/* Current page verdict */}
        {session ? (
          <div className="current-verdict">
            {tabVerdict ? (
              <span className={`chip ${tabVerdict.verdict === 'ALLOWED' ? 'chip-allowed' : 'chip-blocked'}`}>
                {tabVerdict.verdict}
              </span>
            ) : (
              <span className="chip chip-neutral">…</span>
            )}
            <span className="url ds-ltr">{tabUrl}</span>
          </div>
        ) : (
          <div className="current-verdict">
            <span className="chip chip-neutral">{t('readyNoSession')}</span>
            <span className="url ds-ltr">{tabUrl}</span>
          </div>
        )}

        {/* Quick stats */}
        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-value"><span className="ds-ltr">{state?.todayStats.searches ?? summary?.todayStats.searches ?? 0}</span></div>
            <div className="stat-label">{t('searchesToday')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-value"><span className="ds-ltr">{state?.todayStats.blocked ?? summary?.todayStats.blocked ?? 0}</span></div>
            <div className="stat-label">{t('blocked')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-value"><span className="ds-ltr">{fmtHMS(state?.todayStats.allowedSeconds ?? summary?.todayStats.allowedSeconds ?? 0)}</span></div>
            <div className="stat-label">{t('studied')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-value"><span className="ds-ltr">{fmtHMS(state?.todayStats.blockedSeconds ?? summary?.todayStats.blockedSeconds ?? 0)}</span></div>
            <div className="stat-label">{t('distracted')}</div>
          </div>
        </div>
      </div>

      <div className="popup-footer">
        <button className="btn btn-tonal" onClick={openDashboard}>
          <LayoutDashboard size={15} /> {t('dashboard')}
        </button>
      </div>
    </>
  );
}
