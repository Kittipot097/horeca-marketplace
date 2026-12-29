import { parseServiceEnv, startService } from "@horeca/service-kit";
import { OrderingModule } from "./app.module.js";

const env = parseServiceEnv(process.env);
await startService(OrderingModule.forEnv(env), env.PORT);
