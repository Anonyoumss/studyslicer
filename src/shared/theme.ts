import {
  argbFromHex,
  hexFromArgb,
  Hct,
  SchemeExpressive,
} from '@material/material-color-utilities';

// All M3 baseline color roles we expose as CSS custom properties.
const ROLES = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'primaryFixed', 'primaryFixedDim', 'onPrimaryFixed', 'onPrimaryFixedVariant',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'secondaryFixed', 'secondaryFixedDim', 'onSecondaryFixed', 'onSecondaryFixedVariant',
  'tertiary', 'onTertiary', 'tertiaryContainer', 'onTertiaryContainer',
  'tertiaryFixed', 'tertiaryFixedDim', 'onTertiaryFixed', 'onTertiaryFixedVariant',
  'error', 'onError', 'errorContainer', 'onErrorContainer',
  'background', 'onBackground',
  'surface', 'onSurface', 'surfaceVariant', 'onSurfaceVariant',
  'surfaceDim', 'surfaceBright', 'surfaceContainerLowest', 'surfaceContainerLow',
  'surfaceContainer', 'surfaceContainerHigh', 'surfaceContainerHighest',
  'inverseSurface', 'inverseOnSurface', 'inversePrimary',
  'outline', 'outlineVariant', 'scrim', 'surfaceTint',
] as const;

type RoleName = (typeof ROLES)[number];

function kebab(camel: string): string {
  return camel.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

export interface ThemeVars {
  light: Record<string, string>;
  dark: Record<string, string>;
}

/** Build the full M3 token map for a seed color in both modes. */
export function buildThemeVars(seedHex: string): ThemeVars {
  let argb: number;
  try {
    argb = argbFromHex(seedHex);
  } catch {
    argb = argbFromHex('#6750A4');
  }

  const hct = Hct.fromInt(argb);

  const build = (isDark: boolean): Record<string, string> => {
    const scheme = new SchemeExpressive(hct, isDark, 0.0);
    const vars: Record<string, string> = {};
    for (const role of ROLES) {
      const value = (scheme as unknown as Record<string, unknown>)[role];
      // DynamicScheme role getters return an ARGB number.
      vars[`--md-${kebab(role)}`] =
        typeof value === 'number' ? hexFromArgb(value) : '#000000';
    }
    return vars;
  };

  return { light: build(false), dark: build(true) };
}

/**
 * Apply M3 tokens to a root element (document.documentElement or a Shadow
 * host). Sets `--md-*` vars plus color-scheme.
 */
export function applyTheme(
  root: HTMLElement,
  seedHex: string,
  mode: 'light' | 'dark',
): void {
  const { light, dark } = buildThemeVars(seedHex);
  const vars = mode === 'dark' ? dark : light;
  for (const [k, v] of Object.entries(vars)) {
    root.style.setProperty(k, v);
  }
  root.style.setProperty('color-scheme', mode);
}

export function resolveMode(setting: 'system' | 'light' | 'dark'): 'light' | 'dark' {
  if (setting === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return setting;
}
