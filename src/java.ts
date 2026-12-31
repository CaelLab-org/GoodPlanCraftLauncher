/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

import { CHANNELS } from './ipc-channels';


// __IMPORTS_BEGIN__
import { BrowserWindow, ipcMain } from 'electron';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { CACHE_DIR, GAME_DIR, loadSettings, writeLog } from './config';
import { beginProgressSession, downloadFile, fetchText, finishProgressSession, resetProgressSession } from './download';
import { t } from './i18n';
import { ADOPTIUM_ARCH, ADOPTIUM_OS, IS_WINDOWS, JAVA_BIN_NAME, JAVA_UI_BIN_NAME } from './platform';
import { versionMcVersion } from './shared';
import { mainWindow } from './shell';
import { completedDownloadFiles, isJavaDownloading, javaDownloadResolve, setCurrentDownloadPath, setCurrentDownloadType, setCurrentDownloadVersion, setIsJavaDownloading, setJavaDownloadReject, setJavaDownloadResolve, setShouldCancelDownload, shouldCancelDownload, totalDownloadFiles } from './state';
// __IMPORTS_END__

export const JAVA_RUNTIME_MAP: Record<string, string> = {
  "8": "jre-legacy", "16": "java-runtime-beta", "17": "java-runtime-gamma",
  "21": "java-runtime-delta", "25": "java-runtime-epsilon"
};


export const JAVA_VERSIONS_AVAILABLE: string[] = ["8", "17", "21", "25"];


export function getJavaRuntimeDir(javaVersion: string): string {
  const runtimeName = JAVA_RUNTIME_MAP[javaVersion] || `jre${javaVersion}`;
  return path.join(GAME_DIR, 'runtime', runtimeName);
}

// 旧版本把运行时装在系统 .minecraft 下：仅用于识别已有安装，新下载一律进游戏目录
function getLegacyJavaRuntimeDir(javaVersion: string): string {
  const runtimeName = JAVA_RUNTIME_MAP[javaVersion] || `jre${javaVersion}`;
  const minecraftHome: string = IS_WINDOWS
    ? path.join(os.homedir(), 'AppData', 'Roaming', '.minecraft')
    : path.join(os.homedir(), '.minecraft');
  return path.join(minecraftHome, 'runtime', runtimeName);
}


export function findJavaExecutable(runtimeDir: string): string | null {
  const javaPath = path.join(runtimeDir, 'bin', JAVA_BIN_NAME);
  if (fs.existsSync(javaPath)) {
    try {
      fs.accessSync(javaPath, fs.constants.R_OK);
      return javaPath;
    } catch (e) { return null; }
  }
  return findJavaExecutableInDir(runtimeDir);
}


const javaMajorCache: Map<string, number | null> = new Map();


export function detectJavaMajorVersion(javaPath: string): number | null {
  if (javaMajorCache.has(javaPath)) return javaMajorCache.get(javaPath)!;
  let major: number | null = null;
  try {
    const result: any = spawnSync(javaPath, ['-version'], { encoding: 'utf8', timeout: 5000, windowsHide: true });
    const output: string = `${result.stderr || ''}\n${result.stdout || ''}`;
    const match: RegExpMatchArray | null = output.match(/version "(\d+)(?:\.(\d+))?/);
    if (match) {
      const first: number = parseInt(match[1], 10);
      major = first === 1 ? parseInt(match[2] || '0', 10) : first;
    }
  } catch {}
  javaMajorCache.set(javaPath, major);
  return major;
}


// 系统里已安装的 Java：JAVA_HOME、常见 JDK 目录、PATH（Linux 用户通常只有这一份）
export function listSystemJavaCandidates(): string[] {
  const candidates: string[] = [];
  const seenReal: Set<string> = new Set();

  const push = (candidate: string | null): void => {
    if (!candidate) return;
    const normalized: string = path.normalize(candidate);
    if (candidates.includes(normalized)) return;
    if (IS_WINDOWS && /[\\/]WindowsApps[\\/]/i.test(normalized)) return;
    try {
      const real: string = fs.realpathSync(normalized);
      if (seenReal.has(real)) return;
      seenReal.add(real);
    } catch {}
    candidates.push(normalized);
  };

  if (process.env.JAVA_HOME) push(path.join(process.env.JAVA_HOME, 'bin', JAVA_BIN_NAME));

  const scan = (dir: string): void => {
    try {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir)) push(path.join(dir, entry, 'bin', JAVA_BIN_NAME));
    } catch {}
  };

  if (IS_WINDOWS) {
    for (const root of [process.env.ProgramFiles || 'C:\\Program Files', process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)']) {
      for (const vendor of ['Java', 'Eclipse Adoptium', 'Amazon Corretto', 'Microsoft', 'Zulu']) {
        scan(path.join(root, vendor));
      }
    }
  } else {
    push('/usr/bin/java');
    push('/usr/local/bin/java');
    push('/opt/java/openjdk/bin/java');
    push('/usr/lib/jvm/default-java/bin/java');
    scan('/usr/lib/jvm');
    scan(path.join(os.homedir(), '.jdks'));
    scan(path.join(os.homedir(), '.sdkman/candidates/java'));
  }

  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    if (dir) push(path.join(dir, JAVA_BIN_NAME));
  }

  return candidates;
}


export function findSystemJava(requiredVersion: string | number): string | null {
  const required: number = parseInt(String(requiredVersion), 10);
  if (!required || Number.isNaN(required)) return null;
  for (const candidate of listSystemJavaCandidates()) {
    try {
      if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) continue;
    } catch { continue; }
    if (detectJavaMajorVersion(candidate) === required) return candidate;
  }
  return null;
}


export async function checkJavaInstalled(javaVersion: string): Promise<{ installed: boolean; javaPath: string | null }> {
  for (const runtimeDir of [getJavaRuntimeDir(javaVersion), getLegacyJavaRuntimeDir(javaVersion)]) {
    if (!fs.existsSync(runtimeDir)) continue;
    const exe = findJavaExecutable(runtimeDir);
    if (exe) return { installed: true, javaPath: exe };
  }
  const systemJava: string | null = findSystemJava(javaVersion);
  if (systemJava) return { installed: true, javaPath: systemJava };
  return { installed: false, javaPath: null };
}


export function getJavaVersionForMCVersion(versionId: string): string {
  const parts = versionId.split('.');
  let major = parseInt(parts[0], 10);
  let minor = parseInt(parts[1], 10);
  if (isNaN(major)) major = 1;
  if (isNaN(minor)) {
    if (major >= 26) return '25';
    if (major >= 21) return '21';
    return '17';
  }
  if (major === 1) {
    if (minor < 17) return '8';
    if (minor === 17) return '16';
    if (minor < 20) return '17';
    if (minor === 20) {
      // 1.20.5 起官方要求 Java 21，1.20 ~ 1.20.4 仍是 17
      const patch = parseInt(parts[2], 10);
      return !isNaN(patch) && patch >= 5 ? '21' : '17';
    }
    return '21';
  }
  if (major >= 26) return '25';
  if (major >= 21) return '21';
  return '17';
}


// 加载器的版本 id 不是游戏版本（fabric-loader-0.20.1-26.1.2、neoforge-21.1.193），
// 直接按 id 的第一个数字段解析会选错 Java（26.x 的 Fabric 会被当成 1.20 → Java 17）。
// 优先用自包含版本的 gpclMcVersion / inheritsFrom 指向的原版版本号，取不到再退回 id。
function extractMinecraftVersionId(versionId: string): string | null {
  const matches = String(versionId || '').matchAll(/(\d+)\.(\d+)(?:\.(\d+))?/g);
  for (const match of matches) {
    const major: number = parseInt(match[1], 10);
    if (major === 1 || major >= 20) return match[0];
  }
  return null;
}


export function getJavaVersionFromVersionData(versionData: any): string {
  if (versionData?.javaVersion?.majorVersion) return String(versionData.javaVersion.majorVersion);
  if (versionData?.javaVersion?.component) {
    const m = versionData.javaVersion.component.match(/\d+/);
    if (m) return m[0];
  }
  const parentVersion: string = versionMcVersion(versionData, '').trim();
  if (parentVersion) {
    const parentMcVersion: string | null = extractMinecraftVersionId(parentVersion);
    if (parentMcVersion) return getJavaVersionForMCVersion(parentMcVersion);
  }
  const ownId: string = String(versionData?.id || '');
  const ownMcVersion: string | null = extractMinecraftVersionId(ownId);
  return getJavaVersionForMCVersion(ownMcVersion || ownId);
}


export async function ensureJavaRuntime(version: string): Promise<string | null> {
  const javaVersion = typeof version === 'string' ? version : String(version);
  writeLog(`[Java] 查找 Java ${javaVersion} 运行时: ${getJavaRuntimeDir(javaVersion)}`);
  for (const runtimeDir of [getJavaRuntimeDir(javaVersion), getLegacyJavaRuntimeDir(javaVersion)]) {
    if (!fs.existsSync(runtimeDir)) continue;
    const exe = findJavaExecutable(runtimeDir);
    if (exe) { writeLog(`[Java] 找到 Java ${javaVersion}: ${exe}`); return exe; }
  }
  const systemJava: string | null = findSystemJava(javaVersion);
  if (systemJava) {
    writeLog(`[Java] 使用系统已安装的 Java ${javaVersion}: ${systemJava}`);
    return systemJava;
  }
  writeLog(`[Java] 未找到 Java ${javaVersion} 运行时`);
  return null;
}


export async function ensureJavaRuntimeWithInstall(version: string, mainWindow: BrowserWindow): Promise<any> {
  const javaVersion = typeof version === 'string' ? version : String(version);
  const installed = await checkJavaInstalled(javaVersion);
  if (installed.installed && installed.javaPath) {
    writeLog(`[Java] Java ${javaVersion} 已安装: ${installed.javaPath}`);
    return { success: true, javaPath: installed.javaPath };
  }
  writeLog(`[Java] Java ${javaVersion} 未安装，开始下载流程`);
  return null;
}


ipcMain.handle(CHANNELS.uninstallJava, async (_: any, javaVersion: string) => {
  try {
    const runtimeDirs: string[] = [getJavaRuntimeDir(javaVersion), getLegacyJavaRuntimeDir(javaVersion)];
    writeLog(`[Java] 开始卸载 Java ${javaVersion}，目录: ${runtimeDirs.join(' / ')}`);
    const existing: string[] = runtimeDirs.filter((dir) => fs.existsSync(dir));
    if (existing.length === 0) {
      const systemJava: string | null = findSystemJava(javaVersion);
      if (systemJava) {
        writeLog(`[Java] Java ${javaVersion} 是系统安装的，不能由启动器卸载: ${systemJava}`);
        return { success: false, error: t('ui.system_java_cannot_be_uninstalled') };
      }
      return { success: false, error: t('ui.java_version_is_not_installed', { version: javaVersion }) };
    }
    for (const runtimeDir of existing) {
      fs.rmSync(runtimeDir, { recursive: true, force: true });
      writeLog(`[Java] Java ${javaVersion} 已卸载，目录已删除: ${runtimeDir}`);
    }
    if (mainWindow) mainWindow.webContents.send(CHANNELS.javaUninstalled, { javaVersion });
    return { success: true };
  } catch (e: any) { writeLog(`[Java] 卸载 Java ${javaVersion} 失败: ${e.message}`); return { success: false, error: e.message }; }
});


export async function fetchJavaDownloadUrlFromAPI(javaVersion: string): Promise<string | null> {
  try {
    writeLog(`[Java] 通过 Adoptium API 获取 Java ${javaVersion} 下载地址...`);
    const apiUrl = `https://api.adoptium.net/v3/assets/latest/${javaVersion}/hotspot?image_type=jre&architecture=${ADOPTIUM_ARCH}&os=${ADOPTIUM_OS}`;
    const data = await fetchText(apiUrl);
    const json = JSON.parse(data);
    if (json && json.length > 0 && json[0].binary?.package?.link) {
      const url = json[0].binary.package.link;
      writeLog(`[Java] Adoptium API 返回 URL: ${url}`);
      return url;
    }
    writeLog(`[Java] Adoptium API 未返回有效下载链接`);
    return null;
  } catch (e: any) {
    writeLog(`[Java] Adoptium API 请求失败: ${e.message}`);
    return null;
  }
}


export const javaSourceCache: Record<string, { filename: string; origin: string }> = {};


export function javaVersionToken(filename: string): string | null {
  const m = filename.match(/hotspot_([^/\\]+?)\.(?:zip|tar\.gz|tgz)$/i);
  return m ? m[1] : null;
}

// 国内镜像站，布局一致：adoptium/<大版本>/jre/<架构>/<系统>/<文件名>

export const JAVA_MIRRORS: { id: string; name: string; build: (v: string, fn: string) => string }[] = [
  { id: 'tsinghua', name: '清华大学镜像', build: (v, fn) => `https://mirrors.tuna.tsinghua.edu.cn/Adoptium/${v}/jre/${ADOPTIUM_ARCH}/${ADOPTIUM_OS}/${fn}` },
  { id: 'nju', name: '南京大学镜像', build: (v, fn) => `https://mirror.nju.edu.cn/adoptium/${v}/jre/${ADOPTIUM_ARCH}/${ADOPTIUM_OS}/${fn}` }
];


export const JAVA_OFFICIAL_SOURCE = 'adoptium';

// 从 Adoptium API 拿当前文件名；文件名是唯一的版本真相来源，
// 不再写死具体版本号（写死的会在镜像同步后集体 404）。

// Adoptium API 在国内经常连不上：退回清华镜像的目录列表拿当前文件名
// （列表里可能有多个版本，取不含 preview/ea 的最后一个）

export async function fetchJavaFilenameFromTuna(javaVersion: string): Promise<string | null> {
  const listUrl: string = `https://mirrors.tuna.tsinghua.edu.cn/Adoptium/${javaVersion}/jre/${ADOPTIUM_ARCH}/${ADOPTIUM_OS}/`;
  try {
    writeLog(`[Java] Adoptium API 失败，尝试清华镜像目录列表: ${listUrl}`);
    const html: string = await fetchText(listUrl);
    const matches: RegExpMatchArray | null = String(html).match(/href="([^"]+\.(?:tar\.gz|tgz|zip))"/gi);
    if (!matches || matches.length === 0) return null;
    const names: string[] = matches
      .map((m: string) => m.replace(/^href="/i, '').replace(/"$/, ''))
      .filter((n: string) => !/preview|ea|nightly/i.test(n));
    const filename: string | undefined = names[names.length - 1];
    if (filename) writeLog(`[Java] 清华镜像目录列表返回: ${filename}`);
    return filename || null;
  } catch (e: any) {
    writeLog(`[Java] 清华镜像目录列表读取失败: ${e.message}`);
    return null;
  }
}


function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer: ReturnType<typeof setTimeout> = setTimeout(() => resolve(fallback), ms);
    promise
      .then((value) => { clearTimeout(timer); resolve(value); })
      .catch(() => { clearTimeout(timer); resolve(fallback); });
  });
}


export async function resolveJavaSources(javaVersion: string): Promise<{ filename: string; origin: string } | null> {
  if (javaSourceCache[javaVersion]) return javaSourceCache[javaVersion];

  // 两个查询互不依赖，并行发：镜像目录列表代表“镜像上真的有这个文件”，优先用它；
  // Adoptium API 只负责给官方源地址，镜像同步慢的时候它给的文件名在镜像上根本不存在。
  // 各给 5 秒上限：校园网里 api.adoptium.net 经常被黑洞，不能为了一个最后的兜底源干等十几秒。
  const [origin, mirrorFilename] = await Promise.all([
    withTimeout(fetchJavaDownloadUrlFromAPI(javaVersion), 5000, null),
    withTimeout(fetchJavaFilenameFromTuna(javaVersion), 5000, null)
  ]);

  const originFilename: string = origin ? decodeURIComponent(origin.split('/').pop() || '') : '';
  const filename: string = mirrorFilename || originFilename;
  if (!filename) {
    writeLog(`[Java] 未能获取 Java ${javaVersion} 的下载文件名，无可用下载源`);
    return null;
  }

  const originUrl: string = origin
    || `https://mirrors.tuna.tsinghua.edu.cn/Adoptium/${javaVersion}/jre/${ADOPTIUM_ARCH}/${ADOPTIUM_OS}/${filename}`;

  const sources: { filename: string; origin: string } = { filename, origin: originUrl };
  javaSourceCache[javaVersion] = sources;
  writeLog(`[Java] Java ${javaVersion} 文件名: ${filename}`);
  return sources;
}

// 按「首选源 → 其余国内镜像 → Adoptium 官方」排出候选地址，下载时逐个尝试

export async function buildJavaSourceList(javaVersion: string, mirror: string, customUrl: string): Promise<{ id: string; name: string; url: string }[]> {
  const sources: { filename: string; origin: string } | null = await resolveJavaSources(javaVersion);
  if (!sources) return [];

  const list: { id: string; name: string; url: string }[] = [];

  if (mirror === 'custom' && customUrl) {
    const token: string | null = javaVersionToken(sources.filename);
    list.push({
      id: 'custom',
      name: '自定义镜像源',
      url: customUrl
        .replace(/\{v\}/gi, javaVersion)
        .replace(/\{version\}/gi, token || javaVersion)
    });
  }

  const preferred = JAVA_MIRRORS.find(m => m.id === mirror);
  const ordered = preferred ? [preferred, ...JAVA_MIRRORS.filter(m => m.id !== mirror)] : JAVA_MIRRORS;
  for (const m of ordered) {
    list.push({ id: m.id, name: m.name, url: m.build(javaVersion, sources.filename) });
  }

  list.push({ id: JAVA_OFFICIAL_SOURCE, name: 'Adoptium 官方', url: sources.origin });

  return list;
}


ipcMain.handle(CHANNELS.showJavaInstallDialog, async (_, options: any) => {
  try {
    const { mcVersion, recommendedJava } = options;

    const versionPriority: any = {
      [recommendedJava]: 0,
      "17": 1,
      "21": 2,
      "25": 3,
      "8": 4
    };
    
    const sortedVersions: string[] = [...JAVA_VERSIONS_AVAILABLE].sort((a: string, b: string) => {
      return (versionPriority[a] || 99) - (versionPriority[b] || 99);
    });
    
    const result = await new Promise<any>((resolve, reject) => {
setJavaDownloadResolve(resolve);
setJavaDownloadReject(reject);

      if (mainWindow) {
        mainWindow.webContents.send(CHANNELS.showJavaInstallDialog, {
          mcVersion,
          recommendedJava,
          availableVersions: sortedVersions
        });
      } else {
        reject(new Error('Window is not initialized'));
      }
    });
    
    return result;
  } catch (e: any) {
    writeLog(`Java安装对话框错误: ${e.message}`);
    return { success: false, cancelled: true };
  }
});


ipcMain.handle(CHANNELS.selectJavaVersion, async (_, data: any) => {
  const { selectedVersion, cancelled } = data;
  
  if (cancelled) {
    if (javaDownloadResolve) {
      javaDownloadResolve({ success: false, cancelled: true });
setJavaDownloadResolve(null);
setJavaDownloadReject(null);
    }
    return { success: false, cancelled: true };
  }
  
  if (selectedVersion && javaDownloadResolve) {
    javaDownloadResolve({ success: true, selectedVersion });
setJavaDownloadResolve(null);
setJavaDownloadReject(null);
    return { success: true, selectedVersion };
  }
  
  return { success: false, cancelled: true };
});


function describeJavaNetworkError(message: string): string {
  if (/ERR_PROXY_AUTH|HTTP 407/i.test(message)) {
    return t('ui.network_requires_sign_in');
  }
  if (/net::ERR_|ENOTFOUND|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|socket hang up/i.test(message)) {
    return `${t('ui.check_your_network_connection')} (${message})`;
  }
  return message;
}


// 镜像和校园网关经常回 200 加一个 HTML 拦截页，下载器本身只保证字节数对得上
function validateJavaArchive(tempFile: string, archiveIsTar: boolean): void {
  const fileSize: number = fs.statSync(tempFile).size;
  if (fileSize < 1024) {
    let hint: string = '';
    try {
      const content: string = fs.readFileSync(tempFile, 'utf8').slice(0, 200);
      if (content.includes('<html') || content.includes('<!DOCTYPE')) {
        hint = t('ui.an_html_page_was_downloaded_instead_of_a_zip_the_mirror_may_be_unavailable');
      }
    } catch (e) {}
    throw new Error(`${t('ui.java_file_too_small')} (${fileSize} bytes)${hint ? ` ${hint}` : ''}`);
  }

  const header: Buffer = Buffer.alloc(4);
  const fd: number = fs.openSync(tempFile, 'r');
  fs.readSync(fd, header, 0, 4, 0);
  fs.closeSync(fd);

  const validArchive: boolean = archiveIsTar
    ? (header[0] === 0x1f && header[1] === 0x8b)
    : header.toString('hex') === '504b0304';
  if (validArchive) return;

  let hint: string = `(${header.toString('hex')})`;
  try {
    const content: string = fs.readFileSync(tempFile, 'utf8').slice(0, 500);
    if (content.includes('<html') || content.includes('<!DOCTYPE')) {
      hint = t('ui.an_html_page_was_downloaded_instead_of_a_zip_the_mirror_may_be_unavailable');
    }
  } catch (e) {}
  throw new Error(`${t('ui.java_invalid_archive')} ${hint}`.trim());
}


function extractJavaRuntime(tempFile: string, archiveIsTar: boolean, runtimeDir: string): void {
  const parentDir: string = path.dirname(runtimeDir);
  if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true });

  // 记下解压前已有的目录：runtime 下通常还躺着别的 Java 版本，不能随便挑一个改名
  const beforeEntries: Set<string> = new Set(fs.readdirSync(parentDir));
  if (fs.existsSync(runtimeDir)) fs.rmSync(runtimeDir, { recursive: true, force: true });

  try {
    if (archiveIsTar) {
      // Linux / macOS 的 Adoptium 只发 tar.gz，用系统 tar 解压才能保留 bin/java 的可执行位
      const result: any = spawnSync('tar', ['-xzf', tempFile, '-C', parentDir], { encoding: 'utf8' });
      if (result.error) throw new Error(result.error.message);
      if (result.status !== 0) throw new Error((result.stderr || '').trim() || `tar exited with ${result.status}`);
    } else {
      const AdmZip: any = require('adm-zip');
      new AdmZip(tempFile).extractAllTo(parentDir, false);
    }
  } catch (e: any) {
    throw new Error(t('ui.java_extract_failed', { error: e.message }));
  }

  for (const entry of fs.readdirSync(parentDir)) {
    if (beforeEntries.has(entry)) continue;
    const entryPath: string = path.join(parentDir, entry);
    if (!fs.statSync(entryPath).isDirectory()) continue;
    if (!fs.existsSync(path.join(entryPath, 'bin', JAVA_BIN_NAME))) continue;
    if (entryPath !== runtimeDir) {
      if (fs.existsSync(runtimeDir)) fs.rmSync(runtimeDir, { recursive: true, force: true });
      fs.renameSync(entryPath, runtimeDir);
      writeLog(`[Java] 已重命名为: ${path.basename(runtimeDir)}`);
    }
    return;
  }

  throw new Error(t('ui.java_installation_failed_java_exe_was_not_found'));
}


async function downloadJavaRuntime(javaVersion: string, sources: { id: string; name: string; url: string }[]): Promise<string> {
  const runtimeDir: string = getJavaRuntimeDir(javaVersion);
  const tempDir: string = path.join(CACHE_DIR, 'java_temp');
  const firstUrl: string = sources[0]?.url || '';
  const archiveIsTar: boolean = /\.(tar\.gz|tgz)$/i.test((firstUrl.split('?')[0] || '').toLowerCase());
  const tempFile: string = path.join(tempDir, `java-${javaVersion}.${archiveIsTar ? 'tar.gz' : 'zip'}`);

  fs.mkdirSync(tempDir, { recursive: true });
  try { if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile); } catch {}

  setCurrentDownloadVersion(`java-${javaVersion}`);
  setCurrentDownloadType('java');
  setCurrentDownloadPath(tempFile);
  setShouldCancelDownload(false);
  setIsJavaDownloading(true);

  try {
    beginProgressSession(0, 1);
    writeLog(`[Java] 下载 Java ${javaVersion}：${sources.map((s) => `${s.name} ${s.url}`).join(' → ')}`);
    await downloadFile(firstUrl, tempFile, `Java ${javaVersion}`, sources.map((s) => s.url));

    validateJavaArchive(tempFile, archiveIsTar);

    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(CHANNELS.installStage, { message: t('ui.download_complete_extracting_and_installing') });
    }
    writeLog(`[Java] 下载完成，开始解压到 ${runtimeDir}`);
    extractJavaRuntime(tempFile, archiveIsTar, runtimeDir);

    const javaPath: string | null = findJavaExecutable(runtimeDir);
    if (!javaPath) throw new Error(t('ui.java_installation_failed_java_exe_was_not_found'));

    try { fs.unlinkSync(tempFile); } catch (e) {}
    finishProgressSession();
    writeLog(`[Java] Java ${javaVersion} 安装成功: ${javaPath}`);
    return javaPath;
  } catch (e: any) {
    resetProgressSession();
    try { if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile); } catch (e2) {}
    if (fs.existsSync(runtimeDir)) {
      try { fs.rmSync(runtimeDir, { recursive: true, force: true }); } catch (e2) {}
    }
    throw e;
  } finally {
    setIsJavaDownloading(false);
    setCurrentDownloadVersion(null);
    setCurrentDownloadType(null);
    setCurrentDownloadPath(null);
  }
}


export async function downloadAndInstallJava(javaVersion: string): Promise<any> {
  writeLog(`[Java] 开始安装 Java ${javaVersion} 运行时`);

  const installed: { installed: boolean; javaPath: string | null } = await checkJavaInstalled(javaVersion);
  if (installed.installed && installed.javaPath) {
    writeLog(`[Java] Java ${javaVersion} 已存在，无需下载: ${installed.javaPath}`);
    return { success: true, javaPath: installed.javaPath };
  }

  const settings: any = loadSettings();
  const mirror: string = String(settings?.download?.javaMirror || 'tsinghua');
  const customUrl: string = String(settings?.download?.customJavaMirror || '');

  let sources: { id: string; name: string; url: string }[] = [];
  try {
    sources = await buildJavaSourceList(javaVersion, mirror, customUrl);
  } catch (e: any) {
    writeLog(`[Java] 获取下载源列表失败: ${e.message}`);
  }
  if (sources.length === 0) {
    return { success: false, error: t('ui.java_no_download_source') };
  }
  writeLog(`[Java] 候选下载源: ${sources.map((s) => s.name).join(' → ')}`);

  try {
    const javaPath: string = await downloadJavaRuntime(javaVersion, sources);
    return { success: true, javaPath };
  } catch (e: any) {
    if (shouldCancelDownload) {
      writeLog(`[Java] 用户取消下载`);
      return { success: false, error: t('ui.download_cancelled') };
    }
    writeLog(`[Java] 所有下载源均失败: ${e.message}`);

    // API 给的是最新 build，国内镜像同步会滞后一两个版本；全部失败时
    // 改用清华目录列表里实际存在的版本再试一轮（旧几个 build 不影响 MC 运行）
    const fallbackName: string | null = await fetchJavaFilenameFromTuna(javaVersion);
    const currentName: string = decodeURIComponent(sources[0].url.split('/').pop() || '');
    if (fallbackName && fallbackName !== currentName) {
      writeLog(`[Java] 最新版在镜像上不可用，改用镜像已有版本: ${fallbackName}`);
      const fallbackUrl: string = `https://mirrors.tuna.tsinghua.edu.cn/Adoptium/${javaVersion}/jre/${ADOPTIUM_ARCH}/${ADOPTIUM_OS}/${fallbackName}`;
      try {
        const javaPath: string = await downloadJavaRuntime(javaVersion, [{ id: 'tsinghua', name: '清华大学镜像', url: fallbackUrl }]);
        return { success: true, javaPath };
      } catch (retryError: any) {
        writeLog(`[Java] 备用版本 ${fallbackName} 也失败: ${retryError.message}`);
        return { success: false, error: describeJavaNetworkError(retryError.message) };
      }
    }

    return { success: false, error: describeJavaNetworkError(e.message) };
  }
}


export function getRecommendedJavaVersion(mcVersion: string): string {

  const parts: string[] = mcVersion.split('.');
  let major: number = parseInt(parts[0], 10);
  let minor: number = parseInt(parts[1], 10);
  let patch: number = parts.length > 2 ? parseInt(parts[2], 10) : 0;

  if (isNaN(major)) major = 1;

  if (isNaN(minor)) {
    
    if (major >= 26) return '25';
    
    if (major >= 21) return '21';
    return '17';
  }

  if (major === 1) {
    if (minor < 17) return '8';
    if (minor === 17) return '17';
    if (minor <= 20) return '17';
    if (minor === 21 && patch <= 4) return '21';
    if (minor === 21 && patch > 4) return '21';
    if (minor >= 22) return '21';
    return '17';
  }

  if (major >= 26) return '25';
  
  if (major >= 21) return '21';
  return '17';
}


export function findJavaExecutableInDir(rootDir: string): string | null {
  const stack: string[] = [rootDir];
  while (stack.length > 0) {
    const current: string = stack.pop()!;
    if (!fs.existsSync(current)) continue;
    const javaw: string = path.join(current, 'bin', JAVA_UI_BIN_NAME);
    const java: string = path.join(current, 'bin', JAVA_BIN_NAME);
    if (fs.existsSync(javaw)) return javaw;
    if (fs.existsSync(java)) return java;
    try {
      const entries = fs.readdirSync(current, { withFileTypes: true });
      for (const e of entries) {
        if (e.isDirectory()) stack.push(path.join(current, e.name));
      }
    } catch (e: any) {}
  }
  return null;
}


export async function listInstalledJavaRuntimes(): Promise<{ major: string; path: string; custom?: boolean }[]> {
  const runtimes: { major: string; path: string; custom?: boolean }[] = [];
  const seen: Set<string> = new Set();
  for (const major of ['8', '16', '17', '21', '25']) {
    try {
      const result: any = await checkJavaInstalled(major);
      if (!result.installed || !result.javaPath) continue;
      const key: string = String(result.javaPath).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      runtimes.push({ major, path: result.javaPath });
    } catch {}
  }

  // 系统里其他大版本的 Java 也列出来，方便用户直接选
  for (const candidate of listSystemJavaCandidates()) {
    try {
      if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) continue;
    } catch { continue; }
    const major: number | null = detectJavaMajorVersion(candidate);
    if (!major) continue;
    const majorKey: string = String(major);
    if (runtimes.some((runtime) => runtime.major === majorKey)) continue;
    const pathKey: string = candidate.toLowerCase();
    if (seen.has(pathKey)) continue;
    seen.add(pathKey);
    runtimes.push({ major: majorKey, path: candidate });
  }

  try {
    const custom: string = String(loadSettings()?.game?.javaPath || '').trim();
    if (custom && fs.existsSync(custom)) {
      const stat: fs.Stats = fs.statSync(custom);
      const executable: string | null = stat.isDirectory() ? findJavaExecutableInDir(custom) : custom;
      if (executable) {
        const key: string = executable.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          runtimes.push({ major: 'custom', path: executable, custom: true });
        }
      }
    }
  } catch {}

  return runtimes;
}

ipcMain.handle(CHANNELS.listJavaRuntimes, async () => listInstalledJavaRuntimes());


ipcMain.handle(CHANNELS.checkJava, async (_, versionOrJavaVersion: string) => {
  try {
    
    const isMcVersion: boolean = versionOrJavaVersion && versionOrJavaVersion.match(/^\d+\.\d+/) as any;
    
    if (isMcVersion) {
      
      const versionId: string = versionOrJavaVersion;
      const jsonPath: string = path.join(GAME_DIR, 'versions', versionId, versionId + '.json');
      if (!fs.existsSync(jsonPath)) {
        return { success: false, error: 'Version is not downloaded' };
      }
      
      const versionData: any = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      const javaVersion: string = getJavaVersionFromVersionData(versionData);
      const result: any = await checkJavaInstalled(javaVersion);
      
      return {
        success: true,
        installed: result.installed,
        javaVersion: javaVersion,
        javaPath: result.javaPath
      };
    } else {
      
      const javaVersion: string = versionOrJavaVersion;
      const result: any = await checkJavaInstalled(javaVersion);
      
      return {
        success: true,
        installed: result.installed,
        javaVersion: javaVersion,
        javaPath: result.javaPath
      };
    }
  } catch (e: any) {
    writeLog(`检查Java失败：${e.message}`);
    return { success: false, error: e.message };
  }
});


ipcMain.handle(CHANNELS.installJava, async (_, javaVersion: string) => {
  try {
    writeLog(`[Java] 开始安装 Java ${javaVersion}`);
    const result: any = await downloadAndInstallJava(javaVersion);
    if (result.success) {
      writeLog(`[Java] Java ${javaVersion} 安装成功: ${result.javaPath}`);
    } else {
      writeLog(`[Java] Java ${javaVersion} 安装失败: ${result.error}`);
    }
    return result;
  } catch (e: any) {
    writeLog(`[Java] 安装Java异常: ${e.message}`);
    return { success: false, error: e.message };
  }
});

