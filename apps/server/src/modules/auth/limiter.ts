/**
 * Failed-login limiter: 5 failed tries per 15 minutes per IP + email (doc 01 §7.1, 06 §11.2).
 * In memory, which matches the single-instance deployment (doc 06 §10).
 */
export class LoginLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  private readonly max: number;
  private readonly windowMs: number;
  constructor(max = 5, windowMs = 15 * 60 * 1000) {
    this.max = max;
    this.windowMs = windowMs;
  }
  blocked(key: string, now: number): boolean {
    const h = this.hits.get(key);
    if (!h || h.resetAt <= now) return false;
    return h.count >= this.max;
  }
  fail(key: string, now: number): void {
    const h = this.hits.get(key);
    if (!h || h.resetAt <= now) this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
    else h.count += 1;
    if (this.hits.size > 10_000) {
      for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
    }
  }
  clear(key: string): void {
    this.hits.delete(key);
  }
}
