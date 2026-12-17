import { apiClient } from './client';

export interface ParsedEducation {
  degree?: string;
  branch?: string;
  institution?: string;
  gradeText?: string;
}

export interface ParsedExperience {
  jobTitle?: string;
  company?: string;
  rawLine?: string;
}

export interface ParsedProject {
  name: string;
  technologies: string[];
  description?: string;
}

/** Structured extraction from the resume — see ats-service's ResumeStructurer for field-by-field confidence. */
export interface ParsedResumeData {
  fullName?: string;
  email?: string;
  phone?: string;
  location?: string;
  skills: string[];
  programmingLanguages: string[];
  frameworks: string[];
  databases: string[];
  cloudTechnologies: string[];
  tools: string[];
  education: ParsedEducation[];
  experience: ParsedExperience[];
  projects: ParsedProject[];
  certifications: string[];
  achievements: string[];
  yearsOfExperience?: number;
}

export interface Resume {
  /** Alias of resumeId, kept because most of the app addresses a resume by `id` (mirrors jobService's id/jobId pattern). */
  id: string;
  resumeId: string;
  candidateId: string;
  title: string;
  fileName: string;
  originalFileName: string;
  fileType: string;
  fileSize: number;
  version: number;
  active: boolean;
  parsingStatus: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  rawText?: string;
  parsedData?: ParsedResumeData;
  createdAt: string;
  updatedAt: string;
}

/**
 * resume-service's response body only ever contains `resumeId` (confirmed against
 * ResumeResponse.java — there is no `id` field on the wire at all). Every method below must run
 * its response through this before returning, or `.id` silently comes back `undefined` — which
 * doesn't throw, it just makes every `resumeId` an API call sends `undefined` and (since
 * JSON.stringify drops undefined keys) get dropped from the request body entirely. That exact gap
 * is why the candidate apply flow (JobDetails.tsx: `resumeId: active.id`) has been submitting
 * every application with no resume attached, silently, until it surfaced as a 404 elsewhere.
 */
const normalizeResume = (resume: any): Resume => {
  if (!resume) return resume;
  return {
    ...resume,
    id: resume.id || resume.resumeId,
    resumeId: resume.resumeId || resume.id,
  };
};

export const resumeService = {
  upload: async (file: File, title?: string): Promise<Resume> => {
    const formData = new FormData();
    formData.append('file', file);
    if (title) {
      formData.append('title', title);
    }

    const response = await apiClient.post<Resume>('/resumes', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return normalizeResume(response.data);
  },

  getMyResumes: async (): Promise<Resume[]> => {
    const response = await apiClient.get<Resume[]>('/resumes/me');
    return (response.data || []).map(normalizeResume);
  },

  getResume: async (id: string): Promise<Resume> => {
    const response = await apiClient.get<Resume>(`/resumes/${id}`);
    return normalizeResume(response.data);
  },

  download: async (id: string): Promise<Blob> => {
    const response = await apiClient.get(`/resumes/${id}/download`, {
      responseType: 'blob'
    });
    return response.data;
  },

  /** Short-lived S3 view link — only available when the backend is running in S3 storage mode. */
  getViewUrl: async (id: string): Promise<string> => {
    const response = await apiClient.get<{ url: string }>(`/resumes/${id}/view-url`);
    return response.data.url;
  },

  /**
   * Opens a resume in a new tab regardless of which storage backend is active: tries the
   * presigned S3 view link first, and transparently falls back to the local byte-proxy download
   * (the only path that works in LOCAL storage mode, which throws STORAGE_MODE_UNSUPPORTED for
   * view-url) — so callers never need to know or care which mode the backend is in.
   */
  openResume: async (id: string): Promise<void> => {
    try {
      const url = await resumeService.getViewUrl(id);
      window.open(url, '_blank', 'noopener');
      return;
    } catch {
      // Expected in LOCAL storage mode — fall through to the blob download below.
    }

    const blob = await resumeService.download(id);
    const blobUrl = URL.createObjectURL(blob);
    window.open(blobUrl, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  },

  update: async (id: string, title: string): Promise<Resume> => {
    const response = await apiClient.put<Resume>(`/resumes/${id}`, { title });
    return normalizeResume(response.data);
  },

  delete: async (id: string): Promise<void> => {
    await apiClient.delete(`/resumes/${id}`);
  },

  activate: async (id: string): Promise<Resume> => {
    const response = await apiClient.post<Resume>(`/resumes/${id}/activate`);
    return normalizeResume(response.data);
  }
};
