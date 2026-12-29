import { useEffect, useRef, useState } from 'react';
import { t } from '../../../i18n';
import { useAuth } from '../../state/auth';
import { usePlayer } from '../../state/player';

export function PlayerName() {
  const auth = useAuth();
  const { offlineName, setOfflineName, recent, removeName } = usePlayer();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const visible =
    auth.mode === 'offline' ||
    (auth.mode === 'microsoft' && Boolean(auth.ms) && !auth.signingIn) ||
    (auth.mode === 'external' && Boolean(auth.external) && !auth.externalSigningIn);
  const editable = auth.mode === 'offline';
  const value =
    auth.mode === 'microsoft' && auth.ms
      ? auth.ms.username
      : auth.mode === 'external' && auth.external
        ? auth.external.username
        : offlineName;

  return (
    <div className={`username-input-group${visible ? '' : ' hidden'}`} id="username-input-group" ref={wrapRef}>
      <label htmlFor="username" className="username-label" />
      <div className="username-field">
        <input
          type="text"
          id="username"
          className="username-input"
          placeholder={t('ui.enter_username')}
          autoComplete="off"
          value={value}
          disabled={!editable}
          onChange={(event) => setOfflineName(event.target.value)}
        />
        {editable && (
          <button
            id="username-history-btn"
            className={`username-history-btn${open ? ' open' : ''}`}
            type="button"
            aria-label={t('ui.recent_names')}
            title={t('ui.recent_names')}
            onClick={() => setOpen((current) => !current)}
          >
            <span className="icon icon-chevron" />
          </button>
        )}
        {editable && open && (
          <div id="username-history" className="username-history">
            {recent.length === 0 ? (
              <div className="username-history-empty">{t('ui.no_recent_names_yet')}</div>
            ) : (
              recent.map((name) => (
                <div
                  key={name}
                  className="username-history-item"
                  onClick={() => {
                    setOfflineName(name);
                    setOpen(false);
                  }}
                >
                  <span className="username-history-name">{name}</span>
                  <button
                    type="button"
                    className="username-history-remove"
                    title={t('ui.remove')}
                    onClick={(event) => {
                      event.stopPropagation();
                      void removeName(name);
                    }}
                  >
                    <span className="icon icon-close" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
