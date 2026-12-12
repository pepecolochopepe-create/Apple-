import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { Lang } from '../types/store';
import { apiUrl } from './api';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export function isRunningInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

let redirectCheckPromise: Promise<string | null> | null = null;
export function checkRedirectAuthError(): Promise<string | null> {
  if (!redirectCheckPromise) {
    redirectCheckPromise = getRedirectResult(auth)
      .then(() => null)
      .catch((err: unknown) => getFirebaseAuthErrorCode(err));
  }
  return redirectCheckPromise;
}

export function getFirebaseAuthErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code || 'auth/unknown');
  }
  return 'auth/unknown';
}

export function formatFirebaseAuthError(errOrCode: unknown, lang: Lang): {
  code: string;
  message: string;
  unauthorizedDomain?: string;
} {
  const code = typeof errOrCode === 'string' ? errOrCode : getFirebaseAuthErrorCode(errOrCode);
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  switch (code) {
    case 'auth/unauthorized-domain':
      return {
        code,
        unauthorizedDomain: host,
        message:
          lang === 'es'
            ? `Este dominio (${host}) no está autorizado en Firebase Authentication. Agrégalo en Firebase Console → Authentication → Settings → Authorized domains.`
            : `This domain (${host}) is not authorized in Firebase Authentication. Add it in Firebase Console → Authentication → Settings → Authorized domains.`,
      };
    case 'auth/popup-blocked':
      return {
        code,
        message:
          lang === 'es'
            ? 'Tu navegador bloqueó la ventana emergente de Google. Usa el botón de inicio por redirección.'
            : 'Your browser blocked the Google popup. Use the redirect sign-in button below.',
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        code,
        message:
          lang === 'es'
            ? 'Se cerró la ventana de inicio de sesión antes de completar. Inténtalo de nuevo o usa redirección.'
            : 'The sign-in window closed before completing. Please try again or use redirect sign-in.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message:
          lang === 'es'
            ? 'Error de red al conectar con Google Authentication. Verifica tu conexión.'
            : 'Network error connecting to Google Authentication. Check your connection.',
      };
    default:
      return {
        code,
        message:
          lang === 'es'
            ? `No se pudo iniciar sesión con Google (${code}). Prueba el botón de redirección o abre en una pestaña nueva.`
            : `Google sign-in failed (${code}). Try redirect sign-in or open in a new tab.`,
      };
  }
}

export async function signInWithGoogle(): Promise<void> {
  try {
    await signInWithPopup(auth, googleAuthProvider);
  } catch (err: unknown) {
    const code = getFirebaseAuthErrorCode(err);
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleAuthProvider);
      return;
    }
    throw err;
  }
}

export const signInWithGoogleRedirect = () => signInWithRedirect(auth, googleAuthProvider);
export const logOut = () => signOut(auth);

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(apiUrl(input), { ...init, headers });
}

export async function optionalAuthFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  const headers = new Headers(init.headers);
  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(apiUrl(input), { ...init, headers });
}
