import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { apiClient } from './client';
import useAuthStore from '../store/authStore';

/** Answers every request with 200 and keeps the config it was sent with. */
const sent: InternalAxiosRequestConfig[] = [];
const capture: AxiosAdapter = async (config) => {
  sent.push(config);
  return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
};

describe('apiClient request interceptor', () => {
  beforeEach(() => {
    sent.length = 0;
    // An expired session still in storage: the case where logging in again used to fail.
    useAuthStore.setState({ token: 'stale-access-token', refreshToken: 'refresh-token', isAuthenticated: true });
  });

  afterEach(() => {
    useAuthStore.setState({ token: null, refreshToken: null, isAuthenticated: false });
  });

  it.each([
    '/auth/login',
    '/auth/register',
    '/auth/refresh',
    '/auth/logout',
    '/auth/forgot-password',
    '/auth/verify-otp',
    '/auth/reset-password',
  ])('does not send the stored access token to %s', async (path) => {
    await apiClient.post(path, {}, { adapter: capture });

    expect(sent).toHaveLength(1);
    expect(sent[0].headers.has('Authorization')).toBe(false);
  });

  it('still sends the access token everywhere else', async () => {
    await apiClient.get('/applications/me', { adapter: capture });
    await apiClient.get('/auth/me', { adapter: capture });

    expect(sent.map((config) => config.headers.get('Authorization'))).toEqual([
      'Bearer stale-access-token',
      'Bearer stale-access-token',
    ]);
  });
});
