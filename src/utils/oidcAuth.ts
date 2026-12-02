const OIDC_TOKEN_STORAGE_KEY = 'diq-oidc-access-token';
const OIDC_VERIFIER_STORAGE_KEY = 'diq-oidc-pkce-verifier';
const OIDC_STATE_STORAGE_KEY = 'diq-oidc-pkce-state';

export interface OidcConfig {
  readonly keycloakUrl: string;
  readonly realm: string;
  readonly clientId: string;
}

export interface OidcTokenResponse {
  readonly access_token: string;
  readonly id_token?: string;
  readonly refresh_token?: string;
  readonly token_type?: string;
  readonly expires_in?: number;
}

export interface BuildAuthorizeUrlParams {
  readonly redirectUri: string;
  readonly codeChallenge: string;
  readonly state?: string;
  readonly config?: Partial<OidcConfig>;
}

export interface ExchangeAuthorizationCodeParams {
  readonly code: string;
  readonly codeVerifier: string;
  readonly redirectUri: string;
  readonly config?: Partial<OidcConfig>;
}

export interface BuildLogoutUrlParams {
  readonly postLogoutRedirectUri?: string;
  readonly idTokenHint?: string;
  readonly config?: Partial<OidcConfig>;
}

function readEnvString(key: string, fallback: string): string {
  const envMap = import.meta.env as Readonly<Record<string, unknown>>;
  const raw = envMap[key];
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw.trim();
  }
  return fallback;
}

export function resolveOidcConfig(overrides?: Partial<OidcConfig>): OidcConfig {
  const rawUrl = overrides?.keycloakUrl ?? readEnvString('VITE_KEYCLOAK_URL', '');
  const keycloakUrl = rawUrl.trim().replace(/\/+$/, '');
  const rawRealm = overrides?.realm ?? readEnvString('VITE_KEYCLOAK_REALM', 'disputeiq');
  const rawClientId = overrides?.clientId ?? readEnvString('VITE_KEYCLOAK_CLIENT_ID', 'diq-web');
  return {
    keycloakUrl,
    realm: rawRealm.trim() || 'disputeiq',
    clientId: rawClientId.trim() || 'diq-web',
  };
}

export function isOidcConfigured(overrides?: Partial<OidcConfig>): boolean {
  return resolveOidcConfig(overrides).keycloakUrl.length > 0;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateCodeVerifier(byteLength = 32): string {
  const size = Math.max(32, byteLength);
  const bytes = new Uint8Array(size);
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return toBase64Url(bytes);
}

export async function deriveCodeChallenge(verifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(verifier);
  const subtle = typeof globalThis.crypto !== 'undefined' ? globalThis.crypto.subtle : undefined;
  if (subtle !== undefined && typeof subtle.digest === 'function') {
    const digest = await subtle.digest('SHA-256', encoded);
    return toBase64Url(new Uint8Array(digest));
  }
  return toBase64Url(encoded);
}

export function buildAuthorizeUrl({
  redirectUri,
  codeChallenge,
  state,
  config,
}: BuildAuthorizeUrlParams): string {
  const resolved = resolveOidcConfig(config);
  if (!resolved.keycloakUrl) {
    throw new Error('OIDC Keycloak URL is not configured.');
  }
  const url = new URL(
    `${resolved.keycloakUrl}/realms/${encodeURIComponent(resolved.realm)}/protocol/openid-connect/auth`,
  );
  url.searchParams.set('client_id', resolved.clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid profile email');
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (state !== undefined && state.length > 0) {
    url.searchParams.set('state', state);
  }
  return url.toString();
}

export async function exchangeAuthorizationCode({
  code,
  codeVerifier,
  redirectUri,
  config,
}: ExchangeAuthorizationCodeParams): Promise<OidcTokenResponse> {
  const resolved = resolveOidcConfig(config);
  if (!resolved.keycloakUrl) {
    throw new Error('OIDC Keycloak URL is not configured.');
  }
  const tokenUrl = `${resolved.keycloakUrl}/realms/${encodeURIComponent(resolved.realm)}/protocol/openid-connect/token`;
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: resolved.clientId,
    code,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!response.ok) {
    throw new Error(`OIDC token exchange failed with HTTP ${String(response.status)}`);
  }
  return (await response.json()) as OidcTokenResponse;
}

export function getStoredOidcToken(): string | null {
  try {
    const val = window.sessionStorage.getItem(OIDC_TOKEN_STORAGE_KEY);
    return val !== null && val.trim().length > 0 ? val : null;
  } catch {
    return null;
  }
}

export function setStoredOidcToken(token: string): void {
  try {
    window.sessionStorage.setItem(OIDC_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage restrictions.
  }
}

export function clearStoredOidcToken(): void {
  try {
    window.sessionStorage.removeItem(OIDC_TOKEN_STORAGE_KEY);
    window.sessionStorage.removeItem(OIDC_VERIFIER_STORAGE_KEY);
    window.sessionStorage.removeItem(OIDC_STATE_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions.
  }
}

export function savePkceSession(verifier: string, state: string): void {
  try {
    window.sessionStorage.setItem(OIDC_VERIFIER_STORAGE_KEY, verifier);
    window.sessionStorage.setItem(OIDC_STATE_STORAGE_KEY, state);
  } catch {
    // Ignore storage restrictions.
  }
}

export function consumePkceSession(): {
  readonly verifier: string | null;
  readonly state: string | null;
} {
  try {
    const verifier = window.sessionStorage.getItem(OIDC_VERIFIER_STORAGE_KEY);
    const state = window.sessionStorage.getItem(OIDC_STATE_STORAGE_KEY);
    window.sessionStorage.removeItem(OIDC_VERIFIER_STORAGE_KEY);
    window.sessionStorage.removeItem(OIDC_STATE_STORAGE_KEY);
    return { verifier, state };
  } catch {
    return { verifier: null, state: null };
  }
}

export function buildLogoutUrl(params: BuildLogoutUrlParams = {}): string {
  const resolved = resolveOidcConfig(params.config);
  if (!resolved.keycloakUrl) {
    throw new Error('OIDC Keycloak URL is not configured.');
  }
  const url = new URL(
    `${resolved.keycloakUrl}/realms/${encodeURIComponent(resolved.realm)}/protocol/openid-connect/logout`,
  );
  url.searchParams.set('client_id', resolved.clientId);
  if (params.postLogoutRedirectUri !== undefined && params.postLogoutRedirectUri.length > 0) {
    url.searchParams.set('post_logout_redirect_uri', params.postLogoutRedirectUri);
  }
  if (params.idTokenHint !== undefined && params.idTokenHint.length > 0) {
    url.searchParams.set('id_token_hint', params.idTokenHint);
  }
  return url.toString();
}
