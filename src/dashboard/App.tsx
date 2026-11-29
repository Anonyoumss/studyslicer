import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Download,
  Flame,
  ImagePlus,
  Lock,
  Monitor,
  Moon,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  Sun,
  Trash2,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { ChipInput, Field, ModelPicker, SegmentedControl } from './components';
import {
  ALLOW_PRESETS,
  DOMAIN_SUGGESTIONS,
  MODE_LABELS,
  SESSION_END_REASONS,
  TOPIC_SUGGESTIONS,
} from '../shared/knowledge';
import { applyTheme, resolveMode } from '../shared/theme';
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

const ACCENT_OPTIONS = [
  { id: 'navy' as const, label: 'Academic Navy', hex: '#1C2B4A' },
  { id: 'ochre' as const, label: 'Warm Ochre', hex: '#B8823F' },
];

const PROVIDER_OPTIONS = [
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'ollama', label: 'Ollama Local' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic Claude' },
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
  const [endReason, setEndReason] = useState<string>('');
  const fileRef = useRef<HTMLInputElement>(null);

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

  // Live theme: re-apply tokens whenever dark mode / accent / language changes.
  useEffect(() => {
    if (!settings) return;
    applyTheme(document.documentElement, settings.accent, resolveMode(settings.darkMode));
    document.documentElement.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = settings.language === 'ar' ? 'ar' : 'en';
  }, [settings?.darkMode, settings?.accent, settings?.language]); // eslint-disable-line react-hooks/exhaustive-deps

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
    // Keep the legacy single-key field in sync with the rotation pool.
    const patch = { ...settings };
    if (patch.geminiApiKeys?.length) patch.geminiApiKey = patch.geminiApiKeys[0];
    await chrome.runtime.sendMessage({ type: 'SET_SETTINGS', settings: patch });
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
    if (!endReason) return;
    await chrome.runtime.sendMessage({ type: 'END_SESSION', reason: endReason });
    setSession(null);
    setEndReason('');
  }, [endReason]);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((s) => (s ? { ...s, [key]: value } : s));
  }, []);

  const sessionElapsed = session
    ? Math.floor((Date.now() - session.startedAt) / 1000)
    : 0;

  const addDreamImage = useCallback((dataUrl: string) => {
    setSettings((s) => {
      if (!s) return s;
      const imgs = s.companionDreamImages.filter((i) => !i.startsWith('data:'));
      const uploads = s.companionDreamImages.filter((i) => i.startsWith('data:'));
      if (uploads.length >= 6) return s;
      return { ...s, companionDreamImages: [...imgs, ...uploads, dataUrl] };
    });
  }, []);

  const onDreamFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') addDreamImage(reader.result);
    };
    reader.readAsDataURL(file);
  }, [addDreamImage]);

  const renderProviderFields = (p: ConcreteProvider) => {
    if (!settings) return null;
    const modelField = `${p}Model` as keyof Settings;
    return (
      <div key={p} className="provider-block">
        <h4 className="provider-name">
          {p === 'gemini' ? 'Google Gemini' : p === 'openai' ? 'OpenAI' : p === 'anthropic' ? 'Anthropic Claude' : 'Ollama Local'}
        </h4>
        {p === 'gemini' && (
          <Field label="API keys">
            <ChipInput
              values={settings.geminiApiKeys}
              onChange={(v) => {
                update('geminiApiKeys', v);
                if (v.length) update('geminiApiKey', v[0]);
              }}
              placeholder="AIza… — add multiple keys for automatic rotation"
            />
          </Field>
        )}
        {p === 'openai' && (
          <Field label="API key">
            <input
              className="input mono"
              type="password"
              placeholder="sk-…"
              value={settings.openaiApiKey}
              onChange={(e) => update('openaiApiKey', e.target.value)}
            />
          </Field>
        )}
        {p === 'anthropic' && (
          <Field label="API key">
            <input
              className="input mono"
              type="password"
              placeholder="sk-ant-…"
              value={settings.anthropicApiKey}
              onChange={(e) => update('anthropicApiKey', e.target.value)}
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
    settings?.provider === 'auto' || !settings?.provider
      ? ['gemini', 'ollama', 'openai', 'anthropic']
      : [settings.provider as ConcreteProvider];

  const dreamUrls = (settings?.companionDreamImages ?? []).filter((i) => !i.startsWith('data:'));
  const dreamUploads = (settings?.companionDreamImages ?? []).filter((i) => i.startsWith('data:'));

  return (
    <div className="dash">
      <header className="dash-header">
        <div className="dash-logo">
          <img src={chrome.runtime.getURL('icons/icon48.png')} alt="" />
        </div>
        <div>
          <h1 className="dash-title">StudySlicer</h1>
          <p className="dash-sub">
            {session
              ? `${MODE_LABELS[session.mode]} session · ${fmtDur(sessionElapsed)} engaged`
              : 'Activity log · analytics · settings'}
          </p>
        </div>
        <div style={{ marginInlineStart: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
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
          <Search size={14} style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
          Activity Log
        </button>
        <button className={`dash-tab ${tab === 'analytics' ? 'active' : ''}`} onClick={() => setTab('analytics')}>
          <BarChart3 size={14} style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
          Analytics
        </button>
        <button className={`dash-tab ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
          <Settings2 size={14} style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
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
            <button className="btn btn-tonal" style={{ marginInlineStart: 'auto', padding: '6px 14px' }} onClick={() => void load()}>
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
                    <ShieldAlert size={16} style={{ color: 'var(--danger)' }} />
                  ) : (
                    <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />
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
                  <span className="log-dur mono"><span className="ds-ltr">{fmtDur(e.durationSeconds)}</span></span>
                  <span className="log-time mono"><span className="ds-ltr">{fmtTime(e.timestamp)}</span></span>
                </motion.div>
              ))}
            </div>
          )}
        </motion.section>
      )}

      {tab === 'analytics' && analytics && (
        <motion.div className="dash-grid" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
          <section className="card">
            <h3 style={{ marginTop: 0 }}>Study time by category · <span className="ds-ltr">{analytics.days}d</span></h3>
            <p className="muted" style={{ fontSize: 12 }}>
              Engaged: <strong className="mono"><span className="ds-ltr">{fmtDur(analytics.allowedSeconds)}</span></strong> ·{' '}
              Distracted: <strong className="mono"><span className="ds-ltr">{fmtDur(analytics.blockedSeconds)}</span></strong> ·{' '}
              Block rate: <strong className="mono"><span className="ds-ltr">{fmtPct(analytics.blockRate)}</span></strong> ·{' '}
              Searches today: <strong className="mono"><span className="ds-ltr">{analytics.searchesToday}</span></strong>
            </p>
            <div style={{ marginTop: 18 }}>
              {analytics.byCategory.length === 0 && <p className="muted">No slices recorded in this window yet.</p>}
              {analytics.byCategory.map((c) => (
                <div className="bar-row" key={c.category}>
                  <span className="bar-label">{c.category}</span>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${(c.seconds / maxCatSeconds) * 100}%` }} />
                  </div>
                  <span className="bar-val mono"><span className="ds-ltr">{fmtDur(c.seconds)} · {fmtPct(c.share)}</span></span>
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
                    <span className="mono"><span className="ds-ltr">{d.date}</span></span>
                    <span>
                      <span className="mono" style={{ color: 'var(--success)' }}><span className="ds-ltr">{fmtDur(d.allowedSeconds)}</span></span>
                      {' / '}
                      <span className="mono" style={{ color: 'var(--danger)' }}><span className="ds-ltr">{fmtDur(d.blockedSeconds)}</span></span>
                    </span>
                  </div>
                  <div className="bar-track" style={{ height: 8 }}>
                    <div className="bar-fill allowed" style={{ width: `${(d.allowedSeconds / dayTotal) * 100}%`, float: 'left' }} />
                    <div className="bar-fill blocked" style={{ width: `${(d.blockedSeconds / dayTotal) * 100}%`, float: 'left' }} />
                  </div>
                </div>
              );
            })}
          </section>
        </motion.div>
      )}

      {tab === 'settings' && settings && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Focus session control */}
          <section className="card session-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div className="popup-logo" style={{ width: 40, height: 40 }}>
                <Lock size={18} />
              </div>
              <div style={{ flex: 1, minWidth: 200 }}>
                <h3 style={{ margin: 0 }}>
                  {session ? `${MODE_LABELS[session.mode]} session` : 'No active session'}
                </h3>
                <p className="muted" style={{ fontSize: 12, margin: '2px 0 0' }}>
                  {session
                    ? `Engaged ${fmtDur(sessionElapsed)} · ${session.mode === 'custom' && session.topics?.length ? session.topics.join(', ') : 'preset topics'}`
                    : 'Sessions end here only.'}
                </p>
              </div>
              {session && (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select
                    className="input"
                    style={{ width: 'auto', padding: '7px 10px', fontSize: 12 }}
                    value={endReason}
                    onChange={(e) => setEndReason(e.target.value)}
                  >
                    <option value="">End reason…</option>
                    {SESSION_END_REASONS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                  <button
                    className="btn btn-danger"
                    disabled={!endReason}
                    onClick={() => void endSession()}
                  >
                    End session
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* AI providers */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>
              <Sparkles size={16} style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
              AI provider
            </h3>
            <Field label="Provider">
              <select
                className="input"
                value={settings.provider === 'auto' ? 'gemini' : settings.provider}
                onChange={(e) => update('provider', e.target.value as Settings['provider'])}
              >
                {PROVIDER_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </Field>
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
            <h3 style={{ marginTop: 0 }}>Study topics</h3>
            <Field label="Custom topics">
              <ChipInput
                values={settings.customTopics}
                onChange={(v) => update('customTopics', v)}
                suggestions={TOPIC_SUGGESTIONS}
                placeholder="Type a topic and press Enter…"
              />
            </Field>

            <Field label="Always-allowed presets">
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

            <Field label="Custom always-allowed domains">
              <ChipInput
                values={settings.allowedDomains}
                onChange={(v) => update('allowedDomains', v)}
                suggestions={DOMAIN_SUGGESTIONS}
                placeholder="domain.com…"
              />
            </Field>
          </section>

          {/* Appearance */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>Appearance</h3>
            <div className="settings-grid">
              <Field label="Theme">
                <SegmentedControl
                  options={[
                    { id: 'light', label: 'Paper', icon: <Sun size={13} /> },
                    { id: 'dark', label: 'Slate', icon: <Moon size={13} /> },
                    { id: 'system', label: 'Auto', icon: <Monitor size={13} /> },
                  ]}
                  value={settings.darkMode}
                  onChange={(v) => update('darkMode', v)}
                />
              </Field>
              <Field label="Interface language">
                <SegmentedControl
                  options={[
                    { id: 'en', label: 'English' },
                    { id: 'ar', label: 'العربية' },
                  ]}
                  value={settings.language}
                  onChange={(v) => update('language', v)}
                />
              </Field>
            </div>
            <Field label="Brand accent">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {ACCENT_OPTIONS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className={`swatch ${settings.accent === a.id ? 'active' : ''}`}
                    style={{ background: a.hex }}
                    onClick={() => update('accent', a.id)}
                    aria-label={a.label}
                    title={a.label}
                  />
                ))}
                <span className="muted" style={{ fontSize: 12 }}>
                  {ACCENT_OPTIONS.find((a) => a.id === settings.accent)?.label}
                </span>
              </div>
            </Field>
          </section>

          {/* Quiet hours */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>Quiet hours</h3>
            <div className="quiet-row">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={settings.quietHours.enabled}
                  onChange={(e) =>
                    update('quietHours', { ...settings.quietHours, enabled: e.target.checked })
                  }
                />
                Auto-unlock sessions during quiet hours
              </label>
              {settings.quietHours.enabled && (
                <>
                  <input
                    type="time"
                    value={settings.quietHours.start}
                    onChange={(e) =>
                      update('quietHours', { ...settings.quietHours, start: e.target.value })
                    }
                  />
                  <span className="muted" style={{ fontSize: 12 }}>to</span>
                  <input
                    type="time"
                    value={settings.quietHours.end}
                    onChange={(e) =>
                      update('quietHours', { ...settings.quietHours, end: e.target.value })
                    }
                  />
                </>
              )}
            </div>
          </section>

          {/* Study companion */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>
              <Sparkles size={16} style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
              Study companion
            </h3>
            <div className="preset-grid" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`preset-chip ${settings.companionEnabled ? 'on' : ''}`}
                onClick={() => update('companionEnabled', !settings.companionEnabled)}
              >
                {settings.companionEnabled ? '✓ ' : ''}Corner companion enabled
              </button>
            </div>
            {settings.companionEnabled && (
              <>
                <Field label="Motivational line">
                  <input
                    className="input"
                    value={settings.companionMotto}
                    onChange={(e) => update('companionMotto', e.target.value)}
                    placeholder="Keep walking — KFUPM is waiting"
                  />
                </Field>
                <Field label="Dream goal photos">
                  <ChipInput
                    values={dreamUrls}
                    onChange={(v) => {
                      const uploads = settings.companionDreamImages.filter((i) => i.startsWith('data:'));
                      update('companionDreamImages', [...v, ...uploads]);
                    }}
                    placeholder="Image URL…"
                  />
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={onDreamFile}
                    />
                    <button type="button" className="btn btn-tonal" style={{ padding: '7px 14px', fontSize: 12 }} onClick={() => fileRef.current?.click()}>
                      <ImagePlus size={14} /> Upload photo
                    </button>
                    {dreamUploads.map((src, i) => (
                      <span key={i} style={{ position: 'relative', display: 'inline-block' }}>
                        <img
                          src={src}
                          alt=""
                          style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)' }}
                        />
                        <button
                          type="button"
                          aria-label="Remove photo"
                          onClick={() =>
                            update('companionDreamImages', [
                              ...dreamUrls,
                              ...dreamUploads.filter((_, j) => j !== i),
                            ])
                          }
                          style={{
                            position: 'absolute', top: -6, insetInlineEnd: -6,
                            width: 18, height: 18, borderRadius: '50%',
                            border: '1px solid var(--border)', background: 'var(--surface)',
                            color: 'var(--text)', cursor: 'pointer',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0,
                          }}
                        >
                          <X size={10} strokeWidth={3} />
                        </button>
                      </span>
                    ))}
                  </div>
                </Field>
              </>
            )}
          </section>
        </motion.div>
      )}
    </div>
  );
}
