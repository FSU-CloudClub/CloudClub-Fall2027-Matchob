import { platform } from '@platform';
export const APPLICATION_RESUME_OWNER = 'matchob.applicationResumeOwner.v1';
/** Local draft isolation only; API authorization is still enforced by the server. */
export async function applicationAccount(): Promise<string | null> {
  if (!platform.auth.enabled) return 'local';
  const token = await platform.auth.getIdToken();
  try {
    const part = token?.split('.')[1];
    if (!part) return null;
    const claims = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='))) as { sub?: string; iss?: string };
    return typeof claims.sub === 'string' && typeof claims.iss === 'string' ? JSON.stringify([claims.iss, claims.sub]) : null;
  } catch { return null; }
}
