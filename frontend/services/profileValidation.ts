// POST /profile field rules, mirroring backend/SAMproject/src/dynamodb-pipeline/profile_helpers.py
// (PROFILE_FIELDS) and src/shared/matchob_common/validators.py. Pure: no imports.

export const YEARS = ['freshman', 'sophomore', 'junior', 'senior', 'graduate'] as const;
export type Year = (typeof YEARS)[number];

/** What POST /profile accepts. Backend-only fields (userId, resumes, structuredJsonResume) must not be sent. */
export type ProfileInput = {
  firstname: string;
  lastname: string;
  email: string;
  phoneNumber: string;
  year: Year;
  major: string;
  websites?: string[];
};

export type Profile = Partial<ProfileInput> & { userId?: string };

/** Field errors, or {} when valid. */
export function validateProfileInput(input: Partial<Record<keyof ProfileInput, unknown>>): Partial<Record<keyof ProfileInput, string>> {
  const errors: Partial<Record<keyof ProfileInput, string>> = {};
  for (const key of ['firstname', 'lastname', 'phoneNumber', 'major'] as const) {
    if (typeof input[key] !== 'string' || !(input[key] as string).trim()) errors[key] = 'Required.';
  }
  if (typeof input.email !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.email.trim())) errors.email = 'Enter a valid email address.';
  if (!YEARS.includes(input.year as Year)) errors.year = 'Choose your year.';
  if (input.websites !== undefined && (!Array.isArray(input.websites) || input.websites.some((u) => typeof u !== 'string' || !/^https?:\/\//.test(u.trim())))) {
    errors.websites = 'Each website must start with http:// or https://.';
  }
  return errors;
}
