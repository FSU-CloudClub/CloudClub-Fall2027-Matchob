/**
 * Sign-in boundary. Services ask for a token here; they never talk to Cognito.
 * Not enabled in any build yet: the sign-in approach is waiting on the cloud lead.
 */
export interface AuthAdapter {
  /** False until sign-in is configured and switched on (WXT_AUTH_ENABLED=true). */
  readonly enabled: boolean;
  /** The Cognito ID token for API calls, or null when signed out/expired. */
  getIdToken(): Promise<string | null>;
  /** Starts sign-in (web: redirect to the Cognito Hosted UI). */
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  /** Web: completes sign-in when the page loads with ?code=…&state=…. No-op elsewhere. */
  handleRedirect(): Promise<void>;
}

export const disabledAuth = (reason: string): AuthAdapter => ({
  enabled: false,
  getIdToken: async () => null,
  signIn: async () => { throw new Error(reason); },
  signOut: async () => {},
  handleRedirect: async () => {},
});
