import type { MatchSummary, SimulateBody } from '@krikbuzz/shared';
import { HttpError } from '../errors';
import { headerFor, Simulator, type SimulatorDeps } from './runner';

export const DEMO = 'demo';
const MAX_MATCHES = 5;

/** Every match this server knows about, one simulator each. */
export class SimulatorManager {
  private readonly sims = new Map<string, Simulator>();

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

  /** Runs one admin action and returns the match's state after it. */
  async control(id: string, body: SimulateBody) {
    if (body.action === 'start' && !this.has(id)) return (await this.startNew(id)).status();
    const sim = this.get(id);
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
    }
    return sim.status();
  }

  private async startNew(id: string): Promise<Simulator> {
    if (this.sims.size >= MAX_MATCHES) {
      throw new HttpError(409, 'too_many_matches', `Only ${MAX_MATCHES} matches can exist.`);
    }
    // the fixture after the demo's, so two different games are on
    const instance = this.get(DEMO).status().instance + 1;
    await this.deps.store.ensureMatch(id, instance, headerFor(instance, 'live'));
    const sim = await this.add(id, instance, 0);
    sim.start();
    return sim;
  }
}
