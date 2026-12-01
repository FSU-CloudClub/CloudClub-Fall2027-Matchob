import { afterEach, describe, expect, it, vi } from 'vitest';
const fake = vi.hoisted(() => ({ identity: vi.fn(() => { throw new Error('Identity API is absent in mock builds'); }), listen: vi.fn() }));
vi.mock('wxt/browser', () => ({ browser: { get identity() { return fake.identity(); }, runtime: { onMessage: { addListener: fake.listen } } } }));
import { registerAuthHandler } from '../platform/auth/extensionCognito';
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
describe('mock extension auth boundary', () => {
  it('does not access the identity API when auth is disabled but public settings exist', () => {
    vi.stubEnv('WXT_AUTH_ENABLED', 'false');
    vi.stubEnv('WXT_COGNITO_DOMAIN', 'example.auth.us-east-1.amazoncognito.com');
    vi.stubEnv('WXT_COGNITO_CLIENT_ID', 'example-client');
    expect(() => registerAuthHandler()).not.toThrow();
    expect(fake.identity).not.toHaveBeenCalled(); expect(fake.listen).not.toHaveBeenCalled();
  });
  it('does not start sign-in without configuration', () => {
    vi.stubEnv('WXT_AUTH_ENABLED', 'true'); vi.stubEnv('WXT_COGNITO_DOMAIN', ''); vi.stubEnv('WXT_COGNITO_CLIENT_ID', '');
    expect(() => registerAuthHandler()).not.toThrow();
    expect(fake.identity).not.toHaveBeenCalled(); expect(fake.listen).not.toHaveBeenCalled();
  });
});
