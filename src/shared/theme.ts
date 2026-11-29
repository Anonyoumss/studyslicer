// ── Tactile Academic & Editorial Design System (v1.0) tokens ────────────────
// Semantic CSS variables applied to a root element (documentElement or a
// Shadow DOM host). Light = "Warm Paper", Dark = "Deep Slate".
// Brand accent switch: 'navy' (Academic Navy) or 'ochre' (Warm Ochre).

export type BrandAccent = 'navy' | 'ochre';
export type DsMode = 'light' | 'dark';

interface Palette {
  bg: string; bgDeep: string; bgSunken: string;
  surface: string; surface2: string;
  text: string; textMuted: string; heading: string;
  accent: string; accentHover: string; onAccent: string;
  highlight: string; border: string; borderStrong: string;
  success: string; warning: string; danger: string;
}

const LIGHT_BASE: Omit<Palette, 'accent' | 'accentHover' | 'onAccent' | 'highlight'> = {
  bg: '#F6F5F1', bgDeep: '#EEEBE2', bgSunken: '#E6E2D6',
  surface: '#FFFFFF', surface2: '#FBFAF6',
  text: '#1B1B18', textMuted: '#6B6A62', heading: '#14171F',
  border: '#DEDACD', borderStrong: '#B9B3A2',
  success: '#2E7D57', warning: '#B8823F', danger: '#B8433A',
};

const DARK_BASE: Omit<Palette, 'accent' | 'accentHover' | 'onAccent' | 'highlight'> = {
  bg: '#14151A', bgDeep: '#101116', bgSunken: '#0D0E12',
  surface: '#1D1F27', surface2: '#262834',
  text: '#ECEAE1', textMuted: '#9A988D', heading: '#F6F5F1',
  border: '#353849', borderStrong: '#4E536B',
  success: '#4CAE7F', warning: '#D6A268', danger: '#E08277',
};

const ACCENTS: Record<BrandAccent, { light: Pick<Palette, 'accent' | 'accentHover' | 'onAccent' | 'highlight'>; dark: Pick<Palette, 'accent' | 'accentHover' | 'onAccent' | 'highlight'> }> = {
  navy: {
    light: { accent: '#1C2B4A', accentHover: '#283D68', onAccent: '#F6F5F1', highlight: '#B8823F' },
    dark: { accent: '#5F82C4', accentHover: '#7B9BD6', onAccent: '#0E1220', highlight: '#D6A268' },
  },
  ochre: {
    light: { accent: '#8C5E26', accentHover: '#B8823F', onAccent: '#F6F5F1', highlight: '#1C2B4A' },
    dark: { accent: '#D6A268', accentHover: '#E8BC85', onAccent: '#14151A', highlight: '#7B9BD6' },
  },
};

function paletteFor(mode: DsMode, accent: BrandAccent): Palette {
  const base = mode === 'dark' ? DARK_BASE : LIGHT_BASE;
  return { ...base, ...ACCENTS[accent][mode] };
}

/** Apply DS tokens to a root element. Sets --bg/--surface/--accent/… vars. */
export function applyTheme(root: HTMLElement, accent: BrandAccent, mode: DsMode): void {
  const p = paletteFor(mode, accent);
  const map: Record<string, string> = {
    '--bg': p.bg, '--bg-deep': p.bgDeep, '--bg-sunken': p.bgSunken,
    '--surface': p.surface, '--surface-2': p.surface2,
    '--text': p.text, '--text-muted': p.textMuted, '--heading': p.heading,
    '--accent': p.accent, '--accent-hover': p.accentHover, '--on-accent': p.onAccent,
    '--highlight': p.highlight, '--border': p.border, '--border-strong': p.borderStrong,
    '--success': p.success, '--warning': p.warning, '--danger': p.danger,
    '--ds-navy': '#1C2B4A', '--ds-ochre': '#B8823F',
  };
  for (const [k, v] of Object.entries(map)) root.style.setProperty(k, v);
  root.style.setProperty('color-scheme', mode);
}

export function resolveMode(setting: 'system' | 'light' | 'dark'): DsMode {
  if (setting === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return setting;
}
