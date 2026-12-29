import { HttpException, type PipeTransform } from "@nestjs/common";
import type { Problem } from "@horeca/contracts";
import type { z } from "zod";

/** An expected failure, sent as `{ code, message, ...details }`. */
export class ProblemException extends HttpException {
  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super({ ...details, code, message } satisfies Problem & Record<string, unknown>, status);
  }
}

/** Checks a body, parameter or header against a contract before the controller sees it. */
export class Valid<Output> implements PipeTransform<unknown, Output> {
  constructor(private readonly schema: z.ZodType<Output>) {}

  transform(value: unknown): Output {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    const issues = result.error.issues.map(({ path, message }) => ({ path: path.join("."), message }));
    throw new ProblemException(400, "invalid_request", "The request does not match the contract", { issues });
  }
}
