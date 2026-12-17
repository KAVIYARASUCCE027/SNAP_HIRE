import axios from 'axios';
import { API_BASE_URL, apiClient } from './client';
import type { User } from '../store/authStore';

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  role: 'CANDIDATE' | 'RECRUITER';
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
  /** Sign in with Google only: whether this sign-in created the account, the Google name, which
   * page the person started from, and where in the app to go next. */
  newAccount?: boolean;
  firstName?: string;
  lastName?: string;
  mode?: 'signin' | 'signup';
  returnTo?: string;
}

export interface GoogleSignInConfig {
  enabled: boolean;
  /** auth-service's .../authorize beside the redirect URI registered with Google. */
  startUrl?: string;
}

export interface GoogleSignInStart {
  /** The account type to create if this Google account is new here. */
  role: 'CANDIDATE' | 'RECRUITER';
  /** Which page the person started on: the login page or a sign-up page. */
  mode: 'signin' | 'signup';
  /** A page inside the app to return to afterwards. */
  returnTo?: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface VerifyOtpRequest {
  email: string;
  otp: string;
}

export interface ResetPasswordRequest {
  email: string;
  otp: string;
  newPassword: string;
}

/**
 * Password-reset helpers.
 * Auth Service currently documents login/register/refresh/logout/me only.
 * These methods call the conventional gateway paths so the UI is ready when
 * backend support lands. Until then those paths answer 404: callers show
 * PASSWORD_RESET_UNAVAILABLE and stop, rather than pretending the step worked
 * (a "successful" reset that never happened leaves the user locked out).
 */
export const PASSWORD_RESET_UNAVAILABLE =
  "Password reset by email isn't available right now. Please try again later.";

export const isPasswordResetUnavailable = (err: unknown): boolean =>
  axios.isAxiosError(err) && err.response?.status === 404;

export const authService = {
  login: async (data: LoginRequest): Promise<AuthResponse> => {
    const response = await apiClient.post<AuthResponse>('/auth/login', data);
    return response.data;
  },

  register: async (data: RegisterRequest): Promise<AuthResponse> => {
    const response = await apiClient.post<AuthResponse>('/auth/register', data);
    return response.data;
  },

  /**
   * Whether "Continue with Google" works yet (the server has a Google client ID and secret), and
   * where it starts: beside the redirect address registered with Google, which may be another port.
   */
  getGoogleSignInConfig: async (): Promise<GoogleSignInConfig> => {
    const response = await apiClient.get<GoogleSignInConfig>('/auth/google/config');
    return response.data;
  },

  /** The button's destination: auth-service, which sends the browser on to Google's account chooser. */
  googleSignInUrl: ({ role, mode, returnTo }: GoogleSignInStart, startUrl?: string): string => {
    // origin: which copy of the web app to come back to (auth-service only accepts its own list).
    const params = new URLSearchParams({ role, mode, ...(returnTo ? { returnTo } : {}), origin: window.location.origin });
    const base = startUrl && /^https?:\/\//.test(startUrl) ? startUrl : `${API_BASE_URL}/auth/google/authorize`;
    return `${base}?${params.toString()}`;
  },

  /** Trades the one-time code the app received at /auth/google/callback for the session. */
  exchangeGoogleSignIn: async (code: string): Promise<AuthResponse> => {
    const response = await apiClient.post<AuthResponse>('/auth/google/exchange', { code });
    return response.data;
  },

  logout: async (): Promise<void> => {
    try {
      await apiClient.post('/auth/logout');
    } catch (error) {
      console.error('Logout API failed, but clearing local state anyway', error);
    }
  },
  
  getMe: async (): Promise<User> => {
    const response = await apiClient.get<User>('/auth/me');
    return response.data;
  },

  forgotPassword: async (email: string): Promise<void> => {
    await apiClient.post('/auth/forgot-password', { email } satisfies ForgotPasswordRequest);
  },

  verifyOTP: async (data: VerifyOtpRequest): Promise<void> => {
    await apiClient.post('/auth/verify-otp', data);
  },

  resetPassword: async (data: ResetPasswordRequest): Promise<void> => {
    await apiClient.post('/auth/reset-password', data);
  },
};
