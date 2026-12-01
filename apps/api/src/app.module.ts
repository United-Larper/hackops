import { type MiddlewareConsumer, Module, type NestModule } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { ScheduleModule } from "@nestjs/schedule";
import { AuthMiddleware } from "./auth";
import { AgentController } from "./agent.controller";
import { AuthController } from "./auth.controller";
import { PrismaErrorsFilter } from "./common/prisma-errors.filter";
import { DeadlinesController } from "./deadlines.controller";
import { DiscoveryController } from "./discovery/discovery.controller";
import { DiscoveryService } from "./discovery/refresh";
import { HackathonsController } from "./hackathons.controller";
import { HealthController } from "./health.controller";
import { McpController } from "./mcp.controller";
import { OAuthController, OAuthMiddleware } from "./oauth";
import { SubmissionCheckService } from "./intel/submission-check";
import { PortfolioController } from "./portfolio.controller";
import { PrismaService } from "./prisma.service";
import { MembersController, ProjectsController, TeamController } from "./team.controller";

@Module({
  imports: [ScheduleModule.forRoot()],
  controllers: [AuthController, AgentController, OAuthController, McpController, HealthController, HackathonsController, MembersController, ProjectsController, TeamController, DiscoveryController, PortfolioController, DeadlinesController],
  providers: [PrismaService, DiscoveryService, SubmissionCheckService, { provide: APP_FILTER, useClass: PrismaErrorsFilter }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // The OAuth endpoints answer before sign-in is checked; every other path goes on to AuthMiddleware.
    consumer.apply(OAuthMiddleware, AuthMiddleware).forRoutes("{*path}");
  }
}
