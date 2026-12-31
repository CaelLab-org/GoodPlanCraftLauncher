/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

/**
 * 主进程和渲染层共用的纯函数。这里只放不依赖 electron / fs / DOM 的逻辑，
 * 避免同一套规则在多个模块里各写一份、改一边忘一边。
 */

/** "2-alpha-linux" 这类版本段只取前导数字 */
export function parseVersionPart(part: string): number {
  const match: RegExpMatchArray | null = String(part || '').match(/^(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

/** 标准版本比较：a > b 返回 1，a < b 返回 -1，相等返回 0 */
export function compareVersions(a: string, b: string): number {
  const partsA: string[] = String(a || '').split(/[.-]/);
  const partsB: string[] = String(b || '').split(/[.-]/);
  for (let i: number = 0; i < Math.max(partsA.length, partsB.length); i++) {
    const left: number = parseVersionPart(partsA[i] || '0');
    const right: number = parseVersionPart(partsB[i] || '0');
    if (left > right) return 1;
    if (left < right) return -1;
  }
  return 0;
}

/**
 * Windows 文件名清洗 + 重名避让。exists 由调用方注入，
 * 这样主进程的 GAME_DIR 逻辑不会渗进这个纯函数。
 */
export function sanitizeInstanceName(
  raw: string,
  fallback: string,
  exists: (name: string) => boolean,
  reservedSuffix: string
): string {
  let name: string = String(raw || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[.\s]+$/, '').trim();
  if (!name) name = fallback;
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) name = `${name}_${reservedSuffix}`;
  if (name.length > 64) name = name.slice(0, 64).trim();

  let candidate: string = name;
  let index: number = 2;
  while (exists(candidate)) {
    candidate = `${name} (${index})`;
    index += 1;
  }
  return candidate;
}

/** CurseForge CDN 地址：模组用 edge，整合包用 mediafilez，路径规则一致 */
export function curseForgeCdnUrl(fileId: any, fileName: string, host: 'edge' | 'mediafilez' = 'edge'): string {
  const id: string = String(fileId || '');
  if (id.length < 4 || !fileName) return '';
  const domain: string = host === 'mediafilez' ? 'mediafilez.forgecdn.net' : 'edge.forgecdn.net';
  return `https://${domain}/files/${id.slice(0, 4)}/${id.slice(4)}/${encodeURIComponent(fileName)}`;
}

export function parseIni(text: string): any {
  const result: any = {};
  let currentSection: string | null = null;
  const lines = String(text || '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(';') || trimmed.startsWith('#')) {
      continue;
    }
    const sectionMatch = trimmed.match(/^\[(.+)\]$/);
    if (sectionMatch) {
      currentSection = sectionMatch[1].toLowerCase();
      if (!result[currentSection]) {
        result[currentSection] = {};
      }
      continue;
    }
    const keyValueMatch = trimmed.match(/^([^=]+)=(.*)$/);
    if (keyValueMatch && currentSection) {
      const key = keyValueMatch[1].trim();
      let value: any = keyValueMatch[2].trim();
      if (value.toLowerCase() === 'true') {
        value = true;
      } else if (value.toLowerCase() === 'false') {
        value = false;
      } else {
        const num = Number(value);
        if (!isNaN(num)) {
          value = num;
        }
      }
      result[currentSection][key] = value;
    }
  }
  return result;
}

export function stringifyIni(obj: any): string {
  let result = '';
  for (const [section, sectionData] of Object.entries(obj)) {
    result += `[${section}]\n`;
    for (const [key, value] of Object.entries(sectionData as Record<string, any>)) {
      result += `${key}=${value}\n`;
    }
    result += '\n';
  }
  return result.trim();
}

/** 语言选择器的搜索用：去掉大小写和变音符号 */
export function foldText(text: string): string {
  let value: string = (text || '').toLowerCase();
  if (value.normalize) value = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return value;
}

/** 版本对应的游戏版本号：自包含版本用 gpclMcVersion，继承版本用 inheritsFrom */
export function versionMcVersion(data: any, fallback: string = ''): string {
  return String(data?.gpclMcVersion || data?.inheritsFrom || data?.id || fallback);
}

/**
 * 把原版 JSON 和加载器 profile 合并成自包含版本 JSON（去掉 inheritsFrom）。
 * 库按「原版在前、加载器在后」合并，同名后覆盖前；arguments 与 resolveInheritsFrom 同一规则。
 */
export function mergeVersionProfile(base: any, profile: any, versionId: string, mcVersion: string): any {
  const merged: any = JSON.parse(JSON.stringify(base || {}));
  for (const key of Object.keys(profile || {})) {
    if (key === 'id' || key === 'inheritsFrom' || key === 'libraries' || key === 'arguments' || key === 'releaseTime' || key === 'time') {
      continue;
    }
    merged[key] = profile[key];
  }
  merged.id = versionId;
  merged.gpclMcVersion = mcVersion;
  delete merged.inheritsFrom;
  delete merged.jar;

  const libMap: Map<string, any> = new Map();
  for (const lib of base?.libraries || []) {
    if (lib?.name) libMap.set(String(lib.name), lib);
  }
  for (const lib of profile?.libraries || []) {
    if (lib?.name) libMap.set(String(lib.name), lib);
  }
  merged.libraries = Array.from(libMap.values());

  if (base?.arguments || profile?.arguments) {
    merged.arguments = merged.arguments || {};
    for (const key of ['game', 'jvm']) {
      const parentArgs: any[] = base?.arguments?.[key] || [];
      const childArgs: any[] = profile?.arguments?.[key] || [];
      if (parentArgs.length === 0 && childArgs.length === 0) continue;
      const childStrings: Set<string> = new Set(childArgs.filter((a: any) => typeof a === 'string'));
      merged.arguments[key] = parentArgs
        .filter((a: any) => typeof a !== 'string' || !childStrings.has(a))
        .concat(childArgs);
    }
  }
  return merged;
}
