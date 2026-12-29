import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { getLocale, t } from '../../i18n';
import { useDialog } from './dialog';
import { useDownloadActions } from './download';
import { useLaunch } from './launch';
import { useSettings } from './settings';
import { useToast } from './toast';

export type UpdateBadgeMode = 'available' | 'downloading' | 'ready' | 'failed';

export interface UpdateVersion {
  version: string;
  title: string;
  log: string;
}

export interface UpdatePanelState {
  visible: boolean;
  filename: string;
  percent: number;
  percentText: string;
  currentSpeed: number;
  peakSpeed: number;
  cancelLabel: string;
  cancelDisabled: boolean;
  cancelComplete: boolean;
  cancelable: boolean;
}

interface UpdateApi {
  available: boolean;
  allNewerVersions: UpdateVersion[];
  latestVersion: string | null;
  showBadges: boolean;
  manualChecking: boolean;
  manualChecked: boolean | null;
  badgeVisible: boolean;
  badgeMode: UpdateBadgeMode;
  badgeProgress: number;
  badgeVersion: string;
  badgeTitle: string;
  badgeLog: string;
  badgeFailure: string;
  panel: UpdatePanelState;
  speedSamples: number[];
  checkNow(): Promise<void>;
  startUpdateDownload(version: string): Promise<void>;
  cancelUpdateDownload(): Promise<void>;
  installReadyUpdate(): Promise<void>;
}

const UpdateContext = createContext<UpdateApi | null>(null);

export function useUpdate(): UpdateApi {
  const api = useContext(UpdateContext);
  if (!api) throw new Error('useUpdate must be used inside UpdateProvider');
  return api;
}

const RUNTIME_PLATFORM: string = (window.gpcl?.initialI18n as any)?.platform || 'win32';
const MANUAL_UPDATE_ONLY: boolean = RUNTIME_PLATFORM !== 'win32';
const DOWNLOAD_PAGE_URL: string = 'https://gamets.caellab.com/gpcl/';

function parseVersionPart(part: string): number {
  const match: RegExpMatchArray | null = part.match(/^(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

function compareVersions(current: string, latest: string): number {
  const currentParts: string[] = String(current).split('.');
  const latestParts: string[] = String(latest).split('.');

  for (let i = 0; i < Math.max(currentParts.length, latestParts.length); i++) {
    const c: number = parseVersionPart(currentParts[i] || '0');
    const l: number = parseVersionPart(latestParts[i] || '0');
    if (l > c) return 1;
    if (c > l) return -1;
  }
  return 0;
}

function parseLauncherVersions(launcherData: any[]): UpdateVersion[] {
  const versions: Array<UpdateVersion & { titleEn: string; logEn: string }> = [];
  let current: (UpdateVersion & { titleEn: string; logEn: string }) | null = null;

  for (const item of launcherData) {
    if (item.name === 'version' && item.key) {
      if (current) versions.push(current);
      current = { version: item.key, title: '', log: '', titleEn: '', logEn: '' };
    } else if (current) {
      if (item.name === 'versionlog' && item.key) {
        current.log = item.key;
      } else if (item.name === 'versionlog_en' && item.key) {
        current.logEn = item.key;
      } else if (item.name === 'versiontitle' && item.key) {
        current.title = item.key;
      } else if (item.name === 'versiontitle_en' && item.key) {
        current.titleEn = item.key;
      } else if (!item.key && item.name && item.name !== 'versionlog' && item.name !== 'versiontitle') {
        current.title = item.name;
      }
    }
  }
  if (current) versions.push(current);

  const english: boolean = getLocale() === 'en-US';
  return versions.map((version) => ({
    version: version.version,
    title: english && version.titleEn ? version.titleEn : version.title,
    log: english && version.logEn ? version.logEn : version.log,
  }));
}

async function getCurrentVersion(): Promise<string> {
  try {
    if (window.gpcl && window.gpcl.getAppVersion) {
      return await window.gpcl.getAppVersion();
    }
  } catch {}
  return '1.0.0';
}

function initialPanel(): UpdatePanelState {
  return {
    visible: false,
    filename: t('ui.file_name'),
    percent: 0,
    percentText: '0%',
    currentSpeed: 0,
    peakSpeed: 0,
    cancelLabel: t('ui.cancel_download'),
    cancelDisabled: false,
    cancelComplete: false,
    cancelable: false,
  };
}

function clampPercent(percent: number): number {
  return Math.max(0, Math.min(100, percent || 0));
}

export function UpdateProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const { confirm } = useDialog();
  const { show: showToast } = useToast();
  const { setStatus } = useLaunch();
  const { setPageStatus } = useDownloadActions();

  const [available, setAvailable] = useState(false);
  const [allNewerVersions, setAllNewerVersions] = useState<UpdateVersion[]>([]);
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [manualChecking, setManualChecking] = useState(false);
  const [manualChecked, setManualChecked] = useState<boolean | null>(null);

  const [badgeVisible, setBadgeVisible] = useState(false);
  const [badgeMode, setBadgeModeState] = useState<UpdateBadgeMode>('available');
  const [badgeProgress, setBadgeProgress] = useState(0);
  const [badgeVersion, setBadgeVersion] = useState('');
  const [badgeTitle, setBadgeTitle] = useState('');
  const [badgeLog, setBadgeLog] = useState('');
  const [badgeFailure, setBadgeFailure] = useState('');

  const [panel, setPanel] = useState<UpdatePanelState>(initialPanel);
  const [speedSamples, setSpeedSamples] = useState<number[]>(() => Array(40).fill(0));

  const badgeModeRef = useRef<UpdateBadgeMode>('available');
  const readyInstallerRef = useRef<string | null>(null);
  const readyVersionRef = useRef<string | null>(null);
  const skipAutoDownloadRef = useRef(false);
  const manualDownloadUrlRef = useRef<string | null>(null);
  const activeManualRef = useRef(false);
  const activeVersionRef = useRef('');
  const lastTimeRef = useRef(0);
  const lastBytesRef = useRef(0);
  const peakSpeedRef = useRef(0);
  const startedRef = useRef(false);

  function setBadgeMode(next: UpdateBadgeMode): void {
    badgeModeRef.current = next;
    setBadgeModeState(next);
  }

  function setBadgeAvailable(): void {
    setBadgeMode('available');
    setBadgeProgress(0);
    setBadgeFailure('');
  }

  function setBadgeDownloading(percent: number = 0): void {
    setBadgeMode('downloading');
    setBadgeProgress(clampPercent(percent));
    setBadgeFailure('');
  }

  function setBadgeReady(): void {
    setBadgeMode('ready');
    setBadgeProgress(100);
    setBadgeFailure('');
  }

  function setBadgeFailed(message: string): void {
    setBadgeMode('failed');
    setBadgeFailure(message || '');
  }

  function showBadge(version: string, title: string, log: string): void {
    setBadgeVisible(true);
    setBadgeVersion(version || '');
    setBadgeTitle(title || '');
    setBadgeLog(log || '');
    if (badgeModeRef.current !== 'downloading' && badgeModeRef.current !== 'ready') {
      setBadgeAvailable();
    }
  }

  async function runCheck(silent: boolean): Promise<{ available: boolean; versions: UpdateVersion[] }> {
    setStatus(t('ui.update_check_checking_for_updates'));

    try {
      const result: any = await window.gpcl.checkForUpdates(getLocale());

      if (!result.success) {
        throw new Error(result.error || t('ui.could_not_check_for_updates'));
      }

      manualDownloadUrlRef.current =
        typeof result.linuxDownloadUrl === 'string' && result.linuxDownloadUrl
          ? result.linuxDownloadUrl
          : null;

      const data: any = result.data || {};
      const parsedVersions: UpdateVersion[] = Array.isArray(data.versions)
        ? data.versions.map((version: any) => ({
            version: String(version.version || ''),
            title: String(version.title || ''),
            log: Array.isArray(version.log) ? version.log.join('<br>') : String(version.log || ''),
          }))
        : parseLauncherVersions(data.Launcher || []);

      if (parsedVersions.length === 0) {
        throw new Error(t('ui.could_not_get_version_information'));
      }

      setLatestVersion(parsedVersions[0].version);
      const currentVersion: string = await getCurrentVersion();
      setStatus(
        t('ui.update_check_current_current_latest_latest', {
          current: currentVersion,
          latest: parsedVersions[0].version,
        }),
      );

      const newerVersions: UpdateVersion[] = parsedVersions
        .filter((version) => compareVersions(currentVersion, version.version) > 0)
        .sort((a, b) => compareVersions(b.version, a.version));

      setAllNewerVersions(newerVersions);
      setAvailable(newerVersions.length > 0);
      setStatus(
        t('ui.update_check_update_available_available_newer_versions_count', {
          available: newerVersions.length > 0,
          count: newerVersions.length,
        }),
      );

      if (!silent) {
        if (newerVersions.length > 0) {
          setStatus(t('ui.count_new_version_s_available', { count: newerVersions.length }), 'info');
        } else {
          setStatus(t('ui.you_re_on_the_latest_version'), 'success');
        }
      }

      if (newerVersions.length > 0) {
        const newest: UpdateVersion = newerVersions[newerVersions.length - 1];
        if (readyVersionRef.current && readyVersionRef.current !== newest.version) {
          readyVersionRef.current = null;
          readyInstallerRef.current = null;
          setBadgeAvailable();
        }
        showBadge(newest.version, newest.title, newest.log);
      }

      return { available: newerVersions.length > 0, versions: newerVersions };
    } catch (error: any) {
      setStatus(t('ui.update_check_error_message', { message: error.message }), 'error');
      console.error('[版本检查] 详细错误:', error);
      if (!silent) {
        setStatus(t('ui.could_not_check_for_updates_message', { message: error.message }), 'error');
      }
      setAvailable(false);
      setAllNewerVersions([]);
      return { available: false, versions: [] };
    }
  }

  async function installNow(installerPath: string): Promise<void> {
    const result: any = await window.gpcl.installUpdate(installerPath, true);
    if (result && result.success) {
      showToast('ui.updating', t('ui.the_launcher_will_close_and_install_the_update'), 'info');
      window.setTimeout(() => {
        if (window.gpcl.closeWindow) void window.gpcl.closeWindow();
      }, 800);
    } else {
      showToast('ui.failed_2', (result && result.error) || t('ui.could_not_start_the_installer'), 'error');
    }
  }

  async function installReadyUpdate(): Promise<void> {
    if (!readyInstallerRef.current) {
      try {
        const state: any = await window.gpcl.getUpdateState();
        readyInstallerRef.current = (state && state.readyInstallerPath) || null;
        if (state && state.readyVersion) readyVersionRef.current = state.readyVersion;
      } catch {}
    }
    if (readyInstallerRef.current) await installNow(readyInstallerRef.current);
  }

  async function showUpdateStartupNotice(): Promise<void> {
    try {
      if (!window.gpcl || !window.gpcl.getUpdateState) return;
      const state: any = await window.gpcl.getUpdateState();
      if (!state || !state.success) return;

      if (state.justUpdatedTo) {
        showToast(
          'ui.update_complete',
          t('ui.goodplancraftlauncher_updated_to_version', { version: state.justUpdatedTo }),
          'success',
        );
      }

      if (state.readyInstallerPath && state.readyVersion) {
        readyInstallerRef.current = state.readyInstallerPath;
        readyVersionRef.current = state.readyVersion;
        showBadge(state.readyVersion, '', '');
        setBadgeReady();
      }

      const failure: any = state.pendingFailure;
      if (!failure || !failure.installerPath) return;

      const attempts: number = failure.attempts || 0;
      if (attempts >= 3) {
        const openSite: boolean = await confirm({
          title: t('ui.update_incomplete'),
          message: t('ui.the_update_has_failed_attempts_times_you_are_still_on_version_download_t_c47cb2', {
            attempts,
            version: state.currentVersion,
          }),
          confirmText: t('ui.open_website'),
          cancelText: t('ui.later'),
          danger: true,
        });
        if (openSite && window.gpcl.openExternal) {
          void window.gpcl.openExternal('https://gamets.caellab.com/gpcl/');
        }
        if (!openSite) skipAutoDownloadRef.current = true;
        return;
      }

      const retry: boolean = await confirm({
        title: t('ui.the_last_update_did_not_finish'),
        message: t('ui.the_last_update_did_not_finish_you_are_still_on_version_you_can_retry_th_ae7b9e', {
          version: state.currentVersion,
        }),
        confirmText: t('ui.retry_installation'),
        cancelText: t('ui.later'),
        danger: true,
      });
      if (retry) await installNow(failure.installerPath);
      else skipAutoDownloadRef.current = true;
    } catch (error: any) {
      console.error('[更新] 读取更新状态失败:', error);
    }
  }

  async function runUpdateDownload(version: string, manual: boolean): Promise<void> {
    if (MANUAL_UPDATE_ONLY) {
      openManualDownload();
      return;
    }

    if (!window.gpcl || !window.gpcl.downloadUpdate) {
      showToast('ui.update_failed', '更新功能不可用', 'error');
      return;
    }

    if (readyInstallerRef.current && readyVersionRef.current === version) {
      setBadgeReady();
      if (manual) await installNow(readyInstallerRef.current);
      return;
    }

    activeManualRef.current = manual;
    activeVersionRef.current = version;
    setBadgeDownloading(0);

    if (manual) {
      activeManualRef.current = true;
      lastTimeRef.current = 0;
      lastBytesRef.current = 0;
      peakSpeedRef.current = 0;
      setSpeedSamples(Array(40).fill(0));
      setPanel({
        visible: true,
        filename: t('ui.downloading_the_gpcl_version_installer', { version }),
        percent: 0,
        percentText: '0%',
        currentSpeed: 0,
        peakSpeed: 0,
        cancelLabel: t('ui.cancel_download'),
        cancelDisabled: false,
        cancelComplete: false,
        cancelable: true,
      });
      setPageStatus(t('ui.downloading_gpcl_version', { version }));
    }

    try {
      const result: any = await window.gpcl.downloadUpdate(version, manual);

      if (result.success) {
        if (manual) {
          setPanel((current) => ({
            ...current,
            visible: false,
            percent: 100,
            percentText: '100%',
            cancelLabel: t('ui.download_complete'),
            cancelDisabled: true,
            cancelComplete: true,
            cancelable: false,
          }));
          setPageStatus(t('ui.verified_installing'));
          readyInstallerRef.current = result.filePath;
          readyVersionRef.current = version;
          setBadgeReady();
          await installNow(result.filePath);
        } else {
          const hookResult: any = await window.gpcl.setUpdateShutdownHook(result.filePath, false);
          if (hookResult && hookResult.success) {
            readyInstallerRef.current = result.filePath;
            readyVersionRef.current = version;
            setBadgeReady();
          } else {
            console.error('[更新] 设置关闭安装失败:', hookResult && hookResult.error);
            setBadgeFailed(
              (hookResult && hookResult.error) || t('ui.could_not_prepare_the_installation'),
            );
          }
        }
      } else if (result.cancelled) {
        setBadgeAvailable();
        if (manual) {
          setPanel((current) => ({ ...current, visible: false }));
          setPageStatus(t('ui.download_cancelled'));
        }
      } else {
        throw new Error(result.error || t('ui.download_failed'));
      }
    } catch (error: any) {
      setBadgeFailed(error.message);
      if (manual) {
        setPageStatus(t('ui.download_failed_message', { message: error.message }));
        setPanel((current) => ({ ...current, cancelDisabled: true, cancelable: false }));
        if (/校验|verif/i.test(error.message)) {
          const retry: boolean = await confirm({
            title: t('ui.installer_verification_failed_2'),
            message: t('ui.the_downloaded_installer_failed_verification_and_may_be_incomplete_downl_720457'),
            confirmText: t('ui.download_again'),
            cancelText: t('ui.cancel'),
            danger: true,
          });
          if (retry) {
            activeManualRef.current = false;
            await runUpdateDownload(version, true);
            return;
          }
        }
        showToast('ui.update_download_failed', error.message, 'error');
      } else {
        console.error('[更新] 后台下载失败:', error.message);
      }
    } finally {
      activeManualRef.current = false;
    }
  }

  async function startUpdateDownload(version: string): Promise<void> {
    await runUpdateDownload(version, true);
  }

  async function autoDownloadUpdate(version: string): Promise<void> {
    if (MANUAL_UPDATE_ONLY) return;
    if (skipAutoDownloadRef.current) {
      setBadgeAvailable();
      return;
    }
    await runUpdateDownload(version, false);
  }

  function openManualDownload(): void {
    const url: string = manualDownloadUrlRef.current || DOWNLOAD_PAGE_URL;
    if (window.gpcl && window.gpcl.openExternal) {
      void window.gpcl.openExternal(url);
    }
    showToast('ui.update_ready', t('ui.open_download_page'), 'info');
  }

  const cancelUpdateDownload = async (): Promise<void> => {
    try {
      if (window.gpcl.cancelUpdateDownload) {
        await window.gpcl.cancelUpdateDownload();
      }
    } catch {}
    setPanel((current) => ({ ...current, visible: false, cancelable: false }));
    setPageStatus(t('ui.download_cancelled'));
    showToast('ui.cancelled', t('ui.update_download_cancelled'), 'info');
  };

  const checkNow = async (): Promise<void> => {
    setManualChecking(true);
    const result = await runCheck(false);
    setManualChecked(result.available);
    setManualChecking(false);
  };

  useEffect(() => {
    const off: (() => void) | undefined = window.gpcl.onUpdateDownloadProgress?.((data: any) => {
      const percent: number = data.percent || 0;

      if (badgeModeRef.current === 'downloading') {
        setBadgeProgress(clampPercent(percent));
      }

      if (!activeManualRef.current) return;

      setPanel((current) => ({
        ...current,
        percent,
        percentText: `${percent.toFixed(1)}%`,
      }));
      setPageStatus(
        percent >= 100
          ? t('ui.download_complete_verifying_the_installer')
          : t('ui.downloading_gpcl_version_percent', {
              version: activeVersionRef.current,
              percent: percent.toFixed(1),
            }),
      );

      if (data.bytesDownloaded && data.totalBytes) {
        const now: number = Date.now();
        if (lastTimeRef.current > 0 && now > lastTimeRef.current) {
          const timeDiff: number = (now - lastTimeRef.current) / 1000;
          if (timeDiff >= 0.5) {
            const bytesDiff: number = data.bytesDownloaded - lastBytesRef.current;
            if (bytesDiff >= 0) {
              const speedBytes: number = Math.max(0, bytesDiff / timeDiff);
              if (speedBytes > peakSpeedRef.current) peakSpeedRef.current = speedBytes;
              setPanel((current) => ({
                ...current,
                currentSpeed: speedBytes,
                peakSpeed: peakSpeedRef.current,
              }));
              setSpeedSamples((current) => {
                const next = [...current, speedBytes];
                if (next.length > 40) next.shift();
                return next;
              });
            }
            lastTimeRef.current = now;
            lastBytesRef.current = data.bytesDownloaded;
          }
        } else {
          lastTimeRef.current = now;
          lastBytesRef.current = data.bytesDownloaded;
        }
      }
    });
    return () => {
      off?.();
    };
  }, [setPageStatus]);

  useEffect(() => {
    if (startedRef.current || !settings) return;
    startedRef.current = true;

    void (async () => {
      await showUpdateStartupNotice();
      if (settings.advanced?.autoCheckUpdate === false) return;
      const result = await runCheck(true);
      if (
        result.available &&
        result.versions.length > 0 &&
        settings.advanced?.autoUpdate !== false
      ) {
        const newest = result.versions[result.versions.length - 1];
        await autoDownloadUpdate(newest.version);
      }
    })();
  }, [settings]);

  const api: UpdateApi = {
    available,
    allNewerVersions,
    latestVersion,
    showBadges: available && settings?.advanced?.autoCheckUpdate !== false,
    manualChecking,
    manualChecked,
    badgeVisible,
    badgeMode,
    badgeProgress,
    badgeVersion,
    badgeTitle,
    badgeLog,
    badgeFailure,
    panel,
    speedSamples,
    checkNow,
    startUpdateDownload,
    cancelUpdateDownload,
    installReadyUpdate,
  };

  return <UpdateContext.Provider value={api}>{children}</UpdateContext.Provider>;
}
