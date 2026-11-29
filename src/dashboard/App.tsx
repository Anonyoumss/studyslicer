import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Download,
  Flame,
  FlaskConical,
  ImagePlus,
  KeyRound,
  Lock,
  Monitor,
  Moon,
  Plus,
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
  DREAM_TRACKS,
  KNOWN_TESTS,
  MODE_LABELS,
  TOPIC_SUGGESTIONS,
} from '../shared/knowledge';
import { applyTheme, resolveMode } from '../shared/theme';
import { setUiLanguage, t } from '../shared/i18n';
import { newEntryId } from '../shared/llm';
import type { LlmProvider, VaultProvider } from '../shared/types';
import type {
  Analytics,
  ApiEntry,
  ApiEntryStatus,
  CompanionState,
  DreamTest,
  LogEntry,
  LlmStatus,
  SessionMode,
  Settings,
  Strictness,
  UpcomingDate,
} from '../shared/types';

const SPRING = { type: 'spring' as const, stiffness: 700, damping: 47 };

type Tab = 'log' | 'analytics' | 'settings';

const PROVIDER_OPTIONS: { id: LlmProvider; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'ollama', label: 'Ollama' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Claude' },
];

const VAULT_PROVIDER_OPTIONS: { id: VaultProvider; label: string }[] = [
  { id: 'gemini', label: 'Gemini' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Claude' },
  { id: 'ollama', label: 'Ollama Local' },
  { id: 'custom-openai', label: 'Custom OpenAI-compatible' },
];

const ENTRY_STATUS_CLASS: Record<ApiEntryStatus, string> = {
  untested: 'chip-neutral',
  active: 'chip-allowed',
  'rate-limited': 'chip-highlight',
  invalid: 'chip-blocked',
};

const ENTRY_STATUS_KEY: Record<ApiEntryStatus, string> = {
  untested: 'entryStatusUntested',
  active: 'entryStatusActive',
  'rate-limited': 'entryStatusRateLimited',
  invalid: 'entryStatusInvalid',
};

function defaultModelFor(p: VaultProvider): string {
  switch (p) {
    case 'gemini': return 'gemini-3.1-flash-lite';
    case 'openai': return 'gpt-5.4-mini';
    case 'anthropic': return 'claude-sonnet-5-5';
    case 'ollama': return 'llama3.2';
    case 'custom-openai': return '';
  }
}

const THEME_OPTIONS = [
  { id: 'academic' as const, label: 'Tactile Academic' },
  { id: 'signal' as const, label: 'Counselor Signal' },
];

const ACCENT_OPTIONS = [
  { id: 'navy' as const, label: 'Navy', hex: '#1C2B4A' },
  { id: 'ochre' as const, label: 'Ochre', hex: '#B8823F' },
  { id: 'teal' as const, label: 'Teal', hex: '#0F6E6E' },
  { id: 'amber' as const, label: 'Amber', hex: '#C87D28' },
];

const POPUP_MODE_OPTIONS: { id: SessionMode; label: string }[] = [
  { id: 'sat', label: 'SAT' },
  { id: 'saat', label: 'SAAT (التحصيلي)' },
  { id: 'gat', label: 'GAT (القدرات)' },
  { id: 'kfupm', label: 'KFUPM Early' },
  { id: 'step', label: 'STEP' },
  { id: 'ielts', label: 'IELTS' },
  { id: 'toefl', label: 'TOEFL' },
  { id: 'custom', label: 'Custom' },
];

const END_REASON_MIN = 80;
const APP_VERSION = '0.0.8';

function daysUntil(iso: string): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - Date.now()) / 86_400_000);
}

/** Nearest upcoming deadline/date across goal settings → {label, days}. */
function nextCountdown(settings: Settings | null): { label: string; days: number } | null {
  if (!settings) return null;
  const candidates: { label: string; iso: string }[] = [];
  if (settings.applicationDeadline) {
    candidates.push({ label: t('applicationDeadline'), iso: settings.applicationDeadline });
  }
  for (const d of settings.upcomingDates ?? []) {
    if (d.date) candidates.push({ label: d.label || t('nextExam'), iso: d.date });
  }
  for (const test of settings.dreamTests ?? []) {
    if (test.examDate) candidates.push({ label: test.name, iso: test.examDate });
  }
  let best: { label: string; days: number } | null = null;
  for (const c of candidates) {
    const days = daysUntil(c.iso);
    if (days === null || days < 0) continue;
    if (!best || days < best.days) best = { label: c.label, days };
  }
  return best;
}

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
  const [companion, setCompanion] = useState<CompanionState | null>(null);
  const [hint, setHint] = useState('');
  const [hintLoading, setHintLoading] = useState(false);
  const [dreamImgIdx, setDreamImgIdx] = useState(0);
  const [streak, setStreak] = useState(0);
  const [filter, setFilter] = useState<'all' | 'allowed' | 'blocked' | 'search'>('all');
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [endReason, setEndReason] = useState('');
  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [newTestName, setNewTestName] = useState('');
  const [newTestCustom, setNewTestCustom] = useState('');
  const [exportKeys, setExportKeys] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const [log, an, st, llm, sum, sk, comp] = await Promise.all([
      chrome.runtime.sendMessage({ type: 'GET_LOG', limit: 300 }),
      chrome.runtime.sendMessage({ type: 'GET_ANALYTICS', days: 14 }),
      chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }),
      chrome.runtime.sendMessage({ type: 'PROBE_LLM' }),
      chrome.runtime.sendMessage({ type: 'GET_LIVE_SUMMARY' }),
      chrome.runtime.sendMessage({ type: 'GET_STREAK' }),
      chrome.runtime.sendMessage({ type: 'GET_COMPANION_STATE' }),
    ]);
    if (log.ok) setEntries(log.entries);
    if (an.ok) setAnalytics(an.analytics);
    if (st.ok) setSettings(st.settings);
    if (llm.ok) setLlmStatus(llm.status);
    if (sum.ok) setSession(sum.summary?.session ?? null);
    if (sk.ok) setStreak(sk.streak ?? 0);
    if (comp.ok) setCompanion(comp.companion ?? null);
  }, []);

  useEffect(() => {
    void load();
    void chrome.storage.local.get('lastSeenVersion').then((r) => {
      if (r.lastSeenVersion !== APP_VERSION) setShowWhatsNew(true);
    });
  }, [load]);

  const dismissWhatsNew = useCallback(() => {
    setShowWhatsNew(false);
    void chrome.storage.local.set({ lastSeenVersion: APP_VERSION });
  }, []);

  // Live theme: re-apply tokens whenever theme/accent/mode/language changes.
  useEffect(() => {
    if (!settings) return;
    setUiLanguage(settings.language);
    const paint = () =>
      applyTheme(document.documentElement, {
        theme: settings.theme ?? 'academic',
        accent: settings.accent ?? 'navy',
        accentCustom: settings.accentCustom ?? '#1C2B4A',
        mode: resolveMode(settings.darkMode),
      });
    paint();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', paint);
    document.documentElement.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = settings.language === 'ar' ? 'ar' : 'en';
    return () => mq.removeEventListener('change', paint);
  }, [settings?.theme, settings?.accent, settings?.accentCustom, settings?.darkMode, settings?.language]); // eslint-disable-line react-hooks/exhaustive-deps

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
    const patch = { ...settings };
    if (patch.geminiApiKeys?.length) patch.geminiApiKey = patch.geminiApiKeys[0];
    await chrome.runtime.sendMessage({ type: 'SET_SETTINGS', settings: patch });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    void chrome.runtime.sendMessage({ type: 'PROBE_LLM' }).then((r) => {
      if (r.ok) setLlmStatus(r.status);
    });
  }, [settings]);

  const requestHint = useCallback(async () => {
    setHintLoading(true);
    const r = (await chrome.runtime.sendMessage({ type: 'COMPANION_HINT' })) as {
      ok: boolean;
      hint?: string;
    };
    setHintLoading(false);
    if (r.ok && r.hint) setHint(r.hint);
  }, []);

  const testConnection = useCallback(async () => {
    setTesting(true);
    const r = (await chrome.runtime.sendMessage({ type: 'TEST_CONNECTION' })) as {
      ok: boolean;
      status?: LlmStatus;
    };
    if (r.ok && r.status) setLlmStatus(r.status);
    setTesting(false);
  }, []);

  const exportData = useCallback(async () => {
    const r = (await chrome.runtime.sendMessage({
      type: 'EXPORT_DATA',
      includeKeys: exportKeys,
    })) as { ok: boolean; data?: unknown };
    if (!r.ok || !r.data) return;
    const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studyslicer-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [exportKeys]);

  const importData = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const r = (await chrome.runtime.sendMessage({ type: 'IMPORT_DATA', data })) as {
        ok: boolean;
        result?: { slices: number; searches: number; learnings: number; dreamImages: number };
        error?: string;
      };
      if (r.ok) {
        alert(`${t('importDone')} — ${r.result?.slices ?? 0} slices, ${r.result?.searches ?? 0} searches, ${r.result?.learnings ?? 0} learnings.`);
        await load();
      } else {
        alert(r.error ?? t('importFailed'));
      }
    } catch {
      alert(t('importFailed'));
    }
  }, [load]);

  const clearData = useCallback(async () => {
    if (!confirm('Delete all slices, searches, verdict cache and learnings?')) return;
    await chrome.runtime.sendMessage({ type: 'CLEAR_DATA' });
    await load();
  }, [load]);

  const endSession = useCallback(async () => {
    if (endReason.trim().length < END_REASON_MIN) return;
    const r = (await chrome.runtime.sendMessage({ type: 'END_SESSION', reason: endReason.trim() })) as {
      ok: boolean;
      error?: string;
    };
    if (r.ok) {
      setSession(null);
      setEndReason('');
    } else if (r.error) {
      alert(r.error);
    }
  }, [endReason]);

  const suggestTopics = useCallback(async () => {
    if (!settings) return;
    setSuggesting(true);
    const r = (await chrome.runtime.sendMessage({ type: 'SUGGEST_TOPICS' })) as {
      ok: boolean;
      topics?: string[];
    };
    setSuggesting(false);
    if (r.ok && r.topics?.length) {
      const merged = [...settings.customTopics];
      for (const t of r.topics) {
        if (!merged.some((x) => x.toLowerCase() === t.toLowerCase())) merged.push(t);
      }
      setSettings({ ...settings, customTopics: merged.slice(0, 40) });
    }
  }, [settings]);

  const lookupDates = useCallback(async () => {
    if (!settings) return;
    setLookupLoading(true);
    const r = (await chrome.runtime.sendMessage({ type: 'LOOKUP_DATES' })) as {
      ok: boolean;
      dates?: { deadline: string; dates: { label: string; date: string }[] };
    };
    setLookupLoading(false);
    if (r.ok && r.dates) {
      setSettings({
        ...settings,
        applicationDeadline: r.dates.deadline || settings.applicationDeadline,
        upcomingDates: r.dates.dates.length ? r.dates.dates : settings.upcomingDates,
      });
    }
  }, [settings]);

  const applyDreamTrack = useCallback(
    (trackId: string) => {
      if (!settings) return;
      const tpl = DREAM_TRACKS.find((t) => t.id === trackId);
      const tests = tpl
        ? tpl.tests.map((t, i) => ({
            id: `t${Date.now()}${i}`,
            name: t.name,
            targetScore: t.targetScore,
            examDate: '',
          }))
        : settings.dreamTests;
      setSettings({ ...settings, dreamTrack: trackId, dreamTests: tests });
    },
    [settings],
  );

  const updateDreamTest = useCallback(
    (id: string, patch: Partial<DreamTest>) => {
      setSettings((s) =>
        s ? { ...s, dreamTests: s.dreamTests.map((t) => (t.id === id ? { ...t, ...patch } : t)) } : s,
      );
    },
    [],
  );

  const addDreamTest = useCallback(() => {
    const name = (newTestCustom.trim() || newTestName).trim();
    if (!name || !settings) return;
    if (settings.dreamTests.some((t) => t.name.toLowerCase() === name.toLowerCase())) return;
    setSettings({
      ...settings,
      dreamTests: [
        ...settings.dreamTests,
        { id: `t${Date.now()}`, name, targetScore: '', examDate: '' },
      ],
    });
    setNewTestCustom('');
  }, [newTestName, newTestCustom, settings]);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((s) => (s ? { ...s, [key]: value } : s));
  }, []);

  const togglePopupPreset = useCallback(
    (id: SessionMode) => {
      if (!settings) return;
      const cur = settings.popupPresets ?? [];
      if (cur.includes(id)) {
        update('popupPresets', cur.filter((m) => m !== id));
      } else if (cur.length < 4) {
        update('popupPresets', [...cur, id]);
      }
    },
    [settings, update],
  );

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

  // ── Unified API key vault ──────────────────────────────────────────────

  const updateEntry = useCallback((id: string, patch: Partial<ApiEntry>) => {
    setSettings((s) =>
      s ? { ...s, apiEntries: s.apiEntries.map((e) => (e.id === id ? { ...e, ...patch } : e)) } : s,
    );
  }, []);

  const addEntry = useCallback(() => {
    setSettings((s) => {
      if (!s) return s;
      const entry: ApiEntry = {
        id: newEntryId(),
        provider: 'gemini',
        apiKey: '',
        baseUrl: '',
        model: defaultModelFor('gemini'),
        enabled: true,
        status: 'untested',
      };
      return { ...s, apiEntries: [...s.apiEntries, entry] };
    });
  }, []);

  const removeEntry = useCallback((id: string) => {
    setSettings((s) => (s ? { ...s, apiEntries: s.apiEntries.filter((e) => e.id !== id) } : s));
  }, []);

  const [testingEntry, setTestingEntry] = useState<string | null>(null);
  const testEntry = useCallback(async (entry: ApiEntry) => {
    setTestingEntry(entry.id);
    const r = (await chrome.runtime.sendMessage({ type: 'TEST_API_ENTRY', entry })) as {
      ok: boolean;
      status?: ApiEntryStatus;
      error?: string;
    };
    setTestingEntry(null);
    updateEntry(entry.id, {
      status: r.status ?? 'invalid',
      lastError: r.ok ? undefined : r.error,
    });
  }, [updateEntry]);

  const dreamUrls = (settings?.companionDreamImages ?? []).filter((i) => !i.startsWith('data:'));
  const dreamUploads = (settings?.companionDreamImages ?? []).filter((i) => i.startsWith('data:'));
  const reasonLen = endReason.trim().length;
  const countdown = nextCountdown(settings);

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
              ? `${MODE_LABELS[session.mode]} ${t('sessionWord')} · ${fmtDur(sessionElapsed)} ${t('engagedShort')}`
              : t('readyNoSession')}
          </p>
        </div>
        <div style={{ marginInlineStart: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          {countdown && (
            <span className="chip chip-highlight" title={countdown.label}>
              <Flame size={13} /> {countdown.label} · <span className="ds-ltr">{countdown.days}d</span>
            </span>
          )}
          {streak > 0 && (
            <span className="chip chip-primary">
              <Flame size={13} /> {streak}{t('dayStreak')}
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
              {llmStatus.reachable === true
                ? `AI · ${llmStatus.provider}${llmStatus.model ? `/${llmStatus.model}` : ''}${llmStatus.detail ? ` (${llmStatus.detail})` : ''}`
                : llmStatus.reachable === false
                  ? 'AI offline'
                  : 'AI …'}
            </span>
          )}
        </div>
      </header>

      {showWhatsNew && (
        <motion.section className="card" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} style={{ borderColor: 'var(--highlight)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <h3 style={{ margin: '0 0 8px' }}>{t('whatsNew')}</h3>
              <ul style={{ margin: 0, paddingInlineStart: 20, fontSize: 13, color: 'var(--text-muted)' }}>
                <li>JSON backup: export/import settings, logs &amp; learnings (API keys opt-in only)</li>
                <li>Session start sweeps all open tabs — pre-existing distractions block instantly</li>
                <li>YouTube waits for the real video title before judging; universal input-box prompt inspector on every site</li>
                <li>AI status now shows the healthy vault entry (e.g. fallback · openai #2)</li>
                <li>Space/typing fixed inside the Focus Shield debate box</li>
              </ul>
            </div>
            <button className="btn btn-tonal" style={{ padding: '6px 14px', fontSize: 12, whiteSpace: 'nowrap' }} onClick={dismissWhatsNew}>
              {t('whatsNewDismiss')}
            </button>
          </div>
        </motion.section>
      )}

      <nav className="dash-tabs">
        <button className={`dash-tab ${tab === 'log' ? 'active' : ''}`} onClick={() => setTab('log')}>
          <Search size={14} style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
          {t('tabLog')}
        </button>
        <button className={`dash-tab ${tab === 'analytics' ? 'active' : ''}`} onClick={() => setTab('analytics')}>
          <BarChart3 size={14} style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
          {t('tabAnalytics')}
        </button>
        <button className={`dash-tab ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
          <Settings2 size={14} style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
          {t('tabSettings')}
        </button>
      </nav>

      {tab === 'log' && (
        <motion.section className="card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            {(['all', 'search', 'allowed', 'blocked'] as const).map((f) => (
              <button key={f} className={`dash-tab ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)} style={{ padding: '6px 14px', fontSize: 12 }}>
                {f === 'all' ? t('filterAll') : f === 'search' ? t('filterSearch') : f === 'allowed' ? t('filterAllowed') : t('filterBlocked')}
              </button>
            ))}
            <button className="btn btn-tonal" style={{ marginInlineStart: 'auto', padding: '6px 14px' }} onClick={() => void load()}>
              <RefreshCw size={13} /> {t('refresh')}
            </button>
          </div>
          {filtered.length === 0 ? (
            <p className="muted" style={{ textAlign: 'center', padding: '32px 0' }}>
              {t('noActivity')}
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
            <h3 style={{ marginTop: 0 }}>{t('studyTimeByCategory')} · <span className="ds-ltr">{analytics.days}d</span></h3>
            <p className="muted" style={{ fontSize: 12 }}>
              {t('engagedLbl')}: <strong className="mono"><span className="ds-ltr">{fmtDur(analytics.allowedSeconds)}</span></strong> ·{' '}
              {t('distractedLbl')}: <strong className="mono"><span className="ds-ltr">{fmtDur(analytics.blockedSeconds)}</span></strong> ·{' '}
              {t('blockRate')}: <strong className="mono"><span className="ds-ltr">{fmtPct(analytics.blockRate)}</span></strong> ·{' '}
              {t('searchesLbl')}: <strong className="mono"><span className="ds-ltr">{analytics.searchesToday}</span></strong>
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
            <h3 style={{ marginTop: 0 }}>{t('dailyBreakdown')}</h3>
            {analytics.byDay.length === 0 && <p className="muted">{t('noDailyData')}</p>}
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
                  {session ? `${MODE_LABELS[session.mode]} ${t('sessionWord')}` : t('noActiveSession')}
                </h3>
                <p className="muted" style={{ fontSize: 12, margin: '2px 0 0' }}>
                  {session
                    ? `${t('engagedLbl')} ${fmtDur(sessionElapsed)} · ${session.mode === 'custom' && session.topics?.length ? session.topics.join(', ') : 'preset topics'}`
                    : t('sessionsEndHere')}
                </p>
              </div>
            </div>
            {session && (
              <div style={{ marginTop: 14 }}>
                <Field label={t('endReasonPlaceholder')}>
                  <textarea
                    className="input"
                    rows={3}
                    value={endReason}
                    onChange={(e) => setEndReason(e.target.value)}
                    onPaste={(e) => e.preventDefault()}
                    onCopy={(e) => e.preventDefault()}
                    placeholder={t('endReasonPlaceholder')}
                    style={{ resize: 'vertical', minHeight: 72 }}
                  />
                </Field>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
                  <span className="muted" style={{ fontSize: 12 }} dir="ltr">
                    {reasonLen}/{END_REASON_MIN} {t('moreChars')}
                  </span>
                  <button
                    className="btn btn-danger"
                    style={{ marginInlineStart: 'auto' }}
                    disabled={reasonLen < END_REASON_MIN}
                    onClick={() => void endSession()}
                  >
                    {t('endSession')}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Focus rhythm (Pomodoro) */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>{t('pomodoroMode')}</h3>
            <Field label={t('pomodoroMode')}>
              <SegmentedControl
                options={[
                  { id: 'adaptive', label: t('adaptiveMode') },
                  { id: 'standard', label: t('standardMode') },
                ]}
                value={settings.pomodoroMode ?? 'adaptive'}
                onChange={(v) => update('pomodoroMode', v)}
              />
            </Field>
            <p className="muted" style={{ fontSize: 12, margin: 0 }}>
              Adaptive: 25:00 study, break shown as 05:00 but really 3:00, then 20:00 study / 02:00 micro-break rhythm.
            </p>
          </section>

          {/* AI provider — sliding pill selector */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>
              <Sparkles size={16} style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
              {t('aiProvider')}
            </h3>
            <Field label={t('provider')}>
              <SegmentedControl
                options={PROVIDER_OPTIONS.map((p) => ({
                  id: p.id,
                  label: p.id === 'auto' ? t('providerAuto') : p.label,
                }))}
                value={settings.provider ?? 'auto'}
                onChange={(v) => update('provider', v)}
              />
            </Field>

            {/* Unified API key vault */}
            <Field label={t('apiVault')}>
              <p className="muted" style={{ fontSize: 12, margin: '0 0 10px' }}>{t('apiVaultHint')}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(settings.apiEntries ?? []).map((entry, idx) => (
                  <div
                    key={entry.id}
                    className="card"
                    style={{ padding: 12, border: '1px solid var(--border)', borderRadius: 16, background: 'var(--bg-sunken, var(--bg))' }}
                  >
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
                      <span className="mono muted" style={{ fontSize: 11 }}>#{idx + 1}</span>
                      <select
                        className="input"
                        style={{ width: 'auto', padding: '5px 8px', fontSize: 12 }}
                        value={entry.provider}
                        onChange={(e) => {
                          const p = e.target.value as VaultProvider;
                          updateEntry(entry.id, { provider: p, model: entry.model || defaultModelFor(p) });
                        }}
                        aria-label={t('provider')}
                      >
                        {VAULT_PROVIDER_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id}>{o.label}</option>
                        ))}
                      </select>
                      <span className={`chip ${ENTRY_STATUS_CLASS[entry.status ?? 'untested']}`} style={{ fontSize: 10 }}>
                        {t(ENTRY_STATUS_KEY[entry.status ?? 'untested'])}
                      </span>
                      <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-tonal"
                          style={{ padding: '4px 10px', fontSize: 11 }}
                          disabled={testingEntry === entry.id}
                          onClick={() => void testEntry(entry)}
                        >
                          {testingEntry === entry.id ? <RefreshCw size={11} /> : <FlaskConical size={11} />}
                          {t('testEntry')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ padding: '4px 8px', fontSize: 11 }}
                          onClick={() => removeEntry(entry.id)}
                          aria-label={t('removeEntry')}
                        >
                          <X size={11} />
                        </button>
                      </span>
                    </div>
                    <div className="settings-grid" style={{ gap: 8 }}>
                      {entry.provider !== 'ollama' && (
                        <input
                          className="input mono"
                          type={entry.provider === 'custom-openai' ? 'text' : 'password'}
                          placeholder={
                            entry.provider === 'custom-openai'
                              ? 'API key (optional)'
                              : 'API key…'
                          }
                          value={entry.apiKey}
                          onChange={(e) => updateEntry(entry.id, { apiKey: e.target.value, status: 'untested' })}
                        />
                      )}
                      {entry.provider === 'custom-openai' && (
                        <input
                          className="input mono"
                          placeholder="https://openrouter.ai/api/v1"
                          value={entry.baseUrl}
                          onChange={(e) => updateEntry(entry.id, { baseUrl: e.target.value, status: 'untested' })}
                        />
                      )}
                      {entry.provider === 'ollama' && (
                        <input
                          className="input mono"
                          placeholder="http://localhost:11434"
                          value={entry.apiKey || entry.baseUrl}
                          onChange={(e) => updateEntry(entry.id, { apiKey: e.target.value, baseUrl: '', status: 'untested' })}
                        />
                      )}
                      <ModelPicker
                        provider={entry.provider === 'custom-openai' ? 'openai' : entry.provider}
                        value={entry.model}
                        onChange={(v) => updateEntry(entry.id, { model: v })}
                      />
                    </div>
                    {entry.lastError && (
                      <p className="muted" style={{ fontSize: 11, margin: '6px 0 0' }}>
                        <XCircle size={11} style={{ verticalAlign: -1 }} /> {entry.lastError}
                      </p>
                    )}
                  </div>
                ))}
                <button type="button" className="btn btn-tonal" style={{ alignSelf: 'flex-start', padding: '7px 14px', fontSize: 12 }} onClick={addEntry}>
                  <Plus size={13} /> {t('addKey')}
                </button>
                {(settings.apiEntries ?? []).length === 0 && (
                  <p className="muted" style={{ fontSize: 12, margin: 0 }}>
                    <KeyRound size={12} style={{ verticalAlign: -1 }} /> No keys yet — the offline topic blocker still works. Add a key for AI classification.
                  </p>
                )}
              </div>
            </Field>

            <Field label={t('strictness')}>
              <SegmentedControl
                options={[
                  { id: 'lenient', label: t('lenient') },
                  { id: 'balanced', label: t('balanced') },
                  { id: 'strict', label: t('strict') },
                ]}
                value={settings.strictness}
                onChange={(v) => update('strictness', v as Strictness)}
              />
            </Field>
            <div className="divider" />
            <div className="settings-actions">
              <button className="btn btn-primary" onClick={() => void saveSettings()}>
                {saved ? <CheckCircle2 size={15} /> : <Download size={15} />}
                {saved ? t('saved') : t('saveSettings')}
              </button>
              <button className="btn btn-tonal" onClick={() => void testConnection()} disabled={testing}>
                {testing ? <RefreshCw size={15} /> : <Activity size={15} />}
                {testing ? t('testing') : t('testAi')}
              </button>
              <button className="btn btn-danger" onClick={() => void clearData()}>
                <Trash2 size={15} /> {t('clearData')}
              </button>
            </div>
            {llmStatus?.lastError && (
              <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
                <XCircle size={12} style={{ verticalAlign: -1 }} /> {llmStatus.lastError}
              </p>
            )}
          </section>

          {/* Data backup */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>{t('exportData')}</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={exportKeys}
                  onChange={(e) => setExportKeys(e.target.checked)}
                />
                {t('includeKeys')}
              </label>
              <button className="btn btn-tonal" style={{ padding: '7px 14px', fontSize: 12 }} onClick={() => void exportData()}>
                <Download size={13} /> {t('exportData')}
              </button>
              <input
                ref={importRef}
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={(e) => void importData(e)}
              />
              <button className="btn btn-tonal" style={{ padding: '7px 14px', fontSize: 12 }} onClick={() => importRef.current?.click()}>
                <RefreshCw size={13} /> {t('importData')}
              </button>
            </div>
            <p className="muted" style={{ fontSize: 11, margin: '8px 0 0' }}>
              Exports settings, topics, learnings, dream images and study logs. API keys are excluded unless you opt in — keep backups private either way.
            </p>
          </section>

          {/* Study configuration */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>{t('studyTopics')}</h3>
            <Field label={t('customTopics')}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <ChipInput
                    values={settings.customTopics}
                    onChange={(v) => update('customTopics', v)}
                    suggestions={TOPIC_SUGGESTIONS}
                    placeholder={t('addTopicPh')}
                  />
                </div>
                <button
                  className="btn btn-tonal"
                  style={{ padding: '8px 14px', fontSize: 12, whiteSpace: 'nowrap' }}
                  disabled={suggesting}
                  onClick={() => void suggestTopics()}
                  title="Generate topics from your recent study history via your AI provider"
                >
                  <Sparkles size={13} /> {suggesting ? t('suggesting') : t('suggestTopics')}
                </button>
              </div>
            </Field>

            <Field label={t('customAllowedKeywords')}>
              <ChipInput
                values={settings.customAllowedKeywords ?? []}
                onChange={(v) => update('customAllowedKeywords', v)}
                placeholder={t('addTopicPh')}
              />
              <p className="muted" style={{ fontSize: 11, margin: '6px 0 0' }}>{t('customKeywordsHint')}</p>
            </Field>

            <Field label={t('popupPresetsLbl')}>
              <p className="muted" style={{ fontSize: 12, margin: '0 0 8px' }}>{t('popupPresetsHint')}</p>
              <div className="preset-grid">
                {POPUP_MODE_OPTIONS.map((m) => {
                  const on = (settings.popupPresets ?? []).includes(m.id);
                  const full = !on && (settings.popupPresets ?? []).length >= 4;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`preset-chip ${on ? 'on' : ''}`}
                      disabled={full}
                      onClick={() => togglePopupPreset(m.id)}
                      style={full ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                    >
                      {on ? '✓ ' : ''}{m.label}
                    </button>
                  );
                })}
              </div>
            </Field>

            <Field label={t('alwaysAllowed')}>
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
                      title={`${p.description} — e.g. ${p.domains.slice(0, 3).join(', ')}`}
                    >
                      {on ? '✓ ' : ''}{p.label}
                    </button>
                  );
                })}
              </div>
            </Field>

            <Field label={t('customAllowedDomains')}>
              <ChipInput
                values={settings.allowedDomains}
                onChange={(v) => update('allowedDomains', v)}
                suggestions={DOMAIN_SUGGESTIONS}
                placeholder={t('domainPh')}
              />
            </Field>
          </section>

          {/* Dream goal profile — multi-test admissions builder */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>
              <Sparkles size={16} style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
              {t('dreamUniversity')}
            </h3>
            <div className="settings-grid">
              <Field label={t('dreamUniversity')}>
                <input
                  className="input"
                  value={settings.dreamUniversity}
                  onChange={(e) => update('dreamUniversity', e.target.value)}
                  placeholder={t('dreamUniPh')}
                />
              </Field>
              <Field label={t('universityTemplates')}>
                <select
                  className="input"
                  value={settings.dreamTrack ?? ''}
                  onChange={(e) => applyDreamTrack(e.target.value)}
                >
                  <option value="">Custom (no template)</option>
                  {DREAM_TRACKS.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>{tpl.label}</option>
                  ))}
                </select>
              </Field>
            </div>

            <Field label="Required tests">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(settings.dreamTests ?? []).map((test) => (
                  <div key={test.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ flex: '1 1 180px', fontSize: 13, fontWeight: 600, minWidth: 140 }}>{test.name}</span>
                    <input
                      className="input"
                      style={{ width: 110, padding: '6px 10px', fontSize: 12 }}
                      value={test.targetScore}
                      onChange={(e) => updateDreamTest(test.id, { targetScore: e.target.value })}
                      placeholder={t('dreamScorePh')}
                      aria-label={t('targetScoreLbl')}
                    />
                    <input
                      className="input"
                      type="date"
                      style={{ width: 150, padding: '6px 10px', fontSize: 12 }}
                      value={test.examDate}
                      onChange={(e) => updateDreamTest(test.id, { examDate: e.target.value })}
                      aria-label={t('examDateLbl')}
                    />
                    <button
                      type="button"
                      className="btn btn-tonal"
                      style={{ padding: '5px 10px', fontSize: 11 }}
                      onClick={() => update('dreamTests', settings.dreamTests.filter((x) => x.id !== test.id))}
                      aria-label={t('removeTest')}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                  <select
                    className="input"
                    style={{ flex: '1 1 180px' }}
                    value={newTestName}
                    onChange={(e) => { setNewTestName(e.target.value); setNewTestCustom(''); }}
                  >
                    <option value="">{t('addTest')}…</option>
                    {KNOWN_TESTS.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <input
                    className="input"
                    style={{ flex: '1 1 140px' }}
                    value={newTestCustom}
                    onChange={(e) => setNewTestCustom(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addDreamTest(); } }}
                    placeholder={t('customTestPh')}
                  />
                  <button type="button" className="btn btn-tonal" style={{ padding: '7px 14px', fontSize: 12 }} onClick={addDreamTest}>
                    {t('addTest')}
                  </button>
                </div>
              </div>
            </Field>

            <div className="settings-grid">
              <Field label={t('applicationDeadline')}>
                <input
                  className="input"
                  type="date"
                  value={settings.applicationDeadline}
                  onChange={(e) => update('applicationDeadline', e.target.value)}
                />
              </Field>
            </div>
            <Field label={t('upcomingDates')}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(settings.upcomingDates ?? []).map((d, i) => (
                  <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      className="input"
                      style={{ flex: '1 1 160px' }}
                      value={d.label}
                      placeholder="e.g. GAT registration"
                      onChange={(e) =>
                        update('upcomingDates', settings.upcomingDates.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
                      }
                    />
                    <input
                      className="input"
                      type="date"
                      style={{ width: 150 }}
                      value={d.date}
                      onChange={(e) =>
                        update('upcomingDates', settings.upcomingDates.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-tonal"
                      style={{ padding: '5px 10px', fontSize: 11 }}
                      onClick={() => update('upcomingDates', settings.upcomingDates.filter((_, j) => j !== i))}
                      aria-label={t('removeTest')}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-tonal"
                    style={{ padding: '7px 14px', fontSize: 12 }}
                    onClick={() => update('upcomingDates', [...settings.upcomingDates, { label: '', date: '' }])}
                  >
                    {t('addDate')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '7px 14px', fontSize: 12 }}
                    disabled={lookupLoading}
                    onClick={() => void lookupDates()}
                    title={t('lookupDatesHint')}
                  >
                    <Sparkles size={13} /> {lookupLoading ? t('suggesting') : t('lookupDates')}
                  </button>
                </div>
                <p className="muted" style={{ fontSize: 11, margin: 0 }}>{t('lookupDatesHint')}</p>
              </div>
            </Field>
            <p className="muted" style={{ fontSize: 12, margin: '0 0 12px' }}>
              Campus images for your university are fetched from Wikimedia Commons and cached locally in IndexedDB (instant offline). Add your own URLs or uploads as backup. The companion generates a fresh motivational line from your goal via your AI provider.
            </p>
            <Field label={t('motivationalLine')}>
              <ChipInput
                values={settings.companionMotto ? settings.companionMotto.split('\n').filter(Boolean) : []}
                onChange={(v) => update('companionMotto', v.join('\n'))}
                placeholder={t('motivationalPh')}
              />
            </Field>
            <Field label={t('dreamPhotos')}>
              <ChipInput
                values={dreamUrls}
                onChange={(v) => {
                  const uploads = settings.companionDreamImages.filter((i) => i.startsWith('data:'));
                  update('companionDreamImages', [...v, ...uploads]);
                }}
                placeholder={t('imageUrlPh')}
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
                  <ImagePlus size={14} /> {t('uploadPhoto')}
                </button>
                {dreamUploads.map((src, i) => (
                  <span key={i} style={{ position: 'relative', display: 'inline-block' }}>
                    <img
                      src={src}
                      alt=""
                      style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 12, border: '1px solid var(--border)' }}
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
          </section>

          {/* Appearance */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>{t('appearance')}</h3>
            <div className="settings-grid">
              <Field label={t('theme')}>
                <SegmentedControl
                  options={[
                    { id: 'light', label: t('light'), icon: <Sun size={13} /> },
                    { id: 'dark', label: t('dark'), icon: <Moon size={13} /> },
                    { id: 'system', label: t('auto'), icon: <Monitor size={13} /> },
                  ]}
                  value={settings.darkMode}
                  onChange={(v) => update('darkMode', v)}
                />
              </Field>
              <Field label={t('interfaceLanguage')}>
                <SegmentedControl
                  options={[
                    { id: 'en', label: 'English' },
                    { id: 'ar', label: 'العربية' },
                  ]}
                  value={settings.language}
                  onChange={(v) => {
                    // Atomic switch: i18n module + dir/lang flip in the SAME
                    // handler so strings and direction change on first click.
                    setUiLanguage(v);
                    document.documentElement.dir = v === 'ar' ? 'rtl' : 'ltr';
                    document.documentElement.lang = v;
                    update('language', v);
                  }}
                />
              </Field>
              <Field label={t('surfaceTheme')}>
                <SegmentedControl
                  options={THEME_OPTIONS.map((o) => ({ id: o.id, label: o.label }))}
                  value={settings.theme ?? 'academic'}
                  onChange={(v) => update('theme', v)}
                />
              </Field>
            </div>
            <Field label={t('brandAccent')}>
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
                <button
                  type="button"
                  className={`swatch ${settings.accent === 'custom' ? 'active' : ''}`}
                  style={{
                    background: `conic-gradient(#1C2B4A, #B8823F, #0F6E6E, #C87D28, #1C2B4A)`,
                  }}
                  onClick={() => update('accent', 'custom')}
                  aria-label={t('customColor')}
                  title={t('customColor')}
                />
                {settings.accent === 'custom' && (
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(settings.accentCustom) ? settings.accentCustom : '#1C2B4A'}
                    onChange={(e) => update('accentCustom', e.target.value)}
                    style={{ width: 36, height: 36, borderRadius: '50%', border: '1px solid var(--border)', background: 'none', padding: 0, cursor: 'pointer' }}
                    aria-label={t('customColor')}
                  />
                )}
                <span className="muted" style={{ fontSize: 12 }}>
                  {settings.accent === 'custom' ? settings.accentCustom : ACCENT_OPTIONS.find((a) => a.id === settings.accent)?.label}
                </span>
              </div>
            </Field>
          </section>

          {/* Study companion */}
          <section className="card">
            <h3 style={{ marginTop: 0 }}>
              <Sparkles size={16} style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
              {t('studyCompanion')}
            </h3>
            <div className="preset-grid" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className={`preset-chip ${settings.companionEnabled ? 'on' : ''}`}
                onClick={() => update('companionEnabled', !settings.companionEnabled)}
              >
                {settings.companionEnabled ? '✓ ' : ''}{t('companionEnabled')}
              </button>
            </div>

            {/* Live companion preview — mirrors the on-page widget */}
            <Field label={t('companionPreview')}>
              <div
                className="card"
                style={{
                  padding: 14,
                  border: '1px solid var(--border)',
                  borderRadius: 20,
                  background: 'var(--surface)',
                  display: 'flex',
                  gap: 12,
                  alignItems: 'flex-start',
                }}
              >
                {(() => {
                  const imgs = companion?.dreamImages ?? [];
                  const img = imgs.length ? imgs[dreamImgIdx % imgs.length] : null;
                  return img ? (
                    <img
                      src={img}
                      alt=""
                      onClick={() => setDreamImgIdx((i) => i + 1)}
                      title={t('tapShuffle')}
                      style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 14, border: '1px solid var(--border)', cursor: 'pointer', flexShrink: 0 }}
                    />
                  ) : (
                    <div
                      className="popup-logo"
                      style={{ width: 56, height: 56, borderRadius: 14, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Sparkles size={22} />
                    </div>
                  );
                })()}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>
                    {companion?.motto || companion?.userMotto || t('studyCompanionTitle')}
                  </div>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 8 }}>
                    {companion?.session
                      ? `${MODE_LABELS[companion.session.mode]} · ${fmtDur(companion.todayActiveSeconds ?? 0)}`
                      : t('readyNoSession')}
                    {companion?.streak ? ` · ${companion.streak}${t('dayStreak')}` : ''}
                  </div>
                  {hint && (
                    <p style={{ fontSize: 12, margin: '0 0 8px', color: 'var(--text)' }}>{hint}</p>
                  )}
                  <button
                    type="button"
                    className="btn btn-tonal"
                    style={{ padding: '5px 12px', fontSize: 11 }}
                    disabled={hintLoading}
                    onClick={() => void requestHint()}
                  >
                    {hintLoading ? <RefreshCw size={11} /> : <Sparkles size={11} />} {t('studyHint')}
                  </button>
                </div>
              </div>
            </Field>
          </section>

          <p className="muted" style={{ fontSize: 12, textAlign: 'center' }}>
            <a href="privacy.html" target="_blank" rel="noreferrer">{t('privacyPolicy')}</a>
            {' · '}
            <a href="terms.html" target="_blank" rel="noreferrer">{t('termsOfService')}</a>
          </p>
        </motion.div>
      )}
    </div>
  );
}
