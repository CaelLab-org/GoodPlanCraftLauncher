import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from '../../i18n';
import {
  getVersionHistory,
  getVersionInfoCached,
  recordVersionLaunch,
  type VersionEntry,
} from '../lib/versions';
import { useToast } from './toast';

export interface VersionSelection {
  id: string;
  root: string;
}

interface ImportResult {
  success?: boolean;
  versionId?: string;
  error?: string;
  cancelled?: boolean;
}

interface VersionsApi {
  entries: VersionEntry[];
  loaded: boolean;
  selected: VersionSelection | null;
  select(entry: VersionEntry | null): void;
  history: Record<string, any>;
  search: string;
  setSearch(value: string): void;
  dirFilter: string;
  setDirFilter(value: string): void;
  visible: VersionEntry[];
  total: number;
  rootOptions: Array<{ value: string; label: string }>;
  refresh(silent?: boolean): Promise<VersionEntry[]>;
  recordLaunch(versionId: string): Promise<void>;
  importLocal(): Promise<ImportResult>;
}

const VersionsContext = createContext<VersionsApi | null>(null);

export function useVersions(): VersionsApi {
  const api = useContext(VersionsContext);
  if (!api) throw new Error('useVersions must be used inside VersionsProvider');
  return api;
}

export function useVersionInfo(entry: VersionEntry | null): any {
  const [info, setInfo] = useState<any>(null);

  useEffect(() => {
    let active = true;
    if (!entry) {
      setInfo(null);
      return;
    }
    void getVersionInfoCached(entry.id, entry.root).then((value) => {
      if (active) setInfo(value);
    });
    return () => {
      active = false;
    };
  }, [entry?.id, entry?.root]);

  return info;
}

export function VersionsProvider({ children }: { children: ReactNode }) {
  const { show: showToast } = useToast();
  const [entries, setEntries] = useState<VersionEntry[]>([]);
  const [history, setHistory] = useState<Record<string, any>>({});
  const [dirs, setDirs] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<VersionSelection | null>(null);
  const [search, setSearch] = useState('');
  const [dirFilter, setDirFilter] = useState('');
  const signatureRef = useRef('');

  const refresh = useCallback(
    async (silent = true): Promise<VersionEntry[]> => {
      try {
        const raw: any = await window.gpcl.scanVersionEntries(undefined, silent);
        const nextEntries: VersionEntry[] = Array.isArray(raw) ? raw : [];
        const [dirsResult, hist] = await Promise.all([
          window.gpcl.getGameDirs().catch(() => null),
          getVersionHistory(),
        ]);
        const nextDirs = Array.isArray(dirsResult?.dirs) ? dirsResult.dirs : [];
        const signature = JSON.stringify([nextEntries, nextDirs, hist]);
        if (signature !== signatureRef.current) {
          signatureRef.current = signature;
          setEntries(nextEntries);
          setDirs(nextDirs);
          setHistory(hist);
        }
        setLoaded(true);
        return nextEntries;
      } catch (error: any) {
        if (!silent) showToast('ui.scan_failed', error?.message || String(error), 'error');
        setLoaded(true);
        return [];
      }
    },
    [showToast],
  );

  useEffect(() => {
    void refresh(true);
    const timer = window.setInterval(() => {
      void refresh(true);
    }, 2000);
    const onGameDirsChanged = (): void => {
      void refresh(true);
    };
    window.addEventListener('gpcl-game-dirs-changed', onGameDirsChanged);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('gpcl-game-dirs-changed', onGameDirsChanged);
    };
  }, [refresh]);

  const rootOptions = useMemo(() => {
    const roots: string[] = [];
    const labels = new Map<string, string>();
    for (const dir of dirs) {
      const root = String(dir.path || '');
      if (!root || roots.includes(root)) continue;
      roots.push(root);
      labels.set(root, String(dir.name || root));
    }
    for (const entry of entries) {
      if (!roots.includes(entry.root)) {
        roots.push(entry.root);
        labels.set(entry.root, entry.name);
      }
    }
    return [
      { value: '', label: t('ui.all_folders') },
      ...roots.map((root) => ({ value: root, label: labels.get(root) || root })),
    ];
  }, [dirs, entries]);

  const sorted = useMemo(() => {
    const filtered = dirFilter ? entries.filter((entry) => entry.root === dirFilter) : entries;
    return [...filtered].sort((a, b) => {
      const timeA = history[a.id]?.lastLaunch || history[a.id]?.downloadTime || 0;
      const timeB = history[b.id]?.lastLaunch || history[b.id]?.downloadTime || 0;
      return timeB - timeA || a.id.localeCompare(b.id, undefined, { numeric: true });
    });
  }, [entries, dirFilter, history]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? sorted.filter((entry) => entry.id.toLowerCase().includes(query)) : sorted;
  }, [sorted, search]);

  useEffect(() => {
    if (!loaded) return;
    setSelected((current) => {
      const stillThere = Boolean(
        current && entries.some((entry) => entry.id === current.id && entry.root === current.root),
      );
      if (stillThere) return current;
      if (visible.length > 0) return { id: visible[0].id, root: visible[0].root };
      return current ? null : current;
    });
  }, [entries, visible, loaded]);

  const select = useCallback((entry: VersionEntry | null) => {
    setSelected(entry ? { id: entry.id, root: entry.root } : null);
  }, []);

  const recordLaunch = useCallback(async (versionId: string) => {
    await recordVersionLaunch(versionId);
    setHistory(await getVersionHistory());
  }, []);

  const importLocal = useCallback(async (): Promise<ImportResult> => {
    try {
      const dialog: any = await window.gpcl.showMessageDialog({
        type: 'question',
        title: t('ui.import_local_version'),
        message: t('ui.import_a_version_folder_or_an_archive'),
        buttons: [t('ui.choose_version_folder'), t('ui.choose_version_archive'), t('ui.cancel')],
        defaultId: 0,
        cancelId: 2,
      });
      const response: number = dialog?.response ?? 2;
      if (response === 2) return { cancelled: true };

      const sourcePath: string | null =
        response === 0 ? await window.gpcl.selectVersionFolder() : await window.gpcl.selectVersionArchive();
      if (!sourcePath) return { cancelled: true };

      const result: any = await window.gpcl.installLocalVersion(sourcePath);
      if (result?.success) {
        await refresh(false);
        return { success: true, versionId: result.versionId };
      }
      return { success: false, error: result?.error || t('ui.unknown_error') };
    } catch (error: any) {
      return { success: false, error: error?.message || t('ui.unknown_error') };
    }
  }, [refresh]);

  const api = useMemo<VersionsApi>(
    () => ({
      entries,
      loaded,
      selected,
      select,
      history,
      search,
      setSearch,
      dirFilter,
      setDirFilter,
      visible,
      total: sorted.length,
      rootOptions,
      refresh,
      recordLaunch,
      importLocal,
    }),
    [
      dirFilter,
      entries,
      history,
      importLocal,
      loaded,
      recordLaunch,
      refresh,
      rootOptions,
      search,
      select,
      selected,
      sorted.length,
      visible,
    ],
  );

  return <VersionsContext.Provider value={api}>{children}</VersionsContext.Provider>;
}
