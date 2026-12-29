import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import { useDownload } from '../state/download';
import { useSettings } from '../state/settings';
import { Icon } from './Icon';

function formatSpeed(bytesPerSecond: number, unit: string): string {
  const bytes = Number(bytesPerSecond);
  if (!Number.isFinite(bytes) || bytes <= 0) return unit === 'mbs' ? '0.0 MB/s' : '0.0 Mbps';
  if (unit === 'mbs') {
    const megabytes = bytes / (1024 * 1024);
    return megabytes >= 1
      ? `${megabytes.toFixed(1)} MB/s`
      : `${Math.max(1, Math.round(bytes / 1024))} KB/s`;
  }
  const bitsPerSecond = bytes * 8;
  const megabits = bitsPerSecond / 1000000;
  return megabits >= 1
    ? `${megabits.toFixed(1)} Mbps`
    : `${Math.max(1, Math.round(bitsPerSecond / 1000))} Kbps`;
}

const STATUS_ICONS: Record<string, string> = {
  done: 'check',
  error: 'x-circle',
  queued: 'loader',
  running: 'download',
};

function taskStateText(task: { status: string; error?: string; message: string }): string {
  if (task.status === 'queued') return t('ui.queued');
  if (task.status === 'done') return t('ui.done');
  if (task.status === 'error') {
    return task.error ? t('ui.failed_error', { error: task.error }) : t('ui.failed');
  }
  return task.message || t('ui.downloading');
}

let chartLoading: Promise<void> | null = null;

function loadChart(): Promise<void> {
  if ((window as any).Chart) return Promise.resolve();
  if (!chartLoading) {
    chartLoading = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'js/chart.umd.js';
      script.onload = () => resolve();
      script.onerror = () => resolve();
      document.head.appendChild(script);
    });
  }
  return chartLoading;
}

export function DownloadDock() {
  const download = useDownload();
  const { settings } = useSettings();
  const unit = String(settings?.download?.speedUnit || 'mbps');

  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);
  const [idle, setIdle] = useState(false);
  const [peak, setPeak] = useState(0);

  const busy = download.running || download.queuedCount > 0 || Boolean(download.activeTask);
  const wasBusy = useRef(false);
  const hideTimer = useRef<number | null>(null);
  const chartRef = useRef<any>(null);
  const chartData = useRef<number[]>(Array(80).fill(0));
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  const active = download.activeTask;
  const lastTask =
    [...download.tasks].reverse().find((task) => task.status === 'done' || task.status === 'error') || null;
  const shownTask = active || lastTask;

  const clearHideTimer = () => {
    if (hideTimer.current) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };

  const scheduleHide = (error: boolean) => {
    clearHideTimer();
    hideTimer.current = window.setTimeout(
      () => {
        hideTimer.current = null;
        if (open) return;
        setVisible(false);
      },
      error ? 8000 : 3000,
    );
  };

  useEffect(() => {
    if (busy) {
      setVisible(true);
      setIdle(false);
      setPeak(0);
      chartData.current = Array(80).fill(0);
      clearHideTimer();
    } else if (wasBusy.current) {
      setIdle(true);
      scheduleHide(lastTask?.status === 'error');
    }
    wasBusy.current = busy;
  }, [busy]);

  useEffect(() => {
    if (open) {
      clearHideTimer();
    } else if (idle && !busy && visible) {
      scheduleHide(lastTask?.status === 'error');
    }
  }, [open, idle, busy, visible]);

  useEffect(() => {
    if (!visible) return;
    if (download.progress?.speed) {
      setPeak((current) => Math.max(current, download.progress?.speed || 0));
    }
  }, [download.progress?.speed, visible]);

  useEffect(() => {
    document.body.classList.toggle('download-dock-open', visible);
    return () => document.body.classList.remove('download-dock-open');
  }, [visible]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (dockRef.current && !dockRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useEffect(() => {
    if (!visible || !open) return;
    let cancelled = false;
    void loadChart().then(() => {
      if (cancelled || chartRef.current || !canvasRef.current || !(window as any).Chart) return;
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d');
      if (!context) return;
      let accent = '#4fc3f7';
      try {
        accent = getComputedStyle(document.body).getPropertyValue('--accent-primary').trim() || accent;
      } catch {}
      const gradient = context.createLinearGradient(0, 0, 0, 160);
      gradient.addColorStop(0, 'rgba(79, 195, 247, 0.28)');
      gradient.addColorStop(1, 'rgba(79, 195, 247, 0)');
      chartRef.current = new (window as any).Chart(context, {
        type: 'line',
        data: {
          labels: Array(80).fill(''),
          datasets: [
            {
              data: chartData.current.slice(),
              borderColor: accent,
              backgroundColor: gradient,
              borderWidth: 2,
              fill: true,
              tension: 0.35,
              pointRadius: 0,
              pointHoverRadius: 3,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          interaction: { intersect: false, mode: 'index' },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: 'rgba(0, 0, 0, 0.82)',
              titleColor: '#fff',
              bodyColor: accent,
              borderColor: 'rgba(79, 195, 247, 0.3)',
              borderWidth: 1,
              padding: 10,
              callbacks: { label: (context: any) => formatSpeed(Number(context.parsed.y) || 0, unit) },
            },
          },
          scales: {
            x: { display: false },
            y: {
              beginAtZero: true,
              suggestedMax: 1024 * 1024,
              grid: { color: 'rgba(255, 255, 255, 0.05)' },
              ticks: { display: false },
            },
          },
        },
      });
    });
    return () => {
      cancelled = true;
    };
  }, [visible, open]);

  useEffect(() => {
    if (!download.progress?.speed) return;
    chartData.current.push(Math.max(0, download.progress.speed));
    if (chartData.current.length > 80) chartData.current.shift();
    if (chartRef.current) {
      chartRef.current.data.datasets[0].data = chartData.current.slice();
      const maxSpeed = Math.max(...chartData.current, 1024 * 1024);
      chartRef.current.options.scales.y.suggestedMax = maxSpeed * 1.35;
      chartRef.current.update('none');
    }
  }, [download.progress?.speed]);

  const speedText = formatSpeed(download.running ? download.progress?.speed || 0 : 0, unit);
  const percent = active ? active.percent : lastTask?.status === 'done' ? 100 : lastTask?.percent || 0;
  const stage = active ? download.progress?.stage || null : null;
  const label = active
    ? download.progress?.stage || download.progress?.label || active.message
    : lastTask?.message || '';
  const countText =
    download.progress && download.progress.total > 0
      ? t('ui.files_done_total', {
          done: Math.min(download.progress.current, download.progress.total),
          total: download.progress.total,
        })
      : '';
  const finishedKind =
    !busy && lastTask ? (lastTask.status === 'error' ? ' is-error' : ' is-done') : '';
  const queuedText = download.queuedCount > 0 ? t('ui.queued_count_more', { count: download.queuedCount }) : '';
  const hasCompleted = download.tasks.some((task) => task.status === 'done' || task.status === 'error');
  const runningCount = download.tasks.filter((task) => task.status === 'running').length;

  const statusOrder: Record<string, number> = { running: 0, queued: 1, done: 2, error: 3 };
  const orderedTasks = download.tasks
    .map((task, index) => ({ task, index }))
    .sort((a, b) => statusOrder[a.task.status] - statusOrder[b.task.status] || a.index - b.index)
    .map((entry) => entry.task);

  const panelSubtitle =
    runningCount > 0
      ? t('ui.dock_running_and_queued', {
          running: runningCount,
          queued: Math.max(0, download.tasks.length - runningCount),
        })
      : download.tasks.length > 0
        ? t('ui.dock_finished_count', { count: download.tasks.length })
        : t('ui.dock_no_active_task');

  return (
    <div
      ref={dockRef}
      id="download-dock"
      className={`download-dock${visible ? ' show' : ' hidden'}${open ? ' expanded' : ''}${stage ? ' is-stage' : ''}${finishedKind}`}
      aria-live="polite"
    >
      <div className={`download-dock-panel${open ? '' : ' hidden'}`} id="download-dock-panel">
        <div className="download-dock-panel-head">
          <div className="download-dock-panel-heading">
            <span className="download-dock-panel-title">{t('ui.download_process')}</span>
            <span id="download-dock-panel-subtitle" className="download-dock-panel-subtitle">
              {panelSubtitle}
            </span>
          </div>
          <span id="download-dock-panel-count" className="download-dock-panel-count">
            {download.tasks.length > 0 ? t('ui.task_count', { count: download.tasks.length }) : ''}
          </span>
          <button
            id="download-dock-panel-clear"
            className={`download-dock-panel-action${hasCompleted ? '' : ' hidden'}`}
            type="button"
            onClick={() => download.clearCompleted()}
          >
            {t('ui.clear_completed')}
          </button>
        </div>

        <div className="download-dock-stats">
          <div className="download-dock-chart">
            <canvas ref={canvasRef} id="dock-speed-chart" />
          </div>
          <div className="download-dock-stat-grid">
            <div className="download-dock-stat">
              <span className="download-dock-stat-label">{t('ui.current')}</span>
              <strong id="dock-current-speed" className="download-dock-stat-value">
                {speedText}
              </strong>
            </div>
            <div className="download-dock-stat">
              <span className="download-dock-stat-label">{t('ui.peak')}</span>
              <strong id="dock-peak-speed" className="download-dock-stat-value">
                {formatSpeed(peak, unit)}
              </strong>
            </div>
            <div className="download-dock-stat">
              <span className="download-dock-stat-label">{t('ui.progress')}</span>
              <strong id="dock-panel-percent" className="download-dock-stat-value">
                {Math.floor(percent)}%
              </strong>
            </div>
            <div className="download-dock-stat">
              <span className="download-dock-stat-label">{t('ui.queued')}</span>
              <strong id="dock-panel-queued" className="download-dock-stat-value">
                {download.queuedCount}
              </strong>
            </div>
          </div>
        </div>

        <div className="download-dock-section-head">
          <span>{t('ui.download_queue')}</span>
          <span id="dock-panel-running" className="download-dock-section-running">
            {runningCount > 0 ? t('ui.dock_running_count', { count: runningCount }) : ''}
          </span>
        </div>

        <div id="download-task-list" className={`download-task-list${orderedTasks.length ? '' : ' hidden'}`}>
          {orderedTasks.map((task) => (
            <div key={task.id} className="download-task" data-task-id={task.id} data-status={task.status}>
              <div className="download-task-head">
                <span className="download-task-icon">
                  <Icon name={STATUS_ICONS[task.status] || 'download'} />
                </span>
                <span className="download-task-name">{task.displayName}</span>
                <span className="download-task-state">{taskStateText(task)}</span>
                {task.status === 'queued' && (
                  <button
                    type="button"
                    className="download-task-remove"
                    title={t('ui.remove_from_queue')}
                    onClick={() => download.removeQueued(task.id)}
                  >
                    ×
                  </button>
                )}
                {task.status === 'running' && (
                  <button
                    type="button"
                    className="download-task-cancel"
                    title={t('ui.cancel_current_download')}
                    onClick={() => download.cancelActive()}
                  >
                    {t('ui.cancel')}
                  </button>
                )}
              </div>
              <div className="download-task-bar">
                <div
                  className="download-task-fill"
                  style={{ width: `${task.status === 'done' ? 100 : task.percent}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="download-dock-track">
        <div id="download-dock-fill" className="download-dock-fill" style={{ width: `${percent}%` }} />
      </div>

      <button
        id="download-dock-open"
        className="download-dock-main"
        type="button"
        title={t('ui.open_download_queue')}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="download-dock-glyph icon icon-download" />
        <span className="download-dock-text">
          <span id="download-dock-title" className="download-dock-title">
            {shownTask?.displayName || '-'}
          </span>
          <span id="download-dock-current" className="download-dock-current">
            {stage || label}
          </span>
        </span>
      </button>

      <div className="download-dock-meta">
        <span id="download-dock-queued" className={`download-dock-queued${queuedText ? '' : ' hidden'}`}>
          {queuedText}
        </span>
        <span id="download-dock-count" className="download-dock-count">
          {countText}
        </span>
        <span id="download-dock-speed" className="download-dock-speed">
          {speedText}
        </span>
        <span id="download-dock-percent" className="download-dock-percent">
          {stage ? '—' : `${Math.floor(percent)}%`}
        </span>
      </div>

      <button
        id="download-dock-toggle"
        className="download-dock-toggle"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span id="download-dock-toggle-label">{open ? t('ui.collapse_panel') : t('ui.expand_panel')}</span>
        <span className="download-dock-chevron icon icon-chevron" />
      </button>
    </div>
  );
}
