import { useCallback, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { motion } from 'framer-motion';
import { ShieldAlert, Flame, ArrowLeft, Lock } from 'lucide-react';
import overlayCss from './overlay.css?inline';
import { applyTheme, resolveMode } from '../shared/theme';
import { getSettings } from '../shared/settings';
import { setUiLanguage, t } from '../shared/i18n';
import type { Category } from '../shared/types';

const REQUIRED_CHARS = 120;
const SPRING_SLOW = { type: 'spring' as const, stiffness: 300, damping: 35 };
const SPRING_FAST = { type: 'spring' as const, stiffness: 1400, damping: 67 };

interface OverlayProps {
  reason: string;
  category: Category;
  streak: number;
}

function BlockerOverlay({ reason, category, streak }: OverlayProps) {
  const [sentence, setSentence] = useState('');
  const [error, setError] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const remaining = REQUIRED_CHARS - sentence.length;
  const canUnlock = sentence.trim().length >= REQUIRED_CHARS && !unlocking;

  const blockEditingKeys = useCallback((e: React.ClipboardEvent | React.DragEvent) => {
    e.preventDefault();
  }, []);

  const handleUnlock = useCallback(async () => {
    if (!canUnlock) return;
    setUnlocking(true);
    setError('');
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'OVERRIDE',
        url: location.href,
        sentence: sentence.trim(),
      })) as { ok: boolean; error?: string };
      if (!res.ok) setError(res.error ?? 'Override failed.');
      // On success the background sends HIDE_BLOCK; nothing else to do here.
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Override failed.');
      setUnlocking(false);
    }
  }, [canUnlock, sentence]);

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
            <span>{t('needPage')}</span>
          </div>
          <textarea
            className="ss-textarea"
            rows={4}
            value={sentence}
            onChange={(e) => setSentence(e.target.value)}
            onPaste={blockEditingKeys}
            onCopy={blockEditingKeys}
            onCut={blockEditingKeys}
            onDrop={blockEditingKeys}
            onDragOver={blockEditingKeys}
            placeholder="e.g. I need this article because it explains quadratic word problems that appear on the SAT..."
            disabled={unlocking}
          />
          <div className="ss-override-foot">
            <span className={remaining > 0 ? 'ss-count' : 'ss-count ss-count-ok'}>
              {Math.max(0, remaining)} {t('moreChars')}
            </span>
            <motion.button
              className="ss-btn ss-btn-tonal"
              whileTap={{ scale: 0.96 }}
              transition={SPRING_FAST}
              disabled={!canUnlock}
              onClick={handleUnlock}
            >
              {unlocking ? t('unlocking') : t('grantPass')}
            </motion.button>
          </div>
          {error && <p className="ss-error">{error}</p>}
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
