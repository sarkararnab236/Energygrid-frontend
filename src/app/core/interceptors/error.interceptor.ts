import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import { TokenService } from '../services/token.service';

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const toast = inject(ToastService);
  const tokens = inject(TokenService);

  const isSilent = req.headers.has('X-Eg-Silent-Errors');
  const isSilent403 = req.headers.has('X-Eg-Silent-403');

  return next(req).pipe(
    catchError((err: any) => {
      const isAuthCall = req.url.indexOf('/api/auth/') >= 0;
      const message = readBackendMessage(err);

      if (!tokens.isLoggedIn()) {
        return throwError(() => err);
      }

      if (err.status === 401 && !isAuthCall) {
        auth.expireSession();
      } else if (!isSilent) {
        showErrorToast(err.status, message, isSilent403, toast);
      }
      return throwError(() => err);
    }),
  );
};

function readBackendMessage(err: any): string | null {
  const body = err && err.error;
  if (!body) return null;
  if (typeof body === 'string') return body;
  return body.message || body.error || null;
}

function showErrorToast(status: number, message: string | null, isSilent403: boolean, toast: ToastService): void {
  if (status === 403) {
    if (!isSilent403) {
      toast.error(message || 'You do not have permission to perform this action.');
    }
    return;
  }
  if (status === 0) {
    toast.error('Could not reach the server. Check your connection.');
    return;
  }
  if (status >= 500) {
    toast.error(message || 'Server error. Please try again.');
    return;
  }
  if (status === 400 || status === 404 || status === 409 || status === 422) {
    toast.error(message || 'Request failed.');
  }
}
