import { Module } from '@nestjs/common';
import { createOidcClient } from './oidc.client';
import { AuthController } from './auth.controller';
import { AuthRepository } from './auth.repository';
import { AuthService } from './auth.service';
import { AuditModule } from '../audit/audit.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { TokenService } from '../../common/token.service';

const WEFT_OIDC_CLIENT = 'WEFT_OIDC_CLIENT';

/**
 * Auth endpoints. The OIDC client is pluggable: `JoseOidcClient` when
 * `WEFT_OIDC_ISSUER` is configured, otherwise the deterministic dev provider.
 */
@Module({
  imports: [AuditModule, OrganizationsModule],
  controllers: [AuthController],
  providers: [
    TokenService,
    AuthRepository,
    AuthService,
    { provide: WEFT_OIDC_CLIENT, useFactory: createOidcClient },
  ],
  exports: [AuthService],
})
export class AuthModule {}

export { WEFT_OIDC_CLIENT };
