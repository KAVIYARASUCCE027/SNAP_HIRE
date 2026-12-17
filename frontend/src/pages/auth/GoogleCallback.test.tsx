import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import GoogleCallback from './GoogleCallback';
import { authService, type AuthResponse } from '../../api/authService';
import { userService } from '../../api/userService';
import { recruiterProfileService } from '../../api/recruiterProfileService';
import { ToastProvider } from '../../contexts/ToastContext';
import useAuthStore from '../../store/authStore';

vi.mock('../../api/authService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/authService')>();
  return { ...actual, authService: { ...actual.authService, exchangeGoogleSignIn: vi.fn() } };
});
vi.mock('../../api/userService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/userService')>();
  return { ...actual, userService: { ...actual.userService, saveIdentityQuietly: vi.fn() } };
});
vi.mock('../../api/recruiterProfileService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/recruiterProfileService')>();
  return { ...actual, recruiterProfileService: { ...actual.recruiterProfileService, updateMyProfile: vi.fn() } };
});

const signedIn = (over: Partial<AuthResponse> = {}): AuthResponse => ({
  accessToken: 'access-jwt',
  refreshToken: 'refresh',
  user: { id: 'u-9', email: 'priya.nair@gmail.com', role: 'CANDIDATE' },
  newAccount: false,
  firstName: 'Priya',
  lastName: 'Nair',
  mode: 'signin',
  ...over,
});

/** Stands in for whichever page the callback moves on to, and shows its path. */
const Landed = () => <p data-testid="landed">{useLocation().pathname}</p>;
const landedOn = async () => (await screen.findByTestId('landed')).textContent;

/** Opens the callback page the way auth-service does: with the outcome in the URL fragment. */
const arriveFromGoogle = (fragment: string, { strict = false } = {}) => {
  window.history.replaceState(null, '', `/auth/google/callback#${fragment}`);
  const page = (
    <MemoryRouter initialEntries={['/auth/google/callback']}>
      <ToastProvider>
        <Routes>
          <Route path="/auth/google/callback" element={<GoogleCallback />} />
          <Route path="*" element={<Landed />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>
  );
  render(strict ? <StrictMode>{page}</StrictMode> : page);
};

describe('GoogleCallback', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: null, refreshToken: null, user: null, isAuthenticated: false });
    vi.mocked(authService.exchangeGoogleSignIn).mockReset();
    vi.mocked(userService.saveIdentityQuietly).mockReset().mockResolvedValue(undefined);
    vi.mocked(recruiterProfileService.updateMyProfile).mockReset().mockResolvedValue({} as never);
  });

  it('trades the one-time code for a session and opens the dashboard', async () => {
    vi.mocked(authService.exchangeGoogleSignIn).mockResolvedValue(signedIn());

    arriveFromGoogle('code=one-time-code&role=CANDIDATE&mode=signin');

    expect(await landedOn()).toBe('/candidate/dashboard');
    expect(authService.exchangeGoogleSignIn).toHaveBeenCalledWith('one-time-code');
    expect(useAuthStore.getState()).toEqual(expect.objectContaining({
      isAuthenticated: true, token: 'access-jwt',
      user: expect.objectContaining({ email: 'priya.nair@gmail.com', firstName: 'Priya', lastName: 'Nair' }),
    }));
    expect(screen.getByText('Welcome back! You are now logged in.')).toBeInTheDocument();
    // The code is gone from the address bar (and so from the history).
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe('/auth/google/callback');
    expect(userService.saveIdentityQuietly).not.toHaveBeenCalled();
  });

  it('goes back to the page that sent the person to log in', async () => {
    vi.mocked(authService.exchangeGoogleSignIn).mockResolvedValue(signedIn({ returnTo: '/candidate/applications' }));

    arriveFromGoogle('code=one-time-code&role=CANDIDATE&mode=signin');

    expect(await landedOn()).toBe('/candidate/applications');
  });

  it('opens the right dashboard for the account, not for the button that was used', async () => {
    vi.mocked(authService.exchangeGoogleSignIn).mockResolvedValue(signedIn({ user: { id: 'u-9', email: 'priya.nair@gmail.com', role: 'RECRUITER' } }));

    arriveFromGoogle('code=one-time-code&role=CANDIDATE&mode=signin');

    expect(await landedOn()).toBe('/recruiter/dashboard');
  });

  it("starts a new candidate's profile with the name from Google", async () => {
    vi.mocked(authService.exchangeGoogleSignIn).mockResolvedValue(signedIn({ newAccount: true, mode: 'signup' }));

    arriveFromGoogle('code=one-time-code&role=CANDIDATE&mode=signup');

    expect(await landedOn()).toBe('/candidate/dashboard');
    expect(userService.saveIdentityQuietly).toHaveBeenCalledWith({ firstName: 'Priya', lastName: 'Nair', email: 'priya.nair@gmail.com' });
    expect(recruiterProfileService.updateMyProfile).not.toHaveBeenCalled();
    expect(await screen.findByText('Account Created Successfully!')).toBeInTheDocument();
    expect(screen.getByText('Signed up with Google')).toBeInTheDocument();
    expect(screen.queryByText('Verification email sent!')).not.toBeInTheDocument();
  });

  it("starts a new recruiter's recruiter profile instead", async () => {
    vi.mocked(authService.exchangeGoogleSignIn).mockResolvedValue(signedIn({
      newAccount: true, mode: 'signup', user: { id: 'u-9', email: 'priya.nair@gmail.com', role: 'RECRUITER' },
    }));

    arriveFromGoogle('code=one-time-code&role=RECRUITER&mode=signup');

    expect(await landedOn()).toBe('/recruiter/dashboard');
    expect(recruiterProfileService.updateMyProfile).toHaveBeenCalledWith({ firstName: 'Priya', lastName: 'Nair', email: 'priya.nair@gmail.com' });
    expect(userService.saveIdentityQuietly).not.toHaveBeenCalled();
  });

  it('tells someone who signed up again that they already had an account', async () => {
    vi.mocked(authService.exchangeGoogleSignIn).mockResolvedValue(signedIn({ mode: 'signup' }));

    arriveFromGoogle('code=one-time-code&role=CANDIDATE&mode=signup');

    expect(await landedOn()).toBe('/candidate/dashboard');
    expect(screen.getByText('You already have an account with this Google email, so we signed you in.')).toBeInTheDocument();
    expect(userService.saveIdentityQuietly).not.toHaveBeenCalled();
  });

  it('says why the sign-in did not happen and goes back to where it started', async () => {
    arriveFromGoogle('error=linked_elsewhere&role=RECRUITER&mode=signup');

    expect(await landedOn()).toBe('/register/recruiter');
    expect(screen.getByText('Google sign-in failed')).toBeInTheDocument();
    expect(screen.getByText('This email address is already linked to a different Google account.')).toBeInTheDocument();
    expect(authService.exchangeGoogleSignIn).not.toHaveBeenCalled();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('treats a cancelled Google screen as a cancel, not a failure', async () => {
    arriveFromGoogle('error=cancelled&role=CANDIDATE&mode=signin');

    expect(await landedOn()).toBe('/login');
    expect(screen.getByText('Google sign-in was cancelled.')).toBeInTheDocument();
    expect(screen.queryByText('Google sign-in failed')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sends the person back to log in when the code has expired or was already used', async () => {
    vi.mocked(authService.exchangeGoogleSignIn).mockRejectedValue(new Error('This Google sign-in has expired. Please try again.'));

    arriveFromGoogle('code=used-code&role=RECRUITER&mode=signin');

    expect(await landedOn()).toBe('/login/recruiter');
    expect(screen.getByText('This Google sign-in has expired. Please try again.')).toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('spends the code only once, even when React runs the page twice', async () => {
    vi.mocked(authService.exchangeGoogleSignIn).mockResolvedValue(signedIn());

    arriveFromGoogle('code=one-time-code&role=CANDIDATE&mode=signin', { strict: true });

    expect(await landedOn()).toBe('/candidate/dashboard');
    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(true));
    expect(authService.exchangeGoogleSignIn).toHaveBeenCalledTimes(1);
  });
});
