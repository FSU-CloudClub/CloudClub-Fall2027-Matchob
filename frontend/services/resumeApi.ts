import { platform } from '@platform';
import type { Resume, UploadUrlResponse } from '../types';
import { backendMode } from './config';
import { MockNotFound, mockDelete, mockGet, mockSet } from './mockStore';

export interface ResumeApi {
  getResumes(): Promise<Resume[]>;
  getUploadUrl(fileName: string, contentType: string): Promise<UploadUrlResponse>;
  /** PUTs the file bytes to the URL from getUploadUrl (S3 presigned URL in api mode). */
  putFile(uploadUrl: string, file: Blob, contentType: string): Promise<void>;
  renameResume(id: string, name: string): Promise<Resume>;
  updateTags(id: string, tags: string[]): Promise<Resume>;
  deleteResume(id: string): Promise<void>;
  getDownloadUrl(id: string): Promise<string>;
}

// ── Real (api mode) ─────────────────────────────────────────────────────────

const baseUrl = (import.meta.env.WXT_API_BASE_URL || 'http://localhost:3001').replace(/\/$/, '');
const localUser = import.meta.env.WXT_LOCAL_USER || '12345';
const isLocalBackend = ['localhost', '127.0.0.1'].includes(new URL(baseUrl).hostname);

// Shared with profileApi.ts. Without sign-in this only talks to a local backend and
// sends the test identity; with sign-in enabled it sends the Cognito ID token instead.
export async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const auth = platform.auth;
  if (!isLocalBackend && !auth.enabled) {
    throw new Error('This API client is configured for local testing only. Use a localhost API URL.');
  }
  const token = auth.enabled ? await auth.getIdToken() : null;
  if (auth.enabled && !token) throw new Error('Please sign in again.');
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: token } : { 'X-Local-User': localUser }),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new Error(isLocalBackend
      ? 'Cannot reach the local backend. Start backend/SAMproject/dev.py and try again.'
      : 'Cannot reach Matchob’s servers. Check your connection and try again.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || data?.message || `Request failed (${response.status})`);
  }
  if (data === null) throw new Error('The backend returned an invalid response.');
  return data as T;
}

const resumePath = (id: string) => `/resumes/${encodeURIComponent(id)}`;

const realResumeApi: ResumeApi = {
  getResumes: () => request<Resume[]>('/resumes'),
  getUploadUrl: (fileName, contentType) => request<UploadUrlResponse>('/resumes/upload-url', 'POST', { fileName, contentType }),
  async putFile(uploadUrl, file, contentType) {
    // Presigned S3 requests must not include the API's auth headers.
    const response = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: file,
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) throw new Error(`File upload failed (${response.status}).`);
  },
  renameResume: (id, name) => request<Resume>(resumePath(id), 'PATCH', { name }),
  updateTags: (id, tags) => request<Resume>(resumePath(id), 'PATCH', { tags }),
  async deleteResume(id) {
    await request(resumePath(id), 'DELETE');
  },
  async getDownloadUrl(id) {
    const result = await request<{ downloadUrl: string; expiresIn: number }>(`${resumePath(id)}/download-url`);
    return result.downloadUrl;
  },
};

// ── Mock (mock mode) ────────────────────────────────────────────────────────
// Same behavior as the backend: every route 404s until a profile exists, and
// upload creates the metadata first, then the file arrives with putFile.

const RESUMES = 'resumes';
const fileKey = (id: string) => `file:${id}`;
const pendingKey = (id: string) => `pending:${id}`;

async function requireProfile() {
  if (!(await mockGet('profile'))) throw new MockNotFound();
}
async function listResumes() {
  return (await mockGet<Resume[]>(RESUMES)) ?? [];
}
async function updateResume(id: string, patch: Partial<Resume>): Promise<Resume> {
  await requireProfile();
  const resumes = await listResumes();
  const resume = resumes.find((r) => r.id === id);
  if (!resume) throw new MockNotFound('Resume not found');
  Object.assign(resume, patch);
  await mockSet(RESUMES, resumes);
  return { ...resume };
}

const mockResumeApi: ResumeApi = {
  async getResumes() {
    await requireProfile();
    return listResumes();
  },
  async getUploadUrl(fileName, contentType) {
    await requireProfile();
    const resumeId = crypto.randomUUID();
    await mockSet(pendingKey(resumeId), { name: fileName, contentType });
    return { resumeId, uploadUrl: `mock-upload:${resumeId}` };
  },
  async putFile(uploadUrl, file, contentType) {
    const resumeId = uploadUrl.replace(/^mock-upload:/, '');
    const pending = await mockGet<{ name: string; contentType: string }>(pendingKey(resumeId));
    if (!pending) throw new Error('File upload failed (unknown upload).');
    await mockSet(fileKey(resumeId), new Blob([file], { type: contentType }));
    await mockSet(RESUMES, [...(await listResumes()), {
      id: resumeId, name: pending.name, tags: [], contentType, uploadedAt: new Date().toISOString(),
    } satisfies Resume]);
    await mockDelete(pendingKey(resumeId));
  },
  renameResume: (id, name) => updateResume(id, { name }),
  updateTags: (id, tags) => updateResume(id, { tags }),
  async deleteResume(id) {
    await requireProfile();
    await mockSet(RESUMES, (await listResumes()).filter((r) => r.id !== id));
    await mockDelete(fileKey(id));
    await mockDelete(pendingKey(id));
  },
  async getDownloadUrl(id) {
    await requireProfile();
    const blob = await mockGet<Blob>(fileKey(id));
    if (!blob) throw new MockNotFound('Resume not found');
    // Revoked by resumeFiles.ts after the bytes are read.
    return URL.createObjectURL(blob);
  },
};

export const resumeApi: ResumeApi = backendMode === 'mock' ? mockResumeApi : realResumeApi;
