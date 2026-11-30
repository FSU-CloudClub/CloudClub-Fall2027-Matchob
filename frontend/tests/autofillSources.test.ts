import { describe, expect, it } from 'vitest';
import { describeSources, mergeDetails } from '../features/autofill/detailSources';
import type { Profile } from '../services/profileApi';

const profile = (websites: string[]): Profile => ({
  userId: 'u1', firstname: 'Alex', lastname: 'Rivera', email: 'alex@example.com', phoneNumber: '+18505550142',
  age: 20, year: 'junior', major: 'Computer Science', websites,
} as Profile);
const resumeLinks = { email: 'resume@example.com', linkedinUrl: 'https://linkedin.com/in/from-resume', githubUrl: 'https://github.com/from-resume' };

describe('autofill detail sources', () => {
  it('links from the profile: the note never mentions the resume', () => {
    const { details, sources } = mergeDetails(profile(['https://www.linkedin.com/in/alex', 'https://github.com/alex']), resumeLinks);
    expect(details.linkedinUrl).toBe('https://www.linkedin.com/in/alex');
    expect(details.githubUrl).toBe('https://github.com/alex');
    const note = describeSources(sources, { profile: 'loaded', resumeName: 'alex.pdf' });
    expect(note).toBe('From your profile: name, email, phone, LinkedIn and GitHub. Check them before filling.');
    expect(note).not.toContain('alex.pdf');
  });

  it('names the resume only for the links it supplied', () => {
    const { details, sources } = mergeDetails(profile(['https://linkedin.com/in/alex']), resumeLinks);
    expect(details.githubUrl).toBe('https://github.com/from-resume');
    expect(describeSources(sources, { profile: 'loaded', resumeName: 'alex.pdf' }))
      .toBe('From your profile: name, email, phone and LinkedIn. From alex.pdf: GitHub. Check them before filling.');
  });

  it('no profile: email and links from the resume, and says so', () => {
    const { details, sources } = mergeDetails(null, resumeLinks);
    expect(details.email).toBe('resume@example.com');
    expect(details.firstname).toBe('');
    expect(describeSources(sources, { profile: 'none', resumeName: 'alex.pdf' }))
      .toBe('You don’t have a profile yet. From alex.pdf: email, LinkedIn and GitHub. Check them before filling.');
  });

  it('a resume with no links is not mentioned', () => {
    const { sources } = mergeDetails(profile([]), {});
    const note = describeSources(sources, { profile: 'loaded', resumeName: 'alex.pdf' });
    expect(note).toBe('From your profile: name, email and phone. Check them before filling.');
  });

  it('no resume chosen', () => {
    const { sources } = mergeDetails(profile([]), {});
    expect(describeSources(sources, { profile: 'loaded' })).toContain('No resume chosen in Matchob yet.');
  });

  it('nothing found anywhere', () => {
    const { sources } = mergeDetails(null, {});
    expect(describeSources(sources, { profile: 'error' })).toBe('Couldn’t load your profile. No details found yet. Type them below. Check them before filling.');
  });
});
