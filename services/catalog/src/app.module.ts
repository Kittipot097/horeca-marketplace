import { type DynamicModule, Module } from "@nestjs/common";
import { InfrastructureModule, type ServiceEnv } from "@horeca/service-kit";

@Module({})
export class CatalogModule {
  static forEnv(env: ServiceEnv): DynamicModule {
    return { module: CatalogModule, imports: [InfrastructureModule.forService("catalog", env)] };
  }
}
