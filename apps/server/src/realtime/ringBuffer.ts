import type { Ball } from '@krikbuzz/shared';

/** A ball next to its serialised form, so nothing is stringified or parsed twice. */
export interface Entry {
  seq: number;
  ball: Ball;
  frame: string;
}

export const toEntry = (ball: Ball): Entry => ({
  seq: ball.seq,
  ball,
  frame: JSON.stringify(ball),
});

/** The last few hundred balls of one match. Seqs in it are always consecutive. */
export class RingBuffer {
  private readonly entries: Entry[];

  constructor(
    private readonly capacity: number,
    initial: Entry[] = [],
  ) {
    this.entries = initial.slice(-capacity);
  }

  push(entry: Entry): void {
    this.entries.push(entry);
    if (this.entries.length > this.capacity) this.entries.shift();
  }

  /** Changes a ball that is still in here: its commentary is written after it was sent. */
  update(seq: number, change: Partial<Ball>): void {
    const index = seq - (this.entries[0]?.seq ?? seq);
    const entry = this.entries[index];
    if (entry) this.entries[index] = toEntry({ ...entry.ball, ...change });
  }

  balls(): Ball[] {
    return this.entries.map((entry) => entry.ball);
  }

  /** Up to `count` balls, ending with `seq`. */
  upTo(seq: number, count: number): Entry[] {
    const end = Math.max(0, seq + 1 - (this.entries[0]?.seq ?? seq + 1));
    return this.entries.slice(Math.max(0, end - count), end);
  }

  /** Up to `limit` balls after `since`, or null if some of them are too old to be here. */
  since(since: number, limit: number): Entry[] | null {
    const oldest = this.entries[0];
    if (!oldest) return [];
    const start = since + 1 - oldest.seq;
    return start < 0 ? null : this.entries.slice(start, start + limit);
  }
}
