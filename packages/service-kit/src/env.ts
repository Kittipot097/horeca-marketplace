import { z } from "zod";

export const serviceEnv = z.object({
  PORT: z.coerce.number().int().min(0).max(65535),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  RABBITMQ_URL: z.url({ protocol: /^amqps?$/ }),
  /** Only for the public demo: how many writes all visitors together may make, and a daily clean-up. */
  WRITES_PER_MINUTE: z.coerce.number().int().positive().optional(),
  DEMO_RESET: z.stringbool().optional(),
  /** Set by the host. Shows which version is running. */
  RENDER_GIT_COMMIT: z.string().optional(),
});
export type ServiceEnv = z.infer<typeof serviceEnv>;

/** Fail at startup, naming the bad variables but never printing their values: they hold passwords. */
export function parseEnv<Env>(schema: z.ZodType<Env>, env: Record<string, string | undefined>): Env {
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  const names = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
  throw new Error(`Missing or invalid environment variables: ${names.join(", ")}`);
}
