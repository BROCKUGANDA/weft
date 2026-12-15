import { TokenService, resolveJwtSecret } from '../src/common/token.service';

describe('TokenService secret fail-closed', () => {
  const originalSecret = process.env.WEFT_JWT_SECRET;
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.WEFT_JWT_SECRET;
    else process.env.WEFT_JWT_SECRET = originalSecret;
    if (originalEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnv;
  });

  it('throws when NODE_ENV=production and WEFT_JWT_SECRET is unset', () => {
    delete process.env.WEFT_JWT_SECRET;
    process.env.NODE_ENV = 'production';
    expect(() => TokenService.assertConfigured()).toThrow(
      'WEFT_JWT_SECRET is required (min 32 chars)',
    );
    expect(() => resolveJwtSecret()).toThrow('WEFT_JWT_SECRET is required (min 32 chars)');
  });

  it('throws for the old development default and for short secrets', () => {
    process.env.NODE_ENV = 'production';
    process.env.WEFT_JWT_SECRET = 'weft-development-secret-do-not-use-in-production';
    expect(() => TokenService.assertConfigured()).toThrow('WEFT_JWT_SECRET is required');
    process.env.WEFT_JWT_SECRET = 'too-short';
    expect(() => TokenService.assertConfigured()).toThrow('WEFT_JWT_SECRET is required');
  });

  it('signs and verifies a round-trip with a configured 32+ char secret', async () => {
    process.env.NODE_ENV = 'production';
    process.env.WEFT_JWT_SECRET = 'test-secret-at-least-32-characters-long';
    const service = new TokenService();
    const token = await service.signAccessToken({
      userId: 'usr_01J00000000000000000000000',
      sessionId: 'ses_01J00000000000000000000000',
      email: 'operator@weft.test',
      displayName: 'Test Operator',
    });
    const claims = await service.verifyAccessToken(token);
    expect(claims).toMatchObject({
      userId: 'usr_01J00000000000000000000000',
      sessionId: 'ses_01J00000000000000000000000',
      email: 'operator@weft.test',
    });
    expect(claims?.expired).toBeUndefined();
  });
});
