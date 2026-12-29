import { useEffect, useState } from 'react';
import { t } from '../../../i18n';
import { Icon } from '../../components/Icon';
import { SkinHead } from '../../components/SkinHead';
import { sameAccount, useAuth } from '../../state/auth';
import { useLocalAvatar } from '../../state/localAvatar';
import { useSettings } from '../../state/settings';
import { useToast } from '../../state/toast';
import { PlayerName } from './PlayerName';

function mcBindErrorMessage(result: any): string {
  const code: string = String(result?.code || '');
  if (code === 'relogin_required') return t('ui.auth_login_required');
  if (code) {
    const key = `ui.mc_bind_error_${code}`;
    const translated = t(key);
    if (translated !== key) return translated;
  }
  return String(result?.message || t('ui.mc_bind_error_failed'));
}

export function AuthPanel() {
  const auth = useAuth();
  const { settings } = useSettings();
  const avatar = useLocalAvatar();
  const { show: showToast } = useToast();

  const [server, setServer] = useState('');
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  const [mcBindOpen, setMcBindOpen] = useState(false);
  const [mcBindCode, setMcBindCode] = useState('');
  const [mcBinding, setMcBinding] = useState(false);

  const showExternal =
    Boolean(settings?.general?.showExternalLogin) || auth.mode === 'external' || Boolean(auth.external);
  const caellabIntegration = settings?.game?.caellabIntegration === true;
  const avatarSize = Math.min(160, Math.max(32, Math.round(Number(settings?.appearance?.avatarSize) || 50)));
  const canPickAvatar = !auth.skin && !avatar.url;
  const listVisible = !auth.signingIn && (auth.ms ? auth.accountListOpen : auth.accounts.length > 0);

  useEffect(() => {
    document.documentElement.style.setProperty('--avatar-size', `${avatarSize}px`);
  }, [avatarSize]);

  useEffect(() => {
    if (!listVisible) setMcBindOpen(false);
  }, [listVisible]);

  const submitExternal = async () => {
    const ok = await auth.startExternalLogin(server, loginName, password);
    if (ok) setPassword('');
  };

  const submitMcBind = async () => {
    if (mcBinding) return;
    const code = mcBindCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      showToast('ui.mc_bind_error_invalid_code', '', 'warning');
      return;
    }
    setMcBinding(true);
    try {
      const result: any = await window.gpcl.mcServerBind(code);
      if (result?.success) {
        setMcBindOpen(false);
        setMcBindCode('');
        showToast('ui.mc_bind_ok', t('ui.mc_bind_ok_message', { name: String(result.offlineName || '') }), 'success');
      } else {
        showToast('ui.mc_bind_failed', mcBindErrorMessage(result), 'error');
      }
    } catch (error: any) {
      showToast('ui.mc_bind_failed', error?.message || t('ui.mc_bind_error_network'), 'error');
    } finally {
      setMcBinding(false);
    }
  };

  const accountRows = auth.accounts.map((account) => {
    const current = Boolean(auth.ms && sameAccount(auth.ms.uuid, account.uuid));
    const busy = Boolean(auth.switchingUuid && sameAccount(auth.switchingUuid, account.uuid));
    const head = auth.accountHeads[account.uuid];
    return (
      <div
        key={account.uuid}
        className={`auth-account-row${current ? ' is-current' : ''}${busy ? ' is-busy' : ''}`}
        data-uuid={account.uuid}
        role={current ? undefined : 'button'}
        tabIndex={current ? undefined : 0}
        onClick={
          current
            ? undefined
            : () => {
                void auth.switchAccount(account);
              }
        }
        onKeyDown={
          current
            ? undefined
            : (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  void auth.switchAccount(account);
                }
              }
        }
      >
        {head ? (
          <SkinHead skin={head} size={24} className="auth-account-head" />
        ) : (
          <span className="skin-head auth-account-head" style={{ width: 24, height: 24 }} />
        )}
        <span className="auth-account-name">{account.username}</span>
        {current && <span className="auth-account-tag">{t('ui.current_account')}</span>}
        <button
          type="button"
          className="auth-account-remove"
          title={t('ui.remove_account')}
          aria-label={t('ui.remove_account')}
          onClick={(event) => {
            event.stopPropagation();
            void auth.removeAccount(account);
          }}
        >
          <Icon name="close" />
        </button>
      </div>
    );
  });

  return (
    <>
      <div className="auth-tabs">
        <button
          id="auth-microsoft"
          type="button"
          className={`auth-tab${auth.mode === 'microsoft' ? ' auth-tab-active' : ''}`}
          onClick={() => auth.setMode('microsoft')}
        >
          <span className="auth-label">
            <span className="icon icon-diamond" /> <span>{t('ui.microsoft')}</span>
          </span>
        </button>
        {showExternal && (
          <button
            id="auth-external"
            type="button"
            className={`auth-tab${auth.mode === 'external' ? ' auth-tab-active' : ''}`}
            onClick={() => auth.setMode('external')}
          >
            <span className="auth-label">
              <span className="icon icon-globe" /> <span>{t('ui.external')}</span>
            </span>
          </button>
        )}
        <button
          id="auth-offline"
          type="button"
          className={`auth-tab${auth.mode === 'offline' ? ' auth-tab-active' : ''}`}
          onClick={() => auth.setMode('offline')}
        >
          <span className="auth-label">
            <span className="icon icon-user" /> <span>{t('ui.offline')}</span>
          </span>
        </button>
      </div>

      <div className="skin-container">
        <div
          id="skin-wrapper"
          className={`skin-wrapper${canPickAvatar ? '' : ' has-custom-avatar'}`}
          role={canPickAvatar ? 'button' : undefined}
          tabIndex={canPickAvatar ? 0 : undefined}
          title={canPickAvatar ? t('ui.click_to_change_avatar') : undefined}
          onClick={() => {
            if (canPickAvatar) void avatar.pick();
          }}
          onKeyDown={(event) => {
            if (!canPickAvatar) return;
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              void avatar.pick();
            }
          }}
        >
          {auth.skin ? (
            <SkinHead skin={auth.skin} size={avatarSize} />
          ) : (
            <img
              src={avatar.url || 'skin/Alex.png'}
              alt="Skin"
              className={`skin-image${avatar.url ? ' custom-avatar' : ''}`}
            />
          )}
        </div>
        <div className="skin-reflection" />
      </div>

      <div id="auth-ms-panel" className={`auth-ms-panel${auth.mode === 'microsoft' ? '' : ' hidden'}`}>
        <div id="auth-ms-signed-out" className={`auth-ms-state${auth.ms || auth.signingIn ? ' hidden' : ''}`}>
          <div className="auth-ms-title">{t('ui.microsoft_sign_in_prompt')}</div>
          <div className="auth-ms-note">{t('ui.microsoft_sign_in_note')}</div>
          <button id="auth-ms-login" className="auth-ms-primary" type="button" onClick={() => void auth.startSignIn()}>
            <span className="icon icon-diamond" />
            <span>{t('ui.microsoft_sign_in')}</span>
          </button>
          <div id="auth-ms-error" className={`auth-ms-error${auth.error ? '' : ' hidden'}`}>
            {auth.error}
          </div>
        </div>

        <div id="auth-ms-waiting" className={`auth-ms-state${auth.signingIn ? '' : ' hidden'}`}>
          <div className="auth-ms-spinner" />
          <div className="auth-ms-title">{t('ui.waiting_for_sign_in')}</div>
          <div className="auth-ms-note">{t('ui.signing_in_browser')}</div>
          <div className="auth-ms-actions">
            <button id="auth-ms-reopen" className="auth-ms-secondary" type="button" onClick={auth.reopenBrowser}>
              {t('ui.reopen_browser')}
            </button>
            <button id="auth-ms-cancel" className="auth-ms-secondary" type="button" onClick={auth.cancelSignIn}>
              {t('ui.cancel')}
            </button>
          </div>
        </div>

        <div id="auth-ms-signed-in" className={`auth-ms-state${auth.ms && !auth.signingIn ? '' : ' hidden'}`}>
          <div className="auth-ms-actions">
            <button
              id="auth-ms-switch"
              className="auth-ms-secondary"
              type="button"
              onClick={() => auth.setAccountListOpen(!auth.accountListOpen)}
            >
              {t('ui.switch_account')}
            </button>
            <button id="auth-ms-logout" className="auth-ms-secondary" type="button" onClick={() => auth.signOut(true)}>
              {t('ui.sign_out')}
            </button>
          </div>
        </div>

        <div id="auth-account-list" className={`auth-account-list${listVisible ? '' : ' hidden'}`}>
          <div className="auth-account-list-title">{t('ui.saved_accounts')}</div>
          <div id="auth-account-items">{accountRows}</div>
          {auth.ms && (
            <button
              id="auth-account-add"
              className="auth-account-add"
              type="button"
              onClick={() => void auth.startSignIn()}
            >
              <span className="icon icon-plus" />
              <span>{t('ui.add_account')}</span>
            </button>
          )}
          {auth.ms && (
            <button
              id="auth-skin-refresh"
              className="auth-account-link"
              type="button"
              onClick={() => void auth.refreshSkin()}
            >
              {t('ui.refresh_skin')}
            </button>
          )}
          {auth.ms && caellabIntegration && (
            <button
              id="auth-mc-bind"
              className="auth-account-link"
              type="button"
              onClick={() => {
                setMcBindOpen(true);
                setMcBindCode('');
              }}
            >
              {t('ui.mc_bind_link')}
            </button>
          )}
          {auth.ms && listVisible && mcBindOpen && (
            <>
              <div id="auth-mc-bind-row" className="auth-mc-bind-row">
                <input
                  id="auth-mc-bind-code"
                  type="text"
                  maxLength={6}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t('ui.mc_bind_code_placeholder')}
                  value={mcBindCode}
                  onChange={(event) => setMcBindCode(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void submitMcBind();
                    }
                  }}
                />
                <button
                  id="auth-mc-bind-confirm"
                  className="auth-mc-bind-btn"
                  type="button"
                  disabled={mcBinding}
                  onClick={() => void submitMcBind()}
                >
                  {t('ui.mc_bind_confirm')}
                </button>
                <button
                  id="auth-mc-bind-cancel"
                  className="auth-mc-bind-cancel"
                  type="button"
                  onClick={() => setMcBindOpen(false)}
                >
                  {t('ui.cancel')}
                </button>
              </div>
              <a
                id="auth-mc-bind-getcode"
                className="auth-account-link"
                href="#"
                onClick={(event) => {
                  event.preventDefault();
                  void window.gpcl.openExternal('https://minecraft.caellab.com/auth/dashboard');
                }}
              >
                {t('ui.mc_bind_get_code')}
              </a>
            </>
          )}
        </div>
      </div>

      <div id="auth-external-panel" className={`auth-ms-panel${auth.mode === 'external' ? '' : ' hidden'}`}>
        <div id="auth-external-signed-out" className={`auth-ms-state${auth.external ? ' hidden' : ''}`}>
          <div className="auth-ms-title">{t('ui.external_sign_in_title')}</div>
          <div className="auth-ms-note">{t('ui.external_sign_in_note')}</div>
          <div className="auth-ext-field">
            <label className="auth-ext-label" htmlFor="auth-external-server">
              {t('ui.external_api_root')}
            </label>
            <input
              id="auth-external-server"
              className="auth-ext-input"
              type="url"
              value={server}
              placeholder="https://littleskin.cn/api/yggdrasil"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setServer(event.target.value)}
            />
          </div>
          <div className="auth-ext-field">
            <label className="auth-ext-label" htmlFor="auth-external-username">
              {t('ui.external_username')}
            </label>
            <input
              id="auth-external-username"
              className="auth-ext-input"
              type="text"
              value={loginName}
              autoComplete="username"
              spellCheck={false}
              onChange={(event) => setLoginName(event.target.value)}
            />
          </div>
          <div className="auth-ext-field">
            <label className="auth-ext-label" htmlFor="auth-external-password">
              {t('ui.external_password')}
            </label>
            <input
              id="auth-external-password"
              className="auth-ext-input"
              type="password"
              value={password}
              autoComplete="current-password"
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <button
            id="auth-external-login"
            className="auth-ms-primary"
            type="button"
            disabled={auth.externalSigningIn}
            onClick={() => void submitExternal()}
          >
            <span className="icon icon-globe" />
            <span id="auth-external-login-label">
              {auth.externalSigningIn ? t('ui.external_saving') : t('ui.external_login')}
            </span>
          </button>
          <div id="auth-external-error" className={`auth-ms-error${auth.externalError ? '' : ' hidden'}`}>
            {auth.externalError}
          </div>
        </div>
        <div
          id="auth-external-signed-in"
          className={`auth-ms-state${auth.external && !auth.externalSigningIn ? '' : ' hidden'}`}
        >
          <div id="auth-external-who" className="auth-ms-title">
            {auth.external ? t('ui.signed_in_as', { name: auth.external.username }) : ''}
          </div>
          <div id="auth-external-server-text" className="auth-ms-note">
            {auth.external?.apiRoot || ''}
          </div>
          <div className="auth-ms-actions">
            <button
              id="auth-external-logout"
              className="auth-ms-secondary"
              type="button"
              onClick={auth.logoutExternal}
            >
              {t('ui.sign_out')}
            </button>
          </div>
        </div>
      </div>

      <PlayerName />
    </>
  );
}
