/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

import { CHANNELS } from './ipc-channels';

// __IMPORTS_BEGIN__
import { ipcMain, safeStorage } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

import { requestJson } from './auth';
import { BASE_DIR, CACHE_DIR, writeLog } from './config';
import { downloadFile } from './download';
import { t } from './i18n';
// __IMPORTS_END__

interface StoredExternalAuth {
  apiRoot: string;
  loginName: string;
  password?: string;
  uuid: string;
  username: string;
  accessToken: string;
  clientToken: string;
}

const AUTH_ARTIFACT_URL: string = 'https://authlib-injector.yushi.moe/artifact/latest.json';
const AUTH_ARTIFACT_MIRROR: string = 'https://bmclapi2.bangbang93.com/mirrors/authlib-injector/artifact/latest.json';

function externalStorePath(): string {
  return path.join(BASE_DIR, 'gpcl', 'users', 'external.json');
}

function sanitizeExternalAccount(input: any): StoredExternalAuth | null {
  if (!input || typeof input !== 'object') return null;
  const apiRoot: string = String(input.apiRoot || '').trim().replace(/\/+$/, '');
  const uuid: string = String(input.uuid || '');
  const username: string = String(input.username || '');
  const accessToken: string = String(input.accessToken || '');
  if (!apiRoot || !uuid || !username || !accessToken) return null;
  return {
    apiRoot,
    loginName: String(input.loginName || username),
    password: input.password ? String(input.password) : undefined,
    uuid,
    username,
    accessToken,
    clientToken: String(input.clientToken || '')
  };
}

function readExternalAccount(): StoredExternalAuth | null {
  try {
    const file: string = externalStorePath();
    if (!fs.existsSync(file)) return null;
    const payload: any = JSON.parse(fs.readFileSync(file, 'utf8'));
    let text: string = '';
    if (payload?.encrypted === true) {
      if (!safeStorage.isEncryptionAvailable()) return null;
      text = safeStorage.decryptString(Buffer.from(String(payload.data || ''), 'base64'));
    } else {
      text = String(payload?.data || '');
    }
    return sanitizeExternalAccount(JSON.parse(text));
  } catch (e: any) {
    writeLog(`[外置登录] 读取登录信息失败: ${e.message}`);
    return null;
  }
}

function writeExternalAccount(account: StoredExternalAuth): void {
  try {
    const file: string = externalStorePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const toStore: StoredExternalAuth = { ...account };
    if (!safeStorage.isEncryptionAvailable()) delete toStore.password;
    const text: string = JSON.stringify(toStore);
    const payload: any = safeStorage.isEncryptionAvailable()
      ? { version: 1, encrypted: true, data: safeStorage.encryptString(text).toString('base64') }
      : { version: 1, encrypted: false, data: text };
    fs.writeFileSync(file, JSON.stringify(payload), 'utf8');
  } catch (e: any) {
    writeLog(`[外置登录] 保存登录信息失败: ${e.message}`);
  }
}

function clearExternalAccount(): void {
  try {
    const file: string = externalStorePath();
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch (e: any) {
    writeLog(`[外置登录] 清除登录信息失败: ${e.message}`);
  }
}

function publicExternalAccount(account: StoredExternalAuth): any {
  return {
    apiRoot: account.apiRoot,
    uuid: account.uuid,
    username: account.username,
    accessToken: account.accessToken,
    loginName: account.loginName
  };
}

function generateClientToken(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return crypto.randomBytes(16).toString('hex');
  }
}

function normalizeApiRoot(raw: string): string {
  const text: string = String(raw || '').trim();
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error(t('ui.external_api_root_invalid'));
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(t('ui.external_api_root_invalid'));
  }
  return url.toString().replace(/\/+$/, '');
}

function formatUuid(raw: string): string {
  const hex: string = String(raw || '').replace(/[^0-9a-f]/gi, '').toLowerCase();
  if (hex.length === 32) {
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return String(raw || '');
}

async function yggdrasilRequest(apiRoot: string, endpoint: string, body: any): Promise<{ status: number; json: any; raw: string }> {
  return requestJson(`${apiRoot}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    body: JSON.stringify(body),
    timeout: 20000
  });
}

function yggdrasilError(result: any): string {
  const json: any = result?.json;
  if (json && typeof json === 'object') {
    const message: string = String(json.errorMessage || json.message || json.error || '');
    if (message) return message;
  }
  return `HTTP ${result?.status || '?'}`;
}

async function authenticateExternal(apiRoot: string, loginName: string, password: string, clientToken: string): Promise<StoredExternalAuth> {
  const result = await yggdrasilRequest(apiRoot, '/authserver/authenticate', {
    agent: { name: 'Minecraft', version: 1 },
    username: loginName,
    password,
    requestUser: true,
    clientToken
  });
  if (result.status < 200 || result.status >= 300) {
    throw new Error(yggdrasilError(result));
  }
  const data: any = result.json || {};
  const profile: any = data.selectedProfile || (Array.isArray(data.availableProfiles) ? data.availableProfiles[0] : null);
  if (!data.accessToken || !profile?.id || !profile?.name) {
    throw new Error(t('ui.external_login_bad_response'));
  }
  return {
    apiRoot,
    loginName,
    password,
    uuid: formatUuid(String(profile.id)),
    username: String(profile.name),
    accessToken: String(data.accessToken),
    clientToken: String(data.clientToken || clientToken)
  };
}

ipcMain.handle(CHANNELS.startExternalAuth, async (_, options: any) => {
  try {
    const apiRoot: string = normalizeApiRoot(String(options?.apiRoot || ''));
    const loginName: string = String(options?.username || '').trim();
    const password: string = String(options?.password || '');
    if (!loginName || !password) {
      return { status: 'error', code: 'missing_fields', message: t('ui.external_login_missing') };
    }
    const account: StoredExternalAuth = await authenticateExternal(apiRoot, loginName, password, generateClientToken());
    writeExternalAccount(account);
    writeLog(`[外置登录] 已登录 ${account.username}（${apiRoot}）`);
    void ensureAuthlibInjector().catch((error: any) => writeLog(`[外置登录] 预下载 authlib-injector 失败: ${error?.message || error}`));
    return { status: 'success', account: publicExternalAccount(account) };
  } catch (e: any) {
    writeLog(`[外置登录] 登录失败: ${e?.message || e}`);
    return { status: 'error', message: e?.message || String(e) };
  }
});

ipcMain.handle(CHANNELS.getExternalAuth, () => {
  const account: StoredExternalAuth | null = readExternalAccount();
  return account ? { status: 'success', account: publicExternalAccount(account) } : { status: 'not_signed_in' };
});

ipcMain.handle(CHANNELS.logoutExternalAuth, () => {
  clearExternalAccount();
  return { success: true };
});

ipcMain.handle(CHANNELS.refreshExternalAuth, async () => {
  const account: StoredExternalAuth | null = readExternalAccount();
  if (!account) return { status: 'not_signed_in' };
  try {
    const clientToken: string = account.clientToken || generateClientToken();
    const result = await yggdrasilRequest(account.apiRoot, '/authserver/refresh', {
      accessToken: account.accessToken,
      clientToken,
      requestUser: true
    });
    if (result.status >= 200 && result.status < 300 && result.json?.accessToken) {
      account.accessToken = String(result.json.accessToken);
      if (result.json.clientToken) account.clientToken = String(result.json.clientToken);
      const profile: any = result.json.selectedProfile;
      if (profile?.name) account.username = String(profile.name);
      if (profile?.id) account.uuid = formatUuid(String(profile.id));
      writeExternalAccount(account);
      return { status: 'success', account: publicExternalAccount(account) };
    }
    writeLog(`[外置登录] 刷新登录失败: ${yggdrasilError(result)}`);
    if (account.password) {
      try {
        const fresh: StoredExternalAuth = await authenticateExternal(account.apiRoot, account.loginName, account.password, clientToken);
        writeExternalAccount(fresh);
        return { status: 'success', account: publicExternalAccount(fresh) };
      } catch (reauthError: any) {
        writeLog(`[外置登录] 重新登录失败: ${reauthError?.message || reauthError}`);
      }
    }
    return { status: 'error', code: 'relogin_required', message: t('ui.external_token_expired') };
  } catch (e: any) {
    return { status: 'error', code: 'network', message: e?.message || String(e) };
  }
});

function sha256OfFile(filePath: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const hash: any = crypto.createHash('sha256');
    const stream: fs.ReadStream = fs.createReadStream(filePath);
    stream.on('data', (chunk: any) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', (error: any) => reject(error));
  });
}

let injectorPromise: Promise<string> | null = null;

export function ensureAuthlibInjector(): Promise<string> {
  if (!injectorPromise) {
    injectorPromise = ensureAuthlibInjectorInternal().finally(() => { injectorPromise = null; });
  }
  return injectorPromise;
}

async function ensureAuthlibInjectorInternal(): Promise<string> {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const jarPath: string = path.join(CACHE_DIR, 'authlib-injector.jar');
  const metaPath: string = path.join(CACHE_DIR, 'authlib-injector.json');

  let info: any = null;
  let lastError: string = '';
  for (const url of [AUTH_ARTIFACT_MIRROR, AUTH_ARTIFACT_URL]) {
    try {
      const response: any = await requestJson(url, { timeout: 15000 });
      if (response.status >= 200 && response.status < 300 && response.json?.download_url) {
        info = response.json;
        break;
      }
      lastError = `HTTP ${response.status}`;
    } catch (e: any) {
      lastError = e?.message || String(e);
    }
  }
  if (!info) {
    if (fs.existsSync(jarPath)) {
      writeLog(`[外置登录] 获取 authlib-injector 信息失败，使用本地缓存: ${lastError}`);
      return jarPath;
    }
    throw new Error(t('ui.authlib_injector_download_failed', { error: lastError || 'metadata' }));
  }

  const build: string = String(info.build_number || info.version || '');
  const expectedSha256: string = String(info.checksums?.sha256 || '').toLowerCase();
  let cachedBuild: string = '';
  try {
    cachedBuild = String(JSON.parse(fs.readFileSync(metaPath, 'utf8')).build_number || '');
  } catch {}
  if (fs.existsSync(jarPath) && cachedBuild && cachedBuild === build) return jarPath;
  if (fs.existsSync(jarPath) && expectedSha256) {
    const actual: string = await sha256OfFile(jarPath).catch((): string => '');
    if (actual === expectedSha256) {
      try {
        fs.writeFileSync(metaPath, JSON.stringify({ build_number: build, version: String(info.version || '') }), 'utf8');
      } catch {}
      return jarPath;
    }
  }

  const official: string = String(info.download_url || '').replace('bmclapi2.bangbang93.com/mirrors/authlib-injector', 'authlib-injector.yushi.moe');
  const mirror: string = official.replace('authlib-injector.yushi.moe', 'bmclapi2.bangbang93.com/mirrors/authlib-injector');
  const sources: string[] = Array.from(new Set([mirror, official].filter(Boolean)));
  let downloadError: string = '';
  for (const source of sources) {
    try {
      try { if (fs.existsSync(jarPath)) fs.unlinkSync(jarPath); } catch {}
      await downloadFile(source, jarPath, 'authlib-injector', [source]);
      if (expectedSha256) {
        const actual: string = await sha256OfFile(jarPath);
        if (actual !== expectedSha256) throw new Error('sha256 mismatch');
      }
      try {
        fs.writeFileSync(metaPath, JSON.stringify({ build_number: build, version: String(info.version || '') }), 'utf8');
      } catch {}
      writeLog(`[外置登录] authlib-injector 已就绪: ${info.version || build}`);
      return jarPath;
    } catch (e: any) {
      downloadError = e?.message || String(e);
      try { if (fs.existsSync(jarPath)) fs.unlinkSync(jarPath); } catch {}
    }
  }
  throw new Error(t('ui.authlib_injector_download_failed', { error: downloadError }));
}

export async function getAuthlibMetadataBase64(apiRoot: string): Promise<string> {
  try {
    const response: any = await requestJson(apiRoot, { timeout: 15000 });
    if (response.status >= 200 && response.status < 300 && response.raw) {
      return Buffer.from(response.raw, 'utf8').toString('base64');
    }
    writeLog(`[外置登录] 获取验证服务器元数据失败: HTTP ${response.status}`);
  } catch (e: any) {
    writeLog(`[外置登录] 获取验证服务器元数据失败: ${e?.message || e}`);
  }
  return '';
}
