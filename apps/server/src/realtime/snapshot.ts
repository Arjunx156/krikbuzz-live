import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { MatchSummary } from '@krikbuzz/shared';
import { TEAMS } from '../sim/players';
import type { Hub } from './hub';

const zip = promisify(gzip);
/** The end of the match before, so a page opened early in a new one is not empty. */
const FROM_LAST_MATCH = 12;
/** Every side in batting order, so a scorecard can say who is still to come. */
const SQUADS = JSON.stringify(
  Object.fromEntries(TEAMS.map(({ code, players }) => [code, players.map(({ name }) => name)])),
);

interface Snapshot {
  seq: number;
  json: string;
  zipped: Promise<Buffer>;
}

/**
 * Everything a page needs to draw a match: its summary, the squads, every ball and the highlights.
 * It is put together and zipped once per ball at most, then handed to everyone who asks, because
 * zipping it for each visitor would use up a small server's CPU.
 */
export class Snapshots {
  private readonly latest = new Map<string, Snapshot>();

  constructor(private readonly hub: Hub) {}

  of(match: MatchSummary, highlights: unknown): Snapshot {
    const { id, lastSeq: seq, instance } = match;
    const ready = this.latest.get(id);
    if (ready?.seq === seq) return ready;

    const entries = this.hub.recentEntries(id);
    const start = entries.findIndex(({ ball }) => ball.instance === instance);
    const from = start === -1 ? entries.length : start;
    // each ball is already text, so this only glues them together
    const balls = entries.slice(Math.max(0, from - FROM_LAST_MATCH)).map(({ frame }) => frame);
    const json = `{"match":${JSON.stringify(match)},"squads":${SQUADS},"balls":[${balls.join()}],"highlights":${JSON.stringify(highlights)}}`;
    const snapshot = { seq, json, zipped: zip(json) };
    this.latest.set(id, snapshot);
    return snapshot;
  }

  forget(matchId: string): void {
    this.latest.delete(matchId);
  }
}
