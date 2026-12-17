import { apiClient } from './client';

/**
 * Account-level identity, owned by user-service. This is what a recruiter sees against
 * an application, so keeping it filled in is what puts a real name on an applicant row.
 */
export interface UserProfile {
  id?: string;
  authUserId?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  profileImageUrl?: string;
  location?: string;
  bio?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const userService = {
  getMe: async (): Promise<UserProfile> => {
    const response = await apiClient.get<UserProfile>('/users/me');
    return response.data;
  },

  updateMe: async (profile: Partial<UserProfile>): Promise<UserProfile> => {
    const response = await apiClient.put<UserProfile>('/users/me', profile);
    return response.data;
  },

  /**
   * Best-effort identity save. Used on paths where the user's real goal is something else
   * (registering, saving a candidate profile) and a user-service hiccup must not surface
   * as a failure of that action.
   */
  saveIdentityQuietly: async (profile: Partial<UserProfile>): Promise<void> => {
    try {
      await userService.updateMe(profile);
    } catch (err) {
      console.warn('Could not save account identity', err);
    }
  }
};
