/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

import fs from 'fs';
import path from 'path';

const dictionaryCache = new Map<string, Record<string, string> | null>();

/**
 * 主进程按需读取一份语言包。语言包不进 renderer bundle，由主进程读盘后
 * 通过 initialI18n / set-language 的返回值注入渲染层。
 */
export function loadLocaleDictionary(code: string): Record<string, string> | null {
  if (dictionaryCache.has(code)) return dictionaryCache.get(code) || null;
  try {
    const file: string = path.join(__dirname, 'i18n', 'locales', `${code}.json`);
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    const dictionary: Record<string, string> | null = parsed && typeof parsed === 'object' ? parsed as Record<string, string> : null;
    dictionaryCache.set(code, dictionary);
    return dictionary;
  } catch {
    dictionaryCache.set(code, null);
    return null;
  }
}
