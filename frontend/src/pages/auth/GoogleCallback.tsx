import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../../api/authService';
import { getErrorMessage } from '../../api/client';
import { recruiterProfileService } from '../../api/recruiterProfileService';
import { userService } from '../../api/userService';
import { GoogleLogo } from '../../components/auth/GoogleSignInButton';
import { useToast } from '../../contexts/ToastContext';
import useAuthStore from '../../store/authStore';

/** What each reason auth-service sends back means, in words for the person. */
const ERROR_MESSAGES: Record<string, string> = {
  cancelled: 'Google sign-in was cancelled.',
  expired: 'Your Google sign-in took too long, or was started in another browser. Please try again.',
  unverified_email: "Your Google account's email address isn't verified yet. Verify it with Google, then try again.",
  linked_elsewhere: 'This email address is already linked to a different Google account.',
  account_disabled: 'This account has been disabled. Please contact support.',
  not_configured: "Google sign-in hasn't been set up yet. Please use your email and password for now.",
  google_error: "Google couldn't sign you in. Please try again.",
};

const dashboardFor = (role: string) =>
  role === 'RECRUITER' ? '/recruiter/dashboard' : role === 'ADMIN' ? '/admin/dashboard' : '/candidate/dashboard';

/** The page the person started on, to return to when something goes wrong. */
const startPageFor = (role: string, mode: string) =>
  mode === 'signup'
    ? (role === 'RECRUITER' ? '/register/recruiter' : '/register/candidate')
    : (role === 'RECRUITER' ? '/login/recruiter' : '/login');

/**
 * Where auth-service sends the browser after Google: the fragment carries either a one-time code,
 * traded here for the session, or the reason the sign-in did not happen.
 */
const GoogleCallback: React.FC = () => {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const { success, info, error: showError, showRegistrationSuccess } = useToast();
  // The code works once; React's development double-run of effects must not spend it twice.
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    const params = new URLSearchParams(window.location.hash.slice(1));
    // Keep the one-time code out of the address bar and the browser history.
    window.history.replaceState(null, '', window.location.pathname);
    const role = params.get('role') ?? 'CANDIDATE';
    const mode = params.get('mode') ?? 'signin';
    const backToStart = (message: string) => {
      showError(message, 'Google sign-in failed');
      navigate(startPageFor(role, mode), { replace: true });
    };

    const code = params.get('code');
    const error = params.get('error') ?? '';
    if (!code && error === 'cancelled') {
      // The person closed Google's screen themselves: nothing went wrong, so no error popup.
      info(ERROR_MESSAGES.cancelled);
      navigate(startPageFor(role, mode), { replace: true });
      return;
    }
    if (!code) {
      backToStart(ERROR_MESSAGES[error] ?? ERROR_MESSAGES.google_error);
      return;
    }

    authService.exchangeGoogleSignIn(code)
      .then(async (data) => {
        const name = {
          ...(data.firstName ? { firstName: data.firstName } : {}),
          ...(data.lastName ? { lastName: data.lastName } : {}),
        };
        setAuth(data.accessToken, data.refreshToken, { ...data.user, ...name });
        const home = dashboardFor(data.user.role);
        if (data.newAccount && (data.user.role === 'CANDIDATE' || data.user.role === 'RECRUITER')) {
          // As the sign-up forms do: start the new account's profile with the name from Google.
          if (data.user.role === 'RECRUITER') {
            await recruiterProfileService.updateMyProfile({ ...name, email: data.user.email }).catch(() => undefined);
          } else {
            await userService.saveIdentityQuietly({ ...name, email: data.user.email });
          }
          navigate(home, { replace: true });
          showRegistrationSuccess(data.user.role, home, { viaGoogle: true });
          return;
        }
        success(data.mode === 'signup'
          ? 'You already have an account with this Google email, so we signed you in.'
          : 'Welcome back! You are now logged in.');
        navigate(data.returnTo || home, { replace: true });
      })
      .catch((err) => backToStart(getErrorMessage(err)));
  }, [navigate, setAuth, success, info, showError, showRegistrationSuccess]);

  return (
    <div className="auth-callback" role="status" aria-live="polite">
      <div className="auth-callback-card">
        <GoogleLogo size={32} />
        <span className="spinner" aria-hidden="true" />
        <p className="auth-callback-text">Signing you in with Google…</p>
      </div>
    </div>
  );
};

export default GoogleCallback;
