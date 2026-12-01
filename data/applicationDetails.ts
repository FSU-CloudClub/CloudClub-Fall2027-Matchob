import type { DetectedField, MatchStatus } from './autofillTypes';

export const APPLICATION_FIELDS = {
  firstname: 'First name', lastname: 'Last name', fullName: 'Full name',
  preferredName: 'Preferred name', email: 'Email', phoneNumber: 'Phone',
  street: 'Street address', city: 'City', state: 'State', postalCode: 'ZIP code',
  school: 'School', degree: 'Degree', major: 'Major', graduation: 'Expected graduation',
  jobTitle: 'Job title', employer: 'Employer', startDate: 'Start date', endDate: 'End date',
  duties: 'What did you do', skills: 'Skills', linkedinUrl: 'LinkedIn', githubUrl: 'GitHub',
  portfolioUrl: 'Portfolio website', coverLetter: 'Cover letter',
  workAuthorization: 'Authorized to work in the United States', sponsorship: 'Need visa sponsorship',
} as const;
export type ApplicationKey = keyof typeof APPLICATION_FIELDS;
export type ApplicationValues = Partial<Record<ApplicationKey, string>>;
export type ValueSource = 'profile' | 'resume' | 'user';
export type ApplicationMatch = {
  fieldId: string; label: string; key: ApplicationKey | null; value: string | null;
  status: MatchStatus; reason: string;
};
export const normalized = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');

const aliases: Record<ApplicationKey, readonly string[]> = {
  firstname: ['first name', 'firstname', 'given name'], lastname: ['last name', 'lastname', 'family name', 'surname'],
  fullName: ['full name', 'applicant name', 'your name'], preferredName: ['preferred name'],
  email: ['email', 'email address', 'contact email'], phoneNumber: ['phone', 'phone number', 'telephone', 'mobile number'],
  street: ['street', 'street address', 'address line 1'], city: ['city'], state: ['state', 'state province'],
  postalCode: ['zip', 'zip code', 'postal code', 'zipcode'], school: ['school', 'school name', 'university', 'college'],
  degree: ['degree', 'degree type'], major: ['major', 'field of study'], graduation: ['expected graduation', 'graduation', 'graduation date'],
  jobTitle: ['job title', 'position held'], employer: ['employer', 'employer name', 'company name'],
  startDate: ['start date', 'employment start date'], endDate: ['end date', 'employment end date'],
  duties: ['what did you do', 'duties', 'responsibilities', 'job description', 'experience'],
  skills: ['skills', 'technical skills'], linkedinUrl: ['linkedin', 'linkedin url', 'linkedin profile'],
  githubUrl: ['github', 'github url', 'github profile'], portfolioUrl: ['portfolio', 'portfolio website', 'personal website'],
  coverLetter: ['cover letter'],
  workAuthorization: ['are you authorized to work in the united states', 'authorized to work in the united states', 'work authorization'],
  sponsorship: ['will you need visa sponsorship', 'do you require visa sponsorship', 'visa sponsorship', 'sponsorship'],
};
const autocomplete: Record<string, ApplicationKey> = {
  'given-name': 'firstname', 'family-name': 'lastname', name: 'fullName', email: 'email', tel: 'phoneNumber',
  'address-line1': 'street', 'street-address': 'street', 'address-level2': 'city', 'address-level1': 'state', 'postal-code': 'postalCode',
};
const workKeys = new Set<ApplicationKey>(['jobTitle', 'employer', 'startDate', 'endDate', 'duties']);
const educationKeys = new Set<ApplicationKey>(['school', 'degree', 'major', 'graduation']);
const contactKeys = new Set<ApplicationKey>(['firstname', 'lastname', 'fullName', 'preferredName', 'email', 'phoneNumber']);
const addressKeys = new Set<ApplicationKey>(['street', 'city', 'state', 'postalCode']);
const states = 'AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming|DC District of Columbia'.split('|');
function equivalent(value: string, key: ApplicationKey): string {
  const n = normalized(value);
  if (key === 'state') return states.find(s => normalized(s.slice(0, 2)) === n || normalized(s.slice(3)) === n)?.slice(0, 2) ?? n;
  if (key === 'degree') {
    if (['bs', 'b s', 'ba', 'b a', 'bachelor', 'bachelors', 'bachelor s', 'bachelor of science', 'bachelor of arts'].includes(n)) return 'bachelor';
    if (['ms', 'm s', 'ma', 'm a', 'master', 'masters', 'master s', 'master of science', 'master of arts'].includes(n)) return 'master';
    if (['aa', 'a a', 'as', 'a s', 'associate', 'associates', 'associate s'].includes(n)) return 'associate';
  }
  return n;
}
export function optionValue(value: string, key: ApplicationKey, options: NonNullable<DetectedField['options']>): string | null {
  const wanted = equivalent(value, key);
  const matches = options.filter(o => !o.disabled && o.value !== '' &&
    [o.value, o.label].some(s => equivalent(s, key) === wanted));
  return matches.length === 1 ? matches[0]!.value : null;
}
export function applicationValue(values: ApplicationValues, key: ApplicationKey): string {
  return (values[key] || (key === 'fullName' && values.firstname && values.lastname ? `${values.firstname} ${values.lastname}` : '')).trim();
}
/** Conservative field meanings. IDs and posting text are never evidence of applicant facts. */
export function matchApplicationFields(values: ApplicationValues, fields: readonly DetectedField[], eligibilityConfirmed = false): ApplicationMatch[] {
  if (fields.some((f, i) => !f.id || fields.findIndex(g => g.id === f.id) !== i)) throw new Error('Scan IDs must be unique.');
  return fields.map(field => {
    const out = (status: MatchStatus, reason: string, key: ApplicationKey | null = null, value: string | null = null): ApplicationMatch =>
      ({ fieldId: field.id, label: field.question || field.label || field.name || 'Field', key, value, status, reason });
    if (field.disabled || field.readOnly) return out('skipped', 'Field cannot be edited.');
    if (field.currentValue?.trim() || field.groupHasValue) return out('skipped', 'Field already contains a value.');
    const context = normalized(field.context || '');
    const signals = [field.label, field.name, field.question].filter(Boolean).map(s => normalized(s!));
    // These categories stay manual even if another signal claims a safe meaning.
    if (/\b(salary|compensation|pay|ssn|social security|birth|dob|gender|race|ethnicity|disability|veteran|password|consent|attestation|signature|reference|emergency)\b/.test([...signals, context].join(' ')))
      return out('skipped', 'Complete this field yourself.');
    const type = field.type || 'text';
    if (type === 'file') return out('unmatched', 'Attach your selected resume PDF yourself.');
    if (!['text', 'email', 'tel', 'url', 'textarea', 'select', 'month', 'radio'].includes(type)) return out('skipped', 'Complete this control yourself.');
    const candidates = new Set<ApplicationKey>();
    for (const key of Object.keys(aliases) as ApplicationKey[]) if (signals.some(s => aliases[key].includes(s))) candidates.add(key);
    for (const token of (field.autocomplete || '').split(/\s+/)) if (Object.hasOwn(autocomplete, token)) candidates.add(autocomplete[token]!);
    if (signals.includes('name')) {
      if (/education/.test(context)) candidates.add('school');
      else if (/experience|employment|work history/.test(context)) candidates.add('employer');
    }
    if (signals.includes('title') && /experience|employment|work history/.test(context)) candidates.add('jobTitle');
    if (candidates.size !== 1) return out(candidates.size ? 'review' : 'unmatched', 'Field meaning is unclear; fill it yourself.');
    const key = [...candidates][0]!;
    if (workKeys.has(key) && !/experience|employment|work history/.test(context)) return out('review', 'Choose work history fields only in an employment section.', key);
    if (educationKeys.has(key) && !/education|academic/.test(context)) return out('review', 'Choose education fields only in an education section.', key);
    if ((contactKeys.has(key) || addressKeys.has(key)) && /education|experience|employment|employer|reference/.test(context)) return out('review', 'This may ask about someone else.', key);
    const eligible = key === 'workAuthorization' || key === 'sponsorship';
    if (eligible && !aliases[key].includes(normalized(field.question || field.label || '')))
      return out('review', 'The eligibility question wording needs your review. Answer it on the page.', key);
    if (eligible && !eligibilityConfirmed) return out('missing', 'Confirm your answers for this scanned application.', key);
    let value = applicationValue(values, key);
    if (!value) return out('missing', 'No reviewed value. Leave blank or enter it yourself.', key);
    if (eligible && !['Yes', 'No'].includes(value)) return out('review', 'Choose Yes or No explicitly.', key);
    if ((type === 'email' && key !== 'email') || (key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) return out('review', 'Check the email address.', key);
    if (type === 'tel' && key !== 'phoneNumber') return out('review', 'Phone field meaning conflicts.', key);
    if (type === 'url' && !['linkedinUrl', 'githubUrl', 'portfolioUrl'].includes(key)) return out('review', 'URL field meaning conflicts.', key);
    if (['linkedinUrl', 'githubUrl', 'portfolioUrl'].includes(key) && !/^https?:\/\/[^\s]+$/i.test(value)) return out('review', 'Enter a complete http or https link.', key);
    if (type === 'month' && (!['graduation', 'startDate', 'endDate'].includes(key) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value))) return out('review', 'A month and year are needed; no month will be guessed.', key);
    if (type === 'radio' && !eligible) return out('skipped', 'Complete this radio group yourself.');
    if (type === 'select') {
      const selected = optionValue(value, key, field.options || []);
      if (selected === null) return out('review', 'No unique matching option. Select it yourself.', key);
      value = selected;
    }
    if (type === 'radio') {
      const selected = optionValue(value, key, field.options || []);
      if (selected === null) return out('review', 'No unique radio answer. Select it yourself.', key);
      if (selected !== (field.radioOptionValue ?? field.options?.[0]?.value)) return out('unmatched', 'This is not the selected answer.', key);
      value = selected;
    }
    return out('matched', 'Uses your reviewed details.', key, value);
  });
}
