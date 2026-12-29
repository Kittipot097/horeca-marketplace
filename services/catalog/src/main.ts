import { parseServiceEnv, startService } from "@horeca/service-kit";
import { CatalogModule } from "./app.module.js";

const env = parseServiceEnv(process.env);
await startService(CatalogModule.forEnv(env), env.PORT);
