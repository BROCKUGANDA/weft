import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { StoreModule } from './repositories/store.module';
import { AuthGuard } from './common/auth.guard';
import { TenantGuard } from './common/tenant.guard';
import { RateLimitGuard } from './common/rate-limit.guard';
import { TokenService } from './common/token.service';
import { WeftExceptionFilter } from './common/weft-exception.filter';
import { IdempotencyInterceptor } from './common/idempotency.interceptor';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { WorkspacesModule } from './modules/workspaces/workspaces.module';
import { MissionsModule } from './modules/missions/missions.module';
import { AgentsModule } from './modules/agents/agents.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { ConnectorsModule } from './modules/connectors/connectors.module';
import { ContextModule } from './modules/context/context.module';
import { RunsModule } from './modules/runs/runs.module';
import { TracesModule } from './modules/traces/traces.module';
import { ReplaysModule } from './modules/replays/replays.module';
import { EvaluationsModule } from './modules/evaluations/evaluations.module';
import { PoliciesModule } from './modules/policies/policies.module';
import { ApprovalsModule } from './modules/approvals/approvals.module';
import { UsageModule } from './modules/usage/usage.module';
import { BillingModule } from './modules/billing/billing.module';
import { BillingAccessGuard } from './common/billing.guard';
import { CollaborationModule } from './modules/collaboration/collaboration.module';
import { PlatformModule } from './modules/platform/platform.module';

/**
 * WEFT Core API root module.
 *
 * The global guards are ordered: authentication → tenant scope → rate limit.
 * Nest runs `APP_GUARD` providers in registration order, so the rate limiter
 * keys on the authenticated principal (never on anonymous traffic first).
 * Together with the global exception filter they enforce the same contract for
 * every endpoint, so a new controller cannot accidentally skip authorization.
 */
@Module({
  imports: [
    StoreModule,
    AuditModule,
    AuthModule,
    OrganizationsModule,
    WorkspacesModule,
    MissionsModule,
    AgentsModule,
    WorkflowsModule,
    ConnectorsModule,
    ContextModule,
    RunsModule,
    TracesModule,
    ReplaysModule,
    EvaluationsModule,
    PoliciesModule,
    ApprovalsModule,
    UsageModule,
    BillingModule,
    CollaborationModule,
    PlatformModule,
  ],
  providers: [
    TokenService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: TenantGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: BillingAccessGuard },
    { provide: APP_FILTER, useClass: WeftExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
  ],
})
export class AppModule {}
