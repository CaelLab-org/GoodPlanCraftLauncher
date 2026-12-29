import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import { useDialog } from '../state/dialog';
import { useToast } from '../state/toast';

export interface ModManagerSession {
  versionId: string;
  root?: string;
  nonce: number;
}

type ModFilter = 'all' | 'enabled' | 'disabled' | 'updates';

const FILTERS: Array<{ id: ModFilter; label: string }> = [
  { id: 'all', label: 'ui.all' },
  { id: 'enabled', label: 'ui.enabled' },
  { id: 'disabled', label: 'ui.disabled' },
  { id: 'updates', label: 'ui.updates' },
];

const LOADER_NAMES: Record<string, string> = {
  fabric: 'Fabric',
  forge: 'Forge',
  neoforge: 'NeoForge',
  quilt: 'Quilt',
};

function loaderText(loaders: any): string {
  if (!Array.isArray(loaders)) return '';
  return loaders
    .map((loader: any) => LOADER_NAMES[String(loader).toLowerCase()] || String(loader))
    .filter(Boolean)
    .join(' / ');
}

export function ModManagerOverlay({
  session,
  onClose,
}: {
  session: ModManagerSession | null;
  onClose(): void;
}) {
  const { confirm } = useDialog();
  const { show: showToast } = useToast();
  const [mods, setMods] = useState<any[]>([]);
  const [updates, setUpdates] = useState<Map<string, any>>(new Map());
  const [activeFilter, setActiveFilter] = useState<ModFilter>('all');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>(() => (session ? t('ui.loading') : ''));
  const [hint, setHint] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string[]>([]);
  const loadSeq = useRef(0);
  const busyRef = useRef(false);

  const refreshList = useCallback(async (): Promise<void> => {
    if (!session) return;
    const seq: number = ++loadSeq.current;
    let result: any;
    try {
      result = await window.gpcl.modsList({ versionId: session.versionId, root: session.root });
    } catch (error: any) {
      result = { success: false, error: error?.message };
    }
    if (seq !== loadSeq.current) return;

    if (!result?.success) {
      setMods([]);
      setUpdates(new Map());
      setHint(null);
      setStatus(result?.error || t('ui.unknown_error'));
      return;
    }

    const list: any[] = Array.isArray(result.mods) ? result.mods : [];
    setMods(list);
    const present: Set<string> = new Set(list.map((mod: any) => String(mod.file)));
    setUpdates((previous) => {
      const next: Map<string, any> = new Map();
      for (const [file, value] of previous) {
        if (present.has(file)) next.set(file, value);
      }
      return next;
    });
    setHint(result.isolated === false ? t('ui.mods_shared_without_isolation') : null);
    setStatus(t('ui.mods_installed_count', { count: list.length }));
  }, [session]);

  useEffect(() => {
    if (!session) return;
    void refreshList();
  }, [session, refreshList]);

  const beginBusy = (): void => {
    busyRef.current = true;
    setBusy(true);
  };

  const endBusy = (): void => {
    busyRef.current = false;
    setBusy(false);
  };

  const markToggling = (file: string, active: boolean): void => {
    setToggling((previous) =>
      active ? [...previous.filter((item) => item !== file), file] : previous.filter((item) => item !== file),
    );
  };

  const toggleMod = async (mod: any, desired: boolean): Promise<void> => {
    if (!session) return;
    const oldFile: string = String(mod.file);
    markToggling(oldFile, true);
    setMods((previous) =>
      previous.map((item) => (String(item.file) === oldFile ? { ...item, enabled: desired } : item)),
    );
    try {
      const result: any = await window.gpcl.modsSetEnabled({
        versionId: session.versionId,
        root: session.root,
        file: oldFile,
        enabled: desired,
      });
      if (result?.success) {
        const nextFile: string = result.file ? String(result.file) : oldFile;
        if (nextFile !== oldFile) {
          setMods((previous) =>
            previous.map((item) => (String(item.file) === oldFile ? { ...item, file: nextFile } : item)),
          );
          setUpdates((previous) => {
            const pending: any = previous.get(oldFile);
            if (!pending) return previous;
            const next: Map<string, any> = new Map(previous);
            next.delete(oldFile);
            next.set(nextFile, pending);
            return next;
          });
        }
      } else {
        setMods((previous) =>
          previous.map((item) =>
            String(item.file) === oldFile ? { ...item, enabled: !desired } : item,
          ),
        );
        showToast('ui.failed', result?.error || t('ui.unknown_error'), 'error', 'mod-toggle-failed');
      }
    } catch (error: any) {
      setMods((previous) =>
        previous.map((item) =>
          String(item.file) === oldFile ? { ...item, enabled: !desired } : item,
        ),
      );
      showToast('ui.failed', error?.message || t('ui.unknown_error'), 'error', 'mod-toggle-failed');
    } finally {
      markToggling(oldFile, false);
    }
  };

  const deleteMod = async (mod: any): Promise<void> => {
    if (!session) return;
    const name: string = String(mod.name || mod.file);
    const confirmed: boolean = await confirm({
      title: t('ui.delete_mod'),
      message: t('ui.delete_mod_message', { name }),
    });
    if (!confirmed) return;
    try {
      const result: any = await window.gpcl.modsDelete({
        versionId: session.versionId,
        root: session.root,
        file: String(mod.file),
      });
      if (result?.success) {
        const remaining: any[] = mods.filter((item: any) => item !== mod);
        setMods(remaining);
        setUpdates((previous) => {
          const next: Map<string, any> = new Map(previous);
          next.delete(String(mod.file));
          return next;
        });
        setStatus(t('ui.mods_installed_count', { count: remaining.length }));
        showToast('ui.deleted', name, 'success', 'mod-deleted');
      } else {
        showToast('ui.failed', result?.error || t('ui.unknown_error'), 'error', 'mod-delete-failed');
      }
    } catch (error: any) {
      showToast('ui.failed', error?.message || t('ui.unknown_error'), 'error', 'mod-delete-failed');
    }
  };

  const updateMod = async (mod: any): Promise<void> => {
    if (!session || busyRef.current) return;
    const update: any = updates.get(String(mod.file));
    if (!update) return;
    beginBusy();
    setStatus(t('ui.installing'));
    try {
      const result: any = await window.gpcl.modsUpdateInstalled({
        versionId: session.versionId,
        root: session.root,
        file: String(mod.file),
        projectId: String(update.projectId || ''),
        modVersionId: String(update.versionId || ''),
      });
      if (result?.success) {
        setUpdates((previous) => {
          const next: Map<string, any> = new Map(previous);
          next.delete(String(mod.file));
          return next;
        });
        showToast(
          'ui.installation_complete',
          String(update.versionNumber || update.fileName || mod.name || ''),
          'success',
          'mod-updated',
        );
        await refreshList();
      } else {
        showToast(
          'ui.installation_failed',
          result?.error || t('ui.unknown_error'),
          'error',
          'mod-update-failed',
        );
      }
    } catch (error: any) {
      showToast(
        'ui.installation_failed',
        error?.message || t('ui.unknown_error'),
        'error',
        'mod-update-failed',
      );
    } finally {
      endBusy();
    }
  };

  const updateAllMods = async (): Promise<void> => {
    if (!session || busyRef.current) return;
    const targets: any[] = mods.filter((mod: any) => updates.has(String(mod.file)));
    if (targets.length === 0) return;
    beginBusy();
    setStatus(t('ui.installing'));
    let succeeded: number = 0;
    let lastError: string = '';
    for (const mod of targets) {
      const update: any = updates.get(String(mod.file));
      if (!update) continue;
      try {
        const result: any = await window.gpcl.modsUpdateInstalled({
          versionId: session.versionId,
          root: session.root,
          file: String(mod.file),
          projectId: String(update.projectId || ''),
          modVersionId: String(update.versionId || ''),
        });
        if (result?.success) {
          succeeded++;
          setUpdates((previous) => {
            const next: Map<string, any> = new Map(previous);
            next.delete(String(mod.file));
            return next;
          });
        } else {
          lastError = result?.error || lastError;
        }
      } catch (error: any) {
        lastError = error?.message || lastError;
      }
    }
    endBusy();
    await refreshList();
    if (succeeded > 0) {
      showToast(
        'ui.installation_complete',
        t('ui.installed_files_count', { count: succeeded }),
        'success',
        'mods-updated',
      );
    }
    if (lastError) {
      showToast('ui.installation_failed', lastError, 'error', 'mod-update-all-failed');
    }
  };

  const installFromFile = async (): Promise<void> => {
    if (!session || busyRef.current) return;
    beginBusy();
    try {
      const result: any = await window.gpcl.modsInstallFiles({
        versionId: session.versionId,
        root: session.root,
      });
      if (result?.cancelled) return;
      if (result?.success) {
        await refreshList();
        showToast(
          'ui.installation_complete',
          t('ui.installed_files_count', { count: (result.files || []).length }),
          'success',
          'mods-installed',
        );
      } else {
        showToast(
          'ui.installation_failed',
          result?.error || t('ui.unknown_error'),
          'error',
          'mod-install-files-failed',
        );
      }
    } catch (error: any) {
      showToast(
        'ui.installation_failed',
        error?.message || t('ui.unknown_error'),
        'error',
        'mod-install-files-failed',
      );
    } finally {
      endBusy();
    }
  };

  const checkUpdates = async (): Promise<void> => {
    if (!session || busyRef.current) return;
    if (mods.length === 0) {
      setStatus(t('ui.no_mods_installed'));
      return;
    }
    beginBusy();
    setStatus(t('ui.checking'));
    try {
      const result: any = await window.gpcl.modsCheckUpdates({
        versionId: session.versionId,
        root: session.root,
      });
      if (!result?.success) {
        const message: string = result?.error || t('ui.unknown_error');
        setStatus(message);
        showToast('ui.could_not_check_for_updates', message, 'error', 'mod-update-check-failed');
        return;
      }
      const next: Map<string, any> = new Map();
      for (const item of result.results || []) {
        if (item?.hasUpdate && item.update) next.set(String(item.file), item.update);
      }
      setUpdates(next);
      if (result.updates > 0) {
        setStatus(t('ui.count_new_version_s_available', { count: result.updates }));
      } else if (result.unknown > 0) {
        setStatus(t('ui.mod_update_unknown_count', { count: result.unknown }));
      } else {
        setStatus(t('ui.up_to_date'));
      }
    } catch (error: any) {
      showToast(
        'ui.could_not_check_for_updates',
        error?.message || t('ui.unknown_error'),
        'error',
        'mod-update-check-failed',
      );
    } finally {
      endBusy();
    }
  };

  let filtered: any[] = mods;
  if (activeFilter === 'enabled') filtered = mods.filter((mod: any) => mod.enabled);
  else if (activeFilter === 'disabled') filtered = mods.filter((mod: any) => !mod.enabled);
  else if (activeFilter === 'updates') filtered = mods.filter((mod: any) => updates.has(String(mod.file)));

  let emptyText: string = t('ui.no_mods_installed');
  if (activeFilter === 'updates') emptyText = t('ui.up_to_date');
  else if (mods.length > 0) emptyText = t('ui.no_matching_mods');

  const updatableCount: number = mods.filter((mod: any) => updates.has(String(mod.file))).length;

  return (
    <div id="mod-manager-overlay" className={`mod-target-overlay${session ? '' : ' hidden'}`}>
      <div className="mod-target-dialog mod-manager-dialog">
        <div className="mod-target-header">
          <h3>{t('ui.mod_management')}</h3>
          <button
            id="mod-manager-close"
            className="mod-target-close"
            type="button"
            aria-label={t('ui.close')}
            onClick={onClose}
          >
            <span className="icon icon-close" />
          </button>
        </div>
        <div id="mod-manager-version" className="mod-target-file">
          {`${t('ui.version')}: ${session?.versionId || ''}`}
        </div>
        <div id="mod-manager-hint" className={`mod-manager-hint${hint ? '' : ' hidden'}`}>
          {hint || ''}
        </div>
        <div className="mod-manager-toolbar">
          <button
            id="mod-manager-install-file"
            className="mod-target-btn"
            type="button"
            disabled={busy}
            onClick={() => void installFromFile()}
          >
            {t('ui.install_from_file')}
          </button>
          <button
            id="mod-manager-check-updates"
            className="mod-target-btn"
            type="button"
            disabled={busy || mods.length === 0}
            onClick={() => void checkUpdates()}
          >
            {t('ui.check_for_updates')}
          </button>
          <button
            id="mod-manager-update-all"
            className={`mod-target-btn primary${updatableCount === 0 ? ' hidden' : ''}`}
            type="button"
            disabled={busy}
            onClick={() => void updateAllMods()}
          >
            {t('ui.update_all')}
          </button>
          <span id="mod-manager-status" className="mod-manager-status">
            {status}
          </span>
        </div>
        <div className="mod-manager-filters">
          {FILTERS.map((filter) => (
            <button
              key={filter.id}
              className={`mod-manager-filter${activeFilter === filter.id ? ' active' : ''}`}
              type="button"
              data-filter={filter.id}
              onClick={() => setActiveFilter(filter.id)}
            >
              {t(filter.label)}
            </button>
          ))}
        </div>
        <div id="mod-manager-list" className="mod-target-list mod-manager-list">
          {filtered.length === 0 ? (
            <div className="mod-empty">{emptyText}</div>
          ) : (
            filtered.map((mod: any) => {
              const update: any = updates.get(String(mod.file));
              const loader: string = loaderText(mod.loaders);
              const metaParts: string[] = [String(mod.file)];
              if (loader) metaParts.push(loader);
              metaParts.push(t(mod.enabled ? 'ui.enabled' : 'ui.disabled'));
              return (
                <div
                  key={String(mod.file)}
                  className={`mod-manager-row${mod.enabled ? '' : ' disabled'}`}
                  data-file={String(mod.file)}
                >
                  <div className="mod-manager-icon">
                    <span className="icon icon-box" />
                  </div>
                  <div className="mod-manager-info">
                    <div className="mod-manager-title">
                      <span>{mod.name || mod.file}</span>
                      {mod.version ? <span className="mod-manager-version">{mod.version}</span> : null}
                      {update ? <span className="mod-manager-badge">{t('ui.update_available')}</span> : null}
                    </div>
                    <div className="mod-manager-meta" title={mod.description || ''}>
                      {metaParts.join(' · ')}
                    </div>
                  </div>
                  <div className="mod-manager-actions">
                    {update ? (
                      <button
                        className="mod-manager-update-btn"
                        type="button"
                        title={update.versionNumber || ''}
                        disabled={busy}
                        onClick={() => void updateMod(mod)}
                      >
                        {t('ui.update')}
                      </button>
                    ) : null}
                    <label className="toggle-switch">
                      <input
                        type="checkbox"
                        checked={Boolean(mod.enabled)}
                        disabled={toggling.includes(String(mod.file))}
                        onChange={(event) => void toggleMod(mod, event.target.checked)}
                      />
                      <span className="slider" />
                    </label>
                    <button
                      className="mod-manager-delete-btn"
                      type="button"
                      title={t('ui.delete_mod')}
                      onClick={() => void deleteMod(mod)}
                    >
                      <span className="icon icon-trash" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
        <div className="mod-target-actions">
          <div />
          <div className="mod-target-actions-right">
            <button id="mod-manager-close-bottom" className="mod-target-btn" type="button" onClick={onClose}>
              {t('ui.close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
