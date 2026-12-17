import { apiClient } from './client';

export interface AIJobResponse {
  jobId: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  result?: any;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export const aiService = {
  analyzeResume: async (resumeId: string): Promise<AIJobResponse> => {
    const response = await apiClient.post<AIJobResponse>('/ai/resume/analyze', { resumeId });
    return response.data;
  },

  matchJob: async (jobId: string, resumeId: string): Promise<AIJobResponse> => {
    const response = await apiClient.post<AIJobResponse>(`/ai/candidates/me/job-match/${jobId}`, { resumeId });
    return response.data;
  },

  getInsights: async (): Promise<AIJobResponse> => {
    const response = await apiClient.post<AIJobResponse>('/ai/candidates/me/insights');
    return response.data;
  },

  getJobStatus: async (aiJobId: string): Promise<AIJobResponse> => {
    const response = await apiClient.get<AIJobResponse>(`/ai/jobs/${aiJobId}`);
    return response.data;
  }
};
