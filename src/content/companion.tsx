import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, X } from 'lucide-react';
import companionCss from './companion.css?inline';
import type { CompanionState, Settings } from '../shared/types';
import { applyTheme, resolveMode } from '../shared/theme';
import { getSettings } from '../shared/settings';
import { setUiLanguage, t } from '../shared/i18n';

const SPRING = { type: 'spring' as const, stiffness: 700, damping: 47 };

function fmtDur(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function daysUntil(iso: string): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - Date.now()) / 86_400_000);
}

/** Nearest goal countdown: deadline, upcoming dates, or test exam dates. */
function nextGoalCountdown(state: CompanionState): { label: string; days: number } | null {
  const g = state.goal;
  if (!g) return null;
  const candidates: { label: string; iso: string }[] = [];
  if (g.deadline) candidates.push({ label: 'Deadline', iso: g.deadline });
  for (const d of g.dates ?? []) if (d.date) candidates.push({ label: d.label || 'Date', iso: d.date });
  for (const test of g.tests ?? []) if (test.examDate) candidates.push({ label: test.name, iso: test.examDate });
  let best: { label: string; days: number } | null = null;
  for (const c of candidates) {
    const days = daysUntil(c.iso);
    if (days === null || days < 0) continue;
    if (!best || days < best.days) best = { label: c.label, days };
  }
  return best;
}

function Mascot({ mood }: { mood: 'idle' | 'study' | 'reward' }) {
  return (
    <svg width="44" height="44" viewBox="0 0 48 48" aria-hidden>
      <motion.g
        animate={mood === 'idle' ? { y: [0, -2, 0] } : { y: [0, -4, 0] }}
        transition={{ duration: mood === 'idle' ? 3.2 : 1.6, repeat: Infinity, ease: 'easeInOut' }}
      >
        {/* body */}
        <rect x="10" y="16" width="28" height="24" rx="9" fill="var(--ds-navy)" />
        {/* belly */}
        <rect x="15" y="24" width="18" height="12" rx="6" fill="var(--ds-ochre)" opacity="0.9" />
        {/* eyes */}
        <circle cx="19" cy="21" r="2.2" fill="var(--surface)" />
        <circle cx="29" cy="21" r="2.2" fill="var(--surface)" />
        {/* book / study prop */}
        {mood === 'study' && (
          <motion.rect
            x="18" y="27" width="12" height="3" rx="1.5" fill="var(--surface)"
            animate={{ rotate: [-8, 8, -8] }}
            transition={{ duration: 2.4, repeat: Infinity }}
            style={{ transformOrigin: '24px 28px' }}
          />
        )}
        {mood === 'reward' && (
          <motion.path
            d="M24 8 l2 4 4 .6 -3 3 .8 4.4 -3.8-2 -3.8 2 .8-4.4 -3-3 4-.6 z"
            fill="var(--highlight)"
            animate={{ scale: [1, 1.25, 1], rotate: [0, 12, 0] }}
            transition={{ duration: 1.8, repeat: Infinity }}
            style={{ transformOrigin: '24px 14px' }}
          />
        )}
        {/* feet */}
        <rect x="14" y="40" width="7" height="4" rx="2" fill="var(--ds-navy)" />
        <rect x="27" y="40" width="7" height="4" rx="2" fill="var(--ds-navy)" />
      </motion.g>
    </svg>
  );
}

function CompanionCard({ state, onClose, onHint }: {
  state: CompanionState;
  onClose: () => void;
  onHint: () => void;
}) {
  const [imgIdx, setImgIdx] = useState(0);
  const [actionResult, setActionResult] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const imgs = state.dreamImages;
  const reward = state.pomodoro.rewardUntil > Date.now();
  const mood = reward ? 'reward' : state.session ? 'study' : 'idle';
  const countdown = nextGoalCountdown(state);
  const rewardShownMins = reward
    ? Math.ceil(((state.pomodoro.rewardUntil - Date.now()) * (state.pomodoro.rewardWarp || 1)) / 60000)
    : 0;

  return (
    <motion.div
      className="ss-comp-card"
      initial={{ opacity: 0, y: 12, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.97 }}
      transition={SPRING}
    >
      <div className="ss-comp-head">
        <span className="ss-comp-title">{t('studyCompanionTitle')}</span>
        <button className="ss-comp-x" onClick={onClose} aria-label={t('close')}><X size={13} /></button>
      </div>

      {imgs.length > 0 && (
        <button
          className="ss-dream"
          onClick={() => setImgIdx((i) => (i + 1) % imgs.length)}
          title={t('tapShuffle')}
        >
          <img src={imgs[imgIdx]} alt="Dream goal" />
          <span className="ss-dream-cap">
            {state.motto || 'Keep walking — your goal is waiting.'}
          </span>
        </button>
      )}
      {imgs.length === 0 && state.motto && (
        <p className="ss-dream-cap ss-dream-text">{state.motto}</p>
      )}

      <div className="ss-comp-stats">
        <div><span className="ds-ltr">{fmtDur(state.todayActiveSeconds)}</span><label>{t('today')}</label></div>
        <div><span className="ds-ltr">{state.streak}d</span><label>{t('streak')}</label></div>
        <div>
          <span className="ds-ltr">
            {reward ? `${rewardShownMins}m` : '—'}
          </span>
          <label>{reward ? t('reward') : t('next2525')}</label>
        </div>
      </div>
      {countdown && (
        <div className="ss-comp-countdown">
          <span className="ds-ltr">{countdown.days}d</span> {countdown.label}
        </div>
      )}
      {state.goal?.university && (
        <div className="ss-comp-goal">
          {state.goal.university}
          {state.goal.tests?.[0]?.targetScore ? ` · ${state.goal.tests[0].name} ${state.goal.tests[0].targetScore}` : ''}
        </div>
      )}

      <div className="ss-comp-actions">
        <button className="ss-comp-hint" onClick={onHint}>
          <Sparkles size={13} /> {t('studyHint')}
        </button>
        {(['explain', 'quiz', 'progress'] as const).map((a) => (
          <button
            key={a}
            className="ss-comp-hint"
            disabled={actionLoading !== null}
            onClick={async () => {
              setActionLoading(a);
              setActionResult('');
              try {
                const res = (await chrome.runtime.sendMessage({
                  type: 'COMPANION_ACTION',
                  action: a,
                  url: location.href,
                  title: document.title,
                })) as { ok: boolean; text?: string };
                if (res.ok && res.text) setActionResult(res.text);
              } catch { /* ignore */ }
              setActionLoading(null);
            }}
          >
            {actionLoading === a ? '…' : t(`companion${a[0].toUpperCase()}${a.slice(1)}`)}
          </button>
        ))}
      </div>
      {actionLoading && <div className="ss-comp-result">…</div>}
      {actionResult && <div className="ss-comp-result">{actionResult}</div>}
    </motion.div>
  );
}

function CompanionWidget({ settings }: { settings: Settings }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<CompanionState | null>(null);
  const [hint, setHint] = useState('');
  const [hintLoading, setHintLoading] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = (await chrome.runtime.sendMessage({ type: 'GET_COMPANION_STATE' })) as {
        ok: boolean;
        companion?: CompanionState;
      };
      if (res.ok && res.companion) setState(res.companion);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    void refresh();
    pollRef.current = setInterval(() => void refresh(), 15_000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [refresh]);

  const requestHint = useCallback(async () => {
    setHintLoading(true);
    setHint('');
    try {
      const res = (await chrome.runtime.sendMessage({ type: 'COMPANION_HINT' })) as {
        ok: boolean;
        hint?: string;
      };
      if (res.ok && res.hint) setHint(res.hint);
    } catch { /* ignore */ }
    setHintLoading(false);
  }, []);

  // Mount immediately — never gate the FAB on a successful state fetch.
  // The card fills in once GET_COMPANION_STATE resolves (or stays hidden
  // if there is genuinely no session).
  if (!settings.companionEnabled) return null;

  const reward = (state?.pomodoro.rewardUntil ?? 0) > Date.now();
  const mood = reward ? 'reward' : 'study';

  return (
    <div className="ss-comp-root">
      <AnimatePresence>
        {open && state?.session && (
          <CompanionCard
            state={state}
            onClose={() => setOpen(false)}
            onHint={() => void requestHint()}
          />
        )}
      </AnimatePresence>
      {hint && (
        <motion.div
          className="ss-hint-bubble"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          onClick={() => setHint('')}
        >
          {hint}
        </motion.div>
      )}
      <motion.button
        className={`ss-comp-fab ${reward ? 'reward' : ''}`}
        onClick={() => { setOpen((o) => !o); if (!open) void refresh(); }}
        whileTap={{ scale: 0.92 }}
        transition={SPRING}
        aria-label={t('studyCompanionTitle')}
        title={reward ? t('rewardBreak') : t('studyCompanionTitle')}
      >
        {reward && <span className="ss-comp-dot" />}
        <Mascot mood={mood} />
      </motion.button>
      {hintLoading && <span className="ss-comp-loading">…</span>}
    </div>
  );
}

// ── Shadow DOM host management ─────────────────────────────────────────────

const HOST_ID = 'studyslicer-companion-host';
let root: Root | null = null;
let hostEl: HTMLElement | null = null;
let currentSettings: Settings | null = null;

export async function mountCompanion(): Promise<void> {
  if (document.getElementById(HOST_ID)) return;
  const settings = await getSettings();
  currentSettings = settings;
  setUiLanguage(settings.language);
  const mode = resolveMode(settings.darkMode);

  hostEl = document.createElement('div');
  hostEl.id = HOST_ID;
  // Hardened positioning: page CSS can never hide or move the widget.
  hostEl.style.cssText =
    'display:block !important;position:fixed !important;bottom:20px !important;' +
    'inset-inline-end:16px;right:20px;z-index:2147483646 !important;' +
    'pointer-events:none;';
  const shadow = hostEl.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = companionCss;
  shadow.appendChild(styleEl);

  const mountPoint = document.createElement('div');
  mountPoint.style.cssText = 'pointer-events:auto;';
  shadow.appendChild(mountPoint);

  applyTheme(hostEl, {
    theme: settings.theme ?? 'academic',
    accent: settings.accent ?? 'navy',
    accentCustom: settings.accentCustom ?? '#1C2B4A',
    mode,
  });
  hostEl.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.appendChild(hostEl);
  root = createRoot(mountPoint);
  root.render(<CompanionWidget settings={settings} />);
}

export function hideCompanion(): void {
  if (root) {
    root.unmount();
    root = null;
  }
  hostEl?.remove();
  hostEl = null;
  currentSettings = null;
}

export function isCompanionMounted(): boolean {
  return !!document.getElementById(HOST_ID);
}

export { currentSettings };
