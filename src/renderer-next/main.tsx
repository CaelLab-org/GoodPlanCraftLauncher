import { createRoot } from 'react-dom/client';
import { registerDictionary, setLocale, setSystemLocale } from '../i18n';
import { App } from './App';

const initial: any = window.gpcl && (window.gpcl as any).initialI18n;

function createBootParticles(): void {
  const container = document.getElementById('boot-particles');
  if (!container) return;
  for (let i = 0; i < 25; i++) {
    const particle = document.createElement('div');
    particle.className = 'boot-particle';
    particle.style.left = `${Math.random() * 100}%`;
    particle.style.bottom = '-10px';
    particle.style.animationDelay = `${Math.random() * 6}s`;
    particle.style.animationDuration = `${4 + Math.random() * 4}s`;
    container.appendChild(particle);
  }
}

if (initial) {
  registerDictionary(initial.locale, initial.dictionary);
  setSystemLocale(initial.systemLocale);
  setLocale(initial.locale);

  if (initial.theme === 'light') {
    document.documentElement.classList.add('light-mode');
    document.body.classList.add('light-mode');
  }
  document.body.classList.add(`style-${initial.style || 'advanced'}`);

  const factor = parseInt(initial.scale, 10) / 100 || 1;
  document.documentElement.style.setProperty('--app-zoom', String(factor));
  document.body.style.zoom = String(factor);
}

const reloading = document.documentElement.classList.contains('gpcl-reloading');
const skipSplash = Boolean((initial && initial.skipSplash) || reloading);

function finishSplash(): void {
  const splash = document.getElementById('boot-splash');
  if (!splash) return;
  splash.classList.add('boot-splash-leaving');
  window.setTimeout(() => splash.remove(), 550);
}

async function boot(): Promise<void> {
  const splash = document.getElementById('boot-splash');

  if (skipSplash) {
    splash?.remove();
  } else if (splash) {
    createBootParticles();
    window.gpcl
      .getAppVersion()
      .then((version) => {
        const el = document.getElementById('boot-version');
        if (el) el.textContent = `v${version}`;
      })
      .catch(() => {});
    window.setTimeout(finishSplash, 15000);
  }

  document.documentElement.classList.remove('gpcl-zoom', 'gpcl-reloading', 'gpcl-skip-splash');

  createRoot(document.getElementById('root') as HTMLElement).render(<App onReady={finishSplash} />);
  window.setTimeout(() => {
    if (window.gpcl && window.gpcl.focusWindow) void window.gpcl.focusWindow();
  }, 100);
}

void boot();
