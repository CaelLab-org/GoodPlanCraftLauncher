import { useEffect, useRef } from 'react';
import { t } from '../../i18n';
import { useSettings } from '../state/settings';
import { useUpdate } from '../state/update';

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

export function UpdateDownloadPanel() {
  const update = useUpdate();
  const { settings } = useSettings();
  const panel = update.panel;
  const unit = String(settings?.download?.speedUnit || 'mbps');

  const unitRef = useRef(unit);
  unitRef.current = unit;
  const samplesRef = useRef(update.speedSamples);
  samplesRef.current = update.speedSamples;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<any>(null);

  useEffect(() => {
    if (!panel.visible || chartRef.current) return;
    let cancelled = false;

    void loadChart().then(() => {
      if (cancelled || chartRef.current || !canvasRef.current) return;
      const ChartCtor = (window as any).Chart;
      if (!ChartCtor) return;
      const context = canvasRef.current.getContext('2d');
      if (!context) return;

      const gradient = context.createLinearGradient(0, 0, 0, 180);
      gradient.addColorStop(0, 'rgba(79, 195, 247, 0.3)');
      gradient.addColorStop(1, 'rgba(79, 195, 247, 0)');

      chartRef.current = new ChartCtor(context, {
        type: 'line',
        data: {
          labels: Array(40).fill(''),
          datasets: [
            {
              label: t('ui.download_speed'),
              data: samplesRef.current.slice(),
              borderColor: '#4fc3f7',
              backgroundColor: gradient,
              borderWidth: 2,
              fill: true,
              tension: 0.4,
              pointRadius: 0,
              pointHoverRadius: 4,
              pointHoverBackgroundColor: '#4fc3f7',
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: {
            intersect: false,
            mode: 'index',
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: 'rgba(0, 0, 0, 0.8)',
              titleColor: '#fff',
              bodyColor: '#4fc3f7',
              borderColor: 'rgba(79, 195, 247, 0.3)',
              borderWidth: 1,
              padding: 10,
              callbacks: {
                label: function (context: any): string {
                  return formatSpeed(Number(context.parsed.y) || 0, unitRef.current);
                },
              },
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
  }, [panel.visible]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const samples = update.speedSamples;
    chart.data.datasets[0].data = samples.slice();
    if (samples.some((value) => value > 0)) {
      const maxSpeed = Math.max(...samples, 1);
      chart.options.scales.y.suggestedMax = maxSpeed * 1.5;
    }
    chart.update('none');
  }, [update.speedSamples]);

  useEffect(() => {
    return () => {
      chartRef.current?.destroy?.();
      chartRef.current = null;
    };
  }, []);

  return (
    <div id="download-panel" className={`download-status-panel${panel.visible ? '' : ' hidden'}`}>
      <div className="download-stats">
        <div className="chart-container">
          <canvas id="speedChart" ref={canvasRef} />
        </div>

        <div className="progress-section">
          <div className="speed-info">
            <div className="speed-item">
              <span className="speed-label">{t('ui.current')}</span>
              <span id="current-speed" className="speed-value">
                {formatSpeed(panel.currentSpeed, unit)}
              </span>
            </div>
            <div className="speed-item">
              <span className="speed-label">{t('ui.peak')}</span>
              <span id="peak-speed" className="speed-value">
                {formatSpeed(panel.peakSpeed, unit)}
              </span>
            </div>
          </div>

          <div className="progress-bar-wrapper">
            <div className="progress-bar-bg">
              <div id="progress-fill" className="progress-bar-fill" style={{ width: `${panel.percent}%` }} />
            </div>
            <div id="progress-text" className="progress-text">
              {panel.percentText}
            </div>
          </div>

          <div id="download-filename" className="download-filename">
            {panel.filename}
          </div>

          <button
            id="cancel-download-btn"
            className={`cancel-download-btn${panel.cancelComplete ? ' complete' : ''}`}
            type="button"
            disabled={panel.cancelDisabled}
            onClick={() => {
              if (panel.cancelable) void update.cancelUpdateDownload();
            }}
          >
            {panel.cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
