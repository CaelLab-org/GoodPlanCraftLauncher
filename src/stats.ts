/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

import { ipcMain } from 'electron';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { CHANNELS } from './ipc-channels';
import { BASE_DIR, getAllGameDirs, loadSettings, writeLog } from './config';
import { mainWindow } from './shell';
import { ACHIEVEMENTS, AchievementMetric } from './stats-achievements';

interface StoredSession {
  id: string;
  root: string;
  instance: string;
  startedAt: number;
  endedAt: number;
  durationSec: number;
}

interface ActiveSession {
  id: string;
  pid: number;
  root: string;
  instance: string;
  startedAt: number;
  gameDir: string;
}

interface AchievementState {
  unlockedAt: number;
  notified: boolean;
}

interface BackfillState {
  done: boolean;
  at: number;
  pending: boolean;
  sessionsAdded: number;
  secondsAdded: number;
  achievementsUnlocked: number;
}

interface StatsStore {
  version: number;
  sessions: StoredSession[];
  achievements: Record<string, AchievementState>;
  active: ActiveSession[];
  backfill: BackfillState;
}

interface SaveRow {
  root: string;
  instance: string;
  label: string;
  name: string;
  sec: number;
  lastAt: number | null;
}

interface InstanceRow {
  key: string;
  root: string;
  instance: string;
  label: string;
  totalSec: number;
  lastAt: number;
  removed: boolean;
}

interface StatsSettings {
  record: boolean;
  display: string;
  achievementNotify: boolean;
  achievementSound: boolean;
}

const STORE_VERSION = 1;
const LOG_TS = /^\[[^\]\n]{0,24}?(\d{2}):(\d{2}):(\d{2})(?:[.,]\d{1,3})?\]/gm;
const GZ_NAME = /^(\d{4})-(\d{2})-(\d{2})-\d+\.log\.gz$/;
const PLAY_TIME_KEYS = [
  'minecraft:play_time',
  'play_time',
  'minecraft:play_one_minute',
  'play_one_minute',
  'minecraft:total_world_time',
  'total_world_time'
];

let storeCache: StatsStore | null = null;
let backfillTask: Promise<void> | null = null;
let activeTimer: NodeJS.Timeout | null = null;
const currentRunIds: Set<string> = new Set();
const saveTicksCache: Map<string, { mtimeMs: number; size: number; ticks: number }> = new Map();

function statsFilePath(): string {
  return path.join(BASE_DIR, 'gpcl', 'stats', 'stats.json');
}

function readStatsSettings(): StatsSettings {
  const settings: any = loadSettings();
  const raw: any = settings?.stats || {};
  const display: string = ['off', 'low', 'medium', 'high'].includes(raw.display) ? raw.display : 'low';
  return {
    record: raw.record !== false,
    display,
    achievementNotify: raw.achievementNotify !== false,
    achievementSound: raw.achievementSound !== false
  };
}

function emptyStore(): StatsStore {
  return {
    version: STORE_VERSION,
    sessions: [],
    achievements: {},
    active: [],
    backfill: { done: false, at: 0, pending: false, sessionsAdded: 0, secondsAdded: 0, achievementsUnlocked: 0 }
  };
}

function readStore(): StatsStore {
  const file: string = statsFilePath();
  try {
    if (!fs.existsSync(file)) return emptyStore();
    const parsed: any = JSON.parse(fs.readFileSync(file, 'utf8'));
    const store: StatsStore = emptyStore();
    if (Array.isArray(parsed.sessions)) {
      for (const item of parsed.sessions) {
        if (!item || typeof item.id !== 'string' || typeof item.root !== 'string' || typeof item.instance !== 'string') continue;
        const startedAt: number = Number(item.startedAt);
        const endedAt: number = Number(item.endedAt);
        const durationSec: number = Number(item.durationSec);
        if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt) || !Number.isFinite(durationSec)) continue;
        store.sessions.push({
          id: item.id,
          root: item.root,
          instance: item.instance,
          startedAt,
          endedAt: Math.max(startedAt, endedAt),
          durationSec: Math.max(0, durationSec)
        });
      }
    }
    if (parsed.achievements && typeof parsed.achievements === 'object') {
      for (const [id, value] of Object.entries(parsed.achievements as Record<string, any>)) {
        if (!value || typeof value !== 'object') continue;
        const unlockedAt: number = Number(value.unlockedAt);
        if (!Number.isFinite(unlockedAt)) continue;
        store.achievements[id] = { unlockedAt, notified: value.notified === true };
      }
    }
    if (Array.isArray(parsed.active)) {
      for (const item of parsed.active) {
        if (!item || typeof item.id !== 'string' || typeof item.root !== 'string' || typeof item.instance !== 'string') continue;
        const startedAt: number = Number(item.startedAt);
        if (!Number.isFinite(startedAt)) continue;
        store.active.push({
          id: item.id,
          pid: Number(item.pid) || 0,
          root: item.root,
          instance: item.instance,
          startedAt,
          gameDir: typeof item.gameDir === 'string' ? item.gameDir : ''
        });
      }
    }
    if (parsed.backfill && typeof parsed.backfill === 'object') {
      const b: any = parsed.backfill;
      store.backfill = {
        done: b.done === true,
        at: Number(b.at) || 0,
        pending: b.pending === true,
        sessionsAdded: Number(b.sessionsAdded) || 0,
        secondsAdded: Number(b.secondsAdded) || 0,
        achievementsUnlocked: Number(b.achievementsUnlocked) || 0
      };
    }
    return store;
  } catch (e: any) {
    writeLog(`[统计] 读取数据失败: ${e.message}`);
    return emptyStore();
  }
}

function ensureStore(): StatsStore {
  if (!storeCache) storeCache = readStore();
  return storeCache;
}

function saveStore(store: StatsStore): void {
  try {
    const dir: string = path.dirname(statsFilePath());
    fs.mkdirSync(dir, { recursive: true });
    const tmp: string = statsFilePath() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(store), 'utf8');
    fs.renameSync(tmp, statsFilePath());
  } catch (e: any) {
    writeLog(`[统计] 保存数据失败: ${e.message}`);
  }
}

function emitChanged(): void {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(CHANNELS.statsChanged);
    }
  } catch {}
}

function instanceKey(root: string, instance: string): string {
  return `${root}|${instance}`;
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function localDayKey(ms: number): string {
  const date: Date = new Date(ms);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function localMidnight(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function dayKeyOffset(now: Date, offset: number): string {
  return localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime());
}

function rootLabel(root: string): string {
  const base: string = path.basename(root);
  if (base.toLowerCase() === '.minecraft') return path.basename(path.dirname(root)) || base;
  return base || root;
}

function listDirectories(dir: string): string[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((entry: fs.Dirent) => entry.isDirectory()).map((entry: fs.Dirent) => entry.name);
  } catch {
    return [];
  }
}

function forEachSegment(startedAt: number, endedAt: number, callback: (dayKey: string, seconds: number) => void): void {
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt) || endedAt <= startedAt) return;
  let cursor: number = startedAt;
  for (let guard: number = 0; cursor < endedAt && guard < 4000; guard++) {
    const date: Date = new Date(cursor);
    const next: number = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
    const end: number = Math.min(endedAt, next);
    if (end <= cursor) return;
    callback(localDayKey(cursor), (end - cursor) / 1000);
    cursor = end;
  }
}

function dayOfSessions(sessions: StoredSession[]): Map<string, { total: number; items: Map<string, number> }> {
  const days: Map<string, { total: number; items: Map<string, number> }> = new Map();
  for (const session of sessions) {
    const key: string = instanceKey(session.root, session.instance);
    forEachSegment(session.startedAt, session.endedAt, (date: string, seconds: number) => {
      let entry = days.get(date);
      if (!entry) {
        entry = { total: 0, items: new Map() };
        days.set(date, entry);
      }
      entry.total += seconds;
      entry.items.set(key, (entry.items.get(key) || 0) + seconds);
    });
  }
  return days;
}

function bestStreak(dayKeys: Set<string>): number {
  const sorted: string[] = Array.from(dayKeys).sort();
  let best: number = 0;
  let current: number = 0;
  let previous: string = '';
  for (const day of sorted) {
    if (!previous) {
      current = 1;
    } else {
      const previousTime: number = Date.parse(`${previous}T00:00:00`);
      const currentTime: number = Date.parse(`${day}T00:00:00`);
      const diffDays: number = Math.round((currentTime - previousTime) / 86400000);
      current = diffDays === 1 ? current + 1 : 1;
    }
    if (current > best) best = current;
    previous = day;
  }
  return best;
}

function achievementMetrics(sessions: StoredSession[]): Record<AchievementMetric, number> {
  let playSeconds: number = 0;
  let maxInstanceSeconds: number = 0;
  const perInstance: Map<string, number> = new Map();
  const dayKeys: Set<string> = new Set();
  for (const session of sessions) {
    playSeconds += session.durationSec;
    if (session.instance) {
      const key: string = instanceKey(session.root, session.instance);
      perInstance.set(key, (perInstance.get(key) || 0) + session.durationSec);
    }
    forEachSegment(session.startedAt, session.endedAt, (date: string, seconds: number) => {
      if (seconds > 0) dayKeys.add(date);
    });
  }
  for (const value of perInstance.values()) {
    if (value > maxInstanceSeconds) maxInstanceSeconds = value;
  }
  return {
    sessions: sessions.length,
    playSeconds,
    streakDays: bestStreak(dayKeys),
    maxInstanceSeconds
  };
}

function evaluateAchievements(store: StatsStore): string[] {
  const metrics: Record<AchievementMetric, number> = achievementMetrics(store.sessions);
  const unlocked: string[] = [];
  for (const achievement of ACHIEVEMENTS) {
    if (store.achievements[achievement.id]) continue;
    if (metrics[achievement.metric] >= achievement.target) {
      store.achievements[achievement.id] = { unlockedAt: Date.now(), notified: false };
      unlocked.push(achievement.id);
    }
  }
  return unlocked;
}

function addSession(store: StatsStore, session: StoredSession): boolean {
  if (store.sessions.some((item: StoredSession) => item.id === session.id)) return false;
  store.sessions.push(session);
  return true;
}

function parseTimes(text: string): { first: number; last: number } | null {
  LOG_TS.lastIndex = 0;
  let first: number | null = null;
  let last: number = 0;
  let match: RegExpExecArray | null;
  while ((match = LOG_TS.exec(text))) {
    const sec: number = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    if (first === null) first = sec;
    last = sec;
  }
  return first === null ? null : { first, last };
}

function buildLogSession(text: string, startDate: Date, root: string, instance: string, id: string): StoredSession | null {
  const times = parseTimes(text);
  if (!times) return null;
  let end: number = times.last;
  if (end < times.first) end += 86400;
  let durationSec: number = end - times.first;
  if (durationSec < 0) return null;
  if (durationSec > 86400) durationSec = 86400;
  const startedAt: number = localMidnight(startDate) + times.first * 1000;
  return {
    id,
    root,
    instance,
    startedAt,
    endedAt: startedAt + durationSec * 1000,
    durationSec
  };
}

function detectInstance(text: string, versions: string[]): string {
  const sorted: string[] = [...versions].sort((a: string, b: string) => b.length - a.length);
  for (const version of sorted) {
    if (version && text.includes(version)) return version;
  }
  return '';
}

async function scanLogDir(
  logDir: string,
  root: string,
  fixedInstance: string | null,
  versions: string[],
  knownIds: Set<string>,
  store: StatsStore
): Promise<{ count: number; seconds: number }> {
  const result: { count: number; seconds: number } = { count: 0, seconds: 0 };
  let entries: string[] = [];
  try {
    entries = fs.readdirSync(logDir);
  } catch {
    return result;
  }
  const archiveNames: string[] = entries.filter((name: string) => GZ_NAME.test(name)).sort();
  let processed: number = 0;
  for (const name of archiveNames) {
    processed += 1;
    if (processed % 40 === 0) await yieldToLoop();
    const full: string = path.join(logDir, name);
    const id: string = `log:${full}`;
    if (knownIds.has(id)) continue;
    let text: string;
    try {
      text = zlib.gunzipSync(fs.readFileSync(full)).toString('utf8');
    } catch {
      continue;
    }
    const match: RegExpExecArray | null = GZ_NAME.exec(name);
    if (!match) continue;
    const date: Date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    const instance: string = fixedInstance !== null ? fixedInstance : detectInstance(text, versions);
    const session: StoredSession | null = buildLogSession(text, date, root, instance, id);
    if (!session) continue;
    addSession(store, session);
    knownIds.add(id);
    result.count += 1;
    result.seconds += session.durationSec;
  }
  const latest: string = path.join(logDir, 'latest.log');
  const latestId: string = `log:${latest}`;
  if (!knownIds.has(latestId) && fs.existsSync(latest)) {
    try {
      const stat: fs.Stats = fs.statSync(latest);
      const text: string = fs.readFileSync(latest, 'utf8');
      const times = parseTimes(text);
      if (times) {
        let startDate: Date = new Date(stat.mtimeMs);
        startDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
        if (times.last < times.first) startDate.setDate(startDate.getDate() - 1);
        const instance: string = fixedInstance !== null ? fixedInstance : detectInstance(text, versions);
        const session: StoredSession | null = buildLogSession(text, startDate, root, instance, latestId);
        if (session) {
          addSession(store, session);
          knownIds.add(latestId);
          result.count += 1;
          result.seconds += session.durationSec;
        }
      }
    } catch {}
  }
  return result;
}

function yieldToLoop(): Promise<void> {
  return new Promise<void>((resolve) => setImmediate(resolve));
}

async function runBackfill(): Promise<void> {
  const store: StatsStore = ensureStore();
  const knownIds: Set<string> = new Set(store.sessions.map((session: StoredSession) => session.id));
  let addedSessions: number = 0;
  let addedSeconds: number = 0;
  const roots: string[] = getAllGameDirs();
  for (const root of roots) {
    const versions: string[] = listDirectories(path.join(root, 'versions'));
    for (const instance of versions) {
      const result = await scanLogDir(path.join(root, 'versions', instance, 'logs'), root, instance, versions, knownIds, store);
      addedSessions += result.count;
      addedSeconds += result.seconds;
      await yieldToLoop();
    }
    const rootResult = await scanLogDir(path.join(root, 'logs'), root, null, versions, knownIds, store);
    addedSessions += rootResult.count;
    addedSeconds += rootResult.seconds;
    await yieldToLoop();
  }
  const before: Set<string> = new Set(Object.keys(store.achievements));
  evaluateAchievements(store);
  const unlocked: number = Object.keys(store.achievements).filter((id: string) => !before.has(id)).length;
  store.backfill = {
    done: true,
    at: Date.now(),
    pending: addedSessions > 0 || unlocked > 0,
    sessionsAdded: addedSessions,
    secondsAdded: addedSeconds,
    achievementsUnlocked: unlocked
  };
  saveStore(store);
  writeLog(`[统计] 历史回填完成：新增 ${addedSessions} 次会话，解锁 ${unlocked} 个成就`);
  emitChanged();
}

async function ensureBackfill(): Promise<void> {
  const store: StatsStore = ensureStore();
  if (store.backfill.done) return;
  if (!readStatsSettings().record) return;
  if (!backfillTask) {
    backfillTask = runBackfill()
      .catch((e: any) => { writeLog(`[统计] 历史回填失败: ${e.message}`); })
      .finally(() => { backfillTask = null; });
  }
  await backfillTask;
}

function isPidAlive(pid: number): boolean {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e: any) {
    return e?.code === 'EPERM';
  }
}

function finalizeStaleActive(store: StatsStore, entry: ActiveSession): boolean {
  const index: number = store.active.findIndex((item: ActiveSession) => item.id === entry.id);
  if (index < 0) return false;
  store.active.splice(index, 1);
  let endedAt: number = entry.startedAt;
  const gameDir: string = entry.gameDir || entry.root;
  try {
    const mtime: number = fs.statSync(path.join(gameDir, 'logs', 'latest.log')).mtimeMs;
    if (mtime > endedAt) endedAt = Math.min(mtime, Date.now());
  } catch {}
  addSession(store, {
    id: entry.id,
    root: entry.root,
    instance: entry.instance,
    startedAt: entry.startedAt,
    endedAt,
    durationSec: Math.max(0, Math.round((endedAt - entry.startedAt) / 1000))
  });
  return true;
}

function resolveStaleActive(store: StatsStore): void {
  let changed: boolean = false;
  for (const entry of [...store.active]) {
    if (currentRunIds.has(entry.id)) continue;
    if (isPidAlive(entry.pid)) continue;
    if (finalizeStaleActive(store, entry)) changed = true;
  }
  if (changed) {
    evaluateAchievements(store);
    saveStore(store);
    emitChanged();
  }
}

function startActivePoll(): void {
  if (activeTimer) return;
  activeTimer = setInterval(() => {
    try {
      const store: StatsStore = ensureStore();
      let changed: boolean = false;
      for (const entry of [...store.active]) {
        if (currentRunIds.has(entry.id)) continue;
        if (isPidAlive(entry.pid)) continue;
        if (finalizeStaleActive(store, entry)) changed = true;
      }
      if (changed) {
        evaluateAchievements(store);
        saveStore(store);
        emitChanged();
      }
    } catch (e: any) {
      writeLog(`[统计] 检查未结束会话失败: ${e.message}`);
    }
  }, 30000);
  if (typeof activeTimer.unref === 'function') activeTimer.unref();
}

export function initStats(): void {
  try {
    const store: StatsStore = ensureStore();
    resolveStaleActive(store);
    setTimeout(() => { void ensureBackfill(); }, 0);
    startActivePoll();
  } catch (e: any) {
    writeLog(`[统计] 初始化失败: ${e.message}`);
  }
}

export function statsSessionStart(pid: number, root: string, instance: string, startedAt: number, gameDir: string): void {
  try {
    if (!readStatsSettings().record) return;
    const store: StatsStore = ensureStore();
    const id: string = `play:${pid}:${startedAt}`;
    if (store.active.some((item: ActiveSession) => item.id === id)) return;
    store.active.push({ id, pid, root, instance, startedAt, gameDir });
    currentRunIds.add(id);
    saveStore(store);
  } catch (e: any) {
    writeLog(`[统计] 记录会话开始失败: ${e.message}`);
  }
}

export function statsSessionEnd(pid: number, startedAt: number, endedAt: number): void {
  try {
    const store: StatsStore = ensureStore();
    const id: string = `play:${pid}:${startedAt}`;
    currentRunIds.delete(id);
    const index: number = store.active.findIndex((item: ActiveSession) => item.id === id);
    if (index < 0) return;
    const entry: ActiveSession = store.active[index];
    store.active.splice(index, 1);
    const end: number = Math.max(entry.startedAt, endedAt);
    addSession(store, {
      id,
      root: entry.root,
      instance: entry.instance,
      startedAt: entry.startedAt,
      endedAt: end,
      durationSec: Math.max(0, Math.round((end - entry.startedAt) / 1000))
    });
    evaluateAchievements(store);
    saveStore(store);
    emitChanged();
  } catch (e: any) {
    writeLog(`[统计] 记录会话结束失败: ${e.message}`);
  }
}

function readWorldTicks(worldDir: string): number {
  const statsDir: string = path.join(worldDir, 'stats');
  let files: string[] = [];
  try {
    files = fs.readdirSync(statsDir).filter((file: string) => file.toLowerCase().endsWith('.json'));
  } catch {
    return 0;
  }
  let maxTicks: number = 0;
  for (const file of files) {
    const target: string = path.join(statsDir, file);
    try {
      const stat: fs.Stats = fs.statSync(target);
      const cached = saveTicksCache.get(target);
      let ticks: number = 0;
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
        ticks = cached.ticks;
      } else {
        const parsed: any = JSON.parse(fs.readFileSync(target, 'utf8'));
        const custom: any = parsed?.stats?.['minecraft:custom'];
        if (custom && typeof custom === 'object') {
          for (const key of PLAY_TIME_KEYS) {
            const value: number = Number(custom[key]);
            if (Number.isFinite(value) && value > ticks) ticks = value;
          }
        }
        saveTicksCache.set(target, { mtimeMs: stat.mtimeMs, size: stat.size, ticks });
      }
      if (ticks > maxTicks) maxTicks = ticks;
    } catch {}
  }
  return maxTicks;
}

function collectSaves(savesDir: string, root: string, instance: string, rows: SaveRow[]): void {
  for (const world of listDirectories(savesDir)) {
    const worldDir: string = path.join(savesDir, world);
    const ticks: number = readWorldTicks(worldDir);
    if (ticks <= 0) continue;
    let lastAt: number | null = null;
    try {
      lastAt = fs.statSync(path.join(worldDir, 'level.dat')).mtimeMs;
    } catch {}
    rows.push({ root, instance, label: '', name: world, sec: ticks / 20, lastAt });
  }
}

function scanSaves(roots: string[]): SaveRow[] {
  const rows: SaveRow[] = [];
  for (const root of roots) {
    collectSaves(path.join(root, 'saves'), root, '', rows);
    for (const instance of listDirectories(path.join(root, 'versions'))) {
      collectSaves(path.join(root, 'versions', instance, 'saves'), root, instance, rows);
    }
  }
  return rows;
}

function buildPayload(store: StatsStore): any {
  const sessions: StoredSession[] = store.sessions;
  const settings: StatsSettings = readStatsSettings();
  const roots: string[] = getAllGameDirs();
  const saves: SaveRow[] = scanSaves(roots);
  const collisions: Map<string, Set<string>> = new Map();
  const noteRoot = (root: string, instance: string): void => {
    if (!instance) return;
    let set = collisions.get(instance);
    if (!set) {
      set = new Set();
      collisions.set(instance, set);
    }
    set.add(root);
  };
  for (const session of sessions) noteRoot(session.root, session.instance);
  for (const save of saves) noteRoot(save.root, save.instance);
  const instanceLabel = (root: string, instance: string): string => {
    if (!instance) return '';
    const set = collisions.get(instance);
    return set && set.size > 1 ? `${rootLabel(root)} · ${instance}` : instance;
  };

  const instanceMap: Map<string, InstanceRow> = new Map();
  for (const session of sessions) {
    const key: string = instanceKey(session.root, session.instance);
    let row = instanceMap.get(key);
    if (!row) {
      row = { key, root: session.root, instance: session.instance, label: '', totalSec: 0, lastAt: 0, removed: false };
      instanceMap.set(key, row);
    }
    row.totalSec += session.durationSec;
    if (session.endedAt > row.lastAt) row.lastAt = session.endedAt;
  }
  const instances: InstanceRow[] = [];
  for (const row of instanceMap.values()) {
    row.label = instanceLabel(row.root, row.instance);
    row.totalSec = Math.round(row.totalSec);
    row.removed = row.instance !== '' && !fs.existsSync(path.join(row.root, 'versions', row.instance));
    instances.push(row);
  }
  instances.sort((a: InstanceRow, b: InstanceRow) => b.totalSec - a.totalSec || b.lastAt - a.lastAt);

  for (const save of saves) save.label = instanceLabel(save.root, save.instance);
  saves.sort((a: SaveRow, b: SaveRow) => b.sec - a.sec);
  const saveRows: SaveRow[] = saves.map((save: SaveRow) => ({ ...save, sec: Math.round(save.sec) }));

  const dayMap = dayOfSessions(sessions);
  const days: any[] = [];
  for (const [date, entry] of dayMap.entries()) {
    const items: any[] = [];
    for (const [key, sec] of entry.items.entries()) {
      const rounded: number = Math.round(sec);
      if (rounded > 0) items.push({ key, sec: rounded });
    }
    items.sort((a: any, b: any) => b.sec - a.sec);
    const totalSec: number = Math.round(entry.total);
    if (totalSec <= 0) continue;
    days.push({ date, totalSec, items });
  }
  days.sort((a: any, b: any) => a.date.localeCompare(b.date));

  const now: Date = new Date();
  let totalSec: number = 0;
  for (const session of sessions) totalSec += session.durationSec;
  const dayTotal = (key: string): number => Math.round(dayMap.get(key)?.total || 0);
  let week7: number = 0;
  let week30: number = 0;
  for (let i = 0; i < 30; i++) {
    const value: number = dayTotal(dayKeyOffset(now, -i));
    week30 += value;
    if (i < 7) week7 += value;
  }
  const metrics = achievementMetrics(sessions);
  const achievements = ACHIEVEMENTS.map((achievement) => ({
    id: achievement.id,
    icon: achievement.icon,
    metric: achievement.metric,
    target: achievement.target,
    current: metrics[achievement.metric],
    unlockedAt: store.achievements[achievement.id]?.unlockedAt ?? null
  }));
  const pendingAchievements: string[] = ACHIEVEMENTS
    .filter((achievement) => store.achievements[achievement.id] && !store.achievements[achievement.id].notified)
    .map((achievement) => achievement.id);

  return {
    generatedAt: Date.now(),
    record: settings.record,
    display: settings.display,
    totalSec: Math.round(totalSec),
    sessions: sessions.length,
    dayCount: days.length,
    gameDays: totalSec / 86400,
    today: dayTotal(dayKeyOffset(now, 0)),
    yesterday: dayTotal(dayKeyOffset(now, -1)),
    week7,
    week30,
    instances: instances,
    days,
    saves: saveRows,
    totalSaveSec: Math.round(saves.reduce((sum: number, save: SaveRow) => sum + save.sec, 0)),
    achievements,
    pending: {
      achievements: pendingAchievements,
      backfill: store.backfill.pending
        ? { sessions: store.backfill.sessionsAdded, seconds: store.backfill.secondsAdded, achievements: store.backfill.achievementsUnlocked }
        : null
    }
  };
}

ipcMain.handle(CHANNELS.statsGet, async () => {
  try {
    await ensureBackfill();
    const store: StatsStore = ensureStore();
    const unlocked: string[] = evaluateAchievements(store);
    if (unlocked.length) saveStore(store);
    return buildPayload(store);
  } catch (e: any) {
    writeLog(`[统计] 读取统计失败: ${e.message}`);
    return { error: e.message };
  }
});

ipcMain.handle(CHANNELS.statsClear, () => {
  try {
    const store: StatsStore = ensureStore();
    store.sessions = [];
    store.achievements = {};
    store.backfill = { done: true, at: Date.now(), pending: false, sessionsAdded: 0, secondsAdded: 0, achievementsUnlocked: 0 };
    saveStore(store);
    emitChanged();
    return { success: true };
  } catch (e: any) {
    writeLog(`[统计] 清除数据失败: ${e.message}`);
    return { success: false, error: e.message };
  }
});

ipcMain.handle(CHANNELS.statsAck, (_event: any, payload: any) => {
  try {
    const store: StatsStore = ensureStore();
    const ids: any[] = Array.isArray(payload?.achievementIds) ? payload.achievementIds : [];
    for (const id of ids) {
      const state = store.achievements[String(id)];
      if (state) state.notified = true;
    }
    if (payload?.backfill) store.backfill.pending = false;
    saveStore(store);
    return { success: true };
  } catch (e: any) {
    writeLog(`[统计] 记录提示状态失败: ${e.message}`);
    return { success: false, error: e.message };
  }
});
