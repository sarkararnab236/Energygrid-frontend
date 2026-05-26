import { Injectable, signal } from '@angular/core';
import { jwtDecode } from 'jwt-decode';
import { AuthenticatedUser, UserRole } from '../models/auth.models';

const TOKEN_KEY = 'eg_token';
const USER_KEY = 'eg_user';
const KEEP_KEY = 'eg_keep_signed_in';

interface DecodedJwt {
  exp?: number;
  iat?: number;
  sub?: string;
}

/**
 * Tokens live in either localStorage ("Keep me signed in" on — survives a
 * browser restart) or sessionStorage (default — gone when the tab closes).
 * `getToken()` reads both transparently so the rest of the app doesn't care.
 */
@Injectable({ providedIn: 'root' })
export class TokenService {
  readonly user = signal<AuthenticatedUser | null>(this.read());

  setToken(token: string, keepSignedIn = false): void {
    // wipe both stores so we only ever have one canonical copy
    this.removeToken();
    try {
      const store = keepSignedIn ? localStorage : sessionStorage;
      store.setItem(TOKEN_KEY, token);
      if (keepSignedIn) {
        localStorage.setItem(KEEP_KEY, 'true');
      } else {
        localStorage.removeItem(KEEP_KEY);
      }
    } catch { /* ignore */ }
  }

  getToken(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  }

  /** Sweep every auth artefact from both stores. */
  removeToken(): void {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem(KEEP_KEY);
      // legacy keys from earlier builds
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
    } catch { /* ignore */ }
    this.user.set(null);
  }

  setUser(user: AuthenticatedUser): void {
    try {
      // Mirror the storage choice the token used — that way user + token
      // both clear together on tab close (for session) or survive together.
      const store = localStorage.getItem(TOKEN_KEY) ? localStorage : sessionStorage;
      store.setItem(USER_KEY, JSON.stringify(user));
    } catch { /* ignore */ }
    this.user.set(user);
  }

  getUser(): AuthenticatedUser | null { return this.user(); }

  isLoggedIn(): boolean { return !!this.getToken(); }

  getExpiryMs(): number | null {
    const token = this.getToken();
    if (!token) return null;
    try {
      const { exp } = jwtDecode<DecodedJwt>(token);
      return exp ? exp * 1000 : null;
    } catch {
      return null;
    }
  }

  isExpired(): boolean {
    const expMs = this.getExpiryMs();
    if (expMs === null) return false;
    return Date.now() >= expMs;
  }

  isValid(): boolean { return this.isLoggedIn() && !this.isExpired(); }

  getRole(): UserRole | '' { return this.user()?.role ?? ''; }

  isPersistent(): boolean {
    try { return localStorage.getItem(KEEP_KEY) === 'true'; }
    catch { return false; }
  }

  private read(): AuthenticatedUser | null {
    try {
      const raw = localStorage.getItem(USER_KEY) ?? sessionStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as AuthenticatedUser) : null;
    } catch {
      return null;
    }
  }
}
