import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { t } from '../../i18n';
import type { ResourceProjectType } from '../../types';
import { RESOURCE_TYPES, categoryText, formatCount, installKey, parseCurseForgeSlug } from '../lib/mods';
import { useDownloadActions } from '../state/download';
import { useModInstall } from '../state/modInstall';
import { useToast } from '../state/toast';
import { useVersions } from '../state/versions';
import { ModDetailView, type InstallState } from './ModDetailView';
import { Select, type SelectOption } from './Select';

interface RemoteVersion {
  id: string;
  type?: string;
}

interface DetailState {
  item: any;
  versions: any[];
  loading: boolean;
  error: string | null;
  activeTab: string;
  headOverride?: ReactNode;
  lookupLoading?: boolean;
  emptyMessage?: string | null;
}

interface FilterState {
  query: string;
  gameVersion: string;
  loader: string;
  source: string;
}

function defaultSourceOptions(): SelectOption[] {
  return [
    { value: 'both', label: t('ui.all_sources') },
    { value: 'modrinth', label: 'Modrinth' },
    { value: 'curseforge', label: 'CurseForge' },
  ];
}

function hideBrokenImage(event: SyntheticEvent<HTMLImageElement>): void {
  event.currentTarget.style.visibility = 'hidden';
}

function resetDownloadScroll(): void {
  const page: HTMLElement | null = document.getElementById('download-page');
  if (page) page.scrollTop = 0;
}

export function ResourceDownloadSection({
  active,
  activation,
  projectType,
  remoteVersions,
}: {
  active: boolean;
  activation: number;
  projectType: ResourceProjectType;
  remoteVersions: RemoteVersion[];
}) {
  const downloadActions = useDownloadActions();
  const modInstall = useModInstall();
  const { show: showToast } = useToast();
  const versions = useVersions();

  const [query, setQuery] = useState('');
  const [gameVersion, setGameVersion] = useState('');
  const [loader, setLoader] = useState('');
  const [source, setSource] = useState('both');
  const [sourceOptions, setSourceOptions] = useState<SelectOption[]>(defaultSourceOptions);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [forcedMessage, setForcedMessage] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailState | null>(null);
  const [stack, setStack] = useState<any[]>([]);
  const [modStatus, setModStatus] = useState('');
  const [modStatusType, setModStatusType] = useState('');
  const [installStates, setInstallStates] = useState<Map<string, InstallState>>(new Map());

  const filterRef = useRef<FilterState>({ query: '', gameVersion: '', loader: '', source: 'both' });
  filterRef.current = { query, gameVersion, loader, source };
  const projectTypeRef = useRef(projectType);
  projectTypeRef.current = projectType;
  const remoteVersionsRef = useRef(remoteVersions);
  remoteVersionsRef.current = remoteVersions;
  const selectedRef = useRef(versions.selected);
  selectedRef.current = versions.selected;
  const installedVersionsRef = useRef<any[]>([]);
  const searchSeq = useRef(0);
  const detailSeq = useRef(0);

  const applyStatus = useCallback(
    (text: string, type: 'muted' | 'error' | 'success' = 'muted'): void => {
      setModStatus(text);
      setModStatusType(type);
    },
    [],
  );

  const loadInstalled = useCallback(async (): Promise<any[]> => {
    let list: any[] = [];
    try {
      const result: any = await window.gpcl.listInstalledVersions();
      list = result?.success ? result.versions || [] : [];
    } catch {
      list = [];
    }
    installedVersionsRef.current = list;
    return list;
  }, []);

  const preferredGameVersion = useCallback((): string => {
    const selected = selectedRef.current;
    const current: any = installedVersionsRef.current.find(
      (version: any) => version.id === selected?.id && version.root === selected?.root,
    );
    return current?.mcVersion || '';
  }, []);

  const refreshSources = useCallback(async (): Promise<string> => {
    let sources: any[] = [];
    try {
      const result: any = await window.gpcl.getModSources();
      sources = result?.success ? result.sources || [] : [];
    } catch {
      sources = [];
    }
    const options: SelectOption[] = [
      { value: 'both', label: t('ui.all_sources') },
      ...sources.map((item: any) => ({ value: String(item.id), label: String(item.label) })),
    ];
    setSourceOptions(options);
    const requested: string = filterRef.current.source;
    const effective: string = options.some((option) => option.value === requested) ? requested : 'both';
    if (effective !== requested) {
      filterRef.current.source = effective;
      setSource(effective);
    }
    return effective;
  }, []);

  const changeFilter = (key: 'gameVersion' | 'loader' | 'source', value: string): void => {
    if (key === 'gameVersion') {
      filterRef.current.gameVersion = value;
      setGameVersion(value);
    } else if (key === 'loader') {
      filterRef.current.loader = value;
      setLoader(value);
    } else {
      filterRef.current.source = value;
      setSource(value);
    }
    void runSearch();
  };

  const lookupCurseForge = useCallback(
    async (slug: string, gameVersionFilter: string, loaderFilter: string): Promise<void> => {
      const seq: number = ++searchSeq.current;
      detailSeq.current += 1;
      setSearching(true);
      setSearchError(null);
      setStack([]);
      setInstallStates(new Map());
      setDetail({
        item: null,
        versions: [],
        loading: false,
        error: null,
        activeTab: '全部',
        lookupLoading: true,
        headOverride: (
          <>
            <div className="mod-detail-title">{t('ui.reading_curseforge_project')}</div>
          </>
        ),
      });
      applyStatus(t('ui.reading_curseforge_project'), 'muted');

      try {
        const result: any = await window.gpcl.curseforgeLookup({
          slug,
          gameVersion: gameVersionFilter,
          loader: loaderFilter,
          preferGameVersion: preferredGameVersion(),
        });
        if (seq !== searchSeq.current) return;

        if (!result || !result.success) {
          const message: string = result?.error || t('ui.failed_to_load');
          setDetail({
            item: null,
            versions: [],
            loading: false,
            error: null,
            activeTab: '全部',
            emptyMessage: t('ui.check_the_project_slug_in_the_link_or_use_search_instead'),
            headOverride: (
              <>
                <div className="mod-detail-title">CurseForge</div>
                <div className="mod-detail-desc">{message}</div>
              </>
            ),
          });
          applyStatus(message, 'error');
          return;
        }

        const project: any = { ...result.project, projectType: 'mod' };
        setDetail({
          item: project,
          versions: result.versions || [],
          loading: false,
          error: null,
          activeTab: '全部',
        });
        setStack([project]);
        setItems([]);
        setForcedMessage(t('ui.link_mode_go_back_to_continue_searching'));
        applyStatus(
          t('ui.total_files_available_link_mode_does_not_install_dependencies', {
            total: result.total || 0,
          }),
          'muted',
        );
      } catch (error: any) {
        if (seq !== searchSeq.current) return;
        const message: string = error?.message || t('ui.failed_to_load');
        setDetail({
          item: null,
          versions: [],
          loading: false,
          error: null,
          activeTab: '全部',
          emptyMessage: t('ui.check_the_project_slug_in_the_link_or_use_search_instead'),
          headOverride: (
            <>
              <div className="mod-detail-title">CurseForge</div>
              <div className="mod-detail-desc">{message}</div>
            </>
          ),
        });
        applyStatus(message, 'error');
      } finally {
        if (seq === searchSeq.current) setSearching(false);
      }
    },
    [applyStatus, preferredGameVersion],
  );

  const runSearch = useCallback(
    async (
      overrides?: Partial<{
        query: string;
        gameVersion: string;
        loader: string;
        source: string;
      }>,
    ): Promise<void> => {
      const projectTypeNow: ResourceProjectType = projectTypeRef.current;
      const current = filterRef.current;
      const rawQuery: string = String(overrides?.query ?? current.query).trim();
      const gameVersionNow: string = overrides?.gameVersion ?? current.gameVersion;
      const loaderNow: string =
        projectTypeNow === 'mod' ? (overrides?.loader ?? current.loader) : '';
      const sourceNow: string = overrides?.source ?? current.source;

      const curseForgeSlug: string | null =
        projectTypeNow === 'mod' ? parseCurseForgeSlug(rawQuery) : null;
      if (curseForgeSlug) {
        await lookupCurseForge(curseForgeSlug, gameVersionNow, loaderNow);
        return;
      }

      const seq: number = ++searchSeq.current;
      detailSeq.current += 1;
      setDetail(null);
      setStack([]);
      setInstallStates(new Map());
      setForcedMessage(null);
      setSearchError(null);
      setSearching(true);
      setSearched(false);
      setItems([]);
      applyStatus('', 'muted');

      try {
        const result: any = await window.gpcl.modsSearch({
          source: sourceNow,
          query: rawQuery,
          gameVersion: gameVersionNow,
          loader: loaderNow,
          projectType: projectTypeNow,
          offset: 0,
          limit: 20,
        });
        if (seq !== searchSeq.current) return;

        if (!result || !result.success) {
          const message: string = result?.error || t('ui.search_failed');
          setSearchError(message);
          applyStatus(message, 'error');
          return;
        }

        const nameProviders: any[] = Array.isArray(result.nameProviders) ? result.nameProviders : [];
        const resultItems: any[] = (result.items || []).map((item: any) => ({
          ...item,
          nameProviders,
        }));
        setItems(resultItems);
        setSearched(true);

        const notes: string[] = [];
        const sourcesInResults: Set<string> = new Set(
          resultItems.map((item: any) => String(item.source)),
        );
        if (sourcesInResults.size > 1) notes.push(t('ui.combined_ranking'));
        if (result.translatedTo) {
          notes.push(t('ui.searched_for_query', { query: result.translatedTo }));
        }
        const errors: string[] = Array.isArray(result.errors) ? result.errors : [];
        if (errors.length > 0) notes.push(t('ui.curseforge_is_unavailable_right_now'));
        const total: number = result.total || resultItems.length;
        notes.push(
          total > resultItems.length
            ? t('ui.found_total_results_showing_the_first_shown', {
                total,
                shown: resultItems.length,
              })
            : t('ui.found_total_results', { total }),
        );
        applyStatus(notes.join(' · '), 'muted');
      } catch (error: any) {
        if (seq !== searchSeq.current) return;
        const message: string = error?.message || t('ui.search_failed');
        setSearchError(message);
        applyStatus(message, 'error');
      } finally {
        if (seq === searchSeq.current) setSearching(false);
      }
    },
    [applyStatus, lookupCurseForge],
  );

  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    detailSeq.current += 1;
    setDetail(null);
    setStack([]);
    setInstallStates(new Map());
    resetDownloadScroll();

    void (async (): Promise<void> => {
      await loadInstalled();
      if (cancelled) return;
      const effectiveSource: string = await refreshSources();
      if (cancelled) return;

      const releases: string[] = remoteVersionsRef.current
        .filter((version) => version.type === 'release')
        .map((version) => version.id);
      let gameVersionNow: string = filterRef.current.gameVersion;
      if (gameVersionNow && !releases.includes(gameVersionNow)) {
        gameVersionNow = '';
        filterRef.current.gameVersion = '';
        setGameVersion('');
      }
      await runSearch({ gameVersion: gameVersionNow, source: effectiveSource });
    })();

    return () => {
      cancelled = true;
      searchSeq.current += 1;
      detailSeq.current += 1;
    };
  }, [active, activation, projectType, loadInstalled, refreshSources, runSearch]);

  useEffect(() => {
    const handler = (): void => {
      void refreshSources();
    };
    window.addEventListener('gpcl-mod-sources-changed', handler);
    return () => window.removeEventListener('gpcl-mod-sources-changed', handler);
  }, [refreshSources]);

  useEffect(() => {
    const off = window.gpcl.onModDownloadProgress?.((data: any) => {
      if (!data) return;
      const percent: number = Number(data.percent) || 0;
      applyStatus(
        t('ui.downloading_name_percent', { name: data.label || t('ui.mods'), percent }),
        'muted',
      );
    });
    return () => off?.();
  }, [applyStatus]);

  const updateInstallState = (
    item: any,
    version: any,
    state: InstallState | null,
  ): void => {
    const key: string = installKey(item, version);
    setInstallStates((previous) => {
      const next: Map<string, InstallState> = new Map(previous);
      if (state) next.set(key, state);
      else next.delete(key);
      return next;
    });
  };

  const openProject = async (rawItem: any, keepStack: boolean = false): Promise<void> => {
    const item: any = { ...rawItem, projectType: rawItem.projectType || projectTypeRef.current };
    const seq: number = ++detailSeq.current;

    if (!keepStack) setStack((previous) => [...previous, item]);
    setInstallStates(new Map());
    applyStatus('', 'muted');
    resetDownloadScroll();

    await loadInstalled();
    if (seq !== detailSeq.current) return;

    setDetail({
      item,
      versions: [],
      loading: true,
      error: null,
      activeTab: '全部',
    });

    try {
      const result: any = await window.gpcl.modsVersions({
        source: item.source,
        projectId: item.id,
        projectType: item.projectType,
        gameVersion: filterRef.current.gameVersion,
        loader: item.projectType === 'mod' ? filterRef.current.loader : '',
        preferGameVersion: preferredGameVersion(),
      });
      if (seq !== detailSeq.current) return;
      if (!result || !result.success) {
        const message: string = result?.error || t('ui.failed_to_load_files');
        setDetail((previous) =>
          previous ? { ...previous, loading: false, error: message } : previous,
        );
        applyStatus(message, 'error');
        return;
      }
      applyStatus('', 'muted');
      setDetail((previous) =>
        previous
          ? {
              ...previous,
              versions: result.versions || [],
              loading: false,
              error: null,
              activeTab: '全部',
            }
          : previous,
      );
    } catch (error: any) {
      if (seq !== detailSeq.current) return;
      const message: string = error?.message || t('ui.failed_to_load_files');
      setDetail((previous) =>
        previous ? { ...previous, loading: false, error: message } : previous,
      );
      applyStatus(message, 'error');
    }
  };

  const backToResults = (): void => {
    resetDownloadScroll();
    applyStatus('', 'muted');
    setInstallStates(new Map());
    if (stack.length > 1) {
      const nextStack: any[] = stack.slice(0, -1);
      const previous: any = nextStack[nextStack.length - 1];
      setStack(nextStack);
      void openProject(previous, true);
      return;
    }
    detailSeq.current += 1;
    setStack([]);
    setDetail(null);
  };

  const changeDetailTab = (tab: string): void => {
    setDetail((previous) => (previous ? { ...previous, activeTab: tab } : previous));
    setInstallStates(new Map());
  };

  const handleInstall = async (item: any, version: any): Promise<void> => {
    const projectTypeNow: ResourceProjectType = item.projectType || projectTypeRef.current;
    const current = filterRef.current;
    const gameVersionFilter: string = current.gameVersion;
    const loaderFilter: string = projectTypeNow === 'mod' ? current.loader : '';

    if (projectTypeNow === 'modpack') {
      const base: string = String(item.title || item.slug || t('ui.modpacks'));
      const versionNumber: string = String(version?.versionNumber || '');
      const value: string = (versionNumber ? `${base} ${versionNumber}` : base).slice(0, 64);
      const file: string = String(version?.fileName || item.title || '');
      const instanceName: string | null = await modInstall.promptModpackName(file, value);
      if (!instanceName) return;

      downloadActions.startModpackInstall({
        source: item.source,
        projectId: String(item.id),
        versionId: String(version?.id || ''),
        gameVersion: (version.gameVersions || [])[0] || gameVersionFilter,
        instanceName,
      });
      showToast(
        'ui.added_to_download_queue',
        t('ui.modpack_name', { name: instanceName }),
        'success',
        'modpack-queued',
      );
      applyStatus(
        t('ui.modpack_name_added_to_the_download_queue', { name: instanceName }),
        'success',
      );
      updateInstallState(item, version, 'queued');
      return;
    }

    const label: string = t(RESOURCE_TYPES[projectTypeNow].labelKey);
    const fileLabel: string =
      version.fileName || version.name || t('ui.label_file', { label });
    const choice = await modInstall.chooseTarget({
      fileLabel,
      version,
      projectType: projectTypeNow,
      item,
    });
    if (!choice) return;

    updateInstallState(item, version, 'installing');
    applyStatus(t('ui.downloading_file', { file: fileLabel }), 'muted');

    const targetVersionId: string = choice.kind === 'version' ? choice.id : '';
    const versionRoot: string = choice.kind === 'version' ? choice.root : '';
    const targetDir: string = choice.kind === 'dir' ? choice.dir : '';
    const depGameVersion: string = (version.gameVersions || [])[0] || gameVersionFilter;
    const depLoader: string = (version.loaders || [])[0] || loaderFilter;
    const targetLabel: string = choice.kind === 'dir' ? t('ui.custom_folder') : choice.label;
    const displayName: string = `${item.title || fileLabel} → ${targetLabel}`;

    try {
      const result: any = item.direct
        ? await downloadActions.startModInstall({
            direct: true,
            displayName,
            payload: {
              url: version.downloadUrl,
              fileName: version.fileName,
              targetVersionId,
              versionRoot,
              targetDir,
              projectType: projectTypeNow,
            },
          })
        : await downloadActions.startModInstall({
            direct: false,
            displayName,
            payload: {
              source: item.source,
              projectId: item.id,
              versionId: version.id,
              targetVersionId,
              versionRoot,
              targetDir,
              gameVersion: depGameVersion,
              loader: depLoader,
              projectType: projectTypeNow,
            },
          });

      if (result && result.success) {
        const count: number = (result.files || []).length;
        const skipped: number = (result.skipped || []).length;
        const detailText: string =
          count > 1
            ? t('ui.installed_count_files_including_dependencies', { count }) +
              (skipped ? t('ui.count_already_existed', { count: skipped }) : '')
            : count === 1
              ? t('ui.installed_1_file')
              : t('ui.file_already_exists');
        showToast(
          'ui.installation_complete',
          `${fileLabel} → ${choice.label}`,
          'success',
          'mod-install-done',
        );
        applyStatus(`${detailText} · ${choice.label}`, 'success');
        updateInstallState(item, version, 'installed');
      } else {
        const message: string = result?.error || t('ui.unknown_error');
        showToast('ui.installation_failed', message, 'error', 'mod-install-failed');
        applyStatus(t('ui.installation_failed_error_2', { error: message }), 'error');
        updateInstallState(item, version, null);
      }
    } catch (error: any) {
      const message: string = error?.message || String(error);
      showToast('ui.installation_failed', message, 'error', 'mod-install-failed');
      applyStatus(t('ui.installation_failed_error_2', { error: message }), 'error');
      updateInstallState(item, version, null);
    }
  };

  const gameOptions: SelectOption[] = [
    { value: '', label: t('ui.all_versions') },
    ...remoteVersions
      .filter((version) => version.type === 'release')
      .map((version) => ({ value: version.id, label: `Minecraft ${version.id}` })),
  ];
  const loaderOptions: SelectOption[] = [
    { value: '', label: t('ui.all_loaders') },
    { value: 'fabric', label: 'Fabric' },
    { value: 'forge', label: 'Forge' },
    { value: 'neoforge', label: 'NeoForge' },
    { value: 'quilt', label: 'Quilt' },
  ];

  const detailProjectType: ResourceProjectType = detail?.item?.projectType || projectType;

  return (
    <div id="mod-download-section" className={`mod-download-section${active ? '' : ' hidden'}`}>
      <div className="mod-search-row">
        <span className="mod-search-icon icon icon-search" />
        <input
          id="mod-search-input"
          className="mod-search-input"
          type="text"
          placeholder={t(RESOURCE_TYPES[projectType].placeholderKey)}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            filterRef.current.query = event.target.value;
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void runSearch();
          }}
        />
        <button
          id="mod-search-btn"
          className="mod-search-btn"
          type="button"
          disabled={searching}
          onClick={() => void runSearch()}
        >
          {t('ui.search')}
        </button>
      </div>
      <div className="mod-filter-row">
        <Select
          className="mod-filter-select"
          selectId="mod-game-version"
          value={gameVersion}
          options={gameOptions}
          onChange={(value) => changeFilter('gameVersion', value)}
          ariaLabel={t('ui.all_versions')}
        />
        <Select
          className={`mod-filter-select${projectType === 'mod' ? '' : ' hidden'}`}
          selectId="mod-loader"
          value={loader}
          options={loaderOptions}
          onChange={(value) => changeFilter('loader', value)}
          ariaLabel={t('ui.all_loaders')}
        />
        <Select
          className="mod-filter-select"
          selectId="mod-source"
          value={source}
          options={sourceOptions}
          onChange={(value) => changeFilter('source', value)}
          ariaLabel={t('ui.all_sources')}
        />
      </div>
      <div id="mod-status" className="status-message" data-type={modStatusType || undefined}>
        {modStatus}
      </div>
      <div id="mod-results" className={`mod-results${detail ? ' hidden' : ''}`}>
        {searching ? (
          <div className="mod-empty mod-empty-loading">{t('ui.searching')}</div>
        ) : searchError ? (
          <div className="mod-empty">
            {searchError}
            {projectType === 'mod' && (
              <>
                <br />
                <span className="mod-link-hint">
                  {t('ui.you_can_also_paste_a_curseforge_project_link_into_the_search_box')}
                </span>
              </>
            )}
          </div>
        ) : forcedMessage ? (
          <div className="mod-empty">{forcedMessage}</div>
        ) : items.length > 0 ? (
          items.map((item: any, index: number) => (
            <div
              key={`${item.source}:${item.id}:${index}`}
              className="mod-card"
              onClick={() => void openProject(item)}
            >
              <img
                className="mod-card-icon"
                src={item.iconUrl || ''}
                alt=""
                loading="lazy"
                onError={hideBrokenImage}
              />
              <div className="mod-card-body">
                <div className="mod-card-title">
                  <span>{item.chineseName || item.title}</span>
                  {item.chineseName ? <span className="mod-card-en">{item.title}</span> : null}
                  <span className="mod-source-tag">
                    {item.sourceLabel || (item.sourceKind === 'curseforge' ? 'CurseForge' : 'Modrinth')}
                  </span>
                </div>
                <div className="mod-card-desc">{item.description || ''}</div>
                <div className="mod-card-meta">
                  {item.author || ''} · {t('ui.count_downloads', { count: formatCount(item.downloads) })}
                  {item.categories?.length
                    ? ` · ${categoryText(item.categories, 3, ' / ')}`
                    : ''}
                </div>
              </div>
              <span className="mod-card-chevron icon icon-chevron" />
            </div>
          ))
        ) : searched ? (
          <div className="mod-empty">{t(RESOURCE_TYPES[projectType].emptyKey)}</div>
        ) : null}
      </div>
      <div id="mod-detail" className={`mod-detail${detail ? '' : ' hidden'}`}>
        {detail && (
          <ModDetailView
            item={detail.item}
            versions={detail.versions}
            loading={detail.loading}
            error={detail.error}
            projectType={detailProjectType}
            activeMcTab={detail.activeTab}
            onTabChange={changeDetailTab}
            onBack={backToResults}
            onOpenProject={(item) => void openProject(item)}
            installStates={installStates}
            onInstall={(item, version) => void handleInstall(item, version)}
            headOverride={detail.headOverride}
            lookupLoading={detail.lookupLoading}
            emptyMessage={detail.emptyMessage}
          />
        )}
      </div>
    </div>
  );
}
