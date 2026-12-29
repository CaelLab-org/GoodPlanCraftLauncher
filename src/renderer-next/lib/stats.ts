import { getLocale, t } from '../../i18n';
import type { AppSettings } from '../../types';

export type StatsTab = 'overview' | 'achievements';

export interface StatsSettingsState {
  record: boolean;
  display: string;
  achievementNotify: boolean;
  achievementSound: boolean;
}

export interface StatsInstance {
  key: string;
  root?: string;
  instance: boolean;
  label: string;
  totalSec: number;
  lastAt?: number | null;
  removed?: boolean;
}

export interface StatsDayItem {
  key: string;
  sec: number;
}

export interface StatsDay {
  date: string;
  totalSec: number;
  items: StatsDayItem[];
}

export interface StatsSaveRow {
  root?: string;
  instance: boolean;
  label: string;
  name: string;
  sec: number;
  lastAt?: number | null;
}

export interface StatsAchievementState {
  id: string;
  icon?: string;
  metric?: string;
  target?: number;
  current?: number;
  unlockedAt?: number | null;
}

export interface StatsBackfill {
  sessions: number;
  seconds: number;
  achievements: number;
}

export interface StatsPending {
  achievements: string[];
  backfill: StatsBackfill | null;
}

export interface StatsPayload {
  generatedAt: number;
  record?: boolean;
  display?: string;
  totalSec: number;
  sessions: number;
  dayCount: number;
  gameDays: number;
  today: number;
  yesterday: number;
  week7: number;
  week30: number;
  instances: StatsInstance[];
  days: StatsDay[];
  saves: StatsSaveRow[];
  totalSaveSec: number;
  achievements: StatsAchievementState[];
  pending: StatsPending | null;
  error?: string;
}

export function statsSettingsFrom(settings: AppSettings | null): StatsSettingsState {
  const raw: any = settings?.stats || {};
  return {
    record: raw.record !== false,
    display: ['off', 'low', 'medium', 'high'].includes(raw.display) ? raw.display : 'low',
    achievementNotify: raw.achievementNotify !== false,
    achievementSound: raw.achievementSound !== false,
  };
}

export function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function localKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayKey(): string {
  return localKey(new Date());
}

export function offsetDayKey(offset: number): string {
  const now: Date = new Date();
  return localKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
}

export function keyToDate(key: string): Date | null {
  const match: RegExpExecArray | null = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function formatWith(options: Intl.DateTimeFormatOptions, date: Date): string {
  try {
    return new Intl.DateTimeFormat(getLocale(), options).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-US', options).format(date);
  }
}

export function formatDate(ms: number): string {
  return formatWith({ year: 'numeric', month: 'short', day: 'numeric' }, new Date(ms));
}

export function formatShortDate(ms: number): string {
  return formatWith({ month: 'short', day: 'numeric' }, new Date(ms));
}

export function formatLongDateKey(key: string): string {
  const date: Date | null = keyToDate(key);
  if (!date) return key;
  const day: string = formatWith({ year: 'numeric', month: 'long', day: 'numeric' }, date);
  const weekday: string = formatWith({ weekday: 'long' }, date);
  return `${day} · ${weekday}`;
}

export function formatMonthLabel(date: Date): string {
  return formatWith({ year: 'numeric', month: 'long' }, date);
}

export function formatDuration(rawSeconds: number): string {
  const seconds: number = Math.max(0, Math.round(Number(rawSeconds) || 0));
  if (seconds >= 3600) {
    const hours: number = Math.floor(seconds / 3600);
    const minutes: number = Math.floor((seconds % 3600) / 60);
    return minutes > 0
      ? t('ui.stats_duration_hours_minutes', { hours, minutes })
      : t('ui.stats_duration_hours', { hours });
  }
  if (seconds >= 60) return t('ui.stats_duration_minutes', { minutes: Math.floor(seconds / 60) });
  if (seconds === 0) return t('ui.stats_duration_minutes', { minutes: 0 });
  return t('ui.stats_duration_seconds', { seconds });
}

export function formatCompactDuration(rawSeconds: number): string {
  const seconds: number = Math.max(0, Math.round(Number(rawSeconds) || 0));
  if (seconds >= 3600) {
    const hours: number = seconds / 3600;
    const text: string = hours >= 10 ? String(Math.round(hours)) : hours.toFixed(1).replace(/\.0$/, '');
    return t('ui.stats_duration_hours', { hours: text });
  }
  if (seconds >= 60) return t('ui.stats_duration_minutes', { minutes: Math.round(seconds / 60) });
  return t('ui.stats_duration_seconds', { seconds });
}

export function formatHours(rawSeconds: number): string {
  const hours: number = Math.max(0, Number(rawSeconds) || 0) / 3600;
  if (hours >= 10) return String(Math.round(hours));
  return hours.toFixed(1).replace(/\.0$/, '');
}

export function formatGameDays(days: number): string {
  const value: number = Math.max(0, Number(days) || 0);
  const text: string = value >= 10 ? value.toFixed(0) : value.toFixed(1).replace(/\.0$/, '');
  return t('ui.stats_game_days', { days: text });
}

export function heatLevel(seconds: number): number {
  if (seconds <= 0) return 0;
  if (seconds < 3600) return 1;
  if (seconds < 10800) return 2;
  if (seconds < 21600) return 3;
  return 4;
}

export function instanceLabels(payload: StatsPayload): Map<string, string> {
  const map: Map<string, string> = new Map();
  for (const row of payload.instances || []) {
    map.set(row.key, row.instance ? row.label : t('ui.stats_shared_instance'));
  }
  return map;
}

export function displayInstanceName(row: { instance: boolean; label: string }): string {
  return row.instance ? row.label : t('ui.stats_shared_instance');
}

export function weekdayLabels(): string[] {
  const labels: string[] = [];
  const base: Date = new Date(2024, 0, 1);
  for (let i = 0; i < 7; i++) {
    labels.push(formatWith({ weekday: 'short' }, new Date(base.getFullYear(), base.getMonth(), base.getDate() + i)));
  }
  return labels;
}
