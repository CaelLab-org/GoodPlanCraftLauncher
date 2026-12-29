import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { ModManagerOverlay, type ModManagerSession } from '../components/ModManagerOverlay';

interface ModManagerApi {
  open(versionId: string, root?: string): void;
}

const ModManagerContext = createContext<ModManagerApi | null>(null);

export function useModManager(): ModManagerApi {
  const api = useContext(ModManagerContext);
  if (!api) throw new Error('useModManager must be used inside ModManagerProvider');
  return api;
}

export function ModManagerProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<ModManagerSession | null>(null);
  const nonceRef = useRef(0);

  const open = useCallback((versionId: string, root?: string): void => {
    nonceRef.current += 1;
    setSession({ versionId, root, nonce: nonceRef.current });
  }, []);

  const close = useCallback((): void => {
    setSession(null);
  }, []);

  const api = useMemo(() => ({ open }), [open]);

  return (
    <ModManagerContext.Provider value={api}>
      {children}
      <ModManagerOverlay key={session?.nonce ?? 0} session={session} onClose={close} />
    </ModManagerContext.Provider>
  );
}
