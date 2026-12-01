import { backendMode } from './config';
import { MockNotFound, mockClear, mockGet, mockSet } from './mockStore';
import { validateProfileInput, type Profile, type ProfileInput } from './profileValidation';
import { request as httpRequest } from './http';

// Profile: backend/SAMproject/src/dynamodb-pipeline and docs/general/api-contracts.md.
export { YEARS, validateProfileInput } from './profileValidation';
export type { Profile, ProfileInput, Year } from './profileValidation';

export type DeleteProfileResult = 'deleted' | 'nothing-to-delete';

function isNotFound(error: unknown) {
  return error instanceof Error && error.message === 'Profile not found';
}

export interface ProfileApi {
  /** The profile, or null when the user has none yet (404). */
  getProfile(): Promise<Profile | null>;
  createProfile(input: ProfileInput): Promise<Profile>;
  updateProfile(patch: Partial<ProfileInput>): Promise<Profile>;
  /** Deletes the profile and every stored resume. */
  deleteProfile(): Promise<DeleteProfileResult>;
}

const request = <T>(path: string, method?: string, body?: unknown) => httpRequest<T>('profile', path, method, body);

const realProfileApi: ProfileApi = {
  async getProfile() {
    try { return await request<Profile>('/profile'); } catch (error) { if (isNotFound(error)) return null; throw error; }
  },
  createProfile: (input) => request<Profile>('/profile', 'POST', input),
  updateProfile: (patch) => request<Profile>('/profile', 'PUT', patch),
  async deleteProfile() {
    try {
      await request<{ message: string }>('/profile', 'DELETE');
      return 'deleted';
    } catch (error) {
      // 404 means there was no profile, so there's nothing left on the server.
      if (isNotFound(error)) return 'nothing-to-delete';
      throw error;
    }
  },
};

const mockProfileApi: ProfileApi = {
  getProfile: () => mockGet<Profile>('profile'),
  async createProfile(input) {
    if (await mockGet('profile')) throw new Error('A profile already exists. Use PUT /profile to change it.');
    const errors = validateProfileInput(input);
    const first = Object.entries(errors)[0];
    if (first) throw new Error(`${first[0]}: ${first[1]}`);
    const profile: Profile = { userId: 'mock-user', websites: [], ...input };
    await mockSet('profile', profile);
    return profile;
  },
  async updateProfile(patch) {
    const current = await mockGet<Profile>('profile');
    if (!current) throw new MockNotFound();
    const next = { ...current, ...patch };
    await mockSet('profile', next);
    return next;
  },
  async deleteProfile() {
    const had = await mockGet('profile');
    await mockClear(); // Profile, resumes and files, like the backend's cleanup.
    return had ? 'deleted' : 'nothing-to-delete';
  },
};

export const profileApi: ProfileApi = backendMode === 'mock' ? mockProfileApi : realProfileApi;

// Existing call sites.
export const getProfile = () => profileApi.getProfile();
export const deleteProfile = () => profileApi.deleteProfile();
