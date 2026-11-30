import { parseAnalysis, type Analysis, type SuggestionsRequest } from '../types/analysis';

// Suggestions client. Components use `suggestionsApi` only and never import fixtures.
//
// WXT_SUGGESTIONS_MODE=mock (default) serves ai/fixtures/mock_responses/*.json.
// WXT_SUGGESTIONS_MODE=api calls POST {WXT_SUGGESTIONS_API_URL}/suggestions.

export const MOCK_SCENARIOS = [
  'full_analysis',
  'supported',
  'needs_confirmation',
  'unsupported',
  'missing',
  'empty',
  'error',
] as const;
export type MockScenario = (typeof MOCK_SCENARIOS)[number];

export type SuggestionsMode = 'mock' | 'api';

export interface SuggestionsApi {
  readonly mode: SuggestionsMode;
  /** `scenario` is only used by the mock and is ignored by the real client. */
  getSuggestions(request: SuggestionsRequest | null, options?: { signal?: AbortSignal; scenario?: MockScenario }): Promise<Analysis>;
}

const env = import.meta.env;
const mode: SuggestionsMode = env.WXT_SUGGESTIONS_MODE === 'api' ? 'api' : 'mock';
const defaultScenario: MockScenario = (MOCK_SCENARIOS as readonly string[]).includes(env.WXT_MOCK_SCENARIO)
  ? env.WXT_MOCK_SCENARIO as MockScenario
  : 'full_analysis';

// Lazy so fixture JSON is only loaded when the mock runs.
const fixtures = import.meta.glob('../../ai/fixtures/mock_responses/*.json', { import: 'default' });

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    }, { once: true });
  });
}

const mockSuggestionsApi: SuggestionsApi = {
  mode: 'mock',
  async getSuggestions(_request, options = {}) {
    const scenario = options.scenario ?? defaultScenario;
    await wait(700, options.signal); // Lets the loading state be seen.
    if (scenario === 'error') throw new Error('Sample error: the AI service is busy. Try again.');
    const load = fixtures[`../../ai/fixtures/mock_responses/${scenario}.json`];
    if (!load) throw new Error(`Missing mock fixture: ${scenario}.json`);
    return parseAnalysis(await load());
  },
};

// Status → message, from backend/SAMproject/docs/general/api-contracts.md (POST /suggestions).
const STATUS_MESSAGES: Record<number, string> = {
  400: 'The request was missing something or too long. Check the job description and try again.',
  401: 'Please sign in again.',
  422: 'This request was blocked by content filters.',
  502: 'The AI returned an invalid response. Try again.',
  503: 'The AI service is busy. Try again in a few seconds.',
  504: 'The AI service timed out. Try again.',
};

const realSuggestionsApi: SuggestionsApi = {
  mode: 'api',
  async getSuggestions(request, options = {}) {
    if (!request) throw new Error('Add a job description before asking for suggestions.');
    const baseUrl = (env.WXT_SUGGESTIONS_API_URL || '').replace(/\/$/, '');
    if (!baseUrl) throw new Error('WXT_SUGGESTIONS_API_URL is not set.');
    const isLocal = ['localhost', '127.0.0.1'].includes(new URL(baseUrl).hostname);

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/suggestions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // TODO(auth, task 9): send the Cognito ID token for remote hosts.
          ...(isLocal ? { 'X-Local-User': env.WXT_LOCAL_USER || '12345' } : {}),
        },
        body: JSON.stringify(request),
        // API Gateway stops at 29 s; give it a little longer to return its own 504.
        signal: options.signal ?? AbortSignal.timeout(32000),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new Error('Cannot reach the suggestions service. Check your connection and try again.');
    }
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const serverMessage = (data as { error?: unknown } | null)?.error;
      throw new Error(STATUS_MESSAGES[response.status] ?? (typeof serverMessage === 'string' ? serverMessage : `Request failed (${response.status}).`));
    }
    return parseAnalysis(data);
  },
};

export const suggestionsApi: SuggestionsApi = mode === 'api' ? realSuggestionsApi : mockSuggestionsApi;
