import { useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import { MODEL_CATALOG } from '../shared/llm';
import type { ConcreteProvider, Settings } from '../shared/types';

const SPRING_FAST = { type: 'spring' as const, stiffness: 1400, damping: 67 };
const SPRING = { type: 'spring' as const, stiffness: 700, damping: 47 };

// ── Chip input (M3 topic tags) ──────────────────────────────────────────────

interface ChipInputProps {
  values: string[];
  onChange: (values: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
}

export function ChipInput({ values, onChange, suggestions = [], placeholder }: ChipInputProps) {
  const [draft, setDraft] = useState('');

  const add = (raw: string) => {
    const v = raw.trim().replace(/,+$/, '');
    if (!v) return;
    if (values.some((x) => x.toLowerCase() === v.toLowerCase())) {
      setDraft('');
      return;
    }
    onChange([...values, v]);
    setDraft('');
  };

  const remove = (v: string) => onChange(values.filter((x) => x !== v));

  return (
    <div>
      <div className="chip-field">
        {values.map((v) => (
          <motion.span
            key={v}
            className="topic-chip"
            layout
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={SPRING_FAST}
          >
            {v}
            <button
              type="button"
              className="topic-chip-x"
              aria-label={`Remove ${v}`}
              onClick={() => remove(v)}
            >
              <X size={11} strokeWidth={3} />
            </button>
          </motion.span>
        ))}
        <input
          className="chip-input"
          value={draft}
          placeholder={values.length ? '' : placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add(draft);
            } else if (e.key === 'Backspace' && !draft && values.length) {
              remove(values[values.length - 1]);
            }
          }}
          onBlur={() => add(draft)}
        />
      </div>
      {suggestions.length > 0 && (
        <div className="chip-suggestions">
          {suggestions
            .filter((s) => !values.some((v) => v.toLowerCase() === s.toLowerCase()))
            .map((s) => (
              <button
                key={s}
                type="button"
                className="suggest-chip"
                onClick={() => add(s)}
              >
                + {s}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

// ── M3 Expressive segmented control (animated sliding thumb) ────────────────

interface SegmentedProps<T extends string> {
  options: { id: T; label: string; icon?: React.ReactNode }[];
  value: T;
  onChange: (v: T) => void;
}

export function SegmentedControl<T extends string>({ options, value, onChange }: SegmentedProps<T>) {
  const uid = useId();
  return (
    <div className="pill-segmented m3-segmented">
      {options.map((o) => (
        <button
          key={o.id}
          className={`seg-btn ${value === o.id ? 'active' : ''}`}
          onClick={() => onChange(o.id)}
        >
          {value === o.id && (
            <motion.span
              layoutId={`seg-thumb-${uid}`}
              className="seg-thumb"
              transition={SPRING}
            />
          )}
          <span className="seg-label">
            {o.icon}
            {o.label}
          </span>
        </button>
      ))}
    </div>
  );
}

// ── Model picker: dropdown of latest models + custom ID input ───────────────

interface ModelPickerProps {
  provider: ConcreteProvider;
  value: string;
  onChange: (v: string) => void;
}

const CUSTOM = '__custom__';

export function ModelPicker({ provider, value, onChange }: ModelPickerProps) {
  const catalog = MODEL_CATALOG[provider];
  const isCustom = !catalog.some((m) => m.id === value);
  const [customMode, setCustomMode] = useState(isCustom);

  if (provider === 'ollama' || catalog.length === 0) {
    return (
      <input
        className="input mono"
        placeholder="e.g. llama3.2"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <select
        className="select"
        value={customMode ? CUSTOM : value}
        onChange={(e) => {
          if (e.target.value === CUSTOM) {
            setCustomMode(true);
            onChange('');
          } else {
            setCustomMode(false);
            onChange(e.target.value);
          }
        }}
      >
        {catalog.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
        <option value={CUSTOM}>Custom model ID…</option>
      </select>
      {customMode && (
        <motion.input
          className="input mono"
          placeholder="enter exact model ID"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING}
          autoFocus
        />
      )}
    </div>
  );
}

// ── Hold-to-confirm button (friction for ending a locked session) ───────────

export function HoldToConfirm({
  label,
  holdMs = 2500,
  onConfirm,
  disabled,
}: {
  label: string;
  holdMs?: number;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [progress, setProgress] = useState(0);
  const raf = useRef<number>(0);
  const start = useRef(0);

  const begin = () => {
    if (disabled) return;
    start.current = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - start.current) / holdMs);
      setProgress(p);
      if (p >= 1) {
        onConfirm();
        setProgress(0);
        return;
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };

  const end = () => {
    cancelAnimationFrame(raf.current);
    setProgress(0);
  };

  return (
    <button
      className="btn btn-danger hold-btn"
      disabled={disabled}
      onPointerDown={begin}
      onPointerUp={end}
      onPointerLeave={end}
      onPointerCancel={end}
      style={{ position: 'relative', overflow: 'hidden' }}
    >
      <span
        className="hold-fill"
        style={{ transform: `scaleX(${progress})` }}
      />
      <span style={{ position: 'relative' }}>{label}</span>
    </button>
  );
}

// ── Settings field helpers ──────────────────────────────────────────────────

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

export function providerModelKey(p: ConcreteProvider): keyof Settings {
  return `${p}Model` as keyof Settings;
}
export function providerKeyKey(p: ConcreteProvider): keyof Settings {
  return `${p}ApiKey` as keyof Settings;
}
