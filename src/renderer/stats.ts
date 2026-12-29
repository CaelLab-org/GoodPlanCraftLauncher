/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

import { getLocale, t } from '../i18n';
import { ACHIEVEMENTS } from '../stats-achievements';
import { escapeHtml, initCustomSelect, setCustomSelectValue, showDialog, showToast } from './dom';
import { loadSettings } from './settings';

let lastStats: any = null;
let currentSettings: any = null;
let selectedDate: string | null = null;
let calendarMonth: Date = new Date();
let showAllInstances: boolean = false;
let showAllSaves: boolean = false;
let activeTab: 'overview' | 'achievements' = 'overview';
let overlayOpen: boolean = false;
let notificationShowing: boolean = false;
let stackToken: number = 0;
let refreshSeq: number = 0;
let audioContext: AudioContext | null = null;

function el<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function localKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function todayKey(): string {
  return localKey(new Date());
}

function offsetDayKey(offset: number): string {
  const now: Date = new Date();
  return localKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
}

function keyToDate(key: string): Date | null {
  const match: RegExpExecArray | null = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}

function formatWith(options: Intl.DateTimeFormatOptions, date: Date): string {
  try {
    return new Intl.DateTimeFormat(getLocale(), options).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-US', options).format(date);
  }
}

function formatDate(ms: number): string {
  return formatWith({ year: 'numeric', month: 'short', day: 'numeric' }, new Date(ms));
}

function formatShortDate(ms: number): string {
  return formatWith({ month: 'short', day: 'numeric' }, new Date(ms));
}

function formatLongDateKey(key: string): string {
  const date: Date | null = keyToDate(key);
  if (!date) return key;
  const day: string = formatWith({ year: 'numeric', month: 'long', day: 'numeric' }, date);
  const weekday: string = formatWith({ weekday: 'long' }, date);
  return `${day} · ${weekday}`;
}

function formatMonthLabel(date: Date): string {
  return formatWith({ year: 'numeric', month: 'long' }, date);
}

function formatDuration(rawSeconds: number): string {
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

function formatCompactDuration(rawSeconds: number): string {
  const seconds: number = Math.max(0, Math.round(Number(rawSeconds) || 0));
  if (seconds >= 3600) {
    const hours: number = seconds / 3600;
    const text: string = hours >= 10 ? String(Math.round(hours)) : hours.toFixed(1).replace(/\.0$/, '');
    return t('ui.stats_duration_hours', { hours: text });
  }
  if (seconds >= 60) return t('ui.stats_duration_minutes', { minutes: Math.round(seconds / 60) });
  return t('ui.stats_duration_seconds', { seconds });
}

function formatHours(rawSeconds: number): string {
  const hours: number = Math.max(0, Number(rawSeconds) || 0) / 3600;
  if (hours >= 10) return String(Math.round(hours));
  return hours.toFixed(1).replace(/\.0$/, '');
}

function formatGameDays(days: number): string {
  const value: number = Math.max(0, Number(days) || 0);
  const text: string = value >= 10 ? value.toFixed(0) : value.toFixed(1).replace(/\.0$/, '');
  return t('ui.stats_game_days', { days: text });
}

function statsSettings(): { record: boolean; display: string; achievementNotify: boolean; achievementSound: boolean } {
  const raw: any = currentSettings?.stats || {};
  return {
    record: raw.record !== false,
    display: ['off', 'low', 'medium', 'high'].includes(raw.display) ? raw.display : 'low',
    achievementNotify: raw.achievementNotify !== false,
    achievementSound: raw.achievementSound !== false
  };
}

async function reloadSettings(): Promise<void> {
  try {
    currentSettings = await loadSettings();
  } catch {
    currentSettings = currentSettings || {};
  }
  syncSettingsUi();
}

function syncSettingsUi(): void {
  const settings = statsSettings();
  const record: HTMLInputElement | null = el<HTMLInputElement>('stats-record-toggle');
  const notify: HTMLInputElement | null = el<HTMLInputElement>('stats-notify-toggle');
  const sound: HTMLInputElement | null = el<HTMLInputElement>('stats-sound-toggle');
  if (record) record.checked = settings.record;
  if (notify) notify.checked = settings.achievementNotify;
  if (sound) {
    sound.checked = settings.achievementSound;
    sound.disabled = !settings.achievementNotify;
  }
  setCustomSelectValue('settings-stats-display', settings.display);
}

async function saveStatsSettings(patch: Record<string, any>): Promise<void> {
  try {
    const settings: any = await loadSettings();
    settings.stats = { ...(settings.stats || {}), ...patch };
    await window.gpcl.saveSettings(settings);
    currentSettings = settings;
  } catch {}
}

async function saveDisplay(value: string): Promise<void> {
  await saveStatsSettings({ display: value });
  await reloadSettings();
  await refreshStats();
}

function heatLevel(seconds: number): number {
  if (seconds <= 0) return 0;
  if (seconds < 3600) return 1;
  if (seconds < 10800) return 2;
  if (seconds < 21600) return 3;
  return 4;
}

function instanceLabels(payload: any): Map<string, string> {
  const map: Map<string, string> = new Map();
  for (const row of payload.instances || []) {
    map.set(row.key, row.instance ? row.label : t('ui.stats_shared_instance'));
  }
  return map;
}

function displayInstanceName(row: any): string {
  return row.instance ? row.label : t('ui.stats_shared_instance');
}

function renderHome(): void {
  const container: HTMLElement | null = el('home-stats');
  const line: HTMLElement | null = el('home-stats-line');
  const card: HTMLElement | null = el('home-stats-card');
  if (!container || !line || !card) return;
  const settings = statsSettings();
  const payload: any = lastStats;
  const enabled: boolean = Boolean(payload && settings.record && settings.display !== 'off' && payload.sessions > 0);
  if (!enabled) {
    container.classList.add('hidden');
    line.classList.add('hidden');
    card.classList.add('hidden');
    return;
  }
  container.classList.remove('hidden');

  if (settings.display === 'low') {
    card.classList.add('hidden');
    line.classList.remove('hidden');
    const text: HTMLElement | null = el('home-stats-line-text');
    if (text) {
      text.textContent = t('ui.stats_home_line', {
        total: formatDuration(payload.totalSec),
        today: formatDuration(payload.today)
      });
    }
    return;
  }

  line.classList.add('hidden');
  card.classList.remove('hidden');
  const totalEl: HTMLElement | null = el('home-stats-card-total');
  if (totalEl) totalEl.textContent = formatDuration(payload.totalSec);
  const todayEl: HTMLElement | null = el('home-stats-card-today');
  if (todayEl) todayEl.textContent = t('ui.stats_home_today', { time: formatDuration(payload.today) });
  const weekEl: HTMLElement | null = el('home-stats-card-week');
  if (weekEl) weekEl.textContent = t('ui.stats_home_week', { time: formatDuration(payload.week7) });

  const dayMap: Map<string, number> = new Map();
  for (const day of payload.days || []) dayMap.set(day.date, day.totalSec);
  const heat: HTMLElement | null = el('home-stats-card-heat');
  if (heat) {
    const cells: string[] = [];
    for (let i = 13; i >= 0; i--) {
      const key: string = offsetDayKey(-i);
      const seconds: number = dayMap.get(key) || 0;
      const date: Date | null = keyToDate(key);
      const title: string = `${date ? formatShortDate(date.getTime()) : key} · ${formatDuration(seconds)}`;
      cells.push(`<span class="home-heat-cell heat-${heatLevel(seconds)}${key === todayKey() ? ' is-today' : ''}" title="${escapeAttr(title)}"></span>`);
    }
    heat.innerHTML = cells.join('');
  }

  const top: HTMLElement | null = el('home-stats-card-top');
  if (top) {
    if (settings.display === 'high') {
      const rows: any[] = (payload.instances || []).slice(0, 3);
      top.classList.remove('hidden');
      top.innerHTML = rows.map((row: any) => `
        <span class="home-stats-top-row">
          <span class="home-stats-top-name">${escapeHtml(displayInstanceName(row))}</span>
          <span class="home-stats-top-value">${escapeHtml(formatDuration(row.totalSec))}</span>
        </span>
      `).join('');
    } else {
      top.classList.add('hidden');
      top.innerHTML = '';
    }
  }
}

function renderSummary(payload: any): void {
  const host: HTMLElement | null = el('stats-summary');
  if (!host) return;
  if (!payload.sessions) {
    host.innerHTML = `<div class="stats-empty">${escapeHtml(t('ui.stats_no_data'))}</div>`;
    return;
  }
  host.innerHTML = `
    <div class="stats-summary-label">${escapeHtml(t('ui.stats_total_playtime'))}</div>
    <div class="stats-summary-total">${escapeHtml(formatDuration(payload.totalSec))}</div>
    <div class="stats-summary-meta">${escapeHtml(t('ui.stats_session_count', { count: payload.sessions }))} · ${escapeHtml(formatGameDays(payload.gameDays))}</div>
  `;
}

function renderTodayCards(payload: any): void {
  const host: HTMLElement | null = el('stats-today-cards');
  if (!host) return;
  const items: Array<[string, number]> = [
    [t('ui.stats_today'), payload.today],
    [t('ui.stats_yesterday'), payload.yesterday],
    [t('ui.stats_last_7_days'), payload.week7],
    [t('ui.stats_last_30_days'), payload.week30]
  ];
  host.innerHTML = items.map(([label, seconds]: [string, number]) => `
    <div class="stats-stat-card">
      <div class="stats-stat-label">${escapeHtml(label)}</div>
      <div class="stats-stat-value">${escapeHtml(formatDuration(seconds))}</div>
    </div>
  `).join('');
}

function weekdayLabels(): string[] {
  const labels: string[] = [];
  const base: Date = new Date(2024, 0, 1);
  for (let i = 0; i < 7; i++) {
    labels.push(formatWith({ weekday: 'short' }, new Date(base.getFullYear(), base.getMonth(), base.getDate() + i)));
  }
  return labels;
}

function renderCalendar(payload: any): void {
  const nav: HTMLElement | null = el('stats-calendar-nav');
  if (nav) {
    nav.innerHTML = `
      <button class="stats-cal-nav" type="button" data-cal-nav="prev" aria-label="${escapeAttr(t('ui.stats_calendar_prev'))}">
        <span class="icon icon-arrow-left"></span>
      </button>
      <span class="stats-cal-month">${escapeHtml(formatMonthLabel(calendarMonth))}</span>
      <button class="stats-cal-nav stats-cal-nav-next" type="button" data-cal-nav="next" aria-label="${escapeAttr(t('ui.stats_calendar_next'))}">
        <span class="icon icon-arrow-left"></span>
      </button>
      <button class="stats-cal-today" type="button" data-cal-nav="today">${escapeHtml(t('ui.stats_calendar_today'))}</button>
    `;
  }

  const host: HTMLElement | null = el('stats-calendar');
  if (host) {
    const dayMap: Map<string, number> = new Map();
    for (const day of payload.days || []) dayMap.set(day.date, day.totalSec);
    const year: number = calendarMonth.getFullYear();
    const month: number = calendarMonth.getMonth();
    const firstDay: Date = new Date(year, month, 1);
    const offset: number = (firstDay.getDay() + 6) % 7;
    const totalDays: number = new Date(year, month + 1, 0).getDate();
    let html: string = weekdayLabels().map((label: string) => `<span class="stats-cal-weekday">${escapeHtml(label)}</span>`).join('');
    for (let i = 0; i < offset; i++) html += '<span class="stats-cal-cell stats-cal-blank" aria-hidden="true"></span>';
    for (let day = 1; day <= totalDays; day++) {
      const key: string = `${year}-${pad(month + 1)}-${pad(day)}`;
      const seconds: number = dayMap.get(key) || 0;
      const classes: string[] = ['stats-cal-cell', `heat-${heatLevel(seconds)}`];
      if (key === todayKey()) classes.push('is-today');
      if (key === selectedDate) classes.push('is-selected');
      const title: string = `${formatLongDateKey(key)} · ${formatDuration(seconds)}`;
      html += `
        <button class="${classes.join(' ')}" type="button" data-date="${key}" title="${escapeAttr(title)}">
          <span class="stats-cal-day">${day}</span>
          ${seconds > 0 ? `<span class="stats-cal-time">${escapeHtml(formatCompactDuration(seconds))}</span>` : ''}
        </button>
      `;
    }
    html += `
      <span class="stats-cal-legend">
        <span>${escapeHtml(t('ui.stats_heat_less'))}</span>
        <i class="heat-1"></i><i class="heat-2"></i><i class="heat-3"></i><i class="heat-4"></i>
        <span>${escapeHtml(t('ui.stats_heat_more'))}</span>
      </span>
    `;
    host.innerHTML = html;
  }

  const detail: HTMLElement | null = el('stats-calendar-detail');
  if (detail) {
    if (!selectedDate) {
      detail.innerHTML = `<div class="stats-day-placeholder">${escapeHtml(t('ui.stats_pick_a_day'))}</div>`;
      return;
    }
    const day: any = (payload.days || []).find((item: any) => item.date === selectedDate);
    const head: string = `
      <div class="stats-day-head">
        <span class="stats-day-date">${escapeHtml(formatLongDateKey(selectedDate))}</span>
        <span class="stats-day-total${day ? '' : ' is-empty'}">${escapeHtml(day ? t('ui.stats_day_total', { time: formatDuration(day.totalSec) }) : t('ui.stats_no_play_this_day'))}</span>
      </div>
    `;
    if (!day) {
      detail.innerHTML = head;
      return;
    }
    const labels: Map<string, string> = instanceLabels(payload);
    const maxSeconds: number = day.items.reduce((max: number, item: any) => Math.max(max, item.sec), 0);
    const rows: string = day.items.map((item: any) => {
      const label: string = labels.get(item.key) || item.key.slice(item.key.lastIndexOf('|') + 1) || t('ui.stats_shared_instance');
      const width: number = maxSeconds > 0 ? Math.max(6, Math.round((item.sec / maxSeconds) * 100)) : 0;
      return `
        <div class="stats-day-row">
          <span class="stats-day-name">${escapeHtml(label)}</span>
          <span class="stats-day-bar"><i style="width:${width}%"></i></span>
          <span class="stats-day-sec">${escapeHtml(formatDuration(item.sec))}</span>
        </div>
      `;
    }).join('');
    detail.innerHTML = `${head}<div class="stats-day-rows">${rows}</div>`;
  }
}

function renderRankings(payload: any): void {
  const instances: any[] = payload.instances || [];
  const instanceHost: HTMLElement | null = el('stats-instance-list');
  if (instanceHost) {
    if (!instances.length) {
      instanceHost.innerHTML = `<div class="stats-empty">${escapeHtml(t('ui.stats_no_records'))}</div>`;
    } else {
      const rows: any[] = showAllInstances ? instances : instances.slice(0, 5);
      instanceHost.innerHTML = rows.map((row: any) => `
        <div class="stats-rank-row">
          <div class="stats-rank-info">
            <div class="stats-rank-name">
              ${escapeHtml(displayInstanceName(row))}
              ${row.removed ? `<span class="stats-tag">${escapeHtml(t('ui.stats_removed_instance'))}</span>` : ''}
            </div>
            <div class="stats-rank-meta">${row.lastAt ? escapeHtml(t('ui.stats_last_played', { date: formatDate(row.lastAt) })) : ''}</div>
          </div>
          <div class="stats-rank-side">${escapeHtml(formatDuration(row.totalSec))}</div>
        </div>
      `).join('');
    }
  }
  const instanceMore: HTMLElement | null = el('stats-instances-more');
  if (instanceMore) {
    const more: boolean = instances.length > 5;
    instanceMore.classList.toggle('hidden', !more);
    instanceMore.dataset.statsMore = 'instances';
    if (more) instanceMore.textContent = t(showAllInstances ? 'ui.stats_show_less' : 'ui.stats_show_all', { count: instances.length });
  }

  const saves: any[] = payload.saves || [];
  const saveHost: HTMLElement | null = el('stats-save-list');
  if (saveHost) {
    if (!saves.length) {
      saveHost.innerHTML = `<div class="stats-empty">${escapeHtml(t('ui.stats_no_records'))}</div>`;
    } else {
      const rows: any[] = showAllSaves ? saves : saves.slice(0, 5);
      saveHost.innerHTML = rows.map((row: any) => `
        <div class="stats-rank-row">
          <div class="stats-rank-info">
            <div class="stats-rank-name">${escapeHtml(row.name)}</div>
            <div class="stats-rank-meta">${escapeHtml(displayInstanceName(row))}${row.lastAt ? ` · ${escapeHtml(formatDate(row.lastAt))}` : ''}</div>
          </div>
          <div class="stats-rank-side">${escapeHtml(formatDuration(row.sec))}</div>
        </div>
      `).join('');
    }
  }
  const saveMore: HTMLElement | null = el('stats-saves-more');
  if (saveMore) {
    const more: boolean = saves.length > 5;
    saveMore.classList.toggle('hidden', !more);
    saveMore.dataset.statsMore = 'saves';
    if (more) saveMore.textContent = t(showAllSaves ? 'ui.stats_show_less' : 'ui.stats_show_all', { count: saves.length });
  }
}

function progressText(id: string, metric: string, current: number, target: number): string {
  if (metric === 'sessions') {
    return t('ui.stats_progress_launches', { current: Math.min(current, target), target });
  }
  if (metric === 'streakDays') {
    return t('ui.stats_progress_days', { current: Math.min(current, target), target });
  }
  return t('ui.stats_progress_hours', {
    current: formatHours(Math.min(current, target)),
    target: formatHours(target)
  });
}

function renderAchievements(payload: any): void {
  const head: HTMLElement | null = el('stats-achievement-head');
  const grid: HTMLElement | null = el('stats-achievement-grid');
  if (!head || !grid) return;
  const states: Map<string, any> = new Map();
  for (const item of payload.achievements || []) states.set(item.id, item);
  let unlockedCount: number = 0;
  for (const item of payload.achievements || []) {
    if (item.unlockedAt != null) unlockedCount += 1;
  }
  head.innerHTML = `
    <div class="stats-achievement-count">${escapeHtml(t('ui.stats_unlocked_count', { unlocked: unlockedCount, total: ACHIEVEMENTS.length }))}</div>
    <div class="stats-achievement-note">${escapeHtml(t('ui.stats_achievements_note'))}</div>
  `;
  grid.innerHTML = ACHIEVEMENTS.map((achievement) => {
    const state: any = states.get(achievement.id) || {};
    const unlocked: boolean = state.unlockedAt != null;
    const current: number = Math.min(Number(state.current) || 0, achievement.target);
    const percent: number = Math.min(100, Math.max(0, Math.round((current / achievement.target) * 100)));
    const progress: string = unlocked
      ? `<span class="stats-achievement-date">${escapeHtml(t('ui.stats_unlocked_on', { date: formatDate(Number(state.unlockedAt)) }))}</span>`
      : `
        <span class="stats-achievement-progress-text">${escapeHtml(progressText(achievement.id, achievement.metric, current, achievement.target))}</span>
        <span class="stats-achievement-bar"><i style="width:${percent}%"></i></span>
      `;
    return `
      <div class="stats-achievement${unlocked ? ' is-unlocked' : ''}">
        <span class="stats-achievement-icon"><span class="icon icon-${achievement.icon}"></span></span>
        <div class="stats-achievement-body">
          <div class="stats-achievement-name">${escapeHtml(t(`ui.stats_ach_${achievement.id}_name`))}</div>
          <div class="stats-achievement-desc">${escapeHtml(t(`ui.stats_ach_${achievement.id}_desc`))}</div>
          <div class="stats-achievement-progress">${progress}</div>
        </div>
      </div>
    `;
  }).join('');
}

function renderOverlay(): void {
  if (!overlayOpen) return;
  const payload: any = lastStats;
  if (!payload) return;
  const note: HTMLElement | null = el('stats-recording-note');
  if (note) note.classList.toggle('hidden', statsSettings().record);
  const overview: HTMLElement | null = el('stats-overview');
  const achievements: HTMLElement | null = el('stats-achievements-section');
  el('stats-tab-overview')?.classList.toggle('active', activeTab === 'overview');
  el('stats-tab-achievements')?.classList.toggle('active', activeTab === 'achievements');
  if (overview) overview.classList.toggle('hidden', activeTab !== 'overview');
  if (achievements) achievements.classList.toggle('hidden', activeTab !== 'achievements');
  if (activeTab === 'overview') {
    renderSummary(payload);
    renderTodayCards(payload);
    renderCalendar(payload);
    renderRankings(payload);
  } else {
    renderAchievements(payload);
  }
}

async function openStatsOverlay(tab: 'overview' | 'achievements' = 'overview'): Promise<void> {
  if (!lastStats) await refreshStats();
  if (!lastStats) return;
  activeTab = tab;
  if (!selectedDate) {
    const days: any[] = lastStats.days || [];
    const latest: string = days.length ? days[days.length - 1].date : todayKey();
    selectedDate = latest;
    const date: Date = keyToDate(latest) || new Date();
    calendarMonth = new Date(date.getFullYear(), date.getMonth(), 1);
  }
  overlayOpen = true;
  el('stats-overlay')?.classList.remove('hidden');
  renderOverlay();
}

function closeStatsOverlay(): void {
  if (!overlayOpen) return;
  overlayOpen = false;
  el('stats-overlay')?.classList.add('hidden');
}

function handleOverlayClick(event: Event): void {
  const target: HTMLElement | null = event.target as HTMLElement | null;
  if (!target) return;
  const navButton: HTMLElement | null = target.closest('[data-cal-nav]') as HTMLElement | null;
  if (navButton) {
    const action: string = navButton.dataset.calNav || '';
    if (action === 'prev') {
      calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1);
      selectedDate = null;
    } else if (action === 'next') {
      calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
      selectedDate = null;
    } else if (action === 'today') {
      const now: Date = new Date();
      calendarMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      selectedDate = todayKey();
    }
    renderOverlay();
    return;
  }
  const cell: HTMLElement | null = target.closest('[data-date]') as HTMLElement | null;
  if (cell) {
    selectedDate = cell.dataset.date || null;
    renderOverlay();
    return;
  }
  const more: HTMLElement | null = target.closest('[data-stats-more]') as HTMLElement | null;
  if (more) {
    if (more.dataset.statsMore === 'instances') showAllInstances = !showAllInstances;
    else showAllSaves = !showAllSaves;
    renderOverlay();
  }
}

async function clearStatistics(): Promise<void> {
  const first: boolean = await showDialog({
    type: 'confirm',
    title: t('ui.stats_clear_title'),
    message: t('ui.stats_clear_message'),
    confirmText: t('ui.stats_clear_continue'),
    cancelText: t('ui.cancel')
  });
  if (!first) return;
  const second: boolean = await showDialog({
    type: 'confirm',
    title: t('ui.stats_clear_title'),
    message: t('ui.stats_clear_confirm'),
    confirmText: t('ui.stats_clear_confirm_button'),
    cancelText: t('ui.cancel')
  });
  if (!second) return;
  try {
    const result: any = await window.gpcl.clearStats();
    if (result && result.success) {
      showToast(t('ui.stats_cleared'), '', 'success');
      showAllInstances = false;
      showAllSaves = false;
      selectedDate = null;
      await refreshStats();
    } else {
      showToast(t('ui.stats_clear_failed'), '', 'error');
    }
  } catch {
    showToast(t('ui.stats_clear_failed'), '', 'error');
  }
}

function playChime(step: number): void {
  try {
    const Ctor: any = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return;
    if (!audioContext) audioContext = new Ctor();
    const context: AudioContext = audioContext;
    if (context.state === 'suspended') void context.resume();
    const now: number = context.currentTime;
    const notes: number[] = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
    const oscillator: OscillatorNode = context.createOscillator();
    const gain: GainNode = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.value = notes[Math.min(notes.length - 1, Math.max(0, step))];
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.55);
  } catch {}
}

function wait(ms: number): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function achievementCard(id: string): HTMLElement {
  const def: any = ACHIEVEMENTS.find((item: any) => item.id === id);
  const node: HTMLElement = document.createElement('div');
  node.className = 'achievement-toast achievement-toast-item';
  node.innerHTML = `
    <span class="achievement-toast-icon"><span class="icon icon-${def ? def.icon : 'star'}"></span></span>
    <span class="achievement-toast-text">
      <span class="achievement-toast-label">${escapeHtml(t('ui.stats_achievement_unlocked'))}</span>
      <span class="achievement-toast-name">${escapeHtml(t(`ui.stats_ach_${id}_name`))}</span>
    </span>
  `;
  return node;
}

function summaryCard(backfill: any): HTMLElement {
  const node: HTMLElement = document.createElement('div');
  node.className = 'achievement-toast achievement-toast-summary';
  const lines: string[] = [
    t('ui.stats_backfill_summary', { sessions: backfill.sessions, time: formatDuration(backfill.seconds) })
  ];
  if (Number(backfill.achievements) > 0) {
    lines.push(t('ui.stats_backfill_unlocked', { count: backfill.achievements }));
  }
  node.innerHTML = `
    <span class="achievement-toast-icon"><span class="icon icon-star"></span></span>
    <span class="achievement-toast-text">
      <span class="achievement-toast-label">${escapeHtml(t('ui.stats_backfill_title'))}</span>
      <span class="achievement-toast-name">${escapeHtml(lines[0])}</span>
      ${lines[1] ? `<span class="achievement-toast-extra">${escapeHtml(lines[1])}</span>` : ''}
    </span>
  `;
  return node;
}

async function displayStack(showIds: string[], backfill: any, settings: any): Promise<void> {
  const container: HTMLElement | null = el('achievement-stack');
  if (!container) {
    notificationShowing = false;
    return;
  }
  const token: number = ++stackToken;
  container.innerHTML = '';
  const totalItems: number = showIds.length + (backfill ? 1 : 0) + (!backfill && showIds.length > 1 ? 1 : 0);
  container.classList.toggle('is-dense', totalItems >= 9);
  try {
    if (backfill) {
      if (token !== stackToken) return;
      container.appendChild(summaryCard(backfill));
      await wait(180);
      if (token !== stackToken) return;
    }
    if (!backfill && showIds.length > 1) {
      const heading: HTMLElement = document.createElement('div');
      heading.className = 'achievement-stack-heading';
      heading.textContent = t('ui.stats_unlocked_many', { count: showIds.length });
      container.appendChild(heading);
      await wait(80);
      if (token !== stackToken) return;
    }
    let soundStep: number = 0;
    for (const id of showIds) {
      if (token !== stackToken) return;
      container.appendChild(achievementCard(id));
      if (settings.achievementSound !== false) playChime(soundStep++);
      await wait(140);
      if (token !== stackToken) return;
    }
    const hold: number = showIds.length > 1 || backfill ? 5200 : 4200;
    await wait(hold);
    if (token !== stackToken) return;
    const nodes: Element[] = Array.from(container.children).reverse();
    for (const node of nodes) {
      if (token !== stackToken) return;
      node.classList.add('is-leaving');
      await wait(70);
    }
    await wait(320);
    if (token !== stackToken) return;
    container.innerHTML = '';
    container.classList.remove('is-dense');
  } finally {
    if (token === stackToken) {
      notificationShowing = false;
      setTimeout(() => { void refreshStats(); }, 0);
    }
  }
}

function dismissAchievementStack(): void {
  if (!notificationShowing) return;
  stackToken++;
  const container: HTMLElement | null = el('achievement-stack');
  if (container) {
    container.innerHTML = '';
    container.classList.remove('is-dense');
  }
  notificationShowing = false;
  setTimeout(() => { void refreshStats(); }, 0);
}

async function acknowledge(achievementIds: string[], backfill: boolean): Promise<void> {
  try {
    await window.gpcl.ackStatsNotifications({ achievementIds, backfill });
  } catch {}
}

async function handlePending(): Promise<void> {
  const payload: any = lastStats;
  if (!payload || !payload.pending) return;
  const pendingIds: string[] = Array.isArray(payload.pending.achievements) ? payload.pending.achievements.slice() : [];
  const backfill: any = payload.pending.backfill || null;
  if (!pendingIds.length && !backfill) return;
  const settings = statsSettings();
  const suppressed: boolean = !settings.record || settings.display === 'off';

  if (suppressed || (!settings.achievementNotify && !backfill)) {
    await acknowledge(pendingIds, Boolean(backfill));
    payload.pending = { achievements: [], backfill: null };
    return;
  }
  if (document.visibilityState === 'hidden') return;
  if (notificationShowing) return;

  notificationShowing = true;
  try {
    await acknowledge(pendingIds, Boolean(backfill));
  } catch {}
  payload.pending = { achievements: [], backfill: null };
  const showIds: string[] = settings.achievementNotify ? pendingIds : [];
  void displayStack(showIds, backfill, settings);
}

async function refreshStats(): Promise<void> {
  const seq: number = ++refreshSeq;
  let payload: any;
  try {
    payload = await window.gpcl.getStats();
  } catch {
    return;
  }
  if (seq !== refreshSeq) return;
  if (!payload || payload.error) return;
  lastStats = payload;
  renderHome();
  renderOverlay();
  await handlePending();
}

async function waitForBootSplash(): Promise<void> {
  if (!document.getElementById('boot-splash')) return;
  await new Promise<void>((resolve) => {
    const timer: number = window.setInterval(() => {
      if (!document.getElementById('boot-splash')) {
        window.clearInterval(timer);
        resolve();
      }
    }, 100);
    window.setTimeout(() => {
      window.clearInterval(timer);
      resolve();
    }, 5000);
  });
}

async function init(): Promise<void> {
  initCustomSelect('settings-stats-display', (value: string) => { void saveDisplay(value); });

  const record: HTMLInputElement | null = el<HTMLInputElement>('stats-record-toggle');
  const notify: HTMLInputElement | null = el<HTMLInputElement>('stats-notify-toggle');
  const sound: HTMLInputElement | null = el<HTMLInputElement>('stats-sound-toggle');

  record?.addEventListener('change', async (): Promise<void> => {
    await saveStatsSettings({ record: record.checked });
    await reloadSettings();
    await refreshStats();
  });
  notify?.addEventListener('change', async (): Promise<void> => {
    await saveStatsSettings({ achievementNotify: notify.checked });
    await reloadSettings();
    await refreshStats();
  });
  sound?.addEventListener('change', async (): Promise<void> => {
    await saveStatsSettings({ achievementSound: sound.checked });
    await reloadSettings();
    await refreshStats();
  });

  el('stats-open-button')?.addEventListener('click', () => { void openStatsOverlay('overview'); });
  el('stats-clear-button')?.addEventListener('click', () => { void clearStatistics(); });
  el('home-stats-line')?.addEventListener('click', () => { void openStatsOverlay('overview'); });
  el('home-stats-card')?.addEventListener('click', () => { void openStatsOverlay('overview'); });
  el('stats-back')?.addEventListener('click', closeStatsOverlay);
  el('stats-tab-overview')?.addEventListener('click', () => {
    activeTab = 'overview';
    renderOverlay();
  });
  el('stats-tab-achievements')?.addEventListener('click', () => {
    activeTab = 'achievements';
    renderOverlay();
  });
  el('stats-overlay')?.addEventListener('click', handleOverlayClick);
  el('achievement-stack')?.addEventListener('click', dismissAchievementStack);

  for (const id of ['menu-launch', 'menu-download', 'menu-settings']) {
    el(id)?.addEventListener('click', closeStatsOverlay);
  }

  document.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    const dialog: HTMLElement | null = el('dialog-overlay');
    if (dialog && !dialog.classList.contains('hidden')) return;
    if (overlayOpen) {
      closeStatsOverlay();
      return;
    }
    if (notificationShowing) dismissAchievementStack();
  });

  window.gpcl.onStatsChanged?.(() => { void refreshStats(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void refreshStats();
  });
  window.addEventListener('focus', () => { void refreshStats(); });

  await reloadSettings();
  await waitForBootSplash();
  await refreshStats();
}

void init();
