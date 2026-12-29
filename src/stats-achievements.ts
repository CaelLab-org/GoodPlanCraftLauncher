/*
 * Copyright (c) 2026 Yunyun(云云) By 虚舟实验室(CaelLab) / CaelLabGameTS
 * Licensed under the CaelLab BY-SA Code License, Version 3
 * or any later version. https://www.caellab.com/license/cbs-v3.txt
 * Source: https://github.com/CaelLab-org/GoodPlanCraftLauncher
 * Project: https://gamets.caellab.com/gpcl/
 */

export type AchievementMetric = 'sessions' | 'playSeconds' | 'streakDays' | 'maxInstanceSeconds';

export interface AchievementDef {
  id: string;
  icon: string;
  metric: AchievementMetric;
  target: number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_launch', icon: 'spark', metric: 'sessions', target: 1 },
  { id: 'launches_10', icon: 'rocket', metric: 'sessions', target: 10 },
  { id: 'launches_100', icon: 'trophy', metric: 'sessions', target: 100 },
  { id: 'hours_1', icon: 'clock', metric: 'playSeconds', target: 3600 },
  { id: 'hours_10', icon: 'hourglass', metric: 'playSeconds', target: 36000 },
  { id: 'hours_100', icon: 'gem', metric: 'playSeconds', target: 360000 },
  { id: 'streak_7', icon: 'flame', metric: 'streakDays', target: 7 },
  { id: 'instance_20h', icon: 'medal', metric: 'maxInstanceSeconds', target: 72000 },
];
