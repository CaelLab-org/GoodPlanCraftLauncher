import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from '../../i18n';
import { randomTip } from '../lib/launchTips';
import { useAuth } from './auth';
import { useDialog } from './dialog';
import { useGame } from './game';
import { usePlayer } from './player';
import { useSettings } from './settings';
import { useToast } from './toast';
import { useVersions } from './versions';

export type StatusKind = 'info' | 'error' | 'success';

export interface LaunchStatus {
  text: string;
  kind: StatusKind;
}

export interface LaunchOverlayState {
  visible: boolean;
  stage: string;
  icon: string;
  label: string;
  versionName: string;
  tip: string | null;
  success: boolean;
  leaving: boolean;
}

interface LaunchApi {
  launching: boolean;
  status: LaunchStatus;
  setStatus(text: string, kind?: StatusKind): void;
  overlay: LaunchOverlayState;
  launchGame(): Promise<void>;
  cancelLaunch(): void;
}

const STAGES: Record<string, { key: string; icon: string }> = {
  auth: { key: 'ui.auth_checking', icon: 'key' },
  'external-auth': { key: 'ui.external_checking_session', icon: 'globe' },
  prepare: { key: 'ui.checking_game_files', icon: 'box' },
  java: { key: 'ui.preparing_the_java_runtime', icon: 'coffee' },
  'java-download': { key: 'ui.downloading_java_version', icon: 'download' },
  external: { key: 'ui.preparing_the_external_login', icon: 'globe' },
  args: { key: 'ui.preparing_files', icon: 'sliders' },
  spawn: { key: 'ui.launching_game', icon: 'play' },
  window: { key: 'ui.starting_the_game_window', icon: 'window' },
  ready: { key: 'ui.game_launched', icon: 'check-circle' },
};

const LaunchContext = createContext<LaunchApi | null>(null);

export function useLaunch(): LaunchApi {
  const api = useContext(LaunchContext);
  if (!api) throw new Error('useLaunch must be used inside LaunchProvider');
  return api;
}

export function LaunchProvider({ children }: { children: ReactNode }) {
  const { mode, ms, external, updateMsAuth, updateExternalAuth } = useAuth();
  const { settings } = useSettings();
  const { offlineName, setRecent } = usePlayer();
  const { selected, recordLaunch } = useVersions();
  const { refresh: refreshGame } = useGame();
  const { confirm } = useDialog();
  const { show: showToast } = useToast();

  const [launching, setLaunching] = useState(false);
  const [status, setStatusState] = useState<LaunchStatus>({ text: t('ui.ready'), kind: 'info' });
  const [overlay, setOverlay] = useState<LaunchOverlayState>({
    visible: false,
    stage: '',
    icon: 'key',
    label: '',
    versionName: '',
    tip: null,
    success: false,
    leaving: false,
  });

  const inProgressRef = useRef(false);
  const cancelRef = useRef(false);
  const visibleRef = useRef(false);
  const stageRef = useRef('');
  const overlayVersionRef = useRef('');
  const hideTimer = useRef<number | null>(null);

  const setStatus = useCallback((text: string, kind: StatusKind = 'info') => {
    setStatusState({ text, kind });
  }, []);

  const setStage = useCallback((stage: string, data?: any) => {
    if (!visibleRef.current) return;
    const step = STAGES[stage];
    if (!step) return;

    stageRef.current = stage;
    const label =
      stage === 'java-download' && data?.javaVersion
        ? t('ui.downloading_java_version', { version: String(data.javaVersion) })
        : t(step.key);

    setOverlay((current) => ({
      ...current,
      stage,
      icon: step.icon,
      label,
    }));
  }, []);

  const hideOverlay = useCallback(() => {
    visibleRef.current = false;
    stageRef.current = '';
    setOverlay((current) => ({ ...current, leaving: true }));
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      setOverlay((current) => ({ ...current, visible: false, leaving: false, success: false, tip: null }));
      hideTimer.current = null;
    }, 300);
  }, []);

  const showOverlay = useCallback(async (versionId: string, tip: string | null) => {
    if (hideTimer.current) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    visibleRef.current = true;
    stageRef.current = 'auth';
    overlayVersionRef.current = versionId;

    setOverlay({
      visible: true,
      stage: 'auth',
      icon: STAGES.auth.icon,
      label: t(STAGES.auth.key),
      versionName: versionId,
      tip,
      success: false,
      leaving: false,
    });

    try {
      const displayName: string = await window.gpcl.getLaunchDisplayName(versionId);
      if (visibleRef.current && overlayVersionRef.current === versionId && displayName) {
        setOverlay((current) => ({ ...current, versionName: displayName }));
      }
    } catch {}
  }, []);

  const cancelLaunch = useCallback(() => {
    if (inProgressRef.current) cancelRef.current = true;
    if (window.gpcl?.cancelLaunch) void window.gpcl.cancelLaunch();
    hideOverlay();
  }, [hideOverlay]);

  const launchGame = useCallback(async () => {
    if (inProgressRef.current) return;

    if (mode === 'microsoft' && !ms) {
      showToast('ui.microsoft_sign_in', t('ui.sign_in_required'), 'warning');
      return;
    }
    if (mode === 'external' && !external) {
      showToast('ui.external_sign_in_required', '', 'warning');
      return;
    }

    const versionId = selected?.id;
    if (!versionId) {
      setStatus(t('ui.choose_a_version_first'), 'error');
      return;
    }

    const authUsername =
      mode === 'microsoft' && ms
        ? ms.username
        : mode === 'external' && external
          ? external.username
          : '';
    let username = authUsername || offlineName.trim() || 'GPCL_Player';
    const versionRoot = selected?.root || null;

    inProgressRef.current = true;
    cancelRef.current = false;
    setLaunching(true);
    setStatus(t('ui.launching_game'));

    const tip = randomTip(settings?.appearance?.tipFrequency || 'rare');
    void showOverlay(versionId, tip ? t(tip) : null);

    try {
      if (mode === 'microsoft' && ms && window.gpcl.validateMicrosoftAuth) {
        setStatus(t('ui.auth_checking'));
        try {
          const auth: any = await window.gpcl.validateMicrosoftAuth();
          if (auth?.valid) {
            if (auth.accessToken) {
              updateMsAuth({
                uuid: auth.uuid || ms.uuid,
                username: auth.username || ms.username,
                accessToken: auth.accessToken,
                expiresAt: Number(auth.expiresAt) || ms.expiresAt,
              });
            }
          } else if (auth?.relogin) {
            window.dispatchEvent(new CustomEvent('gpcl-auth-expired'));
            showToast('ui.auth_expired', t('ui.auth_login_required'), 'error', 'auth-expired');
            setStatus(t('ui.auth_expired'), 'error');
            hideOverlay();
            return;
          }
        } catch {}
      }

      if (mode === 'external' && external && window.gpcl.refreshExternalAuth) {
        setStage('external-auth');
        try {
          const auth: any = await window.gpcl.refreshExternalAuth();
          if (auth?.status === 'success' && auth.account) {
            updateExternalAuth({
              apiRoot: auth.account.apiRoot || external.apiRoot,
              uuid: auth.account.uuid || external.uuid,
              username: auth.account.username || external.username,
              accessToken: auth.account.accessToken || external.accessToken,
            });
            if (auth.account.username) username = String(auth.account.username);
          } else if (auth?.status === 'error' && auth.code === 'relogin_required') {
            setStatus(t('ui.external_token_expired'), 'error');
            showToast('ui.signed_out', auth.message || t('ui.external_token_expired'), 'error', 'external-expired');
            hideOverlay();
            return;
          }
        } catch {}
      }

      setStage('prepare');
      if (cancelRef.current) {
        hideOverlay();
        setStatus(t('ui.launch_cancelled'), 'info');
        return;
      }

      await recordLaunch(versionId);

      if (window.gpcl.savePlayerName) {
        const names: any = await window.gpcl.savePlayerName(username);
        if (names && Array.isArray(names.recent)) setRecent(names.recent);
      }

      if (cancelRef.current) {
        hideOverlay();
        setStatus(t('ui.launch_cancelled'), 'info');
        return;
      }

      const gameDir: string = versionRoot || (await window.gpcl.getGameDir());
      const windowMode: string = settings?.game?.windowMode || 'windowed';

      window.gpcl.removeAllListeners?.();
      if (window.gpcl.onConfirmCloseWhileDownloading) {
        window.gpcl.onConfirmCloseWhileDownloading(async () => {
          const ok = await confirm({
            title: t('ui.confirm_close'),
            message: t('ui.close_while_downloading_message'),
            confirmText: t('ui.ok'),
            cancelText: t('ui.cancel'),
            danger: true,
          });
          if (ok) await window.gpcl.confirmCloseDownload?.();
          else await window.gpcl.cancelClose?.();
        });
      }

      const activeMs = mode === 'microsoft' ? ms : null;
      const activeExternal = mode === 'external' ? external : null;

      const result: any = await window.gpcl.launch({
        versionId,
        username: activeMs ? activeMs.username : activeExternal ? activeExternal.username : username,
        gameDir,
        windowMode,
        authUuid: activeMs?.uuid || activeExternal?.uuid,
        authAccessToken: activeMs?.accessToken || activeExternal?.accessToken,
        authUserType: activeMs || activeExternal ? 'msa' : undefined,
        authlibApiRoot: activeExternal?.apiRoot,
      });

      if (result?.success) {
        visibleRef.current = true;
        stageRef.current = 'ready';
        setOverlay((current) => ({
          ...current,
          success: true,
          stage: 'ready',
          icon: STAGES.ready.icon,
          label: t('ui.game_launched'),
        }));
        setStatus(t('ui.game_launched_pid_pid', { pid: result.pid }), 'success');
        showToast('ui.game_launched', `Minecraft ${versionId} (${username})`, 'success', 'game-started');
        window.setTimeout(() => {
          hideOverlay();
          void refreshGame();
        }, 800);
      } else if (result?.cancelled) {
        hideOverlay();
        setStatus(t('ui.launch_cancelled'), 'info');
        showToast('ui.launch_cancelled', '', 'info', 'launch-cancelled');
      } else {
        hideOverlay();
        setStatus(result?.error || t('ui.launch_failed'), 'error');
        showToast('ui.launch_failed', result?.error || '', 'error', 'game-launch-failed');
      }
    } catch (error: any) {
      hideOverlay();
      setStatus(t('ui.launch_error'), 'error');
      showToast('ui.launch_error', error?.message || '', 'error', 'launch-error');
    } finally {
      inProgressRef.current = false;
      setLaunching(false);
    }
  }, [
    confirm,
    external,
    hideOverlay,
    mode,
    ms,
    offlineName,
    recordLaunch,
    refreshGame,
    selected,
    setRecent,
    setStage,
    setStatus,
    settings,
    showOverlay,
    showToast,
    updateExternalAuth,
    updateMsAuth,
  ]);

  useEffect(() => {
    const offStage = window.gpcl.onLaunchStage?.((data: any) => {
      setStage(String(data?.stage || ''), data);
    });
    const offInstall = window.gpcl.onInstallStage?.((data: any) => {
      if (visibleRef.current && stageRef.current === 'java-download' && data?.message) {
        setOverlay((current) => ({
          ...current,
          label: String(data.message),
        }));
      }
    });

    return () => {
      offStage?.();
      offInstall?.();
    };
  }, [setStage]);

  const api = useMemo<LaunchApi>(
    () => ({ launching, status, setStatus, overlay, launchGame, cancelLaunch }),
    [cancelLaunch, launchGame, launching, overlay, setStatus, status],
  );

  return <LaunchContext.Provider value={api}>{children}</LaunchContext.Provider>;
}
