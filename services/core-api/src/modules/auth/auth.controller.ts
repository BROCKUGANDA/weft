import { Body, Controller, Get, Inject, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { authOf, Public } from '../../common/auth.guard';
import { Tenantless } from '../../common/auth.guard';
import { correlationIdOf } from '../../common/correlation.middleware';
import { ok } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/validation';
import { AuthService } from './auth.service';

/**
 * Contract names `sessionCreateSchema` as the request schema for
 * `POST /auth/sessions`. It is not shipped in `@weft/validation-schemas`, so
 * it lives here (same zod style, no invented platform vocabulary).
 */
export const sessionCreateSchema = z
  .object({
    mode: z.enum(['dev', 'oidc']).default('dev'),
    code: z.string().min(1).optional(),
    redirectUri: z.string().url().optional(),
    email: z.string().email().optional(),
    displayName: z.string().min(1).max(160).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.mode === 'oidc' && !value.code) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['code'],
        message: 'Authorization code is required for oidc mode',
      });
    }
    if (value.mode === 'dev' && !value.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['email'],
        message: 'Email is required for dev mode sign-in',
      });
    }
  });

const refreshSchema = z.object({
  refreshToken: z.string().min(8),
});

const revokeSchema = z.object({
  refreshToken: z.string().min(8),
});

/** Auth endpoints (contract group `auth`). */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject('WEFT_OIDC_CLIENT') private readonly oidcMode: { mode: 'dev' | 'oidc' },
  ) {}

  @Post('sessions')
  @Public()
  async createSession(
    @Req() req: Request,
    @Body(new ZodValidationPipe(sessionCreateSchema)) body: z.infer<typeof sessionCreateSchema>,
  ) {
    // In an oidc deployment the dev shortcut is disabled.
    const mode = this.oidcMode.mode === 'oidc' ? 'oidc' : body.mode;
    const session = await this.auth.createSession(
      {
        code: body.code,
        redirectUri: body.redirectUri,
        email: mode === 'dev' ? body.email : undefined,
        displayName: mode === 'dev' ? body.displayName : undefined,
      },
      req.ip,
      correlationIdOf(req),
    );
    return ok(session, correlationIdOf(req));
  }

  @Post('sessions/refresh')
  @Public()
  async refresh(
    @Req() req: Request,
    @Body(new ZodValidationPipe(refreshSchema)) body: { refreshToken: string },
  ) {
    return ok(await this.auth.refreshSession(body.refreshToken, correlationIdOf(req)), correlationIdOf(req));
  }

  @Post('sessions/revoke')
  @Public()
  async revoke(
    @Req() req: Request,
    @Body(new ZodValidationPipe(revokeSchema)) body: { refreshToken: string },
  ) {
    await this.auth.revokeSession(body.refreshToken, correlationIdOf(req));
    return ok({ revoked: true }, correlationIdOf(req));
  }

  @Get('me')
  @Tenantless()
  async me(@Req() req: Request) {
    const auth = authOf(req);
    return ok(await this.auth.currentUser(auth.userId), correlationIdOf(req));
  }
}
