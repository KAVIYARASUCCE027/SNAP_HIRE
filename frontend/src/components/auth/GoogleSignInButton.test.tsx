import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import GoogleSignInButton from './GoogleSignInButton';
import { resetGoogleConfigForTests } from './googleSignInConfig';
import { authService } from '../../api/authService';
import { API_BASE_URL } from '../../api/client';
import { ToastProvider } from '../../contexts/ToastContext';

vi.mock('../../api/authService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/authService')>();
  return { ...actual, authService: { ...actual.authService, getGoogleSignInConfig: vi.fn() } };
});

// Where the button sends the browser (a real navigation, so it is recorded instead).
const assign = vi.fn();
const sentTo = () => new URL(assign.mock.calls[0][0] as string);

const renderButton = (props: Partial<React.ComponentProps<typeof GoogleSignInButton>> = {}) =>
  render(
    <MemoryRouter>
      <ToastProvider>
        <GoogleSignInButton role="CANDIDATE" {...props} />
      </ToastProvider>
    </MemoryRouter>,
  );

describe('GoogleSignInButton', () => {
  beforeEach(() => {
    resetGoogleConfigForTests();
    assign.mockReset();
    vi.stubGlobal('location', { ...window.location, assign });
    vi.mocked(authService.getGoogleSignInConfig).mockReset().mockResolvedValue({ enabled: true });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('is on the page whether or not Google sign-in is set up yet', () => {
    vi.mocked(authService.getGoogleSignInConfig).mockResolvedValue({ enabled: false });
    renderButton();

    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
    expect(screen.getByText('or log in with email')).toBeInTheDocument();
    expect(screen.queryByText(/By continuing with Google/)).not.toBeInTheDocument();
  });

  it('sends the browser to auth-service, which takes it on to Google', async () => {
    renderButton({ returnTo: '/candidate/applications' });

    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));

    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(sentTo().href.startsWith(`${API_BASE_URL}/auth/google/authorize?`)).toBe(true);
    expect(Object.fromEntries(sentTo().searchParams)).toEqual({
      role: 'CANDIDATE', mode: 'signin', returnTo: '/candidate/applications',
      // So the sign-in comes back to this copy of the web app (5173, 5190, …).
      origin: window.location.origin,
    });
    expect(screen.getByRole('button', { name: 'Redirecting to Google…' })).toBeDisabled();
    // Asked once, when the page opened; the click reused the answer.
    expect(authService.getGoogleSignInConfig).toHaveBeenCalledTimes(1);
  });

  it('starts at the address the server gives: beside the redirect registered with Google', async () => {
    vi.mocked(authService.getGoogleSignInConfig).mockResolvedValue({ enabled: true, startUrl: 'http://localhost:5000/auth/google/authorize' });
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));

    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(sentTo().href.startsWith('http://localhost:5000/auth/google/authorize?')).toBe(true);
    expect(Object.fromEntries(sentTo().searchParams)).toEqual({ role: 'CANDIDATE', mode: 'signin', origin: window.location.origin });
  });

  it('signs recruiters up as recruiters, and mentions the terms', async () => {
    renderButton({ role: 'RECRUITER', mode: 'signup' });

    expect(screen.getByText(/By continuing with Google, you agree to the/)).toBeInTheDocument();
    expect(screen.getByText('or sign up with email')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign up with Google' }));

    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(sentTo().searchParams)).toEqual({ role: 'RECRUITER', mode: 'signup', origin: window.location.origin });
  });

  it("explains, and stays on the page, while Google sign-in isn't set up", async () => {
    vi.mocked(authService.getGoogleSignInConfig).mockResolvedValue({ enabled: false });
    const devHint = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));

    expect(await screen.findByText('Google sign-in unavailable')).toBeInTheDocument();
    expect(screen.getByText(/Google sign-in hasn't been set up yet/)).toBeInTheDocument();
    expect(devHint).toHaveBeenCalledWith(expect.stringContaining('GOOGLE_CLIENT_ID'));
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
    devHint.mockRestore();
  });

  it('says so when the server cannot be asked, and asks again on the next click', async () => {
    vi.mocked(authService.getGoogleSignInConfig)
      .mockRejectedValueOnce(new Error("We couldn't reach the server. Check your connection and try again."))
      .mockResolvedValue({ enabled: true });
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByText("We couldn't reach the server. Check your connection and try again.")).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(authService.getGoogleSignInConfig).toHaveBeenCalledTimes(2);
  });
});
