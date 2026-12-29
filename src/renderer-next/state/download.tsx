import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from '../../i18n';
import { recordVersionDownload } from '../lib/versions';
import { useLaunch } from './launch';
import { useNamePrompt } from './namePrompt';
import { useSettings } from './settings';
import { useToast } from './toast';
import { useVersions } from './versions';

export type DownloadTaskStatus = 'queued' | 'running' | 'done' | 'error';

export interface DownloadTask {
  id: string;
  versionId: string;
  loaderType: string;
  loaderVersion: string;
  loaderName: string;
  installFabricApi: boolean;
  displayName: string;
  instanceName?: string;
  status: DownloadTaskStatus;
  percent: number;
  message: string;
  finalVersionId?: string;
  error?: string;
  modpack?: {
    source: string;
    projectId: string;
    versionId: string;
    gameVersion: string;
    instanceName: string;
  };
  modInstall?: { direct: boolean; payload: any };
  javaInstall?: { version: string };
}

export interface DownloadProgress {
  percent: number;
  label: string;
  speed: number;
  current: number;
  total: number;
  stage: string | null;
}

export interface LoaderSelection {
  type: string;
  version: string;
  name: string;
}

interface DownloadApi {
  tasks: DownloadTask[];
  activeTask: DownloadTask | null;
  running: boolean;
  queuedCount: number;
  progress: DownloadProgress | null;
  pageStatus: string;
  beginVersionDownload(versionId: string, loader: LoaderSelection, installFabricApi: boolean): Promise<boolean>;
  startDownload(options: {
    versionId: string;
    displayName: string;
    loaderType?: string;
    loaderVersion?: string;
    loaderName?: string;
    installFabricApi?: boolean;
    instanceName?: string;
  }): void;
  startJavaInstall(javaVersion: string): Promise<any>;
  startModInstall(options: { direct: boolean; payload: any; displayName: string }): Promise<any>;
  startModpackInstall(options: {
    source: string;
    projectId: string;
    versionId: string;
    gameVersion: string;
    instanceName: string;
  }): void;
  cancelActive(): void;
  removeQueued(taskId: string): void;
  clearCompleted(): void;
}

interface DownloadActionsApi {
  pageStatus: string;
  setPageStatus(status: string): void;
  beginVersionDownload(versionId: string, loader: LoaderSelection, installFabricApi: boolean): Promise<boolean>;
  startDownload(options: {
    versionId: string;
    displayName: string;
    loaderType?: string;
    loaderVersion?: string;
    loaderName?: string;
    installFabricApi?: boolean;
    instanceName?: string;
  }): void;
  startJavaInstall(javaVersion: string): Promise<any>;
  startModInstall(options: { direct: boolean; payload: any; displayName: string }): Promise<any>;
  startModpackInstall(options: {
    source: string;
    projectId: string;
    versionId: string;
    gameVersion: string;
    instanceName: string;
  }): void;
  cancelActive(): void;
  removeQueued(taskId: string): void;
  clearCompleted(): void;
}

const DownloadContext = createContext<DownloadApi | null>(null);
const DownloadActionsContext = createContext<DownloadActionsApi | null>(null);

export function useDownload(): DownloadApi {
  const api = useContext(DownloadContext);
  if (!api) throw new Error('useDownload must be used inside DownloadProvider');
  return api;
}

export function useDownloadActions(): DownloadActionsApi {
  const api = useContext(DownloadActionsContext);
  if (!api) throw new Error('useDownloadActions must be used inside DownloadProvider');
  return api;
}

function normalizeError(message: string): string {
  if (/cancel/i.test(message)) return t('ui.download_cancelled');
  if (
    /^\s*(unable to verify the first certificate|unable to get local issuer certificate|self[- ]signed certificate|net::ERR_CERT_|CERT_HAS_EXPIRED|CERT_AUTHORITY_INVALID)/i.test(
      message,
    )
  ) {
    return t('ui.https_certificate_error');
  }
  return message;
}

export function DownloadProvider({ children }: { children: ReactNode }) {
  const { show: showToast } = useToast();
  const { settings } = useSettings();
  const { prompt } = useNamePrompt();
  const versions = useVersions();
  const launch = useLaunch();

  const launchRef = useRef(launch);
  launchRef.current = launch;
  const versionsRef = useRef(versions);
  versionsRef.current = versions;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const tasksRef = useRef<DownloadTask[]>([]);
  const activeRef = useRef<DownloadTask | null>(null);
  const seqRef = useRef(0);
  const queueRunningRef = useRef(false);
  const resolversRef = useRef(new Map<string, Array<(result: any) => void>>());

  const [tasks, setTasks] = useState<DownloadTask[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [pageStatus, setPageStatus] = useState('');
  const [running, setRunning] = useState(false);

  const syncTasks = useCallback(() => {
    setTasks(tasksRef.current.map((task) => ({ ...task })));
  }, []);

  const addTaskResolver = (taskId: string, resolve: (result: any) => void) => {
    const list = resolversRef.current.get(taskId) || [];
    list.push(resolve);
    resolversRef.current.set(taskId, list);
  };

  const resolveTaskResult = (taskId: string, result: any) => {
    const list = resolversRef.current.get(taskId);
    if (!list) return;
    resolversRef.current.delete(taskId);
    for (const resolve of list) resolve(result);
  };

  useEffect(() => {
    const offProgress = window.gpcl.onDownloadProgress?.((data: any) => {
      const task = activeRef.current;
      if (!task || task.modInstall) return;
      const percent = Number(data?.percent) || 0;
      task.percent = percent;
      task.message = data?.label ? t('ui.downloading_label', { label: data.label }) : t('ui.downloading');
      setProgress({
        percent,
        label: String(data?.label || ''),
        speed: Number(data?.speed) || 0,
        current: Number(data?.current) || 0,
        total: Number(data?.total) || 0,
        stage: null,
      });
      syncTasks();
    });

    const offInstall = window.gpcl.onInstallStage?.((data: any) => {
      const task = activeRef.current;
      if (!task || task.modInstall || !data?.message) return;
      task.message = String(data.message);
      setPageStatus(String(data.message));
      launchRef.current.setStatus(String(data.message));
      setProgress((current) => ({
        percent: current?.percent ?? 0,
        label: String(data.message),
        speed: 0,
        current: current?.current ?? 0,
        total: current?.total ?? 0,
        stage: String(data.message),
      }));
      syncTasks();
    });

    const offModProgress = window.gpcl.onModDownloadProgress?.((data: any) => {
      const task = activeRef.current;
      if (!task || !task.modInstall || !data) return;
      const percent = Number(data?.percent) || 0;
      task.percent = percent;
      task.message = data?.label ? t('ui.downloading_label', { label: data.label }) : t('ui.downloading');
      setProgress({
        percent,
        label: String(data?.label || ''),
        speed: Number(data?.speed) || 0,
        current: 0,
        total: 0,
        stage: null,
      });
      syncTasks();
    });

    return () => {
      offProgress?.();
      offInstall?.();
      offModProgress?.();
    };
  }, [syncTasks]);

  const runTask = useCallback(
    async (task: DownloadTask) => {
      activeRef.current = task;
      setActiveId(task.id);
      task.status = 'running';
      task.percent = 0;
      task.message = t('ui.preparing_download');
      syncTasks();
      setProgress({ percent: 0, label: '', speed: 0, current: 0, total: 0, stage: null });

      const startStatus = t('ui.downloading_name', { name: task.displayName });
      setPageStatus(startStatus);
      launchRef.current.setStatus(startStatus);

      try {
        const maxConcurrent = Number(settingsRef.current?.download?.maxConcurrent) || 64;

        if (task.javaInstall) {
          const result: any = await window.gpcl.installJava(task.javaInstall.version);
          if (result?.success) {
            task.status = 'done';
            task.percent = 100;
            task.message = t('ui.done');
            const readyText = t('ui.java_version_is_ready', { version: task.javaInstall.version });
            showToast('ui.installation_complete_2', readyText, 'success', 'java-install-success');
            launchRef.current.setStatus(readyText, 'success');
            setPageStatus(readyText);
          } else {
            task.status = 'error';
            task.error = normalizeError(result?.error || t('ui.unknown_error'));
            showToast('ui.installation_failed', task.error, 'error', 'java-install-failed');
            launchRef.current.setStatus(t('ui.download_failed_error_2', { error: task.error }), 'error');
            setPageStatus(t('ui.download_failed_error_2', { error: task.error }));
          }
          resolveTaskResult(task.id, result?.success ? result : { success: false, error: task.error });
          syncTasks();
          return;
        }

        if (task.modInstall) {
          const result: any = task.modInstall.direct
            ? await window.gpcl.modsInstallDirect(task.modInstall.payload)
            : await window.gpcl.modsInstall(task.modInstall.payload);
          if (result?.success) {
            task.status = 'done';
            task.percent = 100;
            task.message = t('ui.done');
            setPageStatus(t('ui.installation_complete'));
            launchRef.current.setStatus(t('ui.installation_complete'), 'success');
          } else {
            task.status = 'error';
            task.error = normalizeError(result?.error || t('ui.unknown_error'));
            setPageStatus(t('ui.download_failed_error_2', { error: task.error }));
            launchRef.current.setStatus(t('ui.download_failed_error_2', { error: task.error }), 'error');
          }
          resolveTaskResult(task.id, result?.success ? result : { success: false, error: task.error });
          syncTasks();
          return;
        }

        const result: any = task.modpack
          ? await window.gpcl.modpackInstall({ ...task.modpack, maxConcurrent })
          : task.loaderType
            ? await window.gpcl.downloadWithModLoader(
                task.versionId,
                task.loaderType,
                task.loaderVersion,
                maxConcurrent,
                { installFabricApi: task.installFabricApi },
              )
            : await window.gpcl.downloadVersion(task.versionId, maxConcurrent);

        if (result?.success) {
          task.status = 'done';
          task.percent = 100;
          let finalVersionId: string = result.finalVersionId || result.instanceName || task.versionId;

          if (task.instanceName && task.instanceName !== finalVersionId) {
            const created: any = await window.gpcl.createVersionInstance({
              baseVersionId: finalVersionId,
              name: task.instanceName,
              loaderType: task.loaderType,
              loaderVersion: task.loaderVersion,
            });
            if (created?.success && created.versionId) {
              finalVersionId = created.versionId;
            } else if (created?.error) {
              showToast('ui.instance_create_failed', created.error, 'warning', 'instance-create-failed');
            }
          }

          task.finalVersionId = finalVersionId;
          task.message = t('ui.done');

          await recordVersionDownload(finalVersionId);
          await versionsRef.current.refresh(true);

          const completeName = t('ui.download_complete_name', { name: finalVersionId });
          setPageStatus(completeName);
          launchRef.current.setStatus(completeName, 'success');
          showToast('ui.download_complete', t('ui.name_is_ready', { name: finalVersionId }), 'success', 'download-complete');
          if (result.fabricApiError) {
            showToast('ui.fabric_api_was_not_installed', result.fabricApiError, 'warning', 'fabric-api-failed');
          } else if (Array.isArray(result.fabricApiFiles) && result.fabricApiFiles.length > 0) {
            task.message = '完成 · 已带 Fabric API';
          }
          if (task.modpack && Number(result.skipped) > 0) {
            showToast(
              'ui.some_files_were_skipped',
              t('ui.count_optional_or_server_side_files_were_not_downloaded', { count: result.skipped }),
              'info',
              'modpack-skipped',
            );
          }
        } else {
          task.status = 'error';
          task.error = normalizeError(result?.error || t('ui.unknown_error'));
          showToast(
            'ui.download_failed',
            t('ui.name_error', { name: task.displayName, error: task.error }),
            'error',
            'download-error',
          );
          setPageStatus(t('ui.download_failed_error_2', { error: task.error }));
          launchRef.current.setStatus(t('ui.download_failed_error_2', { error: task.error }), 'error');
        }

        resolveTaskResult(task.id, result?.success ? result : { success: false, error: task.error });
        syncTasks();
      } catch (error: any) {
        task.status = 'error';
        task.error = normalizeError(error?.message || String(error));
        if (task.modInstall || task.javaInstall) {
          resolveTaskResult(task.id, { success: false, error: task.error });
          syncTasks();
          return;
        }
        showToast('ui.download_error', task.error, 'error', 'download-error');
        setPageStatus(t('ui.download_error_error', { error: task.error }));
        launchRef.current.setStatus(t('ui.download_error_error', { error: task.error }), 'error');
        resolveTaskResult(task.id, { success: false, error: task.error });
        syncTasks();
      } finally {
        activeRef.current = null;
        setActiveId(null);
        syncTasks();
      }
    },
    [showToast, syncTasks],
  );

  const runTaskRef = useRef(runTask);
  runTaskRef.current = runTask;

  const processQueue = useCallback(async () => {
    if (queueRunningRef.current) return;
    queueRunningRef.current = true;
    setRunning(true);
    try {
      while (true) {
        const next = tasksRef.current.find((task) => task.status === 'queued');
        if (!next) break;
        await runTaskRef.current(next);
      }
    } finally {
      queueRunningRef.current = false;
      setRunning(false);
      syncTasks();
    }
  }, [syncTasks]);

  const startDownload = useCallback(
    (options: {
      versionId: string;
      displayName: string;
      loaderType?: string;
      loaderVersion?: string;
      loaderName?: string;
      installFabricApi?: boolean;
      instanceName?: string;
    }) => {
      const loaderType = options.loaderType || '';
      const displayName = options.displayName;
      const duplicate = tasksRef.current.some(
        (task) =>
          (task.status === 'queued' || task.status === 'running') &&
          task.versionId === options.versionId &&
          task.loaderType === loaderType &&
          (!options.instanceName || task.displayName === displayName),
      );
      if (duplicate) {
        showToast('ui.already_in_the_queue', displayName, 'info', 'download-duplicate');
        return;
      }

      const task: DownloadTask = {
        id: `task-${++seqRef.current}`,
        versionId: options.versionId,
        loaderType,
        loaderVersion: options.loaderVersion || '',
        loaderName: options.loaderName || '',
        installFabricApi: options.installFabricApi !== false,
        displayName,
        instanceName: options.instanceName,
        status: 'queued',
        percent: 0,
        message: t('ui.queued'),
      };
      tasksRef.current.push(task);
      syncTasks();
      if (!queueRunningRef.current) void processQueue();
    },
    [processQueue, showToast, syncTasks],
  );

  const beginVersionDownload = useCallback(
    async (versionId: string, loader: LoaderSelection, installFabricApi: boolean) => {
      if (!versionId) return false;
      const autoName = loader.type ? `${loader.name} ${versionId}` : `Minecraft ${versionId}`;
      const name = await prompt({
        title: t('ui.download'),
        file: autoName,
        value: autoName,
        note: t('ui.version_name_note', { version: versionId }),
      });
      if (name === null) return false;
      const customName = String(name || '').trim();
      startDownload({
        versionId,
        displayName: customName || autoName,
        loaderType: loader.type,
        loaderVersion: loader.version,
        loaderName: loader.name,
        installFabricApi,
        instanceName: customName && customName !== autoName ? customName : undefined,
      });
      return true;
    },
    [prompt, startDownload],
  );

  const startJavaInstall = useCallback(
    (javaVersion: string) => {
      return new Promise<any>((resolve) => {
        const displayName = t('ui.installing_java_version', { version: javaVersion });
        const existing = tasksRef.current.find(
          (task) =>
            (task.status === 'queued' || task.status === 'running') &&
            task.javaInstall?.version === javaVersion,
        );
        if (existing) {
          addTaskResolver(existing.id, resolve);
          showToast('ui.already_in_the_queue', displayName, 'info', 'java-install-duplicate');
          return;
        }

        const task: DownloadTask = {
          id: `task-${++seqRef.current}`,
          versionId: '',
          loaderType: '',
          loaderVersion: '',
          loaderName: '',
          installFabricApi: false,
          displayName,
          status: 'queued',
          percent: 0,
          message: t('ui.queued'),
          javaInstall: { version: javaVersion },
        };
        addTaskResolver(task.id, resolve);
        tasksRef.current.push(task);
        syncTasks();
        if (!queueRunningRef.current) void processQueue();
      });
    },
    [processQueue, showToast, syncTasks],
  );

  const startModInstall = useCallback(
    (options: { direct: boolean; payload: any; displayName: string }) => {
      return new Promise<any>((resolve) => {
        const task: DownloadTask = {
          id: `task-${++seqRef.current}`,
          versionId: '',
          loaderType: '',
          loaderVersion: '',
          loaderName: '',
          installFabricApi: false,
          displayName: options.displayName,
          status: 'queued',
          percent: 0,
          message: t('ui.queued'),
          modInstall: { direct: options.direct, payload: options.payload },
        };
        addTaskResolver(task.id, resolve);
        tasksRef.current.push(task);
        syncTasks();
        if (!queueRunningRef.current) void processQueue();
      });
    },
    [processQueue, syncTasks],
  );

  const startModpackInstall = useCallback(
    (options: {
      source: string;
      projectId: string;
      versionId: string;
      gameVersion: string;
      instanceName: string;
    }) => {
      const task: DownloadTask = {
        id: `task-${++seqRef.current}`,
        versionId: '',
        loaderType: '',
        loaderVersion: '',
        loaderName: '',
        installFabricApi: false,
        displayName: t('ui.modpack_name', { name: options.instanceName }),
        status: 'queued',
        percent: 0,
        message: t('ui.queued'),
        modpack: options,
      };
      tasksRef.current.push(task);
      syncTasks();
      if (!queueRunningRef.current) void processQueue();
    },
    [processQueue, syncTasks],
  );

  const cancelActive = useCallback(() => {
    const task = activeRef.current;
    if (!task) return;
    task.message = t('ui.cancelling');
    setProgress((current) =>
      current ? { ...current, label: t('ui.cancelling'), stage: t('ui.cancelling') } : current,
    );
    syncTasks();
    if (window.gpcl.cancelDownloadOnly) void window.gpcl.cancelDownloadOnly();
  }, [syncTasks]);

  const removeQueued = useCallback(
    (taskId: string) => {
      const index = tasksRef.current.findIndex((task) => task.id === taskId);
      if (index < 0 || tasksRef.current[index].status !== 'queued') return;
      const removed = tasksRef.current.splice(index, 1)[0];
      resolveTaskResult(removed.id, { success: false, error: t('ui.cancelled') });
      syncTasks();
    },
    [syncTasks],
  );

  const clearCompleted = useCallback(() => {
    tasksRef.current = tasksRef.current.filter(
      (task) => task.status !== 'done' && task.status !== 'error',
    );
    syncTasks();
  }, [syncTasks]);

  const activeTask = activeId ? tasks.find((task) => task.id === activeId) || null : null;
  const queuedCount = tasks.filter((task) => task.status === 'queued').length;

  const api = useMemo<DownloadApi>(
    () => ({
      tasks,
      activeTask,
      running,
      queuedCount,
      progress,
      pageStatus,
      beginVersionDownload,
      startDownload,
      startJavaInstall,
      startModInstall,
      startModpackInstall,
      cancelActive,
      removeQueued,
      clearCompleted,
    }),
    [
      activeTask,
      beginVersionDownload,
      cancelActive,
      clearCompleted,
      pageStatus,
      progress,
      queuedCount,
      removeQueued,
      running,
      startDownload,
      startJavaInstall,
      startModInstall,
      startModpackInstall,
      tasks,
    ],
  );

  const actions = useMemo<DownloadActionsApi>(
    () => ({
      pageStatus,
      setPageStatus,
      beginVersionDownload,
      startDownload,
      startJavaInstall,
      startModInstall,
      startModpackInstall,
      cancelActive,
      removeQueued,
      clearCompleted,
    }),
    [
      beginVersionDownload,
      cancelActive,
      clearCompleted,
      pageStatus,
      removeQueued,
      setPageStatus,
      startDownload,
      startJavaInstall,
      startModInstall,
      startModpackInstall,
    ],
  );

  return (
    <DownloadContext.Provider value={api}>
      <DownloadActionsContext.Provider value={actions}>{children}</DownloadActionsContext.Provider>
    </DownloadContext.Provider>
  );
}
