import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from '../../i18n';
import { Icon } from '../components/Icon';

export type ToastKind = 'info' | 'success' | 'error' | 'warning';

interface ToastItem {
  id: number;
  title: string;
  message: string;
  kind: ToastKind;
  dedupeKey?: string;
}

interface ToastApi {
  show(titleKey: string, message?: string, kind?: ToastKind, dedupeKey?: string): void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside ToastProvider');
  return api;
}

const ICONS: Record<ToastKind, string> = {
  info: 'info',
  success: 'check-circle',
  error: 'x-circle',
  warning: 'alert',
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setItems((list) => list.filter((item) => item.id !== id));
  }, []);

  const show = useCallback(
    (titleKey: string, message: string = '', kind: ToastKind = 'info', dedupeKey?: string) => {
      const id = ++seq.current;
      const item: ToastItem = { id, title: t(titleKey), message, kind, dedupeKey };
      setItems((list) => [...(dedupeKey ? list.filter((entry) => entry.dedupeKey !== dedupeKey) : list).slice(-3), item]);
      timers.current.set(id, window.setTimeout(() => dismiss(id), 4000));
    },
    [dismiss],
  );

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-container" id="toast-container" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`toast toast-${item.kind}`} role="status">
            <span className="toast-icon">
              <Icon name={ICONS[item.kind]} />
            </span>
            <div style={{ flex: 1 }}>
              <div className="toast-title">{item.title}</div>
              {item.message && <div className="toast-message">{item.message}</div>}
            </div>
            <button
              type="button"
              className="toast-close"
              aria-label={t('ui.close')}
              onClick={() => dismiss(item.id)}
            >
              <Icon name="close" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
