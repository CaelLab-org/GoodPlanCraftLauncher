/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

import { CHANNELS } from './ipc-channels';


// __IMPORTS_BEGIN__
import { BrowserWindow, app, ipcMain } from 'electron';
import fs from 'fs';
import path from 'path';

import { GAME_DIR, applyInitialVersionIsolation, getVersionGameDir, writeLog } from './config';
import { beginProgressSession, downloadFile, fetchText, finishProgressSession, installVersion, mirrorUrlFor, updateVersionLastPlayed } from './download';
import { t } from './i18n';
import { writeInstallStage } from './install-stage';
import { ensureJavaRuntime, findJavaExecutable, getJavaRuntimeDir, getJavaVersionForMCVersion, listSystemJavaCandidates } from './java';
import { installModrinthProjectTo } from './mods';
import { IS_WINDOWS } from './platform';
import { compareVersions, mergeVersionProfile } from './shared';
import { shouldCancelDownload } from './state';
// __IMPORTS_END__

const LOADER_DISPLAY_NAMES: Record<string, string> = {
  forge: 'Forge',
  neoforge: 'NeoForge',
  fabric: 'Fabric',
  optifine: 'OptiFine'
};

function javaMajorVersion(javaPath: string): Promise<number> {
  return new Promise<number>((resolve) => {
    const { execFile } = require('child_process');
    execFile(javaPath, ['-version'], { timeout: 8000, windowsHide: true }, (error: any, stdout: string, stderr: string) => {
      const text: string = `${stdout || ''}
${stderr || ''}`;
      const match: RegExpMatchArray | null = text.match(/version "(?:1\.)?(\d+)/);
      resolve(match ? parseInt(match[1], 10) : 0);
    });
  });
}

ipcMain.handle(CHANNELS.getForgeVersions, async (_, mcVersion: string) => {
  try {
    writeLog(`[Forge] 获取版本列表: ${mcVersion}`);
    const versions: any[] = await fetchForgeVersions(mcVersion);
    return { success: true, versions };
  } catch (e: any) {
    writeLog(`[Forge] 获取版本列表失败: ${e.message}`);
    return { success: false, error: e.message, versions: [] };
  }
});


ipcMain.handle(CHANNELS.getFabricVersions, async (_, mcVersion: string) => {
  try {
    const versions: any[] = await fetchFabricVersions(mcVersion);
    return { success: true, versions };
  } catch (e: any) {
    writeLog(`[Fabric] 获取版本列表失败: ${e.message}`);
    return { success: false, error: e.message, versions: [] };
  }
});


ipcMain.handle(CHANNELS.getNeoforgeVersions, async (_, mcVersion: string) => {
  try {
    const versions: any[] = await fetchNeoForgeVersions(mcVersion);
    return { success: true, versions };
  } catch (e: any) {
    writeLog(`[NeoForge] 获取版本列表失败: ${e.message}`);
    return { success: false, error: e.message, versions: [] };
  }
});


ipcMain.handle(CHANNELS.getOptifineVersions, async (_, mcVersion: string) => {
  try {
    const versions: any[] = await fetchOptiFineVersions(mcVersion);
    return { success: true, versions };
  } catch (e: any) {
    writeLog(`[OptiFine] 获取版本列表失败: ${e.message}`);
    return { success: false, error: e.message, versions: [] };
  }
});



export async function fetchForgeVersions(mcVersion: string): Promise<any[]> {
  return new Promise<any[]>((resolve, reject) => {
    const https = require('https');
    const url: string = `https://files.minecraftforge.net/net/minecraftforge/forge/maven-metadata.json`;
    
    https.get(url, { timeout: 10000 }, (res: any) => {
      let data: string = '';
      
      res.on('data', (chunk: any) => {
        data += chunk;
      });
      
      res.on('end', () => {
        try {
          const metadata: any = JSON.parse(data);
          const versions: any[] = [];

          const versionArray: any[] = metadata[mcVersion];
          if (versionArray && Array.isArray(versionArray)) {
            versionArray.forEach((fullVersion: string) => {
              const parts: string[] = fullVersion.split('-');
              const forgeVersion: string = parts.slice(1).join('-');
              versions.push({
                id: fullVersion,
                name: `Forge ${forgeVersion}`,
                version: forgeVersion,
                mcVersion: mcVersion
              });
            });
          }

          versions.sort((a: any, b: any) => compareVersions(b.version, a.version));

          const topVersions: any[] = versions.slice(0, 10);

          if (topVersions.length > 0) {
            topVersions[0].name += ' (推荐)';
          }
          
          writeLog(`[Forge] 找到 ${topVersions.length} 个版本`);
          resolve(topVersions);
        } catch (e: any) {
          writeLog(`[Forge] 解析错误: ${e.message}`);
          reject(new Error('Could not parse Forge metadata'));
        }
      });
    }).on('error', (e: any) => {
      reject(new Error(`请求 Forge 元数据失败: ${e.message}`));
    }).on('timeout', () => {
      reject(new Error('Forge metadata request timed out'));
    });
  });
}


export async function fetchFabricVersions(mcVersion: string): Promise<any[]> {
  const url: string = `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVersion)}`;
  const mirror: string = `https://bmclapi2.bangbang93.com/fabric-meta/v2/versions/loader/${encodeURIComponent(mcVersion)}`;
  const raw: string = await fetchText(url, [mirror, url]);
  const list: any[] = JSON.parse(raw);
  if (!Array.isArray(list)) throw new Error('Unexpected Fabric version list format');

  const versions: any[] = list
    .filter((item: any) => item && item.loader && item.loader.version)
    .map((item: any) => ({
      id: item.loader.version,
      name: `Fabric ${item.loader.version}${item.loader.stable === false ? ' (测试)' : ''}`,
      version: item.loader.version,
      mcVersion
    }));

  const top: any[] = versions.slice(0, 20);
  const firstStable: any = top.find((v: any) => !v.name.includes('(测试)'));
  if (firstStable) firstStable.name += ' (推荐)';
  writeLog(`[Fabric] 找到 ${versions.length} 个版本 for MC ${mcVersion}，显示前 ${top.length} 个`);
  return top;
}


const NEOFORGE_LIST_URLS: Record<string, string> = {
  neoforge: 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge',
  forge: 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/forge'
};

const NEOFORGE_LIST_MIRRORS: Record<string, string> = {
  neoforge: 'https://bmclapi2.bangbang93.com/neoforge/meta/api/maven/details/releases/net/neoforged/neoforge',
  forge: 'https://bmclapi2.bangbang93.com/neoforge/meta/api/maven/details/releases/net/neoforged/forge'
};


export async function fetchNeoForgeVersions(mcVersion: string): Promise<any[]> {
  const legacy: boolean = mcVersion === '1.20.1';
  const parts: string[] = mcVersion.split('.');
  const minor: number = parseInt(parts[1], 10) || 0;
  const patch: number = parseInt(parts[2], 10) || 0;
  const prefix: string = legacy ? '1.20.1-' : `${minor}.${patch}.`;

  const packageName: string = legacy ? 'forge' : 'neoforge';
  const raw: string = await fetchText(NEOFORGE_LIST_URLS[packageName], [
    NEOFORGE_LIST_MIRRORS[packageName],
    NEOFORGE_LIST_URLS[packageName]
  ]);

  const names: Set<string> = new Set(
    raw.match(/(?:1\.20\.1-)?\d+\.\d+\.\d+(?:-(?:beta|alpha)(?:\.\d+)?)?(?:\+snapshot-\d+)?/g) || []
  );

  const versions: any[] = [];
  for (const name of names) {
    if (!name.startsWith(prefix)) continue;
    const isBeta: boolean = /-(beta|alpha)/.test(name);
    const numeric: string = legacy ? name.slice(prefix.length) : name;
    versions.push({
      id: name,
      name: `NeoForge ${name}${isBeta ? ' (测试)' : ''}`,
      version: name,
      numeric,
      mcVersion
    });
  }

  versions.sort((a: any, b: any) => compareVersions(b.numeric, a.numeric));
  const top: any[] = versions.slice(0, 20);
  const firstStable: any = top.find((v: any) => !v.name.includes('(测试)'));
  if (firstStable) firstStable.name += ' (推荐)';
  writeLog(`[NeoForge] 找到 ${versions.length} 个版本 for MC ${mcVersion}，显示前 ${top.length} 个`);
  return top;
}


function mavenPath(name: string): string | null {
  const parts: string[] = String(name || '').split(':');
  if (parts.length < 3) return null;
  const [group, artifact, version] = parts;
  const classifier: string = parts[3] ? `-${parts[3]}` : '';
  return `${group.replace(/\./g, '/')}/${artifact}/${version}/${artifact}-${version}${classifier}.jar`;
}


export async function installFabric(mcVersion: string, loaderVersion: string): Promise<string> {
  const baseDir: string = path.join(GAME_DIR, 'versions', mcVersion);
  const baseJsonPath: string = path.join(baseDir, `${mcVersion}.json`);
  const baseJarPath: string = path.join(baseDir, `${mcVersion}.jar`);
  if (!fs.existsSync(baseJsonPath) || !fs.existsSync(baseJarPath)) {
    throw new Error(t('ui.base_game_missing_reinstall', { version: mcVersion }));
  }

  const profileUrl: string = `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVersion)}/${encodeURIComponent(loaderVersion)}/profile/json`;
  const mirrorUrl: string = `https://bmclapi2.bangbang93.com/fabric-meta/v2/versions/loader/${encodeURIComponent(mcVersion)}/${encodeURIComponent(loaderVersion)}/profile/json`;
  const raw: string = await fetchText(profileUrl, [mirrorUrl, profileUrl]);
  const profile: any = JSON.parse(raw);

  const versionId: string = String(profile.id || `fabric-loader-${loaderVersion}-${mcVersion}`);
  const versionDir: string = path.join(GAME_DIR, 'versions', versionId);
  if (!fs.existsSync(versionDir)) fs.mkdirSync(versionDir, { recursive: true });

  for (const lib of profile.libraries || []) {
    if (!lib.name || lib.downloads?.artifact?.path) continue;
    const libPath: string = mavenPath(lib.name) || '';
    if (!libPath) continue;
    const base: string = String(lib.url || 'https://maven.fabricmc.net/').replace(/\/?$/, '/');
    lib.downloads = lib.downloads || {};
    lib.downloads.artifact = { path: libPath, url: base + libPath, size: lib.size || 0 };
  }

  // 像 PCL 一样把原版合进来：不自带本体的薄版本，删掉原版条目就起不来
  const baseData: any = JSON.parse(fs.readFileSync(baseJsonPath, 'utf8'));
  const merged: any = mergeVersionProfile(baseData, profile, versionId, mcVersion);
  fs.writeFileSync(path.join(versionDir, `${versionId}.json`), JSON.stringify(merged, null, 2), 'utf8');
  fs.copyFileSync(baseJarPath, path.join(versionDir, `${versionId}.jar`));
  const baseNativesDir: string = path.join(baseDir, 'natives');
  if (fs.existsSync(baseNativesDir)) {
    fs.cpSync(baseNativesDir, path.join(versionDir, 'natives'), { recursive: true });
  }

  const pendingLibs: Array<{ dest: string; url: string; label: string; sources: string[]; size: number }> = [];
  let totalBytes: number = 0;
  for (const lib of profile.libraries || []) {
    const artifact: any = lib.downloads?.artifact;
    if (!artifact?.path) continue;
    const dest: string = path.join(GAME_DIR, 'libraries', artifact.path);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) continue;
    if (fs.existsSync(dest)) fs.unlinkSync(dest);
    const fullUrl: string = artifact.url;
    const sources: string[] = [];
    const mirrored: string | null = mirrorUrlFor(fullUrl);
    if (mirrored) sources.push(mirrored);
    sources.push(fullUrl);
    const size: number = Number(artifact.size) || 0;
    totalBytes += size;
    pendingLibs.push({ dest, url: fullUrl, label: `库: ${lib.name}`, sources, size });
  }

  beginProgressSession(totalBytes, pendingLibs.length);
  try {
    for (const lib of pendingLibs) {
      await downloadFile(lib.url, lib.dest, lib.label, lib.sources);
    }
  } finally {
    finishProgressSession();
  }

  writeLog(`[Fabric] 安装完成: ${versionId}`);
  return versionId;
}


export async function fetchOptiFineVersions(mcVersion: string): Promise<any[]> {
  return new Promise<any[]>((resolve, reject) => {
    const https = require('https');
    const url: string = 'https://bmclapi2.bangbang93.com/optifine/versionList';
    
    writeLog(`[OptiFine] 获取版本列表: ${mcVersion}`);
    
    https.get(url, { timeout: 15000 }, (res: any) => {
      let data: string = '';
      res.on('data', (chunk: any) => { data += chunk; });
      res.on('end', () => {
        try {
          const allVersions: any[] = JSON.parse(data);
          const filtered: any[] = allVersions
            .filter((v: any) => v.mcversion === mcVersion)
            .map((v: any) => {
              const isPreview: boolean = v.filename.startsWith('preview_');
              return {
                id: v.filename,
                name: `OptiFine ${v.type}_${v.patch}${isPreview ? ' (预览)' : ''}`,
                version: `${v.type}_${v.patch}`,
                filename: v.filename,
                type: v.type,
                patch: v.patch,
                mcVersion: v.mcversion,
                isPreview
              };
            });
          
          filtered.sort((a: any, b: any) => {
            if (a.isPreview !== b.isPreview) return a.isPreview ? 1 : -1;
            return b.name.localeCompare(a.name);
          });
          
          const firstStable: any = filtered.find((v: any) => !v.isPreview);
          if (firstStable) firstStable.name += ' (推荐)';
          
          writeLog(`[OptiFine] 找到 ${filtered.length} 个版本 for MC ${mcVersion}`);
          resolve(filtered);
        } catch (e: any) {
          writeLog(`[OptiFine] 解析错误: ${e.message}`);
          reject(new Error('Could not parse the OptiFine version list'));
        }
      });
    }).on('error', (e: any) => {
      writeLog(`[OptiFine] 请求失败: ${e.message}`);
      reject(new Error(`请求 OptiFine 版本列表失败: ${e.message}`));
    }).on('timeout', () => {
      reject(new Error('OptiFine version list request timed out'));
    });
  });
}


export async function installVersionWithModLoader(versionId: string, loaderType: string, loaderVersion: string, maxConcurrent: number, options?: { installFabricApi?: boolean }): Promise<any> {
  try {
    writeLog(`[模组加载器] 开始下载: ${loaderType} ${loaderVersion} for MC ${versionId}`);

    writeLog(`[模组加载器] 下载原版 MC ${versionId}`);
    const baseResult: any = await installVersion(versionId, maxConcurrent);
    if (baseResult?.success === false) {
      // 已有原版的机器上，个别资源下载失败不该拦住装加载器；本体（JSON + jar）在就继续
      const baseVersionDir: string = path.join(GAME_DIR, 'versions', versionId);
      const baseReady: boolean = fs.existsSync(path.join(baseVersionDir, `${versionId}.json`))
        && fs.existsSync(path.join(baseVersionDir, `${versionId}.jar`));
      if (!baseReady) {
        throw new Error(t('ui.base_game_download_failed_stopped_loader', {
          version: versionId,
          loader: LOADER_DISPLAY_NAMES[loaderType] || loaderType,
          error: baseResult.error || t('ui.unknown_error')
        }));
      }
      writeLog(`[模组加载器] 原版下载报告失败，但 ${versionId} 已存在，继续安装加载器: ${baseResult.error}`);
    }

    if (shouldCancelDownload) {
      return { success: false, error: 'Download cancelled' };
    }

    let finalVersionId: string;
    if (loaderType === 'forge') {
      finalVersionId = await installForge(versionId, loaderVersion);
    } else if (loaderType === 'neoforge') {
      finalVersionId = await installNeoForge(versionId, loaderVersion);
    } else if (loaderType === 'fabric') {
      finalVersionId = await installFabric(versionId, loaderVersion);
    } else if (loaderType === 'optifine') {
      finalVersionId = await installOptiFine(versionId, loaderVersion);
    } else {
      return { success: false, error: t('ui.unsupported_mod_loader_loader', { loader: loaderType }) };
    }
    
    writeLog(`[模组加载器] 安装完成: ${finalVersionId}`);
    applyInitialVersionIsolation(finalVersionId, { modable: true, versionType: 'release' });

    updateVersionLastPlayed(finalVersionId);

    if (loaderType === 'fabric' && options?.installFabricApi !== false) {
      const modsDir: string = path.join(getVersionGameDir(finalVersionId), 'mods');
      try {
        const apiResult: any = await installModrinthProjectTo('P7dR8mSH', versionId, 'fabric', modsDir);
        writeLog(`[Fabric] Fabric API 已安装: ${(apiResult.files || []).join(', ') || '已存在'}`);
        return { success: true, finalVersionId, fabricApiFiles: apiResult.files, modsDir };
      } catch (e: any) {
        writeLog(`[Fabric] Fabric API 自动安装失败: ${e.message}`);
        return { success: true, finalVersionId, fabricApiError: e.message, modsDir };
      }
    }

    return { success: true, finalVersionId };
    
  } catch (e: any) {
    writeLog(`[模组加载器] 安装失败: ${e.message}`);
    return { success: false, error: e.message };
  }
}


export function downloadFileHttps(url: string, dest: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const https = require('https');
    const http = require('http');
    const dir: string = path.dirname(dest);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(dest)) fs.unlinkSync(dest);

    const doRequest = (reqUrl: string): void => {
      const proto: any = reqUrl.startsWith('https') ? https : http;
      const parsed: any = new (require('url').URL)(reqUrl);
      proto.get({
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        timeout: 30000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
        }
      }, (res: any) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          doRequest(new URL(res.headers.location, reqUrl).toString());
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        const file = fs.createWriteStream(dest);
        res.pipe(file);
        file.on('finish', () => { file.close(); resolve(); });
        file.on('error', (e: any) => { try { fs.unlinkSync(dest); } catch(_){} reject(e); });
      }).on('error', reject).on('timeout', () => { reject(new Error('Download timed out')); });
    };
    doRequest(url);
  });
}


export async function installForge(mcVersion: string, forgeVersion: string): Promise<any> {
  const fullForgeVersionId: string = forgeVersion.includes('-') ? forgeVersion : `${mcVersion}-${forgeVersion}`;
  writeLog(`[Forge] 安装: MC ${mcVersion}, Forge ${forgeVersion}（完整版本 ${fullForgeVersionId}）`);
  const installerUrl: string = `https://maven.minecraftforge.net/net/minecraftforge/forge/${fullForgeVersionId}/forge-${fullForgeVersionId}-installer.jar`;
  const installed: string = await installForgeLike({
    mcVersion,
    installerUrl,
    installerFileName: `forge-${fullForgeVersionId}-installer.jar`,
    label: 'Forge',
    versionIdHints: ['forge']
  });
  return installed || fullForgeVersionId;
}


export async function installNeoForge(mcVersion: string, neoForgeVersion: string): Promise<any> {
  let apiName: string = neoForgeVersion.trim();
  if (mcVersion === '1.20.1' && !/^1\.20\.1-/.test(apiName)) apiName = `1.20.1-${apiName}`;
  const packageName: string = /^1\.\d+\.\d+-/.test(apiName) ? 'forge' : 'neoforge';
  writeLog(`[NeoForge] 安装: MC ${mcVersion}, NeoForge ${apiName}（maven 包 ${packageName}）`);
  const installerUrl: string = `https://maven.neoforged.net/releases/net/neoforged/${packageName}/${apiName}/${packageName}-${apiName}-installer.jar`;
  return installForgeLike({
    mcVersion,
    installerUrl,
    installerFileName: `${packageName}-${apiName}-installer.jar`,
    label: 'NeoForge',
    versionIdHints: ['neoforge', 'forge']
  }).then((installed: string) => installed || `neoforge-${apiName}`);
}


async function installForgeLike(options: {
  mcVersion: string;
  installerUrl: string;
  installerFileName: string;
  label: string;
  versionIdHints: string[];
}): Promise<string> {
  const { mcVersion, installerUrl, installerFileName, label, versionIdHints } = options;

  const versionDir: string = path.join(GAME_DIR, 'versions', mcVersion);
  if (!fs.existsSync(versionDir)) {
    throw new Error(`原版版本 ${mcVersion} 不存在`);
  }

  const versionsDir: string = path.join(GAME_DIR, 'versions');
  const preExistingVersions: Set<string> = new Set(fs.existsSync(versionsDir) ? fs.readdirSync(versionsDir) : []);

  const installerPath: string = path.join(GAME_DIR, 'temp', installerFileName);

  if (!fs.existsSync(path.dirname(installerPath))) {
    fs.mkdirSync(path.dirname(installerPath), { recursive: true });
  }

  writeLog(`[${label}] 下载安装器: ${installerUrl}`);
  writeInstallStage('[安装]', t('ui.downloading_the_label_installer', { label }));
  if (fs.existsSync(installerPath)) fs.unlinkSync(installerPath);
  const installerSources: string[] = [];
  if (label === 'NeoForge') {
    installerSources.push(installerUrl.replace('https://maven.neoforged.net/releases/', 'https://bmclapi2.bangbang93.com/maven/'));
  } else {
    const installerMirror: string | null = mirrorUrlFor(installerUrl);
    if (installerMirror) installerSources.push(installerMirror);
  }
  installerSources.push(installerUrl);
  await downloadFile(installerUrl, installerPath, `${label} 安装器`, installerSources);

  if (shouldCancelDownload) {
    if (fs.existsSync(installerPath)) fs.unlinkSync(installerPath);
    throw new Error('Download cancelled');
  }

  writeLog(`[${label}] 运行安装器`);

  const javaVersion: string = getJavaVersionForMCVersion(mcVersion);
  writeLog(`[${label}] MC ${mcVersion} 需要 Java ${javaVersion}`);

  let javaPath: string | null = null;

  const runtimeDir: string = getJavaRuntimeDir(javaVersion);
  if (fs.existsSync(runtimeDir)) {
    javaPath = findJavaExecutable(runtimeDir);
  }

  if (!javaPath) {
    const ensuredPath: string | null = await ensureJavaRuntime(javaVersion);
    if (ensuredPath) {
      javaPath = ensuredPath;
    }
  }

  if (!javaPath) {
    javaPath = findJava();
  }

  if (!javaPath) {
    fs.unlinkSync(installerPath);
    throw new Error('No Java runtime found; install Java 8 or newer');
  }

  writeLog(`[${label}] 使用 Java: ${javaPath}`);

  const installerStat = fs.statSync(installerPath);
  writeLog(`[${label}] 安装器文件大小: ${installerStat.size} bytes`);

  if (installerStat.size < 100000) {
    if (fs.existsSync(installerPath)) fs.unlinkSync(installerPath);
    throw new Error(`${label} 安装器文件过小 (${installerStat.size} bytes)，可能下载失败`);
  }

  const jarMagic: Buffer = fs.readFileSync(installerPath).slice(0, 4);
  writeLog(`[${label}] 安装器文件头: ${jarMagic.toString('hex')}`);
  if (jarMagic[0] !== 0x50 || jarMagic[1] !== 0x4B) {
    writeLog(`[${label}] 警告: 文件不是有效的 ZIP/JAR 格式`);
    const firstBytes: string = fs.readFileSync(installerPath, { encoding: 'utf8' }).slice(0, 200);
    writeLog(`[${label}] 文件内容开头: ${firstBytes}`);
  }

  const requiredJava: number = parseInt(getJavaVersionForMCVersion(mcVersion), 10) || 8;
  const actualJava: number = await javaMajorVersion(javaPath);
  writeLog(`[${label}] Java 版本: ${actualJava}，需要 ${requiredJava}`);
  if (actualJava > 0 && actualJava < requiredJava) {
    if (fs.existsSync(installerPath)) fs.unlinkSync(installerPath);
    throw new Error(`这个 ${label} 版本需要 Java ${requiredJava}，当前找到的是 Java ${actualJava}。请先在下载页安装 Java ${requiredJava} 再试`);
  }

  const profilesPath: string = path.join(GAME_DIR, 'launcher_profiles.json');
  let profilesBackup: string | null = null;
  if (fs.existsSync(profilesPath)) {
    try { profilesBackup = fs.readFileSync(profilesPath, 'utf8'); } catch {}
  } else {
    fs.writeFileSync(profilesPath, JSON.stringify({ profiles: {} }, null, 2), 'utf8');
  }

  const restoreProfiles = (): void => {
    try {
      if (profilesBackup !== null) {
        fs.writeFileSync(profilesPath, profilesBackup, 'utf8');
      } else if (fs.existsSync(profilesPath)) {
        fs.unlinkSync(profilesPath);
      }
    } catch {}
  };

  writeInstallStage('[安装]', t('ui.installing_label_downloading_libraries_may_take_a_few_minutes', { label }));
  let output: string = '';
  let success: boolean = false;

  try {
    await new Promise<void>((resolve, reject) => {
      const { spawn } = require('child_process');
      const child = spawn(javaPath!, [
        '-Djava.awt.headless=true',
        '-jar', installerPath,
        '--installClient'
      ], {
        cwd: GAME_DIR,
        windowsHide: true,
        env: { ...process.env }
      });

      const timer: any = setTimeout(() => {
        try { child.kill(); } catch {}
        reject(new Error(`${label} 安装超时（15 分钟）`));
      }, 15 * 60 * 1000);

      const watch: any = setInterval(() => {
        if (shouldCancelDownload) {
          try { child.kill(); } catch {}
        }
      }, 1000);

      const collect = (chunk: any): void => {
        const text: string = chunk.toString();
        output += text;
        if (output.length > 1024 * 1024) output = output.slice(-1024 * 1024);
        for (const line of text.split(/\r?\n/)) {
          if (line.trim()) writeLog(`[${label}] ${line}`);
        }
      };

      child.stdout.on('data', collect);
      child.stderr.on('data', collect);
      child.on('error', (err: any) => {
        clearTimeout(timer);
        clearInterval(watch);
        reject(new Error(`Java 进程启动失败: ${err.message}`));
      });
      child.on('close', (code: number | null) => {
        clearTimeout(timer);
        clearInterval(watch);
        if (shouldCancelDownload) {
          reject(new Error('Download cancelled'));
        } else if (code === 0) {
          success = true;
          resolve();
        } else {
          reject(new Error(`${label} 安装器退出码 ${code}: ${output.slice(-400) || '没有输出'}`));
        }
      });
    });
  } finally {
    restoreProfiles();
  }

  restoreProfiles();

  if (fs.existsSync(installerPath)) fs.unlinkSync(installerPath);

  if (success) {
    const newVersions: string[] = (fs.existsSync(versionsDir) ? fs.readdirSync(versionsDir) : [])
      .filter((name: string) => !preExistingVersions.has(name));
    let installed: string | undefined;
    for (const hint of versionIdHints) {
      installed = newVersions.find((name: string) => name.toLowerCase().includes(hint));
      if (installed) break;
    }
    writeLog(`[${label}] 安装完成${installed ? `: ${installed}` : ''}`);
    return installed || '';
  }

  throw new Error(`${label} 安装器执行失败: 所有参数格式都失败`);
}


export function resolveOptiFineDownloadUrl(adloadxUrl: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const https = require('https');
    const parsed: any = new (require('url').URL)(adloadxUrl);
    https.get({
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      timeout: 15000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      }
    }, (res: any) => {
      let data: string = '';
      res.on('data', (chunk: any) => { data += chunk; });
      res.on('end', () => {
        const m: RegExpMatchArray | null = data.match(/href='(downloadx\?f=[^']+)'/);
        if (m) {
          resolve(`https://optifine.net/${m[1]}`);
        } else {
          reject(new Error('Could not parse the OptiFine download link'));
        }
      });
    }).on('error', reject).on('timeout', () => reject(new Error('Parsing the download link timed out')));
  });
}


export async function installOptiFine(mcVersion: string, optifineFilename: string): Promise<string> {
  writeLog(`[OptiFine] 安装: MC ${mcVersion}, 文件 ${optifineFilename}`);

  const versionDir: string = path.join(GAME_DIR, 'versions', mcVersion);
  if (!fs.existsSync(versionDir)) {
    throw new Error(`原版版本 ${mcVersion} 不存在`);
  }

  let type: string = '';
  let patch: string = '';
  try {
    const list: any[] = await fetchOptiFineVersions(mcVersion);
    const hit: any = list.find((v: any) => v.id === optifineFilename);
    if (hit?.type && hit?.patch) {
      type = hit.type;
      patch = hit.patch;
    }
  } catch (e: any) {
    writeLog(`[OptiFine] 版本列表读取失败，改用文件名解析: ${e.message}`);
  }
  if (!type || !patch) {
    const clean: string = optifineFilename.replace(/\.jar$/i, '').replace(/^preview_/i, '');
    const parts: string[] = clean.split('_');
    const mcIndex: number = parts.findIndex((p: string) => /^\d+\.\d+/.test(p));
    const rest: string[] = mcIndex >= 0 ? parts.slice(mcIndex + 1) : parts;
    patch = rest.length ? rest[rest.length - 1] : '';
    type = rest.length > 1 ? rest.slice(0, -1).join('_') : '';
  }

  const installerPath: string = path.join(GAME_DIR, 'temp', optifineFilename);
  if (!fs.existsSync(path.dirname(installerPath))) {
    fs.mkdirSync(path.dirname(installerPath), { recursive: true });
  }

  let downloaded: boolean = false;
  if (type && patch) {
    const mirrorUrl: string = `https://bmclapi2.bangbang93.com/optifine/${encodeURIComponent(mcVersion)}/${encodeURIComponent(type)}/${encodeURIComponent(patch)}`;
    try {
      writeLog(`[OptiFine] 从 BMCLAPI 下载: ${mirrorUrl}`);
      await downloadFileHttps(mirrorUrl, installerPath);
      downloaded = true;
    } catch (e: any) {
      writeLog(`[OptiFine] BMCLAPI 下载失败: ${e.message}`);
    }
  }

  if (!downloaded) {
    const adloadxUrl: string = `https://optifine.net/adloadx?f=${encodeURIComponent(optifineFilename)}`;
    writeLog(`[OptiFine] 解析官方下载链接: ${adloadxUrl}`);
    const realUrl: string = await resolveOptiFineDownloadUrl(adloadxUrl);
    writeLog(`[OptiFine] 下载安装器: ${realUrl}`);
    await downloadFileHttps(realUrl, installerPath);
  }

  if (shouldCancelDownload) {
    if (fs.existsSync(installerPath)) fs.unlinkSync(installerPath);
    throw new Error('Download cancelled');
  }

  const fileMagic: Buffer = fs.readFileSync(installerPath).slice(0, 4);
  writeLog(`[OptiFine] 文件头: ${fileMagic.toString('hex')}`);
  if (fileMagic[0] !== 0x50 || fileMagic[1] !== 0x4B) {
    if (fs.existsSync(installerPath)) fs.unlinkSync(installerPath);
    throw new Error('The downloaded file is not a valid JAR; the mirror may be misbehaving');
  }

  const javaVersion: string = getJavaVersionForMCVersion(mcVersion);
  let javaPath: string | null = null;
  const runtimeDir: string = getJavaRuntimeDir(javaVersion);
  if (fs.existsSync(runtimeDir)) javaPath = findJavaExecutable(runtimeDir);
  if (!javaPath) {
    const ensuredPath: string | null = await ensureJavaRuntime(javaVersion);
    if (ensuredPath) javaPath = ensuredPath;
  }
  if (!javaPath) javaPath = findJava();
  if (!javaPath) {
    if (fs.existsSync(installerPath)) fs.unlinkSync(installerPath);
    throw new Error('No Java runtime found; install Java first');
  }
  writeLog(`[OptiFine] 使用 Java: ${javaPath}`);

  const srcJar: string = path.join(versionDir, `${mcVersion}.jar`);
  const clientJar: string = path.join(versionDir, 'client.jar');
  if (fs.existsSync(srcJar) && !fs.existsSync(clientJar)) {
    fs.copyFileSync(srcJar, clientJar);
  }

  const versionsDir: string = path.join(GAME_DIR, 'versions');
  const preExistingVersions: Set<string> = new Set(fs.existsSync(versionsDir) ? fs.readdirSync(versionsDir) : []);

  const homeDir: string = path.join(GAME_DIR, 'temp', `optifine-home-${Date.now()}`);
  const homeMcDir: string = path.join(homeDir, '.minecraft');
  const profilesPath: string = path.join(GAME_DIR, 'launcher_profiles.json');
  let profilesBackup: string | null = null;
  let linked: boolean = false;

  try {
    fs.mkdirSync(homeDir, { recursive: true });
    try {
      fs.symlinkSync(GAME_DIR, homeMcDir, IS_WINDOWS ? 'junction' : 'dir');
      linked = true;
    } catch (e: any) {
      writeLog(`[OptiFine] 无法创建目录链接，改用临时复制: ${e.message}`);
    }

    if (fs.existsSync(profilesPath)) {
      try { profilesBackup = fs.readFileSync(profilesPath, 'utf8'); } catch {}
    } else {
      fs.writeFileSync(profilesPath, JSON.stringify({ profiles: {} }, null, 2), 'utf8');
    }

    const { execFile } = require('child_process');
    await new Promise<void>((resolve, reject) => {
      const child = execFile(javaPath!, [
        '-Duser.home=' + homeDir,
        '-Djava.awt.headless=true',
        '-cp', installerPath,
        'optifine.Installer'
      ], {
        cwd: homeDir,
        timeout: 180000,
        windowsHide: true,
        maxBuffer: 10 * 1024 * 1024,
        env: { ...process.env, ...(IS_WINDOWS ? { APPDATA: homeDir } : { HOME: homeDir }) }
      }, (error: any, stdout: string, stderr: string) => {
        if (stdout) writeLog(`[OptiFine] stdout: ${stdout}`);
        if (stderr) writeLog(`[OptiFine] stderr: ${stderr}`);
        if (error) {
          reject(new Error(`OptiFine 安装器执行失败: ${stderr || stdout || error.message}`));
        } else {
          writeLog(`[OptiFine] 安装器执行成功`);
          resolve();
        }
      });
      child.on('error', (err: any) => reject(new Error(`Java 进程启动失败: ${err.message}`)));
    });
  } finally {
    if (profilesBackup !== null) {
      try { fs.writeFileSync(profilesPath, profilesBackup, 'utf8'); } catch {}
    } else if (fs.existsSync(profilesPath)) {
      try { fs.unlinkSync(profilesPath); } catch {}
    }
    if (linked) {
      try { fs.unlinkSync(homeMcDir); } catch {
        try { fs.rmdirSync(homeMcDir); } catch {}
      }
    }
    try { fs.rmSync(homeDir, { recursive: true, force: true }); } catch {}
    if (fs.existsSync(installerPath)) {
      try { fs.unlinkSync(installerPath); } catch {}
    }
  }

  const newVersions: string[] = (fs.existsSync(versionsDir) ? fs.readdirSync(versionsDir) : [])
    .filter((name: string) => !preExistingVersions.has(name));
  const installed: string | undefined = newVersions.find((name: string) => name.toLowerCase().includes('optifine')) || newVersions[0];
  if (installed) {
    writeLog(`[OptiFine] 安装完成: ${installed}`);
    return installed;
  }

  const fallbackId: string = `${mcVersion}-OptiFine_${type}${patch ? `_${patch}` : ''}`.replace(/_+$/, '');
  writeLog(`[OptiFine] 安装完成(fallback): ${fallbackId}`);
  return fallbackId;
}


export function findJava(): string | null {
  for (const javaPath of listSystemJavaCandidates()) {
    try {
      if (fs.existsSync(javaPath) && fs.statSync(javaPath).isFile()) {
        writeLog(`[Forge] 找到 Java: ${javaPath}`);
        return javaPath;
      }
    } catch {}
  }
  return null;
}

