import { platform } from '@platform';
import type { SuggestionsRequest } from '../types/analysis';
import { parseFixture, type ReviewData, type SuggestionsResult } from '../types/review';
import { parseSuggestions } from '../types/suggestions';

// Suggestions client. Components use `suggestionsApi` only and never import fixtures.
//
// WXT_SUGGESTIONS_MODE=mock (default) serves sample fixtures; WXT_MOCK_SCENARIO picks the
//   default one (see MOCK_SCENARIOS). Every result is marked origin 'sample'.
// WXT_SUGGESTIONS_MODE=api calls POST {WXT_SUGGESTIONS_API_URL}/suggestions. If that fails,
//   it falls back to the `suggestions` fixture, marked origin 'fallback' with the reason, so
//   the screen can say "Sample data, live suggestions unavailable". Never shown as live.

/** Fixtures in the contract shape (frontend/fixtures/suggestions/), like a real reply. */
export const UNLABELED_SCENARIOS = ['suggestions', 'suggestions_empty'] as const;
/** The AI team's labeled samples (ai/fixtures/mock_responses/), for showing label states. */
export const LABELED_SCENARIOS = ['full_analysis', 'supported', 'needs_confirmation', 'unsupported', 'missing', 'empty'] as const;
export const MOCK_SCENARIOS = [...UNLABELED_SCENARIOS, ...LABELED_SCENARIOS, 'error'] as const;
export type MockScenario = (typeof MOCK_SCENARIOS)[number];

export const DEFAULT_SCENARIO: MockScenario = 'suggestions';
/** Shown when a live call fails. */
export const FALLBACK_SCENARIO: Exclude<MockScenario, 'error'> = 'suggestions';

export type SuggestionsMode = 'mock' | 'api';

export interface SuggestionsApi {
  readonly mode: SuggestionsMode;
  /** The sample shown when the user picks "Default" (mock mode). */
  readonly defaultScenario: MockScenario;
  /** `scenario` is only used by the mock and is ignored by the real client. */
  getSuggestions(request: SuggestionsRequest | null, options?: { signal?: AbortSignal; scenario?: MockScenario }): Promise<SuggestionsResult>;
}

export function isMockScenario(value: unknown): value is MockScenario {
  return typeof value === 'string' && (MOCK_SCENARIOS as readonly string[]).includes(value);
}

/** Hidden QA controls must not leave an old sample/error choice active in the demo. */
export function selectedMockScenario(value: unknown, showTestControls: boolean): MockScenario | undefined {
  return showTestControls && isMockScenario(value) ? value : undefined;
}

// Lazy so fixture JSON is only loaded when used.
const unlabeledFixtures = import.meta.glob('../fixtures/suggestions/*.json', { import: 'default' });
const labeledFixtures = import.meta.glob('../../ai/fixtures/mock_responses/*.json', { import: 'default' });

export async function loadFixture(scenario: Exclude<MockScenario, 'error'>): Promise<ReviewData> {
  const load = (UNLABELED_SCENARIOS as readonly string[]).includes(scenario)
    ? unlabeledFixtures[`../fixtures/suggestions/${scenario}.json`]
    : labeledFixtures[`../../ai/fixtures/mock_responses/${scenario}.json`];
  if (!load) throw new Error(`Missing sample fixture: ${scenario}.json`);
  return parseFixture(await load());
}

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    }, { once: true });
  });
}

function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError';
}

export function createMockSuggestionsApi({ defaultScenario = DEFAULT_SCENARIO, delayMs = 700 } = {}): SuggestionsApi {
  return {
    mode: 'mock',
    defaultScenario,
    async getSuggestions(_request, options = {}) {
      const scenario = options.scenario ?? defaultScenario;
      await wait(delayMs, options.signal); // Lets the loading state be seen.
      if (scenario === 'error') throw new Error('Sample error: the AI service is busy. Try again.');
      return { origin: 'sample', data: await loadFixture(scenario) };
    },
  };
}

// Status → message, from backend/SAMproject/docs/general/api-contracts.md (POST /suggestions).
const STATUS_MESSAGES: Record<number, string> = {
  400: 'The request was missing something or too long. Check the job description and try again.',
  401: 'Please sign in again.',
  422: 'This request was blocked by content filters.',
  502: 'The AI returned an invalid response. Try again.',
  503: 'The AI service is busy. Try again in a few seconds.',
  504: 'The AI service timed out. Try again.',
};

type RealOptions = {
  baseUrl: string | undefined;
  localUser?: string;
  fetchImpl?: typeof fetch;
  /** Cognito ID token source. Set only when sign-in is enabled; absent in tests. */
  getIdToken?: () => Promise<string | null>;
  /** Called when API Gateway rejects the token (401), so the app asks to sign in again. */
  onUnauthorized?: () => Promise<void>;
};

/** The live call alone: returns the parsed reply or throws a user-facing message. */
async function callSuggestions(request: SuggestionsRequest | null, { baseUrl, localUser, fetchImpl = fetch, getIdToken, onUnauthorized }: RealOptions, signal?: AbortSignal) {
  if (!request) throw new Error('Add a job description before asking for suggestions.');
  const base = (baseUrl || '').replace(/\/$/, '');
  if (!base) throw new Error('WXT_SUGGESTIONS_API_URL is not set.');
  let host: string;
  try { host = new URL(base).hostname; } catch { throw new Error('WXT_SUGGESTIONS_API_URL is not a valid URL.'); }
  const isLocal = ['localhost', '127.0.0.1'].includes(host);
  // With sign-in on, every call carries the Cognito ID token (API Gateway's authorizer
  // checks it). That includes the dev:web proxy on localhost, which forwards it as is.
  const token = getIdToken ? await getIdToken() : null;
  if (getIdToken && !token) throw new Error('Please sign in again.');

  let response: Response;
  try {
    response = await fetchImpl(`${base}/suggestions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: token } : isLocal ? { 'X-Local-User': localUser || '12345' } : {}),
      },
      body: JSON.stringify(request),
      // API Gateway stops at 29 s; give it a little longer to return its own 504.
      signal: signal ?? AbortSignal.timeout(32000),
    });
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new Error('Cannot reach the suggestions service. Check your connection and try again.');
  }
  if (response.status === 401 && token) await onUnauthorized?.();
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const serverMessage = (data as { error?: unknown } | null)?.error;
    throw new Error(STATUS_MESSAGES[response.status] ?? (typeof serverMessage === 'string' ? serverMessage : `Request failed (${response.status}).`));
  }
  return parseSuggestions(data);
}

export function createRealSuggestionsApi(options: RealOptions): SuggestionsApi {
  return {
    mode: 'api',
    defaultScenario: FALLBACK_SCENARIO,
    async getSuggestions(request, { signal } = {}) {
      try {
        return { origin: 'live', data: { shape: 'unlabeled', response: await callSuggestions(request, options, signal) } };
      } catch (error) {
        if (isAbort(error) || signal?.aborted) throw error;
        const reason = error instanceof Error ? error.message : 'The suggestions service failed.';
        let data: ReviewData;
        try {
          data = await loadFixture(FALLBACK_SCENARIO);
        } catch {
          throw error instanceof Error ? error : new Error(reason); // No sample either: show the real error.
        }
        return { origin: 'fallback', data, fallbackReason: reason };
      }
    },
  };
}

const env = import.meta.env;

export const suggestionsApi: SuggestionsApi = env.WXT_SUGGESTIONS_MODE === 'api'
  ? createRealSuggestionsApi({
    baseUrl: env.WXT_SUGGESTIONS_API_URL,
    localUser: env.WXT_LOCAL_USER,
    getIdToken: platform.auth.enabled ? () => platform.auth.getIdToken() : undefined,
    onUnauthorized: () => platform.auth.clearSession(),
  })
  : createMockSuggestionsApi({ defaultScenario: isMockScenario(env.WXT_MOCK_SCENARIO) ? env.WXT_MOCK_SCENARIO : DEFAULT_SCENARIO });
