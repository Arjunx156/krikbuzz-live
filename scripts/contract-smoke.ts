// Calls every endpoint on a deployed server and checks status and shape.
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

// an address like a guest's, so the server forgets this account after a week
const fan = {
  email: `smoke-${randomBytes(4).toString('hex')}@guest.krikbuzz.invalid`,
  password: 'smoke-test-1',
};
const signup = await call('POST', '/api/auth/signup', { ...fan, name: 'Smoke Test' });
check('POST /api/auth/signup is 201', signup.status === 201 && !!signup.body.token, signup);
const again = await call('POST', '/api/auth/signup', { ...fan, name: 'Smoke Test' });
check('a repeated signup is 409', again.status === 409, again);
const login = await call('POST', '/api/auth/login', fan);
check('POST /api/auth/login is 200', login.status === 200 && !!login.body.token, login.status);
const wrong = await call('POST', '/api/auth/login', { ...fan, password: 'wrong-password' });
check('a wrong password is 401', wrong.status === 401, wrong);
// the rest is done as a guest, because other fans can see it
const guest = await call('POST', '/api/auth/guest');
const fanToken = guest.body.token as string;
check('POST /api/auth/guest is 201', guest.status === 201 && !!fanToken, guest);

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

const snapshot = await call('GET', '/api/matches/demo/snapshot');
const { match, balls } = snapshot.body as { match?: Json; balls?: Json[] };
check('GET /snapshot has the match and its balls', !!match && !!balls?.length, snapshot.status);
const pushKey = await call('GET', '/api/push/key');
check('GET /push/key is a public key', String(pushKey.body.key).length === 87, pushKey);

type Window = { innings: number; over: number };
/** Predicts the over that is open now. The window can move between the two calls. */
async function predict(token?: string) {
  const { matches } = (await call('GET', '/api/matches')).body as { matches: Json[] };
  const { innings, over } = matches.find((m) => m.id === 'demo')!.predictionWindow as Window;
  return call('POST', '/api/matches/demo/predictions', { innings, over, bucket: '6-10' }, token);
}
let guess = await predict(fanToken);
if (guess.status !== 201) guess = await predict(fanToken);
check('POST /predictions is 201', guess.status === 201 && !!guess.body.prediction, guess);
check('predictions without a token is 401', (await predict()).status === 401);
const started = { innings: 1, over: 25, bucket: '0-5' };
const closed = await call('POST', '/api/matches/demo/predictions', started, fanToken);
check('an over that is not open is refused', closed.status >= 400 && closed.status < 500, closed);
const board = await call('GET', '/api/matches/demo/leaderboard');
check('GET /leaderboard is 200', board.status === 200 && Array.isArray(board.body.leaderboard));

const say = (text: string, token?: string) =>
  call('POST', '/api/matches/demo/chat', { text }, token);
const said = await say('What a shot', fanToken);
check('POST /chat is 201', said.status === 201 && !!said.body.message, said);
check('chat without a token is 401', (await say('hello')).status === 401);
const abuse = await say('you stupid idiot', fanToken);
check('abusive chat is 422', abuse.status === 422, abuse);
// blocked messages count towards the limit too, so nobody has to read these
const statuses = [];
for (let i = 3; i <= 6; i += 1) statuses.push((await say('you stupid idiot', fanToken)).status);
check('the sixth message in 10 seconds is 429', statuses.at(-1) === 429, statuses);

const ask = (question: string, token?: string) =>
  call('POST', '/api/matches/demo/ask', { question }, token);
const answer = await ask('What is the score?', fanToken);
check('POST /ask is 200', answer.status === 200 && /\d/.test(String(answer.body.answer)), answer);
const refusal = await ask('Who will win the World Cup?', fanToken);
check('a question outside the match is refused', refusal.body.refused === true, refusal);
check('ask without a token is 401', (await ask('What is the score?')).status === 401);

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
