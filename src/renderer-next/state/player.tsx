import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

interface PlayerApi {
  offlineName: string;
  setOfflineName(name: string): void;
  recent: string[];
  setRecent(names: string[]): void;
  removeName(name: string): Promise<void>;
}

const PlayerContext = createContext<PlayerApi | null>(null);

export function usePlayer(): PlayerApi {
  const api = useContext(PlayerContext);
  if (!api) throw new Error('usePlayer must be used inside PlayerProvider');
  return api;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [offlineName, setOfflineName] = useState('GPCL_Player');
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const names: any = await window.gpcl.getPlayerNames();
        if (!active || !names) return;
        if (names.name) setOfflineName(String(names.name));
        if (Array.isArray(names.recent)) setRecent(names.recent);
      } catch {}
    })();
    return () => {
      active = false;
    };
  }, []);

  const removeName = useCallback(async (name: string) => {
    try {
      const result: any = await window.gpcl.deletePlayerName(name);
      if (result && Array.isArray(result.recent)) setRecent(result.recent);
    } catch {}
  }, []);

  const api = useMemo(
    () => ({ offlineName, setOfflineName, recent, setRecent, removeName }),
    [offlineName, recent, removeName],
  );

  return <PlayerContext.Provider value={api}>{children}</PlayerContext.Provider>;
}
