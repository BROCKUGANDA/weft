import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Public, RequireRoles } from '../../common/auth.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok } from '../../common/pagination';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import { WeftException } from '../../common/weft-error';
import { jwtSecretConfigured } from '../../common/token.service';

/**
 * Platform-level endpoints used by the boot sequence and diagnostics mode.
 * They report real dependency status; an unavailable backend is never
 * presented as a successful empty result.
 */
@Controller('platform')
export class PlatformController {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  // Public by design: boot probes and `scripts/verify.mjs` liveCheck must be
  // able to assert HTTP 200 without credentials. Diagnostics stays admin-only.
  @Public()
  @Get('health')
  async health(@Req() req: Request) {
    const store = await this.store.health();
    const agentRuntimeUrl = process.env.AGENT_RUNTIME_URL;
    let agentReachable = false;
    if (agentRuntimeUrl) {
      try {
        const probe = await fetch(`${agentRuntimeUrl.replace(/\/$/, '')}/health`, {
          signal: AbortSignal.timeout(2000),
        });
        agentReachable = probe.status < 500;
      } catch {
        agentReachable = false;
      }
    }
    const dependencies = {
      database: { state: store.ok ? 'connected' : 'backend_unavailable', driver: store.driver },
      auth: {
        devAuthEnabled: process.env.WEFT_DEV_AUTH === 'true',
        secretConfigured: jwtSecretConfigured(),
      },
      temporal: {
        state: process.env.TEMPORAL_ADDRESS ? 'configured' : 'not_configured',
        address: process.env.TEMPORAL_ADDRESS ?? null,
        reachable: false,
      },
      realtime: { state: process.env.REALTIME_GATEWAY_URL ? 'configured' : 'not_configured' },
      providerGateway: {
        state: agentRuntimeUrl ? 'configured' : 'not_configured',
        reachable: agentReachable,
      },
    };
    const okAll = store.ok;
    if (!okAll) {
      throw new WeftException({
        code: 'WEFT-PLATFORM-001',
        message: `Backend unavailable: ${store.detail ?? 'store health check failed'}`,
        retryable: true,
        recovery: 'Retry after the dependency is available; cached workspaces remain readable offline',
      });
    }
    return ok({ state: 'healthy', dependencies, checkedAt: new Date().toISOString() }, correlationIdOf(req));
  }

  @Get('diagnostics')
  @RequireRoles('admin')
  async diagnostics(@Req() req: Request) {
    const store = await this.store.health();
    return ok(
      {
        service: 'weft-core-api',
        version: process.env.npm_package_version ?? '0.1.0',
        node: process.version,
        dataDriver: store.driver,
        emergencyStopConfigured: process.env.WEFT_EMERGENCY_STOP === 'true',
        eventSchemaVersion: 1,
        correlationId: correlationIdOf(req),
        checkedAt: new Date().toISOString(),
      },
      correlationIdOf(req),
    );
  }
}
