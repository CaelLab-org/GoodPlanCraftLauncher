let bootSplashFinished: boolean = false;
let bootSplashFallback: number | null = null;

function createParticles(container: HTMLElement): void {
  for (let i = 0; i < 25; i++) {
    const particle: HTMLDivElement = document.createElement('div');
    particle.className = 'boot-particle';
    particle.style.left = `${Math.random() * 100}%`;
    particle.style.bottom = '-10px';
    particle.style.animationDelay = `${Math.random() * 6}s`;
    particle.style.animationDuration = `${4 + Math.random() * 4}s`;
    container.appendChild(particle);
  }
}

function fadeOutBootSplash(): void {
  const overlay: HTMLElement | null = document.getElementById('boot-splash');
  if (!overlay || bootSplashFinished) return;
  bootSplashFinished = true;
  if (bootSplashFallback) {
    window.clearTimeout(bootSplashFallback);
    bootSplashFallback = null;
  }
  overlay.classList.add('boot-splash-leaving');
  window.setTimeout((): void => overlay.remove(), 550);
}

/** 主界面（至少本地版本列表）可用后调用；不再固定等待 2 秒 */
export function finishBootSplash(): void {
  fadeOutBootSplash();
}

export function initBootSplash(skip: boolean): void {
  const overlay: HTMLElement | null = document.getElementById('boot-splash');
  if (!overlay) return;
  if (skip) {
    overlay.remove();
    return;
  }

  const particles: HTMLElement | null = document.getElementById('boot-particles');
  if (particles) createParticles(particles);

  window.gpcl.getAppVersion().then((version: string): void => {
    const versionEl: HTMLElement | null = document.getElementById('boot-version');
    if (versionEl) versionEl.textContent = `v${version}`;
  }).catch((): void => {});

  // 兜底：初始化中途出错时不至于永远停在启动页；正常情况下由 finishBootSplash 提前淡出
  bootSplashFallback = window.setTimeout((): void => fadeOutBootSplash(), 15000);
}
