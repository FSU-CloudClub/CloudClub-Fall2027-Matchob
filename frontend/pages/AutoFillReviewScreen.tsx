import { AutofillPanel } from '../features/autofill/AutofillPanel';
import { ExpandedAutofillPanel } from '../features/autofill/ExpandedAutofillPanel';
import { expandedAutofill } from '../features/autofill/expandedConfig';
import { scanActivePage, fillActivePage, watchScannedPage } from '../services/autofill';

export function AutoFillReviewScreen() {
  return expandedAutofill ? <ExpandedAutofillPanel adapter={{ scan: scanActivePage, fill: fillActivePage, watchPageChanges: watchScannedPage }} /> : <AutofillPanel />;
}
