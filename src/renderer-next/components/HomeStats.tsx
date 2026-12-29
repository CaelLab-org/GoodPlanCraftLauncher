import { t } from '../../i18n';
import {
  displayInstanceName,
  formatDuration,
  formatShortDate,
  heatLevel,
  keyToDate,
  offsetDayKey,
  statsSettingsFrom,
  todayKey,
} from '../lib/stats';
import { useSettings } from '../state/settings';
import { useStats } from '../state/stats';

export function HomeStats() {
  const { stats, openOverlay } = useStats();
  const { settings } = useSettings();
  const options = statsSettingsFrom(settings);
  const enabled = Boolean(stats && options.record && options.display !== 'off' && stats.sessions > 0);
  const showLine = enabled && options.display === 'low';
  const showCard = enabled && options.display !== 'low';
  const dayMap: Map<string, number> = new Map();
  for (const day of stats?.days || []) dayMap.set(day.date, day.totalSec);

  const heatCells = [];
  for (let i = 13; i >= 0; i--) {
    const key = offsetDayKey(-i);
    const seconds = dayMap.get(key) || 0;
    const date = keyToDate(key);
    const title = `${date ? formatShortDate(date.getTime()) : key} · ${formatDuration(seconds)}`;
    heatCells.push(
      <span
        key={key}
        className={`home-heat-cell heat-${heatLevel(seconds)}${key === todayKey() ? ' is-today' : ''}`}
        title={title}
      />,
    );
  }

  return (
    <div id="home-stats" className={`home-stats${enabled ? '' : ' hidden'}`}>
      <button
        id="home-stats-line"
        className={`home-stats-line${showLine ? '' : ' hidden'}`}
        type="button"
        onClick={() => void openOverlay('overview')}
      >
        <span id="home-stats-line-text" className="home-stats-line-text">
          {stats
            ? t('ui.stats_home_line', {
                total: formatDuration(stats.totalSec),
                today: formatDuration(stats.today),
              })
            : ''}
        </span>
        <span className="home-stats-arrow icon icon-arrow-left" />
      </button>
      <button
        id="home-stats-card"
        className={`home-stats-card${showCard ? '' : ' hidden'}`}
        type="button"
        onClick={() => void openOverlay('overview')}
      >
        <span className="home-stats-card-head">
          <span className="home-stats-card-title">{t('ui.stats_title')}</span>
          <span className="home-stats-arrow icon icon-arrow-left" />
        </span>
        <span id="home-stats-card-total" className="home-stats-card-total">
          {stats ? formatDuration(stats.totalSec) : ''}
        </span>
        <span className="home-stats-card-sub">
          <span id="home-stats-card-today" className="home-stats-card-subitem">
            {stats ? t('ui.stats_home_today', { time: formatDuration(stats.today) }) : ''}
          </span>
          <span id="home-stats-card-week" className="home-stats-card-subitem">
            {stats ? t('ui.stats_home_week', { time: formatDuration(stats.week7) }) : ''}
          </span>
        </span>
        <span id="home-stats-card-heat" className="home-stats-heat">
          {heatCells}
        </span>
        <span
          id="home-stats-card-top"
          className={`home-stats-top${options.display === 'high' ? '' : ' hidden'}`}
        >
          {options.display === 'high'
            ? (stats?.instances || []).slice(0, 3).map((row, index) => (
                <span className="home-stats-top-row" key={`${row.key}-${index}`}>
                  <span className="home-stats-top-name">{displayInstanceName(row)}</span>
                  <span className="home-stats-top-value">{formatDuration(row.totalSec)}</span>
                </span>
              ))
            : null}
        </span>
      </button>
    </div>
  );
}
