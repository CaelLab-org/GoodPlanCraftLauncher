/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

import { t } from '../i18n';
import { escapeHtml, showDialog, showToast } from './dom';

type ModFilter = 'all' | 'enabled' | 'disabled' | 'updates';

const managerOverlay: HTMLElement | null = document.getElementById('mod-manager-overlay');
const managerVersion: HTMLElement | null = document.getElementById('mod-manager-version');
const managerHint: HTMLElement | null = document.getElementById('mod-manager-hint');
const managerStatus: HTMLElement | null = document.getElementById('mod-manager-status');
const managerList: HTMLElement | null = document.getElementById('mod-manager-list');
const installFileBtn: HTMLButtonElement | null = document.getElementById('mod-manager-install-file') as HTMLButtonElement | null;
const checkUpdatesBtn: HTMLButtonElement | null = document.getElementById('mod-manager-check-updates') as HTMLButtonElement | null;
const updateAllBtn: HTMLButtonElement | null = document.getElementById('mod-manager-update-all') as HTMLButtonElement | null;
const closeBtn: HTMLElement | null = document.getElementById('mod-manager-close');
const closeBottomBtn: HTMLElement | null = document.getElementById('mod-manager-close-bottom');
const filterButtons: HTMLButtonElement[] = Array.from(document.querySelectorAll('.mod-manager-filter')) as HTMLButtonElement[];

const LOADER_NAMES: Record<string, string> = {
  fabric: 'Fabric',
  forge: 'Forge',
  neoforge: 'NeoForge',
  quilt: 'Quilt'
};

let currentVersionId: string = '';
let currentRoot: string | undefined;
let mods: any[] = [];
let updates: Map<string, any> = new Map();
let activeFilter: ModFilter = 'all';
let busy: boolean = false;
let loadSeq: number = 0;
let isolated: boolean | null = null;

function setStatus(text: string): void {
  if (managerStatus) managerStatus.textContent = text;
}

function setHint(text: string | null): void {
  if (!managerHint) return;
  managerHint.classList.toggle('hidden', !text);
  managerHint.textContent = text || '';
}

function loaderText(loaders: any): string {
  if (!Array.isArray(loaders)) return '';
  return loaders.map((loader: any) => LOADER_NAMES[String(loader).toLowerCase()] || String(loader)).filter(Boolean).join(' / ');
}

function updatableMods(): any[] {
  return mods.filter((mod: any) => updates.has(mod.file));
}

function syncToolbar(): void {
  const canUpdate: number = updatableMods().length;
  if (updateAllBtn) updateAllBtn.classList.toggle('hidden', canUpdate === 0);
  if (installFileBtn) installFileBtn.disabled = busy;
  if (checkUpdatesBtn) checkUpdatesBtn.disabled = busy || mods.length === 0;
  if (updateAllBtn) updateAllBtn.disabled = busy;
  filterButtons.forEach((button: HTMLButtonElement) => { button.disabled = false; });
}

function render(): void {
  if (!managerList) return;
  let filtered: any[] = mods;
  if (activeFilter === 'enabled') filtered = mods.filter((mod: any) => mod.enabled);
  else if (activeFilter === 'disabled') filtered = mods.filter((mod: any) => !mod.enabled);
  else if (activeFilter === 'updates') filtered = mods.filter((mod: any) => updates.has(mod.file));

  if (filtered.length === 0) {
    let emptyText: string = t('ui.no_mods_installed');
    if (activeFilter === 'updates') emptyText = t('ui.up_to_date');
    else if (mods.length > 0) emptyText = t('ui.no_matching_mods');
    managerList.innerHTML = `<div class="mod-empty">${escapeHtml(emptyText)}</div>`;
    return;
  }

  managerList.innerHTML = '';
  for (const mod of filtered) {
    const update: any = updates.get(mod.file);
    const loader: string = loaderText(mod.loaders);
    const metaParts: string[] = [String(mod.file)];
    if (loader) metaParts.push(loader);
    metaParts.push(t(mod.enabled ? 'ui.enabled' : 'ui.disabled'));

    const row: HTMLDivElement = document.createElement('div');
    row.className = `mod-manager-row${mod.enabled ? '' : ' disabled'}`;
    row.dataset.file = String(mod.file);
    row.innerHTML = `
      <div class="mod-manager-icon"><span class="icon icon-box"></span></div>
      <div class="mod-manager-info">
        <div class="mod-manager-title">
          <span>${escapeHtml(mod.name || mod.file)}</span>
          ${mod.version ? `<span class="mod-manager-version">${escapeHtml(mod.version)}</span>` : ''}
          ${update ? `<span class="mod-manager-badge">${escapeHtml(t('ui.update_available'))}</span>` : ''}
        </div>
        <div class="mod-manager-meta" title="${escapeHtml(mod.description || '')}">${escapeHtml(metaParts.join(' · '))}</div>
      </div>
      <div class="mod-manager-actions">
        ${update ? `<button class="mod-manager-update-btn" type="button" title="${escapeHtml(update.versionNumber || '')}">${escapeHtml(t('ui.update'))}</button>` : ''}
        <label class="toggle-switch">
          <input type="checkbox" ${mod.enabled ? 'checked' : ''}>
          <span class="slider"></span>
        </label>
        <button class="mod-manager-delete-btn" type="button" title="${escapeHtml(t('ui.delete_mod'))}"><span class="icon icon-trash"></span></button>
      </div>
    `;

    const toggle: HTMLInputElement | null = row.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
    if (toggle) toggle.addEventListener('change', () => void toggleMod(mod, toggle));
    const deleteButton: HTMLElement | null = row.querySelector('.mod-manager-delete-btn');
    if (deleteButton) deleteButton.addEventListener('click', () => void deleteMod(mod));
    const updateButton: HTMLElement | null = row.querySelector('.mod-manager-update-btn');
    if (updateButton) updateButton.addEventListener('click', () => void updateMod(mod, updateButton as HTMLButtonElement));

    managerList.appendChild(row);
  }
}

async function refreshList(): Promise<void> {
  if (!currentVersionId) return;
  const seq: number = ++loadSeq;
  let result: any;
  try {
    result = await window.gpcl.modsList({ versionId: currentVersionId, root: currentRoot });
  } catch (error: any) {
    result = { success: false, error: error?.message };
  }
  if (seq !== loadSeq) return;

  if (!result?.success) {
    mods = [];
    updates = new Map();
    isolated = null;
    setHint(null);
    setStatus(result?.error || t('ui.unknown_error'));
    render();
    syncToolbar();
    return;
  }

  mods = Array.isArray(result.mods) ? result.mods : [];
  isolated = result.isolated === null || result.isolated === undefined ? null : Boolean(result.isolated);
  const present: Set<string> = new Set(mods.map((mod: any) => String(mod.file)));
  updates = new Map(Array.from(updates.entries()).filter(([file]) => present.has(file)));
  setHint(isolated === false ? t('ui.mods_shared_without_isolation') : null);
  setStatus(t('ui.mods_installed_count', { count: mods.length }));
  render();
  syncToolbar();
}

async function toggleMod(mod: any, checkbox: HTMLInputElement): Promise<void> {
  const desired: boolean = checkbox.checked;
  const oldFile: string = String(mod.file);
  checkbox.disabled = true;
  try {
    const result: any = await window.gpcl.modsSetEnabled({
      versionId: currentVersionId,
      root: currentRoot,
      file: oldFile,
      enabled: desired
    });
    if (result?.success) {
      mod.enabled = desired;
      if (result.file) mod.file = String(result.file);
      const pendingUpdate: any = updates.get(oldFile);
      if (pendingUpdate && mod.file !== oldFile) {
        updates.delete(oldFile);
        updates.set(mod.file, pendingUpdate);
      }
      render();
      syncToolbar();
    } else {
      checkbox.checked = mod.enabled;
      showToast('ui.failed', result?.error || t('ui.unknown_error'), 'error', 'mod-toggle-failed');
    }
  } catch (error: any) {
    checkbox.checked = mod.enabled;
    showToast('ui.failed', error?.message || t('ui.unknown_error'), 'error', 'mod-toggle-failed');
  } finally {
    checkbox.disabled = false;
  }
}

async function deleteMod(mod: any): Promise<void> {
  const name: string = String(mod.name || mod.file);
  const confirmed: boolean = await showDialog({
    type: 'confirm',
    title: t('ui.delete_mod'),
    message: t('ui.delete_mod_message', { name })
  });
  if (!confirmed) return;
  try {
    const result: any = await window.gpcl.modsDelete({
      versionId: currentVersionId,
      root: currentRoot,
      file: String(mod.file)
    });
    if (result?.success) {
      mods = mods.filter((item: any) => item !== mod);
      updates.delete(String(mod.file));
      render();
      syncToolbar();
      setStatus(t('ui.mods_installed_count', { count: mods.length }));
      showToast('ui.deleted', name, 'success', 'mod-deleted');
    } else {
      showToast('ui.failed', result?.error || t('ui.unknown_error'), 'error', 'mod-delete-failed');
    }
  } catch (error: any) {
    showToast('ui.failed', error?.message || t('ui.unknown_error'), 'error', 'mod-delete-failed');
  }
}

async function updateMod(mod: any, button: HTMLButtonElement | null): Promise<void> {
  const update: any = updates.get(String(mod.file));
  if (!update || busy) return;
  busy = true;
  if (button) button.disabled = true;
  syncToolbar();
  setStatus(t('ui.installing'));
  try {
    const result: any = await window.gpcl.modsUpdateInstalled({
      versionId: currentVersionId,
      root: currentRoot,
      file: String(mod.file),
      projectId: String(update.projectId || ''),
      modVersionId: String(update.versionId || '')
    });
    if (result?.success) {
      updates.delete(String(mod.file));
      showToast('ui.installation_complete', String(update.versionNumber || update.fileName || mod.name || ''), 'success', 'mod-updated');
      await refreshList();
    } else {
      showToast('ui.installation_failed', result?.error || t('ui.unknown_error'), 'error', 'mod-update-failed');
      if (button) button.disabled = false;
    }
  } catch (error: any) {
    showToast('ui.installation_failed', error?.message || t('ui.unknown_error'), 'error', 'mod-update-failed');
    if (button) button.disabled = false;
  } finally {
    busy = false;
    syncToolbar();
  }
}

async function updateAllMods(): Promise<void> {
  const targets: any[] = updatableMods();
  if (targets.length === 0 || busy) return;
  busy = true;
  syncToolbar();
  setStatus(t('ui.installing'));
  let succeeded: number = 0;
  let lastError: string = '';
  for (const mod of targets) {
    const update: any = updates.get(String(mod.file));
    if (!update) continue;
    try {
      const result: any = await window.gpcl.modsUpdateInstalled({
        versionId: currentVersionId,
        root: currentRoot,
        file: String(mod.file),
        projectId: String(update.projectId || ''),
        modVersionId: String(update.versionId || '')
      });
      if (result?.success) {
        succeeded++;
        updates.delete(String(mod.file));
      } else {
        lastError = result?.error || lastError;
      }
    } catch (error: any) {
      lastError = error?.message || lastError;
    }
  }
  busy = false;
  await refreshList();
  if (succeeded > 0) {
    showToast('ui.installation_complete', t('ui.installed_files_count', { count: succeeded }), 'success', 'mods-updated');
  }
  if (lastError) {
    showToast('ui.installation_failed', lastError, 'error', 'mod-update-all-failed');
  }
  syncToolbar();
}

async function installFromFile(): Promise<void> {
  if (busy) return;
  busy = true;
  syncToolbar();
  try {
    const result: any = await window.gpcl.modsInstallFiles({ versionId: currentVersionId, root: currentRoot });
    if (result?.cancelled) return;
    if (result?.success) {
      await refreshList();
      showToast('ui.installation_complete', t('ui.installed_files_count', { count: (result.files || []).length }), 'success', 'mods-installed');
    } else {
      showToast('ui.installation_failed', result?.error || t('ui.unknown_error'), 'error', 'mod-install-files-failed');
    }
  } catch (error: any) {
    showToast('ui.installation_failed', error?.message || t('ui.unknown_error'), 'error', 'mod-install-files-failed');
  } finally {
    busy = false;
    syncToolbar();
  }
}

async function checkUpdates(): Promise<void> {
  if (busy || !currentVersionId) return;
  if (mods.length === 0) {
    setStatus(t('ui.no_mods_installed'));
    return;
  }
  busy = true;
  syncToolbar();
  setStatus(t('ui.checking'));
  try {
    const result: any = await window.gpcl.modsCheckUpdates({ versionId: currentVersionId, root: currentRoot });
    if (!result?.success) {
      const message: string = result?.error || t('ui.unknown_error');
      setStatus(message);
      showToast('ui.could_not_check_for_updates', message, 'error', 'mod-update-check-failed');
      return;
    }
    updates = new Map();
    for (const item of result.results || []) {
      if (item?.hasUpdate && item.update) updates.set(String(item.file), item.update);
    }
    render();
    syncToolbar();
    if (result.updates > 0) {
      setStatus(t('ui.count_new_version_s_available', { count: result.updates }));
    } else if (result.unknown > 0) {
      setStatus(t('ui.mod_update_unknown_count', { count: result.unknown }));
    } else {
      setStatus(t('ui.up_to_date'));
    }
  } catch (error: any) {
    showToast('ui.could_not_check_for_updates', error?.message || t('ui.unknown_error'), 'error', 'mod-update-check-failed');
  } finally {
    busy = false;
    syncToolbar();
  }
}

function closeModManager(): void {
  if (managerOverlay) managerOverlay.classList.add('hidden');
  loadSeq++;
  currentVersionId = '';
  currentRoot = undefined;
  mods = [];
  updates = new Map();
  busy = false;
  isolated = null;
  setHint(null);
}

export async function openModManager(versionId: string, root?: string): Promise<void> {
  if (!managerOverlay) return;
  currentVersionId = versionId;
  currentRoot = root;
  updates = new Map();
  activeFilter = 'all';
  busy = false;
  isolated = null;
  mods = [];
  setHint(null);
  if (managerVersion) managerVersion.textContent = `${t('ui.version')}: ${versionId}`;
  filterButtons.forEach((button: HTMLButtonElement) => button.classList.toggle('active', button.dataset.filter === 'all'));
  managerOverlay.classList.remove('hidden');
  setStatus(t('ui.loading'));
  render();
  syncToolbar();
  await refreshList();
}

if (closeBtn) closeBtn.addEventListener('click', closeModManager);
if (closeBottomBtn) closeBottomBtn.addEventListener('click', closeModManager);
if (installFileBtn) installFileBtn.addEventListener('click', () => void installFromFile());
if (checkUpdatesBtn) checkUpdatesBtn.addEventListener('click', () => void checkUpdates());
if (updateAllBtn) updateAllBtn.addEventListener('click', () => void updateAllMods());
for (const button of filterButtons) {
  button.addEventListener('click', () => {
    activeFilter = (button.dataset.filter || 'all') as ModFilter;
    filterButtons.forEach((item: HTMLButtonElement) => item.classList.toggle('active', item === button));
    render();
  });
}
