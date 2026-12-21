// Calls every endpoint that exists so far on a deployed server and checks status and shape.
//
//   pnpm smoke --api https://host
//
// Set ADMIN_EMAIL and ADMIN_PASSWORD to include the admin checks.
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { WebSocket } from 'ws';

const { values: args } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: { api: { type: 'string', default: 'http://localhost:8080' } },
});

type Json = Record<string, unknown>;
let failures = 0;

function check(name: string, ok: boolean, detail: unknown = ''): void {
  if (!ok) failures += 1;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}`, ok ? '' : detail);
}

async function call(method: string, path: string, body?: Json, token?: string) {
  const response = await fetch(args.api + path, {
    method,
    headers: {
      ...(body && { 'content-type': 'application/json' }),
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Json };
}

const health = await call('GET', '/api/health');
check('GET /api/health', health.status === 200 && health.body.status === 'ok', health);

const fan = {
  email: `smoke-${randomBytes(4).toString('hex')}@example.com`,
  password: 'smoke-test-1',
};
const signup = await call('POST', '/api/auth/signup', { ...fan, name: 'Smoke Test' });
const fanToken = signup.body.token as string;
check('POST /api/auth/signup is 201 with a token', signup.status === 201 && !!fanToken, signup);
const again = await call('POST', '/api/auth/signup', { ...fan, name: 'Smoke Test' });
check('a repeated signup is 409', again.status === 409, again);
const login = await call('POST', '/api/auth/login', fan);
check('POST /api/auth/login is 200', login.status === 200 && !!login.body.token, login.status);
const wrong = await call('POST', '/api/auth/login', { ...fan, password: 'wrong-password' });
check('a wrong password is 401', wrong.status === 401, wrong);

const list = await call('GET', '/api/matches');
const demo = (list.body.matches as Json[]).find((m) => m.id === 'demo');
check('GET /api/matches includes demo', !!demo, list);
const lastSeq = Number(demo?.lastSeq ?? 0);

const since = Math.max(0, lastSeq - 5);
const recent = await call('GET', `/api/matches/demo/balls?since=${since}`);
const seqs = (recent.body.balls as { seq: number }[]).map((b) => b.seq);
check(
  'GET /balls?since is ascending with no gaps',
  seqs.length >= lastSeq - since && seqs.every((seq, i) => seq === since + 1 + i),
  seqs,
);

const simulate = (token?: string, body?: Json) =>
  call('POST', '/api/matches/demo/simulate', body, token);
check('simulate without a token is 401', (await simulate()).status === 401);
check('simulate as a fan is 403', (await simulate(fanToken)).status === 403);
const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
if (email && password) {
  const admin = await call('POST', '/api/auth/login', { email, password });
  const result = await simulate(admin.body.token as string, { action: 'resume' });
  check('simulate as an admin is 200', result.status === 200, result);
} else {
  console.log('skip  simulate as an admin (ADMIN_EMAIL and ADMIN_PASSWORD are not set)');
}

const heard = await new Promise<number[]>((resolve, reject) => {
  const ws = new WebSocket(`${args.api.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`);
  const received: number[] = [];
  const finish = () => {
    ws.close();
    resolve(received);
  };
  const timer = setTimeout(finish, 12_000);
  ws.on('error', reject);
  ws.on('message', (data: Buffer) => {
    const message = JSON.parse(data.toString()) as { type: string; seq: number };
    if (message.type !== 'ball') return;
    received.push(message.seq);
    if (message.seq < lastSeq + 3) return;
    clearTimeout(timer);
    finish();
  });
});
check(
  '/ws replays missed balls, then goes live, with no gaps',
  heard.length >= lastSeq - since + 3 && heard.every((seq, i) => seq === since + 1 + i),
  heard,
);

console.log(failures === 0 ? '\nall good' : `\n${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
