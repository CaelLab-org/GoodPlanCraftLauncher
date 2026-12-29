/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

import { CHANNELS } from './ipc-channels';

// __IMPORTS_BEGIN__
import { app, dialog, ipcMain } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { APP_VERSION, BASE_DIR, CONFIG_DIR, GAME_DIR, LOG_DIR, LOG_FILE, cleanupExpiredLogs, getAllGameDirs, initGameDirFromSettings, initLanguage, initPaths, loadSettings, setBaseDir, writeLog } from './config';
import { parseIni } from './shared';
import { getLocale, getSystemLocale, t } from './i18n';
import { startAutoMemoryManager } from './memory';
import { createGPCLShortcut, createWindow, mainWindow, openExternalSafe } from './shell';
import { initUpdateState, installPendingUpdateOnRestart } from './update';
import { isDeveloperMode, setIsDeveloperMode } from './state';
import { initStats } from './stats';

import './auth';
import './download';
import './external-auth';
import './game';
import './instance';
import './java';
import './modloader';
import './modpack';
import './mods';
import './player';
// __IMPORTS_END__

process.stdout.setDefaultEncoding('utf8');
process.stderr.setDefaultEncoding('utf8');

app.commandLine.appendSwitch('js-flags', '--compile-hints-always');
app.commandLine.appendSwitch('disk-cache-size', '134217728');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// 校园网 / 公司网的代理认证：Electron 默认直接取消，用户只会看到“下载失败”，
// 至少要说清楚是网络在要账号，而不是启动器坏了。
const authWarnedHosts: Set<string> = new Set();
app.on('login', (_event: any, _webContents: any, _details: any, authInfo: any) => {
  const host: string = String(authInfo?.host || 'unknown');
  writeLog(`[网络] ${authInfo?.isProxy ? '代理' : '服务器'}要求身份验证: ${host}`);
  if (authWarnedHosts.has(host)) return;
  authWarnedHosts.add(host);
  try {
    void dialog.showMessageBox({
      type: 'warning',
      title: 'GPCL',
      message: t('ui.network_requires_sign_in'),
      detail: host
    });
  } catch (e: any) {
    writeLog(`[网络] 提示身份验证失败: ${e.message}`);
  }
});

app.on('web-contents-created', (event: any, contents: any) => {
  try {
    contents.on('context-menu', (e: any) => {
      if (!isDeveloperMode) e.preventDefault();
    });
    contents.on('before-input-event', (event: any, input: any) => {
      if (isDeveloperMode) return;
      const key = input.key && input.key.toLowerCase();
      const ctrlOrCmd = input.control || input.meta;
      if ((ctrlOrCmd && key === 'r') || input.key === 'F5') event.preventDefault();
      if ((input.control && input.shift && key === 'i') || input.key === 'F12' || (input.meta && input.alt && key === 'i')) event.preventDefault();
    });

    contents.setWindowOpenHandler((details: any) => {
      openExternalSafe(details.url);
      return { action: 'deny' };
    });
  } catch (e) {}
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  const isTesting = process.argv.includes('--squirrel-install') || 
                    process.argv.includes('--squirrel-obsolete') ||
                    process.argv.includes('--squirrel-updated') ||
                    process.argv.includes('--testing');
  
  if (isTesting) {
    console.log('[启动] 检测到构建测试模式，跳过窗口创建');
    app.quit();
    return;
  }

setBaseDir(app.getPath('userData'));

  let preventMultipleLaunch = true;
  try {
    const configPath = path.join(BASE_DIR, 'gpcl', 'config', 'setting.ini');
    if (fs.existsSync(configPath)) {
      const content = fs.readFileSync(configPath, 'utf8');
      const parsed = parseIni(content);
      if (parsed.advanced) {
        if (parsed.advanced.preventMultipleLaunch === false || parsed.advanced.preventmultiplelaunch === false) {
          preventMultipleLaunch = false;
        }
      }
    }
  } catch (e) {}

  if (preventMultipleLaunch) {
    const gotLock = app.requestSingleInstanceLock();
    if (!gotLock) {
      writeLog('检测到已有实例运行，退出');
      app.quit();
      return;
    }
  }

  initPaths();
  initLanguage();
  initGameDirFromSettings();
  initStats();
  initUpdateState();
  cleanupExpiredLogs();
  
  try {
    const devConfigPath = path.join(BASE_DIR, 'gpcl', 'config', 'setting.ini');
    if (fs.existsSync(devConfigPath)) {
      const devContent = fs.readFileSync(devConfigPath, 'utf8');
      const devParsed = parseIni(devContent);
      if (devParsed.advanced && devParsed.advanced.developerMode === true) {
setIsDeveloperMode(true);
        writeLog('[开发者模式] 启动时已启用');
      }
    }
  } catch (e) {}
  
  createGPCLShortcut();
  
  writeLog(`GPCL v${APP_VERSION} 启动`);
  writeLog(`[环境] ${os.type()} ${os.release()} (${process.arch})`);
  writeLog(`[环境] Electron ${process.versions.electron} · Chrome ${process.versions.chrome} · Node ${process.versions.node}`);
  writeLog(`[环境] 内存 ${Math.round(os.freemem() / 1048576)} MB 可用 / ${Math.round(os.totalmem() / 1048576)} MB 总计 · ${os.cpus().length} 核`);
  writeLog(`[路径] 用户数据: ${BASE_DIR}`);
  writeLog(`[路径] 游戏目录: ${getAllGameDirs().join('; ') || GAME_DIR}`);
  writeLog(`[路径] 配置: ${CONFIG_DIR} · 日志: ${LOG_DIR}`);
  try {
    const startupSettings = loadSettings();
    writeLog(`[设置] 语言 ${getLocale()}（系统 ${getSystemLocale()}）· 主题 ${startupSettings.appearance?.theme || 'light'} · 风格 ${startupSettings.appearance?.style || 'advanced'} · 缩放 ${startupSettings.appearance?.scale || '100'}%`);
  } catch {}
  console.log('日志文件路径:', LOG_FILE);
  try {
    createWindow();
    writeLog('[窗口] 主窗口已创建');
  } catch (e: any) {
    writeLog(`[致命错误] 创建窗口失败: ${e.message}`);
    console.error('创建窗口失败:', e);
  }

  startAutoMemoryManager();
});

app.on('window-all-closed', () => app.quit());

ipcMain.handle(CHANNELS.getAppVersion, () => APP_VERSION || app.getVersion() || '1.0.0');

ipcMain.handle(CHANNELS.getGameDir, () => {
  return GAME_DIR;
});

ipcMain.handle(CHANNELS.restartApp, () => {
  writeLog('[重启] 正在重启应用...');
  if (installPendingUpdateOnRestart()) {
    app.quit();
    return;
  }
  app.relaunch();
  app.exit();
});

ipcMain.handle(CHANNELS.setDeveloperMode, (_: any, enabled: boolean) => {
setIsDeveloperMode(!!enabled);
  writeLog('[开发者模式] ' + (isDeveloperMode ? '已启用' : '已禁用'));
  return { success: true };
});

