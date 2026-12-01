import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SIGN_IN_NOTICE, SignInNotice } from '../features/suggestions/SignInNotice';
import { idTokenEmail } from '../utils/authSession';
import { AuthControls } from '../web/WebApp';

const b64url = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const token = (claims: unknown) => `${b64url({ alg: 'none' })}.${b64url(claims)}.sig`;

describe('idTokenEmail', () => {
  it('reads the email claim from an ID token', () => {
    expect(idTokenEmail(token({ sub: 'x', email: 'matchob-demo@example.com' }))).toBe('matchob-demo@example.com');
  });
  it('returns null when the claim is missing or the token is malformed', () => {
    expect(idTokenEmail(token({ sub: 'x' }))).toBeNull();
    expect(idTokenEmail('not-a-token')).toBeNull();
    expect(idTokenEmail('a.%%%.c')).toBeNull();
  });
});

describe('web header sign-in state', () => {
  it('signed in: shows the email and Sign out', () => {
    const html = renderToStaticMarkup(<AuthControls session={{ status: 'signedIn', email: 'matchob-demo@example.com' }} />);
    expect(html).toContain('Signed in as matchob-demo@example.com');
    expect(html).toContain('Sign out');
    expect(html).not.toContain('>Sign in<');
  });
  it('signed out: shows Sign in only', () => {
    const html = renderToStaticMarkup(<AuthControls session={{ status: 'signedOut' }} />);
    expect(html).toContain('Sign in');
    expect(html).not.toContain('Sign out');
  });
  it('sign-in off: shows nothing', () => {
    expect(renderToStaticMarkup(<AuthControls session={{ status: 'off' }} />)).toBe('');
  });
});

describe('review step sign-in notice', () => {
  it('shows only when signed out', () => {
    expect(renderToStaticMarkup(<SignInNotice session={{ status: 'signedOut' }} />)).toContain(SIGN_IN_NOTICE);
    expect(renderToStaticMarkup(<SignInNotice session={{ status: 'signedIn', email: null }} />)).toBe('');
    expect(renderToStaticMarkup(<SignInNotice session={{ status: 'off' }} />)).toBe('');
  });
});
