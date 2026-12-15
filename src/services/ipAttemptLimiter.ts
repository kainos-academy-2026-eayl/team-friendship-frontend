type AttemptRecord = { count: number; resetAt: number };

export type IpAttemptCheck =
  | { allowed: true; remaining: number; resetAt: number }
  | {
      allowed: false;
      remaining: 0;
      resetAt: number;
      retryAfterSeconds: number;
    };

export class IpAttemptLimiter {
  private readonly attempts = new Map<string, AttemptRecord>();
  private lastSweep = 0;

  constructor(
    readonly limit: number,
    readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  consume(key: string): IpAttemptCheck {
    const now = this.now();
    this.sweep(now);

    let record = this.attempts.get(key);
    if (record && record.resetAt <= now) {
      this.attempts.delete(key);
      record = undefined;
    }

    if (record && record.count >= this.limit) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: record.resetAt,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((record.resetAt - now) / 1000),
        ),
      };
    }

    if (record) {
      record.count += 1;
    } else {
      record = { count: 1, resetAt: now + this.windowMs };
      this.attempts.set(key, record);
    }

    return {
      allowed: true,
      remaining: this.limit - record.count,
      resetAt: record.resetAt,
    };
  }

  private sweep(now: number): void {
    if (now - this.lastSweep < this.windowMs) return;
    this.lastSweep = now;
    for (const [key, record] of this.attempts) {
      if (record.resetAt <= now) this.attempts.delete(key);
    }
  }
}
