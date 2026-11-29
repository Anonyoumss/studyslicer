// ── Theme engine: your palettes (Tactile Academic / Counselor Signal)
//    + Material 3 Expressive geometry applied in CSS. ───────────────────────

export type UiTheme = 'academic' | 'signal';
export type AccentId = 'navy' | 'ochre' | 'teal' | 'amber' | 'custom';
export type DsMode = 'light' | 'dark';

interface SurfaceSet {
  bg: string; bgDeep: string; bgSunken: string;
  surface: string; surface2: string;
  text: string; textMuted: string; heading: string;
  border: string; borderStrong: string;
}

interface AccentSet {
  accent: string; accentHover: string; onAccent: string; highlight: string;
}

const SURFACES: Record<UiTheme, Record<DsMode, SurfaceSet>> = {
  academic: {
    light: {
      bg: '#F6F5F1', bgDeep: '#EEEBE2', bgSunken: '#E6E2D6',
      surface: '#FFFFFF', surface2: '#FBFAF6',
      text: '#1B1B18', textMuted: '#6B6A62', heading: '#14171F',
      border: '#DEDACD', borderStrong: '#B9B3A2',
    },
    dark: {
      bg: '#14151A', bgDeep: '#101116', bgSunken: '#0D0E12',
      surface: '#1D1F27', surface2: '#262834',
      text: '#ECEAE1', textMuted: '#9A988D', heading: '#F6F5F1',
      border: '#353849', borderStrong: '#4E536B',
    },
  },
  signal: {
    light: {
      bg: '#F3F6F6', bgDeep: '#E7ECEC', bgSunken: '#DDE4E4',
      surface: '#FFFFFF', surface2: '#F7FAFA',
      text: '#17211F', textMuted: '#5C6B69', heading: '#0F1B1A',
      border: '#CFDAD9', borderStrong: '#AEBFBE',
    },
    dark: {
      bg: '#121718', bgDeep: '#0E1314', bgSunken: '#0B0F10',
      surface: '#1C2324', surface2: '#242D2E',
      text: '#E4EDEC', textMuted: '#93A29F', heading: '#F0F5F4',
      border: '#2E3A39', borderStrong: '#485654',
    },
  },
};

const ACCENTS: Record<Exclude<AccentId, 'custom'>, Record<DsMode, AccentSet>> = {
  navy: {
    light: { accent: '#1C2B4A', accentHover: '#283D68', onAccent: '#F6F5F1', highlight: '#B8823F' },
    dark: { accent: '#5F82C4', accentHover: '#7B9BD6', onAccent: '#0E1220', highlight: '#D6A268' },
  },
  ochre: {
    light: { accent: '#8C5E26', accentHover: '#B8823F', onAccent: '#F6F5F1', highlight: '#1C2B4A' },
    dark: { accent: '#D6A268', accentHover: '#E8BC85', onAccent: '#14151A', highlight: '#7B9BD6' },
  },
  teal: {
    light: { accent: '#0F6E6E', accentHover: '#128080', onAccent: '#F3F6F6', highlight: '#C87D28' },
    dark: { accent: '#38B2AC', accentHover: '#5CC8C0', onAccent: '#121718', highlight: '#E09F5A' },
  },
  amber: {
    light: { accent: '#8A5A1E', accentHover: '#C87D28', onAccent: '#F3F6F6', highlight: '#0F6E6E' },
    dark: { accent: '#E09F5A', accentHover: '#EDB978', onAccent: '#121718', highlight: '#38B2AC' },
  },
};

function hexToRgb(hex: string): [number, number, number] {
  const m = hex.replace('#', '');
  const v = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function accentFor(id: AccentId, customHex: string, mode: DsMode): AccentSet {
  if (id !== 'custom') return ACCENTS[id][mode];
  const hex = /^#[0-9a-fA-F]{6}$/.test(customHex) ? customHex : '#1C2B4A';
  const on = luminance(hex) > 0.45 ? '#14151A' : '#F6F5F1';
  return {
    accent: hex,
    accentHover: hex,
    onAccent: on,
    highlight: mode === 'dark' ? '#D6A268' : '#B8823F',
  };
}

export interface ThemeOptions {
  theme: UiTheme;
  accent: AccentId;
  accentCustom: string;
  mode: DsMode;
}

/** Apply theme tokens to a root element. */
export function applyTheme(root: HTMLElement, opts: ThemeOptions): void {
  const s = SURFACES[opts.theme][opts.mode];
  const a = accentFor(opts.accent, opts.accentCustom, opts.mode);
  const map: Record<string, string> = {
    '--bg': s.bg, '--bg-deep': s.bgDeep, '--bg-sunken': s.bgSunken,
    '--surface': s.surface, '--surface-2': s.surface2,
    '--text': s.text, '--text-muted': s.textMuted, '--heading': s.heading,
    '--accent': a.accent, '--accent-hover': a.accentHover, '--on-accent': a.onAccent,
    '--highlight': a.highlight,
    '--highlight-soft': opts.theme === 'signal'
      ? (opts.mode === 'dark' ? '#332A1C' : '#F7ECD9')
      : (opts.mode === 'dark' ? '#33291A' : '#F3E7D3'),
    '--border': s.border, '--border-strong': s.borderStrong,
    '--success': opts.mode === 'dark' ? '#4CAE7F' : '#2E7D57',
    '--warning': a.highlight,
    '--danger': opts.mode === 'dark' ? '#E08277' : '#B8433A',
    '--ds-navy': '#1C2B4A', '--ds-ochre': '#B8823F',
  };
  for (const [k, v] of Object.entries(map)) root.style.setProperty(k, v);
  root.style.setProperty('color-scheme', opts.mode);
}

/** Back-compat helper used by older call sites. */
export function applyThemeLegacy(root: HTMLElement, accent: 'navy' | 'ochre', mode: DsMode): void {
  applyTheme(root, { theme: 'academic', accent, accentCustom: '#1C2B4A', mode });
}

export function resolveMode(setting: 'system' | 'light' | 'dark'): DsMode {
  if (setting === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return setting;
}
