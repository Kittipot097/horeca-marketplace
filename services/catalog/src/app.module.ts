import { InfrastructureModule, type ServiceEnv } from "@horeca/service-kit";
import { type DynamicModule, Module } from "@nestjs/common";
import { CatalogController } from "./catalog.controller.js";
import { migrations } from "./infrastructure/migrations.js";
import { Products } from "./infrastructure/products.js";
import { StockRequests } from "./infrastructure/stock-requests.js";

@Module({})
export class CatalogModule {
  static forEnv(env: ServiceEnv, maxAttempts?: number): DynamicModule {
    return {
      module: CatalogModule,
      imports: [InfrastructureModule.forService({ service: "catalog", env, migrations, ...(maxAttempts && { maxAttempts }) })],
      controllers: [CatalogController],
      providers: [Products, StockRequests],
    };
  }
}
