import { Controller, Get, Inject, Res } from "@nestjs/common";
import { type CheckStatus, type HealthReport, reportHealth } from "@horeca/contracts";

export const SERVICE_NAME = Symbol("SERVICE_NAME");
export const COMMIT = Symbol("COMMIT");
export const HEALTH_CHECKS = Symbol("HEALTH_CHECKS");

/** Resolves when the dependency works and rejects when it does not. */
export type HealthChecks = Record<string, () => Promise<void>>;

@Controller("health")
export class HealthController {
  constructor(
    @Inject(SERVICE_NAME) private readonly service: string,
    @Inject(COMMIT) private readonly commit: string,
    @Inject(HEALTH_CHECKS) private readonly checks: HealthChecks,
  ) {}

  /** Is the process running? A platform restarts the service when this fails, so it checks nothing else. */
  @Get("live")
  live() {
    return { service: this.service, status: "up", commit: this.commit };
  }

  /** Can the service do its work? A platform stops sending traffic when this fails. */
  @Get("ready")
  async ready(@Res({ passthrough: true }) response: { status(code: number): unknown }): Promise<HealthReport> {
    const results = await Promise.all(
      Object.entries(this.checks).map(async ([name, check]): Promise<[string, CheckStatus]> => {
        try {
          await check();
          return [name, "up"];
        } catch {
          return [name, "down"];
        }
      }),
    );
    const report = reportHealth(this.service, Object.fromEntries(results));
    response.status(report.status === "up" ? 200 : 503);
    return report;
  }
}
