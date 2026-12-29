import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AchievementStack, type AchievementStackEntry } from '../components/AchievementStack';
import {
  statsSettingsFrom,
  type StatsBackfill,
  type StatsPayload,
  type StatsSettingsState,
  type StatsTab,
} from '../lib/stats';
import { useSettings } from './settings';

interface StatsApi {
  stats: StatsPayload | null;
  overlayOpen: boolean;
  activeTab: StatsTab;
  openOverlay(tab?: StatsTab): Promise<void>;
  closeOverlay(): void;
  setActiveTab(tab: StatsTab): void;
}

const StatsContext = createContext<StatsApi | null>(null);

export function useStats(): StatsApi {
  const api = useContext(StatsContext);
  if (!api) throw new Error('useStats must be used inside StatsProvider');
  return api;
}

let audioContext: any = null;

function wait(ms: number): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function playChime(step: number): void {
  try {
    const Ctor: any = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return;
    if (!audioContext) audioContext = new Ctor();
    const context: any = audioContext;
    if (context.state === 'suspended') void context.resume();
    const now: number = context.currentTime;
    const notes: number[] = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.value = notes[Math.min(notes.length - 1, Math.max(0, step))];
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.55);
  } catch {}
}

async function acknowledge(achievementIds: string[], backfill: boolean): Promise<void> {
  try {
    await window.gpcl.ackStatsNotifications({ achievementIds, backfill });
  } catch {}
}

export function StatsProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const [stats, setStats] = useState<StatsPayload | null>(null);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [activeTab, setActiveTabState] = useState<StatsTab>('overview');
  const [stackEntries, setStackEntries] = useState<AchievementStackEntry[]>([]);
  const [stackDense, setStackDense] = useState(false);
  const [stackLeaving, setStackLeaving] = useState<string[]>([]);

  const statsRef = useRef<StatsPayload | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const overlayOpenRef = useRef(false);
  const notificationShowingRef = useRef(false);
  const stackTokenRef = useRef(0);
  const refreshSeqRef = useRef(0);
  const refreshRef = useRef<() => Promise<StatsPayload | null>>(async () => null);

  const dismissStack = useCallback((): void => {
    if (!notificationShowingRef.current) return;
    stackTokenRef.current++;
    notificationShowingRef.current = false;
    setStackEntries([]);
    setStackLeaving([]);
    setStackDense(false);
    window.setTimeout(() => {
      void refreshRef.current();
    }, 0);
  }, []);

  const displayStack = useCallback(
    async (
      showIds: string[],
      backfill: StatsBackfill | null,
      options: StatsSettingsState,
    ): Promise<void> => {
      const token = ++stackTokenRef.current;
      const totalItems: number =
        showIds.length + (backfill ? 1 : 0) + (!backfill && showIds.length > 1 ? 1 : 0);
      setStackEntries([]);
      setStackLeaving([]);
      setStackDense(totalItems >= 9);
      const added: AchievementStackEntry[] = [];
      const append = (entry: AchievementStackEntry): void => {
        added.push(entry);
        setStackEntries((previous) => [...previous, entry]);
      };
      try {
        if (backfill) {
          if (token !== stackTokenRef.current) return;
          append({ key: 'summary', kind: 'summary', backfill });
          await wait(180);
          if (token !== stackTokenRef.current) return;
        }
        if (!backfill && showIds.length > 1) {
          append({ key: 'heading', kind: 'heading', count: showIds.length });
          await wait(80);
          if (token !== stackTokenRef.current) return;
        }
        let soundStep = 0;
        for (const id of showIds) {
          if (token !== stackTokenRef.current) return;
          append({ key: `achievement-${id}`, kind: 'achievement', id });
          if (options.achievementSound !== false) playChime(soundStep++);
          await wait(140);
          if (token !== stackTokenRef.current) return;
        }
        const hold = showIds.length > 1 || backfill ? 5200 : 4200;
        await wait(hold);
        if (token !== stackTokenRef.current) return;
        for (const entry of [...added].reverse()) {
          if (token !== stackTokenRef.current) return;
          setStackLeaving((previous) => [...previous, entry.key]);
          await wait(70);
        }
        await wait(320);
        if (token !== stackTokenRef.current) return;
        setStackEntries([]);
        setStackLeaving([]);
        setStackDense(false);
      } finally {
        if (token === stackTokenRef.current) {
          notificationShowingRef.current = false;
          window.setTimeout(() => {
            void refreshRef.current();
          }, 0);
        }
      }
    },
    [],
  );

  const handlePending = useCallback(
    async (payload: StatsPayload): Promise<void> => {
      const pending = payload.pending;
      if (!pending) return;
      const pendingIds: string[] = Array.isArray(pending.achievements) ? pending.achievements.slice() : [];
      const backfill: StatsBackfill | null = pending.backfill || null;
      if (!pendingIds.length && !backfill) return;
      const options = statsSettingsFrom(settingsRef.current);
      const suppressed = !options.record || options.display === 'off';
      if (suppressed || (!options.achievementNotify && !backfill)) {
        await acknowledge(pendingIds, Boolean(backfill));
        payload.pending = { achievements: [], backfill: null };
        return;
      }
      if (document.visibilityState === 'hidden') return;
      if (notificationShowingRef.current) return;
      notificationShowingRef.current = true;
      await acknowledge(pendingIds, Boolean(backfill));
      payload.pending = { achievements: [], backfill: null };
      const showIds: string[] = options.achievementNotify ? pendingIds : [];
      void displayStack(showIds, backfill, options);
    },
    [displayStack],
  );

  const refreshStats = useCallback(async (): Promise<StatsPayload | null> => {
    const seq = ++refreshSeqRef.current;
    let payload: StatsPayload | null;
    try {
      payload = await window.gpcl.getStats();
    } catch {
      return null;
    }
    if (seq !== refreshSeqRef.current) return null;
    if (!payload || payload.error) return null;
    statsRef.current = payload;
    setStats(payload);
    await handlePending(payload);
    return payload;
  }, [handlePending]);

  const openOverlay = useCallback(async (tab: StatsTab = 'overview'): Promise<void> => {
    setActiveTabState(tab);
    let payload = statsRef.current;
    if (!payload) payload = await refreshRef.current();
    if (!payload) return;
    overlayOpenRef.current = true;
    setOverlayOpen(true);
  }, []);

  const closeOverlay = useCallback((): void => {
    if (!overlayOpenRef.current) return;
    overlayOpenRef.current = false;
    setOverlayOpen(false);
  }, []);

  const setActiveTab = useCallback((tab: StatsTab): void => {
    setActiveTabState(tab);
  }, []);

  useEffect(() => {
    refreshRef.current = refreshStats;
  }, [refreshStats]);

  const options = statsSettingsFrom(settings);
  const hasSettings = settings !== null;
  useEffect(() => {
    if (!hasSettings) return;
    void refreshRef.current();
  }, [hasSettings, options.record, options.display, options.achievementNotify, options.achievementSound]);

  useEffect(() => {
    let off: (() => void) | undefined;
    try {
      off = window.gpcl.onStatsChanged?.(() => {
        void refreshRef.current();
      });
    } catch {}
    const onVisibility = (): void => {
      if (!document.hidden) void refreshRef.current();
    };
    const onFocus = (): void => {
      void refreshRef.current();
    };
    const onOpenStats = (): void => {
      void openOverlay('overview');
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('gpcl-open-stats', onOpenStats);
    return () => {
      try {
        off?.();
      } catch {}
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('gpcl-open-stats', onOpenStats);
    };
  }, [openOverlay]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      const dialog = document.getElementById('dialog-overlay');
      if (dialog && !dialog.classList.contains('hidden')) return;
      if (overlayOpenRef.current) {
        closeOverlay();
        return;
      }
      if (notificationShowingRef.current) dismissStack();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [closeOverlay, dismissStack]);

  const api = useMemo<StatsApi>(
    () => ({
      stats,
      overlayOpen,
      activeTab,
      openOverlay,
      closeOverlay,
      setActiveTab,
    }),
    [stats, overlayOpen, activeTab, openOverlay, closeOverlay, setActiveTab],
  );

  return (
    <StatsContext.Provider value={api}>
      {children}
      <AchievementStack
        entries={stackEntries}
        dense={stackDense}
        leaving={stackLeaving}
        onDismiss={dismissStack}
      />
    </StatsContext.Provider>
  );
}
