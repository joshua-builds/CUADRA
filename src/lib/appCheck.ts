import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { app } from './firebase';

/**
 * App Check keeps the public Firestore and Storage endpoints from being driven by
 * anything other than this app. Without it, a single-use invite link is an open
 * write surface.
 *
 * Owner: [A].
 */
export function initAppCheck(): void {
  const siteKey = import.meta.env.VITE_APPCHECK_SITE_KEY;
  if (!siteKey) {
    if (import.meta.env.PROD) {
      throw new Error('App Check site key is required in production builds.');
    }
    return;
  }

  const debugToken = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN;
  if (debugToken && import.meta.env.DEV) {
    // Debug tokens are development only. The CI guardrail fails the build if one
    // reaches a deployed bundle.
    (globalThis as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string }).FIREBASE_APPCHECK_DEBUG_TOKEN =
      debugToken;
  }

  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
}