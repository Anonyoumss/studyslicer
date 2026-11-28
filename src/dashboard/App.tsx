import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  Trash2,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type {
  Analytics,
  LogEntry,
  LlmStatus,
  Settings,
  Strictness,
} from '../shared/types';

const SPRING = { type: 'spring' as const, stiffness: 700, damping: 47 };

type Tab = 'log' | 'analytics' | 'settings';

function fmtDur(sec?: number): string {
  if (!sec) return '—';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m ${sec % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function fmtTime(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function App() {
  const [tab, setTab] = useState<Tab>('log');
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [llmStatus, setLlmStatus] = useState<LlmStatus | null>(null);
  const [filter, setFilter] = useState<'all' | 'allowed' | 'blocked' | 'search'>('all');
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    const [log, an, st, llm] = await Promise.all([
      chrome.runtime.sendMessage({ type: 'GET_LOG', limit: 300 }),
      chrome.runtime.sendMessage({ type: 'GET_ANALYTICS', days: 14 }),
      chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }),
      chrome.runtime.sendMessage({ type: 'PROBE_LLM' }),
    ]);
    if (log.ok) setEntries(log.entries);
    if (an.ok) setAnalytics(an.analytics);
    if (st.ok) setSettings(st.settings);
    if (llm.ok) setLlmStatus(llm.status);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(
    () =>
      entries.filter((e) => {
        if (filter === 'search') return e.kind === 'search';
        if (filter === 'allowed') return e.verdict === 'ALLOWED';
        if (filter === 'blocked') return e.verdict === 'BLOCKED';
        return true;
      }),
    [entries, filter],
  );

  const maxCatSeconds = Math.max(
    1,
    ...(analytics?.byCategory.map((c) => c.seconds) ?? [1]),
  );
  const maxDaySeconds = Math.max(
    1,
    ...(analytics?.byDay.map((d) => d.seconds) ?? [1]),
  );

  const saveSettings = useCallback(async () => {
    if (!settings) return;
    await chrome.runtime.sendMessage({ type: 'SET_SETTINGS', settings });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    void chrome.runtime.sendMessage({ type: 'PROBE_LLM' }).then((r) => {
      if (r.ok) setLlmStatus(r.status);
    });
  }, [settings]);

  const testConnection = useCallback(async () => {
    setTesting(true);
    const r = (await chrome.runtime.sendMessage({ type: 'TEST_CONNECTION' })) as {
      ok: boolean;
      status?: LlmStatus;
    };
    if (r.ok && r.status) setLlmStatus(r.status);
    setTesting(false);
  }, []);

  const clearData = useCallback(async () => {
    if (!confirm('Delete all slices, searches, verdict cache and learnings?')) return;
    await chrome.runtime.sendMessage({ type: 'CLEAR_DATA' });
    await load();
  }, [load]);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((s) => (s ? { ...s, [key]: value } : s));
  }, []);

  const topicsText = (settings?.customTopics ?? []).join('\n');
  const domainsText = (settings?.allowedDomains ?? []).join('\n');

  return (
    <div className="dash">
      <header className="dash-header">
        <div className="dash-logo">
          <BookOpen size={26} />
        </div>
        <div>
          <h1 className="dash-title">StudySlicer</h1>
          <p className="dash-sub">Activity audit · analytics · configuration</p>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          {llmStatus && (
            <span
              className={`status-line ${
                llmStatus.reachable === true
                  ? 'chip-allowed'
                  : llmStatus.reachable === false
                    ? 'chip-blocked'
                    : 'chip-neutral'
              } chip`}
            >
              {llmStatus.reachable === true ? <Wifi size={13} /> : llmStatus.reachable === false ? <WifiOff size={13} /> : <RefreshCw size={13} />}
              {llmStatus.reachable === true ? 'AI connected' : llmStatus.reachable === false ? 'AI offline' : 'AI …'}
            </span>
          )}
        </div>
      </header>

      <nav className="dash-tabs">
        <button className={`dash-tab ${tab === 'log' ? 'active' : ''}`} onClick={() => setTab('log')}>
          <Search size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          Activity Log
        </button>
        <button className={`dash-tab ${tab === 'analytics' ? 'active' : ''}`} onClick={() => setTab('analytics')}>
          <BarChart3 size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          Analytics
        </button>
        <button className={`dash-tab ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
          <Settings2 size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          Settings
        </button>
      </nav>

      {tab === 'log' && (
        <motion.section
          className="card"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING}
        >
          <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            {(['all', 'search', 'allowed', 'blocked'] as const).map((f) => (
              <button
                key={f}
                className={`dash-tab ${filter === f ? 'active' : ''}`}
                onClick={() => setFilter(f)}
                style={{ padding: '6px 14px', fontSize: 12 }}
              >
                {f}
              </button>
            ))}
            <button className="btn btn-tonal" style={{ marginLeft: 'auto', padding: '6px 14px' }} onClick={() => void load()}>
              <RefreshCw size={13} /> Refresh
            </button>
          </div>

          {filtered.length === 0 ? (
            <p className="muted" style={{ textAlign: 'center', padding: '32px 0' }}>
              No activity yet. Start a focus session and browse — every search and study slice will appear here.
            </p>
          ) : (
            <div className="log-list">
              {filtered.map((e, i) => (
                <motion.div
                  key={`${e.timestamp}-${i}`}
                  className="log-row"
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ ...SPRING, delay: Math.min(i * 0.02, 0.3) }}
                >
                  {e.kind === 'search' ? (
                    <Search size={16} className="muted" />
                  ) : e.verdict === 'BLOCKED' ? (
                    <ShieldAlert size={16} style={{ color: 'var(--md-error, #ba1a1a)' }} />
                  ) : (
                    <CheckCircle2 size={16} style={{ color: 'var(--md-tertiary, #7d5260)' }} />
                  )}
                  <div className="log-main">
                    <div className="log-title">
                      {e.query ? `“${e.query}”` : e.title || e.url}
                    </div>
                    <div className="log-meta">
                      {e.engine ? `${e.engine} · ` : ''}
                      {e.category ?? ''}
                      {e.reason ? ` — ${e.reason}` : ''}
                    </div>
                  </div>
                  {e.verdict && (
                    <span className={`chip ${e.verdict === 'ALLOWED' ? 'chip-allowed' : 'chip-blocked'}`}>
                      {e.verdict}
                    </span>
                  )}
                  <span className="log-dur mono">{fmtDur(e.durationSeconds)}</span>
                  <span className="log-time mono">{fmtTime(e.timestamp)}</span>
                </motion.div>
              ))}
            </div>
          )}
        </motion.section>
      )}

      {tab === 'analytics' && analytics && (
        <motion.div
          className="dash-grid"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING}
        >
          <section className="card">
            <h3 style={{ marginTop: 0 }}>Study time by category · {analytics.days}d</h3>
            <p className="muted" style={{ fontSize: 12 }}>
              Total tracked: <strong className="mono">{fmtDur(analytics.totalSeconds)}</strong> ·{' '}
              Searches today: <strong className="mono">{analytics.searchesToday}</strong> · Blocked today:{' '}
              <strong className="mono">{analytics.blockedToday}</strong>
            </p>
            <div style={{ marginTop: 18 }}>
              {analytics.byCategory.length === 0 && (
                <p className="muted">No slices recorded in this window yet.</p>
              )}
              {analytics.byCategory.map((c) => (
                <div className="bar-row" key={c.category}>
                  <span className="bar-label">{c.category}</span>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{ width: `${(c.seconds / maxCatSeconds) * 100}%` }}
                    />
                  </div>
                  <span className="bar-val mono">{fmtDur(c.seconds)}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="card">
            <h3 style={{ marginTop: 0 }}>Daily breakdown</h3>
            {analytics.byDay.length === 0 && (
              <p className="muted">No daily data yet.</p>
            )}
            {analytics.byDay.map((d) => (
              <div className="day-row" key={d.date}>
                <span className="mono">{d.date}</span>
                <span>
                  <span className="mono" style={{ color: 'var(--md-tertiary, #7d5260)' }}>
                    {fmtDur(d.allowedSeconds)}
                  </span>
                  {' / '}
                  <span className="mono" style={{ color: 'var(--md-error, #ba1a1a)' }}>
                    {fmtDur(d.blockedSeconds)}
                  </span>
                </span>
              </div>
            ))}
            <p className="muted" style={{ fontSize: 11, marginTop: 12 }}>
              allowed / blocked per day
            </p>
          </section>
        </motion.div>
      )}

      {tab === 'settings' && settings && (
        <motion.section
          className="card"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING}
        >
          <h3 style={{ marginTop: 0 }}>AI provider</h3>
          <div className="settings-grid">
            <div className="field">
              <label>Provider</label>
              <select
                className="select"
                value={settings.provider}
                onChange={(e) => update('provider', e.target.value as Settings['provider'])}
              >
                <option value="auto">Auto — Gemini primary, Ollama optional fallback</option>
                <option value="gemini">Google Gemini only</option>
                <option value="ollama">Local Ollama only</option>
              </select>
            </div>
            <div className="field">
              <label>Strictness</label>
              <div className="pill-segmented">
                {(['lenient', 'balanced', 'strict'] as Strictness[]).map((s) => (
                  <button
                    key={s}
                    className={`seg-btn ${settings.strictness === s ? 'active' : ''}`}
                    onClick={() => update('strictness', s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label>Gemini API key</label>
              <input
                className="input mono"
                type="password"
                placeholder="AIza…"
                value={settings.geminiApiKey}
                onChange={(e) => update('geminiApiKey', e.target.value)}
              />
            </div>
            <div className="field">
              <label>Gemini model</label>
              <input
                className="input mono"
                value={settings.geminiModel}
                onChange={(e) => update('geminiModel', e.target.value)}
              />
            </div>
            <div className="field">
              <label>Ollama URL</label>
              <input
                className="input mono"
                value={settings.ollamaBaseUrl}
                onChange={(e) => update('ollamaBaseUrl', e.target.value)}
              />
            </div>
            <div className="field">
              <label>Ollama model</label>
              <input
                className="input mono"
                value={settings.ollamaModel}
                onChange={(e) => update('ollamaModel', e.target.value)}
              />
            </div>
          </div>

          <div className="divider" />
          <h3>Study configuration</h3>
          <div className="settings-grid">
            <div className="field">
              <label>Custom study topics (one per line)</label>
              <textarea
                className="textarea"
                placeholder={'e.g.\nSAT math quadratic equations\nGAT qudrat blood relations'}
                value={topicsText}
                onChange={(e) =>
                  update('customTopics', e.target.value.split('\n').map((s) => s.trim()).filter(Boolean))
                }
              />
            </div>
            <div className="field">
              <label>Always-allowed domains (one per line)</label>
              <textarea
                className="textarea"
                placeholder={'e.g.\nkhanacademy.org\ncollegeboard.org'}
                value={domainsText}
                onChange={(e) =>
                  update('allowedDomains', e.target.value.split('\n').map((s) => s.trim()).filter(Boolean))
                }
              />
            </div>
            <div className="field">
              <label>Seed color</label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <input
                  type="color"
                  value={settings.seedColor}
                  onChange={(e) => update('seedColor', e.target.value)}
                  style={{ width: 44, height: 44, border: 'none', borderRadius: 12, cursor: 'pointer', background: 'none' }}
                />
                <input
                  className="input mono"
                  style={{ width: 110 }}
                  value={settings.seedColor}
                  onChange={(e) => update('seedColor', e.target.value)}
                />
              </div>
            </div>
            <div className="field">
              <label>Theme</label>
              <select
                className="select"
                value={settings.darkMode}
                onChange={(e) => update('darkMode', e.target.value as Settings['darkMode'])}
              >
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </div>
          </div>

          <div className="divider" />
          <div className="settings-actions">
            <button className="btn btn-primary" onClick={() => void saveSettings()}>
              {saved ? <CheckCircle2 size={15} /> : <Download size={15} />}
              {saved ? 'Saved' : 'Save settings'}
            </button>
            <button className="btn btn-tonal" onClick={() => void testConnection()} disabled={testing}>
              {testing ? <RefreshCw size={15} /> : <Activity size={15} />}
              {testing ? 'Testing…' : 'Test AI connection'}
            </button>
            <button className="btn btn-danger" onClick={() => void clearData()}>
              <Trash2 size={15} /> Clear all data
            </button>
          </div>
          {llmStatus?.lastError && (
            <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
              <XCircle size={12} style={{ verticalAlign: -1 }} /> {llmStatus.lastError}
            </p>
          )}
        </motion.section>
      )}
    </div>
  );
}
