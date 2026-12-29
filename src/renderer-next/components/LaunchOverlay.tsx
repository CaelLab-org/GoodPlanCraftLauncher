import { t } from '../../i18n';
import { useLaunch } from '../state/launch';
import { Icon } from './Icon';

export function LaunchOverlay() {
  const { overlay, launching, cancelLaunch } = useLaunch();
  if (!overlay.visible) return null;

  const stageKey = `${overlay.stage}-${overlay.success ? 'success' : 'active'}`;

  return (
    <div
      id="launch-animation-overlay"
      className={`launch-animation-overlay show${overlay.leaving ? ' fade-out' : ''}${overlay.success ? ' launch-success' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={t('ui.launching_name', { name: overlay.versionName })}
    >
      <div className="launch-animation-content">
        <div className="launch-visual" aria-hidden="true">
          <span className="launch-stage-halo" />
          <div className="launch-stage-float">
            <div className="launch-stage-pop" key={stageKey}>
              <div className="launch-stage-tile">
                <Icon name={overlay.icon} className="launch-stage-icon" />
              </div>
            </div>
          </div>
          <span className="launch-stage-pulse" key={`pulse-${stageKey}`} />
        </div>

        <div id="launch-version-info" className="launch-version-info">
          {t('ui.launching_name', { name: overlay.versionName })}
        </div>

        <div className="launch-status">
          <div className="launch-status-row">
            <span className="launch-stage-dot" aria-hidden="true" />
            <span id="launch-status-text" className="status-text" role="status">
              {overlay.label}
            </span>
          </div>
        </div>
      </div>

      {overlay.tip && (
        <div id="launch-tip-card" className="launch-tip-line">
          <b className="launch-tip-label">{t('ui.did_you_know')}</b>
          <span id="launch-tip-text" className="launch-tip-text">
            {overlay.tip}
          </span>
        </div>
      )}

      {launching && !overlay.success && (
        <button id="launch-cancel-btn" className="launch-cancel-btn" type="button" onClick={cancelLaunch}>
          {t('ui.cancel_launch')}
        </button>
      )}
    </div>
  );
}
