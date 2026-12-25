import { create } from 'zustand';

/** What Chrome sends when the app can be installed. TypeScript does not know it. */
interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
}

interface Offline {
  /** This page, and everything it is made of, opens without a connection. */
  ready: boolean;
  /** Set while the browser offers to install the app. */
  install: InstallPrompt | null;
}

export const useOffline = create<Offline>(() => ({ ready: false, install: null }));

/** Once for each visit. Returns how to stop listening. */
export function listenForInstall(): () => void {
  const canInstall = (event: Event) => {
    event.preventDefault(); // our own button asks, when somebody wants it
    useOffline.setState({ install: event as InstallPrompt });
  };
  const installed = () => useOffline.setState({ install: null });
  window.addEventListener('beforeinstallprompt', canInstall);
  window.addEventListener('appinstalled', installed);
  return () => {
    window.removeEventListener('beforeinstallprompt', canInstall);
    window.removeEventListener('appinstalled', installed);
  };
}

const loaded = () =>
  document.readyState === 'complete'
    ? Promise.resolve()
    : new Promise((done) => window.addEventListener('load', done, { once: true }));

/**
 * Asks the service worker to keep the page we are on. The first visit loads its files before there
 * is a service worker to see them, so the page has to name them.
 */
export async function keepPage(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  if (process.env.NODE_ENV !== 'production') {
    // files have no hash in their names here, so one left over from a real build would serve old ones
    for (const old of await navigator.serviceWorker.getRegistrations()) await old.unregister();
    return;
  }
  await loaded();
  await navigator.serviceWorker.register('/sw.js');
  const { active } = await navigator.serviceWorker.ready;
  navigator.serviceWorker.onmessage = ({ data }) => {
    if (data === 'kept') useOffline.setState({ ready: true });
  };
  const files = performance
    .getEntriesByType('resource')
    .map(({ name }) => new URL(name))
    .filter(({ origin, pathname }) => origin === location.origin && pathname.startsWith('/_next/'))
    .map(({ pathname }) => pathname);
  active?.postMessage({ page: location.pathname, files: [...new Set(files)] });
}
