import { useEffect, useState } from 'react';

const listeners = new Set<() => void>();

export function notifyLocaleChanged(): void {
  for (const listener of listeners) listener();
}

/** 订阅语言切换，让整棵树重新渲染（setLocale 本身不会触发 React 更新）。 */
export function useLocaleRevision(): number {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const listener = (): void => setRevision((value) => value + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return revision;
}
