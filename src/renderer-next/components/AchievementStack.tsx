import { t } from '../../i18n';
import { ACHIEVEMENTS } from '../../stats-achievements';
import { formatDuration, type StatsBackfill } from '../lib/stats';

export type AchievementStackEntry =
  | { key: string; kind: 'summary'; backfill: StatsBackfill }
  | { key: string; kind: 'heading'; count: number }
  | { key: string; kind: 'achievement'; id: string };

interface AchievementStackProps {
  entries: AchievementStackEntry[];
  dense: boolean;
  leaving: string[];
  onDismiss(): void;
}

export function AchievementStack({ entries, dense, leaving, onDismiss }: AchievementStackProps) {
  return (
    <div
      id="achievement-stack"
      className={`achievement-stack${dense ? ' is-dense' : ''}`}
      aria-live="polite"
      onClick={onDismiss}
    >
      {entries.map((entry) => {
        if (entry.kind === 'heading') {
          return (
            <div
              key={entry.key}
              className={`achievement-stack-heading${leaving.includes(entry.key) ? ' is-leaving' : ''}`}
            >
              {t('ui.stats_unlocked_many', { count: entry.count })}
            </div>
          );
        }
        if (entry.kind === 'summary') {
          const { backfill } = entry;
          return (
            <div
              key={entry.key}
              className={`achievement-toast achievement-toast-summary${leaving.includes(entry.key) ? ' is-leaving' : ''}`}
            >
              <span className="achievement-toast-icon"><span className="icon icon-star" /></span>
              <span className="achievement-toast-text">
                <span className="achievement-toast-label">{t('ui.stats_backfill_title')}</span>
                <span className="achievement-toast-name">
                  {t('ui.stats_backfill_summary', {
                    sessions: backfill.sessions,
                    time: formatDuration(backfill.seconds),
                  })}
                </span>
                {Number(backfill.achievements) > 0 && (
                  <span className="achievement-toast-extra">
                    {t('ui.stats_backfill_unlocked', { count: backfill.achievements })}
                  </span>
                )}
              </span>
            </div>
          );
        }
        const def: any = ACHIEVEMENTS.find((item: any) => item.id === entry.id);
        return (
          <div
            key={entry.key}
            className={`achievement-toast achievement-toast-item${leaving.includes(entry.key) ? ' is-leaving' : ''}`}
          >
            <span className="achievement-toast-icon">
              <span className={`icon icon-${def ? def.icon : 'star'}`} />
            </span>
            <span className="achievement-toast-text">
              <span className="achievement-toast-label">{t('ui.stats_achievement_unlocked')}</span>
              <span className="achievement-toast-name">{t(`ui.stats_ach_${entry.id}_name`)}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
