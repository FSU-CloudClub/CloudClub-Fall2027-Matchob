/**
 * Sign-in boundary. Services ask for a token here; they never talk to Cognito.
 * Enabled with WXT_AUTH_ENABLED=true plus WXT_COGNITO_DOMAIN and WXT_COGNITO_CLIENT_ID.
 */
export interface AuthAdapter {
  /** False unless sign-in is configured and switched on (WXT_AUTH_ENABLED=true). */
  readonly enabled: boolean;
  /** The Cognito ID token for API calls (refreshed if needed), or null when signed out. */
  getIdToken(): Promise<string | null>;
  /**
   * Starts sign-in. Web: redirects to the Cognito Hosted UI (the page reloads after).
   * Extension: opens the Hosted UI in a Chrome window and resolves once signed in.
   */
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  /** Web: completes sign-in when the page loads with ?code=…&state=…. No-op elsewhere. */
  handleRedirect(): Promise<void>;
  /** Forgets the stored tokens without leaving the page, e.g. after the API answers 401. */
  clearSession(): Promise<void>;
  /** Calls `onChange` when the user signs in or out (in this page or another surface). */
  subscribe(onChange: () => void): () => void;
}

export const disabledAuth = (reason: string): AuthAdapter => ({
  enabled: false,
  getIdToken: async () => null,
  signIn: async () => { throw new Error(reason); },
  signOut: async () => {},
  handleRedirect: async () => {},
  clearSession: async () => {},
  subscribe: () => () => {},
});
