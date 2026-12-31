/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

import { CHANNELS } from './ipc-channels';


// __IMPORTS_BEGIN__
import { BrowserWindow, dialog, ipcMain } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';
import zlib from 'zlib';

import { GAME_DIR, getGameDirEntries, getVersionGameDir, getVersionIsolationChoice, isVersionIsolated, loadSettings, markVersionIsolated, writeLog } from './config';
import { t } from './i18n';
import { recordInstanceMods } from './instance';
import { curseForgeCdnUrl as buildCurseForgeCdnUrl, versionMcVersion } from './shared';
import { setModDownloadAbortHandler, setShouldCancelDownload, shouldCancelDownload } from './state';
// __IMPORTS_END__

const activeModRequests: Set<any> = new Set();

setModDownloadAbortHandler(() => {
  for (const request of activeModRequests) {
    try { request.destroy(); } catch {}
  }
  activeModRequests.clear();
});

export type ModSource = 'modrinth' | 'curseforge';
export type ResourceProjectType = 'mod' | 'shader' | 'resourcepack' | 'modpack';

const MODRINTH_BASE: string = 'https://api.modrinth.com/v2';
const CURSEFORGE_MIRROR: string = 'https://mod.mcimirror.top/curseforge/v1';
const CURSEFORGE_OFFICIAL: string = 'https://api.curseforge.com/v1';
const USER_AGENT: string = 'GoodPlanCraftLauncher (github.com/CaelLab-org/GoodPlanCraftLauncher)';

const CURSEFORGE_CLASS_IDS: Record<ResourceProjectType, number> = {
  mod: 6,
  modpack: 4471,
  shader: 6552,
  resourcepack: 12
};

function normalizeProjectType(value: any): ResourceProjectType {
  if (value === 'shader' || value === 'resourcepack' || value === 'modpack') return value;
  return 'mod';
}

function resourceSubdir(projectType: ResourceProjectType): string {
  if (projectType === 'shader') return 'shaderpacks';
  if (projectType === 'resourcepack') return 'resourcepacks';
  if (projectType === 'modpack') return '';
  return 'mods';
}

const CURSEFORGE_LOADERS: Record<string, number> = {
  forge: 1,
  fabric: 4,
  quilt: 5,
  neoforge: 6
};

let curseForgeBase: string | null = null;


export interface ModSourceConfig {
  id: string;
  label: string;
  kind: 'modrinth' | 'curseforge';
  baseUrl: string;
  apiKey?: string;
  builtin: boolean;
}

const BUILTIN_MODRINTH: ModSourceConfig = {
  id: 'modrinth',
  label: 'Modrinth',
  kind: 'modrinth',
  baseUrl: MODRINTH_BASE,
  builtin: true
};

const BUILTIN_CURSEFORGE: ModSourceConfig = {
  id: 'curseforge',
  label: 'CurseForge',
  kind: 'curseforge',
  baseUrl: CURSEFORGE_MIRROR,
  builtin: true
};


function parseCustomModSources(): ModSourceConfig[] {
  let raw: string = '';
  try {
    raw = String(loadSettings().download?.modSources || '').trim();
  } catch {}
  if (!raw) return [];

  try {
    const list: any = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const seen: Set<string> = new Set(['modrinth', 'curseforge']);
    const sources: ModSourceConfig[] = [];
    for (const entry of list) {
      const id: string = String(entry?.id || '').trim();
      const label: string = String(entry?.name || id).trim();
      const baseUrl: string = String(entry?.baseUrl || '').trim().replace(/\/+$/, '');
      if (!id || !label || seen.has(id) || !/^https?:\/\//i.test(baseUrl)) continue;
      seen.add(id);
      sources.push({
        id,
        label,
        kind: entry?.kind === 'curseforge' ? 'curseforge' : 'modrinth',
        baseUrl,
        apiKey: String(entry?.apiKey || '').trim() || undefined,
        builtin: false
      });
    }
    return sources;
  } catch {
    return [];
  }
}


export function getModSources(): ModSourceConfig[] {
  return [BUILTIN_MODRINTH, BUILTIN_CURSEFORGE, ...parseCustomModSources()];
}


function resolveModSource(id: string): ModSourceConfig | null {
  return getModSources().find((source: ModSourceConfig) => source.id === id) || null;
}


export function describeVersion(versionId: string, root?: string): any {
  const versionRoot: string = root ? path.resolve(root) : GAME_DIR;
  const versionDir: string = path.join(versionRoot, 'versions', versionId);
  const gameDir: string = getVersionGameDir(versionId, versionRoot);
  let data: any = {};
  const jsonPath: string = path.join(versionDir, `${versionId}.json`);
  try {
    if (fs.existsSync(jsonPath)) data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    else {
      const jsonFile: string = fs.readdirSync(versionDir).find((f: string) => f.endsWith('.json')) || '';
      if (jsonFile) data = JSON.parse(fs.readFileSync(path.join(versionDir, jsonFile), 'utf8'));
    }
  } catch {}

  const libNames: string = (data.libraries || []).map((lib: any) => lib.name || '').join(' ');
  const haystack: string = `${versionId} ${data.mainClass || ''} ${libNames}`.toLowerCase();
  const hasFabric: boolean = haystack.includes('fabricmc') || haystack.includes('fabric-loader');
  const hasForge: boolean = haystack.includes('minecraftforge') || haystack.includes('-forge-') || versionId.includes('-forge-');
  const hasNeoForge: boolean = haystack.includes('neoforged') || versionId.toLowerCase().includes('neoforge');
  const hasQuilt: boolean = haystack.includes('quiltmc') || versionId.toLowerCase().includes('quilt');
  const hasOptiFine: boolean = haystack.includes('optifine');

  return {
    id: versionId,
    mcVersion: versionMcVersion(data, versionId),
    hasModLoader: hasFabric || hasForge || hasNeoForge || hasQuilt,
    hasOptiFine,
    loaders: [
      hasFabric ? 'fabric' : '',
      hasForge ? 'forge' : '',
      hasNeoForge ? 'neoforge' : '',
      hasQuilt ? 'quilt' : ''
    ].filter(Boolean),
    isolated: isVersionIsolated(versionId, versionRoot),
    root: versionRoot,
    versionDir,
    gameDir,
    modsDir: path.join(gameDir, 'mods'),
    shaderpacksDir: path.join(gameDir, 'shaderpacks'),
    resourcepacksDir: path.join(gameDir, 'resourcepacks')
  };
}


ipcMain.handle(CHANNELS.getVersionInfo, (_, versionId: string, root?: string) => {
  try {
    if (!versionId) return { success: false, error: 'Missing version name' };
    return { success: true, info: describeVersion(versionId, root) };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
});


ipcMain.handle(CHANNELS.listInstalledVersions, () => {
  try {
    const versions: any[] = [];
    for (const dirEntry of getGameDirEntries()) {
      const versionsDir: string = path.join(dirEntry.path, 'versions');
      if (!fs.existsSync(versionsDir)) continue;
      for (const entry of fs.readdirSync(versionsDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const dir: string = path.join(versionsDir, entry.name);
        let hasJson: boolean = false;
        try {
          hasJson = fs.existsSync(path.join(dir, `${entry.name}.json`))
            || fs.readdirSync(dir).some((f: string) => f.endsWith('.json'));
        } catch {}
        if (!hasJson) continue;
        try {
          const info: any = describeVersion(entry.name, dirEntry.path);
          info.dirName = dirEntry.name;
          info.isDefaultDir = dirEntry.isDefault;
          versions.push(info);
        } catch {}
      }
    }
    versions.sort((a: any, b: any) => b.id.localeCompare(a.id, undefined, { numeric: true }));
    return { success: true, versions };
  } catch (e: any) {
    return { success: false, error: e.message, versions: [] };
  }
});

function getCurseForgeSettings(): { bases: string[]; apiKey: string } {
  let apiKey: string = '';
  try {
    apiKey = String(loadSettings().download?.curseForgeApiKey || '').trim();
  } catch {}
  const bases: string[] = [];
  if (curseForgeBase) bases.push(curseForgeBase);
  if (!bases.includes(CURSEFORGE_MIRROR)) bases.push(CURSEFORGE_MIRROR);
  if (apiKey && !bases.includes(CURSEFORGE_OFFICIAL)) bases.push(CURSEFORGE_OFFICIAL);
  return { bases, apiKey };
}


function decodeBody(raw: Buffer, encoding: string | string[] | undefined): string {
  const value: string = String(encoding || '').toLowerCase();
  if (value.includes('gzip')) return zlib.gunzipSync(raw).toString('utf8');
  if (value.includes('deflate')) return zlib.inflateSync(raw).toString('utf8');
  if (value.includes('br')) return zlib.brotliDecompressSync(raw).toString('utf8');
  return raw.toString('utf8');
}


function requestJson(url: string, headers: Record<string, string> = {}, redirectsLeft: number = 3, timeoutMs: number = 20000, method: string = 'GET', requestBody: any = null): Promise<any> {
  return new Promise<any>((resolve, reject) => {
    const proto: any = url.startsWith('https') ? https : http;
    const payload: string | null = requestBody === null ? null : JSON.stringify(requestBody);
    const sendHeaders: Record<string, string> = {
      'User-Agent': USER_AGENT,
      'Accept': 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      ...headers
    };
    if (payload !== null) {
      sendHeaders['Content-Type'] = 'application/json';
      sendHeaders['Content-Length'] = String(Buffer.byteLength(payload));
    }
    const req: any = proto.request(url, {
      method,
      timeout: timeoutMs,
      headers: sendHeaders
    }, (res: any) => {
      const status: number = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
        res.resume();
        const next: string = new URL(res.headers.location, url).toString();
        resolve(requestJson(next, headers, redirectsLeft - 1, timeoutMs));
        return;
      }
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        let body: string;
        try {
          body = decodeBody(Buffer.concat(chunks), res.headers['content-encoding']);
        } catch (e: any) {
          reject(new Error(`返回内容解压失败: ${e.message}`));
          return;
        }
        if (status >= 400) {
          reject(new Error(`HTTP ${status}${body ? `: ${body.slice(0, 160)}` : ''}`));
          return;
        }
        try {
          resolve(JSON.parse(body));
        } catch {
          reject(new Error(`返回内容不是 JSON: ${body.slice(0, 120)}`));
        }
      });
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('Request timed out')); });
    req.on('error', reject);
    req.end(payload === null ? undefined : payload);
  });
}


export async function curseForgeApi(pathname: string, options?: { method?: string; body?: any }, source?: ModSourceConfig): Promise<any> {
  if (source && !source.builtin) {
    const headers: Record<string, string> = source.apiKey ? { 'x-api-key': source.apiKey } : {};
    return requestJson(`${source.baseUrl}${pathname}`, headers, 3, 30000, options?.method || 'GET', options?.body ?? null);
  }

  const { bases, apiKey } = getCurseForgeSettings();
  let lastError: any = null;
  for (const base of bases) {
    try {
      const headers: Record<string, string> = base === CURSEFORGE_OFFICIAL ? { 'x-api-key': apiKey } : {};
      const data: any = await requestJson(`${base}${pathname}`, headers, 3, 30000, options?.method || 'GET', options?.body ?? null);
      curseForgeBase = base;
      return data;
    } catch (e: any) {
      lastError = e;
      writeLog(`[模组] CurseForge 源失败 ${base}: ${e.message}`);
    }
  }
  if (!apiKey) {
    throw new Error('The CurseForge mirror is unavailable. Add a CurseForge API key under Settings → Download, or use Modrinth instead');
  }
  throw lastError || new Error('CurseForge request failed');
}


interface NameProvider {
  id: string;
  url: string;
}

interface ChineseNameResult {
  english: string;
  providers: NameProvider[];
}

const chineseQueryCache: Map<string, ChineseNameResult> = new Map();
const searchCache: Map<string, { at: number; data: any }> = new Map();
const SEARCH_CACHE_TTL: number = 60000;
let dictionaryCache: { at: number; signature: string; map: Map<string, string> } | null = null;
const DICTIONARY_CACHE_TTL: number = 300000;

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}


function requestText(url: string, timeoutMs: number = 15000, redirectsLeft: number = 3): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const req: any = https.get(url, {
      timeout: timeoutMs,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Encoding': 'gzip, deflate'
      }
    }, (res: any) => {
      const status: number = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
        res.resume();
        resolve(requestText(new URL(res.headers.location, url).toString(), timeoutMs, redirectsLeft - 1));
        return;
      }
      if (status >= 400) {
        res.resume();
        reject(new Error(`HTTP ${status}`));
        return;
      }
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        try {
          resolve(decodeBody(Buffer.concat(chunks), res.headers['content-encoding']));
        } catch (e: any) {
          reject(new Error(`返回内容解压失败: ${e.message}`));
        }
      });
      res.on('error', reject);
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('Request timed out')); });
    req.on('error', reject);
  });
}


const CHINESE_NAME_TIMEOUT: number = 3000;


function mappingEnabled(): boolean {
  try {
    const value: any = loadSettings().download?.modNameMapping;
    return value === undefined || value === null ? true : value === true || value === 'true';
  } catch {
    return true;
  }
}


function enabledMappingProviders(): Set<string> {
  try {
    const value: any = loadSettings().download?.modNameProviders;
    if (value === 0 || value === '' || value === null || value === undefined) return new Set();
    return new Set(String(value).split(',').map((item: string) => item.trim()).filter(Boolean));
  } catch {
    return new Set(['mcmod', '130wiki']);
  }
}


function mappingSettingsSignature(): string {
  try {
    const download: any = loadSettings().download || {};
    const providers: any = download.modNameProviders;
    const providerText: string = providers === 0 || providers === '' ? '' : String(providers ?? 'mcmod,130wiki');
    return [
      download.modNameMapping === false ? 'off' : 'on',
      providerText,
      String(download.modNameDictionaries || '[]')
    ].join('|');
  } catch {
    return 'on|mcmod,130wiki|[]';
  }
}


function addDictionaryEntries(data: any, map: Map<string, string>): void {
  if (Array.isArray(data)) {
    for (const row of data) {
      const zh: string = String(row?.zh || row?.中文 || row?.cn || '').trim();
      const en: string = String(row?.en || row?.英文 || row?.english || '').trim();
      if (zh && en) map.set(zh, en);
    }
    return;
  }
  if (data && typeof data === 'object') {
    for (const [zh, en] of Object.entries(data)) {
      if (zh.trim() && typeof en === 'string' && en.trim()) map.set(zh.trim(), en.trim());
    }
  }
}


async function loadNameDictionaries(): Promise<Map<string, string>> {
  const signature: string = mappingSettingsSignature();
  if (dictionaryCache && dictionaryCache.signature === signature && Date.now() - dictionaryCache.at < DICTIONARY_CACHE_TTL) {
    return dictionaryCache.map;
  }

  const map: Map<string, string> = new Map();
  let entries: string[] = [];
  try {
    const parsed: any = JSON.parse(String(loadSettings().download?.modNameDictionaries || '[]'));
    if (Array.isArray(parsed)) entries = parsed.map((item: any) => String(item).trim()).filter(Boolean);
  } catch {}

  for (const entry of entries) {
    try {
      const data: any = /^https?:\/\//i.test(entry)
        ? await requestJson(entry, {}, 3, 8000)
        : JSON.parse(fs.readFileSync(entry, 'utf8'));
      const before: number = map.size;
      addDictionaryEntries(data, map);
      writeLog(`[模组] 自定义词表 ${entry}: ${map.size - before} 条`);
    } catch (e: any) {
      writeLog(`[模组] 自定义词表加载失败 ${entry}: ${e.message}`);
    }
  }

  dictionaryCache = { at: Date.now(), signature, map };
  return map;
}


function parseMcmodEnglishName(html: string): string | null {
  const titles: string[] = [];
  const pattern: RegExp = /<a[^>]+href="(?:https?:)?\/\/(?:www\.)?mcmod\.cn\/class\/\d+\.html"[^>]*>([\s\S]*?)<\/a>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const title: string = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, '')).trim();
    if (title) titles.push(title);
  }

  for (const title of titles.slice(0, 5)) {
    const english: RegExpMatchArray | null = title.match(/\(([^)]*[A-Za-z][^)]*)\)/);
    if (english) return english[1].trim();
  }

  return titles.find((t: string) => /[A-Za-z]{3,}/.test(t) && !/[一-鿿]/.test(t)) || null;
}


async function englishNameFromMcmod(query: string): Promise<{ english: string; url: string } | null> {
  const html: string = await requestText(
    `https://search.mcmod.cn/s?key=${encodeURIComponent(query)}&site=all&filter=0`,
    CHINESE_NAME_TIMEOUT
  );
  if (html.includes('你已被系统封禁') || html.includes('banned for security reasons')) {
    writeLog('[模组] MCMOD 拒绝了本机请求（IP 被封禁）');
    return null;
  }
  const english: string | null = parseMcmodEnglishName(html);
  if (!english) return null;
  return { english, url: `https://www.mcmod.cn/s?key=${encodeURIComponent(query)}` };
}


async function englishNameFromWiki(query: string): Promise<{ english: string; url: string } | null> {
  const searchUrl: string = `https://130.wiki/api.php?action=query&list=prefixsearch&pssearch=${encodeURIComponent(`Minecraft Mod/${query}`)}&pslimit=5&format=json&formatversion=2`;
  const search: any = await requestJson(searchUrl, {}, 2, CHINESE_NAME_TIMEOUT);
  const candidates: any[] = Array.isArray(search?.query?.prefixsearch) ? search.query.prefixsearch : [];
  const page: any = candidates.find((p: any) => String(p.title || '').startsWith('Minecraft Mod/'));
  if (!page) return null;

  const title: string = String(page.title);
  const contentUrl: string = `https://130.wiki/api.php?action=query&prop=revisions&rvslots=main&rvprop=content&titles=${encodeURIComponent(title)}&format=json&formatversion=2`;
  const content: any = await requestJson(contentUrl, {}, 2, CHINESE_NAME_TIMEOUT);
  const wikitext: string = String(content?.query?.pages?.[0]?.revisions?.[0]?.slots?.main?.content || '');

  let english: string = '';
  const field: RegExpMatchArray | null = wikitext.match(/\|\s*英文名\s*=\s*([^\n|}]+)/);
  if (field && /[A-Za-z]/.test(field[1])) english = field[1].trim();
  if (!english) {
    const fromTitle: RegExpMatchArray | null = title.match(/[（(]([^）)]*[A-Za-z][^）)]*)[）)]/);
    if (fromTitle) english = fromTitle[1].trim();
  }
  if (!english) return null;
  return { english, url: `https://130.wiki/wiki/${encodeURIComponent(title)}` };
}


async function chineseModNameToEnglish(query: string): Promise<ChineseNameResult> {
  if (!mappingEnabled()) return { english: '', providers: [] };

  const signature: string = mappingSettingsSignature();
  const cacheKey: string = `${query}|${signature}`;
  const cached: ChineseNameResult | undefined = chineseQueryCache.get(cacheKey);
  if (cached) return cached;

  const dictionary: Map<string, string> = await loadNameDictionaries();
  const local: string | undefined = dictionary.get(query);
  if (local) {
    const result: ChineseNameResult = { english: local, providers: [] };
    chineseQueryCache.set(cacheKey, result);
    writeLog(`[模组] 本地映射: ${query} -> ${local}`);
    return result;
  }

  const enabled: Set<string> = enabledMappingProviders();
  const jobs: Array<Promise<{ id: string; found: { english: string; url: string } | null }>> = [];
  if (enabled.has('mcmod')) {
    jobs.push(englishNameFromMcmod(query)
      .then((found) => ({ id: 'mcmod', found }))
      .catch((e: any) => { writeLog(`[模组] MCMOD 搜索失败: ${e.message}`); return { id: 'mcmod', found: null }; }));
  }
  if (enabled.has('130wiki')) {
    jobs.push(englishNameFromWiki(query)
      .then((found) => ({ id: '130wiki', found }))
      .catch((e: any) => { writeLog(`[模组] 130.wiki 搜索失败: ${e.message}`); return { id: '130wiki', found: null }; }));
  }

  const settled = jobs.length > 0 ? await Promise.all(jobs) : [];
  const providers: NameProvider[] = [];
  let english: string = '';
  for (const id of ['mcmod', '130wiki']) {
    const match = settled.find((item) => item.id === id && item.found);
    if (!match?.found) continue;
    if (!english) english = match.found.english;
    providers.push({ id, url: match.found.url });
  }

  const result: ChineseNameResult = { english, providers };
  chineseQueryCache.set(cacheKey, result);
  if (chineseQueryCache.size > 200) {
    const oldest: string | undefined = chineseQueryCache.keys().next().value;
    if (oldest !== undefined) chineseQueryCache.delete(oldest);
  }
  if (english) writeLog(`[模组] 中文搜索: ${query} -> ${english} (${providers.map((p) => p.id).join(', ')})`);
  return result;
}


function modrinthFacets(projectType: ResourceProjectType, gameVersion: string, loader: string): string {
  const facets: string[][] = [[`project_type:${projectType}`]];
  if (gameVersion) facets.push([`versions:${gameVersion}`]);
  if (loader && projectType === 'mod') facets.push([`categories:${loader}`]);
  return encodeURIComponent(JSON.stringify(facets));
}


async function searchModrinth(source: ModSourceConfig, projectType: ResourceProjectType, query: string, gameVersion: string, loader: string, offset: number, limit: number): Promise<{ items: any[]; total: number }> {
  const params: string[] = [
    `limit=${limit}`,
    `offset=${offset}`,
    `index=${query ? 'relevance' : 'downloads'}`,
    `facets=${modrinthFacets(projectType, gameVersion, loader)}`
  ];
  if (query) params.push(`query=${encodeURIComponent(query)}`);
  const data: any = await requestJson(`${source.baseUrl}/search?${params.join('&')}`);

  const items: any[] = (data.hits || []).map((hit: any) => ({
    source: source.id,
    sourceLabel: source.label,
    sourceKind: source.kind,
    id: hit.project_id,
    slug: hit.slug,
    title: hit.title,
    description: hit.description,
    iconUrl: hit.icon_url || '',
    downloads: hit.downloads || 0,
    author: hit.author || '',
    categories: hit.display_categories || hit.categories || []
  }));
  return { items, total: Number(data.total_hits) || items.length };
}


async function searchCurseForge(source: ModSourceConfig, projectType: ResourceProjectType, query: string, gameVersion: string, loader: string, offset: number, limit: number): Promise<{ items: any[]; total: number }> {
  const params: string[] = [
    'gameId=432',
    `classId=${CURSEFORGE_CLASS_IDS[projectType]}`,
    `sortField=${query ? 1 : 2}`,
    'sortOrder=desc',
    `pageSize=${limit}`,
    `index=${offset}`
  ];
  if (query) params.push(`searchFilter=${encodeURIComponent(query)}`);
  if (gameVersion) params.push(`gameVersion=${encodeURIComponent(gameVersion)}`);
  if (loader && projectType === 'mod' && CURSEFORGE_LOADERS[loader]) params.push(`modLoaderType=${CURSEFORGE_LOADERS[loader]}`);

  const data: any = await curseForgeApi(`/mods/search?${params.join('&')}`, undefined, source);
  const items: any[] = (data.data || []).map((mod: any) => ({
    source: source.id,
    sourceLabel: source.label,
    sourceKind: source.kind,
    id: String(mod.id),
    slug: mod.slug || '',
    title: mod.name,
    description: mod.summary || '',
    iconUrl: mod.logo?.thumbnailUrl || mod.logo?.url || '',
    downloads: mod.downloadCount || 0,
    author: mod.authors?.[0]?.name || '',
    categories: (mod.categories || []).map((c: any) => c.name)
  }));
  return { items, total: Number(data.pagination?.totalCount) || items.length };
}


ipcMain.handle(CHANNELS.modsSearch, async (_, options: any) => {
  const sourceId: string = String(options?.source || 'both');
  const projectType: ResourceProjectType = normalizeProjectType(options?.projectType);
  const rawQuery: string = String(options?.query || '').trim();
  const gameVersion: string = String(options?.gameVersion || '').trim();
  const loader: string = String(options?.loader || '').trim().toLowerCase();
  const offset: number = Math.max(0, Number(options?.offset) || 0);
  const limit: number = Math.min(40, Math.max(1, Number(options?.limit) || 20));

  const sources: ModSourceConfig[] = sourceId === 'both'
    ? getModSources()
    : ([resolveModSource(sourceId)].filter(Boolean) as ModSourceConfig[]);
  if (sources.length === 0) {
    return { success: false, error: `Unknown mod source: ${sourceId}`, items: [], total: 0 };
  }

  const cacheKey: string = [
    sourceId,
    projectType,
    rawQuery,
    gameVersion,
    loader,
    offset,
    limit,
    sources.map((s) => s.id).join(','),
    mappingSettingsSignature()
  ].join('|');
  const cached: { at: number; data: any } | undefined = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < SEARCH_CACHE_TTL) {
    return { ...cached.data, cached: true };
  }

  let query: string = rawQuery;
  let translatedTo: string = '';
  let nameProviders: NameProvider[] = [];
  if (projectType === 'mod' && /[一-鿿]/.test(rawQuery)) {
    const mapped: ChineseNameResult = await chineseModNameToEnglish(rawQuery);
    if (mapped.english) {
      query = mapped.english;
      translatedTo = mapped.english;
      nameProviders = mapped.providers;
    }
  }

  const errors: string[] = [];
  let total: number = 0;

  const searchJobs = sources.map((source: ModSourceConfig) => ({
    source,
    run: source.kind === 'curseforge'
      ? searchCurseForge(source, projectType, query, gameVersion, loader, offset, limit)
      : searchModrinth(source, projectType, query, gameVersion, loader, offset, limit)
  }));

  const searchSettled: PromiseSettledResult<{ items: any[]; total: number }>[] = await Promise.allSettled(searchJobs.map((job) => job.run));
  const ranked: Array<{ item: any; score: number }> = [];
  searchSettled.forEach((outcome: PromiseSettledResult<{ items: any[]; total: number }>, index: number) => {
    if (outcome.status === 'fulfilled') {
      total += outcome.value.total;
      outcome.value.items.forEach((item: any, rank: number) => {
        ranked.push({ item, score: 1 / (60 + rank + 1) });
      });
      return;
    }
    const name: string = searchJobs[index].source.label;
    const message: string = outcome.reason?.message || String(outcome.reason);
    errors.push(`${name}: ${message}`);
    writeLog(`[模组] ${name} 搜索失败: ${message}`);
  });

  if (ranked.length === 0 && errors.length > 0) {
    return { success: false, error: errors.join('；'), items: [], total: 0 };
  }

  ranked.sort((a, b) => b.score - a.score || (b.item.downloads || 0) - (a.item.downloads || 0));
  const payload: any = {
    success: true,
    items: ranked.slice(0, limit).map((entry) => entry.item),
    total,
    errors,
    translatedFrom: translatedTo ? rawQuery : '',
    translatedTo,
    nameProviders
  };
  if (errors.length === 0) {
    searchCache.set(cacheKey, { at: Date.now(), data: payload });
    if (searchCache.size > 50) {
      const oldest: string | undefined = searchCache.keys().next().value;
      if (oldest !== undefined) searchCache.delete(oldest);
    }
  }
  return payload;
});


ipcMain.handle(CHANNELS.getModSources, () => ({
  success: true,
  sources: getModSources().map((source: ModSourceConfig) => ({
    id: source.id,
    label: source.label,
    kind: source.kind,
    builtin: source.builtin
  }))
}));


function modrinthFile(version: any): any {
  const file: any = (version.files || []).find((f: any) => f.primary) || (version.files || [])[0];
  if (!file) return null;
  return {
    url: file.url,
    fileName: file.filename,
    size: file.size || 0
  };
}


async function modrinthVersions(projectId: string, gameVersion: string, loader: string, source: ModSourceConfig = BUILTIN_MODRINTH): Promise<any[]> {
  const params: string[] = [];
  if (gameVersion) params.push(`game_versions=${encodeURIComponent(JSON.stringify([gameVersion]))}`);
  if (loader) params.push(`loaders=${encodeURIComponent(JSON.stringify([loader]))}`);
  const url: string = `${source.baseUrl}/project/${encodeURIComponent(projectId)}/version${params.length ? `?${params.join('&')}` : ''}`;
  const data: any = await requestJson(url);
  if (!Array.isArray(data)) throw new Error('Unexpected Modrinth version list format');

  return data.map((version: any) => {
    const file: any = modrinthFile(version);
    return {
      source: source.id,
      id: version.id,
      projectId: version.project_id || projectId,
      name: version.name || version.version_number,
      versionNumber: version.version_number,
      gameVersions: version.game_versions || [],
      loaders: version.loaders || [],
      releaseType: version.version_type || 'release',
      date: version.date_published || '',
      fileName: file?.fileName || '',
      downloadUrl: file?.url || '',
      fileSize: file?.size || 0,
      dependencies: (version.dependencies || []).map((dep: any) => ({
        projectId: dep.project_id || '',
        versionId: dep.version_id || '',
        type: dep.dependency_type || 'optional'
      }))
    };
  });
}


async function curseForgeFiles(projectId: string, gameVersion: string, loader: string, source: ModSourceConfig = BUILTIN_CURSEFORGE): Promise<any[]> {
  const params: string[] = ['pageSize=50'];
  if (gameVersion) params.push(`gameVersion=${encodeURIComponent(gameVersion)}`);
  if (loader && CURSEFORGE_LOADERS[loader]) params.push(`modLoaderType=${CURSEFORGE_LOADERS[loader]}`);
  const data: any = await curseForgeApi(`/mods/${encodeURIComponent(projectId)}/files?${params.join('&')}`, undefined, source);
  if (!Array.isArray(data?.data)) throw new Error('Unexpected CurseForge file list format');

  return data.data.map((file: any) => ({
    source: source.id,
    id: String(file.id),
    name: file.displayName || file.fileName,
    versionNumber: file.displayName || file.fileName,
    gameVersions: file.gameVersions || [],
    loaders: [],
    releaseType: file.releaseType === 3 ? 'alpha' : file.releaseType === 2 ? 'beta' : 'release',
    date: file.fileDate || '',
    fileName: file.fileName,
    downloadUrl: file.downloadUrl || curseForgeCdnUrl(file),
    fileSize: file.fileLength || 0,
    dependencies: (file.dependencies || [])
      .filter((dep: any) => dep.relationType === 3)
      .map((dep: any) => ({ projectId: String(dep.modId), versionId: '', type: 'required' }))
  }));
}


function curseForgeCdnUrl(file: any): string {
  return buildCurseForgeCdnUrl(file?.id, file?.fileName);
}


function sortForVersion(versions: any[], preferGameVersion: string): any[] {
  if (!preferGameVersion) return versions.slice(0, 120);
  return versions.slice().sort((a: any, b: any) => {
    const am: number = (a.gameVersions || []).includes(preferGameVersion) ? 0 : 1;
    const bm: number = (b.gameVersions || []).includes(preferGameVersion) ? 0 : 1;
    return am - bm;
  }).slice(0, 120);
}


ipcMain.handle(CHANNELS.modsVersions, async (_, options: any) => {
  const sourceId: string = String(options?.source || 'modrinth');
  const source: ModSourceConfig | null = resolveModSource(sourceId);
  const projectType: ResourceProjectType = normalizeProjectType(options?.projectType);
  const projectId: string = String(options?.projectId || '').trim();
  const gameVersion: string = String(options?.gameVersion || '').trim();
  const loader: string = projectType === 'mod' ? String(options?.loader || '').trim().toLowerCase() : '';
  const preferGameVersion: string = String(options?.preferGameVersion || '').trim();
  if (!projectId) return { success: false, error: 'Missing project ID', versions: [] };
  if (!source) return { success: false, error: `Unknown mod source: ${sourceId}`, versions: [] };

  try {
    const versions: any[] = source.kind === 'curseforge'
      ? await curseForgeFiles(projectId, gameVersion, loader, source)
      : await modrinthVersions(projectId, gameVersion, loader, source);
    return { success: true, versions: sortForVersion(versions, preferGameVersion) };
  } catch (e: any) {
    writeLog(`[模组] 获取版本失败 (${source.id}/${projectId}): ${e.message}`);
    return { success: false, error: e.message, versions: [] };
  }
});


function curseForgeCdnUrlFromId(fileId: number, fileName: string): string {
  const id: string = String(fileId);
  return `https://mediafilez.forgecdn.net/files/${id.slice(0, 4)}/${id.slice(4)}/${encodeURIComponent(fileName)}`;
}


async function lookupCurseForge(slug: string, gameVersion: string, loader: string, preferGameVersion: string = ''): Promise<any> {
  const data: any = await requestJson(`https://api.cfwidget.com/minecraft/mc-mods/${encodeURIComponent(slug)}`, {}, 3, 45000);
  if (!data || !data.id) throw new Error('The CurseForge project does not exist or cannot be read');

  let files: any[] = Array.isArray(data.files) ? data.files : [];
  if (gameVersion) {
    files = files.filter((f: any) => f.version === gameVersion || (f.versions || []).includes(gameVersion));
  }
  if (loader) {
    files = files.filter((f: any) => (f.versions || []).map((v: any) => String(v).toLowerCase()).includes(loader));
  }
  files.sort((a: any, b: any) => new Date(b.uploaded_at || 0).getTime() - new Date(a.uploaded_at || 0).getTime());

  const sortedFiles: any[] = preferGameVersion
    ? files.slice().sort((a: any, b: any) => {
        const am: number = a.version === preferGameVersion ? 0 : 1;
        const bm: number = b.version === preferGameVersion ? 0 : 1;
        return am - bm;
      })
    : files;
  const versions: any[] = sortedFiles.slice(0, 80).map((file: any) => {
    const tags: string[] = (file.versions || []).map((v: any) => String(v).toLowerCase());
    return {
      source: 'curseforge',
      id: String(file.id),
      name: file.display || file.name,
      versionNumber: file.display || file.name,
      gameVersions: [file.version].filter(Boolean),
      loaders: ['fabric', 'forge', 'neoforge', 'quilt'].filter((l: string) => tags.includes(l)),
      releaseType: file.type || 'release',
      date: file.uploaded_at || '',
      fileName: file.name || '',
      downloadUrl: file.name ? curseForgeCdnUrlFromId(file.id, file.name) : '',
      fileSize: file.filesize || 0,
      dependencies: []
    };
  });

  return {
    success: true,
    project: {
      source: 'curseforge',
      id: String(data.id),
      slug,
      title: data.title || slug,
      description: data.summary || '',
      iconUrl: data.thumbnail || '',
      downloads: data.downloads || 0,
      author: data.members?.[0]?.username || '',
      categories: (data.categories || []).map((c: any) => (typeof c === 'string' ? c : c.name)).filter(Boolean),
      direct: true
    },
    versions,
    total: files.length
  };
}


ipcMain.handle(CHANNELS.modsCurseforgeLookup, async (_, options: any) => {
  const slug: string = String(options?.slug || '').trim();
  const gameVersion: string = String(options?.gameVersion || '').trim();
  const loader: string = String(options?.loader || '').trim().toLowerCase();
  const preferGameVersion: string = String(options?.preferGameVersion || '').trim();
  if (!slug) return { success: false, error: 'Missing CurseForge project slug' };
  try {
    return await lookupCurseForge(slug, gameVersion, loader, preferGameVersion);
  } catch (e: any) {
    writeLog(`[模组] CurseForge 链接查询失败 (${slug}): ${e.message}`);
    return { success: false, error: e.message };
  }
});


const projectInfoCache: Map<string, any> = new Map();
const projectVersionsCache: Map<string, any[]> = new Map();


async function modrinthProjectInfo(source: ModSourceConfig, projectId: string, gameVersion: string, loader: string): Promise<any> {
  const projectKey: string = `${source.id}:${projectId}`;
  let data: any = projectInfoCache.get(projectKey);
  if (!data) {
    data = await requestJson(`${source.baseUrl}/project/${encodeURIComponent(projectId)}`);
    projectInfoCache.set(projectKey, data);
  }

  const versionKey: string = `${source.id}:${projectId}:${gameVersion}:${loader}`;
  let list: any[] | undefined = projectVersionsCache.get(versionKey);
  if (!list) {
    list = await modrinthVersions(projectId, gameVersion, loader, source);
    projectVersionsCache.set(versionKey, list);
  }
  const latest: any = list[0];

  return {
    id: String(data.id),
    source: source.id,
    sourceLabel: source.label,
    sourceKind: source.kind,
    slug: data.slug || '',
    title: data.title || projectId,
    description: data.description || '',
    iconUrl: data.icon_url || '',
    downloads: data.downloads || 0,
    categories: data.categories || [],
    updatedAt: data.updated || '',
    resolvedVersion: latest?.versionNumber || '',
    resolvedFileName: latest?.fileName || ''
  };
}


async function curseForgeProjectInfo(source: ModSourceConfig, projectId: string, gameVersion: string, loader: string): Promise<any> {
  const projectKey: string = `${source.id}:${projectId}`;
  let data: any = projectInfoCache.get(projectKey);
  if (!data) {
    const response: any = await curseForgeApi(`/mods/${encodeURIComponent(projectId)}`, undefined, source);
    data = response?.data;
    if (!data) throw new Error('The CurseForge project does not exist');
    projectInfoCache.set(projectKey, data);
  }

  const versionKey: string = `${source.id}:${projectId}:${gameVersion}:${loader}`;
  let list: any[] | undefined = projectVersionsCache.get(versionKey);
  if (!list) {
    list = await curseForgeFiles(projectId, gameVersion, loader, source);
    projectVersionsCache.set(versionKey, list);
  }
  const latest: any = list[0];

  return {
    id: String(data.id),
    source: source.id,
    sourceLabel: source.label,
    sourceKind: source.kind,
    slug: data.slug || '',
    title: data.name || projectId,
    description: data.summary || '',
    iconUrl: data.logo?.thumbnailUrl || data.logo?.url || '',
    downloads: data.downloadCount || 0,
    categories: (data.categories || []).map((c: any) => (typeof c === 'string' ? c : c.name)).filter(Boolean),
    updatedAt: data.dateModified || '',
    resolvedVersion: latest?.versionNumber || '',
    resolvedFileName: latest?.fileName || ''
  };
}


ipcMain.handle(CHANNELS.modsProjectInfo, async (_, options: any) => {
  const sourceId: string = String(options?.source || 'modrinth');
  const source: ModSourceConfig | null = resolveModSource(sourceId);
  const ids: string[] = Array.isArray(options?.ids) ? options.ids.map((id: any) => String(id)).filter(Boolean).slice(0, 20) : [];
  const gameVersion: string = String(options?.gameVersion || '').trim();
  const loader: string = String(options?.loader || '').trim().toLowerCase();
  if (ids.length === 0) return { success: true, projects: [] };
  if (!source) return { success: false, error: `Unknown mod source: ${sourceId}`, projects: [] };

  const unique: string[] = Array.from(new Set(ids));
  const projects: any[] = [];
  for (const id of unique) {
    try {
      const info: any = source.kind === 'curseforge'
        ? await curseForgeProjectInfo(source, id, gameVersion, loader)
        : await modrinthProjectInfo(source, id, gameVersion, loader);
      projects.push(info);
    } catch (e: any) {
      writeLog(`[模组] 读取前置信息失败 (${source.id}/${id}): ${e.message}`);
    }
  }
  return { success: true, projects };
});


ipcMain.handle(CHANNELS.modsInstallDirect, async (_, options: any) => {
  setShouldCancelDownload(false);
  const targetVersionId: string = String(options?.targetVersionId || '').trim();
  const versionRoot: string = String(options?.versionRoot || '').trim() || GAME_DIR;
  const targetDir: string = String(options?.targetDir || '').trim();
  const projectType: ResourceProjectType = normalizeProjectType(options?.projectType);
  const url: string = String(options?.url || '');
  const fileName: string = path.basename(String(options?.fileName || ''));
  if (!targetVersionId && !targetDir) return { success: false, error: 'Choose a version or folder to install into' };
  const lower: string = fileName.toLowerCase();
  if (!fileName || (projectType === 'mod' ? !lower.endsWith('.jar') : !/\.(zip|jar)$/.test(lower))) {
    return { success: false, error: 'Incorrect file type' };
  }

  let host: string = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch {}
  if (!host.endsWith('forgecdn.net') && host !== 'cdn.modrinth.com') {
    return { success: false, error: 'This download URL is not supported' };
  }

  const subdir: string = resourceSubdir(projectType);
  let targetFolder: string;
  if (targetDir) {
    targetFolder = path.join(path.resolve(targetDir), subdir);
  } else {
    if (projectType === 'mod' && getVersionIsolationChoice(targetVersionId, versionRoot) === null && !isVersionIsolated(targetVersionId, versionRoot)) {
      markVersionIsolated(versionRoot, targetVersionId);
      writeLog(`[模组] 已为目标版本 ${targetVersionId} 启用版本隔离`);
    }
    targetFolder = path.join(getVersionGameDir(targetVersionId, versionRoot), subdir);
  }
  const dest: string = path.join(targetFolder, fileName);

  try {
    if (fs.existsSync(dest)) {
      return { success: true, files: [], skipped: [fileName], modsDir: targetFolder, targetVersionId, targetDir };
    }
    await downloadToFile(url, dest, fileName);
    writeLog(`[模组] 链接安装完成: ${fileName} -> ${targetFolder}`);
    if (targetVersionId && projectType === 'mod') {
      recordInstanceMods(targetVersionId, [{ file: fileName, source: 'direct' }], versionRoot);
    }
    return { success: true, files: [fileName], skipped: [], modsDir: targetFolder, targetVersionId, targetDir, direct: true };
  } catch (e: any) {
    writeLog(`[模组] 链接安装失败: ${e.message}`);
    return { success: false, error: e.message, modsDir: targetFolder, targetVersionId, targetDir };
  }
});


function emitProgress(payload: any): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(CHANNELS.modDownloadProgress, payload);
  }
}


function downloadToFile(url: string, dest: string, label: string, redirectsLeft: number = 4): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (shouldCancelDownload) {
      reject(new Error('Download cancelled'));
      return;
    }
    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
      resolve();
      return;
    }
    const dir: string = path.dirname(dest);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const partPath: string = `${dest}.part`;
    const proto: any = url.startsWith('https') ? https : http;
    const req: any = proto.get(url, {
      timeout: 30000,
      headers: { 'User-Agent': USER_AGENT }
    }, (res: any) => {
      const status: number = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
        res.resume();
        resolve(downloadToFile(new URL(res.headers.location, url).toString(), dest, label, redirectsLeft - 1));
        return;
      }
      if (status >= 400) {
        res.resume();
        reject(new Error(`${label} HTTP ${status}`));
        return;
      }

      const total: number = parseInt(res.headers['content-length'] || '0', 10);
      let loaded: number = 0;
      let lastBytes: number = 0;
      let lastTime: number = Date.now();
      let lastEmit: number = 0;
      let speed: number = 0;
      const file: any = fs.createWriteStream(partPath);
      res.on('data', (chunk: any) => {
        if (shouldCancelDownload) {
          req.destroy();
          file.destroy();
          try { fs.unlinkSync(partPath); } catch {}
          reject(new Error('Download cancelled'));
          return;
        }
        loaded += chunk.length;
        file.write(chunk);
        const now: number = Date.now();
        const elapsed: number = (now - lastTime) / 1000;
        if (elapsed >= 0.25) {
          const instant: number = (loaded - lastBytes) / elapsed;
          speed = speed > 0 ? speed * 0.6 + instant * 0.4 : instant;
          lastBytes = loaded;
          lastTime = now;
        }
        if (now - lastEmit < 120) return;
        lastEmit = now;
        emitProgress({
          label,
          percent: total > 0 ? Math.floor((loaded / total) * 100) : 0,
          bytesDownloaded: loaded,
          bytesTotal: total,
          speed
        });
      });
      res.on('end', () => {
        if (shouldCancelDownload) {
          file.destroy();
          try { fs.unlinkSync(partPath); } catch {}
          reject(new Error('Download cancelled'));
          return;
        }
        emitProgress({
          label,
          percent: 100,
          bytesDownloaded: loaded,
          bytesTotal: total || loaded,
          speed
        });
        file.end(() => {
          try {
            if (fs.existsSync(dest)) fs.unlinkSync(dest);
            fs.renameSync(partPath, dest);
            resolve();
          } catch (e: any) {
            reject(e);
          }
        });
      });
      res.on('error', (e: any) => {
        file.destroy();
        try { fs.unlinkSync(partPath); } catch {}
        reject(shouldCancelDownload ? new Error('Download cancelled') : e);
      });
    });
    activeModRequests.add(req);
    req.on('close', () => activeModRequests.delete(req));
    req.on('timeout', () => { req.destroy(); reject(new Error(`${label} 下载超时`)); });
    req.on('error', (e: any) => {
      try { if (fs.existsSync(partPath)) fs.unlinkSync(partPath); } catch {}
      reject(shouldCancelDownload ? new Error('Download cancelled') : e);
    });
  });
}


async function resolveModrinthVersion(source: ModSourceConfig, projectId: string, gameVersion: string, loader: string, versionId?: string): Promise<any> {
  if (versionId) {
    const data: any = await requestJson(`${source.baseUrl}/version/${encodeURIComponent(versionId)}`);
    const file: any = modrinthFile(data);
    return {
      id: data.id,
      source: source.id,
      projectId: data.project_id || projectId,
      fileName: file?.fileName || '',
      downloadUrl: file?.url || '',
      dependencies: (data.dependencies || []).map((dep: any) => ({
        projectId: dep.project_id || '',
        versionId: dep.version_id || '',
        type: dep.dependency_type || 'optional'
      }))
    };
  }
  const list: any[] = await modrinthVersions(projectId, gameVersion, loader, source);
  if (list.length === 0) throw new Error('This project has no file for the current version and loader');
  return list[0];
}


async function resolveCurseForgeVersion(source: ModSourceConfig, projectId: string, gameVersion: string, loader: string, versionId?: string): Promise<any> {
  if (versionId) {
    const data: any = await curseForgeApi(`/mods/${encodeURIComponent(projectId)}/files/${encodeURIComponent(versionId)}`, undefined, source);
    const file: any = data?.data;
    if (!file) throw new Error('The requested CurseForge file was not found');
    return {
      id: String(file.id),
      source: source.id,
      fileName: file.fileName,
      downloadUrl: file.downloadUrl || curseForgeCdnUrl(file),
      dependencies: (file.dependencies || [])
        .filter((dep: any) => dep.relationType === 3)
        .map((dep: any) => ({ projectId: String(dep.modId), versionId: '', type: 'required' }))
    };
  }
  const list: any[] = await curseForgeFiles(projectId, gameVersion, loader, source);
  if (list.length === 0) throw new Error('This project has no file for the current version and loader');
  return list[0];
}


const projectSlugCache: Map<string, string> = new Map();


export async function resolveProjectFile(sourceId: string, projectId: string, versionId: string, gameVersion: string, loader: string): Promise<{ fileName: string; downloadUrl: string }> {
  const source: ModSourceConfig | null = resolveModSource(sourceId);
  if (!source) throw new Error(`Unknown mod source: ${sourceId}`);
  const resolved: any = source.kind === 'curseforge'
    ? await resolveCurseForgeVersion(source, projectId, gameVersion, loader, versionId || undefined)
    : await resolveModrinthVersion(source, projectId, gameVersion, loader, versionId || undefined);
  if (!resolved?.downloadUrl || !resolved?.fileName) {
    throw new Error('The file has no download URL (the author may have disabled third-party downloads)');
  }
  return { fileName: String(resolved.fileName), downloadUrl: String(resolved.downloadUrl) };
}

async function modrinthProjectSlug(source: ModSourceConfig, projectId: string): Promise<string> {
  const key: string = `${source.id}:${projectId}`;
  const cached: string | undefined = projectSlugCache.get(key);
  if (cached) return cached;
  try {
    const data: any = await requestJson(`${source.baseUrl}/project/${encodeURIComponent(projectId)}`);
    const slug: string = String(data?.slug || '');
    if (slug) projectSlugCache.set(key, slug);
    return slug;
  } catch {
    return '';
  }
}


function normalizedName(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}


function cleanupOldProjectFiles(targetDir: string, slug: string, keepFileName: string, extension: string): void {
  if (!slug || !fs.existsSync(targetDir)) return;
  const variants: string[] = [normalizedName(slug)];
  const stripped: string = slug.replace(/-(api|mod|lib|library)$/i, '');
  if (stripped !== slug && stripped.length > 6) variants.push(normalizedName(stripped));

  const keep: string = keepFileName.toLowerCase();
  for (const file of fs.readdirSync(targetDir)) {
    if (!file.toLowerCase().endsWith(extension)) continue;
    if (file.toLowerCase() === keep) continue;
    const normalized: string = normalizedName(file);
    if (variants.some((v: string) => v && normalized.startsWith(v))) {
      try {
        fs.unlinkSync(path.join(targetDir, file));
        writeLog(`[模组] 清理旧版本: ${file}`);
      } catch {}
    }
  }
}


async function installProjectTo(sourceId: string, projectType: ResourceProjectType, projectId: string, versionId: string, gameVersion: string, loader: string, targetDir: string): Promise<any> {
  const source: ModSourceConfig | null = resolveModSource(sourceId);
  if (!source) throw new Error(`Unknown mod source: ${sourceId}`);
  const files: string[] = [];
  const skipped: string[] = [];
  const visited: Set<string> = new Set();
  const extension: string = projectType === 'mod' ? '.jar' : '.zip';

  const walk = async (pid: string, vid: string, depth: number): Promise<void> => {
    if (depth > 3) return;
    const key: string = `${source.id}:${pid}:${vid}`;
    if (visited.has(key)) return;
    visited.add(key);

    const resolved: any = source.kind === 'curseforge'
      ? await resolveCurseForgeVersion(source, pid, gameVersion, loader, vid || undefined)
      : await resolveModrinthVersion(source, pid, gameVersion, loader, vid || undefined);
    if (!resolved?.downloadUrl || !resolved?.fileName) {
      throw new Error('The file has no download URL (the author may have disabled third-party downloads)');
    }

    const dest: string = path.join(targetDir, path.basename(resolved.fileName));
    const destOk: boolean = fs.existsSync(dest) && fs.statSync(dest).size > 1024;
    if (destOk) {
      skipped.push(resolved.fileName);
    } else {
      if (fs.existsSync(dest)) fs.unlinkSync(dest);
      writeLog(`[模组] 下载 ${resolved.fileName} -> ${targetDir}`);
      await downloadToFile(resolved.downloadUrl, dest, resolved.fileName);
      files.push(resolved.fileName);
    }

    if (source.kind === 'modrinth' && resolved.projectId) {
      const slug: string = await modrinthProjectSlug(source, resolved.projectId);
      cleanupOldProjectFiles(targetDir, slug, path.basename(resolved.fileName), extension);
    }

    if (projectType !== 'mod') return;

    for (const dep of resolved.dependencies || []) {
      if (dep.type !== 'required') continue;
      if (dep.projectId) {
        await walk(dep.projectId, dep.versionId || '', depth + 1);
      }
    }
  };

  await walk(projectId, versionId, 0);
  return { files, skipped };
}


export async function installModrinthProjectTo(projectId: string, gameVersion: string, loader: string, modsDir: string): Promise<any> {
  if (!fs.existsSync(modsDir)) fs.mkdirSync(modsDir, { recursive: true });
  return installProjectTo('modrinth', 'mod', projectId, '', gameVersion, loader, modsDir);
}


ipcMain.handle(CHANNELS.modsInstall, async (_, options: any) => {
  setShouldCancelDownload(false);
  const sourceId: string = String(options?.source || 'modrinth');
  const source: ModSourceConfig | null = resolveModSource(sourceId);
  const projectType: ResourceProjectType = normalizeProjectType(options?.projectType);
  const projectId: string = String(options?.projectId || '').trim();
  const versionId: string = String(options?.versionId || '').trim();
  const targetVersionId: string = String(options?.targetVersionId || '').trim();
  const versionRoot: string = String(options?.versionRoot || '').trim() || GAME_DIR;
  const targetDir: string = String(options?.targetDir || '').trim();
  const gameVersion: string = String(options?.gameVersion || '').trim();
  const loader: string = String(options?.loader || '').trim().toLowerCase();
  if (!projectId) return { success: false, error: 'Missing project ID' };
  if (!source) return { success: false, error: `Unknown mod source: ${sourceId}` };
  if (projectType === 'modpack') return { success: false, error: 'Use the Install modpack button for modpacks' };
  if (!targetVersionId && !targetDir) return { success: false, error: 'Choose a version or folder to install into' };

  const subdir: string = resourceSubdir(projectType);
  let targetFolder: string;
  let depGameVersion: string = gameVersion;
  let depLoader: string = projectType === 'mod' ? loader : '';
  if (targetDir) {
    targetFolder = path.join(path.resolve(targetDir), subdir);
  } else {
    if (projectType === 'mod' && getVersionIsolationChoice(targetVersionId, versionRoot) === null && !isVersionIsolated(targetVersionId, versionRoot)) {
      markVersionIsolated(versionRoot, targetVersionId);
      writeLog(`[模组] 已为目标版本 ${targetVersionId} 启用版本隔离`);
    }
    targetFolder = path.join(getVersionGameDir(targetVersionId, versionRoot), subdir);
    const targetInfo: any = describeVersion(targetVersionId, versionRoot);
    depGameVersion = targetInfo.mcVersion || gameVersion;
    if (projectType === 'mod') {
      depLoader = (targetInfo.loaders || [])[0] || (targetInfo.hasOptiFine ? '' : loader);
    }
  }

  try {
    const result: any = await installProjectTo(source.id, projectType, projectId, versionId, depGameVersion, depLoader, targetFolder);
    writeLog(`[模组] 安装完成: ${result.files.join(', ') || '全部已存在'} -> ${targetFolder}`);
    if (targetVersionId && projectType === 'mod' && Array.isArray(result.files) && result.files.length > 0) {
      recordInstanceMods(targetVersionId, result.files.map((file: string) => ({ file, source: source.id })), versionRoot);
    }
    return { success: true, files: result.files, skipped: result.skipped, modsDir: targetFolder, targetVersionId, targetDir };
  } catch (e: any) {
    writeLog(`[模组] 安装失败: ${e.message}`);
    return { success: false, error: e.message, modsDir: targetFolder, targetVersionId, targetDir };
  }
});


ipcMain.handle(CHANNELS.getModsDir, (_, versionId?: string, root?: string) => versionId ? path.join(getVersionGameDir(versionId, root || GAME_DIR), 'mods') : path.join(GAME_DIR, 'mods'));


// ========== 已安装模组管理 ==========

interface InstalledModEntry {
  file: string;
  name: string;
  modId: string;
  version: string;
  description: string;
  loaders: string[];
  enabled: boolean;
  size: number;
  modified: number;
}

interface ModUpdateCandidate {
  projectId: string;
  versionId: string;
  versionNumber: string;
  name: string;
  fileName: string;
}

function resolveModsDirectory(options: any): string {
  const dir: string = String(options?.dir || '').trim();
  if (dir) return path.join(path.resolve(dir), 'mods');
  const versionId: string = String(options?.versionId || '').trim();
  const root: string = String(options?.root || '').trim() || GAME_DIR;
  if (versionId) return path.join(getVersionGameDir(versionId, root), 'mods');
  return path.join(GAME_DIR, 'mods');
}

function isManagedModFile(file: string): boolean {
  const lower: string = file.toLowerCase();
  return lower.endsWith('.jar') || lower.endsWith('.jar.disabled');
}

function readZipJson(zip: any, entryName: string): any {
  try {
    const entry: any = zip.getEntry(entryName);
    if (!entry) return null;
    const text: string = zip.readAsText(entry);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function parseInstalledMod(filePath: string, fileName: string): { name: string; modId: string; version: string; description: string; loaders: string[] } {
  const fallbackName: string = fileName.replace(/\.jar(\.disabled)?$/i, '');
  let name: string = fallbackName;
  let modId: string = '';
  let version: string = '';
  let description: string = '';
  const loaders: string[] = [];

  try {
    const AdmZip: any = require('adm-zip');
    const zip: any = new AdmZip(filePath);

    const fabric: any = readZipJson(zip, 'fabric.mod.json');
    if (fabric) {
      modId = String(fabric.id || modId);
      version = String(fabric.version || version);
      name = String(fabric.name || name);
      description = String(fabric.description || description);
      loaders.push('fabric');
    }

    const quilt: any = readZipJson(zip, 'quilt.mod.json');
    if (quilt) {
      const loader: any = quilt.quilt_loader || {};
      const meta: any = loader.metadata || {};
      modId = modId || String(loader.id || '');
      version = version || String(loader.version || '');
      name = String(meta.name || name);
      description = description || String(meta.description || '');
      loaders.push('quilt');
    }

    const tomlEntry: string = zip.getEntry('META-INF/neoforge.mods.toml')
      ? 'META-INF/neoforge.mods.toml'
      : (zip.getEntry('META-INF/mods.toml') ? 'META-INF/mods.toml' : '');
    if (tomlEntry) {
      const text: string = zip.readAsText(tomlEntry) || '';
      const pick = (pattern: RegExp): string => {
        const matched: RegExpMatchArray | null = text.match(pattern);
        return matched && matched[1] ? String(matched[1]).trim() : '';
      };
      modId = modId || pick(/^\s*modId\s*=\s*"([^"]+)"/m);
      version = version || pick(/^\s*version\s*=\s*"([^"]+)"/m);
      name = pick(/^\s*displayName\s*=\s*"([^"]+)"/m) || name;
      const descMatch: RegExpMatchArray | null = text.match(/^\s*description\s*=\s*(?:"""([\s\S]*?)"""|"([^"]*)")/m);
      description = description || (descMatch ? String(descMatch[1] || descMatch[2] || '').trim() : '');
      loaders.push(tomlEntry.includes('neoforge') ? 'neoforge' : 'forge');
    }

    const mcmod: any = readZipJson(zip, 'mcmod.info');
    if (mcmod) {
      const list: any[] = Array.isArray(mcmod) ? mcmod : (Array.isArray(mcmod.modList) ? mcmod.modList : []);
      if (list.length > 0) {
        const mod: any = list[0] || {};
        modId = modId || String(mod.modid || '');
        name = String(mod.name || name);
        version = version || String(mod.version || '');
        description = description || String(mod.description || '');
        loaders.push('forge');
      }
    }
  } catch {}

  return {
    name: name.trim() || fallbackName,
    modId,
    version: version.trim(),
    description: description.trim(),
    loaders: Array.from(new Set(loaders))
  };
}

function scanInstalledMods(modsDir: string): InstalledModEntry[] {
  const entries: InstalledModEntry[] = [];
  let names: string[];
  try {
    names = fs.readdirSync(modsDir);
  } catch {
    return entries;
  }
  for (const file of names) {
    if (file.startsWith('.') || !isManagedModFile(file)) continue;
    const full: string = path.join(modsDir, file);
    try {
      const stat: fs.Stats = fs.statSync(full);
      if (!stat.isFile()) continue;
      const meta = parseInstalledMod(full, file);
      entries.push({
        file,
        ...meta,
        enabled: file.toLowerCase().endsWith('.jar'),
        size: stat.size,
        modified: stat.mtimeMs
      });
    } catch {}
  }
  entries.sort((a: InstalledModEntry, b: InstalledModEntry) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || a.file.localeCompare(b.file));
  return entries;
}

function listInstalledModFiles(modsDir: string): string[] {
  try {
    return fs.readdirSync(modsDir).filter((file: string) => !file.startsWith('.') && isManagedModFile(file));
  } catch {
    return [];
  }
}

function sha1OfModFile(filePath: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const hash: any = crypto.createHash('sha1');
    const stream: fs.ReadStream = fs.createReadStream(filePath);
    stream.on('data', (chunk: any) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', (error: any) => reject(error));
  });
}

ipcMain.handle(CHANNELS.modsList, (_, options: any) => {
  try {
    const modsDir: string = resolveModsDirectory(options);
    const mods: InstalledModEntry[] = scanInstalledMods(modsDir);
    const enabled: number = mods.filter((mod: InstalledModEntry) => mod.enabled).length;
    const versionId: string = String(options?.versionId || '').trim();
    const root: string = String(options?.root || '').trim() || GAME_DIR;
    return {
      success: true,
      modsDir,
      mods,
      count: mods.length,
      enabled,
      disabled: mods.length - enabled,
      isolated: versionId ? isVersionIsolated(versionId, root) : null
    };
  } catch (e: any) {
    return { success: false, error: e.message, mods: [], count: 0, enabled: 0, disabled: 0 };
  }
});

ipcMain.handle(CHANNELS.modsSummary, (_, options: any) => {
  try {
    const targets: any[] = Array.isArray(options?.targets) ? options.targets : [];
    const items: any[] = targets.slice(0, 200).map((target: any) => {
      const modsDir: string = resolveModsDirectory(target);
      const files: string[] = listInstalledModFiles(modsDir);
      return {
        versionId: String(target?.versionId || ''),
        root: String(target?.root || ''),
        dir: String(target?.dir || ''),
        modsDir,
        count: files.length,
        files
      };
    });
    return { success: true, items };
  } catch (e: any) {
    return { success: false, error: e.message, items: [] };
  }
});

ipcMain.handle(CHANNELS.modsSetEnabled, (_, options: any) => {
  const file: string = String(options?.file || '');
  const enabled: boolean = options?.enabled === true;
  if (!file || path.basename(file) !== file || !isManagedModFile(file)) {
    return { success: false, error: 'Invalid mod file' };
  }
  const modsDir: string = resolveModsDirectory(options);
  const source: string = path.join(modsDir, file);
  if (!fs.existsSync(source)) return { success: false, error: 'Mod file not found' };
  const lower: string = file.toLowerCase();
  const targetName: string = enabled
    ? (lower.endsWith('.jar.disabled') ? file.slice(0, -'.disabled'.length) : file)
    : (lower.endsWith('.jar') ? `${file}.disabled` : file);
  if (targetName === file) return { success: true, file };
  const target: string = path.join(modsDir, targetName);
  if (fs.existsSync(target)) return { success: false, error: `A file named ${targetName} already exists` };
  try {
    fs.renameSync(source, target);
    writeLog(`[模组] ${enabled ? '启用' : '禁用'} ${file} -> ${targetName}`);
    return { success: true, file: targetName };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle(CHANNELS.modsDelete, (_, options: any) => {
  const file: string = String(options?.file || '');
  if (!file || path.basename(file) !== file || !isManagedModFile(file)) {
    return { success: false, error: 'Invalid mod file' };
  }
  const modsDir: string = resolveModsDirectory(options);
  const full: string = path.join(modsDir, file);
  if (!fs.existsSync(full)) return { success: false, error: 'Mod file not found' };
  try {
    fs.unlinkSync(full);
    writeLog(`[模组] 删除 ${file}`);
    return { success: true, file };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle(CHANNELS.modsInstallFiles, async (_, options: any) => {
  const modsDir: string = resolveModsDirectory(options);
  const versionId: string = String(options?.versionId || '').trim();
  const root: string = String(options?.root || '').trim() || GAME_DIR;
  const win: BrowserWindow | null = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0] || null;
  try {
    const dialogOptions: any = {
      title: t('ui.install_from_file'),
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Minecraft Mod (*.jar)', extensions: ['jar'] }]
    };
    const result: any = win
      ? await dialog.showOpenDialog(win, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions);
    if (result.canceled || !Array.isArray(result.filePaths) || result.filePaths.length === 0) {
      return { success: false, cancelled: true };
    }
    fs.mkdirSync(modsDir, { recursive: true });
    const installed: string[] = [];
    const failed: string[] = [];
    for (const source of result.filePaths as string[]) {
      const base: string = path.basename(source);
      if (!base.toLowerCase().endsWith('.jar')) {
        failed.push(base);
        continue;
      }
      try {
        const dest: string = path.join(modsDir, base);
        if (path.resolve(source) !== path.resolve(dest)) fs.copyFileSync(source, dest);
        const disabledPath: string = `${dest}.disabled`;
        if (fs.existsSync(disabledPath) && fs.existsSync(dest)) {
          try { fs.unlinkSync(disabledPath); } catch {}
        }
        installed.push(base);
        writeLog(`[模组] 从文件安装: ${base} -> ${modsDir}`);
      } catch (e: any) {
        failed.push(base);
        writeLog(`[模组] 从文件安装失败: ${base} - ${e.message}`);
      }
    }
    if (installed.length > 0 && versionId) {
      recordInstanceMods(versionId, installed.map((file: string) => ({ file, source: 'file' })), root);
    }
    return {
      success: failed.length === 0 && installed.length > 0,
      files: installed,
      failed,
      modsDir,
      error: failed.length > 0 ? `Failed to install: ${failed.join(', ')}` : undefined
    };
  } catch (e: any) {
    return { success: false, error: e.message, modsDir };
  }
});

ipcMain.handle(CHANNELS.modsCheckUpdates, async (_, options: any) => {
  const versionId: string = String(options?.versionId || '').trim();
  const root: string = String(options?.root || '').trim() || GAME_DIR;
  if (!versionId) return { success: false, error: 'Missing version ID' };
  try {
    const targetInfo: any = describeVersion(versionId, root);
    const mods: InstalledModEntry[] = scanInstalledMods(targetInfo.modsDir);
    if (mods.length === 0) return { success: true, results: [], updates: 0, checked: 0, unknown: 0 };

    const hashed: Array<{ mod: InstalledModEntry; sha1: string }> = [];
    for (let i: number = 0; i < mods.length; i += 8) {
      const batch: InstalledModEntry[] = mods.slice(i, i + 8);
      const items = await Promise.all(batch.map(async (mod: InstalledModEntry) => {
        try {
          return { mod, sha1: await sha1OfModFile(path.join(targetInfo.modsDir, mod.file)) };
        } catch {
          return { mod, sha1: '' };
        }
      }));
      hashed.push(...items);
    }

    const hashList: string[] = Array.from(new Set(hashed.map((item) => item.sha1).filter((hash: string) => hash)));
    const remote: Record<string, any> = {};
    for (let i: number = 0; i < hashList.length; i += 100) {
      const payload: any = { hashes: hashList.slice(i, i + 100), algorithm: 'sha1' };
      if (Array.isArray(targetInfo.loaders) && targetInfo.loaders.length > 0) payload.loaders = targetInfo.loaders;
      if (targetInfo.mcVersion) payload.game_versions = [targetInfo.mcVersion];
      const response: any = await requestJson(`${MODRINTH_BASE}/version_files/update`, {}, 3, 30000, 'POST', payload);
      if (response && typeof response === 'object') Object.assign(remote, response);
    }

    const results = hashed.map(({ mod, sha1 }) => {
      const latest: any = sha1 ? (remote[sha1] || remote[sha1.toUpperCase()] || null) : null;
      if (!latest) return { ...mod, sha1, known: false, hasUpdate: false, update: null };
      const files: any[] = Array.isArray(latest.files) ? latest.files : [];
      const sameFile: boolean = files.some((file: any) => String(file?.hashes?.sha1 || '').toLowerCase() === sha1);
      if (sameFile) return { ...mod, sha1, known: true, hasUpdate: false, update: null };
      const primary: any = files.find((file: any) => file?.primary) || files[0];
      if (!primary?.filename) return { ...mod, sha1, known: true, hasUpdate: false, update: null };
      const update: ModUpdateCandidate = {
        projectId: String(latest.project_id || ''),
        versionId: String(latest.id || ''),
        versionNumber: String(latest.version_number || ''),
        name: String(latest.name || mod.name),
        fileName: String(primary.filename)
      };
      return { ...mod, sha1, known: true, hasUpdate: Boolean(update.projectId && update.versionId), update };
    });

    const updates: number = results.filter((result: any) => result.hasUpdate).length;
    const unknown: number = results.filter((result: any) => !result.known).length;
    writeLog(`[模组] 已检查 ${results.length} 个模组：${updates} 个可更新，${unknown} 个未匹配到 Modrinth`);
    return { success: true, results, updates, checked: results.length - unknown, unknown };
  } catch (e: any) {
    writeLog(`[模组] 检查更新失败: ${e.message}`);
    return { success: false, error: e.message };
  }
});

ipcMain.handle(CHANNELS.modsUpdateInstalled, async (_, options: any) => {
  const versionId: string = String(options?.versionId || '').trim();
  const root: string = String(options?.root || '').trim() || GAME_DIR;
  const file: string = String(options?.file || '');
  const projectId: string = String(options?.projectId || '').trim();
  const modVersionId: string = String(options?.modVersionId || '').trim();
  if (!versionId || !file || path.basename(file) !== file || !isManagedModFile(file)) {
    return { success: false, error: 'Invalid update request' };
  }
  if (!projectId || !modVersionId) return { success: false, error: 'Missing mod update information' };

  try {
    const targetInfo: any = describeVersion(versionId, root);
    const modsDir: string = targetInfo.modsDir;
    const gameVersion: string = String(targetInfo.mcVersion || '');
    const loader: string = String((targetInfo.loaders || [])[0] || '');
    const resolved: any = await resolveProjectFile('modrinth', projectId, modVersionId, gameVersion, loader);
    const newFileName: string = path.basename(resolved.fileName);
    const oldPath: string = path.join(modsDir, file);
    const newPath: string = path.join(modsDir, newFileName);
    const wasDisabled: boolean = file.toLowerCase().endsWith('.jar.disabled');
    let backupPath: string = '';

    if (!wasDisabled && file.toLowerCase() === newFileName.toLowerCase() && fs.existsSync(oldPath)) {
      backupPath = `${oldPath}.gpcl-update-backup`;
      try {
        if (fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
        fs.renameSync(oldPath, backupPath);
      } catch (e: any) {
        return { success: false, error: e.message };
      }
    }

    if (path.resolve(newPath) !== path.resolve(oldPath) && fs.existsSync(newPath)) {
      try { fs.unlinkSync(newPath); } catch {}
    }

    let result: any;
    try {
      result = await installProjectTo('modrinth', 'mod', projectId, modVersionId, gameVersion, loader, modsDir);
    } catch (error: any) {
      if (backupPath && fs.existsSync(backupPath) && !fs.existsSync(oldPath)) {
        try { fs.renameSync(backupPath, oldPath); } catch {}
      }
      return { success: false, error: error?.message || String(error) };
    }

    let finalFile: string = newFileName;
    const disabledPath: string = `${newPath}.disabled`;
    if (wasDisabled) {
      if (fs.existsSync(newPath)) {
        try {
          if (fs.existsSync(disabledPath)) fs.unlinkSync(disabledPath);
          fs.renameSync(newPath, disabledPath);
        } catch {}
      }
      if (fs.existsSync(disabledPath)) finalFile = path.basename(disabledPath);
      if (fs.existsSync(oldPath) && path.resolve(oldPath) !== path.resolve(path.join(modsDir, finalFile))) {
        try { fs.unlinkSync(oldPath); } catch {}
      }
    } else {
      if (fs.existsSync(oldPath) && path.resolve(oldPath) !== path.resolve(newPath)) {
        try { fs.unlinkSync(oldPath); } catch {}
      }
      if (backupPath && fs.existsSync(backupPath)) {
        try { fs.unlinkSync(backupPath); } catch {}
      }
    }

    recordInstanceMods(versionId, (result.files || []).map((installedFile: string) => ({ file: installedFile, source: 'modrinth' })), root);
    writeLog(`[模组] 更新 ${file} -> ${finalFile}`);
    return { success: true, files: result.files, skipped: result.skipped, newFile: finalFile, modsDir };
  } catch (e: any) {
    writeLog(`[模组] 更新失败: ${e.message}`);
    return { success: false, error: e.message };
  }
});
