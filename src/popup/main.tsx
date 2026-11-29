import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans';
import '@fontsource/ibm-plex-sans-arabic';
import '@fontsource/fraunces';
import '@fontsource/amiri';
import '@fontsource/ibm-plex-mono';
import '../styles/app.css';
import './popup.css';
import App from './App';
import { applyTheme, resolveMode } from '../shared/theme';
import { getSettings } from '../shared/settings';
import { setUiLanguage } from '../shared/i18n';

async function boot() {
  const settings = await getSettings();
  setUiLanguage(settings.language);
  const paint = () =>
    applyTheme(document.documentElement, {
      theme: settings.theme ?? 'academic',
      accent: settings.accent ?? 'navy',
      accentCustom: settings.accentCustom ?? '#1C2B4A',
      mode: resolveMode(settings.darkMode),
    });
  paint();
  if (settings.darkMode === 'system') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
  }
  document.documentElement.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.lang = settings.language === 'ar' ? 'ar' : 'en';
}

void boot();

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
