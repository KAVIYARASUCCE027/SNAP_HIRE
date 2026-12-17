import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { authService, type GoogleSignInConfig } from '../../api/authService';
import { getErrorMessage } from '../../api/client';
import { useToast } from '../../contexts/ToastContext';
import { loadGoogleConfig } from './googleSignInConfig';

interface Props {
  /** The account type to create if this Google account is new to SnapHire. */
  role: 'CANDIDATE' | 'RECRUITER';
  /** Sign-up pages say "Sign up with Google" and mention the terms. */
  mode?: 'signin' | 'signup';
  /** A page inside the app to land on afterwards (e.g. the one that sent the person to log in). */
  returnTo?: string;
}

/** Google's "G" mark, as Google's sign-in branding guidelines show it. */
export const GoogleLogo: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

/**
 * "Continue with Google", always shown on the login and sign-up pages. A click sends the browser to
 * auth-service, which runs the Google sign-in and brings the person back to /auth/google/callback.
 * Until the server has a Google client ID and secret, a click explains that instead.
 */
const GoogleSignInButton: React.FC<Props> = ({ role, mode = 'signin', returnTo }) => {
  const { error: showError } = useToast();
  const [redirecting, setRedirecting] = useState(false);

  // Ask early, so the click itself does not wait on the server.
  useEffect(() => { loadGoogleConfig().catch(() => undefined); }, []);

  const handleClick = async () => {
    let config: GoogleSignInConfig;
    try {
      config = await loadGoogleConfig();
    } catch (err) {
      showError(getErrorMessage(err), 'Google sign-in unavailable');
      return;
    }
    if (!config.enabled) {
      showError("Google sign-in hasn't been set up yet. Please use your email and password for now.", 'Google sign-in unavailable');
      if (import.meta.env.DEV) {
        console.info('[SnapHire] Sign in with Google is off: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the root .env, then restart auth-service.');
      }
      return;
    }
    setRedirecting(true);
    window.location.assign(authService.googleSignInUrl({ role, mode, returnTo }, config.startUrl));
  };

  return (
    <div className="auth-google">
      <button type="button" className="btn-google" onClick={() => void handleClick()} disabled={redirecting}>
        <GoogleLogo />
        <span>{redirecting ? 'Redirecting to Google…' : mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}</span>
      </button>
      {mode === 'signup' && (
        <p className="auth-google-note">
          By continuing with Google, you agree to the <Link to="/terms">Terms of Service</Link> and <Link to="/privacy">Privacy Policy</Link>.
        </p>
      )}
      <div className="auth-divider">{mode === 'signup' ? 'or sign up with email' : 'or log in with email'}</div>
    </div>
  );
};

export default GoogleSignInButton;
