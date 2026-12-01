import { scanDocument, fillDocument } from '../data/browserAutofill';
import { matchApplicationFields } from '../data/applicationDetails';
import { matchFields } from '../data/autofillEngine';
import { newApplicationDraft } from '../frontend/features/autofill/applicationDraft';
// Only included in the local QA bundle, never a production entrypoint.
Object.assign(window, { __matchobTest: { scanDocument, fillDocument, matchApplicationFields, matchFields, newApplicationDraft } });
