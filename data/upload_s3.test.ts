import { beforeEach, describe, expect, it, vi } from 'vitest';
import { uploadResume } from '../frontend/services/uploadResume';

// Exercise orchestration at the service boundary; never send a test file to an API.
const api = vi.hoisted(() => ({ getUploadUrl: vi.fn(), putFile: vi.fn(), deleteResume: vi.fn() }));
vi.mock('../frontend/services/resumeApi', () => ({ resumeApi: api }));

const PDF = 'application/pdf';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

beforeEach(() => {
  vi.resetAllMocks();
  api.getUploadUrl.mockResolvedValue({ resumeId: 'test-resume', uploadUrl: 'https://synthetic.test/upload' });
  api.putFile.mockResolvedValue(undefined);
  api.deleteResume.mockResolvedValue(undefined);
});

describe('uploadResume service orchestration', () => {
  it.each([['resume.pdf', PDF], ['resume.docx', DOCX]])('uploads %s using the canonical validated type', async (name, type) => {
    const file = new File(['synthetic content'], name, { type: '' });
    expect(await uploadResume(file, type)).toEqual({ resumeId: 'test-resume', contentType: type });
    expect(api.getUploadUrl).toHaveBeenCalledWith(name, type);
    expect(api.putFile).toHaveBeenCalledWith('https://synthetic.test/upload', file, type);
    expect(api.deleteResume).not.toHaveBeenCalled();
  });

  it('removes incomplete metadata if the S3 PUT fails', async () => {
    api.putFile.mockRejectedValue(new Error('synthetic network failure'));
    await expect(uploadResume(new File(['pdf'], 'resume.pdf'), PDF)).rejects.toThrow('File upload failed.');
    expect(api.deleteResume).toHaveBeenCalledWith('test-resume');
  });

  it('explains when both upload and metadata cleanup fail', async () => {
    api.putFile.mockRejectedValue(new Error('synthetic failure'));
    api.deleteResume.mockRejectedValue(new Error('synthetic failure'));
    await expect(uploadResume(new File(['pdf'], 'resume.pdf'), PDF)).rejects.toThrow('Upload failed and cleanup failed.');
  });

  it('does not upload or delete an object when signing fails', async () => {
    api.getUploadUrl.mockRejectedValue(new Error('signing failed'));
    await expect(uploadResume(new File(['pdf'], 'resume.pdf'), PDF)).rejects.toThrow('signing failed');
    expect(api.putFile).not.toHaveBeenCalled();
    expect(api.deleteResume).not.toHaveBeenCalled();
  });
});
