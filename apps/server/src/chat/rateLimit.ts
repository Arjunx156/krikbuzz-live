/** At most `limit` actions in any `windowMs`, counted per key. */
export class SlidingWindow {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Counts one action and returns 0, or returns how many ms to wait and counts nothing. */
  take(key: string, now = Date.now()): number {
    this.forgetOldKeys(now);
    const recent = (this.hits.get(key) ?? []).filter((at) => now - at < this.windowMs);
    if (recent.length >= this.limit) return recent[0]! + this.windowMs - now;
    this.hits.set(key, [...recent, now]);
    return 0;
  }

  private forgetOldKeys(now: number): void {
    if (this.hits.size < 5000) return;
    for (const [key, times] of this.hits) {
      if (now - times.at(-1)! >= this.windowMs) this.hits.delete(key);
    }
  }
}
