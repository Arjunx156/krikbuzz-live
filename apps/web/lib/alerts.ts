import { create } from 'zustand';
import { ApiError, getPushKey, startAlerts, stopAlerts } from './api';

const KEY = 'kbz_alerts';
/** A browser that has never done this can be refused at first, and it tries again after 30 s. */
const SLOW_MS = 60_000;

const IPHONE =
  'On an iPhone or iPad, alerts only work from the Home Screen. Tap Share, then Add to Home Screen, and open Krikbuzz from there.';
const CANNOT = 'This browser cannot show alerts. Chrome, Edge and Firefox can.';
const BLOCKED =
  'This browser is not letting us send alerts. A private window never does. In a normal window, allow notifications for this site next to its address, then try again.';
const NO_SERVICE =
  "Your browser's alert service did not answer. Try again, or use another browser.";

/** Which match somebody asked to hear about, and the last of its matches they will hear about. */
interface Alerts {
  matchId: string;
  untilInstance: number;
}

interface AlertsStore {
  alerts: Alerts | null;
  /** Why there can be no alerts in this browser, or why turning them on just failed. */
  problem: string | null;
  load: () => void;
  turnOn: (matchId: string) => Promise<void>;
  turnOff: () => Promise<void>;
}

/** Alerts belong to this browser, not to an account, so this is where we remember them. */
export const useAlerts = create<AlertsStore>((set) => ({
  alerts: null,
  problem: null,
  load: () => set({ alerts: read(), problem: whyNot() }),
  turnOn: async (matchId) => {
    set({ problem: null });
    // this is the moment the browser asks, so it only happens after a tap on our own button
    await Notification.requestPermission();
    const problem = whyNot();
    if (problem || Notification.permission !== 'granted') return set({ problem });
    try {
      const subscription = await Promise.race([askBrowser(), tooSlow()]);
      const alerts = { matchId, untilInstance: await startAlerts(matchId, subscription) };
      localStorage.setItem(KEY, JSON.stringify(alerts));
      set({ alerts });
    } catch (error) {
      set({ problem: error instanceof ApiError ? error.message : NO_SERVICE });
    }
  },
  turnOff: async () => {
    localStorage.removeItem(KEY);
    set({ alerts: null });
    const worker = await navigator.serviceWorker.ready;
    const subscription = await worker.pushManager.getSubscription();
    if (!subscription) return;
    // once the browser has let go of the address nothing can arrive, even if our server is away
    await subscription.unsubscribe();
    await stopAlerts(subscription.endpoint).catch(() => undefined);
  },
}));

/** Has the browser ask its push service for an address that our server can send to. */
async function askBrowser(): Promise<PushSubscription> {
  const { pushManager } = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: await getPushKey() };
  try {
    return await pushManager.subscribe(options);
  } catch (error) {
    // it refuses while it holds an address for another key, which is what our server had before
    const old = await pushManager.getSubscription();
    if (!old) throw error;
    await old.unsubscribe();
    return pushManager.subscribe(options);
  }
}

/** A browser that cannot reach its push service does not say so, it just never answers. */
const tooSlow = () =>
  new Promise<never>((_, reject) => setTimeout(() => reject(new Error('too slow')), SLOW_MS));

function read(): Alerts | null {
  try {
    // somebody who has taken the permission back gets no alerts, whatever we remember
    if (Notification.permission !== 'granted') return null;
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Alerts | null;
  } catch {
    return null;
  }
}

function whyNot(): string | null {
  // only Safari on an iPhone or iPad knows this word
  if (!('PushManager' in window)) return 'standalone' in navigator ? IPHONE : CANNOT;
  return Notification.permission === 'denied' ? BLOCKED : null;
}
