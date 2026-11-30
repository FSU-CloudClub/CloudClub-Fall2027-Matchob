import { resumeApi } from './resumeApi';

export interface UploadResult {
  resumeId: string;
  contentType: string;
}

// `contentType` must be the canonical MIME type from validation. It is sent to
// POST /resumes/upload-url and as the Content-Type of the S3 PUT; the two must
// match or S3 rejects the signed request.
export async function uploadResume(file: File, contentType: string): Promise<UploadResult> {
  const { resumeId, uploadUrl } = await resumeApi.getUploadUrl(file.name, contentType);
  try {
    await resumeApi.putFile(uploadUrl, file, contentType);
  } catch {
    // The backend creates metadata before uploading. Remove it on failure.
    try {
      await resumeApi.deleteResume(resumeId);
    } catch {
      throw new Error('Upload failed and cleanup failed. Refresh the Vault and delete the incomplete resume before retrying.');
    }
    throw new Error('File upload failed. Check that S3 is reachable and try again.');
  }
  return { resumeId, contentType };
}
