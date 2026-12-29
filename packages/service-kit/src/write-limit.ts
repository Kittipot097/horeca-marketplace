import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { ProblemException } from "./http.js";

const WINDOW_MS = 60_000;

/** At most `limit` uses in each window of one minute. */
export class MinuteBudget {
  private windowStart = -Infinity;
  private used = 0;

  constructor(private readonly limit: number) {}

  /** Returns 0 when the use is allowed, otherwise how many seconds to wait. */
  take(now: number): number {
    if (now - this.windowStart >= WINDOW_MS) {
      this.windowStart = now;
      this.used = 0;
    }
    if (this.used >= this.limit) return Math.ceil((this.windowStart + WINDOW_MS - now) / 1000);
    this.used += 1;
    return 0;
  }
}

export const WRITE_BUDGET = Symbol("WRITE_BUDGET");

/**
 * Protects the public demo's free quotas. The budget is shared by all visitors on purpose: behind
 * two proxies the visitor's address is only a header, which anyone can make up.
 */
@Injectable()
export class WriteLimit implements CanActivate {
  constructor(@Inject(WRITE_BUDGET) private readonly budget: MinuteBudget | null) {}

  canActivate(context: ExecutionContext): boolean {
    const wait = this.budget?.take(Date.now()) ?? 0;
    if (wait === 0) return true;
    context.switchToHttp().getResponse<{ setHeader(name: string, value: string): void }>().setHeader("Retry-After", String(wait));
    throw new ProblemException(429, "too_many_requests", `The demo is busy. Try again in ${wait} seconds.`);
  }
}
