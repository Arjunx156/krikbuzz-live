import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Moderator } from '../src/ai/moderation';
import { SlidingWindow } from '../src/chat/rateLimit';
import { isAbusive, isAbusiveName, isAdvert } from '../src/chat/wordFilter';
import { FakeLlm } from './fakeLlm';
import { createTestDb, startTestServer, until, type TestServer } from './helpers';

describe('the word filter', () => {
  it.each([
    'you are a fucking idiot',
    'FUUUUCK',
    'what a b1tch',
    'saala kutta',
    'madarchod',
    'tu chutiya hai',
    'mc kya ball thi',
    'kya shot tha bc',
    'stfu everyone',
    'tatti bowling, randi',
    'poda punda',
    'nee oru thevdiya',
    'lanja kodaka',
    'khankir chele',
    // in disguise
    'f u c k you',
    'f.u.c.k this',
    'f-u-c-k',
    'fück off',
    'sh1t captain',
    '$h!t bowling',
    'f**k that',
    'ｆｕｃｋ this',
    '𝓯𝓾𝓬𝓴 this',
    'fu\u200bck this',
    'fuсk this', // the c is Cyrillic
    'phuck you',
    'fvck this',
    'fuuck',
    'kcuf',
    'chu tiya captain',
    'be hen chod',
    'ass hole',
    'chuuttiyaa',
    'idioot',
    'n i g g e r',
    'चूतिया है ये',
    'साले मादरचोद',
    'भोसड़ी के',
    'डेढ़ सौ का गाँड', // with the other nasal sign
    'போடா புண்டை',
    // at somebody
    'you are so stupid',
    'ur useless',
    'you guys are pathetic',
    "you're trash",
    'You suck',
    'you absolute clown',
    'you are a monkey',
    'tu gadha hai kya',
    'tum log nikamme ho',
    'teri maa ki',
    'get back to the kitchen',
    'go back to your country',
    // threats
    'go kill yourself',
    'kill your family',
    'i will find you',
    'I know where you live',
    'I hope you die',
    'ghar aake maarunga tujhe',
    'tujhe jaan se maar dunga',
    'tumhe kaat dalenge',
  ])('blocks "%s"', (text) => {
    expect(isAbusive(text)).toBe(true);
  });

  it.each([
    'what a shot!',
    "that's a killer yorker",
    'a classic innings, great assessment',
    'I am from Scunthorpe',
    'mishit straight to the fielder',
    'the captain´s hit is safe',
    'he sniggered at the umpire',
    'pass the ball',
    'this is a useless shot',
    'Hawks are going to destroy Panthers today',
    'shoot, that was close',
    'you called it! 6-10 it is',
    'he has 4 wickets and 50 runs at 5.5',
    'dicky pitch, tricky spinner',
    'the bowler was hit for six 5 times!!!',
    'cocktail hour at the grape bar',
    'this pressure will kill your run rate',
    'shoot you a message later',
    'four *or* six, **it** counts',
    'my mother fan of Hawks since forever',
    'Niger, Essex and Sussex',
    'fire retardant pads, swanky bat',
    'bc he bowls faster',
    'M C Sharma to B C Roy',
    'gud shot, sexy cover drive',
    // Hinglish that only looks bad
    'kya shot hai yaar, mast!',
    'kya chakka maara, uske baad chauka',
    'saala kya over tha',
    'pakki baat hai, jeet pakki',
    'aaj chutti hai',
    'chutti aaj hai kya',
    'meri bhen chali gayi',
    'unko hara milna mushkil hai',
    'Gandhi ground par match hai',
    'team ki ke liye tension',
    'Hawks ne Panthers ko maar dala',
    'tera record tod dunga',
    'phir se six! photo le lo',
    'क्या शॉट है, मज़ा आ गया',
    'आज छुट्टी है, गांधी मैदान चलो',
    'அருமையான ஷாட்',
  ])('lets "%s" through', (text) => {
    expect(isAbusive(text)).toBe(false);
  });

  it('allows initials in a name, though the same letters are abuse in chat', () => {
    expect(['MC Mary', 'B.C. Roy', 'M C Sharma'].some(isAbusiveName)).toBe(false);
    expect(isAbusiveName('chutiya no 1')).toBe(true);
  });

  it.each([
    'see http://x.co',
    'www.win.xyz',
    'free money at bets.com',
    't.co/abc',
    'free money at bets dot com',
    '1xbet . com',
    'call 98765 43210',
    'whatsapp +91-9876543210',
    'telegram @hawks_tips',
    'join my telegram group',
  ])('takes "%s" for an advert', (text) => {
    expect(isAdvert(text)).toBe(true);
  });

  it.each([
    '15.3 overs',
    'out.in the end',
    'run rate 9.10',
    'wow...nice',
    '1 4 6 4 1 2 0 0 6 4 1 1',
    '163 all out, then 164 for 1',
    'we need 35 from 27',
    'saw it on insta',
    'dot dot dot, come on',
  ])('does not take "%s" for one', (text) => {
    expect(isAdvert(text)).toBe(false);
  });
});

describe('the pace limit', () => {
  it('allows 5 in any 10 seconds and says how long to wait', () => {
    const pace = new SlidingWindow(5, 10_000);
    for (const at of [0, 1_000, 2_000, 3_000, 4_000]) expect(pace.take('fan', at)).toBe(0);
    expect(pace.take('fan', 5_000)).toBe(5_000);
    expect(pace.take('someone else', 5_000)).toBe(0);
    // the first one drops out of the window, and being turned away did not count
    expect(pace.take('fan', 10_000)).toBe(0);
    expect(pace.take('fan', 10_500)).toBe(500);
  });
});

describe('the AI moderator', () => {
  const judge = async (said: string | null) => {
    const llm = new FakeLlm();
    llm.willSay(said);
    return { opinion: await new Moderator(llm.asLlm).check('hello "there"'), llm };
  };

  it('reads the verdict and passes the message on as data', async () => {
    const { opinion, llm } = await judge('{"allow": false, "category": "harassment"}');
    expect(opinion).toEqual({ allow: false, category: 'harassment' });
    expect(llm.asked[0]!.messages[1]!.content).toBe('MESSAGE: "hello \\"there\\""');
  });

  it.each([null, 'Sure! It looks fine.', '{"allow": "yes"}'])(
    'has no opinion when the answer is %j',
    async (said) => {
      expect((await judge(said)).opinion).toBeNull();
    },
  );
});

describe('POST /api/matches/:id/chat', () => {
  let db: Awaited<ReturnType<typeof createTestDb>>;
  let server: TestServer;
  beforeAll(async () => {
    db = await createTestDb();
    server = await startTestServer(db.url, { SIM_AUTOSTART: 'false' });
  });
  afterAll(async () => {
    await server.close();
    await db.drop();
  });

  const say = (text: unknown, token?: string) =>
    server.call('POST', '/api/matches/demo/chat', { token, body: { text } });

  it('stores a message and shows it to everybody', async () => {
    const { token } = await server.signupFan();
    const other = server.connect('matchId=demo');
    await other.until(() => other.messages.some((m) => m.type === 'replay_done'));
    const res = await say('  what a   shot ', token);
    expect(res.status).toBe(201);
    expect(res.body.message).toEqual({
      id: expect.any(Number),
      userId: expect.any(String),
      name: 'Test Fan',
      text: 'what a shot',
      createdAt: expect.any(String),
    });
    await other.until(() => other.messages.some((m) => m.type === 'chat'));
    expect(other.messages.at(-1)).toEqual({ type: 'chat', ...res.body.message });
    const history = await server.call('GET', '/api/matches/demo/chat');
    expect(history.body.messages).toEqual([res.body.message]);
    await other.close();
  });

  it('drops characters nobody can see, and does not trip over them', async () => {
    const { token } = await server.signupFan();
    const res = await say('good\u0000 ball\u202E', token);
    expect(res.status).toBe(201);
    expect(res.body.message.text).toBe('good ball');
  });

  it('answers 422 to abuse and links, and never shows them', async () => {
    const { token } = await server.signupFan();
    const other = server.connect('matchId=demo');
    await other.until(() => other.messages.some((m) => m.type === 'replay_done'));
    const abuse = await say('you are a f.u.c.k.i.n.g idiot', token);
    expect(abuse.status).toBe(422);
    expect(abuse.body).toMatchObject({
      error: 'blocked',
      reason: 'abusive_language',
      message: "Not sent: abusive language isn't allowed here.",
    });
    const link = await say('win big at www.bets.com', token);
    expect(link.status).toBe(422);
    expect(link.body.reason).toBe('links');
    await say('nice over', token);
    await other.until(() => other.messages.some((m) => m.type === 'chat'));
    const shown = other.messages.flatMap((m) => (m.type === 'chat' ? m.text : []));
    expect(shown).toEqual(['nice over']);
    await other.close();
  });

  it('answers 429 to the sixth message in 10 seconds, blocked ones included', async () => {
    const { token } = await server.signupFan();
    const statuses = [];
    for (const text of ['one', 'two', 'you stupid', 'four', 'five', 'six']) {
      statuses.push((await say(text, token)).status);
    }
    expect(statuses).toEqual([201, 201, 422, 201, 201, 429]);
    const res = await say('seven', token);
    expect(res.body).toMatchObject({ error: 'rate_limited', retryAfterMs: expect.any(Number) });
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(Number(res.headers.get('retry-after'))).toBeLessThanOrEqual(10);
    // somebody else can still talk
    expect((await say('hi', (await server.signupFan()).token)).status).toBe(201);
  });

  it('is 401 without a token, 400 for bad text and 404 for no such match', async () => {
    const { token } = await server.signupFan();
    expect((await say('hello')).status).toBe(401);
    for (const text of ['', '   ', '\u200B\u2060', 'x'.repeat(281), 5, undefined]) {
      expect((await say(text, token)).status).toBe(400);
    }
    const path = '/api/matches/nope/chat';
    expect((await server.call('POST', path, { token, body: { text: 'hi' } })).status).toBe(404);
  });

  it('keeps a record of every decision', async () => {
    await until(async () => {
      const { ai } = (await server.call('GET', '/api/status')).body;
      return ai.moderation.blocked >= 3 && ai.moderation.failsafe > 0;
    });
  });
});
