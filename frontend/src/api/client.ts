import axios from 'axios';
import useAuthStore from '../store/authStore';

/**
 * Gateway base URL. Set VITE_API_BASE_URL at build time (see frontend/.env.example) to point a
 * deployed frontend at a deployed backend; the default is the local gateway on port 8080.
 */
export const API_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || 'http://localhost:8080/api/v1'
).replace(/\/+$/, '');

/** The gateway origin itself (no /api/v1) — where the Socket.IO clients connect. */
export const GATEWAY_URL = API_BASE_URL.replace(/\/api\/v1$/, '');

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

// Generate correlation ID
function generateCorrelationId(): string {
  return 'xxxxxxxx-xxxx-4xxx'.replace(/[x]/g, () =>
    ((Math.random() * 16) | 0).toString(16)
  );
}

// Request interceptor
apiClient.interceptors.request.use(
  (config) => {
    const token = useAuthStore.getState().token;
    // Auth endpoints never need the access token (logout uses the refresh cookie). Sending a stale
    // one made the gateway reject the request with 401 before it reached the public route, so with
    // an expired session still in storage, logging in again failed until the user logged out.
    if (token && config.headers && !isSessionlessAuthRequest(config.url)) {
      config.headers['Authorization'] = `Bearer ${token}`;
    }
    config.headers['X-Correlation-ID'] = generateCorrelationId();
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor — unwrap { data: ..., traceId: ... } wrapper
apiClient.interceptors.response.use(
  (response) => {
    // Some backend services wrap responses in { data: ..., traceId: ... }
    // Unwrap if present so API services get the inner data directly
    if (
      response.data &&
      typeof response.data === 'object' &&
      'data' in response.data &&
      'traceId' in response.data &&
      Object.keys(response.data).length <= 3
    ) {
      response.data = response.data.data;
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config;

    if (
      error.response?.status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      isSessionlessAuthRequest(originalRequest.url)
    ) {
      return Promise.reject(error);
    }
    originalRequest._retry = true;

    if (!useAuthStore.getState().refreshToken) {
      endSession();
      return Promise.reject(error);
    }

    // Only a failed refresh ends the session; if the retried request itself fails (403, 500, ...),
    // that error goes to the caller like any other.
    let accessToken: string;
    try {
      accessToken = await refreshAccessToken();
    } catch {
      endSession();
      return Promise.reject(error);
    }

    if (originalRequest.headers) {
      originalRequest.headers['Authorization'] = `Bearer ${accessToken}`;
    }
    // Fix double-stringification bug in Axios retries
    if (originalRequest.data && typeof originalRequest.data === 'string') {
      try {
        originalRequest.data = JSON.parse(originalRequest.data);
      } catch {
        // Ignore parse errors, let it be
      }
    }
    return apiClient(originalRequest);
  }
);

/**
 * Auth endpoints that work without a session. They never get the access token (see the request
 * interceptor), and their 401s are not treated as an expired session: they answer 401 for their own
 * reasons (wrong password, missing refresh cookie), and treating that as an expired session sent a
 * failed login through endSession(), whose full-page redirect wiped the "Invalid email or password"
 * message before it could be shown.
 */
const SESSIONLESS_AUTH_PATHS = [
  '/auth/login',
  '/auth/google/config',
  '/auth/google/exchange',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/verify-otp',
  '/auth/reset-password',
];

function isSessionlessAuthRequest(url: string | undefined): boolean {
  if (!url) return false;
  const path = url.split('?')[0];
  return SESSIONLESS_AUTH_PATHS.some((authPath) => path === authPath || path.endsWith(authPath));
}

let refreshInFlight: Promise<string> | null = null;

/**
 * Refreshes the session once, however many requests failed with 401 at the same moment. The
 * refresh token rotates on every use, so parallel refresh calls with the same token used to fail
 * with "revoked" for all but the first — and each failure logged the user out.
 */
function refreshAccessToken(): Promise<string> {
  if (!refreshInFlight) {
    refreshInFlight = axios
      .post(
        `${API_BASE_URL}/auth/refresh`,
        { refreshToken: useAuthStore.getState().refreshToken },
        { withCredentials: true }
      )
      .then((res) => {
        const data = res.data;
        const current = useAuthStore.getState().user;
        // Merge rather than replace: auth-service's user has no profile fields, so replacing it
        // dropped the first/last name shown in the dashboard header after every refresh.
        useAuthStore.getState().setAuth(data.accessToken, data.refreshToken, { ...current, ...data.user });
        return data.accessToken as string;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

/** Clears the session and sends the user to the login page that matches their role. */
function endSession(): void {
  const role = useAuthStore.getState().user?.role;
  useAuthStore.getState().logout();
  const loginPath = role === 'RECRUITER' ? '/login/recruiter' : '/login';
  if (window.location.pathname !== loginPath) {
    window.location.href = loginPath;
  }
}

// Helper to extract error message from backend responses
export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const data = error.response?.data;
    // No response at all: axios's own message here is a bare "Network Error" / "timeout of 0ms
    // exceeded", which reads like a crash rather than telling the user what to do.
    if (!error.response) {
      return error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'
        ? 'The request timed out. Please try again.'
        : "We couldn't reach the server. Check your connection and try again.";
    }
    // A 5xx body is never written for end users: it's a framework default (the gateway sends
    // Spring's {"error": "Internal Server Error"} when a downstream service is down, FastAPI a
    // plain "Internal Server Error") or internal detail like "JSON parse error: Cannot
    // deserialize…". Showing those verbatim is what turned a missing service into a bare
    // "Internal Server Error" popup.
    if (status && status >= 500) {
      return status === 502 || status === 503 || status === 504
        ? 'This service is temporarily unavailable. Please try again in a few minutes.'
        : 'Something went wrong on our side. Please try again in a moment.';
    }
    if (typeof data === 'string' && data.trim() && data.length <= 300 && !data.trim().startsWith('<')) return data;
    if (data?.message) return data.message;
    // ats-service (FastAPI) returns errors as {"detail": "..."} — that framework's own
    // convention, distinct from the Java services' {"message"/"error"} ErrorResponse shape above.
    if (typeof data?.detail === 'string') return data.detail;
    if (status === 401) return 'Please log in to continue.';
    if (status === 403) return 'You do not have permission to perform this action.';
    if (status === 404) return 'The requested resource was not found.';
    if (status === 409) return 'This action conflicts with existing data.';
    if (status === 429) return 'Too many requests. Please try again later.';
    if (typeof data?.error === 'string') return data.error;
    return error.message || 'An unexpected error occurred.';
  }
  if (error instanceof Error) return error.message;
  return 'An unexpected error occurred.';
}
