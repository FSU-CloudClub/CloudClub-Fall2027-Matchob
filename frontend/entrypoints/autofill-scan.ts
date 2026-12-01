import { scanDocument } from '../../data/browserAutofill';

// Runs only after the user asks to scan, in the isolated extension world.
export default defineUnlistedScript(() => scanDocument());
