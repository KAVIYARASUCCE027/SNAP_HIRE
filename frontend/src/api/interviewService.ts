import { apiClient } from './client';

export interface Interview {
  /** The backend returns this field as `interviewId`, not `id`. */
  interviewId: string;
  applicationId: string;
  jobId: string;
  candidateId: string;
  roundNumber: number;
  roundType: 'TECHNICAL' | 'HR' | 'MANAGERIAL' | 'BEHAVIORAL' | 'SYSTEM_DESIGN' | 'CODING' | 'CULTURAL' | 'FINAL' | 'OTHER';
  title: string;
  description?: string;
  scheduledStart: string;
  scheduledEnd: string;
  timezone: string;
  /** interview-service's InterviewLocationType: ONLINE (video call), PHONE or IN_PERSON. */
  locationType: 'ONLINE' | 'PHONE' | 'IN_PERSON';
  location?: string;
  meetingUrl?: string;
  participants: Participant[];
  status: 'SCHEDULED' | 'RESCHEDULE_REQUESTED' | 'RESCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
  createdAt: string;
  updatedAt: string;
}

export interface Participant {
  userId: string;
  role: 'CANDIDATE' | 'INTERVIEWER' | 'RECRUITER' | 'OBSERVER';
  feedbackId?: string;
}

export interface InterviewRequest {
  applicationId: string;
  roundNumber: number;
  roundType: string;
  title: string;
  description?: string;
  scheduledStart: string;
  scheduledEnd: string;
  timezone: string;
  locationType: string;
  location?: string;
  meetingUrl?: string;
  participants: Omit<Participant, 'feedbackId'>[];
}

export interface Page<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
}

export const interviewService = {
  schedule: async (data: InterviewRequest): Promise<Interview> => {
    const response = await apiClient.post<Interview>('/interviews', data);
    return response.data;
  },

  update: async (id: string, data: Partial<InterviewRequest>): Promise<Interview> => {
    const response = await apiClient.put<Interview>(`/interviews/${id}`, data);
    return response.data;
  },

  /** Candidate-only — the backend rejects this for a recruiter/admin caller. Returns a page, not a bare array. */
  getMyInterviews: async (page = 0, size = 50): Promise<Page<Interview>> => {
    const response = await apiClient.get<Page<Interview>>('/interviews/me', { params: { page, size } });
    return response.data;
  },

  /** Recruiter/admin: interviews scheduled for a specific job posting. */
  getJobInterviews: async (jobId: string, page = 0, size = 50): Promise<Page<Interview>> => {
    const response = await apiClient.get<Page<Interview>>(`/interviews/job/${jobId}`, { params: { page, size } });
    return response.data;
  },

  getInterview: async (id: string): Promise<Interview> => {
    const response = await apiClient.get<Interview>(`/interviews/${id}`);
    return response.data;
  },

  reschedule: async (id: string, scheduledStart: string, scheduledEnd: string, timezone: string, reason?: string): Promise<Interview> => {
    const response = await apiClient.post<Interview>(`/interviews/${id}/reschedule`, { scheduledStart, scheduledEnd, timezone, reason });
    return response.data;
  },

  /** The backend's cancel endpoint takes no reason — it's purely a status transition. */
  cancel: async (id: string): Promise<Interview> => {
    const response = await apiClient.post<Interview>(`/interviews/${id}/cancel`);
    return response.data;
  },

  noShow: async (id: string): Promise<Interview> => {
    const response = await apiClient.post<Interview>(`/interviews/${id}/no-show`);
    return response.data;
  },

  start: async (id: string): Promise<Interview> => {
    const response = await apiClient.post<Interview>(`/interviews/${id}/start`);
    return response.data;
  },

  complete: async (id: string): Promise<Interview> => {
    const response = await apiClient.post<Interview>(`/interviews/${id}/complete`);
    return response.data;
  }
};
