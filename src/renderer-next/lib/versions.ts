import { t } from '../../i18n';

export interface VersionEntry {
  id: string;
  root: string;
  name: string;
  isDefault: boolean;
  isInstall: boolean;
}

const HISTORY_FILE = 'gpcl_version_history.json';
const HISTORY_PATH = 'users';

export async function getVersionHistory(): Promise<Record<string, any>> {
  try {
    const history = await window.gpcl.readJsonFile(HISTORY_PATH, HISTORY_FILE);
    return history || {};
  } catch {
    return {};
  }
}

export async function saveVersionHistory(history: Record<string, any>): Promise<void> {
  try {
    await window.gpcl.writeJsonFile(HISTORY_PATH, HISTORY_FILE, history);
  } catch {}
}

export async function recordVersionLaunch(versionId: string): Promise<void> {
  try {
    const history = await getVersionHistory();
    if (!history[versionId]) history[versionId] = {};
    history[versionId].lastLaunch = Date.now();
    await saveVersionHistory(history);
  } catch {}
}

export async function recordVersionDownload(versionId: string): Promise<void> {
  try {
    const history = await getVersionHistory();
    if (!history[versionId]) history[versionId] = {};
    history[versionId].downloadTime = Date.now();
    history[versionId].lastLaunch = Date.now();
    await saveVersionHistory(history);
  } catch {}
}

export function formatRelativeTime(lastTime: number): string {
  if (!lastTime) return '';
  const date = new Date(lastTime);
  const diff = Date.now() - date.getTime();
  if (diff < 60000) return t('ui.just_now');
  if (diff < 3600000) return t('ui.minutes_min_ago', { minutes: Math.floor(diff / 60000) });
  if (diff < 86400000) return t('ui.hours_h_ago', { hours: Math.floor(diff / 3600000) });
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export function loaderLabel(info: any): string {
  const loaders: string[] = Array.isArray(info?.loaders) ? info.loaders : [];
  if (loaders.includes('neoforge')) return 'NeoForge';
  if (loaders.includes('forge')) return 'Forge';
  if (loaders.includes('fabric')) return 'Fabric';
  if (loaders.includes('quilt')) return 'Quilt';
  if (info?.hasOptiFine) return 'OptiFine';
  return t('ui.vanilla');
}

const infoCache = new Map<string, any>();

export async function getVersionInfoCached(versionId: string, root: string): Promise<any> {
  const key = `${root}\u0000${versionId}`;
  if (infoCache.has(key)) return infoCache.get(key);

  let info: any = null;
  try {
    const result: any = await window.gpcl.getVersionInfo(versionId, root);
    if (result?.success) info = result.info;
  } catch {}

  infoCache.set(key, info);
  return info;
}

export function invalidateVersionInfo(): void {
  infoCache.clear();
}
