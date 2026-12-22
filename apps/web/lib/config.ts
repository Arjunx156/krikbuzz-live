export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';
export const WS_URL = `${API_URL.replace(/^http/, 'ws')}/ws`;
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
/** A slow or sleeping server must not hold up a page. The browser keeps trying after this. */
export const GIVE_UP_AFTER_MS = 2_500;
export const REPO_URL = 'https://github.com/Arjunx156/krikbuzz-live';
