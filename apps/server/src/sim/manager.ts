import type { Ball, MatchSummary, SimulateBody } from '@krikbuzz/shared';
import { SlidingWindow } from '../chat/rateLimit';
import { HttpError, tooMany } from '../errors';
import { headerFor, Simulator, type SimulatorDeps } from './runner';

export const DEMO = 'demo';
const MAX_MATCHES = 5;
const MINUTE = 60_000;

/** Every match this server knows about, one simulator each. */
export class SimulatorManager {
  private readonly sims = new Map<string, Simulator>();
  /** Matches on their way in. Two quick clicks on "start" must not make two of the same one. */
  private readonly starting = new Map<string, Promise<Simulator>>();
  /** The admin login is public, so nobody can do so much of one thing that it ruins the match. */
  private readonly pace: Partial<Record<SimulateBody['action'], SlidingWindow>> = {
    pause: new SlidingWindow(2, 5 * MINUTE),
    inject: new SlidingWindow(6, MINUTE),
    restart: new SlidingWindow(1, MINUTE),
    start: new SlidingWindow(3, MINUTE),
  };

  constructor(
    private readonly deps: SimulatorDeps,
    private readonly ballMs: number,
  ) {}

  /** Restores all matches from the database, creating the demo on first boot. */
  async load(): Promise<void> {
    await this.deps.store.ensureMatch(DEMO, 1, headerFor(1, 'live'));
    for (const row of await this.deps.store.listMatches()) {
      await this.add(row.id, row.instance, row.lastSeq);
    }
  }

  private async add(id: string, instance: number, lastSeq: number): Promise<Simulator> {
    const sim = new Simulator(id, this.ballMs, id === DEMO, this.deps);
    await sim.load(instance, lastSeq);
    this.sims.set(id, sim);
    return sim;
  }

  startAll(): void {
    for (const sim of this.sims.values()) sim.start();
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.sims.values()].map((sim) => sim.stop()));
  }

  has(id: string): boolean {
    return this.sims.has(id);
  }

  summaries(): MatchSummary[] {
    return [...this.sims.values()].map((sim) => sim.summary());
  }

  get(id: string): Simulator {
    const sim = this.sims.get(id);
    if (!sim) throw new HttpError(404, 'match_not_found', `There is no match called ${id}.`);
    return sim;
  }

  /** A ball another server bowled. */
  follow(ball: Ball): Promise<void> {
    return this.get(ball.matchId).follow(ball);
  }

  /** Runs one admin action, on every server, and returns the match's state after it. */
  async control(id: string, body: SimulateBody) {
    const isNew = body.action === 'start' && !this.has(id);
    if (!isNew) this.get(id);
    const waitMs = this.pace[body.action]?.take(isNew ? 'new' : id) ?? 0;
    if (waitMs > 0) throw tooMany(waitMs, 'That was done a moment ago. Try again');
    const state = await this.apply(id, body);
    this.deps.bus.send({ kind: 'control', matchId: id, body });
    return state;
  }

  /** The action itself, asked for by an admin here or passed on by another server. */
  async apply(id: string, body: SimulateBody) {
    const isNew = body.action === 'start' && !this.has(id);
    const sim = isNew ? await this.startNew(id) : this.get(id);
    switch (body.action) {
      case 'start':
      case 'resume':
        sim.resume();
        sim.start();
        break;
      case 'pause':
        sim.pause();
        break;
      case 'speed':
        sim.setSpeed(body.ballMs);
        break;
      case 'inject':
        sim.inject(body.event);
        break;
      case 'restart':
        sim.restart();
        break;
      case 'remove':
        await this.remove(id);
        break;
    }
    return sim.status();
  }

  private startNew(id: string): Promise<Simulator> {
    const already = this.starting.get(id);
    if (already) return already;
    const sim = this.create(id).finally(() => this.starting.delete(id));
    this.starting.set(id, sim);
    return sim;
  }

  private async create(id: string): Promise<Simulator> {
    if (this.sims.size >= MAX_MATCHES) await this.makeRoom();
    // the fixture after the demo's, so two different games are on
    const instance = this.get(DEMO).status().instance + 1;
    await this.deps.store.ensureMatch(id, instance, headerFor(instance, 'live'));
    const sim = await this.add(id, instance, 0);
    sim.start();
    return sim;
  }

  /** A finished match that nobody is watching makes way for a new one. */
  private async makeRoom(): Promise<void> {
    const done = this.summaries().find(
      ({ id, status }) => status === 'completed' && !this.deps.hub.isWatched(id),
    );
    if (!done) {
      throw new HttpError(409, 'too_many_matches', `Only ${MAX_MATCHES} matches can be on.`);
    }
    await this.remove(done.id);
    this.deps.bus.send({ kind: 'control', matchId: done.id, body: { action: 'remove' } });
  }

  /** Takes a match away for good, with its balls, predictions and chat. */
  private async remove(id: string): Promise<void> {
    if (id === DEMO) throw new HttpError(409, 'demo_stays', 'The demo match always stays on.');
    await this.get(id).stop();
    this.sims.delete(id);
    this.deps.hub.closeRoom(id);
    await this.deps.store.deleteMatch(id);
    this.deps.afterRemoval?.(id);
  }
}
