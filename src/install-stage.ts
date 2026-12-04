/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

import { BrowserWindow } from 'electron';

import { writeLog } from './config';
import { CHANNELS } from './ipc-channels';
import { translateText } from './i18n';

/** 安装阶段提示：写日志 + 广播给渲染层，安装器和整合包共用一套 */
export function writeInstallStage(prefix: string, message: string): void {
  const localized: string = translateText(message);
  writeLog(`${prefix} ${localized}`);
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(CHANNELS.installStage, { message: localized });
  }
}
