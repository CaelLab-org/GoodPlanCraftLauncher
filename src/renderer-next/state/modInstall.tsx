import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { t } from '../../i18n';
import type { ResourceProjectType } from '../../types';
import { ModTargetPicker, type TargetChoice, type TargetRow, type TargetState } from '../components/ModTargetPicker';
import { ModpackNamePrompt, type ModpackPromptState } from '../components/ModpackNamePrompt';
import { RESOURCE_TYPES, findInstalledModConflicts, versionMatches } from '../lib/mods';
import { useDialog } from './dialog';
import { useVersions } from './versions';

export interface TargetOptions {
  fileLabel: string;
  version: any;
  projectType: ResourceProjectType;
  item: any;
}

interface ModInstallApi {
  chooseTarget(options: TargetOptions): Promise<TargetChoice | null>;
  promptModpackName(file: string, value: string): Promise<string | null>;
}

const ModInstallContext = createContext<ModInstallApi | null>(null);

export function useModInstall(): ModInstallApi {
  const api = useContext(ModInstallContext);
  if (!api) throw new Error('useModInstall must be used inside ModInstallProvider');
  return api;
}

async function fetchInstalledVersions(): Promise<any[]> {
  try {
    const result: any = await window.gpcl.listInstalledVersions();
    return result?.success ? result.versions || [] : [];
  } catch {
    return [];
  }
}

export function ModInstallProvider({ children }: { children: ReactNode }) {
  const { confirm } = useDialog();
  const versions = useVersions();
  const selected = versions.selected;

  const [target, setTarget] = useState<TargetState | null>(null);
  const [pack, setPack] = useState<ModpackPromptState | null>(null);

  const chooseTarget = useCallback(
    async (options: TargetOptions): Promise<TargetChoice | null> => {
      const installed: any[] = await fetchInstalledVersions();
      const candidates: any[] =
        options.projectType === 'mod'
          ? installed.filter((v: any) => v.hasModLoader || v.hasOptiFine)
          : installed;

      const isBlocked = (row: any): boolean => {
        if (options.projectType !== 'mod') return false;
        const compat = versionMatches(options.version, row, options.projectType);
        return !compat.game || !compat.loader;
      };

      candidates.sort((a: any, b: any) => {
        const ca = versionMatches(options.version, a, options.projectType);
        const cb = versionMatches(options.version, b, options.projectType);
        const score = (v: any, c: any): number =>
          (isBlocked(v) ? 0 : 8) +
          (v.id === selected?.id && v.root === selected?.root ? 8 : 0) +
          (c.game ? 4 : 0) +
          (c.loader ? 2 : 0);
        return (
          score(b, cb) - score(a, ca) || b.id.localeCompare(a.id, undefined, { numeric: true })
        );
      });

      const installedFilesByTarget: Map<string, string[]> = new Map();
      if (
        options.projectType === 'mod' &&
        candidates.length > 0 &&
        window.gpcl &&
        window.gpcl.modsSummary
      ) {
        try {
          const summary: any = await window.gpcl.modsSummary({
            targets: candidates.map((row: any) => ({ versionId: row.id, root: row.root })),
          });
          if (summary?.success && Array.isArray(summary.items)) {
            for (const info of summary.items) {
              const key = `version:${info.root}:${info.versionId}`;
              installedFilesByTarget.set(key, Array.isArray(info.files) ? info.files : []);
            }
          }
        } catch {}
      }

      let emptyMessage: string = '';
      if (candidates.length === 0) {
        emptyMessage =
          options.projectType === 'mod'
            ? t('ui.no_mod_loader_version_installed_yet_install_a_fabric_forge_neoforge_vers_3dcbed')
            : t('ui.no_game_versions_installed_yet_install_one_first_or_choose_a_folder_dire_aacfc6', {
                label: t(RESOURCE_TYPES[options.projectType].labelKey),
                folder: RESOURCE_TYPES[options.projectType].folder,
              });
      }

      const conflictsMap: Map<string, string[]> = new Map();
      const rows: TargetRow[] = [];

      for (const row of candidates) {
        const compat = versionMatches(options.version, row, options.projectType);
        const blocked = isBlocked(row);
        const loaderLabel: string =
          (row.loaders || []).length
            ? (row.loaders || []).join(' / ')
            : row.hasOptiFine
              ? 'OptiFine'
              : t('ui.vanilla');
        const rowKey = `version:${row.root}:${row.id}`;
        const installedFiles: string[] = installedFilesByTarget.get(rowKey) || [];
        const conflicts: string[] =
          options.projectType === 'mod' && installedFiles.length > 0
            ? findInstalledModConflicts(options.item, options.version, installedFiles)
            : [];
        const notes: string[] = [];
        if (row.id === selected?.id && row.root === selected?.root) {
          notes.push(t('ui.currently_launching'));
        }
        if (!blocked && !compat.game) notes.push(t('ui.game_version_mismatch'));
        if (!blocked && !compat.loader) notes.push(t('ui.loader_mismatch'));
        if (options.projectType === 'mod' && !blocked && !row.isolated) {
          notes.push(t('ui.first_install_will_enable_version_isolation'));
        }
        if (installedFiles.length > 0) {
          notes.push(t('ui.mods_installed_count', { count: installedFiles.length }));
        }
        if (conflicts.length > 0) {
          conflictsMap.set(rowKey, conflicts);
          notes.push(t('ui.mod_will_replace', { names: conflicts.slice(0, 2).join(', ') }));
        }

        const reasons: string[] = [];
        if (blocked && !compat.game) reasons.push(t('ui.game_version_mismatch'));
        if (blocked && !compat.loader) reasons.push(t('ui.loader_mismatch'));

        const label: string =
          row.id === row.dirName || !row.dirName ? row.id : `${row.id} · ${row.dirName}`;
        rows.push({
          key: rowKey,
          choice: { kind: 'version', id: row.id, root: row.root, label },
          blocked,
          id: row.id,
          meta: `Minecraft ${row.mcVersion} · ${loaderLabel}`,
          notes,
          reasons,
        });
      }

      const preferred: any =
        candidates.find((v: any) => v.id === selected?.id && !isBlocked(v)) ||
        candidates.find((v: any) => {
          const c = versionMatches(options.version, v, options.projectType);
          return c.game && c.loader;
        }) ||
        candidates.find((v: any) => !isBlocked(v));

      return new Promise<TargetChoice | null>((resolve) => {
        setTarget({
          fileLabel: options.fileLabel,
          rows,
          conflicts: conflictsMap,
          selected: preferred
            ? { kind: 'version', id: preferred.id, root: preferred.root, label: preferred.id }
            : null,
          customDir: '',
          emptyMessage,
          projectType: options.projectType,
          version: options.version,
          item: options.item,
          resolve,
        });
      });
    },
    [selected?.id, selected?.root],
  );

  const selectTarget = useCallback((choice: TargetChoice): void => {
    setTarget((current) => (current ? { ...current, selected: choice } : current));
  }, []);

  const chooseFolder = useCallback(async (): Promise<void> => {
    const dir: string | null = await window.gpcl.selectDirectory();
    if (!dir) return;
    setTarget((current) =>
      current
        ? { ...current, customDir: dir, selected: { kind: 'dir', dir, label: dir } }
        : current,
    );
  }, []);

  const cancelTarget = useCallback((): void => {
    if (!target) return;
    target.resolve(null);
    setTarget(null);
  }, [target]);

  const confirmTarget = useCallback(
    async (choiceOverride?: TargetChoice): Promise<void> => {
      const current = target;
      if (!current) return;
      const selectedChoice: TargetChoice | null = choiceOverride || current.selected;
      if (!selectedChoice) return;

      let conflicts: string[] = [];
      if (current.projectType === 'mod') {
        if (selectedChoice.kind === 'version') {
          conflicts =
            current.conflicts.get(
              `version:${selectedChoice.root}:${selectedChoice.id}`,
            ) || [];
        } else if (current.item && window.gpcl.modsSummary) {
          try {
            const summary: any = await window.gpcl.modsSummary({
              targets: [{ dir: selectedChoice.dir }],
            });
            const files: string[] = Array.isArray(summary?.items?.[0]?.files)
              ? summary.items[0].files
              : [];
            conflicts = findInstalledModConflicts(current.item, current.version, files);
          } catch {}
        }
      }

      if (conflicts.length > 0) {
        const confirmed: boolean = await confirm({
          title: t('ui.replace_existing_mods'),
          message: t('ui.replace_existing_mods_message', {
            names: conflicts.slice(0, 3).join(', '),
          }),
        });
        if (!confirmed) return;
      }

      current.resolve(selectedChoice);
      setTarget(null);
    },
    [target, confirm],
  );

  const promptModpackName = useCallback(
    (file: string, value: string): Promise<string | null> => {
      return new Promise<string | null>((resolve) => {
        setPack({ file, value: String(value || '').slice(0, 64), resolve });
      });
    },
    [],
  );

  const updatePackValue = useCallback((value: string): void => {
    setPack((current) => (current ? { ...current, value } : current));
  }, []);

  const confirmPack = useCallback(
    (name: string): void => {
      if (!pack) return;
      const value: string = String(name || '').trim();
      if (!value) return;
      pack.resolve(value);
      setPack(null);
    },
    [pack],
  );

  const cancelPack = useCallback((): void => {
    if (!pack) return;
    pack.resolve(null);
    setPack(null);
  }, [pack]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        cancelTarget();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, cancelTarget]);

  useEffect(() => {
    if (!pack) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        cancelPack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pack, cancelPack]);

  const api = useMemo<ModInstallApi>(
    () => ({ chooseTarget, promptModpackName }),
    [chooseTarget, promptModpackName],
  );

  return (
    <ModInstallContext.Provider value={api}>
      {children}
      <ModTargetPicker
        target={target}
        onSelect={selectTarget}
        onChooseFolder={() => void chooseFolder()}
        onCancel={cancelTarget}
        onConfirm={(choice) => void confirmTarget(choice)}
      />
      <ModpackNamePrompt
        prompt={pack}
        onChange={updatePackValue}
        onConfirm={confirmPack}
        onCancel={cancelPack}
      />
    </ModInstallContext.Provider>
  );
}
