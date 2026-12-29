import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../../i18n';
import { ACHIEVEMENTS } from '../../stats-achievements';
import {
  displayInstanceName,
  formatCompactDuration,
  formatDate,
  formatDuration,
  formatGameDays,
  formatHours,
  formatLongDateKey,
  formatMonthLabel,
  heatLevel,
  instanceLabels,
  keyToDate,
  pad,
  statsSettingsFrom,
  todayKey,
  weekdayLabels,
  type StatsPayload,
} from '../lib/stats';
import { useSettings } from '../state/settings';
import { useStats } from '../state/stats';

function progressText(metric: string, current: number, target: number): string {
  if (metric === 'sessions') {
    return t('ui.stats_progress_launches', { current: Math.min(current, target), target });
  }
  if (metric === 'streakDays') {
    return t('ui.stats_progress_days', { current: Math.min(current, target), target });
  }
  return t('ui.stats_progress_hours', {
    current: formatHours(Math.min(current, target)),
    target: formatHours(target),
  });
}

export function StatsOverlay() {
  const { stats, overlayOpen, activeTab, setActiveTab, closeOverlay } = useStats();
  const { settings } = useSettings();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [showAllInstances, setShowAllInstances] = useState(false);
  const [showAllSaves, setShowAllSaves] = useState(false);
  const statsRef = useRef<StatsPayload | null>(stats);
  statsRef.current = stats;

  useEffect(() => {
    if (!overlayOpen) return;
    if (selectedDate !== null) return;
    const payload = statsRef.current;
    if (!payload) return;
    const days = payload.days || [];
    const latest: string = days.length ? days[days.length - 1].date : todayKey();
    setSelectedDate(latest);
    const date: Date = keyToDate(latest) || new Date();
    setCalendarMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    // 打开面板时与旧版一样，只在尚未选过日期时定位到最近一天。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayOpen]);

  const recordOff = !statsSettingsFrom(settings).record;
  const payload = stats;
  const instances = payload?.instances || [];
  const saves = payload?.saves || [];
  const days = payload?.days || [];
  const achievements = payload?.achievements || [];
  const dayMap: Map<string, number> = new Map();
  for (const day of days) dayMap.set(day.date, day.totalSec);
  const selectedDay = selectedDate ? days.find((day) => day.date === selectedDate) || null : null;
  const labels: Map<string, string> = payload ? instanceLabels(payload) : new Map();
  const maxDaySeconds = selectedDay
    ? (selectedDay.items || []).reduce((max, item) => Math.max(max, item.sec), 0)
    : 0;

  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const firstDay = new Date(year, month, 1);
  const offset = (firstDay.getDay() + 6) % 7;
  const totalDays = new Date(year, month + 1, 0).getDate();
  const calendarCells: ReactNode[] = [];
  for (let i = 0; i < offset; i++) {
    calendarCells.push(<span className="stats-cal-cell stats-cal-blank" aria-hidden="true" key={`blank-${i}`} />);
  }
  for (let day = 1; day <= totalDays; day++) {
    const key = `${year}-${pad(month + 1)}-${pad(day)}`;
    const seconds = dayMap.get(key) || 0;
    const classes = ['stats-cal-cell', `heat-${heatLevel(seconds)}`];
    if (key === todayKey()) classes.push('is-today');
    if (key === selectedDate) classes.push('is-selected');
    const title = `${formatLongDateKey(key)} · ${formatDuration(seconds)}`;
    calendarCells.push(
      <button
        className={classes.join(' ')}
        type="button"
        data-date={key}
        title={title}
        key={key}
        onClick={() => setSelectedDate(key)}
      >
        <span className="stats-cal-day">{day}</span>
        {seconds > 0 && <span className="stats-cal-time">{formatCompactDuration(seconds)}</span>}
      </button>,
    );
  }

  const moveCalendar = (action: 'prev' | 'next' | 'today'): void => {
    if (action === 'prev') {
      setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1));
      setSelectedDate(null);
    } else if (action === 'next') {
      setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1));
      setSelectedDate(null);
    } else {
      const now = new Date();
      setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
      setSelectedDate(todayKey());
    }
  };

  let unlockedCount = 0;
  for (const item of achievements) {
    if (item.unlockedAt != null) unlockedCount += 1;
  }
  const states: Map<string, any> = new Map();
  for (const item of achievements) states.set(item.id, item);

  return (
    <div id="stats-overlay" className={`stats-overlay${overlayOpen ? '' : ' hidden'}`}>
      <div className="stats-page">
        <div className="stats-header">
          <button
            id="stats-back"
            className="stats-back"
            type="button"
            aria-label={t('ui.stats_back')}
            onClick={closeOverlay}
          >
            <span className="icon icon-arrow-left" />
          </button>
          <div className="stats-heading">
            <h1 className="stats-title">{t('ui.stats_title')}</h1>
            <div id="stats-recording-note" className={`stats-recording-note${recordOff ? '' : ' hidden'}`}>
              {t('ui.stats_recording_off')}
            </div>
          </div>
          <div className="stats-tabs">
            <button
              id="stats-tab-overview"
              className={`stats-tab${activeTab === 'overview' ? ' active' : ''}`}
              type="button"
              onClick={() => setActiveTab('overview')}
            >
              {t('ui.stats_overview')}
            </button>
            <button
              id="stats-tab-achievements"
              className={`stats-tab${activeTab === 'achievements' ? ' active' : ''}`}
              type="button"
              onClick={() => setActiveTab('achievements')}
            >
              {t('ui.stats_achievements')}
            </button>
          </div>
        </div>

        <div id="stats-overview" className={`stats-section${activeTab === 'overview' ? '' : ' hidden'}`}>
          <div id="stats-summary" className="stats-summary">
            {payload &&
              (payload.sessions ? (
                <>
                  <div className="stats-summary-label">{t('ui.stats_total_playtime')}</div>
                  <div className="stats-summary-total">{formatDuration(payload.totalSec)}</div>
                  <div className="stats-summary-meta">
                    {t('ui.stats_session_count', { count: payload.sessions })} ·{' '}
                    {formatGameDays(payload.gameDays)}
                  </div>
                </>
              ) : (
                <div className="stats-empty">{t('ui.stats_no_data')}</div>
              ))}
          </div>
          <div id="stats-today-cards" className="stats-stat-cards">
            {payload &&
              (
                [
                  [t('ui.stats_today'), payload.today],
                  [t('ui.stats_yesterday'), payload.yesterday],
                  [t('ui.stats_last_7_days'), payload.week7],
                  [t('ui.stats_last_30_days'), payload.week30],
                ] as Array<[string, number]>
              ).map(([label, seconds]) => (
                <div className="stats-stat-card" key={label}>
                  <div className="stats-stat-label">{label}</div>
                  <div className="stats-stat-value">{formatDuration(seconds)}</div>
                </div>
              ))}
          </div>

          <div className="stats-panel">
            <div className="stats-panel-head">
              <h2 className="stats-panel-title">{t('ui.stats_calendar')}</h2>
              <div id="stats-calendar-nav" className="stats-calendar-nav">
                {payload && (
                  <>
                    <button
                      className="stats-cal-nav"
                      type="button"
                      data-cal-nav="prev"
                      aria-label={t('ui.stats_calendar_prev')}
                      onClick={() => moveCalendar('prev')}
                    >
                      <span className="icon icon-arrow-left" />
                    </button>
                    <span className="stats-cal-month">{formatMonthLabel(calendarMonth)}</span>
                    <button
                      className="stats-cal-nav stats-cal-nav-next"
                      type="button"
                      data-cal-nav="next"
                      aria-label={t('ui.stats_calendar_next')}
                      onClick={() => moveCalendar('next')}
                    >
                      <span className="icon icon-arrow-left" />
                    </button>
                    <button
                      className="stats-cal-today"
                      type="button"
                      data-cal-nav="today"
                      onClick={() => moveCalendar('today')}
                    >
                      {t('ui.stats_calendar_today')}
                    </button>
                  </>
                )}
              </div>
            </div>
            <div id="stats-calendar" className="stats-calendar">
              {payload && (
                <>
                  {weekdayLabels().map((label) => (
                    <span className="stats-cal-weekday" key={label}>
                      {label}
                    </span>
                  ))}
                  {calendarCells}
                  <span className="stats-cal-legend">
                    <span>{t('ui.stats_heat_less')}</span>
                    <i className="heat-1" />
                    <i className="heat-2" />
                    <i className="heat-3" />
                    <i className="heat-4" />
                    <span>{t('ui.stats_heat_more')}</span>
                  </span>
                </>
              )}
            </div>
            <div id="stats-calendar-detail" className="stats-calendar-detail">
              {payload &&
                (!selectedDate ? (
                  <div className="stats-day-placeholder">{t('ui.stats_pick_a_day')}</div>
                ) : (
                  <>
                    <div className="stats-day-head">
                      <span className="stats-day-date">{formatLongDateKey(selectedDate)}</span>
                      <span className={`stats-day-total${selectedDay ? '' : ' is-empty'}`}>
                        {selectedDay
                          ? t('ui.stats_day_total', { time: formatDuration(selectedDay.totalSec) })
                          : t('ui.stats_no_play_this_day')}
                      </span>
                    </div>
                    {selectedDay && (
                      <div className="stats-day-rows">
                        {(selectedDay.items || []).map((item) => {
                          const label =
                            labels.get(item.key) ||
                            item.key.slice(item.key.lastIndexOf('|') + 1) ||
                            t('ui.stats_shared_instance');
                          const width =
                            maxDaySeconds > 0
                              ? Math.max(6, Math.round((item.sec / maxDaySeconds) * 100))
                              : 0;
                          return (
                            <div className="stats-day-row" key={item.key}>
                              <span className="stats-day-name">{label}</span>
                              <span className="stats-day-bar">
                                <i style={{ width: `${width}%` }} />
                              </span>
                              <span className="stats-day-sec">{formatDuration(item.sec)}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                ))}
            </div>
          </div>

          <div className="stats-panel">
            <div className="stats-panel-head">
              <h2 className="stats-panel-title">{t('ui.stats_instances')}</h2>
              <span className="stats-panel-note">{t('ui.stats_instances_note')}</span>
            </div>
            <div id="stats-instance-list" className="stats-rank-list">
              {payload &&
                (instances.length ? (
                  (showAllInstances ? instances : instances.slice(0, 5)).map((row) => (
                    <div className="stats-rank-row" key={row.key}>
                      <div className="stats-rank-info">
                        <div className="stats-rank-name">
                          {displayInstanceName(row)}
                          {row.removed && (
                            <span className="stats-tag">{t('ui.stats_removed_instance')}</span>
                          )}
                        </div>
                        <div className="stats-rank-meta">
                          {row.lastAt
                            ? t('ui.stats_last_played', { date: formatDate(row.lastAt) })
                            : ''}
                        </div>
                      </div>
                      <div className="stats-rank-side">{formatDuration(row.totalSec)}</div>
                    </div>
                  ))
                ) : (
                  <div className="stats-empty">{t('ui.stats_no_records')}</div>
                ))}
            </div>
            <button
              id="stats-instances-more"
              className={`stats-more${instances.length > 5 ? '' : ' hidden'}`}
              type="button"
              data-stats-more="instances"
              onClick={() => setShowAllInstances(!showAllInstances)}
            >
              {instances.length > 5
                ? t(showAllInstances ? 'ui.stats_show_less' : 'ui.stats_show_all', {
                    count: instances.length,
                  })
                : ''}
            </button>
          </div>

          <div className="stats-panel">
            <div className="stats-panel-head">
              <h2 className="stats-panel-title">{t('ui.stats_saves')}</h2>
            </div>
            <div id="stats-save-list" className="stats-rank-list">
              {payload &&
                (saves.length ? (
                  (showAllSaves ? saves : saves.slice(0, 5)).map((row, index) => (
                    <div className="stats-rank-row" key={`${row.name}-${index}`}>
                      <div className="stats-rank-info">
                        <div className="stats-rank-name">{row.name}</div>
                        <div className="stats-rank-meta">
                          {displayInstanceName(row)}
                          {row.lastAt ? ` · ${formatDate(row.lastAt)}` : ''}
                        </div>
                      </div>
                      <div className="stats-rank-side">{formatDuration(row.sec)}</div>
                    </div>
                  ))
                ) : (
                  <div className="stats-empty">{t('ui.stats_no_records')}</div>
                ))}
            </div>
            <button
              id="stats-saves-more"
              className={`stats-more${saves.length > 5 ? '' : ' hidden'}`}
              type="button"
              data-stats-more="saves"
              onClick={() => setShowAllSaves(!showAllSaves)}
            >
              {saves.length > 5
                ? t(showAllSaves ? 'ui.stats_show_less' : 'ui.stats_show_all', {
                    count: saves.length,
                  })
                : ''}
            </button>
            <p className="stats-note">{t('ui.stats_save_note')}</p>
          </div>
          <p className="stats-note">{t('ui.stats_data_note')}</p>
        </div>

        <div
          id="stats-achievements-section"
          className={`stats-section${activeTab === 'achievements' ? '' : ' hidden'}`}
        >
          <div id="stats-achievement-head" className="stats-achievement-head">
            {payload && (
              <>
                <div className="stats-achievement-count">
                  {t('ui.stats_unlocked_count', {
                    unlocked: unlockedCount,
                    total: ACHIEVEMENTS.length,
                  })}
                </div>
                <div className="stats-achievement-note">{t('ui.stats_achievements_note')}</div>
              </>
            )}
          </div>
          <div id="stats-achievement-grid" className="stats-achievement-grid">
            {payload &&
              ACHIEVEMENTS.map((achievement) => {
                const state: any = states.get(achievement.id) || {};
                const unlocked = state.unlockedAt != null;
                const current = Math.min(Number(state.current) || 0, achievement.target);
                const percent = Math.min(100, Math.max(0, Math.round((current / achievement.target) * 100)));
                return (
                  <div
                    className={`stats-achievement${unlocked ? ' is-unlocked' : ''}`}
                    key={achievement.id}
                  >
                    <span className="stats-achievement-icon">
                      <span className={`icon icon-${achievement.icon}`} />
                    </span>
                    <div className="stats-achievement-body">
                      <div className="stats-achievement-name">
                        {t(`ui.stats_ach_${achievement.id}_name`)}
                      </div>
                      <div className="stats-achievement-desc">
                        {t(`ui.stats_ach_${achievement.id}_desc`)}
                      </div>
                      <div className="stats-achievement-progress">
                        {unlocked ? (
                          <span className="stats-achievement-date">
                            {t('ui.stats_unlocked_on', {
                              date: formatDate(Number(state.unlockedAt)),
                            })}
                          </span>
                        ) : (
                          <>
                            <span className="stats-achievement-progress-text">
                              {progressText(achievement.metric, current, achievement.target)}
                            </span>
                            <span className="stats-achievement-bar">
                              <i style={{ width: `${percent}%` }} />
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      </div>
    </div>
  );
}
