// Bundled only by run-extension-checks.mjs into its disposable QA extension copy.
import { scanActivePage, fillActivePage } from '../frontend/services/autofill';
import { matchApplicationFields } from '../data/applicationDetails';
Object.assign(globalThis, { matchobExtensionQA: { scanActivePage, fillActivePage, matchApplicationFields } });
