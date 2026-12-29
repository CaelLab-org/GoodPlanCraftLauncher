import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { t } from '../../i18n';
import { useUpdate } from '../state/update';
import type { PageId } from '../App';

const MANUAL_UPDATE_ONLY: boolean =
  ((window.gpcl?.initialI18n as any)?.platform || 'win32') !== 'win32';

export function UpdateWidget({ onNavigate }: { onNavigate(page: PageId): void }) {
  const update = useUpdate();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocumentClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('click', onDocumentClick);
    return () => document.removeEventListener('click', onDocumentClick);
  }, [open]);

  const mode = update.badgeMode;
  const iconName = mode === 'ready' ? 'check' : mode === 'failed' ? 'alert' : 'download';
  const heading =
    mode === 'ready'
      ? t('ui.update_ready')
      : mode === 'downloading'
        ? t('ui.downloading_update')
        : t('ui.new_version_available');
  const progress = Math.max(0, Math.min(100, update.badgeProgress || 0));
  const statusText =
    mode === 'available'
      ? t('ui.a_new_version_is_available_to_download')
      : mode === 'downloading'
        ? t('ui.downloading_in_the_background_percent', { percent: Math.round(progress) })
        : mode === 'ready'
          ? t('ui.the_update_is_ready_and_will_install_when_the_launcher_exits_you_can_als_14bfac')
          : update.badgeFailure
            ? t('ui.download_failed_message_2', { message: update.badgeFailure })
            : t('ui.download_failed');
  const installLabel =
    mode === 'downloading'
      ? t('ui.downloading_2')
      : mode === 'ready'
        ? t('ui.restart_to_update')
        : mode === 'failed'
          ? t('ui.retry_download')
          : MANUAL_UPDATE_ONLY
            ? t('ui.open_download_page')
            : t('ui.download_now');

  const classes = ['update-widget'];
  if (!update.badgeVisible) classes.push('hidden');
  if (mode === 'downloading') classes.push('downloading');
  if (mode === 'ready') classes.push('ready');
  if (mode === 'failed') classes.push('failed');

  const onInstall = () => {
    if (mode === 'ready') {
      void update.installReadyUpdate();
      return;
    }
    if (update.badgeVersion) {
      onNavigate('download');
      void update.startUpdateDownload(update.badgeVersion);
    }
  };

  return (
    <div
      ref={rootRef}
      id="update-widget"
      className={classes.join(' ')}
      style={{ '--update-progress': String(progress) } as CSSProperties}
    >
      <button
        id="update-widget-btn"
        className="update-widget-btn"
        type="button"
        aria-label={t('ui.update')}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((current) => !current);
        }}
      >
        <span id="update-widget-icon" className={`icon icon-${iconName}`} />
      </button>
      <div id="update-popover" className={`update-popover${open ? '' : ' hidden'}`}>
        <button
          id="update-popover-close"
          className="update-popover-close"
          type="button"
          aria-label={t('ui.close')}
          onClick={(event) => {
            event.stopPropagation();
            setOpen(false);
          }}
        >
          <span className="icon icon-close" />
        </button>
        <div className="update-popover-heading">
          <span id="update-popover-heading-text">{heading}</span>{' '}
          <span id="update-popover-version" className="update-popover-version">
            {update.badgeVersion}
          </span>
        </div>
        <div
          id="update-popover-title"
          className={`update-popover-title${update.badgeTitle ? '' : ' hidden'}`}
          dangerouslySetInnerHTML={{ __html: update.badgeTitle }}
        />
        <div
          id="update-popover-log"
          className={`update-popover-log${update.badgeLog ? '' : ' hidden'}`}
          dangerouslySetInnerHTML={{ __html: update.badgeLog }}
        />
        <div className="update-popover-progress-block">
          <div id="update-progress" className={`update-progress${mode === 'downloading' ? '' : ' hidden'}`}>
            <div id="update-progress-fill" className="update-progress-fill" style={{ width: `${progress}%` }} />
          </div>
          <div id="update-status-text" className="update-status-text">
            {statusText}
          </div>
        </div>
        <div className="update-popover-actions">
          <button
            id="update-install-btn"
            className="update-action-primary"
            type="button"
            disabled={mode === 'downloading'}
            onClick={onInstall}
          >
            {installLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
