import { apiClient } from './client';

export interface RecruiterProfile {
  id?: string;
  authUserId?: string;
  
  // Personal
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  designation?: string;
  profileImageUrl?: string;
  linkedinUrl?: string;

  // Company
  companyName?: string;
  companySize?: string;
  companyWebsite?: string;
  companyLogoUrl?: string;
  companyLocation?: string;
  companyDescription?: string;
  industry?: string;
  
  createdAt?: string;
  updatedAt?: string;
}

/**
 * recruiter-service wraps its body as `{ data, traceId }`, which apiClient's response interceptor
 * already unwraps — so reading `.data` again (as this used to) returned undefined. Accept either
 * shape so this keeps working whichever way the body arrives.
 */
const unwrapProfile = (body: RecruiterProfile | { data: RecruiterProfile } | undefined): RecruiterProfile => {
  if (body && typeof body === 'object' && 'data' in body && body.data && typeof body.data === 'object') {
    return body.data;
  }
  return (body as RecruiterProfile) ?? {};
};

export const recruiterProfileService = {
  /**
   * Get the authenticated recruiter's profile
   */
  getMyProfile: async (): Promise<RecruiterProfile> => {
    const response = await apiClient.get<RecruiterProfile | { data: RecruiterProfile }>('/recruiters/me');
    return unwrapProfile(response.data);
  },

  /**
   * Update or create the authenticated recruiter's profile
   */
  updateMyProfile: async (data: Partial<RecruiterProfile>): Promise<RecruiterProfile> => {
    const response = await apiClient.put<RecruiterProfile | { data: RecruiterProfile }>('/recruiters/me', data);
    return unwrapProfile(response.data);
  }
};
