import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ApplicationReviewEditor } from '../features/autofill/ExpandedAutofillPanel';
import { newApplicationDraft } from '../features/autofill/applicationDraft';
describe('reviewed application editor', () => {
  it('shows the source of provided values, blank eligibility choices and manual document guidance', () => {
    const draft = newApplicationDraft('local', { firstname: 'Demo', lastname: 'User', email: 'demo@example.com' }, null);
    const html = renderToStaticMarkup(<ApplicationReviewEditor draft={draft} change={() => {}} />);
    expect(html).toContain('From profile'); expect(html).toContain('Not answered');
    expect(html).toContain('Missing or not supplied'); expect(html).toContain('Attach the resume PDF');
    expect(html).toContain('Choose education'); expect(html).toContain('Choose experience');
    expect(html).not.toContain('value="Yes" selected'); expect(html).not.toContain('value="No" selected');
  });
});
