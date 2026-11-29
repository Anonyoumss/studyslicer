import { useCallback, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { motion } from 'framer-motion';
import { ShieldAlert, Flame, ArrowLeft, Lock, Loader2 } from 'lucide-react';
import overlayCss from './overlay.css?inline';
import { applyTheme, resolveMode } from '../shared/theme';
import { getSettings } from '../shared/settings';
import { setUiLanguage, t } from '../shared/i18n';
import type { Category } from '../shared/types';

const MIN_DEBATE_CHARS = 30;
const SPRING_SLOW = { type: 'spring' as const, stiffness: 300, damping: 35 };
const SPRING_FAST = { type: 'spring' as const, stiffness: 1400, damping: 67 };

type PassKind = 'study' | 'emergency';

interface OverlayProps {
  reason: string;
  category: Category;
  streak: number;
}

function BlockerOverlay({ reason, category, streak }: OverlayProps) {
  const [sentence, setSentence] = useState('');
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<PassKind | null>(null);
  const [aiOffline, setAiOffline] = useState(false);

  const canDebate = sentence.trim().length >= MIN_DEBATE_CHARS && !busy && !aiOffline;

  const blockEditingKeys = useCallback((e: React.ClipboardEvent | React.DragEvent) => {
    e.preventDefault();
  }, []);

  // Offline → debate is disabled entirely so it cannot be gamed with text.
  useEffect(() => {
    void chrome.runtime
      .sendMessage({ type: 'GET_LLM_STATUS' })
      .then((r) => {
        const st = (r as { ok: boolean; status?: { reachable: boolean | null } }).status;
        if (st && st.reachable === false) setAiOffline(true);
      })
      .catch(() => {});
  }, []);

  const handlePass = useCallback(
    async (kind: PassKind) => {
      if (!canDebate) return;
      setBusy(kind);
      setError('');
      setReply('');
      try {
        const res = (await chrome.runtime.sendMessage({
          type: 'REQUEST_PASS',
          url: location.href,
          title: document.title,
          text: sentence.trim(),
          kind,
        })) as {
          ok: boolean;
          granted?: boolean;
          reply?: string;
          error?: string;
          offline?: boolean;
        };
        if (res.offline) {
          setAiOffline(true);
          setError(t('passOffline'));
        } else if (res.ok && res.granted) {
          // Background grants the pass and sends HIDE_BLOCK.
          setReply(res.reply ?? '');
        } else {
          setReply(res.reply ?? '');
          setError(res.error ?? '');
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Request failed.');
      }
      setBusy(null);
    },
    [canDebate, sentence],
  );

  return (
    <motion.div
      className="ss-overlay-root"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={SPRING_SLOW}
      role="alertdialog"
      aria-modal="true"
    >
      <motion.div
        className="ss-card"
        initial={{ scale: 0.92, y: 24 }}
        animate={{ scale: 1, y: 0 }}
        transition={SPRING_SLOW}
        onKeyDown={(e) => {
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
        }}
        onKeyUp={(e) => {
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
        }}
        onKeyPress={(e) => {
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
        }}
      >
        <div className="ss-icon-wrap">
          <ShieldAlert size={40} strokeWidth={1.75} />
        </div>
        <h1 className="ss-title">Focus Shield</h1>
        <p className="ss-sub">
          {t('offTopicFor').replace('{category}', category)}
        </p>
        <p className="ss-reason">{reason}</p>

        {streak > 0 && (
          <div className="ss-streak">
            <Flame size={16} />
            <span>{streak}{t('dayStreak')}</span>
          </div>
        )}

        <div className="ss-actions">
          <motion.button
            className="ss-btn ss-btn-primary"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_FAST}
            onClick={() => window.history.back()}
          >
            <ArrowLeft size={16} />
            {t('backToStudy')}
          </motion.button>
        </div>

        <div className="ss-override">
          <div className="ss-override-head">
            <Lock size={14} />
            <span>{t('debateTitle')}</span>
          </div>
          <p className="ss-debate-hint">{t('debateHint')}</p>
          <textarea
            className="ss-textarea"
            rows={3}
            value={sentence}
            onChange={(e) => setSentence(e.target.value)}
            onPaste={blockEditingKeys}
            onCopy={blockEditingKeys}
            onCut={blockEditingKeys}
            onDrop={blockEditingKeys}
            onDragOver={blockEditingKeys}
            placeholder={t('debateHint')}
            disabled={!!busy || aiOffline}
            onKeyDown={(e) => {
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
            }}
            onKeyUp={(e) => {
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
            }}
            onKeyPress={(e) => {
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
            }}
          />
          <div className="ss-override-foot">
            <span className={sentence.trim().length >= MIN_DEBATE_CHARS ? 'ss-count ss-count-ok' : 'ss-count'}>
              {sentence.trim().length}/{MIN_DEBATE_CHARS}
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <motion.button
                className="ss-btn ss-btn-tonal"
                whileTap={{ scale: 0.96 }}
                transition={SPRING_FAST}
                disabled={!canDebate}
                onClick={() => void handlePass('study')}
              >
                {busy === 'study' ? <Loader2 size={14} className="ss-spin" /> : null}
                {t('argueStudy')}
              </motion.button>
              <motion.button
                className="ss-btn ss-btn-danger"
                whileTap={{ scale: 0.96 }}
                transition={SPRING_FAST}
                disabled={!canDebate}
                onClick={() => void handlePass('emergency')}
              >
                {busy === 'emergency' ? <Loader2 size={14} className="ss-spin" /> : null}
                {t('emergencyBtn')}
              </motion.button>
            </div>
          </div>
          {aiOffline && <p className="ss-error">{t('passOffline')}</p>}
          {error && <p className="ss-error">{error}</p>}
          {reply && <p className="ss-reply">{reply}</p>}
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Shadow DOM host management ─────────────────────────────────────────────

const HOST_ID = 'studyslicer-block-host';
let root: Root | null = null;
let hostEl: HTMLElement | null = null;

async function mountOverlay(reason: string, category: Category): Promise<void> {
  if (document.getElementById(HOST_ID)) return; // already mounted

  const settings = await getSettings();
  setUiLanguage(settings.language);
  const mode = resolveMode(settings.darkMode);

  hostEl = document.createElement('div');
  hostEl.id = HOST_ID;
  hostEl.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
  const shadow = hostEl.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = overlayCss;
  shadow.appendChild(styleEl);

  const mountPoint = document.createElement('div');
  mountPoint.style.cssText = 'position:fixed;inset:0;pointer-events:auto;';
  shadow.appendChild(mountPoint);

  applyTheme(hostEl, {
    theme: settings.theme ?? 'academic',
    accent: settings.accent ?? 'navy',
    accentCustom: settings.accentCustom ?? '#1C2B4A',
    mode,
  });
  hostEl.dir = settings.language === 'ar' ? 'rtl' : 'ltr';

  let streak = 0;
  try {
    const res = (await chrome.runtime.sendMessage({ type: 'GET_STREAK' })) as {
      ok: boolean;
      streak?: number;
    };
    if (res.ok) streak = res.streak ?? 0;
  } catch {
    /* streak optional */
  }

  document.documentElement.appendChild(hostEl);
  root = createRoot(mountPoint);
  root.render(
    <BlockerOverlay reason={reason} category={category} streak={streak} />,
  );
}

export function hideOverlay(): void {
  if (root) {
    root.unmount();
    root = null;
  }
  hostEl?.remove();
  hostEl = null;
}

export function isOverlayMounted(): boolean {
  return !!document.getElementById(HOST_ID);
}

export { mountOverlay };

// ── "Verifying study topic…" veil (non-blocking, auto-lifts) ───────────────

const VEIL_ID = 'studyslicer-veil-host';
let veilEl: HTMLElement | null = null;

export function showVerifyVeil(): void {
  if (veilEl || document.getElementById(VEIL_ID)) return;
  const el = document.createElement('div');
  el.id = VEIL_ID;
  el.style.cssText =
    'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483646;' +
    'display:flex;align-items:center;gap:8px;padding:6px 16px;border-radius:9999px;' +
    'background:rgba(28,43,74,0.92);color:#F6F5F1;font:600 12px/1 "IBM Plex Sans",system-ui,sans-serif;' +
    'letter-spacing:0.4px;pointer-events:none;box-shadow:0 4px 14px rgba(0,0,0,0.25);';
  el.innerHTML =
    '<span class="ss-veil-spin" style="width:10px;height:10px;border:2px solid #F6F5F1;border-top-color:transparent;border-radius:50%;display:inline-block;animation:ssveilrot .8s linear infinite"></span>' +
    `<span>${t('verifyingTopic')}</span>` +
    '<style>@keyframes ssveilrot{to{transform:rotate(360deg)}}</style>';
  (document.body ?? document.documentElement).appendChild(el);
  veilEl = el;
}

export function hideVerifyVeil(): void {
  veilEl?.remove();
  veilEl = null;
}
