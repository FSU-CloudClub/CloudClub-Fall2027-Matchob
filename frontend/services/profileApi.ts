import { request } from './resumeApi';

export type DeleteProfileResult = 'deleted' | 'nothing-to-delete';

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
