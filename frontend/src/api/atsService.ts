import { apiClient } from './client';

export type MatchCategory = 'EXCELLENT' | 'STRONG' | 'POTENTIAL' | 'LOW';
export type AtsStatus = 'PENDING' | 'SCORED' | 'FAILED' | 'NO_RESUME';

export interface CategoryScore {
  label: string;
  score: number;
  maxScore: number;
  detail: string;
}

/**
 * The full explainable ATS breakdown — served directly by ats-service (Python), not
 * application-service, which only holds the denormalized score/category used for sorting the
 * recruiter's applicant list. Two distinct callers get this same shape: the recruiter fetching a
 * real application's result (getResult), and a candidate self-checking their own resume against
 * a job before ever applying (selfCheck) — the latter's `applicationId` is a synthetic,
 * never-persisted placeholder, not a real application.
 */
export interface AtsResult {
  applicationId: string;
  jobId: string;
  candidateId: string;
  resumeId?: string;

  status: AtsStatus;
  overallScore?: number;
  category?: MatchCategory;

  requiredSkills?: CategoryScore;
  preferredSkills?: CategoryScore;
  experience?: CategoryScore;
  education?: CategoryScore;
  projects?: CategoryScore;
  domain?: CategoryScore;
  certifications?: CategoryScore;

  matchedRequiredSkills: string[];
  missingRequiredSkills: string[];
  matchedPreferredSkills: string[];
  missingPreferredSkills: string[];

  recommendation?: string;
  reasons: string[];
  /** Concrete "what to add/fix" advice — mainly meant for the candidate self-check UI. */
  suggestions: string[];
  errorMessage?: string;
  scoredAt?: string;
}

export const atsService = {
  /**
   * Fetches the ATS breakdown for one real application. Recruiter/admin only. 404 means either
   * it doesn't exist, isn't scored yet, or the caller isn't authorized to see it — ats-service
   * deliberately doesn't distinguish those to a recruiter who doesn't own the underlying job
   * (see its verify_recruiter_access — same IDOR-prevention shape application-service itself uses).
   */
  getResult: async (applicationId: string): Promise<AtsResult> => {
    const response = await apiClient.get<AtsResult>(`/ats/results/${applicationId}`);
    return response.data;
  },

  /**
   * Candidate-initiated, on-demand: "how well does MY resume match THIS job?" — before ever
   * applying. Not persisted; safe to call repeatedly (e.g. after editing a resume). 409 means the
   * resume is still being parsed (try again shortly); 422 means it couldn't be structured at all
   * (e.g. a scanned image with no extractable text).
   */
  selfCheck: async (resumeId: string, jobId: string): Promise<AtsResult> => {
    const response = await apiClient.post<AtsResult>('/ats/self-check', { resumeId, jobId });
    return response.data;
  },
};
