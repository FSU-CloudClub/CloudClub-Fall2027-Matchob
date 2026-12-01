// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scanDocument, fillDocument } from './browserAutofill';
import { matchApplicationFields, type ApplicationValues } from './applicationDetails';
import { matchFields } from './autofillEngine';

const html = readFileSync(resolve(process.cwd(), '../demo-site/index.html'), 'utf8');
const values: ApplicationValues = {
  firstname: 'Test', lastname: 'Applicant', preferredName: 'T', email: 'test@example.com', phoneNumber: '8505550123',
  street: '123 Example Lane', city: 'Tallahassee', state: 'FL', postalCode: '03210', school: 'Example University',
  degree: 'B.S.', major: 'Computer Science', graduation: '2028-05', jobTitle: 'Assistant', employer: 'Example Office',
  startDate: '2025-08', endDate: '2025-12', duties: 'Helped migrate reports.\nDocumented the steps.', skills: 'Python, SQL',
  linkedinUrl: 'https://linkedin.com/in/example', githubUrl: 'https://github.com/example', portfolioUrl: 'https://example.com',
  coverLetter: 'User supplied letter.', workAuthorization: 'Yes', sponsorship: 'No',
};
const assignments = (scan: ReturnType<typeof scanDocument>, eligible = true) => matchApplicationFields(values, scan.fields, eligible)
  .filter(m => m.status === 'matched').map(m => ({ fieldId: m.fieldId, value: m.value! }));
beforeEach(() => { document.body.innerHTML = html; });
afterEach(() => { globalThis.__matchobAutofill?.dispose(); globalThis.__matchobAutofill = undefined; });

describe('reviewed autofill on the complete demo form', () => {
  it('fills native text, select, month, textarea and one explicit radio answer without submitting or attaching files', () => {
    let submitted = 0; let changes = 0;
    document.querySelector('form')!.addEventListener('submit', () => submitted++);
    document.addEventListener('change', () => changes++, { once: true });
    const scan = scanDocument();
    const plan = assignments(scan);
    expect(plan.length).toBe(25);
    const outcomes = fillDocument(plan, scan.scanId);
    expect(outcomes.every(o => o.status === 'filled')).toBe(true);
    expect((document.querySelector('#state') as HTMLSelectElement).value).toBe('Florida');
    expect((document.querySelector('#degree') as HTMLSelectElement).value).toBe("Bachelor's");
    expect((document.querySelector('#graduation') as HTMLInputElement).value).toBe('2028-05');
    expect((document.querySelector('#zip') as HTMLInputElement).value).toBe('03210');
    expect((document.querySelector('input[value="yes"]') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('input[value="no"]') as HTMLInputElement).checked).toBe(false);
    expect((document.querySelector('#salary') as HTMLInputElement).value).toBe('');
    expect((document.querySelector('#gender') as HTMLSelectElement).value).toBe('');
    expect((document.querySelector('#consent') as HTMLInputElement).checked).toBe(false);
    expect((document.querySelector('#resume') as HTMLInputElement).files!.length).toBe(0);
    expect(submitted).toBe(0); expect(changes).toBe(1);
    expect(fillDocument(plan, scan.scanId).every(o => o.status === 'has-value')).toBe(true);
  });
  it('keeps the default contact matcher contact-only with the enriched scan', () => {
    const scan = scanDocument();
    const plan = matchFields(values, scan.fields).filter(m => m.status === 'matched');
    expect(plan).toHaveLength(6);
    expect(plan.every(m => ['firstname', 'lastname', 'email', 'phoneNumber', 'linkedinUrl', 'githubUrl'].includes(m.key!))).toBe(true);
  });
  it('leaves eligibility unanswered without a per-scan confirmation', () => {
    const scan = scanDocument();
    fillDocument(assignments(scan, false), scan.scanId);
    expect(document.querySelector('input[type="radio"]:checked')).toBeNull();
    expect((document.querySelector('#sponsorship') as HTMLSelectElement).value).toBe('');
  });
  it('leaves existing text, month, select and radio answers unchanged, including a change made after scanning', () => {
    const scan = scanDocument(); const plan = assignments(scan);
    (document.querySelector('#first-name') as HTMLInputElement).value = 'KeepMe';
    (document.querySelector('#state') as HTMLSelectElement).value = 'Georgia';
    (document.querySelector('#graduation') as HTMLInputElement).value = '2029-03';
    (document.querySelector('input[value="no"]') as HTMLInputElement).checked = true;
    const result = fillDocument(plan, scan.scanId);
    expect(result.filter(o => o.status === 'has-value')).toHaveLength(4);
    expect((document.querySelector('#first-name') as HTMLInputElement).value).toBe('KeepMe');
    expect((document.querySelector('#state') as HTMLSelectElement).value).toBe('Georgia');
    expect((document.querySelector('input[value="no"]') as HTMLInputElement).checked).toBe(true);
  });
  it('does not scan hidden or disabled descendants or sensitive controls', () => {
    document.body.innerHTML += '<fieldset disabled><label>City<input name="city"></label></fieldset><div hidden><label>City<input></label></div><label>Date of birth<input autocomplete="bday"></label><div style="opacity:0"><label>City<input></label></div><div aria-disabled="true"><label>City<input></label></div>';
    const scan = scanDocument();
    expect(scan.fields.some(f => /salary|gender|race|disability|veteran|birth/.test(f.name || f.label || ''))).toBe(false);
    expect(scan.fields.filter(f => f.label === 'City')).toHaveLength(1);
  });
});
describe('stale and ambiguous controls', () => {
  it.each(['label', 'type', 'context', 'options', 'hidden', 'readonly', 'removed'] as const)('refuses a changed %s', kind => {
    const scan = scanDocument();
    const el = document.querySelector('#state') as HTMLSelectElement;
    const id = scan.fields.find(f => f.name === 'state')!.id;
    if (kind === 'label') el.setAttribute('aria-label', 'Gender');
    if (kind === 'type') el.setAttribute('type', 'other');
    if (kind === 'context') el.closest('fieldset')!.querySelector('legend')!.textContent = 'Different section';
    if (kind === 'options') el.options[1]!.text = 'Different';
    if (kind === 'hidden') el.hidden = true;
    if (kind === 'readonly') el.disabled = true;
    if (kind === 'removed') el.remove();
    expect(fillDocument([{ fieldId: id, value: 'Florida' }], scan.scanId)[0]!.status).not.toBe('filled');
  });
  it('rejects a different scan, popstate and the missing world after same-URL reload', () => {
    const first = scanDocument(); const plan = assignments(first);
    scanDocument();
    expect(fillDocument(plan, first.scanId).every(o => o.status === 'page-changed')).toBe(true);
    const second = scanDocument();
    window.dispatchEvent(new Event('popstate'));
    expect(fillDocument(assignments(second), second.scanId).every(o => o.status === 'page-changed')).toBe(true);
    globalThis.__matchobAutofill = undefined;
    expect(fillDocument(plan, first.scanId).every(o => o.status === 'page-changed')).toBe(true);
  });
  it('keeps duplicate IDs and missing IDs intact while mapping unique internal IDs', () => {
    document.body.innerHTML = '<label>First name<input id="duplicate" name="firstName"></label><label>Last name<input id="duplicate" name="lastName"></label><label>City<input></label>';
    const before = document.body.innerHTML;
    const scan = scanDocument();
    expect(document.body.innerHTML).toBe(before);
    expect(new Set(scan.fields.map(f => f.id)).size).toBe(3);
    const result = fillDocument(assignments(scan), scan.scanId);
    expect(result).toHaveLength(3); expect(result.every(o => o.status === 'filled')).toBe(true);
  });
  it.each([
    [{ ...values, state: 'ZZ' }, 'state'], [{ ...values, degree: 'Certificate' }, 'degree'],
    [{ ...values, graduation: '2028' }, 'graduation'], [{ ...values, linkedinUrl: 'javascript:alert(1)' }, 'linkedin'],
  ])('leaves unsupported options or incomplete values manual', (details, name) => {
    const scan = scanDocument(); const field = scan.fields.find(f => f.name === name)!;
    expect(matchApplicationFields(details, [field], true)[0]!.status).toBe('review');
  });
  it('requires context and rejects conflicting, third-party and repeated options', () => {
    const fields = [
      { id: '1', label: 'Job title' }, { id: '2', label: 'Name' },
      { id: '3', label: 'First name', context: 'Reference' },
      { id: '4', label: 'Employer', name: 'school', context: 'Experience' },
      { id: '5', label: 'State', type: 'select', options: [{ value: 'one', label: 'FL' }, { value: 'two', label: 'Florida' }] },
    ];
    expect(matchApplicationFields(values, fields).every(m => m.status !== 'matched')).toBe(true);
  });
  it('does not infer a yes answer to a reversed eligibility question from its name', () => {
    const fields = [{ id: '1', label: 'Yes', name: 'workAuthorization', type: 'radio', question: 'Are you NOT authorized to work in the United States?', options: [{ value: 'yes', label: 'Yes' }] }];
    expect(matchApplicationFields(values, fields, true)[0]!.status).toBe('review');
  });
  it('leaves a radio group with duplicate yes meanings manual', () => {
    document.body.innerHTML = '<fieldset><legend>Are you authorized to work in the United States?</legend><label>Yes<input type="radio" name="workAuthorization" value="one"></label><label>Yes<input type="radio" name="workAuthorization" value="two"></label></fieldset>';
    expect(assignments(scanDocument())).toHaveLength(0);
  });
});
