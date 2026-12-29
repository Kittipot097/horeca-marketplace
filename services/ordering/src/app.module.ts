import { InfrastructureModule } from "@horeca/service-kit";
import { type DynamicModule, Module } from "@nestjs/common";
import type { OrderingEnv } from "./env.js";
import { HttpCatalog } from "./infrastructure/http-catalog.js";
import { demoReset, migrations } from "./infrastructure/migrations.js";
import { Orders } from "./infrastructure/orders.js";
import { StockDecisions } from "./infrastructure/stock-decisions.js";
import { CATALOG, OrderingController } from "./ordering.controller.js";

@Module({})
export class OrderingModule {
  static forEnv(env: OrderingEnv): DynamicModule {
    return {
      module: OrderingModule,
      imports: [InfrastructureModule.forService({ service: "ordering", env, migrations, demoReset })],
      controllers: [OrderingController],
      providers: [Orders, StockDecisions, { provide: CATALOG, useFactory: () => new HttpCatalog(env.CATALOG_URL) }],
    };
  }
}
