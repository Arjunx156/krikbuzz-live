export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';
export const WS_URL = `${API_URL.replace(/^http/, 'ws')}/ws`;
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
export const REPO_URL = 'https://github.com/Arjunx156/krikbuzz-live';
