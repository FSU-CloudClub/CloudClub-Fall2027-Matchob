import { request } from './resumeApi';

export type DeleteProfileResult = 'deleted' | 'nothing-to-delete';

/** Fields of GET /profile used by the frontend (backend/SAMproject/docs/general/api-contracts.md). */
export type Profile = {
  firstname?: string;
  lastname?: string;
  email?: string;
  phoneNumber?: string;
  websites?: string[];
};

/** The profile, or null when the user has none yet (404). */
export async function getProfile(): Promise<Profile | null> {
  try {
    return await request<Profile>('/profile');
  } catch (error) {
    if (error instanceof Error && error.message === 'Profile not found') return null;
    throw error;
  }
}

// DELETE /profile removes the profile and every stored resume file
// (backend/SAMproject/docs/dynamodb-pipeline/endpoints/delete-profile.md).
export async function deleteProfile(): Promise<DeleteProfileResult> {
  try {
    await request<{ message: string }>('/profile', 'DELETE');
    return 'deleted';
  } catch (error) {
    // 404 means there was no profile, so there's nothing left on the server.
    if (error instanceof Error && error.message === 'Profile not found') return 'nothing-to-delete';
    throw error;
  }
}
