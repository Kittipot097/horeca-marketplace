import { parseEnv, serviceEnv, startService } from "@horeca/service-kit";
import { CatalogModule } from "./app.module.js";

const env = parseEnv(serviceEnv, process.env);
await startService(CatalogModule.forEnv(env), env.PORT);
