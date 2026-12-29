import { parseEnv, startService } from "@horeca/service-kit";
import { OrderingModule } from "./app.module.js";
import { orderingEnv } from "./env.js";

const env = parseEnv(orderingEnv, process.env);
await startService(OrderingModule.forEnv(env), env.PORT);
