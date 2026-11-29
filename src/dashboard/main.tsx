import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans';
import '@fontsource/ibm-plex-sans-arabic';
import '@fontsource/fraunces';
import '@fontsource/amiri';
import '@fontsource/ibm-plex-mono';
import '../styles/app.css';
import './dashboard.css';
import App from './App';
import { applyTheme, resolveMode } from '../shared/theme';
import { getSettings } from '../shared/settings';

async function boot() {
  const settings = await getSettings();
  applyTheme(document.documentElement, settings.accent ?? 'navy', resolveMode(settings.darkMode));
  document.documentElement.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.lang = settings.language === 'ar' ? 'ar' : 'en';
}

void boot();

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
