/** Keeps the last `size` samples so percentiles stay cheap and memory stays flat. */
export class Reservoir {
  private readonly samples: number[] = [];
  private next = 0;

  constructor(private readonly size = 500) {}

  add(value: number): void {
    this.samples[this.next] = value;
    this.next = (this.next + 1) % this.size;
  }

  /** p from 0 to 100. Null until there is a sample. */
  percentile(p: number): number | null {
    if (this.samples.length === 0) return null;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const index = Math.max(0, Math.ceil((p / 100) * sorted.length) - 1);
    return Math.round(sorted[index]! * 100) / 100;
  }
}

export class Metrics {
  readonly insertMs = new Reservoir();
  readonly broadcastLoopMs = new Reservoir();
  readonly tickToSendMs = new Reservoir();
  persistFailures = 0;
  tickOverruns = 0;
  writeConflicts = 0;
  peakClients = 0;
  replaysServed = 0;
  replayBallsServed = 0;
  slowConsumerCloses = 0;
  readonly chat = { messages: 0, rateLimited: 0 };
  readonly moderation = { allowed: 0, blocked: 0, failsafe: 0 };
  /** `rejected` counts model answers that failed the grounding check and were never shown. */
  readonly commentary = { llm: 0, template: 0, rejected: 0 };
  readonly ask = { answered: 0, refused: 0, rejected: 0 };
  readonly push = { sent: 0, failed: 0 };
}
