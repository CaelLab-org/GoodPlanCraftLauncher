import { useEffect, useState } from 'react';
import { t } from '../../i18n';
import { useGame } from '../state/game';

function formatUptime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(rest).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${minutes}:${ss}`;
}

export function GameMonitor() {
  const game = useGame();
  const [now, setNow] = useState(Date.now());
  const status = game.status;
  const running = Boolean(status?.running);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  const runningCount = status?.runningCount || 0;
  const stateText = running
    ? runningCount > 1
      ? t('ui.running_count_games', { count: runningCount })
      : t('ui.running')
    : status
      ? t('ui.exited')
      : t('ui.not_running');

  const elapsed = running && status?.startedAt ? Math.max(0, Math.floor((now - status.startedAt) / 1000)) : 0;

  return (
    <div id="game-monitor" className={`game-monitor${status ? ' active' : ''}`}>
      <div className="game-monitor-header">
        <span
          id="game-monitor-dot"
          className={`game-monitor-dot${running ? ' running' : status ? ' stopped' : ''}`}
        />
        <span id="game-monitor-state" className="game-monitor-state">
          {stateText}
        </span>
      </div>
      <div className="game-monitor-body">
        <div className="game-monitor-row">
          <span className="game-monitor-label">{t('ui.version')}</span>
          <span id="game-monitor-version" className="game-monitor-value">
            {status?.versionId || '-'}
          </span>
        </div>
        <div className="game-monitor-row">
          <span className="game-monitor-label">PID</span>
          <span id="game-monitor-pid" className="game-monitor-value">
            {status?.pid ?? '-'}
          </span>
        </div>
        <div className="game-monitor-row">
          <span className="game-monitor-label">{t('ui.duration')}</span>
          <span id="game-monitor-uptime" className="game-monitor-value">
            {running ? formatUptime(elapsed) : '-'}
          </span>
        </div>
        <div className="game-monitor-row">
          <span className="game-monitor-label">{t('ui.memory')}</span>
          <span id="game-monitor-memory" className="game-monitor-value">
            {status?.memoryMB ? `${status.memoryMB} MB` : '-'}
          </span>
        </div>
      </div>
      <div className="game-monitor-actions">
        <button id="game-monitor-log-btn" className="game-monitor-btn" type="button" onClick={() => void game.openLog()}>
          {t('ui.view_log')}
        </button>
        <button
          id="game-monitor-stop-btn"
          className="game-monitor-btn game-monitor-btn-danger"
          type="button"
          disabled={!running}
          onClick={() => void game.stopGame()}
        >
          {t('ui.end_game')}
        </button>
      </div>
    </div>
  );
}
