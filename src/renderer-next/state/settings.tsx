import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppSettings } from '../../types';
import { useToast } from './toast';

interface SettingsApi {
  settings: AppSettings | null;
  update(mutate: (draft: AppSettings) => void): Promise<void>;
  reload(): Promise<void>;
}

const SettingsContext = createContext<SettingsApi | null>(null);

export function useSettings(): SettingsApi {
  const api = useContext(SettingsContext);
  if (!api) throw new Error('useSettings must be used inside SettingsProvider');
  return api;
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { show: showToast } = useToast();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const settingsRef = useRef<AppSettings | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const stored: AppSettings = await window.gpcl.getSettings();
        if (!active) return;
        settingsRef.current = stored;
        setSettings(stored);
      } catch {}
    })();
    return () => {
      active = false;
    };
  }, []);

  const update = useCallback(
    (mutate: (draft: AppSettings) => void) => {
      const current = settingsRef.current;
      if (!current) return Promise.resolve();

      const draft = JSON.parse(JSON.stringify(current)) as AppSettings;
      mutate(draft);
      settingsRef.current = draft;
      setSettings(draft);

      const run = queue.current.then(async () => {
        try {
          await window.gpcl.saveSettings(draft);
        } catch (error: any) {
          showToast('ui.save_failed', error?.message || '', 'error');
        }
      });
      queue.current = run;
      return run;
    },
    [showToast],
  );

  const reload = useCallback(async () => {
    try {
      const stored: AppSettings = await window.gpcl.getSettings();
      settingsRef.current = stored;
      setSettings(stored);
    } catch {}
  }, []);

  const api = useMemo(() => ({ settings, update, reload }), [settings, update, reload]);

  return <SettingsContext.Provider value={api}>{children}</SettingsContext.Provider>;
}
