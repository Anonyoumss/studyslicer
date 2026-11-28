import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  Flame,
  Lock,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { ChipInput, Field, HoldToConfirm, ModelPicker, SegmentedControl } from './components';
import { ALLOW_PRESETS, MODE_LABELS } from '../shared/knowledge';
import type { ConcreteProvider } from '../shared/types';
import type {
  Analytics,
  LogEntry,
  LlmStatus,
  Settings,
  Strictness,
} from '../shared/types';

const SPRING = { type: 'spring' as const, stiffness: 700, damping: 47 };

type Tab = 'log' | 'analytics' | 'settings';

const TOPIC_SUGGESTIONS = [
  'SAT Math', 'SAT Reading', 'SAT Writing', 'GAT Quantitative', 'GAT Verbal',
  'Qudrat', 'Qiyas', 'Calculus', 'Physics', 'Coding', 'Biology', 'Essay Writing',
];

const ACCENT_PRESETS = ['#6750A4', '#006A6A', '#984061', '#825500', '#0061A4', '#3B5BA5'];

const PROVIDER_OPTIONS = [
  { id: 'auto', label: 'Auto' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Claude' },
  { id: 'ollama', label: 'Ollama' },
] as const;

function fmtDur(sec?: number): string {
  if (sec === undefined || sec === null) return '—';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m ${sec % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function fmtTime(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function fmtPct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

export default function App() {
  const [tab, setTab] = useState<Tab>('log');
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [llmStatus, setLlmStatus] = useState<LlmStatus | null>(null);
  const [session, setSession] = useState<import('../shared/types').FocusSession | null>(null);
  const [streak, setStreak] = useState(0);
  const [filter, setFilter] = useState<'all' | 'allowed' | 'blocked' | 'search'>('all');
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    const [log, an, st, llm, sum, sk] = await Promise.all([
      chrome.runtime.sendMessage({ type: 'GET_LOG', limit: 300 }),
      chrome.runtime.sendMessage({ type: 'GET_ANALYTICS', days: 14 }),
      chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }),
      chrome.runtime.sendMessage({ type: 'PROBE_LLM' }),
      chrome.runtime.sendMessage({ type: 'GET_LIVE_SUMMARY' }),
      chrome.runtime.sendMessage({ type: 'GET_STREAK' }),
    ]);
    if (log.ok) setEntries(log.entries);
    if (an.ok) setAnalytics(an.analytics);
    if (st.ok) setSettings(st.settings);
    if (llm.ok) setLlmStatus(llm.status);
    if (sum.ok) setSession(sum.summary?.session ?? null);
    if (sk.ok) setStreak(sk.streak ?? 0);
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

  const maxCatSeconds = Math.max(1, ...(analytics?.byCategory.map((c) => c.seconds) ?? [1]));
  const maxDaySeconds = Math.max(1, ...(analytics?.byDay.map((d) => d.seconds) ?? [1]));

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

  const endSession = useCallback(async () => {
    await chrome.runtime.sendMessage({ type: 'SET_FOCUS_MODE', mode: null });
    setSession(null);
  }, []);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((s) => (s ? { ...s, [key]: value } : s));
  }, []);

  const sessionElapsed = session
    ? Math.floor((Date.now() - session.startedAt) / 1000)
    : 0;

  const renderProviderFields = (p: ConcreteProvider) => {
    if (!settings) return null;
    const keyField = `${p}ApiKey` as keyof Settings;
    const modelField = `${p}Model` as keyof Settings;
    return (
      <div key={p} className="provider-block">
        <h4 className="provider-name">
          {p === 'gemini' ? 'Google Gemini' : p === 'openai' ? 'OpenAI (ChatGPT)' : p === 'anthropic' ? 'Anthropic (Claude)' : 'Local Ollama'}
        </h4>
        {p !== 'ollama' && (
          <Field label="API key">
            <input
              className="input mono"
              type="password"
              placeholder={p === 'gemini' ? 'AIza…' : p === 'openai' ? 'sk-…' : 'sk-ant-…'}
              value={(settings[keyField] as string) ?? ''}
              onChange={(e) => update(keyField, e.target.value)}
            />
          </Field>
        )}
        {p === 'ollama' && (
          <Field label="Server URL">
            <input
              className="input mono"
              value={settings.ollamaBaseUrl}
              onChange={(e) => update('ollamaBaseUrl', e.target.value)}
            />
          </Field>
        )}
        <Field label="Model">
          <ModelPicker
            provider={p}
            value={(settings[modelField] as string) ?? ''}
            onChange={(v) => update(modelField, v)}
          />
        </Field>
      </div>
    );
  };

  const visibleProviders: ConcreteProvider[] =
    settings?.provider === 'auto'
      ? ['gemini', 'openai', 'anthropic', 'ollama']
      : settings?.provider === 'ollama' || settings?.provider === 'gemini' || settings?.provider === 'openai' || settings?.provider === 'anthropic'
        ? [settings.provider as ConcreteProvider]
        : [];

  return (
    <div className="dash">
      <header className="dash-header">
        <div className="dash-logo">
          <BookOpen size={26} />
        </div>
        <div>
          <h1 className="dash-title">StudySlicer</h1>
          <p className="dash-sub">
            {session
              ? `${MODE_LABELS[session.mode]} session active · ${fmtDur(sessionElapsed)} engaged`
              : 'Activity audit · analytics · configuration'}
          </p>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          {streak > 0 && (
            <span className="chip chip-primary">
              <Flame size={13} /> {streak}d streak
            </span>
          )}
          {llmStatus && (
            <span
              className={`status-line chip ${
                llmStatus.reachable === true
                  ? 'chip-allowed'
                  : llmStatus.reachable === false
                    ? 'chip-blocked'
                    : 'chip-neutral'
              }`}
            >
              {llmStatus.reachable === true ? <Wifi size={13} /> : llmStatus.reachable === false ? <WifiOff size={13} /> : <RefreshCw size={13} />}
              {llmStatus.reachable === true ? `AI · ${llmStatus.provider}` : llmStatus.reachable === false ? 'AI offline' : 'AI …'}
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
        <motion.section className="card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            {(['all', 'search', 'allowed', 'blocked'] as const).map((f) => (
              <button key={f} className={`dash-tab ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)} style={{ padding: '6px 14px', fontSize: 12 }}>
                {f}
              </button>
            ))}
            <button className="btn btn-tonal" style={{ marginLeft: 'auto', padding: '6px 14px' }} onClick={() => void load()}>
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
          {filtered.length === 0 ? (
            <p className="muted" style={{ textAlign: 'center', padding: '32px 0' }}>
              No activity yet. Start a focus session — every search, prompt and study slice lands here.
            </p>
          ) : (
            <div className="log-list">
              {filtered.map((e, i) => (
                <motion.div key={`${e.timestamp}-${i}`} className="log-row" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ ...SPRING, delay: Math.min(i * 0.02, 0.3) }}>
                  {e.kind === 'search' ? (
                    <Search size={16} className="muted" />
                  ) : e.verdict === 'BLOCKED' ? (
                    <ShieldAlert size={16} style={{ color: 'var(--md-error, #ba1a1a)' }} />
                  ) : (
                    <CheckCircle2 size={16} style={{ color: 'var(--md-tertiary, #7d5260)' }} />
                  )}
                  <div className="log-main">
                    <div className="log-title">{e.query ? `“${e.query}”` : e.title || e.url}</div>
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
        <motion.div className="dash-grid" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
          <section className="card">
            <h3 style={{ marginTop: 0 }}>Study time by category · {analytics.days}d</h3>
            <p className="muted" style={{ fontSize: 12 }}>
              Engaged: <strong className="mono">{fmtDur(analytics.allowedSeconds)}</strong> ·{' '}
              Distracted: <strong className="mono">{fmtDur(analytics.blockedSeconds)}</strong> ·{' '}
              Block rate: <strong className="mono">{fmtPct(analytics.blockRate)}</strong> ·{' '}
              Searches today: <strong className="mono">{analytics.searchesToday}</strong>
            </p>
            <div style={{ marginTop: 18 }}>
              {analytics.byCategory.length === 0 && <p className="muted">No slices recorded in this window yet.</p>}
              {analytics.byCategory.map((c) => (
                <div className="bar-row" key={c.category}>
                  <span className="bar-label">{c.category}</span>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${(c.seconds / maxCatSeconds) * 100}%` }} />
                  </div>
                  <span className="bar-val mono">{fmtDur(c.seconds)} · {fmtPct(c.share)}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="card">
            <h3 style={{ marginTop: 0 }}>Daily breakdown</h3>
            {analytics.byDay.length === 0 && <p className="muted">No daily data yet.</p>}
            {analytics.byDay.map((d) => {
              const dayTotal = d.seconds || 1;
              return (
                <div key={d.date} style={{ marginBottom: 10 }}>
                  <div className="day-row" style={{ borderBottom: 'none', paddingBottom: 2 }}>
                    <span className="mono">{d.date}</span>
                    <span>
                      <span className="mono" style={{ color: 'var(--md-tertiary, #7d5260)' }}>{fmtDur(d.allowedSeconds)}</span>
                      {' / '}
                      <span className="mono" style={{ color: 'var(--md-error, #ba1a1a)' }}>{fmtDur(d.blockedSeconds)}</span>
                    </span>
                  </div>
                  <div className="bar-track" style={{ height: 8 }}>
                    <div className="bar-fill allowed" style={{ width: `${(d.allowedSeconds / dayTotal) * 100}%`, float: 'left' }} />
                    <div className="bar-fill blocked" style={{ width: `${(d.blockedSeconds / dayTotal) * 100}%`, float: 'left' }} />
                  </div>
                </div>
              );
            })}
            <p className="muted" style={{ fontSize: 11, marginTop: 12 }}>
              allowed (teal) / blocked (red) per day
            </p>
          </section>
        </motion.div>
      )}

      {tab === 'settings' && settings && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Focus session control */}
          <section className="card session-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="popup-logo" style={{ width: 40, height: 40 }}>
                <Lock size={20} />
              </div>
              <div style={{ flex: 1 }}>
                <h3 style={{ margin: 0 }}>
                  {session ? `${MODE_LABELS[session.mode]} session` : 'No active session'}
                </h3>
                <p className="muted" style={{ fontSize: 12, margin: '2px 0 0' }}>
                  {session
                    ? `Engaged ${fmtDur(sessionElapsed)} · ${session.mode === 'custom' && session.topics?.length ? session.topics.join(', ') : 'preset topics'}`
                    : 'Sessions can only be ended here — the popup has no exit.'}
                </p>
              </div>
              {session && (
                <HoldToConfirm
                  label="Hold to end"
                  holdMs={2500}
                  onConfirm={() => void endSession()}
                />
              )}
            </div>
          </section>

          {/* AI providers */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>
              <Sparkles size={16} style={{ verticalAlign: -2, marginRight: 6 }} />
              AI judge providers
            </h3>
            <Field label="Provider">
              <SegmentedControl
                options={PROVIDER_OPTIONS.map((p) => ({ id: p.id, label: p.label }))}
                value={settings.provider}
                onChange={(v) => update('provider', v)}
              />
            </Field>
            <p className="muted" style={{ fontSize: 12, marginTop: -6 }}>
              Auto tries Gemini → OpenAI → Anthropic → Ollama. The offline keyword cache keeps
              working when every provider is unreachable.
            </p>
            <div className="settings-grid" style={{ marginTop: 8 }}>
              {visibleProviders.map((p) => (
                <div key={p}>{renderProviderFields(p)}</div>
              ))}
            </div>
            <Field label="Strictness">
              <SegmentedControl
                options={[
                  { id: 'lenient', label: 'Lenient' },
                  { id: 'balanced', label: 'Balanced' },
                  { id: 'strict', label: 'Strict' },
                ]}
                value={settings.strictness}
                onChange={(v) => update('strictness', v as Strictness)}
              />
            </Field>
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
          </section>

          {/* Study configuration */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>Study configuration</h3>
            <Field label="Study topics" hint="Press Enter to add a topic chip. Used by Custom sessions and to expand the offline keyword cache.">
              <ChipInput
                values={settings.customTopics}
                onChange={(v) => update('customTopics', v)}
                suggestions={TOPIC_SUGGESTIONS}
                placeholder="Type a topic and press Enter…"
              />
            </Field>

            <Field label="Always-allowed presets" hint="These domains bypass AI blocking entirely — timers, calculators, dictionaries and official exam portals.">
              <div className="preset-grid">
                {ALLOW_PRESETS.map((p) => {
                  const on = settings.presetAllowlist.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`preset-chip ${on ? 'on' : ''}`}
                      onClick={() =>
                        update(
                          'presetAllowlist',
                          on
                            ? settings.presetAllowlist.filter((x) => x !== p.id)
                            : [...settings.presetAllowlist, p.id],
                        )
                      }
                      title={p.description}
                    >
                      {on ? '✓ ' : ''}{p.label}
                    </button>
                  );
                })}
              </div>
            </Field>

            <Field label="Custom always-allowed domains" hint="One domain per chip — e.g. khanacademy.org">
              <ChipInput
                values={settings.allowedDomains}
                onChange={(v) => update('allowedDomains', v)}
                placeholder="domain.com…"
              />
            </Field>

            <div className="settings-grid">
              <Field label="Theme" hint="Animated M3 Expressive switcher">
                <SegmentedControl
                  options={[
                    { id: 'light', label: 'Light' },
                    { id: 'dark', label: 'Dark' },
                    { id: 'system', label: 'Auto' },
                  ]}
                  value={settings.darkMode}
                  onChange={(v) => update('darkMode', v)}
                />
              </Field>
              <Field label="Theme Accent Color" hint="Generates your full Material 3 palette automatically.">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  {ACCENT_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`swatch ${settings.seedColor.toLowerCase() === c.toLowerCase() ? 'active' : ''}`}
                      style={{ background: c }}
                      onClick={() => update('seedColor', c)}
                      aria-label={`Accent ${c}`}
                    />
                  ))}
                  <input
                    type="color"
                    value={settings.seedColor}
                    onChange={(e) => update('seedColor', e.target.value)}
                    style={{ width: 40, height: 40, border: 'none', borderRadius: 12, cursor: 'pointer', background: 'none', padding: 0 }}
                    aria-label="Custom accent color"
                  />
                  <input
                    className="input mono"
                    style={{ width: 104 }}
                    value={settings.seedColor}
                    onChange={(e) => update('seedColor', e.target.value)}
                  />
                </div>
              </Field>
            </div>
          </section>
        </motion.div>
      )}
    </div>
  );
}
