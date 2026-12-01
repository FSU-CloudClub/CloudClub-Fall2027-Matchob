import type { ContactKey, ResumeContact } from '../../../data/autofillTypes';
import type { Profile } from '../../services/profileApi';

// Which details autofill uses, and where each one came from, so the panel's note says
// exactly that. Profile first (the user confirmed it); the resume fills in only the
// email and links the profile doesn't have. Name and phone come from the profile only.

export type DetailKey = Exclude<ContactKey, 'fullName'>;
export type DetailSource = 'profile' | 'resume';
export type ProfileState = 'loaded' | 'none' | 'error';

function siteFrom(websites: string[] | undefined, host: string) {
  return websites?.find((url) => { try { return new URL(url).hostname.replace(/^www\./, '') === host; } catch { return false; } });
}

export function mergeDetails(profile: Profile | null, resume: ResumeContact) {
  const details: ResumeContact = {};
  const sources: Partial<Record<DetailKey, DetailSource>> = {};
  const pick = (key: DetailKey, fromProfile: string | undefined, fromResume: string | undefined) => {
    if (fromProfile?.trim()) { details[key] = fromProfile; sources[key] = 'profile'; }
    else if (fromResume?.trim()) { details[key] = fromResume; sources[key] = 'resume'; }
    else details[key] = '';
  };
  pick('firstname', profile?.firstname, undefined);
  pick('lastname', profile?.lastname, undefined);
  pick('email', profile?.email, resume.email);
  pick('phoneNumber', profile?.phoneNumber, undefined);
  pick('linkedinUrl', siteFrom(profile?.websites, 'linkedin.com'), resume.linkedinUrl);
  pick('githubUrl', siteFrom(profile?.websites, 'github.com'), resume.githubUrl);
  return { details, sources };
}

const LABELS: Array<[DetailKey[], string]> = [
  [['firstname', 'lastname'], 'name'],
  [['email'], 'email'],
  [['phoneNumber'], 'phone'],
  [['linkedinUrl'], 'LinkedIn'],
  [['githubUrl'], 'GitHub'],
];

function list(items: string[]) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/**
 * The note above the details, naming the real source of each one. The resume is
 * mentioned only when it actually supplied something.
 */
export function describeSources(
  sources: Partial<Record<DetailKey, DetailSource>>,
  { profile, resumeName }: { profile: ProfileState; resumeName?: string },
): string {
  const from = (source: DetailSource) => LABELS.filter(([keys]) => keys.some((k) => sources[k] === source)).map(([, label]) => label);
  const fromProfile = from('profile');
  const fromResume = from('resume');
  const notes: string[] = [];
  if (profile === 'none') notes.push('You don’t have a profile yet.');
  if (profile === 'error') notes.push('Couldn’t load your profile.');
  if (fromProfile.length) notes.push(`From your profile: ${list(fromProfile)}.`);
  if (fromResume.length) notes.push(`From ${resumeName || 'your resume'}: ${list(fromResume)}.`);
  if (!fromProfile.length && !fromResume.length) notes.push('No details found yet. Type them below.');
  else if (!resumeName) notes.push('No resume chosen in Matchob yet.');
  notes.push('Check them before filling.');
  return notes.join(' ');
}
