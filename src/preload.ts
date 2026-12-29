/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

import { CHANNELS } from './ipc-channels';

import { contextBridge, ipcRenderer } from 'electron';
import type { GPCLApi } from './types';

const initialI18n: GPCLApi['initialI18n'] = ipcRenderer.sendSync(CHANNELS.getI18nInfoSync);

const gpclApi: GPCLApi = {
  initialI18n,
  getGameDir: () => ipcRenderer.invoke(CHANNELS.getGameDir),
  getGameDirs: () => ipcRenderer.invoke(CHANNELS.getGameDirs),
  addGameDir: (dir: string) => ipcRenderer.invoke(CHANNELS.addGameDir, dir),
  removeGameDir: (dir: string) => ipcRenderer.invoke(CHANNELS.removeGameDir, dir),
  scanVersions: (gameDir: string, silent?: boolean) => ipcRenderer.invoke(CHANNELS.scanVersions, gameDir, silent),
  scanVersionEntries: (gameDir?: string, silent?: boolean) => ipcRenderer.invoke(CHANNELS.scanVersionEntries, gameDir, silent),
  launch: (options) => ipcRenderer.invoke(CHANNELS.launchMinecraft, options),
  getVersionManifest: () => ipcRenderer.invoke(CHANNELS.getVersionManifest),
  downloadVersion: (versionId: string, maxConcurrent: number) => ipcRenderer.invoke(CHANNELS.downloadVersion, versionId, maxConcurrent),

  onGameLog: (callback) => {
    const listener = (_event: any, text: string) => callback(text);
    ipcRenderer.on(CHANNELS.gameLog, listener);
    return () => ipcRenderer.removeListener(CHANNELS.gameLog, listener);
  },
  onGameClosed: (callback) => {
    const listener = (_event: any, code: number) => callback(code);
    ipcRenderer.on(CHANNELS.gameClosed, listener);
    return () => ipcRenderer.removeListener(CHANNELS.gameClosed, listener);
  },
  onGameError: (callback) => {
    const listener = (_event: any, message: string) => callback(message);
    ipcRenderer.on(CHANNELS.gameError, listener);
    return () => ipcRenderer.removeListener(CHANNELS.gameError, listener);
  },
  onDownloadProgress: (callback) => {
    const listener = (_event: any, data: any) => callback(data);
    ipcRenderer.on(CHANNELS.downloadProgress, listener);
    return () => ipcRenderer.removeListener(CHANNELS.downloadProgress, listener);
  },
  onConfirmCloseWhileDownloading: (callback) => {
    const listener = () => callback();
    ipcRenderer.on(CHANNELS.confirmCloseWhileDownloading, listener);
    return () => ipcRenderer.removeListener(CHANNELS.confirmCloseWhileDownloading, listener);
  },

  getPlayerName: () => ipcRenderer.invoke(CHANNELS.getPlayerName),
  savePlayerName: (name: string) => ipcRenderer.invoke(CHANNELS.savePlayerName, name),
  getPlayerNames: () => ipcRenderer.invoke(CHANNELS.getPlayerNames),
  deletePlayerName: (name: string) => ipcRenderer.invoke(CHANNELS.deletePlayerName, name),

  getGameStatus: () => ipcRenderer.invoke(CHANNELS.getGameStatus),
  getGameLogTail: () => ipcRenderer.invoke(CHANNELS.getGameLogTail),
  openGameLog: (gameDir?: string) => ipcRenderer.invoke(CHANNELS.openGameLog, gameDir),
  stopGame: () => ipcRenderer.invoke(CHANNELS.stopGame),
  exportErrorReport: (info) => ipcRenderer.invoke(CHANNELS.exportErrorReport, info),
  analyzeCrash: (info) => ipcRenderer.invoke(CHANNELS.analyzeCrash, info),
  onGameStatus: (callback) => {
    const listener = (_event: any, status: any) => callback(status);
    ipcRenderer.on(CHANNELS.gameStatus, listener);
    return () => ipcRenderer.removeListener(CHANNELS.gameStatus, listener);
  },
  onGameCrashed: (callback) => {
    const listener = (_event: any, info: any) => callback(info);
    ipcRenderer.on(CHANNELS.gameCrashed, listener);
    return () => ipcRenderer.removeListener(CHANNELS.gameCrashed, listener);
  },
  showMessageDialog: (options) => ipcRenderer.invoke(CHANNELS.showMessageDialog, options),
  confirmCloseDownload: () => ipcRenderer.invoke(CHANNELS.confirmCloseDownload),
  cancelDownloadOnly: () => ipcRenderer.invoke(CHANNELS.cancelDownloadOnly),
  cancelClose: () => ipcRenderer.invoke(CHANNELS.cancelClose),
  checkJava: (versionId: string) => ipcRenderer.invoke(CHANNELS.checkJava, versionId),
  listJavaRuntimes: () => ipcRenderer.invoke(CHANNELS.listJavaRuntimes),

  onJavaInstallDialog: (callback) => {
    const listener = (_event: any, data: any) => callback(data);
    ipcRenderer.on(CHANNELS.showJavaInstallDialog, listener);
    return () => ipcRenderer.removeListener(CHANNELS.showJavaInstallDialog, listener);
  },
  onGameWindowCreated: (callback) => {
    const listener = (_event: any, data: any) => callback(data);
    ipcRenderer.on(CHANNELS.gameWindowCreated, listener);
    return () => ipcRenderer.removeListener(CHANNELS.gameWindowCreated, listener);
  },
  onLaunchStage: (callback) => {
    const listener = (_event: any, data: any) => callback(data);
    ipcRenderer.on(CHANNELS.launchStage, listener);
    return () => ipcRenderer.removeListener(CHANNELS.launchStage, listener);
  },
  selectJavaVersion: (data) => ipcRenderer.invoke(CHANNELS.selectJavaVersion, data),
  installJava: (javaVersion: string) => ipcRenderer.invoke(CHANNELS.installJava, javaVersion),
  uninstallJava: (javaVersion: string) => ipcRenderer.invoke(CHANNELS.uninstallJava, javaVersion),

  minimizeWindow: () => ipcRenderer.invoke(CHANNELS.windowMinimize),
  focusWindow: () => ipcRenderer.invoke(CHANNELS.windowFocus),
  closeWindow: () => ipcRenderer.invoke(CHANNELS.windowClose),
  getWindowState: () => ipcRenderer.invoke(CHANNELS.getWindowState),
  onWindowState: (callback) => {
    const listener = (_event: any, state: any) => callback(state);
    ipcRenderer.on(CHANNELS.windowState, listener);
    return () => ipcRenderer.removeListener(CHANNELS.windowState, listener);
  },
  createVersionInstance: (options) => ipcRenderer.invoke(CHANNELS.createVersionInstance, options),
  deleteVersion: (versionId: string, root?: string) => ipcRenderer.invoke(CHANNELS.deleteVersion, versionId, root),
  getVersionSettings: (versionId: string, root?: string) => ipcRenderer.invoke(CHANNELS.getVersionSettings, versionId, root),
  saveVersionSettings: (versionId: string, settings: any, root?: string) => ipcRenderer.invoke(CHANNELS.saveVersionSettings, versionId, settings, root),
  selectDirectory: () => ipcRenderer.invoke(CHANNELS.selectDirectory),
  cancelLaunch: () => ipcRenderer.invoke(CHANNELS.cancelLaunch),
  checkForUpdates: (locale?: string) => ipcRenderer.invoke(CHANNELS.checkForUpdates, locale),
  getAppVersion: () => ipcRenderer.invoke(CHANNELS.getAppVersion),
  openExternal: (url: string) => ipcRenderer.invoke(CHANNELS.openExternal, url),
  openFolder: (folderPath: string) => ipcRenderer.invoke(CHANNELS.openFolder, folderPath),

  getStats: () => ipcRenderer.invoke(CHANNELS.statsGet),
  clearStats: () => ipcRenderer.invoke(CHANNELS.statsClear),
  ackStatsNotifications: (payload) => ipcRenderer.invoke(CHANNELS.statsAck, payload),
  onStatsChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on(CHANNELS.statsChanged, listener);
    return () => ipcRenderer.removeListener(CHANNELS.statsChanged, listener);
  },
  getSettings: () => ipcRenderer.invoke(CHANNELS.getSettings),
  saveSettings: (settings) => ipcRenderer.invoke(CHANNELS.saveSettings, settings),
  resetSettings: () => ipcRenderer.invoke(CHANNELS.resetSettings),
  setLanguage: (code: string) => ipcRenderer.invoke(CHANNELS.setLanguage, code),
  getI18nInfo: () => ipcRenderer.invoke(CHANNELS.getI18nInfo),
  completeWelcome: () => ipcRenderer.invoke(CHANNELS.completeWelcome),
  getAvatar: () => ipcRenderer.invoke(CHANNELS.getAvatar),
  chooseAvatar: () => ipcRenderer.invoke(CHANNELS.chooseAvatar),
  resetAvatar: () => ipcRenderer.invoke(CHANNELS.resetAvatar),
  setDeveloperMode: (enabled: boolean) => ipcRenderer.invoke(CHANNELS.setDeveloperMode, enabled),
  restartApp: () => ipcRenderer.invoke(CHANNELS.restartApp),

  readJsonFile: (subPath: string, fileName: string) => ipcRenderer.invoke(CHANNELS.readJsonFile, subPath, fileName),
  writeJsonFile: (subPath: string, fileName: string, data: any) => ipcRenderer.invoke(CHANNELS.writeJsonFile, subPath, fileName, data),

  selectVersionFolder: () => ipcRenderer.invoke(CHANNELS.selectVersionFolder),
  selectVersionArchive: () => ipcRenderer.invoke(CHANNELS.selectVersionArchive),
  installLocalVersion: (sourcePath: string) => ipcRenderer.invoke(CHANNELS.installLocalVersion, sourcePath),
  getForgeVersions: (mcVersion: string) => ipcRenderer.invoke(CHANNELS.getForgeVersions, mcVersion),
  getFabricVersions: (mcVersion: string) => ipcRenderer.invoke(CHANNELS.getFabricVersions, mcVersion),
  getNeoForgeVersions: (mcVersion: string) => ipcRenderer.invoke(CHANNELS.getNeoforgeVersions, mcVersion),
  getOptiFineVersions: (mcVersion: string) => ipcRenderer.invoke(CHANNELS.getOptifineVersions, mcVersion),
  downloadWithModLoader: (versionId: string, loaderType: string, loaderVersion: string, maxConcurrent: number, options?: any) =>
    ipcRenderer.invoke(CHANNELS.downloadWithModloader, versionId, loaderType, loaderVersion, maxConcurrent, options),

  getVersionConfig: (versionId: string, root?: string) => ipcRenderer.invoke(CHANNELS.getVersionConfig, versionId, root),
  getVersionDisplayName: (versionId: string, root?: string) => ipcRenderer.invoke(CHANNELS.getVersionDisplayName, versionId, root),
  getLaunchDisplayName: (versionId: string, root?: string) => ipcRenderer.invoke(CHANNELS.getLaunchDisplayName, versionId, root),

  modsSearch: (options) => ipcRenderer.invoke(CHANNELS.modsSearch, options),
  getModSources: () => ipcRenderer.invoke(CHANNELS.getModSources),
  modsVersions: (options) => ipcRenderer.invoke(CHANNELS.modsVersions, options),
  modsProjectInfo: (options) => ipcRenderer.invoke(CHANNELS.modsProjectInfo, options),
  modsInstall: (options) => ipcRenderer.invoke(CHANNELS.modsInstall, options),
  modsInstallDirect: (options) => ipcRenderer.invoke(CHANNELS.modsInstallDirect, options),
  modsList: (options) => ipcRenderer.invoke(CHANNELS.modsList, options),
  modsSummary: (options) => ipcRenderer.invoke(CHANNELS.modsSummary, options),
  modsSetEnabled: (options) => ipcRenderer.invoke(CHANNELS.modsSetEnabled, options),
  modsDelete: (options) => ipcRenderer.invoke(CHANNELS.modsDelete, options),
  modsInstallFiles: (options) => ipcRenderer.invoke(CHANNELS.modsInstallFiles, options),
  modsCheckUpdates: (options) => ipcRenderer.invoke(CHANNELS.modsCheckUpdates, options),
  modsUpdateInstalled: (options) => ipcRenderer.invoke(CHANNELS.modsUpdateInstalled, options),
  modpackInstall: (options) => ipcRenderer.invoke(CHANNELS.modpackInstall, options),
  curseforgeLookup: (options) => ipcRenderer.invoke(CHANNELS.modsCurseforgeLookup, options),
  getModsDir: (versionId?: string, root?: string) => ipcRenderer.invoke(CHANNELS.getModsDir, versionId, root),
  getVersionInfo: (versionId: string, root?: string) => ipcRenderer.invoke(CHANNELS.getVersionInfo, versionId, root),
  repairVersionFiles: (versionId: string, root?: string) => ipcRenderer.invoke(CHANNELS.repairVersionFiles, versionId, root),
  listInstalledVersions: () => ipcRenderer.invoke(CHANNELS.listInstalledVersions),
  onModDownloadProgress: (callback) => {
    const listener = (_event: any, data: any) => callback(data);
    ipcRenderer.on(CHANNELS.modDownloadProgress, listener);
    return () => ipcRenderer.removeListener(CHANNELS.modDownloadProgress, listener);
  },
  onInstallStage: (callback) => {
    const listener = (_event: any, data: any) => callback(data);
    ipcRenderer.on(CHANNELS.installStage, listener);
    return () => ipcRenderer.removeListener(CHANNELS.installStage, listener);
  },

  getSystemMemory: () => ipcRenderer.invoke(CHANNELS.getSystemMemory),
  getLicenseText: () => ipcRenderer.invoke(CHANNELS.getLicenseText),
  getRuntimeInfo: () => ipcRenderer.invoke(CHANNELS.getRuntimeInfo),

  downloadUpdate: (version: string, manual?: boolean) => ipcRenderer.invoke(CHANNELS.downloadUpdate, version, !!manual),
  cancelUpdateDownload: () => ipcRenderer.invoke(CHANNELS.cancelUpdateDownload),
  installUpdate: (installerPath: string, relaunch: boolean) => ipcRenderer.invoke(CHANNELS.installUpdate, installerPath, relaunch),
  setUpdateShutdownHook: (installerPath: string, relaunch?: boolean) => ipcRenderer.invoke(CHANNELS.setUpdateShutdownHook, installerPath, !!relaunch),
  getUpdateState: () => ipcRenderer.invoke(CHANNELS.getUpdateState),

  onUpdateDownloadProgress: (callback) => {
    const listener = (_event: any, data: any) => callback(data);
    ipcRenderer.on(CHANNELS.updateDownloadProgress, listener);
    return () => ipcRenderer.removeListener(CHANNELS.updateDownloadProgress, listener);
  },

  /**
   * 只清「每次启动 / 下载时都会重新注册」的这几个通道（它们的注册点在函数里，会越挂越多）。
   * 其余通道（game-log / game-closed / game-status / game-crashed / microsoft-auth-result 等）
   * 在渲染层是模块加载时注册一次的，被清掉就再也没人补回来 ——
   * 表现是关掉游戏后面板一直显示「运行中」、启动过一次之后再登录正版没有反应。别加进来。
   */
  removeAllListeners: () => {
    ipcRenderer.removeAllListeners(CHANNELS.confirmCloseWhileDownloading);
    ipcRenderer.removeAllListeners(CHANNELS.gameWindowCreated);
    ipcRenderer.removeAllListeners(CHANNELS.updateDownloadProgress);
    // download-progress 在 launch / java-panel 里只在启动时注册一次，清掉就没人补回来
  },

  startExternalAuth: (options) => ipcRenderer.invoke(CHANNELS.startExternalAuth, options),
  getExternalAuth: () => ipcRenderer.invoke(CHANNELS.getExternalAuth),
  logoutExternalAuth: () => ipcRenderer.invoke(CHANNELS.logoutExternalAuth),
  refreshExternalAuth: () => ipcRenderer.invoke(CHANNELS.refreshExternalAuth),
  startMicrosoftAuth: () => ipcRenderer.invoke(CHANNELS.startMicrosoftAuth),
  cancelMicrosoftAuth: () => ipcRenderer.invoke(CHANNELS.cancelMicrosoftAuth),
  openMicrosoftAuthBrowser: () => ipcRenderer.invoke(CHANNELS.openMicrosoftAuthBrowser),
  getMicrosoftAuth: () => ipcRenderer.invoke(CHANNELS.getMicrosoftAuth),
  logoutMicrosoftAuth: () => ipcRenderer.invoke(CHANNELS.logoutMicrosoftAuth),
  listMicrosoftAccounts: () => ipcRenderer.invoke(CHANNELS.listMicrosoftAccounts),
  switchMicrosoftAccount: (uuid: string) => ipcRenderer.invoke(CHANNELS.switchMicrosoftAccount, uuid),
  removeMicrosoftAccount: (uuid: string) => ipcRenderer.invoke(CHANNELS.removeMicrosoftAccount, uuid),
  getMicrosoftAvatar: (uuid: string, refresh?: boolean) => ipcRenderer.invoke(CHANNELS.getMicrosoftAvatar, uuid, !!refresh),
  refreshMicrosoftAuth: () => ipcRenderer.invoke(CHANNELS.refreshMicrosoftAuth),
  validateMicrosoftAuth: () => ipcRenderer.invoke(CHANNELS.validateMicrosoftAuth),
  mcServerBind: (code: string) => ipcRenderer.invoke(CHANNELS.mcServerBind, code),
  onMicrosoftAuthResult: (callback) => {
    const listener = (_event: any, result: any) => callback(result);
    ipcRenderer.on(CHANNELS.microsoftAuthResult, listener);
    return () => ipcRenderer.removeListener(CHANNELS.microsoftAuthResult, listener);
  },
};

contextBridge.exposeInMainWorld('gpcl', gpclApi);

window.addEventListener('keydown', (e: KeyboardEvent) => {
  const key = (e.key || '').toLowerCase();
  if (
    key === 'f12' ||
    (e.ctrlKey && e.shiftKey && key === 'i') ||
    (e.metaKey && e.altKey && key === 'i')
  ) {
    e.preventDefault();
  }
}, { capture: true });

window.addEventListener('contextmenu', (e: Event) => {
  e.preventDefault();
}, { capture: true });
