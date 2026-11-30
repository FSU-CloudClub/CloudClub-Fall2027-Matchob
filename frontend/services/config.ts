import { platform } from '@platform';

// Which backend the resume and profile services use.
//   api  → the backend at WXT_API_BASE_URL (today: local dev.py). Extension default.
//   mock → services/mockStore.ts in this browser (IndexedDB). Web app default.
// Suggestions have their own switch, WXT_SUGGESTIONS_MODE (mock by default).
const configured = import.meta.env.WXT_BACKEND_MODE;
export const backendMode: 'api' | 'mock' =
  configured === 'mock' || configured === 'api' ? configured : platform.kind === 'web' ? 'mock' : 'api';
