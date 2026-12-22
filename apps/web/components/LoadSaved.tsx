'use client';

import { useEffect } from 'react';
import { usePrefs } from '@/lib/prefs';
import { useSession } from '@/lib/session';

/** Reads the saved login and settings once the page is in a browser. */
export function LoadSaved() {
  const loadPrefs = usePrefs((prefs) => prefs.load);
  const loadSession = useSession((state) => state.load);
  useEffect(() => {
    loadPrefs();
    loadSession();
  }, [loadPrefs, loadSession]);
  return null;
}
