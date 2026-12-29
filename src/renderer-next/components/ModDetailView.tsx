import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { t } from '../../i18n';
import type { ResourceProjectType } from '../../types';
import {
  IMPLICIT_FABRIC_API,
  categoryLabel,
  compareMcVersion,
  formatCount,
  formatVersionSize,
  groupVersionsByMc,
  installKey,
  projectWebUrl,
  relativeTime,
} from '../lib/mods';
import { useToast } from '../state/toast';

export type InstallState = 'installing' | 'installed' | 'queued';

function hideBrokenImage(event: SyntheticEvent<HTMLImageElement>): void {
  event.currentTarget.style.visibility = 'hidden';
}

function copyToClipboard(text: string, onDone: () => void): void {
  try {
    void navigator.clipboard
      .writeText(text)
      .then(onDone)
      .catch(() => {
        const area: HTMLTextAreaElement = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
        onDone();
      });
  } catch {
    onDone();
  }
}

function ModDetailHeader({
  item,
  versions,
}: {
  item: any;
  versions: any[];
}) {
  const { show: showToast } = useToast();
  const chinese: string = String(item.chineseName || '');
  const title: string = String(item.title || '');
  const display: string = chinese || title;
  const alternate: string = chinese && title ? ` | ${title}` : '';
  const versionsList: string[] = Array.from(
    new Set((versions || []).flatMap((v: any) => v.gameVersions || [])),
  )
    .filter(Boolean)
    .sort(compareMcVersion);
  const versionSummary: string =
    versionsList.slice(0, 4).join(', ') + (versionsList.length > 4 ? ' …' : '');
  const loadersList: string[] = Array.from(
    new Set((versions || []).flatMap((v: any) => v.loaders || [])),
  ).filter(Boolean);
  const loaderSummary: string = loadersList
    .map((loader: string) => loader.charAt(0).toUpperCase() + loader.slice(1))
    .join(' / ');
  const webUrl: string = projectWebUrl(item, item.projectType || 'mod');
  const sourceLabel: string = String(
    item.sourceLabel || (item.sourceKind === 'curseforge' ? 'CurseForge' : 'Modrinth'),
  );
  const nameProviders: any[] = Array.isArray(item.nameProviders) ? item.nameProviders : [];
  const prefix: string =
    (categoryLabel(item.categories || []) ? `${categoryLabel(item.categories || [])} · ` : '') +
    (loaderSummary ? `${loaderSummary} ` : '') +
    (versionSummary ? `${versionSummary} · ` : '');

  return (
    <div id="mod-detail-head" className="mod-detail-head">
      <img src={item.iconUrl || ''} alt="" onError={hideBrokenImage} />
      <div className="mod-detail-info">
        <div className="mod-detail-title">
          <span className="mod-detail-cn">{display}</span>
          {alternate && <span className="mod-detail-en">{alternate}</span>}
        </div>
        <div className="mod-detail-meta">
          {prefix}
          {t('ui.count_downloads', { count: formatCount(item.downloads || 0) })}{' '}
          <span className="mod-source-tag">{sourceLabel}</span>
        </div>
        <div className="mod-detail-desc">{item.description || ''}</div>
        <div className="mod-detail-actions">
          {webUrl && (
            <button
              className="mod-detail-action"
              data-act="web"
              type="button"
              onClick={() => void window.gpcl.openExternal(webUrl)}
            >
              {t('ui.open_on_source', { source: sourceLabel })}
            </button>
          )}
          {nameProviders.map((provider: any) => (
            <button
              key={provider.id}
              className="mod-detail-action"
              data-act="name-provider"
              data-url={provider.url || ''}
              type="button"
              onClick={() => {
                if (provider.url) void window.gpcl.openExternal(String(provider.url));
              }}
            >
              {provider.id === 'mcmod' ? t('ui.open_on_mcmod') : t('ui.open_on_130wiki')}
            </button>
          ))}
          <button
            className="mod-detail-action"
            data-act="copy"
            type="button"
            onClick={() =>
              copyToClipboard(display, () =>
                showToast('ui.name_copied', display, 'success', 'mod-name-copied'),
              )
            }
          >
            {t('ui.copy_name')}
          </button>
        </div>
      </div>
    </div>
  );
}

interface DependencyState {
  phase: 'idle' | 'loading' | 'none' | 'empty' | 'ready' | 'error';
  projects: any[];
  error: string;
}

function ModDependencyList({
  item,
  mcVersion,
  files,
  onOpenProject,
}: {
  item: any;
  mcVersion: string;
  files: any[];
  onOpenProject(item: any): void;
}) {
  const [state, setState] = useState<DependencyState>({
    phase: 'idle',
    projects: [],
    error: '',
  });
  const loadedRef = useRef(false);

  const loadDependencies = useCallback(async (): Promise<void> => {
    if (loadedRef.current) return;
    loadedRef.current = true;

    const fabricGroup: boolean = files.some((v: any) => (v.loaders || []).includes('fabric'));
    const ids: string[] = Array.from(
      new Set(
        files.flatMap((v: any) =>
          (v.dependencies || [])
            .filter(
              (d: any) =>
                d.type === 'required' &&
                d.projectId &&
                !(fabricGroup && String(d.projectId) === IMPLICIT_FABRIC_API),
            )
            .map((d: any) => String(d.projectId)),
        ),
      ),
    );
    if (ids.length === 0) {
      setState({ phase: 'none', projects: [], error: '' });
      return;
    }

    setState({ phase: 'loading', projects: [], error: '' });
    const loader: string = (files[0]?.loaders || [])[0] || '';
    try {
      const result: any = await window.gpcl.modsProjectInfo({
        source: item.source,
        ids,
        gameVersion: mcVersion,
        loader,
      });
      const projects: any[] = result?.success ? result.projects || [] : [];
      if (projects.length === 0) {
        setState({ phase: 'empty', projects: [], error: '' });
      } else {
        setState({ phase: 'ready', projects, error: '' });
      }
    } catch (error: any) {
      setState({ phase: 'error', projects: [], error: error?.message || t('ui.unknown_error') });
    }
  }, [files, item.source, mcVersion]);

  useEffect(() => {
    void loadDependencies();
  }, [loadDependencies]);

  return (
    <div className="mod-deps-list">
      {state.phase === 'loading' && (
        <div className="mod-deps-empty">{t('ui.loading_dependencies')}</div>
      )}
      {state.phase === 'none' && (
        <div className="mod-deps-empty">{t('ui.no_required_dependencies')}</div>
      )}
      {state.phase === 'empty' && (
        <div className="mod-deps-empty">{t('ui.no_dependency_information_available')}</div>
      )}
      {state.phase === 'error' && (
        <div className="mod-deps-empty">
          {t('ui.could_not_load_dependency_information_error', { error: state.error })}
        </div>
      )}
      {state.phase === 'ready' &&
        state.projects.map((dep: any) => (
          <div
            key={`${dep.source}:${dep.id}`}
            className="mod-dep-card"
            onClick={() =>
              onOpenProject({
                source: dep.source,
                sourceLabel: dep.sourceLabel,
                sourceKind: dep.sourceKind,
                id: dep.id,
                slug: dep.slug,
                title: dep.title,
                description: dep.description,
                iconUrl: dep.iconUrl,
                downloads: dep.downloads,
                categories: dep.categories,
              })
            }
          >
            <img src={dep.iconUrl || ''} alt="" onError={hideBrokenImage} />
            <div className="mod-dep-info">
              <div className="mod-dep-name">
                {dep.title}
                {(dep.categories || []).some(
                  (category: string) => String(category).toLowerCase() === 'library',
                ) && <span className="mod-dep-tag"> {t('ui.library')}</span>}
              </div>
              <div className="mod-dep-desc">{dep.description || ''}</div>
              <div className="mod-dep-meta">
                {t('ui.count_downloads', { count: formatCount(dep.downloads || 0) })}
                {dep.updatedAt
                  ? ` · ${t('ui.updated_time', { time: relativeTime(dep.updatedAt) })}`
                  : ''}
                {` · ${dep.sourceLabel || (dep.sourceKind === 'curseforge' ? 'CurseForge' : 'Modrinth')}`}
              </div>
            </div>
          </div>
        ))}
    </div>
  );
}

function ModVersionRow({
  item,
  version,
  projectType,
  installStates,
  onInstall,
}: {
  item: any;
  version: any;
  projectType: ResourceProjectType;
  installStates: Map<string, InstallState>;
  onInstall(item: any, version: any): void;
}) {
  const gameVersions: string =
    (version.gameVersions || []).slice(0, 3).join(', ') || t('ui.general');
  const loaders: string = (version.loaders || []).join(' / ');
  const isFabricFile: boolean = (version.loaders || []).includes('fabric');
  const isMod: boolean = projectType === 'mod';
  const depCount: number = isMod
    ? (version.dependencies || []).filter(
        (dep: any) =>
          dep.type === 'required' &&
          !(isFabricFile && String(dep.projectId) === IMPLICIT_FABRIC_API),
      ).length
    : 0;
  const state: InstallState | undefined = installStates.get(installKey(item, version));
  const buttonText: string =
    state === 'installing'
      ? t('ui.installing')
      : state === 'installed'
        ? t('ui.installed')
        : state === 'queued'
          ? t('ui.added_to_queue')
          : t('ui.install');

  return (
    <div className="mod-version-row">
      <div className="mod-version-info">
        <div
          className="mod-version-name"
          title={version.fileName || version.name}
        >
          {version.name || version.fileName}
        </div>
        <div className="mod-version-meta">
          {gameVersions}
          {loaders ? ` · ${loaders}` : ''}
          {version.fileSize ? ` · ${formatVersionSize(version.fileSize)}` : ''}
          {depCount ? ` · ${t('ui.count_dependencies', { count: depCount })}` : ''}
          {version.date
            ? ` · ${t('ui.updated_time', { time: relativeTime(version.date) })}`
            : ''}
        </div>
      </div>
      <button
        className="mod-install-btn"
        type="button"
        disabled={state === 'installing' || state === 'installed'}
        onClick={() => onInstall(item, version)}
      >
        {buttonText}
      </button>
    </div>
  );
}

function ModMcSection({
  item,
  mcVersion,
  files,
  expanded,
  isMod,
  projectType,
  installStates,
  onInstall,
  onOpenProject,
}: {
  item: any;
  mcVersion: string;
  files: any[];
  expanded: boolean;
  isMod: boolean;
  projectType: ResourceProjectType;
  installStates: Map<string, InstallState>;
  onInstall(item: any, version: any): void;
  onOpenProject(item: any): void;
}) {
  const [open, setOpen] = useState(expanded);
  const [depsVisible, setDepsVisible] = useState(expanded && isMod);

  return (
    <div className="mod-mc-section" data-mc={mcVersion}>
      <button
        className="mod-mc-section-head"
        type="button"
        onClick={() => {
          const next: boolean = !open;
          setOpen(next);
          if (next && isMod) setDepsVisible(true);
        }}
      >
        <span>{mcVersion === '通用' ? t('ui.general') : mcVersion}</span>
        <span className={`icon icon-chevron mod-mc-chevron${open ? ' expanded' : ''}`} />
      </button>
      <div className={`mod-mc-section-body${open ? '' : ' hidden'}`}>
        {isMod && (
          <div className="mod-deps-block">
            <div className="mod-deps-title">{t('ui.dependencies')}</div>
            {depsVisible && (
              <ModDependencyList
                item={item}
                mcVersion={mcVersion}
                files={files}
                onOpenProject={onOpenProject}
              />
            )}
            {!depsVisible && <div className="mod-deps-list" />}
          </div>
        )}
        <div className="mod-version-heading">{t('ui.versions')}</div>
        <div className="mod-version-list">
          {files.map((version: any) => (
            <ModVersionRow
              key={version.id}
              item={item}
              version={version}
              projectType={projectType}
              installStates={installStates}
              onInstall={onInstall}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ModDetailView({
  item,
  versions,
  loading,
  error,
  projectType,
  activeMcTab,
  onTabChange,
  onBack,
  onOpenProject,
  installStates,
  onInstall,
  headOverride,
  lookupLoading,
  emptyMessage,
}: {
  item: any;
  versions: any[];
  loading: boolean;
  error: string | null;
  projectType: ResourceProjectType;
  activeMcTab: string;
  onTabChange(tab: string): void;
  onBack(): void;
  onOpenProject(item: any): void;
  installStates: Map<string, InstallState>;
  onInstall(item: any, version: any): void;
  headOverride?: ReactNode;
  lookupLoading?: boolean;
  emptyMessage?: string | null;
}) {
  const groups = useMemo(() => groupVersionsByMc(versions), [versions]);
  const mcVersions: string[] = Array.from(groups.keys())
    .filter((version: string) => version !== '通用')
    .sort(compareMcVersion);
  const tabs: string[] = ['全部', ...mcVersions];
  const isMod: boolean = projectType === 'mod';

  return (
    <>
      <button id="mod-detail-back" className="detail-back-btn" type="button" onClick={onBack}>
        <span className="icon icon-arrow-left" /> {t('ui.back_to_search_results')}
      </button>
      {headOverride ?? <ModDetailHeader item={item} versions={versions} />}
      <div id="mod-detail-versions" className="mod-detail-versions">
        {lookupLoading ? null : loading ? (
          <div className="mod-empty mod-empty-loading">{t('ui.loading_available_files')}</div>
        ) : error ? (
          <div className="mod-empty">{error}</div>
        ) : emptyMessage ? (
          <div className="mod-empty">{emptyMessage}</div>
        ) : (
          <>
            <div className="mod-mc-tabs">
              {tabs.map((tab) => (
                <button
                  key={tab}
                  className={`mod-mc-tab${tab === activeMcTab ? ' active' : ''}`}
                  type="button"
                  onClick={() => onTabChange(tab)}
                >
                  {tab === '全部' ? t('ui.all') : tab}
                </button>
              ))}
            </div>
            {activeMcTab === '全部'
              ? mcVersions.map((mc) => (
                  <ModMcSection
                    key={`all:${mc}`}
                    item={item}
                    mcVersion={mc}
                    files={groups.get(mc) || []}
                    expanded={false}
                    isMod={isMod}
                    projectType={projectType}
                    installStates={installStates}
                    onInstall={onInstall}
                    onOpenProject={onOpenProject}
                  />
                ))
              : null}
            {activeMcTab === '全部' && groups.has('通用') && (
              <ModMcSection
                key="all:通用"
                item={item}
                mcVersion="通用"
                files={groups.get('ui.general') || []}
                expanded={false}
                isMod={isMod}
                projectType={projectType}
                installStates={installStates}
                onInstall={onInstall}
                onOpenProject={onOpenProject}
              />
            )}
            {activeMcTab !== '全部' && (
              <ModMcSection
                key={`mc:${activeMcTab}`}
                item={item}
                mcVersion={activeMcTab}
                files={groups.get(activeMcTab) || []}
                expanded={true}
                isMod={isMod}
                projectType={projectType}
                installStates={installStates}
                onInstall={onInstall}
                onOpenProject={onOpenProject}
              />
            )}
          </>
        )}
      </div>
    </>
  );
}
