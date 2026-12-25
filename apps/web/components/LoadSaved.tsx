'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { keepPage, listenForInstall } from '@/lib/offline';
import { usePrefs } from '@/lib/prefs';
import { useSession } from '@/lib/session';

/** Reads what this device remembers, and has it remember this page for when there is no connection. */
export function LoadSaved() {
  const loadPrefs = usePrefs((prefs) => prefs.load);
  const loadSession = useSession((state) => state.load);
  const page = usePathname();
  useEffect(() => {
    loadPrefs();
    loadSession();
    return listenForInstall();
  }, [loadPrefs, loadSession]);
  useEffect(() => {
    // private windows and old browsers may refuse, and then the site simply needs a connection
    keepPage().catch(() => undefined);
  }, [page]);
  return null;
}
