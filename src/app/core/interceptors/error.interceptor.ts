import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const toast = inject(ToastService);

  // Opt-out header set by callers that want to handle failures silently —
  // e.g. the user-card hover popup, where a missed lookup is normal and
  // shouldn't pop a toast every time the cursor brushes a name.
  const silent = req.headers.has('X-Eg-Silent-Errors');
  // Best-effort fetches (dashboard tiles, role-overlapped polls) explicitly
  // accept that some calls will 403 for low-privilege users; we don't want
  // the top-right to fire 5+ "access denied" toasts the moment a customer
  // lands on the dashboard.
  const silent403 = req.headers.has('X-Eg-Silent-403');

  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      const isAuthCall = req.url.includes('/api/auth/');
      const backendMsg = (err?.error?.message
        || err?.error?.error
        || (typeof err?.error === 'string' ? err.error : null)) as string | null;

      // Diagnostic log — keeps devtools Network + console aligned so the
      // user can see exactly which call failed and why.
      // eslint-disable-next-line no-console
      console.warn(`[http] ${req.method} ${req.url} → ${err.status}`, err.error ?? err.message);

      if (err.status === 401 && !isAuthCall) {
        // Session expiry is non-negotiable: silent callers still get
        // logged out — a stale token would otherwise keep firing failing
        // hover lookups indefinitely.
        auth.expireSession();
      } else if (silent) {
        // Caller asked for no UI noise — skip the toast entirely.
      } else if (err.status === 403) {
        if (!silent403) {
          toast.error(backendMsg ?? 'You do not have permission to perform this action.');
        }
      } else if (err.status === 0) {
        toast.error('Could not reach the server. Check your connection or that the backend is running.');
      } else if (err.status >= 500) {
        toast.error(backendMsg ?? `Server error ${err.status}. Please try again.`);
      } else if (err.status === 400 || err.status === 404 || err.status === 409 || err.status === 422) {
        toast.error(backendMsg ?? `Request failed (${err.status}).`);
      }
      // Per-caller handlers still run on the returned error stream — they
      // can attach a more specific toast if needed.
      return throwError(() => err);
    })
  );
};
