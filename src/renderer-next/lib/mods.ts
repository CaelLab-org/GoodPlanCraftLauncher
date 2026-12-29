import { getLocale, t } from '../../i18n';
import type { ResourceProjectType } from '../../types';

export const IMPLICIT_FABRIC_API = 'P7dR8mSH';

export interface ResourceTypeConfig {
  labelKey: string;
  folder: string;
  placeholderKey: string;
  emptyKey: string;
}

export const RESOURCE_TYPES: Record<ResourceProjectType, ResourceTypeConfig> = {
  mod: {
    labelKey: 'ui.mods',
    folder: 'mods',
    placeholderKey: 'ui.search_mods_or_paste_a_curseforge_project_link',
    emptyKey: 'ui.no_mods_found_try_another_keyword_or_set_the_version_filter_back_to_all_versions',
  },
  shader: {
    labelKey: 'ui.shaders',
    folder: 'shaderpacks',
    placeholderKey: 'ui.search_mods_or_paste_a_curseforge_project_link',
    emptyKey: 'ui.no_shaders_found_try_another_keyword_or_set_the_version_filter_back_to_a_a9cfee',
  },
  resourcepack: {
    labelKey: 'ui.resource_packs',
    folder: 'resourcepacks',
    placeholderKey: 'ui.search_mods_or_paste_a_curseforge_project_link',
    emptyKey: 'ui.no_resource_packs_found_try_another_keyword_or_set_the_version_filter_ba_54bfbe',
  },
  modpack: {
    labelKey: 'ui.modpacks',
    folder: 'versions',
    placeholderKey: 'ui.search_mods_or_paste_a_curseforge_project_link',
    emptyKey: 'ui.no_modpacks_found_try_another_keyword_or_set_the_version_filter_back_to_b2ed91',
  },
};

const CATEGORY_NAMES: Record<string, string> = {
  adventure: 'Adventure',
  decoration: 'Decoration',
  equipment: 'Equipment',
  food: 'Food',
  magic: 'Magic',
  optimization: 'Optimization',
  technology: 'Technology',
  worldgen: 'World generation',
  utility: 'Utility',
  library: 'Library',
  mobs: 'Mobs',
  storage: 'Storage',
  transportation: 'Transportation',
  combat: 'Combat',
  mobs_and_creatures: 'Mobs',
  game_mechanics: 'Game mechanics',
};

export function formatCount(count: number): string {
  if (!count) return '0';
  try {
    return new Intl.NumberFormat(getLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(count);
  } catch {
    return String(count);
  }
}

export function relativeTime(dateText: string): string {
  if (!dateText) return '';
  const time: number = new Date(dateText).getTime();
  if (isNaN(time)) return '';
  const days: number = Math.max(0, Math.floor((Date.now() - time) / 86400000));
  if (days < 1) return t('ui.today');
  if (days < 30) return t('ui.days_days_ago', { days });
  if (days < 365) return t('ui.months_months_ago', { months: Math.floor(days / 30) });
  return t('ui.years_years_ago', { years: Math.floor(days / 365) });
}

export function categoryText(list: string[], limit = 4, separator = ' · '): string {
  return (list || [])
    .slice(0, limit)
    .map((category: string) => t(CATEGORY_NAMES[String(category).toLowerCase()] || category))
    .join(separator);
}

export function categoryLabel(list: string[]): string {
  return categoryText(list);
}

export function compareMcVersion(a: string, b: string): number {
  const pa: number[] = a.split(/[.-]/).map((x: string) => parseInt(x, 10) || 0);
  const pb: number[] = b.split(/[.-]/).map((x: string) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d: number = (pb[i] || 0) - (pa[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

export function groupVersionsByMc(versions: any[]): Map<string, any[]> {
  const groups: Map<string, any[]> = new Map();
  for (const version of versions) {
    const supported: string[] = (version.gameVersions || []).filter(Boolean);
    for (const mc of supported.length > 0 ? supported : ['通用']) {
      if (!groups.has(mc)) groups.set(mc, []);
      groups.get(mc)!.push(version);
    }
  }
  return groups;
}

export function parseCurseForgeSlug(input: string): string | null {
  const text: string = input.trim();
  const inline: RegExpMatchArray | null = text.match(/^cf:(.+)$/i);
  if (inline) return inline[1].trim();
  const url: RegExpMatchArray | null = text.match(/curseforge\.com\/minecraft\/mc-mods\/([^/?#\s]+)/i);
  if (url) return url[1];
  return null;
}

export function projectWebUrl(item: any, projectType: ResourceProjectType): string {
  if (item.source === 'curseforge') {
    const section: string =
      projectType === 'shader'
        ? 'shaders'
        : projectType === 'resourcepack'
          ? 'texture-packs'
          : projectType === 'modpack'
            ? 'modpacks'
            : 'mc-mods';
    return item.slug ? `https://www.curseforge.com/minecraft/${section}/${item.slug}` : '';
  }
  if (item.source === 'modrinth') {
    return `https://modrinth.com/${projectType}/${item.slug || item.id}`;
  }
  return '';
}

export function versionMatches(
  version: any,
  target: any,
  projectType: ResourceProjectType = 'mod',
): { game: boolean; loader: boolean } {
  const gameVersions: string[] = version.gameVersions || [];
  const loaders: string[] = version.loaders || [];
  const game: boolean = gameVersions.length === 0 || gameVersions.includes(target.mcVersion);
  const loader: boolean =
    projectType !== 'mod' ||
    loaders.length === 0 ||
    loaders.some((l: string) => (target.loaders || []).includes(l));
  return { game, loader };
}

function normalizedModToken(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function modFileBase(file: string): string {
  return String(file || '').replace(/\.jar(\.disabled)?$/i, '');
}

export function findInstalledModConflicts(item: any, version: any, files: string[]): string[] {
  const candidates: string[] = [];
  const add = (value: any): void => {
    const token: string = normalizedModToken(modFileBase(String(value || '')));
    if (token.length >= 3 && !candidates.includes(token)) candidates.push(token);
  };
  add(item?.slug);
  add(item?.title);
  add(version?.fileName);
  if (candidates.length === 0) return [];
  return files.filter((file: string) => {
    const token: string = normalizedModToken(modFileBase(file));
    return token.length > 0 && candidates.some((candidate: string) => token === candidate || token.startsWith(candidate));
  });
}

export function formatVersionSize(bytes: number): string {
  if (!bytes) return '';
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function installKey(item: any, version: any): string {
  return `${item.source}:${item.id}:${version.id}`;
}
