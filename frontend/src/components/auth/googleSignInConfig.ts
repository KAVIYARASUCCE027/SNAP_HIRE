import { authService, type GoogleSignInConfig } from '../../api/authService';

// Whether Google sign-in is set up on the server — asked once per page load, however many buttons
// ask. A failed request is forgotten, so the next click asks again.
let configRequest: Promise<GoogleSignInConfig> | null = null;

export const loadGoogleConfig = (): Promise<GoogleSignInConfig> => {
  if (!configRequest) {
    configRequest = authService.getGoogleSignInConfig().catch((err) => {
      configRequest = null;
      throw err;
    });
  }
  return configRequest;
};

/** Test helper: forget the cached answer. */
export const resetGoogleConfigForTests = () => { configRequest = null; };
