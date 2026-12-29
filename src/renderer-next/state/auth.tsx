import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from '../../i18n';
import { useDialog } from './dialog';
import { useToast } from './toast';

export type AuthMode = 'microsoft' | 'external' | 'offline';

export interface MsAuthData {
  uuid: string;
  username: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
}

export interface ExternalAuthData {
  apiRoot: string;
  uuid: string;
  username: string;
  accessToken: string;
}

export interface SkinInfo {
  dataUrl: string;
  width: number;
  height: number;
}

export interface AccountInfo {
  uuid: string;
  username: string;
  expiresAt?: number;
}

export function keyOf(uuid: string): string {
  return String(uuid || '').replace(/[^0-9a-f]/gi, '').toLowerCase();
}

export function sameAccount(a: string, b: string): boolean {
  return Boolean(keyOf(a)) && keyOf(a) === keyOf(b);
}

interface AuthApi {
  mode: AuthMode;
  setMode(mode: AuthMode): void;
  ms: MsAuthData | null;
  external: ExternalAuthData | null;
  signingIn: boolean;
  externalSigningIn: boolean;
  switchingUuid: string | null;
  error: string;
  externalError: string;
  accounts: AccountInfo[];
  accountHeads: Record<string, SkinInfo>;
  accountListOpen: boolean;
  setAccountListOpen(open: boolean): void;
  skin: SkinInfo | null;
  startSignIn(): Promise<void>;
  cancelSignIn(): void;
  reopenBrowser(): void;
  switchAccount(account: AccountInfo): Promise<void>;
  removeAccount(account: AccountInfo): Promise<void>;
  signOut(notify: boolean): void;
  refreshSkin(): Promise<void>;
  startExternalLogin(apiRoot: string, username: string, password: string): Promise<boolean>;
  logoutExternal(): void;
  updateMsAuth(data: MsAuthData): void;
  updateExternalAuth(data: ExternalAuthData): void;
}

const AuthContext = createContext<AuthApi | null>(null);

export function useAuth(): AuthApi {
  const api = useContext(AuthContext);
  if (!api) throw new Error('useAuth must be used inside AuthProvider');
  return api;
}

function authErrorMessage(result: any): string {
  const code: string = String(result?.code || '');
  if (code) {
    const key: string = `ui.auth_error_${code}`;
    const translated: string = t(key);
    if (translated !== key) return translated;
  }
  return String(result?.message || t('ui.sign_in_failed'));
}

function rememberAuthMode(mode: AuthMode): void {
  try {
    localStorage.setItem('gpcl:authMode', mode);
  } catch {}
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { show: showToast } = useToast();
  const { confirm } = useDialog();

  const [mode, setModeState] = useState<AuthMode>('offline');
  const [ms, setMsState] = useState<MsAuthData | null>(null);
  const [external, setExternalState] = useState<ExternalAuthData | null>(null);
  const [signingIn, setSigningInState] = useState(false);
  const [externalSigningIn, setExternalSigningInState] = useState(false);
  const [switchingUuid, setSwitchingUuidState] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [externalError, setExternalError] = useState('');
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [accountHeads, setAccountHeads] = useState<Record<string, SkinInfo>>({});
  const [accountListOpen, setAccountListOpen] = useState(false);
  const [skin, setSkin] = useState<SkinInfo | null>(null);

  const modeRef = useRef<AuthMode>(mode);
  const msRef = useRef<MsAuthData | null>(ms);
  const signingRef = useRef(signingIn);
  const externalSigningRef = useRef(externalSigningIn);
  const switchingRef = useRef<string | null>(null);
  const headCache = useRef(new Map<string, SkinInfo>());

  const applyMode = useCallback((next: AuthMode) => {
    modeRef.current = next;
    setModeState(next);
  }, []);

  const applyMs = useCallback((next: MsAuthData | null) => {
    msRef.current = next;
    setMsState(next);
  }, []);

  const applyExternal = useCallback((next: ExternalAuthData | null) => {
    setExternalState(next);
  }, []);

  const applySigning = useCallback((next: boolean) => {
    signingRef.current = next;
    setSigningInState(next);
  }, []);

  const applyExternalSigning = useCallback((next: boolean) => {
    externalSigningRef.current = next;
    setExternalSigningInState(next);
  }, []);

  const applyExternalRef = useRef<ExternalAuthData | null>(external);
  applyExternalRef.current = external;

  const applySkinFor = useCallback(async (uuid: string, refresh: boolean): Promise<boolean> => {
    try {
      const result: any = await window.gpcl.getMicrosoftAvatar(uuid, refresh);
      if (!msRef.current || !sameAccount(msRef.current.uuid, uuid)) return false;
      if (result?.dataUrl) {
        const info: SkinInfo = {
          dataUrl: String(result.dataUrl),
          width: Number(result.width) || 64,
          height: Number(result.height) || 64,
        };
        headCache.current.set(keyOf(uuid), info);
        setAccountHeads((heads) => ({ ...heads, [keyOf(uuid)]: info }));
        setSkin(info);
        return true;
      }
      setSkin(null);
      return false;
    } catch {
      if (msRef.current && sameAccount(msRef.current.uuid, uuid)) setSkin(null);
      return false;
    }
  }, []);

  const loadAccounts = useCallback(async () => {
    let list: AccountInfo[] = [];
    try {
      const result: any = await window.gpcl.listMicrosoftAccounts();
      list = Array.isArray(result?.accounts) ? result.accounts : [];
    } catch {
      list = [];
    }
    setAccounts(list);

    const cached: Record<string, SkinInfo> = {};
    for (const account of list) {
      const cachedInfo = headCache.current.get(keyOf(account.uuid));
      if (cachedInfo) cached[account.uuid] = cachedInfo;
    }
    if (Object.keys(cached).length) setAccountHeads((heads) => ({ ...heads, ...cached }));

    for (const account of list) {
      const key = keyOf(account.uuid);
      if (!key || headCache.current.has(key)) continue;
      try {
        const result: any = await window.gpcl.getMicrosoftAvatar(account.uuid, false);
        if (!result?.dataUrl) continue;
        const info: SkinInfo = {
          dataUrl: String(result.dataUrl),
          width: Number(result.width) || 64,
          height: Number(result.height) || 64,
        };
        headCache.current.set(key, info);
        setAccountHeads((heads) => ({ ...heads, [key]: info }));
      } catch {}
    }
  }, []);

  const applyAccount = useCallback(
    (result: any, refresh: boolean) => {
      if (!result || result.status !== 'success' || !result.uuid || !result.username || !result.accessToken) return;
      const data: MsAuthData = {
        uuid: String(result.uuid),
        username: String(result.username),
        accessToken: String(result.accessToken),
        expiresAt: Number(result.expiresAt) || undefined,
      };
      applyMs(data);
      applyMode('microsoft');
      setError('');
      void applySkinFor(data.uuid, refresh);
    },
    [applyMs, applyMode, applySkinFor],
  );

  const signOut = useCallback(
    (notify: boolean) => {
      applyMs(null);
      applySigning(false);
      setError('');
      setSkin(null);
      setAccountListOpen(false);
      if (window.gpcl?.logoutMicrosoftAuth) void window.gpcl.logoutMicrosoftAuth();
      if (notify) showToast('ui.signed_out', '', 'info');
    },
    [applyMs, applySigning, showToast],
  );

  const startSignIn = useCallback(async () => {
    if (signingRef.current) return;
    applySigning(true);
    setAccountListOpen(false);
    setError('');
    try {
      await window.gpcl.startMicrosoftAuth();
    } catch (e: any) {
      applySigning(false);
      setError(e?.message || t('ui.sign_in_failed'));
    }
  }, [applySigning]);

  const cancelSignIn = useCallback(() => {
    if (window.gpcl?.cancelMicrosoftAuth) void window.gpcl.cancelMicrosoftAuth();
  }, []);

  const reopenBrowser = useCallback(() => {
    if (window.gpcl?.openMicrosoftAuthBrowser) void window.gpcl.openMicrosoftAuthBrowser();
  }, []);

  const switchAccount = useCallback(
    async (account: AccountInfo) => {
      if (msRef.current && sameAccount(msRef.current.uuid, account.uuid)) {
        setAccountListOpen(false);
        return;
      }
      if (signingRef.current || switchingRef.current) return;

      switchingRef.current = account.uuid;
      setSwitchingUuidState(account.uuid);
      setError('');
      try {
        const result: any = await window.gpcl.switchMicrosoftAccount(account.uuid);
        if (result?.status === 'success') {
          setAccountListOpen(false);
          applyAccount(result, true);
          showToast('ui.signed_in', t('ui.signed_in_as', { name: result.username }), 'success');
          void loadAccounts();
        } else {
          const message = authErrorMessage(result);
          setError(message);
          showToast('ui.switch_account_failed', message, 'error');
        }
      } catch (e: any) {
        const message = e?.message || t('ui.switch_account_failed');
        setError(message);
        showToast('ui.switch_account_failed', message, 'error');
      } finally {
        switchingRef.current = null;
        setSwitchingUuidState(null);
      }
    },
    [applyAccount, loadAccounts, showToast],
  );

  const removeAccount = useCallback(
    async (account: AccountInfo) => {
      const ok = await confirm({
        title: t('ui.remove_account'),
        message: t('ui.remove_account_locally', { name: account.username }),
        confirmText: t('ui.remove'),
        cancelText: t('ui.cancel'),
        danger: true,
      });
      if (!ok) return;

      try {
        const result: any = await window.gpcl.removeMicrosoftAccount(account.uuid);
        if (Array.isArray(result?.accounts)) {
          setAccounts(result.accounts);
        } else {
          setAccounts((list) => list.filter((item) => !sameAccount(item.uuid, account.uuid)));
        }
        headCache.current.delete(keyOf(account.uuid));
        setAccountHeads((heads) => {
          const next = { ...heads };
          delete next[keyOf(account.uuid)];
          return next;
        });
        if (msRef.current && sameAccount(msRef.current.uuid, account.uuid)) {
          applyMs(null);
          setSkin(null);
        }
        showToast('ui.account_removed', account.username, 'info');
      } catch (e: any) {
        showToast('ui.remove_account', e?.message || '', 'error');
      }
    },
    [applyMs, confirm, showToast],
  );

  const refreshSkin = useCallback(async () => {
    const current = msRef.current;
    if (!current) return;
    const ok = await applySkinFor(current.uuid, true);
    if (ok) showToast('ui.skin_refreshed', '', 'success');
    else showToast('ui.skin_unavailable', '', 'warning');
  }, [applySkinFor, showToast]);

  const startExternalLogin = useCallback(
    async (apiRoot: string, username: string, password: string): Promise<boolean> => {
      if (externalSigningRef.current) return false;
      const root = apiRoot.trim();
      const loginName = username.trim();
      if (!root || !loginName || !password) {
        setExternalError(t('ui.external_login_missing'));
        return false;
      }

      applyExternalSigning(true);
      externalSigningRef.current = true;
      setExternalError('');
      try {
        const result: any = await window.gpcl.startExternalAuth({ apiRoot: root, username: loginName, password });
        if (result?.status === 'success' && result.account) {
          applyExternal({
            apiRoot: String(result.account.apiRoot || root),
            uuid: String(result.account.uuid || ''),
            username: String(result.account.username || ''),
            accessToken: String(result.account.accessToken || ''),
          });
          if (modeRef.current !== 'external') {
            applyMode('external');
            rememberAuthMode('external');
          }
          setExternalError('');
          showToast('ui.signed_in', t('ui.signed_in_as', { name: result.account.username }), 'success');
          return true;
        }
        const message = String(result?.message || t('ui.sign_in_failed'));
        setExternalError(message);
        showToast('ui.sign_in_failed', message, 'error');
        return false;
      } catch (e: any) {
        setExternalError(e?.message || t('ui.sign_in_failed'));
        return false;
      } finally {
        applyExternalSigning(false);
        externalSigningRef.current = false;
      }
    },
    [applyExternal, applyExternalSigning, applyMode, showToast],
  );

  const logoutExternal = useCallback(() => {
    applyExternal(null);
    setExternalError('');
    if (window.gpcl?.logoutExternalAuth) void window.gpcl.logoutExternalAuth();
    setSkin(null);
    showToast('ui.signed_out', '', 'info');
  }, [applyExternal, showToast]);

  const updateMsAuth = useCallback(
    (data: MsAuthData) => {
      applyMs(data);
    },
    [applyMs],
  );

  const updateExternalAuth = useCallback(
    (data: ExternalAuthData) => {
      applyExternal(data);
    },
    [applyExternal],
  );

  const setMode = useCallback(
    (next: AuthMode) => {
      if (next === 'offline') {
        if (signingRef.current) {
          applySigning(false);
          if (window.gpcl?.cancelMicrosoftAuth) void window.gpcl.cancelMicrosoftAuth();
        }
        if (modeRef.current === 'offline') return;
        applyMode('offline');
        rememberAuthMode('offline');
        setSkin(null);
        return;
      }

      if (next === modeRef.current) return;
      applyMode(next);
      rememberAuthMode(next);
      if (next === 'microsoft') {
        setError('');
        if (msRef.current) void applySkinFor(msRef.current.uuid, false);
      } else {
        setExternalError('');
        setSkin(null);
      }
    },
    [applyMode, applySigning, applySkinFor],
  );

  useEffect(() => {
    const offAuth = window.gpcl?.onMicrosoftAuthResult?.((result: any) => {
      applySigning(false);
      if (result?.status === 'success') {
        applyAccount(result, true);
        void loadAccounts();
        showToast('ui.signed_in', t('ui.signed_in_as', { name: result.username }), 'success');
        return;
      }
      if (result?.status === 'timeout') {
        const message = t('ui.sign_in_timed_out_please_try_again');
        setError(message);
        showToast('ui.sign_in_timed_out', message, 'error');
        return;
      }
      if (result?.status === 'error') {
        if (result.code === 'cancelled') {
          setError('');
          return;
        }
        const message = authErrorMessage(result);
        setError(message);
        showToast('ui.sign_in_failed', message, 'error');
      }
    });

    const onExpired = () => {
      if (!msRef.current) return;
      applyMs(null);
      applySigning(false);
      setSkin(null);
      setAccountListOpen(false);
      setError(t('ui.auth_login_required'));
      if (window.gpcl?.logoutMicrosoftAuth) void window.gpcl.logoutMicrosoftAuth();
    };
    window.addEventListener('gpcl-auth-expired', onExpired);

    void (async () => {
      try {
        const stored: any = await window.gpcl.getMicrosoftAuth();
        if (stored?.status === 'success' && stored.uuid && stored.username && stored.accessToken) {
          applyMs({
            uuid: String(stored.uuid),
            username: String(stored.username),
            accessToken: String(stored.accessToken),
            expiresAt: Number(stored.expiresAt) || undefined,
          });
        }
      } catch {}

      try {
        const storedExternal: any = await window.gpcl.getExternalAuth();
        if (storedExternal?.status === 'success' && storedExternal.account) {
          const account = storedExternal.account;
          if (account.apiRoot && account.uuid && account.username && account.accessToken) {
            applyExternal({
              apiRoot: String(account.apiRoot),
              uuid: String(account.uuid),
              username: String(account.username),
              accessToken: String(account.accessToken),
            });
          }
        }
      } catch {}

      let preferred = '';
      try {
        preferred = localStorage.getItem('gpcl:authMode') || '';
      } catch {}

      if (preferred === 'external' && applyExternalRef.current) applyMode('external');
      else if (preferred === 'microsoft' && msRef.current) applyMode('microsoft');
      else if (preferred === 'offline') applyMode('offline');
      else if (!msRef.current && applyExternalRef.current) applyMode('external');
      else if (msRef.current) applyMode('microsoft');
      else applyMode('offline');

      if (msRef.current) void applySkinFor(msRef.current.uuid, false);
      void loadAccounts();
    })();

    return () => {
      window.removeEventListener('gpcl-auth-expired', onExpired);
      offAuth?.();
    };
  }, [applyAccount, applyExternal, applyMode, applyMs, applySigning, applySkinFor, loadAccounts, showToast]);

  const api = useMemo<AuthApi>(
    () => ({
      mode,
      setMode,
      ms,
      external,
      signingIn,
      externalSigningIn,
      switchingUuid,
      error,
      externalError,
      accounts,
      accountHeads,
      accountListOpen,
      setAccountListOpen,
      skin,
      startSignIn,
      cancelSignIn,
      reopenBrowser,
      switchAccount,
      removeAccount,
      signOut,
      refreshSkin,
      startExternalLogin,
      logoutExternal,
      updateMsAuth,
      updateExternalAuth,
    }),
    [
      accountHeads,
      accountListOpen,
      accounts,
      cancelSignIn,
      error,
      external,
      externalError,
      externalSigningIn,
      logoutExternal,
      mode,
      ms,
      refreshSkin,
      reopenBrowser,
      removeAccount,
      setMode,
      signOut,
      signingIn,
      skin,
      startExternalLogin,
      startSignIn,
      switchAccount,
      switchingUuid,
      updateExternalAuth,
      updateMsAuth,
    ],
  );

  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}
