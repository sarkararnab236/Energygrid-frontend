import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TokenService } from './token.service';
import { ToastService } from './toast.service';
import {
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  RegisterResponse,
  ResetPasswordRequest,
  UserRole,
} from '../models/auth.models';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly tokens = inject(TokenService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly base = `${environment.apiUrl}/api/auth`;

  /** Outstanding auto-logout timer (cleared on login/logout). */
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;

  /** Reactive auth state for templates & guards. */
  readonly authenticated = signal<boolean>(this.tokens.isValid());

  constructor() {
    // Arm the auto-logout timer if we restored a still-valid session on boot,
    // and proactively expire if the session was already past its expiry by the
    // time the user came back.
    if (this.tokens.isLoggedIn() && this.tokens.isExpired()) {
      this.expireSession();
    } else {
      this.scheduleAutoLogout();
    }
  }

  /**
   * @param keepSignedIn when true, the token lives in localStorage and
   *   survives a browser restart; otherwise it goes to sessionStorage and is
   *   wiped when the tab closes.
   */
  login(credentials: LoginRequest, keepSignedIn = false): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.base}/login`, credentials).pipe(
      tap((res) => {
        this.tokens.setToken(res.accessToken, keepSignedIn);
        this.tokens.setUser({
          userId: res.userId,
          username: res.username,
          name: res.name,
          role: res.role,
          status: res.status,
        });
        this.authenticated.set(true);
        this.scheduleAutoLogout();
      })
    );
  }

  register(body: RegisterRequest): Observable<RegisterResponse> {
    return this.http.post<RegisterResponse>(`${this.base}/register`, body);
  }

  forgetPassword(email: string): Observable<string> {
    return this.http.post(`${this.base}/forget-password`, { email }, { responseType: 'text' });
  }

  resetPassword(body: ResetPasswordRequest): Observable<string> {
    return this.http.post(`${this.base}/reset-password`, body, { responseType: 'text' });
  }

  forgetUsername(email: string): Observable<{ username?: string; message?: string }> {
    return this.http.post<{ username?: string; message?: string }>(
      `${this.base}/forget-username`,
      { email }
    );
  }

  /** Authoritative auth check used by guards and the login page. */
  isAuthenticated(): boolean {
    if (!this.tokens.isLoggedIn()) {
      this.authenticated.set(false);
      return false;
    }
    if (this.tokens.isExpired()) {
      // Token exists but is past its expiry — sweep state.
      this.expireSession();
      return false;
    }
    this.authenticated.set(true);
    return true;
  }

  /**
   * User-initiated sign-out. Wipes tokens, then uses `replaceUrl` so the
   * dashboard entry is replaced with /login in the browser history stack —
   * the Forward button can't bring the user back into an authenticated page.
   * `window.history.replaceState` after the navigation guarantees the entry
   * is overwritten even if a hash router or async race kept the old one.
   */
  logout(reason?: string): void {
    this.clearTimer();
    this.tokens.removeToken();
    this.authenticated.set(false);
    if (reason) this.toast.info(reason);
    this.router.navigate(['/login'], { replaceUrl: true }).then(() => {
      try { window.history.replaceState(null, '', '/login'); } catch { /* ignore */ }
    });
  }

  isLoggedIn(): boolean { return this.isAuthenticated(); }

  getRole(): UserRole | '' { return this.tokens.getRole(); }

  /** Called by interceptor or expiry timer; same as logout but with a toast. */
  expireSession(): void {
    this.clearTimer();
    this.tokens.removeToken();
    this.authenticated.set(false);
    this.toast.error('Your session has expired. Please sign in again.');
    this.router.navigate(['/login'], { replaceUrl: true }).then(() => {
      try { window.history.replaceState(null, '', '/login'); } catch { /* ignore */ }
    });
  }

  private scheduleAutoLogout(): void {
    this.clearTimer();
    const expiryMs = this.tokens.getExpiryMs();
    if (expiryMs === null) return; // no exp claim, nothing to schedule
    const delay = Math.max(0, expiryMs - Date.now());
    // Cap timeout at 24h so we never schedule absurd long timers.
    const safe = Math.min(delay, 24 * 60 * 60 * 1000);
    this.expiryTimer = setTimeout(() => this.expireSession(), safe);
  }

  private clearTimer(): void {
    if (this.expiryTimer !== null) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
    }
  }
}
