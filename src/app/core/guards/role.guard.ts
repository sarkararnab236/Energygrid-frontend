import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { TokenService } from '../services/token.service';
import { ToastService } from '../services/toast.service';
import { UserRole } from '../models/auth.models';

export const roleGuard =
  (roles: UserRole[]): CanActivateFn =>
  () => {
    const tokens = inject(TokenService);
    const router = inject(Router);
    const toast = inject(ToastService);

    if (!tokens.isLoggedIn()) {
      router.navigate(['/login']);
      return false;
    }

    const role = tokens.getRole() as UserRole;
    if (!roles.includes(role)) {
      toast.error('You are not authorized to view this page.');
      router.navigate(['/dashboard']);
      return false;
    }
    return true;
  };
