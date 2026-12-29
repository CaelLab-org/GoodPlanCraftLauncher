import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from '../../i18n';
import { useDialog } from './dialog';
import { useToast } from './toast';

export interface GameRuntime {
  running: boolean;
  pid: number | null;
  versionId: string | null;
  startedAt: number | null;
  memoryMB: number | null;
  runningCount?: number;
}

interface GameApi {
  status: GameRuntime | null;
  crashInfo: any | null;
  clearCrash(): void;
  refresh(): Promise<void>;
  stopGame(): Promise<void>;
  openLog(gameDir?: string): Promise<void>;
}

const GameContext = createContext<GameApi | null>(null);

export function useGame(): GameApi {
  const api = useContext(GameContext);
  if (!api) throw new Error('useGame must be used inside GameProvider');
  return api;
}

export function GameProvider({ children }: { children: ReactNode }) {
  const { show: showToast } = useToast();
  const { confirm } = useDialog();

  const [status, setStatus] = useState<GameRuntime | null>(null);
  const [crashInfo, setCrashInfo] = useState<any | null>(null);

  const statusRef = useRef<GameRuntime | null>(status);
  statusRef.current = status;
  const lastStatusAt = useRef(0);
  const crashReported = useRef(false);
  const hideTimer = useRef<number | null>(null);

  const markRunning = useCallback((data: any) => {
    lastStatusAt.current = Date.now();
    if (hideTimer.current) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    setStatus({
      running: true,
      pid: data?.pid ?? null,
      versionId: data?.versionId || null,
      startedAt: data?.startedAt || Date.now(),
      memoryMB: data?.memoryMB ?? null,
      runningCount: data?.runningCount,
    });
  }, []);

  const markStopped = useCallback(() => {
    setStatus((current) => {
      if (!current) return current;
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(() => setStatus(null), 2500);
      return { ...current, running: false };
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data: any = await window.gpcl.getGameStatus();
      if (data?.running) markRunning(data);
      else markStopped();
    } catch {}
  }, [markRunning, markStopped]);

  useEffect(() => {
    void refresh();

    const offStatus = window.gpcl.onGameStatus?.((data: any) => {
      if (data?.running) markRunning(data);
      else markStopped();
    });
    const offClosed = window.gpcl.onGameClosed?.((code: number) => {
      void refresh();
      if (crashReported.current) {
        crashReported.current = false;
        return;
      }
      showToast('ui.game_exited', t('ui.exit_code_code', { code }), 'info', 'game-closed');
    });
    const offCrashed = window.gpcl.onGameCrashed?.((info: any) => {
      crashReported.current = true;
      setCrashInfo(info);
    });
    const offError = window.gpcl.onGameError?.((message: string) => {
      showToast('ui.game_error', message, 'error', 'game-error');
    });

    const timer = window.setInterval(() => {
      if (statusRef.current?.running && Date.now() - lastStatusAt.current > 12000) {
        lastStatusAt.current = Date.now();
        void refresh();
      }
    }, 3000);

    return () => {
      offStatus?.();
      offClosed?.();
      offCrashed?.();
      offError?.();
      window.clearInterval(timer);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, [markRunning, markStopped, refresh, showToast]);

  const stopGame = useCallback(async () => {
    const count = statusRef.current?.runningCount || 0;
    const note = count > 1 ? t('ui.count_games_are_running_and_will_be_closed_together', { count }) : '';
    const ok = await confirm({
      title: t('ui.end_game'),
      message: t('ui.end_the_running_game_unsaved_progress_will_be_lost_note', { note }),
      confirmText: t('ui.end_game'),
      cancelText: t('ui.cancel'),
      danger: true,
    });
    if (!ok) return;

    try {
      const result: any = await window.gpcl.stopGame();
      if (result?.success) {
        showToast('ui.ending_the_game', t('ui.game_stop_requested'), 'info', 'game-stopping');
      } else {
        showToast('ui.could_not_end_the_game', result?.error || t('ui.no_running_game_found'), 'error');
      }
    } catch (error: any) {
      showToast('ui.could_not_end_the_game', error?.message || '', 'error');
    }
  }, [confirm, showToast]);

  const openLog = useCallback(
    async (gameDir?: string) => {
      try {
        const result: any = await window.gpcl.openGameLog(gameDir);
        if (result?.success) {
          showToast(
            'ui.log_opened',
            (result.opened || '').split(/[\\/]/).pop() || 'logs',
            'info',
            'log-opened',
          );
        } else {
          showToast('ui.could_not_open_the_log', result?.error || t('ui.log_file_not_found'), 'error');
        }
      } catch (error: any) {
        showToast('ui.could_not_open_the_log', error?.message || '', 'error');
      }
    },
    [showToast],
  );

  const clearCrash = useCallback(() => setCrashInfo(null), []);

  const api = useMemo(
    () => ({ status, crashInfo, clearCrash, refresh, stopGame, openLog }),
    [clearCrash, crashInfo, openLog, refresh, status, stopGame],
  );

  return <GameContext.Provider value={api}>{children}</GameContext.Provider>;
}
