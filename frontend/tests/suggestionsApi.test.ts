import { describe, expect, it, vi } from 'vitest';
import { FALLBACK_SCENARIO, createMockSuggestionsApi, createRealSuggestionsApi, loadFixture, selectedMockScenario } from '../services/suggestionsApi';

const request = { resumeText: 'Alex Rivera', jobDescription: { title: 'Intern', text: 'Python' } };
const BASE = 'https://api.example.test/dev';

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('mock mode', () => {
  it.each(['error', 'full_analysis', 'unsupported'])('ignores stored %s when test controls are hidden', (scenario) => {
    expect(selectedMockScenario(scenario, false)).toBeUndefined();
  });

  it('allows known QA choices only when test controls are explicitly enabled', () => {
    expect(selectedMockScenario('error', true)).toBe('error');
    expect(selectedMockScenario('full_analysis', true)).toBe('full_analysis');
    expect(selectedMockScenario('unknown', true)).toBeUndefined();
  });
  it('defaults to the new-shape fixture, marked as sample data', async () => {
    const result = await createMockSuggestionsApi({ delayMs: 0 }).getSuggestions(null);
    expect(result.origin).toBe('sample');
    expect(result.data.shape).toBe('unlabeled');
  });

  it('can default to a labeled sample (WXT_MOCK_SCENARIO=full_analysis), still marked as sample data', async () => {
    const result = await createMockSuggestionsApi({ defaultScenario: 'full_analysis', delayMs: 0 }).getSuggestions(null);
    expect(result.origin).toBe('sample');
    expect(result.data.shape).toBe('labeled');
  });

  it('the picked scenario overrides the default', async () => {
    const result = await createMockSuggestionsApi({ defaultScenario: 'full_analysis', delayMs: 0 }).getSuggestions(null, { scenario: 'suggestions_empty' });
    expect(result.data).toEqual({ shape: 'unlabeled', response: { suggestions: [] } });
  });

  it('the error scenario throws', async () => {
    await expect(createMockSuggestionsApi({ delayMs: 0 }).getSuggestions(null, { scenario: 'error' })).rejects.toThrow(/Sample error/);
  });

  it('every scenario fixture loads', async () => {
    for (const scenario of ['suggestions', 'suggestions_empty', 'full_analysis', 'supported', 'needs_confirmation', 'unsupported', 'missing', 'empty'] as const) {
      await expect(loadFixture(scenario)).resolves.toBeDefined();
    }
  });
});

describe('real mode', () => {
  it('forwards the Cognito ID token through a localhost proxy instead of a local test identity', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { suggestions: [] }));
    const result = await createRealSuggestionsApi({ baseUrl: 'http://localhost:5175/live-suggestions', getIdToken: async () => 'synthetic-id-token', fetchImpl }).getSuggestions(request);
    expect(result.origin).toBe('live');
    expect((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'synthetic-id-token' });
  });

  it('does not send an unauthenticated request when the signed-in session expires', async () => {
    const fetchImpl = vi.fn();
    const result = await createRealSuggestionsApi({ baseUrl: BASE, getIdToken: async () => null, fetchImpl }).getSuggestions(request);
    expect(result.origin).toBe('fallback');
    expect(result.fallbackReason).toMatch(/sign in again/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('returns a live, unlabeled result and sends the request body', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { suggestions: [{ id: '1', suggestion: 'S', reason: 'R' }] }));
    const result = await createRealSuggestionsApi({ baseUrl: BASE, fetchImpl }).getSuggestions(request);
    expect(result).toEqual({ origin: 'live', data: { shape: 'unlabeled', response: { suggestions: [{ id: '1', suggestion: 'S', reason: 'R' }] } } });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE}/suggestions`);
    expect(JSON.parse(init.body as string)).toEqual(request);
  });

  it('drops labels from a live reply instead of trusting them', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { suggestions: [{ id: '1', suggestion: 'S', reason: 'R', status: 'supported' }] }));
    const result = await createRealSuggestionsApi({ baseUrl: BASE, fetchImpl }).getSuggestions(request);
    expect(result.data).toEqual({ shape: 'unlabeled', response: { suggestions: [{ id: '1', suggestion: 'S', reason: 'R' }] } });
  });

  it.each([
    ['a 503', async () => jsonResponse(503, { error: 'AI service is busy, try again' }), /busy/],
    ['a 500 (Bedrock not configured)', async () => jsonResponse(500, { error: 'Internal server error' }), /Internal server error/],
    ['a reply in the wrong shape', async () => jsonResponse(200, { requirements: [], recommendations: [] }), /match the API contract/],
    ['a network failure', async () => { throw new TypeError('Failed to fetch'); }, /Cannot reach/],
  ])('falls back to sample data, with the reason, on %s', async (_name, fetchImpl, reason) => {
    const result = await createRealSuggestionsApi({ baseUrl: BASE, fetchImpl: vi.fn(fetchImpl) }).getSuggestions(request);
    expect(result.origin).toBe('fallback');
    expect(result.fallbackReason).toMatch(reason);
    expect(result.data).toEqual(await loadFixture(FALLBACK_SCENARIO));
  });

  it('falls back when the API URL is not configured', async () => {
    const result = await createRealSuggestionsApi({ baseUrl: '' }).getSuggestions(request);
    expect(result.origin).toBe('fallback');
    expect(result.fallbackReason).toMatch(/WXT_SUGGESTIONS_API_URL/);
  });

  it('falls back on the .env.example placeholder URL without sending anything', async () => {
    const fetchImpl = vi.fn();
    const result = await createRealSuggestionsApi({ baseUrl: 'https://<suggestions-api-id>.execute-api.<region>.amazonaws.com/<stage>', fetchImpl }).getSuggestions(request);
    expect(result.origin).toBe('fallback');
    expect(result.fallbackReason).toMatch(/not a valid URL/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('does not fall back when the request is cancelled', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn(async () => { controller.abort(); throw new DOMException('Aborted', 'AbortError'); });
    await expect(createRealSuggestionsApi({ baseUrl: BASE, fetchImpl }).getSuggestions(request, { signal: controller.signal }))
      .rejects.toThrow(/Aborted/);
  });
});
