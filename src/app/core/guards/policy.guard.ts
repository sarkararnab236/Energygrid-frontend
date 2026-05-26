import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { TokenService } from '../services/token.service';
import { can } from '../utils/permissions';

/**
 * Route guard that checks the centralized permission policy.
 *
 *   policyGuard('billing', 'view') — direct URL access redirects to
 *   the dashboard cleanly when the current role lacks view rights,
 *   so the user never sees an "Access Denied" toast for a page the
 *   sidebar already hides.
 *
 * Difference vs roleGuard:
 *   - roleGuard takes a hardcoded UserRole[] at the call site.
 *   - policyGuard takes a (module, action) pair and resolves the
 *     role list from permissions.ts — single source of truth.
 *
 *  Failed checks navigate to /app/dashboard with `replaceUrl: true`
 *  so the back button doesn't bounce the user back into the denied
 *  page. Unauthenticated users are sent to /login.
 */
export function policyGuard(
  module: Parameters<typeof can>[0],
  action: Parameters<typeof can>[1] = 'view',
): CanActivateFn {
  return () => {
    const tokens = inject(TokenService);
    const router = inject(Router);

    if (!tokens.isLoggedIn()) {
      router.navigate(['/login'], { replaceUrl: true });
      return false;
    }
    const role = tokens.getRole();
    if (!can(module, action, role)) {
      router.navigate(['/app/dashboard'], { replaceUrl: true });
      return false;
    }
    return true;
  };
}
