import { ballName, type Ball } from '@krikbuzz/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { FanStore } from '../db/fans';
import { tooMany } from '../errors';
import type { Metrics } from '../metrics/metrics';
import { SlidingWindow } from '../chat/rateLimit';
import { isGrounded } from './grounding';
import type { Llm } from './llm';
import { ASK, ASK_WITH_RESULTS, REFUSAL } from './prompts';
import { cannotKnow, isHello, isOffTopic, quickAnswer } from './quick';
import { runTool, toolSpecs, type Source } from './tools';
import { teamName, viewOf, type MatchView } from './view';

const QUESTIONS = 20;
const WINDOW_MS = 60_000;
/**
 * Questions a day that may go to a model. A model's calls are few and shared by everybody, and
 * anyone can have as many accounts as they like, so an address has a limit of its own.
 */
const A_FAN = 30;
const AN_ADDRESS = 90;
const DAY_MS = 24 * 60 * 60_000;
const MAX_LOOKUPS = 3;
/** For both calls together. Usually they take one, but a free model can have a slow evening. */
const BUDGET_MS = 10_000;
/** The most the first call may use of that, so the second one is not left without. */
const FIRST_CALL_MS = 6_000;

const NOT_STARTED = 'No ball has been bowled in this match yet.';
const NO_MODEL = "I can't answer that one right now. Try the score, a player, a bowler or an over.";
const HELLO =
  'Ask me about this match: the score, a player, a bowler, an over, or what you missed.';

/** Who is asking, and from where. */
export interface Fan {
  userId: string;
  address: string;
}

export interface Answer {
  answer: string;
  /** True when we would not answer, because this match's data does not cover it. */
  refused: boolean;
  /** Every lookup the answer was built from. */
  sources: Source[];
  /** The ball it was true at. */
  asOf: string | null;
  asOfSeq: number | null;
}

/**
 * Answers questions from one match's stored balls. Whoever words the answer, our code or a model,
 * every number and name in it has to be in what the lookups returned. If not, we refuse.
 */
export class Asker {
  private readonly pace = new SlidingWindow(QUESTIONS, WINDOW_MS);
  private readonly byFan = new SlidingWindow(A_FAN, DAY_MS);
  private readonly byAddress = new SlidingWindow(AN_ADDRESS, DAY_MS);

  constructor(
    private readonly llm: Llm,
    private readonly store: FanStore,
    private readonly metrics: Metrics,
    private readonly log: FastifyBaseLogger,
  ) {}

  async answer(matchId: string, asker: Fan, question: string, recent: Ball[]): Promise<Answer> {
    const waitMs = this.pace.take(asker.userId);
    if (waitMs > 0) throw tooMany(waitMs, 'Too many questions. Ask again');

    const startedAt = performance.now();
    const view = viewOf(recent);
    const { answer, refused, sources } = view
      ? await this.think(question, view, asker)
      : refuse(NOT_STARTED);
    this.metrics.ask[refused ? 'refused' : 'answered'] += 1;
    this.store
      .logAnswer({
        userId: asker.userId,
        matchId,
        question,
        answer,
        refused,
        tools: sources,
        latencyMs: Math.round(performance.now() - startedAt),
      })
      .catch((err: unknown) => this.log.warn({ err }, 'ask_log_failed'));
    return {
      answer,
      refused,
      sources,
      asOf: view ? ballName(view.last) : null,
      asOfSeq: view?.last.seq ?? null,
    };
  }

  private async think(question: string, view: MatchView, asker: Fan): Promise<Thought> {
    if (isHello(question)) return { answer: HELLO, refused: false, sources: [] };
    if (cannotKnow(question)) return refuse();
    const quick = quickAnswer(question, view);
    if (quick) return this.check(quick.answer, quick.sources, view);
    if (isOffTopic(question, view.squads)) return refuse();
    if (this.byFan.take(asker.userId) || this.byAddress.take(asker.address))
      return refuse(NO_MODEL);

    const deadline = Date.now() + BUDGET_MS;
    const sources = await this.lookUp(question, view);
    if (sources === null) return refuse(NO_MODEL);
    // it asked for nothing, so whatever it says next would not come from this match
    if (sources.length === 0) return refuse();
    return this.write(question, view, sources, deadline);
  }

  /** First call: the model reads the question and picks lookups. It does not see any scores. */
  private async lookUp(question: string, view: MatchView): Promise<Source[] | null> {
    const { innings, battingTeam, bowlingTeam } = view.last;
    const now = `Innings ${innings} is being played: ${teamName(battingTeam)} are batting and ${teamName(bowlingTeam)} are bowling.`;
    const reply = await this.llm.complete({
      purpose: 'ask',
      temperature: 0,
      timeoutMs: FIRST_CALL_MS,
      tools: toolSpecs,
      messages: [
        { role: 'system', content: ASK },
        { role: 'user', content: `${now}\n${quoted(question)}` },
      ],
    });
    if (!reply) return null;
    const calls = reply.toolCalls.slice(0, MAX_LOOKUPS);
    return calls.map(({ function: { name, arguments: args } }) => runTool(view, name, args));
  }

  /** Second call: the model words an answer from what the lookups found. Then we check it. */
  private async write(
    question: string,
    view: MatchView,
    sources: Source[],
    deadline: number,
  ): Promise<Thought> {
    const reply = await this.llm.complete({
      purpose: 'ask',
      temperature: 0.1,
      timeoutMs: deadline - Date.now(),
      messages: [
        { role: 'system', content: ASK_WITH_RESULTS },
        {
          role: 'user',
          content: `${quoted(question)}\n<results>${JSON.stringify(sources)}</results>`,
        },
      ],
    });
    if (!reply?.text) return refuse(NO_MODEL);
    if (reply.text.includes(REFUSAL)) return refuse();
    return this.check(reply.text, sources, view);
  }

  private check(answer: string, sources: Source[], view: MatchView): Thought {
    if (isGrounded(answer, sources, view.squads)) return { answer, refused: false, sources };
    this.metrics.ask.rejected += 1;
    this.log.warn({ answer }, 'answer_rejected');
    return refuse();
  }
}

type Thought = Pick<Answer, 'answer' | 'refused' | 'sources'>;

const refuse = (answer: string = REFUSAL): Thought => ({ answer, refused: true, sources: [] });

/** Angle brackets go, so a question cannot close its own tag and carry on as instructions. */
const quoted = (question: string) => `<question>${question.replace(/[<>]/g, ' ')}</question>`;
