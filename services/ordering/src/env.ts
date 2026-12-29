import { serviceEnv } from "@horeca/service-kit";
import { z } from "zod";

export const orderingEnv = serviceEnv.extend({ CATALOG_URL: z.url({ protocol: /^https?$/ }) });
export type OrderingEnv = z.infer<typeof orderingEnv>;
