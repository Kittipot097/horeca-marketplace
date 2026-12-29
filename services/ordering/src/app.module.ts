import { type DynamicModule, Module } from "@nestjs/common";
import { InfrastructureModule, type ServiceEnv } from "@horeca/service-kit";

@Module({})
export class OrderingModule {
  static forEnv(env: ServiceEnv): DynamicModule {
    return { module: OrderingModule, imports: [InfrastructureModule.forService("ordering", env)] };
  }
}
