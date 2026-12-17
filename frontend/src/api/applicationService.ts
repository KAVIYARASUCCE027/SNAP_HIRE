import { apiClient } from './client';
import type { Page } from './jobService';

export interface ApplicationStatusHistoryEntry {
  from: string | null;
  to: string;
  changedBy: string;
  changedAt: string;
}

export interface Application {
  /** Alias of applicationId, kept because the UI addresses applications by `id`. */
  id: string;
  applicationId: string;
  jobId: string;
  candidateId: string;
  resumeId: string;
  coverLetter?: string;
  status: 'SUBMITTED' | 'WITHDRAWN' | 'UNDER_REVIEW' | 'SHORTLISTED' | 'REJECTED' | 'HIRED';
  source?: string;
  appliedAt: string;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;
  withdrawnAt?: string;
  rejectedAt?: string;
  shortlistedAt?: string;

  // Recruiter/admin views only — resolved server-side from user-service and job-service.
  candidateName?: string;
  candidateEmail?: string;
  candidatePhone?: string;
  candidateLocation?: string;
  candidateProfileImageUrl?: string;
  jobTitle?: string;
  companyName?: string;
  statusHistory?: ApplicationStatusHistoryEntry[];

  // ATS screening result — recruiter/admin views only, orthogonal to `status` above (the ATS
  // never gates the recruiter's own review/shortlist/reject pipeline, only informs it).
  atsStatus?: 'PENDING' | 'SCORED' | 'FAILED' | 'NO_RESUME';
  atsScore?: number;
  atsCategory?: 'EXCELLENT' | 'STRONG' | 'POTENTIAL' | 'LOW';
  atsScoredAt?: string;
}

export interface ApplicationRequest {
  jobId: string;
  resumeId: string;
  coverLetter?: string;
}

/**
 * The backend returns `applicationId` and timestamps split across submittedAt/createdAt.
 * Normalising here keeps every screen on one shape.
 */
export const normalizeApplication = (app: any): Application => {
  if (!app) return app;
  return {
    ...app,
    id: app.applicationId || app.id,
    applicationId: app.applicationId || app.id,
    appliedAt: app.appliedAt || app.submittedAt || app.createdAt,
  };
};

const normalizePage = (data: any): Page<Application> => {
  const page = data || {};
  return {
    ...page,
    content: Array.isArray(page.content) ? page.content.map(normalizeApplication) : [],
    totalElements: page.totalElements ?? 0,
    totalPages: page.totalPages ?? 0,
    size: page.size ?? 0,
    number: page.number ?? page.page ?? 0,
  };
};

export const applicationService = {
  apply: async (data: ApplicationRequest): Promise<Application> => {
    const response = await apiClient.post<Application>('/applications', data);
    return normalizeApplication(response.data);
  },

  getMyApps: async (page = 0, size = 10, status?: string): Promise<Page<Application>> => {
    const params: Record<string, unknown> = { page, size };
    if (status) params.status = status;
    const response = await apiClient.get<Page<Application>>('/applications/me', { params });
    return normalizePage(response.data);
  },

  getApp: async (id: string): Promise<Application> => {
    const response = await apiClient.get<Application>(`/applications/${id}`);
    return normalizeApplication(response.data);
  },

  withdraw: async (id: string): Promise<Application> => {
    const response = await apiClient.post<Application>(`/applications/${id}/withdraw`);
    return normalizeApplication(response.data);
  },

  getByJob: async (jobId: string, page = 0, size = 10, status?: string, sortBy?: string, sortDir?: 'ASC' | 'DESC'): Promise<Page<Application>> => {
    const params: Record<string, unknown> = { page, size };
    if (status) params.status = status;
    if (sortBy) { params.sortBy = sortBy; params.sortDir = sortDir || 'DESC'; }
    const response = await apiClient.get<Page<Application>>(`/applications/job/${jobId}`, { params });
    return normalizePage(response.data);
  },

  /** Applicants across every job the signed-in recruiter owns. */
  getMyApplicants: async (page = 0, size = 20, status?: string, sortBy?: string, sortDir?: 'ASC' | 'DESC'): Promise<Page<Application>> => {
    const params: Record<string, unknown> = { page, size };
    if (status) params.status = status;
    if (sortBy) { params.sortBy = sortBy; params.sortDir = sortDir || 'DESC'; }
    const response = await apiClient.get<Page<Application>>('/applications/recruiter/me', { params });
    return normalizePage(response.data);
  },

  review: async (id: string): Promise<Application> => {
    const response = await apiClient.post<Application>(`/applications/${id}/review`);
    return normalizeApplication(response.data);
  },

  shortlist: async (id: string): Promise<Application> => {
    const response = await apiClient.post<Application>(`/applications/${id}/shortlist`);
    return normalizeApplication(response.data);
  },

  reject: async (id: string): Promise<Application> => {
    const response = await apiClient.post<Application>(`/applications/${id}/reject`);
    return normalizeApplication(response.data);
  },

  hire: async (id: string): Promise<Application> => {
    const response = await apiClient.post<Application>(`/applications/${id}/hire`);
    return normalizeApplication(response.data);
  }
};
