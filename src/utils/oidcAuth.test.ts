import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  buildAuthorizeUrl,
  buildLogoutUrl,
  clearStoredOidcToken,
  deriveCodeChallenge,
  exchangeAuthorizationCode,
  generateCodeVerifier,
  getStoredOidcToken,
  isOidcConfigured,
  setStoredOidcToken,
} from './oidcAuth';

describe('oidcAuth', () => {
  afterEach(() => {
    clearStoredOidcToken();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('detects OIDC configuration from env or explicit config', () => {
    expect(isOidcConfigured()).toBe(false);
    expect(isOidcConfigured({ keycloakUrl: '   ' })).toBe(false);
    expect(isOidcConfigured({ keycloakUrl: 'https://sso.disputeiq.local' })).toBe(true);

    vi.stubEnv('VITE_KEYCLOAK_URL', 'https://auth.example.com/');
    expect(isOidcConfigured()).toBe(true);
  });

  it('generates URL-safe PKCE code verifiers without padding', () => {
    const v1 = generateCodeVerifier();
    const v2 = generateCodeVerifier();

    expect(v1.length).toBeGreaterThanOrEqual(43);
    expect(v1).toMatch(/^[A-Za-z0-9\-_]+$/);
    expect(v1).not.toBe(v2);
  });

  it('derives S256 code challenge and falls back gracefully when crypto.subtle is unavailable', async () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const challenge = await deriveCodeChallenge(verifier);
    expect(challenge).toMatch(/^[A-Za-z0-9\-_]+$/);
    // Known RFC 7636 Appendix B S256 challenge for the sample verifier
    expect(challenge).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');

    const origCrypto = globalThis.crypto;
    vi.stubGlobal('crypto', {
      getRandomValues: origCrypto.getRandomValues.bind(origCrypto),
    });
    const fallbackChallenge = await deriveCodeChallenge(verifier);
    expect(fallbackChallenge).toMatch(/^[A-Za-z0-9\-_]+$/);
    expect(fallbackChallenge.length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it('builds Keycloak authorize and logout URLs with defaults and trailing slash trimming', () => {
    const authUrl = buildAuthorizeUrl({
      redirectUri: 'http://localhost:5173/queue',
      codeChallenge: 'challenge-123',
      state: 'state-xyz',
      config: { keycloakUrl: 'https://sso.example.com/' },
    });
    const parsedAuth = new URL(authUrl);
    expect(parsedAuth.origin).toBe('https://sso.example.com');
    expect(parsedAuth.pathname).toBe('/realms/disputeiq/protocol/openid-connect/auth');
    expect(parsedAuth.searchParams.get('client_id')).toBe('diq-web');
    expect(parsedAuth.searchParams.get('redirect_uri')).toBe('http://localhost:5173/queue');
    expect(parsedAuth.searchParams.get('response_type')).toBe('code');
    expect(parsedAuth.searchParams.get('code_challenge')).toBe('challenge-123');
    expect(parsedAuth.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsedAuth.searchParams.get('state')).toBe('state-xyz');

    const logoutUrl = buildLogoutUrl({
      postLogoutRedirectUri: 'http://localhost:5173/queue',
      idTokenHint: 'id-tok-1',
      config: {
        keycloakUrl: 'https://sso.example.com',
        realm: 'custom-realm',
        clientId: 'custom-client',
      },
    });
    const parsedLogout = new URL(logoutUrl);
    expect(parsedLogout.pathname).toBe('/realms/custom-realm/protocol/openid-connect/logout');
    expect(parsedLogout.searchParams.get('client_id')).toBe('custom-client');
    expect(parsedLogout.searchParams.get('post_logout_redirect_uri')).toBe(
      'http://localhost:5173/queue',
    );
    expect(parsedLogout.searchParams.get('id_token_hint')).toBe('id-tok-1');
  });

  it('exchanges authorization code for tokens using form-urlencoded POST', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          access_token: 'oidc-access-123',
          token_type: 'Bearer',
          expires_in: 300,
        }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const tokenRes = await exchangeAuthorizationCode({
      code: 'auth-code-99',
      codeVerifier: 'verifier-99',
      redirectUri: 'http://localhost:5173/queue',
      config: { keycloakUrl: 'https://sso.example.com' },
    });

    expect(tokenRes.access_token).toBe('oidc-access-123');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://sso.example.com/realms/disputeiq/protocol/openid-connect/token',
      expect.objectContaining({
        method: 'POST',
      }),
    );
    vi.unstubAllGlobals();
  });

  it('stores, reads, and clears OIDC token safely', () => {
    expect(getStoredOidcToken()).toBeNull();
    setStoredOidcToken('jwt-token-abc');
    expect(getStoredOidcToken()).toBe('jwt-token-abc');
    clearStoredOidcToken();
    expect(getStoredOidcToken()).toBeNull();
  });
});
