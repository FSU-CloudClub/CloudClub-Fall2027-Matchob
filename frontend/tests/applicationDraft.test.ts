import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { splitSections } from '../services/resumeParsing';
import { chooseEducation, chooseExperience, draftScope, extractApplicationRecords, monthFrom, newApplicationDraft, restoreApplicationDraft } from '../features/autofill/applicationDraft';
import type { ParsedResume } from '../types/resumeData';
const parsed = (text: string): ParsedResume => ({ schema: 'provisional-1', source: { resumeId: 'fake', fileName: 'test.pdf', contentType: 'application/pdf', parsedAt: '2026-12-01', pageCount: 1 }, text, sections: splitSections(text.split('\n')), skills: ['Python', 'SQL'], personalInfo: {}, education: [], experience: [], projects: [] });
const fixture = (name: string) => parsed(readFileSync(new URL(`../../ai/fixtures/resumes/${name}.txt`, import.meta.url), 'utf8'));
describe('conservative application proposals', () => {
  it.each(['alex', 'jordan', 'sam'])('reads %s without mixing jobs or adding posting skills', name => {
    const r = fixture(name); const draft = newApplicationDraft('account', { firstname: 'Profile', lastname: 'User' }, r);
    expect(draft.education).toHaveLength(1); expect(draft.experience).toHaveLength(2);
    expect(draft.experienceId).toBe(''); expect(draft.values.jobTitle).toBeUndefined();
    expect(draft.values.firstname).toBe('Profile'); expect(draft.values.city).toBe('North Harbor');
    expect(draft.values.state).toBe('FL'); expect(draft.values.street).toBeUndefined();
    expect(draft.values.skills).toBe('Python, SQL'); expect(draft.values.workAuthorization).toBeUndefined();
    expect(draft.values.graduation).toBe(name === 'alex' ? '2028-05' : '2027-05');
    chooseExperience(draft, draft.experience[1]!.id);
    expect(draft.values.employer).toBe(draft.experience[1]!.employer);
    expect(draft.values.duties).not.toContain(draft.experience[0]!.employer);
    if (name === 'alex') { expect(draft.values.duties).toContain('Helped migrate'); expect(draft.values.duties).not.toContain('Rebuilt the online'); }
  });
  it('leaves year-only dates blank, requires a school selection and preserves current employment', () => {
    const r = parsed('Casey Test\nEDUCATION\nExample College\nB.S. in Biology, expected 2028\nSecond University\nM.S. in Chemistry, expected May 2030\nEXPERIENCE\nHelper, Example Office, 2025 - Present\nHelped file records.');
    const draft = newApplicationDraft('account', null, r);
    expect(draft.educationId).toBe(''); expect(draft.values.school).toBeUndefined();
    chooseEducation(draft, draft.education[0]!.id);
    expect(draft.values.graduation).toBe(''); expect(draft.values.startDate).toBe(''); expect(draft.values.endDate).toBe('');
    expect(draft.experience[0]!.current).toBe(true);
  });
  it('falls back to manual input for ambiguous layouts and ignores school location and project work', () => {
    const r = parsed('Morgan Test\nEDUCATION\nExample University, Boston, MA\nCoursework only\nEXPERIENCE\nAmbiguous Office layout 2025\nAssisted a team\nPROJECTS\nBuilt Kubernetes demo');
    const draft = newApplicationDraft('account', null, r);
    expect(draft.education).toHaveLength(0); expect(draft.experience).toHaveLength(0);
    expect(draft.values.city).toBeUndefined(); expect(draft.values.duties).toBeUndefined();
  });
  it('stops at an unrecognized dated job header instead of appending another job duties', () => {
    const r = parsed('EXPERIENCE\nHelper, Example Office, Jan 2025 - May 2025\nHelped with reports.\nOther role, employer, location, Jun 2025 - Aug 2025\nUnrelated second duties.');
    const records = extractApplicationRecords(r);
    expect(records.experience[0]!.duties).toBe('Helped with reports.');
  });
  it.each(['2028', 'Fall 2028', 'Unknown 2028', '2028-00', '2028-13'])('does not invent a month for %s', value => { expect(monthFrom(value)).toBe(''); });
});
describe('session isolation and restore', () => {
  it('restores corrections only for the same account and resume snapshot and never restores approval', () => {
    const r = fixture('alex'); const saved = newApplicationDraft('A', null, r);
    saved.values.street = 'User entered street'; saved.sources.street = 'user';
    expect(restoreApplicationDraft(saved, newApplicationDraft('A', null, r)).values.street).toBe('User entered street');
    expect(restoreApplicationDraft(saved, newApplicationDraft('B', null, r)).values.street).toBeUndefined();
    expect(restoreApplicationDraft(saved, newApplicationDraft('A', null, { ...r, source: { ...r.source, parsedAt: 'new' } })).values.street).toBeUndefined();
    expect(draftScope('A', r)).not.toBe(draftScope('A', null));
    expect('reviewed' in saved).toBe(false);
  });
});
