import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../../i18n';
import { Icon } from '../components/Icon';

export interface NamePromptOptions {
  title?: string;
  file?: string;
  value: string;
  note?: string;
  confirmText?: string;
}

interface NamePromptApi {
  prompt(options: NamePromptOptions): Promise<string | null>;
}

const NamePromptContext = createContext<NamePromptApi | null>(null);

export function useNamePrompt(): NamePromptApi {
  const api = useContext(NamePromptContext);
  if (!api) throw new Error('useNamePrompt must be used inside NamePromptProvider');
  return api;
}

interface Pending {
  options: NamePromptOptions;
  resolve: (value: string | null) => void;
}

export function NamePromptProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [value, setValue] = useState('');
  const pendingRef = useRef<Pending | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const prompt = useCallback((options: NamePromptOptions) => {
    return new Promise<string | null>((resolve) => {
      pendingRef.current?.resolve(null);
      const next: Pending = { options, resolve };
      pendingRef.current = next;
      setValue(options.value || '');
      setPending(next);
    });
  }, []);

  const close = useCallback((result: string | null) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    current?.resolve(result);
  }, []);

  const confirm = () => {
    const trimmed = value.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }
    close(trimmed);
  };

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pending]);

  return (
    <NamePromptContext.Provider value={{ prompt }}>
      {children}
      {pending && (
        <div
          id="name-prompt-overlay"
          className="mod-target-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close(null);
          }}
        >
          <div className="mod-target-dialog" role="dialog" aria-modal="true">
            <div className="mod-target-header">
              <h3 id="name-prompt-title">{pending.options.title || t('ui.download')}</h3>
              <button
                id="name-prompt-close"
                className="mod-target-close"
                type="button"
                aria-label={t('ui.close')}
                onClick={() => close(null)}
              >
                <Icon name="close" />
              </button>
            </div>
            <div id="name-prompt-file" className="mod-target-file">
              {pending.options.file || ''}
            </div>
            <label className="modpack-name-label" htmlFor="name-prompt-input">
              {t('ui.version_name')}
            </label>
            <input
              ref={inputRef}
              id="name-prompt-input"
              className="modpack-name-input"
              type="text"
              maxLength={64}
              spellCheck={false}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  confirm();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  close(null);
                }
              }}
            />
            <div id="name-prompt-note" className="modpack-name-note">
              {pending.options.note || ''}
            </div>
            <div className="mod-target-actions">
              <div className="mod-target-actions-right">
                <button
                  id="name-prompt-cancel"
                  className="mod-target-btn"
                  type="button"
                  onClick={() => close(null)}
                >
                  {t('ui.cancel')}
                </button>
                <button
                  id="name-prompt-confirm"
                  className="mod-target-btn primary"
                  type="button"
                  onClick={confirm}
                >
                  {pending.options.confirmText || t('ui.download')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </NamePromptContext.Provider>
  );
}
