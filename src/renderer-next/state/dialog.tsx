import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { t } from '../../i18n';
import { Icon } from '../components/Icon';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  /** 只有一个确认按钮，用于通知类弹窗 */
  single?: boolean;
}

interface DialogApi {
  confirm(options: ConfirmOptions): Promise<boolean>;
}

const DialogContext = createContext<DialogApi | null>(null);

export function useDialog(): DialogApi {
  const api = useContext(DialogContext);
  if (!api) throw new Error('useDialog must be used inside DialogProvider');
  return api;
}

interface Pending {
  options: ConfirmOptions;
  resolve: (ok: boolean) => void;
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      pendingRef.current?.resolve(false);
      const next: Pending = { options, resolve };
      pendingRef.current = next;
      setPending(next);
    });
  }, []);

  const close = useCallback((ok: boolean) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    current?.resolve(ok);
  }, []);

  return (
    <DialogContext.Provider value={{ confirm }}>
      {/* 旧渲染层里 #dialog-overlay 位于 #crash-dialog-overlay 之前，同 z-index 时后者压住它；
          这个顺序不能挪到 children 后面，否则“查看详情”等弹窗层级会跟旧版不一致。 */}
      {pending && (
        <div id="dialog-overlay" className="dialog-overlay">
          <div className="dialog-box">
            <div className="dialog-header">
              <span id="dialog-icon" className="dialog-icon">
                <Icon name={pending.options.danger ? 'alert' : 'info'} />
              </span>
              <h3 id="dialog-title" className="dialog-title">
                {pending.options.title}
              </h3>
            </div>
            <div className="dialog-body">
              <p id="dialog-message" className="dialog-message">
                {pending.options.message || ''}
              </p>
            </div>
            <div className="dialog-footer" id="dialog-footer-confirm">
              {!pending.options.single && (
                <button
                  id="dialog-btn-cancel"
                  className="dialog-btn dialog-btn-secondary"
                  type="button"
                  onClick={() => close(false)}
                >
                  {pending.options.cancelText || t('ui.no')}
                </button>
              )}
              <button
                id="dialog-btn-yes"
                className="dialog-btn dialog-btn-primary"
                type="button"
                onClick={() => close(true)}
              >
                {pending.options.confirmText || (pending.options.single ? t('ui.ok') : t('ui.yes'))}
              </button>
            </div>
          </div>
        </div>
      )}
      {children}
    </DialogContext.Provider>
  );
}
