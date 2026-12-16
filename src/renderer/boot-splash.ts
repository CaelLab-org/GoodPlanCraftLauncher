let bootSplashFinished: boolean = false;
let bootSplashFallback: number | null = null;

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

  window.gpcl.getAppVersion().then((version: string): void => {
    const versionEl: HTMLElement | null = document.getElementById('boot-version');
    if (versionEl) versionEl.textContent = `v${version}`;
  }).catch((): void => {});

  // 兜底：初始化中途出错时不至于永远停在启动页；正常情况下由 finishBootSplash 提前淡出
  bootSplashFallback = window.setTimeout((): void => fadeOutBootSplash(), 15000);
}
