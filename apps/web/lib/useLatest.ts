import { useEffect, useEffectEvent, useState } from 'react';

/** Loads something again and again while the page is being looked at. Keeps the last good answer. */
export function useLatest<T>(load: () => Promise<T>, everyMs: number, first: T | null = null) {
  const [data, setData] = useState<T | null>(first);
  const [failed, setFailed] = useState(false);
  const refresh = useEffectEvent(async () => {
    if (document.hidden) return;
    try {
      setData(await load());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    // the next request waits for this one, so a slow server is never asked twice at once
    const loop = async () => {
      await refresh();
      if (!stopped) timer = setTimeout(() => void loop(), everyMs);
    };
    void loop();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [everyMs]);

  return { data, failed };
}
