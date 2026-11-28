import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/roboto-flex';
import '@fontsource-variable/jetbrains-mono';
import '../styles/app.css';
import './dashboard.css';
import App from './App';
import { applyTheme, resolveMode } from '../shared/theme';
import { getSettings } from '../shared/settings';

async function boot() {
  const settings = await getSettings();
  applyTheme(document.documentElement, settings.seedColor, resolveMode(settings.darkMode));
}

void boot();

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
