import { z } from "zod";

export const checkStatus = z.enum(["up", "down"]);
export type CheckStatus = z.infer<typeof checkStatus>;

/** Body of `GET /health/ready`, sent with 200 when `status` is up and 503 when it is down. */
export const healthReport = z.object({
  service: z.string(),
  status: checkStatus,
  checks: z.record(z.string(), checkStatus),
});
export type HealthReport = z.infer<typeof healthReport>;

/** A service is ready only when everything it depends on is up. */
export function reportHealth(service: string, checks: Record<string, CheckStatus>): HealthReport {
  const status = Object.values(checks).every((check) => check === "up") ? "up" : "down";
  return { service, status, checks };
}
