import { apiClient } from './client';

export interface CandidateProfile {
  id?: string;
  firstName: string;
  lastName: string;
  headline: string;
  summary: string;
  location: string;
  githubUrl?: string;
  linkedinUrl?: string;
  portfolioUrl?: string;
  skills: Skill[];
  education: Education[];
  experience: Experience[];
}

export interface Skill {
  name: string;
  proficiency?: string;
}

export interface Education {
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startDate: string;
  endDate?: string;
}

export interface Experience {
  company: string;
  title: string;
  location: string;
  startDate: string;
  endDate?: string;
  current: boolean;
  description: string;
}

export interface CompletenessResponse {
  score: number;
  missingFields: string[];
}

export const candidateService = {
  getProfile: async (): Promise<CandidateProfile> => {
    const response = await apiClient.get<CandidateProfile>('/candidates/me');
    return response.data;
  },

  createProfile: async (profile: CandidateProfile): Promise<CandidateProfile> => {
    const response = await apiClient.post<CandidateProfile>('/candidates/me', profile);
    return response.data;
  },

  updateProfile: async (profile: CandidateProfile): Promise<CandidateProfile> => {
    const response = await apiClient.put<CandidateProfile>('/candidates/me', profile);
    return response.data;
  },

  /**
   * candidate-service answers `{ percentage, missingSections }` (ProfileCompletenessResponse.java);
   * this maps it onto the `{ score, missingFields }` shape the UI reads, which it never actually
   * received before — so the AI Insights score rendered blank and its action list never appeared.
   */
  getCompleteness: async (): Promise<CompletenessResponse> => {
    const response = await apiClient.get<Partial<CompletenessResponse> & { percentage?: number; missingSections?: string[] }>(
      '/candidates/me/completeness'
    );
    const data = response.data || {};
    return {
      score: data.score ?? data.percentage ?? 0,
      missingFields: data.missingFields ?? data.missingSections ?? [],
    };
  }
};
