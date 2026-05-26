import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from '../services/auth.service';

/**
 * Re-evaluated on every route activation — including Back/Forward, deep links,
 * and tab-switch focus events that re-emit navigation. If the token is missing
 * or expired, we redirect to /login so the protected page cannot be reached
 * by hitting the browser's Forward button.
 */
export const authGuard: CanActivateFn = (): boolean | UrlTree => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.isAuthenticated()) {
    return true;
  }

  return router.parseUrl('/login');
};
